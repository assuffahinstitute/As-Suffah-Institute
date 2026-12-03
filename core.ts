// As-Suffah backend logic — ported 1:1 from the Apps Script Code.gs (same actions, same rules, same replies).
const COL = {
  Students: ['ID','Name','Guardian','Phone','Course','Version','Country','TeacherID','MonthlyFee','Status','AdmissionDate','Notes','MeetLink'],
  Teachers: ['Code','Name','Phone','Email','Version','Country','FreeTime','ClassesPerWeek','SharePercent','Status'],
  Payments: ['PayID','Date','StudentID','Month','Amount','TeacherID','TeacherShare','InstituteShare','InvoiceNo','Method'],
  TeacherPay: ['PayID','Date','TeacherID','Amount','Note'],
  Expenses: ['ExpID','Date','Category','Amount','Note'],
  Users: ['Username','FullName','Email','Role','ReadOnly','Pages','PassHash','TeacherCode','Phone'],
  Classes: ['ClassID','Date','Time','StudentID','TeacherID','StudentStatus','StudentReason','TeacherStatus','TeacherReason','MarkedAt','MarkedBy','StartedAt','EndedAt','Minutes'],
  Fields: ['FieldID','Entity','Label','Type','Options','Required','Placeholder','ShowInTable','Filter','Chart','Order'],
  Themes: ['ThemeID','Word','BgColor','TextColor','Description'],
  Banners: ['BannerID','Image','Title','Link','Order','Show'],
  Board: ['MemberID','Name','Role','Photo','Order','Show'],
  Reviews: ['ReviewID','Name','Country','Rating','Text','Status','Date']
};
const TBL = {Students:'students',Teachers:'teachers',Payments:'payments',TeacherPay:'teacher_pay',Expenses:'expenses',Users:'app_users',Classes:'classes',Fields:'fields',Themes:'themes',Banners:'banners',Board:'board',Reviews:'reviews'};
const NUMC = {MonthlyFee:1,ClassesPerWeek:1,SharePercent:1,Amount:1,TeacherShare:1,InstituteShare:1,Minutes:1,Order:1,Rating:1};
const EXTRA = {Students:1, Teachers:1, Expenses:1};
const ENT = {Students:1, Teachers:1, Expenses:1};
const FTYPES = ['text','email','phone','number','date','textarea','select','multiselect','url','file','autoid'];
const FB_DEFAULT = 'https://www.facebook.com/profile.php?id=61592474635111';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const WRITE = ['addClasses','updClass','delClass','attSave','addStudent','updStudent','delStudent','addTeacher','updTeacher','delTeacher','addPayment','delPayment','addTeacherPay','addExpense','delExpense','saveSettings','cmsAdd','cmsUpd','cmsDel','clsStart','clsEnd','addField','updField','delField','addTheme','updTheme','delTheme','upload'];
const ADMIN = ['cmsList','cmsAdd','cmsUpd','cmsDel','users','addUser','updUser','delUser','saveSettings','addField','updField','delField','addTheme','updTheme','delTheme'];
const ACT_PAGES = {
  dashboard:['dashboard'], students:['students','admission','finance','invoices','attendance'],
  classes:['attendance'], classHours:['attendance'], addClasses:['attendance'], updClass:['attendance'], delClass:['attendance'], addStudent:['admission','students'], updStudent:['students'], delStudent:['students'],
  teachers:['teachers','finance'], addTeacher:['teachers'], updTeacher:['teachers'], delTeacher:['teachers'],
  payments:['invoices','finance'], addPayment:['finance'], delPayment:['invoices'], invoice:['invoices','finance'], invoicePdf:['invoices','finance'],
  teacherPays:['finance'], addTeacherPay:['finance'], earnings:['finance'], expenses:['finance'], addExpense:['finance'], delExpense:['finance'],
  upload:['admission','students','teachers','finance']
};
const CMS = {Banners:['BN-',3], Board:['BM-',3], Reviews:['RV-',4]};
const PUBLIC_FNS = ['getPublic','submitReview','login','logout','api','requestReset','confirmReset','registerTeacher','getRegForm'];
const MIMES = ['image/png','image/jpeg','image/gif','image/webp','application/pdf','text/plain','text/csv','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

const enc = new TextEncoder();
const b64 = u8 => { let s = ''; u8.forEach(x => s += String.fromCharCode(x)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(pw, salt, iter) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt, iterations: iter}, k, 256));
}
async function hashPw(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)); return 'pbkdf2$100000$' + b64(salt) + '$' + b64(await pbkdf2(pw, salt, 100000)); }
async function checkPw(pw, stored) {
  if (!stored || stored.indexOf('pbkdf2$') !== 0) return false;
  const [, it, s, h] = stored.split('$'), got = await pbkdf2(String(pw), unb64(s), +it), exp = unb64(h);
  if (got.length !== exp.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got[i] ^ exp[i];
  return d === 0;
}
function dhaka(d) {
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Dhaka', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'})
    .formatToParts(d || new Date()).reduce((a, x) => (a[x.type] = x.value, a), {});
}
const nowDhaka = () => { const p = dhaka(); return {date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute}; };
const today = () => nowDhaka().date;
const stamp = () => { const p = dhaka(); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second + '+06:00'; };
const normPhone = s => String(s || '').replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/\D/g, '').slice(-10);
const byOrder = (a, b) => a.Order - b.Order;

export function makeApi(db, env) {
  async function call(fn, args, origin) {
    if (PUBLIC_FNS.indexOf(fn) < 0) throw new Error('Unknown function');
    const S = scope(db, env, origin);
    return await S[fn](...(Array.isArray(args) ? args : []));
  }
  return {call};
}

function scope(db, env, origin) {
  const memo = {};
  const q = r => { if (r.error) throw new Error(r.error.message); return r.data; };

  /* ---------- data layer (replaces the sheets) ---------- */
  async function raw(name) {
    const t = TBL[name], out = []; let from = 0;
    for (;;) {
      const data = q(await db.from(t).select('*').order('_seq', {ascending:true}).range(from, from + 999));
      out.push(...data); if (data.length < 1000) break; from += 1000;
    }
    return out.map(r => {
      const o = {};
      COL[name].forEach(c => { const v = r[c]; o[c] = NUMC[c] ? (Number(v) || 0) : (v == null ? '' : String(v)); });
      if (EXTRA[name] && r.extra) Object.keys(r.extra).forEach(k => { if (!(k in o)) o[k] = r.extra[k] == null ? '' : String(r.extra[k]); });
      return o;
    });
  }
  async function all(name) { if (!memo[name]) memo[name] = await raw(name); return memo[name].map(o => Object.assign({}, o)); }
  function split(name, obj) {
    const base = {}, ex = {};
    Object.keys(obj).forEach(k => {
      if (COL[name].indexOf(k) > -1) base[k] = NUMC[k] ? (Number(obj[k]) || 0) : (obj[k] == null ? '' : String(obj[k]));
      else if (EXTRA[name] && k !== 'extra' && k !== 'pw') ex[k] = obj[k] == null ? '' : String(obj[k]);
    });
    return {base, ex};
  }
  async function add(name, obj) { const {base, ex} = split(name, obj); if (EXTRA[name]) base.extra = ex; q(await db.from(TBL[name]).insert(base)); delete memo[name]; }
  async function addMany(name, objs) { if (!objs.length) return; q(await db.from(TBL[name]).insert(objs.map(o => { const {base, ex} = split(name, o); if (EXTRA[name]) base.extra = ex; return base; }))); delete memo[name]; }
  async function update(name, id, patch) {
    const pk = COL[name][0], {base, ex} = split(name, patch);
    if (Object.keys(ex).length) {
      const cur = q(await db.from(TBL[name]).select('extra').eq(pk, id).maybeSingle());
      if (!cur) throw new Error('Record not found');
      base.extra = Object.assign({}, cur.extra || {}, ex);
    }
    if (!Object.keys(base).length) { const ok = q(await db.from(TBL[name]).select(pk).eq(pk, id)); if (!ok.length) throw new Error('Record not found'); return true; }
    const rows = q(await db.from(TBL[name]).update(base).eq(pk, id).select(pk));
    if (!rows.length) throw new Error('Record not found');
    delete memo[name]; return true;
  }
  async function del(name, id) {
    const pk = COL[name][0], rows = q(await db.from(TBL[name]).delete().eq(pk, id).select(pk));
    if (!rows.length) throw new Error('Record not found');
    delete memo[name]; return true;
  }
  async function nextIds(prefix, name, pad, count) {
    const start = Number(q(await db.rpc('next_ids', {p_name: name, p_count: count})));
    const out = []; for (let i = 1; i <= count; i++) out.push(prefix + String(start + i).padStart(pad, '0')); return out;
  }
  async function nextId(prefix, name, pad) { return (await nextIds(prefix, name, pad, 1))[0]; }
  async function kvGet(k) {
    const r = q(await db.from('kv').select('value,expires_at').eq('key', k).maybeSingle());
    if (!r) return null;
    if (r.expires_at && new Date(r.expires_at) < new Date()) { await kvDel(k); return null; }
    return r.value;
  }
  async function kvSet(k, v, sec) { q(await db.from('kv').upsert({key: k, value: String(v), expires_at: new Date(Date.now() + sec * 1000).toISOString()})); }
  async function kvDel(k) { q(await db.from('kv').delete().eq('key', k)); }
  async function settings() {
    const o = {}; q(await db.from('settings').select('*')).forEach(r => o[r.key] = r.value);
    return {name: o.name || 'As-Suffah Institute', address: o.address || '', phone: o.phone || '', emergency: o.emergency || '', facebook: o.facebook || FB_DEFAULT};
  }
  async function sendMail(to, subject, html) {
    if (!env.RESEND_API_KEY) { console.log('MAIL not sent (RESEND_API_KEY missing):', subject); return; }
    const r = await fetch('https://api.resend.com/emails', {method:'POST', headers:{'Authorization':'Bearer ' + env.RESEND_API_KEY, 'Content-Type':'application/json'},
      body: JSON.stringify({from: env.MAIL_FROM || 'As-Suffah Institute <onboarding@resend.dev>', to: [to], subject, html})});
    if (!r.ok) console.log('MAIL error', r.status, await r.text());
  }

  /* ---------- auth ---------- */
  async function ensureAdmin() {
    if ((await all('Users')).length === 0) {
      try { await add('Users', {Username:'admin', FullName:'Administrator', Email:'', Role:'Admin', ReadOnly:'No', Pages:'*', PassHash: await hashPw('admin123')}); } catch (e) {}
      delete memo.Users;
    }
  }
  const canPage = (me, p) => me.role === 'Admin' || me.pages === '*' || String(me.pages).split(',').indexOf(p) > -1;
  async function findUser(ident) {
    const id = String(ident || '').trim().toLowerCase(); if (!id) return null;
    const users = await all('Users');
    let u = users.find(x => x.Username.toLowerCase() === id || (x.Email && x.Email.toLowerCase() === id)); if (u) return u;
    const p = normPhone(id);
    if (p.length >= 10 && id.indexOf('@') < 0) {
      u = users.find(x => normPhone(x.Phone) === p); if (u) return u;
      const t = (await all('Teachers')).find(x => normPhone(x.Phone) === p);
      if (t) return users.find(x => x.TeacherCode === t.Code) || null;
    }
    return null;
  }
  async function init(me) {
    await ensureThemes();
    return {settings: await settings(), teachers: me.role === 'Teacher' ? [] : await all('Teachers'), me,
            fields: (await all('Fields')).sort((a, b) => a.Order - b.Order), themes: await all('Themes')};
  }
  async function login(username, password, mode) {
    await ensureAdmin();
    const key = 'lf:' + String(username || '').trim().toLowerCase().slice(0, 80), fails = Number(await kvGet(key) || 0);
    if (fails >= 10) return {ok:false};   // locked for 15 minutes after 10 wrong tries
    const u = await findUser(username);
    if (!u || !(await checkPw(String(password || ''), u.PassHash))) { await kvSet(key, fails + 1, 900); return {ok:false}; }
    if (mode === 'teacher' && u.Role !== 'Teacher') return {ok:false, msg:'wrongtab_admin'};
    if (mode === 'admin' && u.Role === 'Teacher') return {ok:false, msg:'wrongtab_teacher'};
    if (u.Role === 'Teacher') {
      const t = (await all('Teachers')).find(x => x.Code === u.TeacherCode);
      if (!t || t.Status === 'Inactive') return {ok:false, msg:'inactive'};
      if (t.Status === 'Pending') return {ok:false, msg:'pending'};
    }
    await kvDel(key);
    const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
    const me = {username:u.Username, name:u.FullName || u.Username, role:u.Role, ro:u.ReadOnly === 'Yes', pages:u.Pages || '*', email:u.Email, teacherCode:u.TeacherCode || ''};
    q(await db.from('sessions').insert({token, data: me, expires_at: new Date(Date.now() + 6 * 3600e3).toISOString()}));
    db.from('sessions').delete().lt('expires_at', new Date().toISOString()).then(() => {}, () => {});
    let first = null;
    try { first = me.role === 'Teacher' ? await tdash(me) : (canPage(me, 'dashboard') ? await dashboard() : null); } catch (e) {}
    return {ok:true, token, me, defaultPw: await checkPw('admin123', u.PassHash), boot:{init: await init(me), first}};
  }
  async function auth(token) {
    const r = token ? q(await db.from('sessions').select('data,expires_at').eq('token', String(token)).maybeSingle()) : null;
    if (!r || new Date(r.expires_at) < new Date()) throw new Error('SESSION_EXPIRED');
    return r.data;
  }
  async function logout(token) { if (token) await db.from('sessions').delete().eq('token', String(token)); return null; }

  /* ---------- single entry point ---------- */
  async function api(token, action, d) {
    const me = await auth(token); d = d || {};
    if (me.role === 'Teacher' && ['init','tdash','attSave','clsStart','clsEnd','changePassword','myProfile','saveMyProfile','upload'].indexOf(action) < 0) throw new Error('Not allowed');
    if (me.ro && WRITE.indexOf(action) > -1) throw new Error('Read-only account / শুধু দেখার অনুমতি আছে');
    if (me.role !== 'Admin' && ADMIN.indexOf(action) > -1) throw new Error('Admin only');
    if (me.role !== 'Admin' && me.role !== 'Teacher' && me.pages !== '*' && ACT_PAGES[action]) {
      const mine = String(me.pages).split(',');
      if (!ACT_PAGES[action].some(p => mine.indexOf(p) > -1)) throw new Error('No permission for this page / এই পেজের অনুমতি নেই');
    }
    switch (action) {
      case 'init': return init(me);
      case 'tdash': return tdash(me);
      case 'clsStart': return clsStart(me, d);
      case 'clsEnd': return clsEnd(me, d);
      case 'classHours': return classHours();
      case 'cmsList': return {Banners: (await all('Banners')).sort(byOrder), Board: (await all('Board')).sort(byOrder), Reviews: (await all('Reviews')).reverse()};
      case 'cmsAdd': return cmsAdd(d);
      case 'cmsUpd': cmsMeta(d.sheet); await update(d.sheet, d.id, d.patch); await pubDrop(); return true;
      case 'cmsDel': cmsMeta(d.sheet); await del(d.sheet, d.id); await pubDrop(); return true;
      case 'myProfile': return myProfile(me);
      case 'saveMyProfile': return saveMyProfile(me, d);
      case 'attSave': return attSave(me, d);
      case 'classes': return (await all('Classes')).sort((a, b) => (b.Date + b.Time) < (a.Date + a.Time) ? -1 : 1);
      case 'addClasses': return addClasses(d);
      case 'updClass': return updClass(me, d);
      case 'delClass': return del('Classes', d.ClassID);
      case 'dashboard': return dashboard();
      case 'students': return all('Students');
      case 'addStudent': return addStudent(d);
      case 'updStudent': if (d.patch.MonthlyFee !== undefined) d.patch.MonthlyFee = Number(d.patch.MonthlyFee) || 0; return update('Students', d.ID, d.patch);
      case 'delStudent': return del('Students', d.ID);
      case 'teachers': return teachersFull();
      case 'addTeacher': return addTeacher(d);
      case 'updTeacher': return updTeacher(d);
      case 'delTeacher': {
        if ((await all('Students')).some(s => s.TeacherID === d.Code)) throw new Error('This teacher still has students — reassign them first / আগে শিক্ষার্থীদের অন্য শিক্ষকে সরান');
        await del('Teachers', d.Code);
        const tu = (await all('Users')).find(u => u.TeacherCode === d.Code); if (tu) await del('Users', tu.Username);
        return true;
      }
      case 'payments': return (await all('Payments')).reverse();
      case 'addPayment': return addPayment(d);
      case 'delPayment': return del('Payments', d.PayID);
      case 'teacherPays': return (await all('TeacherPay')).reverse();
      case 'addTeacherPay': d.PayID = await nextId('TP-', 'tpay', 4); d.Date = d.Date || today(); await add('TeacherPay', d); return true;
      case 'earnings': return teachersFull();
      case 'expenses': return (await all('Expenses')).reverse();
      case 'addExpense': await fillAuto('Expenses', d); d.ExpID = await nextId('EX-', 'exp', 4); d.Date = d.Date || today(); await add('Expenses', d); return true;
      case 'delExpense': return del('Expenses', d.ExpID);
      case 'invoice': return {html: await invoiceHtml(d.PayID)};
      case 'invoicePdf': return {name: 'Invoice-' + d.PayID + '.html', html: await invoiceHtml(d.PayID)};
      case 'users': return (await all('Users')).filter(u => u.Role !== 'Teacher').map(u => { delete u.PassHash; return u; });
      case 'addUser': {
        if (!/^[A-Za-z0-9_.@-]{3,40}$/.test(d.Username || '')) throw new Error('Username: 3-40 letters, digits, . _ - @ only');
        if (!d.pw || d.pw.length < 6) throw new Error('Username and a 6+ character password are required');
        if ((await all('Users')).some(u => u.Username.toLowerCase() === d.Username.toLowerCase())) throw new Error('Username already exists');
        await add('Users', {Username:d.Username, FullName:d.FullName, Email:d.Email, Phone:d.Phone || '', Role:d.Role || 'Staff', ReadOnly:d.ReadOnly || 'No', Pages:d.Pages || '*', PassHash: await hashPw(d.pw)});
        return true;
      }
      case 'updUser': { const patch = d.patch; if (patch.pw) { patch.PassHash = await hashPw(patch.pw); } delete patch.pw; await update('Users', d.Username, patch); return true; }
      case 'delUser': if (d.Username === me.username) throw new Error('You cannot delete your own account'); return del('Users', d.Username);
      case 'upload': return upload(d);
      case 'addField': return addField(d);
      case 'updField': return updField(d);
      case 'delField': return del('Fields', d.FieldID);
      case 'addTheme': d.ThemeID = await nextId('TH-', 'theme', 3); await add('Themes', d); return true;
      case 'updTheme': return update('Themes', d.ThemeID, d.patch);
      case 'delTheme': return del('Themes', d.ThemeID);
      case 'saveProfile': await update('Users', me.username, {FullName: d.FullName || me.name, Email: d.Email || ''}); return true;
      case 'saveSettings': {
        const rows = ['name','address','phone','emergency'].map(k => ({key:k, value: d[k] || ''}));
        rows.push({key:'facebook', value: /^https:\/\//i.test(d.facebook || '') ? d.facebook : ''});
        q(await db.from('settings').upsert(rows)); return settings();
      }
      case 'changePassword':
        if (!d.pw || d.pw.length < 6) throw new Error('Password must be at least 6 characters');
        await update('Users', me.username, {PassHash: await hashPw(d.pw)}); return true;
    }
    throw new Error('Unknown action');
  }

  /* ---------- business logic ---------- */
  async function addStudent(d) {
    d.ID = await nextId('ASI-', 'student', 4);
    await fillAuto('Students', d);
    d.Status = 'Active'; d.AdmissionDate = d.AdmissionDate || today(); d.MonthlyFee = Number(d.MonthlyFee) || 0;
    await add('Students', d); return d.ID;
  }
  async function addPayment(d) {
    const st = (await all('Students')).find(s => s.ID === d.StudentID);
    if (!st) throw new Error('Student not found');
    const amt = Number(d.Amount); if (!(amt > 0)) throw new Error('Invalid amount');
    const tc = (await all('Teachers')).find(t => t.Code === st.TeacherID), pct = tc ? tc.SharePercent : 0, share = Math.round(amt * pct) / 100;
    const rec = {PayID: await nextId('PAY-', 'pay', 5), Date: d.Date || today(), StudentID: st.ID, Month: d.Month, Amount: amt, TeacherID: st.TeacherID || '',
      TeacherShare: share, InstituteShare: amt - share, InvoiceNo: await nextId('INV-', 'inv', 5), Method: d.Method || 'Cash'};
    await add('Payments', rec); return rec;
  }
  async function teachersFull() {
    const [st, pay, tp, te] = await Promise.all([all('Students'), all('Payments'), all('TeacherPay'), all('Teachers')]);
    const rev = {}, earn = {}, paid = {}, mine = {};
    pay.forEach(p => { rev[p.TeacherID] = (rev[p.TeacherID] || 0) + p.Amount; earn[p.TeacherID] = (earn[p.TeacherID] || 0) + p.TeacherShare; });
    tp.forEach(p => { paid[p.TeacherID] = (paid[p.TeacherID] || 0) + p.Amount; });
    st.forEach(s => { (mine[s.TeacherID] = mine[s.TeacherID] || []).push(s); });
    return te.map(t => {
      const m = mine[t.Code] || [], revenue = rev[t.Code] || 0, earned = earn[t.Code] || 0, pd = paid[t.Code] || 0;
      return Object.assign({}, t, {studentCount: m.length, activeCount: m.filter(s => s.Status === 'Active').length,
        students: m.map(s => ({ID:s.ID, Name:s.Name, Status:s.Status, Country:s.Country, Version:s.Version})),
        revenue, earned, paid: pd, due: earned - pd, instituteIncome: revenue - earned});
    });
  }
  async function dashboard() {
    const [st, pay, tp, ex, te] = await Promise.all([all('Students'), all('Payments'), all('TeacherPay'), all('Expenses'), all('Teachers')]);
    const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
    const collected = sum(pay, p => p.Amount), salaries = sum(tp, p => p.Amount), other = sum(ex, e => e.Amount), m = today().slice(0, 7), monthly = {};
    pay.forEach(p => { const k = p.Date.slice(0, 7); (monthly[k] = monthly[k] || {inc:0, exp:0}).inc += p.Amount; });
    tp.forEach(p => { const k = p.Date.slice(0, 7); (monthly[k] = monthly[k] || {inc:0, exp:0}).exp += p.Amount; });
    ex.forEach(p => { const k = p.Date.slice(0, 7); (monthly[k] = monthly[k] || {inc:0, exp:0}).exp += p.Amount; });
    const paidThisMonth = new Set(pay.filter(p => p.Month === m).map(p => p.StudentID));
    return {
      totalStudents: st.length, activeStudents: st.filter(s => s.Status === 'Active').length,
      newThisMonth: st.filter(s => s.AdmissionDate.slice(0, 7) === m).length,
      teachers: te.length, pendingTeachers: te.filter(t => t.Status === 'Pending').length,
      income: collected, salaries, otherExpense: other, expense: salaries + other, net: collected - salaries - other,
      incomeThisMonth: (monthly[m] || {inc: 0}).inc,
      charts: builtinCharts(st).concat(await charts()), att: await attToday(),
      unpaid: st.filter(s => s.Status === 'Active' && !paidThisMonth.has(s.ID)).length,
      monthly: Object.keys(monthly).sort().slice(-12).map(k => Object.assign({month: k}, monthly[k]))
    };
  }
  function builtinCharts(st) {
    const count = k => { const m = {}; st.forEach(s => { const v = String(s[k] || '').trim(); if (v) m[v] = (m[v] || 0) + 1; }); return Object.keys(m).map(x => ({v:x, n:m[x]})).sort((a, b) => b.n - a.n); };
    return [{key:'country', entity:'Students', chart:'Bar', data: count('Country')}, {key:'version', entity:'Students', chart:'Pie', data: count('Version')}];
  }
  async function charts() {
    const out = [];
    for (const f of (await all('Fields')).filter(f => ENT[f.Entity] && f.Chart && f.Chart !== 'None')) {
      const cnt = {};
      (await all(f.Entity)).forEach(r => String(r[f.Label] || '').split(',').map(x => x.trim()).filter(Boolean).forEach(v => cnt[v] = (cnt[v] || 0) + 1));
      out.push({label: f.Label, entity: f.Entity, chart: f.Chart, data: Object.keys(cnt).map(k => ({v:k, n:cnt[k]}))});
    }
    return out;
  }

  /* ---------- invoice (HTML; the page turns it into a PDF) ---------- */
  async function invoiceHtml(payId) {
    const p = (await all('Payments')).find(x => x.PayID === payId); if (!p) throw new Error('Payment not found');
    const s = (await all('Students')).find(x => x.ID === p.StudentID) || {}, t = (await all('Teachers')).find(x => x.Code === p.TeacherID) || {}, set = await settings();
    const esc = x => String(x || '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const logo = /^https:\/\/[\w.-]+(:\d+)?$/.test(origin || '') ? '<img crossorigin="anonymous" src="' + esc(origin) + '/img/logo.png" alt="">' : '';
    return '<html><head><meta charset="utf-8"><style>' +
      'body{font-family:"Noto Serif Bengali","Noto Serif",serif;color:#0B2D36;margin:0;padding:28px}' +
      '.top{background:#0B2D36;color:#fff;padding:16px 22px;border-bottom:5px solid #D9902A}' +
      '.top img{height:70px;vertical-align:middle;margin-right:14px}.top b{font-size:22px;color:#D9902A}' +
      'table{width:100%;border-collapse:collapse;margin-top:18px}td,th{padding:9px 10px;border-bottom:1px solid #e4d9c4;text-align:left;font-size:14px}' +
      'th{background:#faf3e4}.tot{font-size:18px;font-weight:bold;color:#B5701A}.f{margin-top:30px;font-size:12px;color:#666;text-align:center}' +
      '</style></head><body><div class="top">' + logo + '<b>' + esc(set.name) + '</b><br><span style="font-size:12px">' + esc(set.address) + ' ' + esc(set.phone) + '</span></div>' +
      '<h2 style="margin:18px 0 0">ফি রশিদ / Fee Invoice</h2>' +
      '<table><tr><th>Invoice No / ইনভয়েস নং</th><td>' + esc(p.InvoiceNo) + '</td><th>Date / তারিখ</th><td>' + esc(p.Date) + '</td></tr>' +
      '<tr><th>Student / শিক্ষার্থী</th><td>' + esc(s.Name) + '</td><th>ID / আইডি</th><td>' + esc(s.ID) + '</td></tr>' +
      '<tr><th>Guardian / অভিভাবক</th><td>' + esc(s.Guardian) + '</td><th>Course / কোর্স</th><td>' + esc(s.Course) + '</td></tr>' +
      '<tr><th>Teacher / শিক্ষক</th><td>' + esc(t.Name) + '</td><th>Month / মাস</th><td>' + esc(p.Month) + '</td></tr>' +
      '<tr><th>Method / পদ্ধতি</th><td>' + esc(p.Method) + '</td><th>Amount / পরিমাণ</th><td class="tot">৳ ' + p.Amount.toLocaleString('en-US') + '</td></tr></table>' +
      '<div class="f">জাযাকাল্লাহু খাইরান — Thank you. This is a computer-generated invoice.' + (set.facebook ? '<br>Facebook: ' + esc(set.facebook) : '') + '</div></body></html>';
  }

  /* ---------- custom fields (dynamic columns live in the "extra" column) ---------- */
  async function fillAuto(entity, d) {
    for (const f of (await all('Fields')).filter(f => f.Entity === entity && f.Type === 'autoid')) d[f.Label] = await nextId('', 'f_' + f.FieldID, 1);
  }
  const reserved = entity => COL[entity].map(x => x.toLowerCase());
  async function addField(d) {
    if (!ENT[d.Entity]) throw new Error('Invalid entity');
    if (FTYPES.indexOf(d.Type) < 0) throw new Error('Invalid type');
    const label = String(d.Label || '').trim();
    if (!label || label.length > 40) throw new Error('Field name required (max 40 chars)');
    const fields = await all('Fields');
    if (reserved(d.Entity).indexOf(label.toLowerCase()) > -1 || fields.some(f => f.Entity === d.Entity && f.Label.toLowerCase() === label.toLowerCase())) throw new Error('A column with this name already exists');
    await add('Fields', {FieldID: await nextId('F-', 'field', 3), Entity: d.Entity, Label: label, Type: d.Type, Options: d.Options || '', Required: d.Required || 'No',
      Placeholder: d.Placeholder || '', ShowInTable: d.ShowInTable || 'Yes', Filter: d.Filter || 'No', Chart: d.Chart || 'None', Order: fields.length + 1});
    return true;
  }
  async function updField(d) {
    const fields = await all('Fields'), f = fields.find(x => x.FieldID === d.FieldID); if (!f) throw new Error('Field not found');
    const p = d.patch; delete p.Entity;
    if (p.Type && FTYPES.indexOf(p.Type) < 0) throw new Error('Invalid type');
    if (p.Label !== undefined && p.Label.trim() !== f.Label) {
      const label = p.Label.trim(); if (!label) throw new Error('Field name required');
      if (reserved(f.Entity).indexOf(label.toLowerCase()) > -1 || fields.some(x => x.Entity === f.Entity && x.Label.toLowerCase() === label.toLowerCase())) throw new Error('A column with this name already exists');
      // move the stored values to the new label name
      const m = f.Entity, rows = await all(m);
      for (const r of rows) if (r[f.Label] !== undefined && r[f.Label] !== '') { const id = r[COL[m][0]]; const cur = q(await db.from(TBL[m]).select('extra').eq(COL[m][0], id).maybeSingle()); const ex = Object.assign({}, cur && cur.extra || {}); ex[label] = ex[f.Label]; delete ex[f.Label]; q(await db.from(TBL[m]).update({extra: ex}).eq(COL[m][0], id)); }
      delete memo[m]; p.Label = label;
    } else delete p.Label;
    return update('Fields', d.FieldID, p);
  }
  async function upload(d) {
    if (!d.b64 || d.b64.length > 7000000) throw new Error('File too large (max ~5 MB) / ফাইল ৫ MB-এর বেশি');
    if (MIMES.indexOf(d.mime) < 0) throw new Error('This file type is not allowed (use image, PDF, Word, Excel or text)');
    const name = String(d.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80), path = crypto.randomUUID() + '-' + name;
    const r = await db.storage.from('uploads').upload(path, unb64(d.b64), {contentType: d.mime, upsert: false});
    if (r.error) throw new Error(r.error.message);
    const url = db.storage.from('uploads').getPublicUrl(path).data.publicUrl;
    return {url, name, id: path, img: url};
  }

  /* ---------- themes ---------- */
  async function ensureThemes() {
    const have = {}; (await all('Themes')).forEach(t => have[t.Word.toLowerCase()] = 1);
    const want = [['Active','#e3f3ea','#1f6b49','Active / সক্রিয়'],['Inactive','#f7e4e0','#a3301f','Inactive / নিষ্ক্রিয়'],['Pending','#fbefd3','#8a5d00','Pending / অপেক্ষমাণ'],['Paid','#dff0f2','#12454B','Paid / পরিশোধিত'],
      ['Unpaid','#f7e4e0','#a3301f','Unpaid / বাকি'],['Done','#e3f3ea','#1f6b49','Done / সম্পন্ন'],['Present','#e3f3ea','#1f6b49','Present / উপস্থিত'],['Absent','#f7e4e0','#a3301f','Absent / অনুপস্থিত'],
      ['Approved','#e3f3ea','#1f6b49','Approved / অনুমোদিত'],['Hidden','#f7e4e0','#a3301f','Hidden / লুকানো']].filter(w => !have[w[0].toLowerCase()]);
    if (!want.length) return;
    const ids = await nextIds('TH-', 'theme', 3, want.length);
    await addMany('Themes', want.map((w, i) => ({ThemeID: ids[i], Word: w[0], BgColor: w[1], TextColor: w[2], Description: w[3]})));
  }

  /* ---------- password reset by email OTP ---------- */
  async function requestReset(ident) {
    ident = String(ident || '').trim().toLowerCase(); if (!ident) return {ok:true};
    await ensureAdmin();
    const u = await findUser(ident);
    if (u && u.Email && !(await kvGet('rl:' + u.Username))) {
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      await kvSet('otp:' + u.Username, JSON.stringify({h: b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('otp|' + u.Username + '|' + code)))), a: 0}), 600);
      await kvSet('rl:' + u.Username, '1', 60);
      await sendMail(u.Email, 'As-Suffah Institute — password reset code / পাসওয়ার্ড রিসেট কোড',
        '<div style="font-family:serif;max-width:420px"><h3 style="color:#0B2D36">As-Suffah Institute</h3><p>আপনার পাসওয়ার্ড রিসেট কোড / Your reset code:</p><p style="font-size:28px;letter-spacing:6px;color:#B5701A"><b>' + code + '</b></p><p style="color:#666">১০ মিনিট পর্যন্ত বৈধ / Valid for 10 minutes. আপনি না চাইলে এটি উপেক্ষা করুন / Ignore if not requested.</p></div>');
    }
    return {ok:true};
  }
  async function confirmReset(ident, code, newPw) {
    if (!newPw || newPw.length < 6) return {ok:false, msg:'Password must be at least 6 characters'};
    const u = await findUser(ident), raw = u && await kvGet('otp:' + u.Username);
    if (!raw) return {ok:false, msg:'Code expired or invalid'};
    const o = JSON.parse(raw);
    if (o.a >= 5) { await kvDel('otp:' + u.Username); return {ok:false, msg:'Too many attempts'}; }
    const h = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('otp|' + u.Username + '|' + String(code).trim()))));
    if (o.h !== h) { o.a++; await kvSet('otp:' + u.Username, JSON.stringify(o), 600); return {ok:false, msg:'Wrong code'}; }
    await update('Users', u.Username, {PassHash: await hashPw(newPw)}); await kvDel('otp:' + u.Username);
    return {ok:true};
  }

  /* ---------- teachers: own login (email + password) ---------- */
  async function addTeacher(d) {
    const email = String(d.Email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new Error('Valid email required / সঠিক ইমেইল দিন');
    if (!d.pw || d.pw.length < 6) throw new Error('Password must be at least 6 characters / পাসওয়ার্ড কমপক্ষে ৬ অক্ষর');
    if ((await all('Users')).some(u => u.Username.toLowerCase() === email || String(u.Email).toLowerCase() === email)) throw new Error('This email is already used / এই ইমেইল আগে ব্যবহৃত');
    const pw = d.pw; delete d.pw;
    await fillAuto('Teachers', d);
    d.Code = await nextId('T-', 'teacher', 3); d.Status = 'Active'; d.Email = email;
    await add('Teachers', d);
    await add('Users', {Username: email, FullName: d.Name, Email: email, Role:'Teacher', ReadOnly:'No', Pages:'teacher', TeacherCode: d.Code, Phone: d.Phone || '', PassHash: await hashPw(pw)});
    return d.Code;
  }
  async function updTeacher(d) {
    const p = d.patch || {}, pw = p.pw; delete p.pw;
    if (pw && pw.length < 6) throw new Error('Password must be at least 6 characters / পাসওয়ার্ড কমপক্ষে ৬ অক্ষর');
    const users = await all('Users'), u = users.find(x => x.TeacherCode === d.Code);
    if (p.Email !== undefined) {
      p.Email = String(p.Email).trim().toLowerCase();
      if (p.Email) {
        if (!EMAIL_RE.test(p.Email)) throw new Error('Valid email required / সঠিক ইমেইল দিন');
        if (users.some(x => x.TeacherCode !== d.Code && (x.Username.toLowerCase() === p.Email || String(x.Email).toLowerCase() === p.Email))) throw new Error('This email is already used / এই ইমেইল আগে ব্যবহৃত');
      }
    }
    await update('Teachers', d.Code, p);
    if (u) {
      const up = {};
      if (p.Email && p.Email !== u.Username) { up.Username = p.Email; up.Email = p.Email; }
      if (p.Name) up.FullName = p.Name;
      if (p.Phone !== undefined) up.Phone = p.Phone;
      if (pw) up.PassHash = await hashPw(pw);
      if (Object.keys(up).length) await update('Users', u.Username, up);
    } else if (p.Email && pw) {
      await add('Users', {Username: p.Email, FullName: p.Name || '', Email: p.Email, Role:'Teacher', ReadOnly:'No', Pages:'teacher', TeacherCode: d.Code, Phone: p.Phone || '', PassHash: await hashPw(pw)});
    }
    return true;
  }

  /* ---------- class schedule, attendance, timing ---------- */
  async function tdash(me) {
    const code = me.teacherCode, now = nowDhaka();
    const st = (await all('Students')).filter(s => s.TeacherID === code), byId = {}; st.forEach(s => byId[s.ID] = s);
    const cls = (await all('Classes')).filter(c => c.TeacherID === code && byId[c.StudentID]);
    const slim = c => ({ClassID:c.ClassID, Date:c.Date, Time:c.Time, StudentID:c.StudentID, Name:byId[c.StudentID].Name, StudentStatus:c.StudentStatus, StudentReason:c.StudentReason,
      TeacherStatus:c.TeacherStatus, TeacherReason:c.TeacherReason, MarkedAt:c.MarkedAt, StartedAt:c.StartedAt, EndedAt:c.EndedAt, Minutes:c.Minutes, MeetLink:byId[c.StudentID].MeetLink, open: c.Date === now.date && now.time >= c.Time});
    const asc = (a, b) => (a.Date + a.Time) < (b.Date + b.Time) ? -1 : 1, next = {};
    cls.filter(c => c.Date >= now.date).sort(asc).forEach(c => { if (!next[c.StudentID]) next[c.StudentID] = {Date:c.Date, Time:c.Time}; });
    return {now, counts: {total: st.length, active: st.filter(s => s.Status === 'Active').length, inactive: st.filter(s => s.Status !== 'Active').length},
      students: st.map(s => ({ID:s.ID, Name:s.Name, Status:s.Status, next: next[s.ID] || null})),
      today: cls.filter(c => c.Date === now.date && byId[c.StudentID].Status === 'Active').sort(asc).map(slim),
      upcoming: cls.filter(c => c.Date > now.date).sort(asc).slice(0, 40).map(slim),
      past: cls.filter(c => c.Date < now.date).sort((a, b) => asc(b, a)).slice(0, 40).map(slim)};
  }
  function attPatch(d) {
    const ok = v => v === '' || v === 'Present' || v === 'Absent';
    const p = {StudentStatus: d.StudentStatus || '', TeacherStatus: d.TeacherStatus || '', StudentReason: String(d.StudentReason || '').slice(0, 200), TeacherReason: String(d.TeacherReason || '').slice(0, 200)};
    if (!ok(p.StudentStatus) || !ok(p.TeacherStatus)) throw new Error('Invalid status');
    if (p.StudentStatus !== 'Absent') p.StudentReason = '';
    if (p.TeacherStatus !== 'Absent') p.TeacherReason = '';
    return p;
  }
  async function attSave(me, d) {
    const c = (await all('Classes')).find(x => x.ClassID === d.ClassID);
    if (!c || c.TeacherID !== me.teacherCode) throw new Error('Class not found');
    const now = nowDhaka();
    if (c.Date < now.date) throw new Error('এই দিনের এন্ট্রির সময় শেষ (রাত ১২টার পর আর হয় না) / Entry closed after midnight');
    if (c.Date > now.date || now.time < c.Time) throw new Error('এখনো ক্লাসের সময় হয়নি / Class has not started yet');
    const p = attPatch(d);
    if (!p.TeacherStatus) throw new Error('Select teacher present/absent / শিক্ষক উপস্থিত না অনুপস্থিত বাছুন');
    if (p.TeacherStatus === 'Present' && !p.StudentStatus) throw new Error('Select student present/absent / শিক্ষার্থী উপস্থিত না অনুপস্থিত বাছুন');
    p.MarkedAt = now.date + ' ' + now.time; p.MarkedBy = me.username;
    await update('Classes', c.ClassID, p); return {MarkedAt: p.MarkedAt};
  }
  async function addClasses(d) {
    const s = (await all('Students')).find(x => x.ID === d.StudentID); if (!s) throw new Error('Student not found');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.Date || '') || !/^\d{2}:\d{2}$/.test(d.Time || '')) throw new Error('Date and time required / তারিখ ও সময় দিন');
    const days = String(d.Days || '').split(',').filter(x => x !== '').map(Number), weeks = Math.min(Math.max(Number(d.Weeks) || 4, 1), 26), dates = [];
    if (!days.length) dates.push(d.Date);
    else { const start = new Date(d.Date + 'T00:00:00Z').getTime(); for (let i = 0; i < weeks * 7; i++) { const x = new Date(start + i * 86400000); if (days.indexOf(x.getUTCDay()) > -1) dates.push(x.toISOString().slice(0, 10)); } }
    const have = {}; (await all('Classes')).forEach(c => have[c.StudentID + c.Date + c.Time] = 1);
    const fresh = dates.filter(x => !have[s.ID + x + d.Time]).slice(0, 200);
    if (!fresh.length) return {added: 0, skipped: dates.length};
    const ids = await nextIds('CL-', 'class', 5, fresh.length);
    await addMany('Classes', fresh.map((x, i) => ({ClassID: ids[i], Date: x, Time: d.Time, StudentID: s.ID, TeacherID: s.TeacherID})));
    return {added: fresh.length, skipped: dates.length - fresh.length};
  }
  async function updClass(me, d) {
    const p = d.patch || {}, out = attPatch(p);
    if (p.Date !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(p.Date)) throw new Error('Invalid date'); out.Date = p.Date; }
    if (p.Time !== undefined) { if (!/^\d{2}:\d{2}$/.test(p.Time)) throw new Error('Invalid time'); out.Time = p.Time; }
    if (p.Minutes !== undefined) out.Minutes = Math.max(0, Number(p.Minutes) || 0);
    if (out.StudentStatus || out.TeacherStatus) { const n = nowDhaka(); out.MarkedAt = n.date + ' ' + n.time; out.MarkedBy = me.username; }
    await update('Classes', d.ClassID, out); return true;
  }
  async function attToday() {
    const t = today(), cls = (await all('Classes')).filter(c => c.Date === t), sn = {}, tn = {};
    (await all('Students')).forEach(s => sn[s.ID] = s.Name); (await all('Teachers')).forEach(x => tn[x.Code] = x.Name);
    const absences = [];
    cls.sort((a, b) => a.Time < b.Time ? -1 : 1).forEach(c => {
      if (c.TeacherStatus === 'Absent') absences.push({Time:c.Time, who:'T', Name: tn[c.TeacherID] || c.TeacherID, Reason: c.TeacherReason});
      if (c.StudentStatus === 'Absent') absences.push({Time:c.Time, who:'S', Name: sn[c.StudentID] || c.StudentID, Reason: c.StudentReason});
    });
    return {today: cls.length, sPresent: cls.filter(c => c.StudentStatus === 'Present').length, sAbsent: cls.filter(c => c.StudentStatus === 'Absent').length,
      tAbsent: cls.filter(c => c.TeacherStatus === 'Absent').length, pending: cls.filter(c => !c.TeacherStatus).length, absences: absences.slice(0, 50)};
  }
  async function clsOwn(me, d) {
    const c = (await all('Classes')).find(x => x.ClassID === d.ClassID);
    if (!c || c.TeacherID !== me.teacherCode) throw new Error('Class not found');
    const now = nowDhaka();
    if (c.Date < now.date) throw new Error('এই দিনের এন্ট্রির সময় শেষ / Entry closed');
    if (c.Date > now.date || now.time < c.Time) throw new Error('এখনো ক্লাসের সময় হয়নি / Class has not started yet');
    return c;
  }
  async function clsStart(me, d) {
    const c = await clsOwn(me, d);
    if (c.EndedAt) throw new Error('ক্লাস আগেই শেষ হয়েছে / Class already ended');
    if (c.StartedAt) return {StartedAt: c.StartedAt};
    const s = stamp(); await update('Classes', c.ClassID, {StartedAt: s}); return {StartedAt: s};
  }
  async function clsEnd(me, d) {
    const c = await clsOwn(me, d);
    if (!c.StartedAt) throw new Error('আগে ক্লাস শুরু করুন / Start the class first');
    if (c.EndedAt) return {EndedAt: c.EndedAt, Minutes: c.Minutes};
    const e = stamp(), min = Math.max(1, Math.round((new Date(e) - new Date(c.StartedAt)) / 60000));
    await update('Classes', c.ClassID, {EndedAt: e, Minutes: min}); return {EndedAt: e, Minutes: min};
  }
  async function classHours() {
    const tn = {}; (await all('Teachers')).forEach(t => tn[t.Code] = t.Name); const m = {};
    (await all('Classes')).forEach(c => {
      const k = c.Date.slice(0, 7) + '|' + c.TeacherID;
      const o = m[k] = m[k] || {Month: c.Date.slice(0, 7), Teacher: tn[c.TeacherID] || c.TeacherID, Scheduled:0, Held:0, Minutes:0, TeacherAbsent:0};
      o.Scheduled++; if (c.Minutes > 0) { o.Held++; o.Minutes += c.Minutes; } if (c.TeacherStatus === 'Absent') o.TeacherAbsent++;
    });
    return Object.keys(m).map(k => m[k]).sort((a, b) => a.Month < b.Month ? 1 : a.Month > b.Month ? -1 : 0);
  }

  /* ---------- registration, own profile ---------- */
  async function regFields() { return (await all('Fields')).filter(f => f.Entity === 'Teachers' && f.Type !== 'file' && f.Type !== 'autoid').sort((a, b) => a.Order - b.Order); }
  async function getRegForm() { return {fields: await regFields()}; }
  async function registerTeacher(d) {
    d = d || {};
    const k = 'reg:' + today() + dhaka().hour, n = Number(await kvGet(k) || 0);
    if (n >= 30) return {ok:false, msg:'Too many requests, try again later / পরে চেষ্টা করুন'};
    await kvSet(k, n + 1, 3600);
    const name = String(d.Name || '').trim().slice(0, 80), email = String(d.Email || '').trim().toLowerCase(), phone = String(d.Phone || '').trim().slice(0, 20), pw = String(d.pw || '');
    if (!name) return {ok:false, msg:'Name required / নাম দিন'};
    if (!EMAIL_RE.test(email)) return {ok:false, msg:'Valid email required / সঠিক ইমেইল দিন'};
    if (normPhone(phone).length < 10) return {ok:false, msg:'Valid phone number required / সঠিক ফোন নম্বর দিন'};
    if (pw.length < 6) return {ok:false, msg:'Password must be at least 6 characters / পাসওয়ার্ড কমপক্ষে ৬ অক্ষর'};
    await ensureAdmin();
    const users = await all('Users'), teachers = await all('Teachers');
    if (users.some(u => u.Username.toLowerCase() === email || String(u.Email).toLowerCase() === email) || teachers.some(t => String(t.Email).toLowerCase() === email)) return {ok:false, msg:'This email is already registered / এই ইমেইল আগে নিবন্ধিত'};
    const np = normPhone(phone);
    if (teachers.some(t => normPhone(t.Phone) === np) || users.some(u => normPhone(u.Phone) === np)) return {ok:false, msg:'This phone number is already registered / এই ফোন নম্বর আগে নিবন্ধিত'};
    const code = await nextId('T-', 'teacher', 3);
    const rec = {Code: code, Name: name, Phone: phone, Email: email, ClassesPerWeek: 0, SharePercent: 50, Status: 'Pending',
      Version: String(d.Version || '').trim().slice(0, 80), Country: String(d.Country || '').trim().slice(0, 80), FreeTime: String(d.FreeTime || '').trim().slice(0, 120)};
    for (const f of await regFields()) { const v = String(d[f.Label] || '').trim().slice(0, 300); if (f.Required === 'Yes' && !v) return {ok:false, msg: f.Label + ' required / আবশ্যক'}; rec[f.Label] = v; }
    await fillAuto('Teachers', rec);
    await add('Teachers', rec);
    await add('Users', {Username: email, FullName: name, Email: email, Phone: phone, Role:'Teacher', ReadOnly:'No', Pages:'teacher', TeacherCode: code, PassHash: await hashPw(pw)});
    try {
      const esc = x => String(x).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
      for (const u of users.filter(u => u.Role === 'Admin' && u.Email)) await sendMail(u.Email, 'New teacher registration / নতুন শিক্ষকের রেজিস্ট্রেশন',
        '<p>' + esc(name) + ' (' + esc(email) + ', ' + esc(phone) + ') রেজিস্ট্রেশন করেছেন। শিক্ষক পেজ থেকে অনুমোদন করুন। / registered as a teacher; please approve in the Teachers page.</p>');
    } catch (e) {}
    return {ok:true};
  }
  const OWN = ['Name','Phone','Version','Country','FreeTime'];
  async function ownKeys() { return OWN.concat((await all('Fields')).filter(f => f.Entity === 'Teachers' && f.Type !== 'autoid').map(f => f.Label)); }
  async function myProfile(me) {
    const t = (await all('Teachers')).find(x => x.Code === me.teacherCode); if (!t) throw new Error('Profile not found');
    const o = {Email: t.Email}; (await ownKeys()).forEach(k => o[k] = t[k] === undefined ? '' : t[k]); return o;
  }
  async function saveMyProfile(me, d) {
    const patch = {}; (await ownKeys()).forEach(k => { if (d[k] !== undefined) patch[k] = String(d[k]).trim().slice(0, 300); });
    if (patch.Name !== undefined && !patch.Name) throw new Error('Name required / নাম দিন');
    if (patch.Phone !== undefined) {
      const np = normPhone(patch.Phone);
      if (np.length < 10) throw new Error('Valid phone number required / সঠিক ফোন নম্বর দিন');
      if ((await all('Teachers')).some(t => t.Code !== me.teacherCode && normPhone(t.Phone) === np) || (await all('Users')).some(u => u.TeacherCode !== me.teacherCode && normPhone(u.Phone) === np)) throw new Error('This phone number is already registered / এই ফোন নম্বর আগে নিবন্ধিত');
    }
    await update('Teachers', me.teacherCode, patch);
    const up = {}; if (patch.Name) up.FullName = patch.Name; if (patch.Phone !== undefined) up.Phone = patch.Phone;
    if (Object.keys(up).length) await update('Users', me.username, up);
    return true;
  }

  /* ---------- website content + public data ---------- */
  function cmsMeta(sheet) { if (!CMS[sheet]) throw new Error('Unknown list'); return CMS[sheet]; }
  async function pubDrop() { await kvDel('pub'); }
  async function cmsAdd(d) {
    const m = cmsMeta(d.sheet), r = d.row || {};
    r[COL[d.sheet][0]] = await nextId(m[0], 'cms_' + d.sheet, m[1]);
    if (d.sheet === 'Reviews') { r.Date = today(); r.Status = r.Status || 'Approved'; }
    await add(d.sheet, r); await pubDrop(); return true;
  }
  async function getPublic() {
    const hit = await kvGet('pub'); if (hit) return JSON.parse(hit);
    const st = (await all('Students')).filter(s => s.Status === 'Active'), countries = {};
    st.forEach(s => { const k = String(s.Country || '').split('/')[0].trim().toLowerCase(); if (k) countries[k] = 1; });
    const rev = (await all('Reviews')).filter(r => r.Status === 'Approved'), rated = rev.filter(r => r.Rating > 0);
    const out = {
      stats: {students: st.length, countries: Object.keys(countries).length, reviews: rev.length, rating: rated.length ? Math.round(rated.reduce((a, r) => a + r.Rating, 0) / rated.length * 10) / 10 : 0},
      banners: (await all('Banners')).filter(b => b.Show !== 'No' && b.Image).sort(byOrder).map(b => ({Image:b.Image, Title:b.Title, Link:b.Link})),
      board: (await all('Board')).filter(b => b.Show !== 'No').sort(byOrder).map(b => ({Name:b.Name, Role:b.Role, Photo:b.Photo})),
      reviews: rev.slice(-12).reverse().map(r => ({Name:r.Name, Country:r.Country, Rating:r.Rating, Text:r.Text}))
    };
    await kvSet('pub', JSON.stringify(out), 300); return out;
  }
  async function submitReview(d) {
    d = d || {};
    const k = 'rv:' + today() + dhaka().hour, n = Number(await kvGet(k) || 0); if (n >= 20) return {ok:false};
    const name = String(d.Name || '').trim().slice(0, 60), text = String(d.Text || '').trim().slice(0, 600), rating = Math.round(Number(d.Rating) || 0);
    if (name.length < 2 || text.length < 10 || rating < 1 || rating > 5) return {ok:false};
    await kvSet(k, n + 1, 3600);
    await add('Reviews', {ReviewID: await nextId('RV-', 'cms_Reviews', 4), Name:name, Country: String(d.Country || '').trim().slice(0, 60), Rating:rating, Text:text, Status:'Pending', Date: today()});
    return {ok:true};
  }
  return {getPublic, submitReview, login, logout, api, requestReset, confirmReset, registerTeacher, getRegForm};
}
