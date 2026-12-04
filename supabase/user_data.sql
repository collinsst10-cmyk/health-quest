-- =========================================================
-- 용원헬스 · 회원별 운동 기록 저장소 (schema.sql 다음에 실행). 여러 번 실행해도 안전하다.
--
-- 로그인한 회원의 운동 기록·루틴·신체 기록·설정을 계정에 보관해
-- 어느 기기에서 로그인해도 같은 기록이 보이게 한다.
--  · 항목 하나(세션 하나, 루틴 하나 …)가 한 행이다. 기기마다 바뀐 항목만 올리고 내려받는다.
--  · 지운 항목은 deleted = true 로 남겨 다른 기기에도 삭제가 전달되게 한다.
--  · 본인 행만 읽고 쓸 수 있다(RLS). 친구·관리자도 볼 수 없다.
-- =========================================================
begin;

create table if not exists public.user_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('sessions', 'routines', 'custom', 'body', 'favs', 'restDays', 'settings', 'profile')),
  item_id text not null check (char_length(item_id) between 1 and 100),
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, item_id),
  -- 항목 하나가 지나치게 커지지 않게 (프로필 사진 포함 1MB)
  constraint user_items_size check (data is null or octet_length(data::text) <= 1000000)
);
create index if not exists user_items_pull on public.user_items (user_id, updated_at);

-- 내려받기 기준 시각은 서버가 정한다 (기기 시계가 틀려도 동기화가 어긋나지 않게)
create or replace function public.touch_user_item() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists user_items_touch on public.user_items;
create trigger user_items_touch before insert or update on public.user_items
  for each row execute function public.touch_user_item();

alter table public.user_items enable row level security;
revoke all on public.user_items from anon;
grant select, insert, update, delete on public.user_items to authenticated;

drop policy if exists "user items own read" on public.user_items;
create policy "user items own read" on public.user_items for select to authenticated using (user_id = auth.uid());
drop policy if exists "user items own insert" on public.user_items;
create policy "user items own insert" on public.user_items for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "user items own update" on public.user_items;
create policy "user items own update" on public.user_items for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "user items own delete" on public.user_items;
create policy "user items own delete" on public.user_items for delete to authenticated using (user_id = auth.uid());

-- 구글·카카오로 가입하면 그 계정의 이름을 첫 닉네임으로 쓴다 (없으면 '운동러')
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'preferred_username'), ''),
    '운동러'), 20))
  on conflict (id) do nothing;
  insert into public.invites (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

commit;
