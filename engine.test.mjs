import { computeOverlap, sessionsFromEvents, matchIdentity, reconcile, mergeIntervals } from './engine.mjs';
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (a === b) pass++; else { fail++; console.log(`FAIL: ${m} (got ${a}, want ${b})`); } };
const T = (h, m) => `2026-12-01T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`;   // UTC
const S = (role, a, b, v = 'verified') => ({role, joined_at: a, left_at: b, verification: v});
const mins = (r) => r.verified_seconds / 60;

// the example from the spec: T 10:00–10:45, S 10:05–10:25 and 10:30–10:45  => 20 + 15 = 35
let r = computeOverlap([S('teacher', T(10, 0), T(10, 45)), S('student', T(10, 5), T(10, 25)), S('student', T(10, 30), T(10, 45))]);
eq(mins(r), 35, 'spec example = 35 min'); eq(r.intervals.length, 2, 'two overlapping sessions'); eq(r.intervals[0].seconds, 1200, 'first 20 min'); eq(r.intervals[1].seconds, 900, 'second 15 min'); eq(r.status, 'verified', 'status verified');
// 1 teacher before student / 2 student before teacher / 3 together
eq(mins(computeOverlap([S('teacher', T(10, 0), T(11, 0)), S('student', T(10, 10), T(11, 0))])), 50, 'teacher first');
eq(mins(computeOverlap([S('student', T(10, 0), T(11, 0)), S('teacher', T(10, 10), T(11, 0))])), 50, 'student first');
eq(mins(computeOverlap([S('teacher', T(10, 0), T(11, 0)), S('student', T(10, 0), T(11, 0))])), 60, 'together');
// 5 teacher leaves and rejoins: T 10:00–10:20, 10:30–11:00 ; S 10:00–11:00 => 20 + 30
eq(mins(computeOverlap([S('teacher', T(10, 0), T(10, 20)), S('teacher', T(10, 30), T(11, 0)), S('student', T(10, 0), T(11, 0))])), 50, 'teacher rejoin');
// 6 both leave at different times: T 10:00–10:40, S 10:00–10:55 => 40
eq(mins(computeOverlap([S('teacher', T(10, 0), T(10, 40)), S('student', T(10, 0), T(10, 55))])), 40, 'different leave times');
// rules 1 & 2: alone = 0
eq(mins(computeOverlap([S('teacher', T(10, 0), T(11, 0))])), 0, 'teacher alone = 0');
eq(mins(computeOverlap([S('student', T(10, 0), T(11, 0))])), 0, 'student alone = 0');
eq(mins(computeOverlap([S('teacher', T(10, 0), T(10, 10)), S('student', T(10, 20), T(10, 30))])), 0, 'never together = 0');
// never count the same time twice: same person on two devices
eq(mins(computeOverlap([S('teacher', T(10, 0), T(11, 0)), S('student', T(10, 0), T(10, 40)), S('student', T(10, 20), T(11, 0))])), 60, 'two devices counted once');
eq(JSON.stringify(mergeIntervals([[5, 9], [1, 3], [2, 6]])), '[[1,9]]', 'merge');
// 7 duplicate webhook event
const ev = (id, type, key, t, role) => ({provider_event_id: id, type, participant_key: key, timestamp: t, role, verification: 'verified'});
const base = [ev('1', 'joined', 'T', T(10, 0), 'teacher'), ev('2', 'joined', 'S', T(10, 5), 'student'), ev('3', 'left', 'S', T(10, 25), 'student'), ev('4', 'joined', 'S', T(10, 30), 'student'), ev('5', 'left', 'T', T(10, 45), 'teacher'), ev('6', 'left', 'S', T(10, 45), 'student')];
let sess = sessionsFromEvents(base); eq(mins(computeOverlap(sess.sessions)), 35, 'events -> 35 min');
sess = sessionsFromEvents([...base, base[1], base[2], base[1]]); eq(mins(computeOverlap(sess.sessions)), 35, 'duplicate events change nothing');
eq(sessionsFromEvents([...base].reverse()).sessions.length, 3, 'out-of-order events still pair correctly');
eq(mins(computeOverlap(sessionsFromEvents([...base].reverse()).sessions)), 35, 'out-of-order = 35');
eq(sessionsFromEvents([ev('9', 'left', 'S', T(10, 0), 'student')]).flags[0], 'leave_without_join_ignored', 'orphan leave ignored');
// 8 meeting ends unexpectedly (no leave events): closed at the provider's meeting end, but NOT "verified" yet
sess = sessionsFromEvents([ev('1', 'joined', 'T', T(10, 0), 'teacher'), ev('2', 'joined', 'S', T(10, 10), 'student')]);
r = computeOverlap(sess.sessions, {endedAt: T(10, 40)}); eq(mins(r), 30, 'unexpected end closes at meeting end'); eq(r.status, 'pending', 'unexpected end -> pending, not verified');
r = computeOverlap(sess.sessions); eq(mins(r), 0, 'open sessions without any end are not counted'); eq(r.status, 'pending', 'open without end -> pending');
// live timer uses "now" only while running
r = computeOverlap(sess.sessions, {now: T(10, 25)}); eq(mins(r), 15, 'live timer = 15 min'); eq(r.status, 'live', 'live status');
// 9 provider's final report arrives late and replaces the event result
const evRes = computeOverlap(sessionsFromEvents(base.slice(0, 5)).sessions, {endedAt: T(10, 45)});
const fin = reconcile(evRes, [S('teacher', T(10, 0), T(10, 45)), S('student', T(10, 5), T(10, 25)), S('student', T(10, 30), T(10, 44))]);
eq(mins(fin.result), 34, 'final report 34 min'); eq(fin.needs_review, false, 'within a minute'); eq(fin.source, 'provider_final', 'source');
// identity: display name alone is never proof
const teacher = {email: 'Teacher@Mail.com'}, student = {email: 'kid@mail.com'};
eq(matchIdentity({signedIn: true, email: 'teacher@mail.com'}, teacher, student).verification, 'verified', 'teacher verified by e-mail (case-insensitive)');
eq(matchIdentity({signedIn: true, email: 'kid@mail.com'}, teacher, student).role, 'student', 'student matched');
eq(matchIdentity({signedIn: false, displayName: 'Hasan'}, teacher, student).verification, 'pending', 'name only = pending');
eq(matchIdentity({signedIn: false, email: 'kid@mail.com'}, teacher, student).verification, 'pending', 'unsigned e-mail claim = pending');
eq(matchIdentity({signedIn: true, email: 'other@mail.com'}, teacher, student).verification, 'rejected', 'another signed-in person is rejected');
// unverified participants never add to the official number
r = computeOverlap([S('teacher', T(10, 0), T(11, 0)), S('student', T(10, 0), T(11, 0), 'pending')]);
eq(r.verified_seconds, 0, 'pending student adds nothing'); eq(r.unverified_extra_seconds, 3600, 'shown separately to admin'); eq(r.status, 'pending', 'pending status');
eq(computeOverlap([]).status, 'none', 'no sessions');
// Dhaka display: stored UTC, shown +6
eq(new Date(T(10, 0)).toLocaleTimeString('en-GB', {timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit'}), '16:00', 'UTC 10:00 shows 16:00 Dhaka');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
