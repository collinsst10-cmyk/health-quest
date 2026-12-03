-- 관리자 접속 허용 계정(구글 등 로그인 이메일) — gym_catalog.sql 다음에 실행. 여러 번 실행해도 안전하다.
-- 관리자 판별: gym_roles 에 admin 으로 등록된 사용자이거나, 로그인 이메일이 gym_admin_emails 에 있는 사용자.
-- 이메일은 Supabase 가 확인한 로그인 이메일(JWT)로 비교한다. 구글 로그인 이메일은 구글이 확인한 주소다.
begin;

create table if not exists public.gym_admin_emails (
  email text primary key check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  added_at timestamptz not null default now()
);
alter table public.gym_admin_emails enable row level security;
revoke all on public.gym_admin_emails from anon, authenticated;
grant select, insert, delete on public.gym_admin_emails to authenticated;

create or replace function public.is_gym_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.gym_roles where user_id = auth.uid() and role = 'admin')
    or exists (select 1 from public.gym_admin_emails where email = lower(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;
revoke all on function public.is_gym_admin() from public, anon;
grant execute on function public.is_gym_admin() to authenticated;

drop policy if exists "gym admin emails read" on public.gym_admin_emails;
create policy "gym admin emails read" on public.gym_admin_emails for select to authenticated using (public.is_gym_admin());
drop policy if exists "gym admin emails add" on public.gym_admin_emails;
create policy "gym admin emails add" on public.gym_admin_emails for insert to authenticated with check (public.is_gym_admin());
drop policy if exists "gym admin emails remove" on public.gym_admin_emails;
-- 자기 자신은 지울 수 없게 해서 마지막 관리자가 실수로 잠기는 것을 막는다.
create policy "gym admin emails remove" on public.gym_admin_emails for delete to authenticated
  using (public.is_gym_admin() and email <> lower(coalesce(auth.jwt() ->> 'email', '')));

-- 도감 쓰기 권한도 같은 판별 함수를 쓴다.
drop policy if exists "gym catalog admin create" on public.gym_catalog;
create policy "gym catalog admin create" on public.gym_catalog for insert to authenticated with check (public.is_gym_admin());
drop policy if exists "gym catalog admin update" on public.gym_catalog;
create policy "gym catalog admin update" on public.gym_catalog for update to authenticated
  using (public.is_gym_admin()) with check (public.is_gym_admin());

commit;
