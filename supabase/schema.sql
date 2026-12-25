-- ตารางเก็บข้อมูลทุกชุดของ TMS (collection = col, เอกสาร = data)
create table public.docs (
  col text not null, id text not null, data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(), primary key (col, id));
create index docs_col_updated_idx on public.docs (col, updated_at desc);
create or replace function public.docs_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
create trigger docs_touch_trg before insert or update on public.docs for each row execute function public.docs_touch();
alter table public.docs enable row level security;
revoke all on public.docs from anon;
-- is_tms_user / is_tms_admin: อ่าน col='users' เทียบกับอีเมลที่ล็อกอิน (ดู migration ในโปรเจกต์)
-- นโยบาย: อ่านได้เฉพาะผู้ใช้ที่มีชื่อในรายชื่อ, แก้ข้อมูลผู้ใช้ (col='users') ได้เฉพาะ Admin
alter publication supabase_realtime add table public.docs;
alter table public.docs replica identity full;
