-- 크루 = 이 앱 회원 모두 (2026-12-05, 사용자 결정: 앱을 쓰는 사람은 모두 지인이라 친구 맺기 없이 서로의 기록을 본다)
-- Supabase → SQL Editor 에 붙여 넣고 한 번 실행. 여러 번 실행해도 안전하다.
--  1) 운동한 날(workout_checkins)에 운동 요약(summary)을 함께 저장 — 이름·총 무게·세트·종목별 최고 세트. 신체 정보는 없음.
--  2) 로그인한 회원은 누구나, 「숨김」(share_workouts = 'private')이 아닌 사람의 운동 요약·날짜를 볼 수 있다.
--  3) 피드 게시물은 「숨김」(visibility = 'private')만 빼고 로그인한 회원 모두가 본다(친구 공개 = 회원 공개).
begin;

alter table public.workout_checkins add column if not exists summary jsonb not null default '{}'::jsonb;
alter table public.workout_checkins drop constraint if exists workout_checkins_summary_size;
alter table public.workout_checkins add constraint workout_checkins_summary_size check (char_length(summary::text) <= 8000);

create or replace function public.can_see_post(p_owner uuid, p_visibility text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid() or p_visibility in ('public', 'friends');
$$;

drop policy if exists "checkins read" on public.workout_checkins;
create policy "checkins read" on public.workout_checkins for select to authenticated
  using (
    user_id = auth.uid()
    or public.shares_goal(auth.uid(), user_id)
    or exists (select 1 from public.profiles pr where pr.id = user_id and pr.share_workouts <> 'private')
  );

-- 기록을 고치면 요약도 다시 올린다
drop policy if exists "checkins update own" on public.workout_checkins;
create policy "checkins update own" on public.workout_checkins for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.workout_checkins to authenticated;

commit;
