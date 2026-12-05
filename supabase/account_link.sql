-- =========================================================
-- 용원헬스 · 구글·카카오 중복 계정 막기 (user_data.sql 다음에 실행). 여러 번 실행해도 안전하다.
--
-- 카카오는 이메일을 주지 않아 Supabase가 구글 계정과 같은 사람인지 알 수 없다.
-- 그래서 처음 로그인한 새 계정에 "이미 가입하셨나요?"를 묻고,
-- 이미 가입했다는 답이면 방금 만든 빈 계정을 스스로 지울 수 있게 한다.
-- 그 뒤 원래 방법으로 로그인해 MY › 로그인 방법 연결에서 카카오(구글)를 붙이면 한 계정이 된다.
-- =========================================================
begin;

-- 방금(30분 안에) 만들어졌고 운동 기록이 없는 내 계정만 지운다
create or replace function public.delete_new_empty_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := auth.uid();
  made timestamptz;
begin
  if me is null then raise exception 'not signed in'; end if;
  select created_at into made from auth.users where id = me;
  if made is null or made < now() - interval '30 minutes' then raise exception 'account too old to delete'; end if;
  if exists (select 1 from public.user_items where user_id = me and not deleted) then raise exception 'account has records'; end if;
  if exists (select 1 from public.workout_posts where user_id = me) then raise exception 'account has records'; end if;
  delete from auth.users where id = me;  -- 프로필·초대 코드 등은 함께 지워진다(on delete cascade)
end $$;

revoke all on function public.delete_new_empty_account() from public, anon;
grant execute on function public.delete_new_empty_account() to authenticated;

commit;

-- =========================================================
-- [관리자용] 이미 생긴 중복 계정 합치기 — SQL Editor에서 직접 한 단계씩 실행
-- =========================================================

-- 1) 계정 목록 보기: 같은 사람으로 보이는 두 줄을 찾는다 (닉네임·가입 시각·기록 수로 판단)
-- select u.id, u.email, u.created_at, u.last_sign_in_at,
--        string_agg(i.provider, ', ') as providers, p.nickname,
--        (select count(*) from public.user_items x where x.user_id = u.id and not x.deleted) as items
--   from auth.users u
--   left join auth.identities i on i.user_id = u.id
--   left join public.profiles p on p.id = u.id
--  group by u.id, p.nickname
--  order by p.nickname, u.created_at;

-- 2) 합치기: keep_id(남길 계정)와 dup_id(없앨 계정)를 위 목록의 id로 바꿔 실행한다.
--    없앨 계정의 기록·게시물을 남길 계정으로 옮기고(겹치면 남길 계정 것을 유지),
--    없앨 계정의 로그인 방법(카카오 등)을 남길 계정에 붙인 뒤, 없앨 계정을 지운다.
--    되돌릴 수 없으니 1)의 결과를 먼저 확인하고 실행하세요.
-- do $$
-- declare
--   keep_id uuid := '00000000-0000-0000-0000-000000000000';  -- 남길 계정
--   dup_id  uuid := '00000000-0000-0000-0000-000000000000';  -- 없앨 계정
-- begin
--   if keep_id = dup_id then raise exception 'same account'; end if;
--   insert into public.user_items (user_id, kind, item_id, data, deleted)
--     select keep_id, kind, item_id, data, deleted from public.user_items where user_id = dup_id
--     on conflict (user_id, kind, item_id) do nothing;
--   insert into public.workout_checkins (user_id, session_id, workout_date)
--     select keep_id, session_id, workout_date from public.workout_checkins where user_id = dup_id
--     on conflict do nothing;
--   delete from public.workout_posts d where d.user_id = dup_id
--     and exists (select 1 from public.workout_posts k where k.user_id = keep_id and k.session_id = d.session_id);
--   update public.workout_posts set user_id = keep_id where user_id = dup_id;
--   update public.post_comments set user_id = keep_id where user_id = dup_id;
--   insert into public.post_likes (post_id, user_id)
--     select post_id, keep_id from public.post_likes where user_id = dup_id on conflict do nothing;
--   update auth.identities set user_id = keep_id where user_id = dup_id;
--   update auth.users set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'), '{providers}',
--     (select jsonb_agg(distinct provider) from auth.identities where user_id = keep_id))
--     where id = keep_id;
--   delete from auth.users where id = dup_id;  -- 친구·좋아요 등 나머지는 함께 지워진다
-- end $$;
