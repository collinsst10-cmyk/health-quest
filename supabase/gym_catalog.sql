-- Apply after the existing schema. Grant roles via the Supabase SQL editor.
begin;

create table if not exists public.gym_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role = 'admin')
);
alter table public.gym_roles enable row level security;
revoke all on public.gym_roles from anon, authenticated;
grant select on public.gym_roles to authenticated;
drop policy if exists "gym read own role" on public.gym_roles;
create policy "gym read own role" on public.gym_roles for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.gym_catalog (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,79}$' and id not like 'custom-%'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 20000),
  updated_at timestamptz not null default now()
);
alter table public.gym_catalog enable row level security;
revoke all on public.gym_catalog from anon, authenticated;
grant select on public.gym_catalog to anon, authenticated;
grant insert, update on public.gym_catalog to authenticated;
drop policy if exists "gym catalog public read" on public.gym_catalog;
create policy "gym catalog public read" on public.gym_catalog for select to anon, authenticated using (true);
drop policy if exists "gym catalog admin create" on public.gym_catalog;
create policy "gym catalog admin create" on public.gym_catalog for insert to authenticated
  with check (exists (select 1 from public.gym_roles where user_id = (select auth.uid()) and role = 'admin'));
drop policy if exists "gym catalog admin update" on public.gym_catalog;
create policy "gym catalog admin update" on public.gym_catalog for update to authenticated
  using (exists (select 1 from public.gym_roles where user_id = (select auth.uid()) and role = 'admin'))
  with check (exists (select 1 from public.gym_roles where user_id = (select auth.uid()) and role = 'admin'));

commit;

