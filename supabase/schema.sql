-- =========================================================
-- 용원헬스 YONGWON GYM · Phase 4 커뮤니티 스키마 (Supabase / PostgreSQL)
-- Supabase 대시보드 → SQL Editor 에 전체를 붙여 넣고 Run.
-- 여러 번 실행해도 안전하도록 작성했다 (IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS).
--
-- 원칙
--  · 운동 세부 기록의 원본은 각자의 브라우저에 있고, 서버에는 "공유한 결과"와
--    공동 목표 집계용 "운동한 날짜(체크인)"만 올라간다. 신체 정보는 서버로 보내지 않는다.
--  · 모든 접근 권한은 행 단위 보안(RLS)으로 서버에서 검증한다.
--    브라우저에 공개되는 anon 키로는 정책이 허용한 행만 읽고 쓸 수 있다.
-- =========================================================

-- ---------- 프로필 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default '운동러' check (char_length(nickname) between 1 and 20),
  avatar text check (avatar is null or char_length(avatar) <= 60000),  -- 160px JPEG data URL
  share_workouts text not null default 'friends' check (share_workouts in ('public', 'friends', 'private')),
  share_body text not null default 'private' check (share_body in ('public', 'friends', 'private')),
  created_at timestamptz not null default now()
);

-- 초대 코드: 본인만 볼 수 있도록 프로필과 분리 (코드가 있으면 바로 친구가 되므로)
create table if not exists public.invites (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  created_at timestamptz not null default now()
);

-- 가입 시 프로필·초대 코드 자동 생성
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), '운동러'), 20))
  on conflict (id) do nothing;
  insert into public.invites (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 친구 ----------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
-- 같은 두 사람 사이에는 관계 하나만
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

create or replace function public.is_friend(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  );
$$;

-- ---------- 운동 공유 피드 ----------
create table if not exists public.workout_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  session_id text not null,
  title text not null check (char_length(title) <= 40),
  workout_date date not null,
  duration_sec int not null default 0 check (duration_sec between 0 and 86400),
  exercise_count int not null default 0,
  set_count int not null default 0,
  volume_kg numeric not null default 0,
  cardio_km numeric not null default 0,
  parts text[] not null default '{}',
  exercises jsonb not null default '[]'::jsonb,   -- [{name, sets, best}]
  prs jsonb not null default '[]'::jsonb,         -- [{name, kind, value}]
  routine_code text check (routine_code is null or char_length(routine_code) <= 20000),
  note text check (note is null or char_length(note) <= 500),
  photo text check (photo is null or char_length(photo) <= 200000),  -- 640px JPEG data URL
  visibility text not null default 'friends' check (visibility in ('public', 'friends', 'private')),
  created_at timestamptz not null default now(),
  unique (user_id, session_id)
);
alter table public.workout_posts add column if not exists photo text check (photo is null or char_length(photo) <= 200000);
create index if not exists workout_posts_feed on public.workout_posts (created_at desc);

create or replace function public.can_see_post(p_owner uuid, p_visibility text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid()
      or p_visibility = 'public'
      or (p_visibility = 'friends' and public.is_friend(auth.uid(), p_owner));
$$;

create table if not exists public.post_likes (
  post_id uuid not null references public.workout_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.workout_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post on public.post_comments (post_id, created_at);

-- ---------- 운동한 날짜 (공동 목표·친구 주간 현황 집계용, 날짜만 저장) ----------
create table if not exists public.workout_checkins (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  session_id text not null,
  workout_date date not null,
  primary key (user_id, session_id)
);
create index if not exists workout_checkins_date on public.workout_checkins (user_id, workout_date);

-- ---------- 공동 목표 ----------
create table if not exists public.group_goals (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 30),
  weekly_target int not null check (weekly_target between 1 and 7),
  created_at timestamptz not null default now()
);

create table if not exists public.goal_members (
  goal_id uuid not null references public.group_goals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (goal_id, user_id)
);

create or replace function public.is_goal_member(g uuid, u uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.goal_members m where m.goal_id = g and m.user_id = u);
$$;

create or replace function public.shares_goal(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.goal_members x join public.goal_members y on x.goal_id = y.goal_id
    where x.user_id = a and y.user_id = b
  );
$$;

-- 목표를 만든 사람은 자동으로 참여
create or replace function public.handle_new_goal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.goal_members (goal_id, user_id) values (new.id, new.owner) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_goal_created on public.group_goals;
create trigger on_goal_created after insert on public.group_goals
  for each row execute function public.handle_new_goal();

-- ---------- 초대 링크 수락 ----------
-- 초대 링크를 보낸 사람의 동의가 링크 자체에 담겨 있으므로 바로 친구가 된다.
create or replace function public.accept_invite(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inviter uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select user_id into inviter from public.invites where invites.code = accept_invite.code;
  if inviter is null then raise exception 'invalid invite'; end if;
  if inviter = auth.uid() then return inviter; end if;
  insert into public.friendships (requester, addressee, status)
  values (inviter, auth.uid(), 'accepted')
  on conflict ((least(requester, addressee)), (greatest(requester, addressee)))
  do update set status = 'accepted';
  return inviter;
end $$;

-- =========================================================
-- 행 단위 보안 (RLS)
-- =========================================================
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.friendships enable row level security;
alter table public.workout_posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.workout_checkins enable row level security;
alter table public.group_goals enable row level security;
alter table public.goal_members enable row level security;

-- 프로필: 로그인한 사용자는 닉네임 검색을 위해 읽을 수 있고, 수정은 본인만
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 초대 코드: 본인만 조회·재발급(삭제 후 재생성)
drop policy if exists "invites own" on public.invites;
create policy "invites own" on public.invites for select to authenticated using (user_id = auth.uid());
drop policy if exists "invites insert own" on public.invites;
create policy "invites insert own" on public.invites for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "invites delete own" on public.invites;
create policy "invites delete own" on public.invites for delete to authenticated using (user_id = auth.uid());

-- 친구 관계: 당사자만 조회. 요청은 본인이 보낸 pending만, 수락은 받은 사람만, 삭제는 둘 다
drop policy if exists "friendships read" on public.friendships;
create policy "friendships read" on public.friendships for select to authenticated
  using (auth.uid() in (requester, addressee));
drop policy if exists "friendships request" on public.friendships;
create policy "friendships request" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
drop policy if exists "friendships accept" on public.friendships;
create policy "friendships accept" on public.friendships for update to authenticated
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
drop policy if exists "friendships delete" on public.friendships;
create policy "friendships delete" on public.friendships for delete to authenticated
  using (auth.uid() in (requester, addressee));

-- 피드: 공개 범위에 따라 조회, 작성·수정·삭제는 본인만
drop policy if exists "posts read" on public.workout_posts;
create policy "posts read" on public.workout_posts for select to authenticated
  using (public.can_see_post(user_id, visibility));
drop policy if exists "posts insert own" on public.workout_posts;
create policy "posts insert own" on public.workout_posts for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "posts update own" on public.workout_posts;
create policy "posts update own" on public.workout_posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "posts delete own" on public.workout_posts;
create policy "posts delete own" on public.workout_posts for delete to authenticated
  using (user_id = auth.uid());

-- 좋아요·댓글: 볼 수 있는 게시물에만
drop policy if exists "likes read" on public.post_likes;
create policy "likes read" on public.post_likes for select to authenticated
  using (exists (select 1 from public.workout_posts p where p.id = post_id));
drop policy if exists "likes insert" on public.post_likes;
create policy "likes insert" on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.workout_posts p where p.id = post_id));
drop policy if exists "likes delete own" on public.post_likes;
create policy "likes delete own" on public.post_likes for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "comments read" on public.post_comments;
create policy "comments read" on public.post_comments for select to authenticated
  using (exists (select 1 from public.workout_posts p where p.id = post_id));
drop policy if exists "comments insert" on public.post_comments;
create policy "comments insert" on public.post_comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.workout_posts p where p.id = post_id));
drop policy if exists "comments delete" on public.post_comments;
create policy "comments delete" on public.post_comments for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.workout_posts p where p.id = post_id and p.user_id = auth.uid()));

-- 체크인(운동한 날짜): 본인, 운동 기록을 비공개로 두지 않은 친구, 같은 공동 목표 참여자만 조회
drop policy if exists "checkins read" on public.workout_checkins;
create policy "checkins read" on public.workout_checkins for select to authenticated
  using (
    user_id = auth.uid()
    or public.shares_goal(auth.uid(), user_id)
    or (public.is_friend(auth.uid(), user_id)
        and exists (select 1 from public.profiles pr where pr.id = user_id and pr.share_workouts <> 'private'))
  );
drop policy if exists "checkins write own" on public.workout_checkins;
create policy "checkins write own" on public.workout_checkins for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "checkins delete own" on public.workout_checkins;
create policy "checkins delete own" on public.workout_checkins for delete to authenticated
  using (user_id = auth.uid());

-- 공동 목표: 참여자만 조회, 만든 사람만 수정·삭제
drop policy if exists "goals read" on public.group_goals;
create policy "goals read" on public.group_goals for select to authenticated
  using (owner = auth.uid() or public.is_goal_member(id, auth.uid()));
drop policy if exists "goals insert" on public.group_goals;
create policy "goals insert" on public.group_goals for insert to authenticated
  with check (owner = auth.uid());
drop policy if exists "goals update" on public.group_goals;
create policy "goals update" on public.group_goals for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "goals delete" on public.group_goals;
create policy "goals delete" on public.group_goals for delete to authenticated
  using (owner = auth.uid());

-- 목표 참여자: 같은 목표 참여자끼리 조회. 만든 사람은 자기 친구만 추가 가능. 본인 탈퇴·만든 사람의 내보내기
drop policy if exists "members read" on public.goal_members;
create policy "members read" on public.goal_members for select to authenticated
  using (public.is_goal_member(goal_id, auth.uid()));
drop policy if exists "members add" on public.goal_members;
create policy "members add" on public.goal_members for insert to authenticated
  with check (exists (
    select 1 from public.group_goals g
    where g.id = goal_id and g.owner = auth.uid() and (user_id = auth.uid() or public.is_friend(auth.uid(), user_id))
  ));
drop policy if exists "members remove" on public.goal_members;
create policy "members remove" on public.goal_members for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.group_goals g where g.id = goal_id and g.owner = auth.uid()));

-- 함수 실행 권한: 로그인 사용자만
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- 이미 가입한 사용자(스키마 적용 전 가입) 보정
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;
insert into public.invites (user_id) select id from public.profiles on conflict (user_id) do nothing;
