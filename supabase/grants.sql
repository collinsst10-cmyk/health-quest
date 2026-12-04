-- 로그인한 회원이 커뮤니티 표(프로필·친구·피드·공동 목표)를 쓸 수 있게 권한을 준다. 여러 번 실행해도 안전하다.
-- 최근 Supabase 프로젝트는 새 표에 자동으로 권한을 주지 않아 "permission denied for table profiles" 가 났다.
-- 누가 어떤 행을 보고 쓸 수 있는지는 여전히 schema.sql 의 RLS 정책이 결정한다. 비로그인(anon)에는 주지 않는다.
begin;

grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles, public.invites, public.friendships,
  public.workout_posts, public.post_likes, public.post_comments,
  public.workout_checkins, public.group_goals, public.goal_members
to authenticated;

-- RLS 정책 안에서 부르는 판별 함수들
grant execute on function public.is_friend(uuid, uuid) to authenticated;
grant execute on function public.can_see_post(uuid, text) to authenticated;
grant execute on function public.is_goal_member(uuid, uuid) to authenticated;
grant execute on function public.shares_goal(uuid, uuid) to authenticated;

commit;
