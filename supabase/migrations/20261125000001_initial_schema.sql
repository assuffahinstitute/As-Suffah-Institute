create table public.students (
  "ID" text primary key,
  "Name" text not null default '',
  "Guardian" text not null default '',
  "Phone" text not null default '',
  "Course" text not null default '',
  "Version" text not null default '',
  "Country" text not null default '',
  "TeacherID" text not null default '',
  "MonthlyFee" numeric not null default 0,
  "Status" text not null default '',
  "AdmissionDate" text not null default '',
  "Notes" text not null default '',
  "MeetLink" text not null default '',
  extra jsonb not null default '{}'::jsonb,
  _seq bigserial not null
);
create table public.teachers (
  "Code" text primary key,
  "Name" text not null default '',
  "Phone" text not null default '',
  "Email" text not null default '',
  "Version" text not null default '',
  "Country" text not null default '',
  "FreeTime" text not null default '',
  "ClassesPerWeek" numeric not null default 0,
  "SharePercent" numeric not null default 50,
  "Status" text not null default '',
  extra jsonb not null default '{}'::jsonb,
  _seq bigserial not null
);
create table public.payments (
  "PayID" text primary key,
  "Date" text not null default '',
  "StudentID" text not null default '',
  "Month" text not null default '',
  "Amount" numeric not null default 0,
  "TeacherID" text not null default '',
  "TeacherShare" numeric not null default 0,
  "InstituteShare" numeric not null default 0,
  "InvoiceNo" text not null default '',
  "Method" text not null default '',
  _seq bigserial not null
);
create table public.teacher_pay (
  "PayID" text primary key,
  "Date" text not null default '',
  "TeacherID" text not null default '',
  "Amount" numeric not null default 0,
  "Note" text not null default '',
  _seq bigserial not null
);
create table public.expenses (
  "ExpID" text primary key,
  "Date" text not null default '',
  "Category" text not null default '',
  "Amount" numeric not null default 0,
  "Note" text not null default '',
  extra jsonb not null default '{}'::jsonb,
  _seq bigserial not null
);
create table public.app_users (
  "Username" text primary key,
  "FullName" text not null default '',
  "Email" text not null default '',
  "Role" text not null default '',
  "ReadOnly" text not null default '',
  "Pages" text not null default '',
  "PassHash" text not null default '',
  "TeacherCode" text not null default '',
  "Phone" text not null default '',
  _seq bigserial not null
);
create table public.classes (
  "ClassID" text primary key,
  "Date" text not null default '',
  "Time" text not null default '',
  "StudentID" text not null default '',
  "TeacherID" text not null default '',
  "StudentStatus" text not null default '',
  "StudentReason" text not null default '',
  "TeacherStatus" text not null default '',
  "TeacherReason" text not null default '',
  "MarkedAt" text not null default '',
  "MarkedBy" text not null default '',
  "StartedAt" text not null default '',
  "EndedAt" text not null default '',
  "Minutes" numeric not null default 0,
  _seq bigserial not null
);
create table public.fields (
  "FieldID" text primary key,
  "Entity" text not null default '',
  "Label" text not null default '',
  "Type" text not null default '',
  "Options" text not null default '',
  "Required" text not null default '',
  "Placeholder" text not null default '',
  "ShowInTable" text not null default '',
  "Filter" text not null default '',
  "Chart" text not null default '',
  "Order" numeric not null default 0,
  _seq bigserial not null
);
create table public.themes (
  "ThemeID" text primary key,
  "Word" text not null default '',
  "BgColor" text not null default '',
  "TextColor" text not null default '',
  "Description" text not null default '',
  _seq bigserial not null
);
create table public.banners (
  "BannerID" text primary key,
  "Image" text not null default '',
  "Title" text not null default '',
  "Link" text not null default '',
  "Order" numeric not null default 0,
  "Show" text not null default '',
  _seq bigserial not null
);
create table public.board (
  "MemberID" text primary key,
  "Name" text not null default '',
  "Role" text not null default '',
  "Photo" text not null default '',
  "Order" numeric not null default 0,
  "Show" text not null default '',
  _seq bigserial not null
);
create table public.reviews (
  "ReviewID" text primary key,
  "Name" text not null default '',
  "Country" text not null default '',
  "Rating" numeric not null default 0,
  "Text" text not null default '',
  "Status" text not null default '',
  "Date" text not null default '',
  _seq bigserial not null
);
create table public.settings (key text primary key, value text not null default '');
create table public.counters (name text primary key, n bigint not null default 0);
create table public.sessions (token text primary key, data jsonb not null, expires_at timestamptz not null);
create table public.kv (key text primary key, value text not null default '', expires_at timestamptz);
create index on public.sessions (expires_at);
create index on public.classes ("TeacherID","Date");
create index on public.classes ("StudentID");
create index on public.students ("TeacherID");
create index on public.payments ("StudentID");
create or replace function public.next_ids(p_name text, p_count int) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into public.counters(name, n) values (p_name, p_count)
  on conflict (name) do update set n = public.counters.n + p_count returning n into v;
  return v - p_count;
end $$;
do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
    execute format('revoke all on public.%I from anon, authenticated', r.tablename);
  end loop;
end $$;
revoke all on function public.next_ids(text,int) from public, anon, authenticated;
grant execute on function public.next_ids(text,int) to service_role;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads','uploads', true, 5242880, array['image/png','image/jpeg','image/gif','image/webp','application/pdf','text/plain','text/csv','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
