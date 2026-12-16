-- 크루 모임: 헬스장에서 같이 운동할 날 정하기 (2026-12-16)
-- poke.sql(크루 알림) 다음에 Supabase SQL Editor에서 한 번 실행. 여러 번 실행해도 안전하다.
--
-- 흐름: 누군가 후보 날짜·시각(1~4개)을 올린다 → 크루 모두에게 알림 → 각자 「돼요」를 누른다
--       → 올린 사람이 한 후보로 확정 → 다시 알림 → 확정된 날에 「갈게요」 누른 사람이 참석자.
--       후보가 하나면 처음부터 확정(「이 날 만나요」).
-- 막는 것: 로그인한 회원끼리만(크루 = 앱 회원 모두), 진행 중인 모임 한 사람당 3개, 하루 5개까지 만들기,
--          후보는 지금부터 60일 안, 제목 30자. 표는 누구나 읽고(크루끼리 공개), 쓰기는 아래 함수로만.
-- 알림: 받는 사람이 「크루 알림 받기」를 끄면 보내지 않는다. Edge Function rest-push(kind 'meet')로 보낸다.

create table if not exists public.crew_meetups (
  id         uuid primary key default gen_random_uuid(),
  host       uuid not null references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 30),
  slots      timestamptz[] not null check (cardinality(slots) between 1 and 4),
  fixed      smallint check (fixed is null or fixed between 0 and 3),   -- 확정된 후보 번호(0부터), null = 투표 중
  created_at timestamptz not null default now()
);
create index if not exists crew_meetups_created on public.crew_meetups (created_at desc);

create table if not exists public.crew_meetup_votes (
  meetup_id  uuid not null references public.crew_meetups (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  slot       smallint not null check (slot between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (meetup_id, user_id, slot)
);

alter table public.crew_meetups enable row level security;
alter table public.crew_meetup_votes enable row level security;
revoke all on public.crew_meetups from anon, authenticated;
revoke all on public.crew_meetup_votes from anon, authenticated;
grant select on public.crew_meetups to authenticated;
grant select on public.crew_meetup_votes to authenticated;
drop policy if exists "meetups read" on public.crew_meetups;
create policy "meetups read" on public.crew_meetups for select to authenticated using (true);
drop policy if exists "meetup votes read" on public.crew_meetup_votes;
create policy "meetup votes read" on public.crew_meetup_votes for select to authenticated using (true);

-- 「12/20(토) 오후 7:00」 (한국 시간)
create or replace function public.meetup_when(p_at timestamptz)
returns text language sql immutable as $$
  select to_char(p_at at time zone 'Asia/Seoul', 'FMMM/FMDD')
      || '(' || (array['일','월','화','수','목','금','토'])[extract(dow from p_at at time zone 'Asia/Seoul')::int + 1] || ') '
      || case when extract(hour from p_at at time zone 'Asia/Seoul') < 12 then '오전 ' else '오후 ' end
      || to_char(p_at at time zone 'Asia/Seoul', 'FMHH12:MI');
$$;

-- 크루 모두(나 빼고, 받기 끈 사람 빼고)에게 알림. 한 사람당 최근 기기 5대까지. 보낸 기기 수를 돌려준다
create or replace function public.meetup_notify(p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare
  batch jsonb;
  vapid_key text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'kind', 'meet',
                                      'title', left(p_title, 60), 'body', left(p_body, 60)))
    into batch
    from (select d.*, row_number() over (partition by d.user_id order by d.updated_at desc) as n
            from public.rest_push d
           where d.user_id <> auth.uid()
             and not coalesce((select crew_off from public.push_prefs p where p.user_id = d.user_id), false)) x
   where n <= 5;
  select decrypted_secret into vapid_key from vault.decrypted_secrets where name = 'rest_push_vapid_private';
  if batch is null or vapid_key is null then return 0; end if;
  perform net.http_post(
    url := 'https://ebjaryjojwwysceltpih.supabase.co/functions/v1/rest-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('items', batch, 'key', vapid_key),
    timeout_milliseconds := 5000
  );
  return jsonb_array_length(batch);
end $$;

-- 모임 만들기. p_slots: 후보 시각 1~4개. 올린 사람은 모든 후보에 「돼요」로 들어간다. 답: 새 모임 id
create or replace function public.create_meetup(p_title text, p_slots timestamptz[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  t text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
  s timestamptz[];
  new_id uuid;
  nick text;
  i int;
begin
  if me is null then raise exception 'login required'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'no member'; end if;
  select array_agg(x order by x) into s from (select distinct x from unnest(p_slots) x where x is not null) u;
  if s is null or cardinality(s) < 1 or cardinality(s) > 4 then raise exception 'meetup: 후보는 1~4개'; end if;
  if s[1] < now() - interval '1 hour' or s[cardinality(s)] > now() + interval '60 days' then raise exception 'meetup: 지난 시각이거나 너무 먼 날'; end if;
  t := left(coalesce(t, '같이 운동해요'), 30);
  if (select count(*) from public.crew_meetups where host = me and created_at >= public.kst_day_start()) >= 5 then
    raise exception 'meetup: 오늘은 모임을 더 만들 수 없어요';
  end if;
  if (select count(*) from public.crew_meetups m where m.host = me
        and (case when m.fixed is null then m.slots[cardinality(m.slots)] else m.slots[m.fixed + 1] end) > now() - interval '3 hours') >= 3 then
    raise exception 'meetup: 진행 중인 모임은 3개까지';
  end if;
  insert into public.crew_meetups (host, title, slots, fixed)
  values (me, t, s, case when cardinality(s) = 1 then 0 end) returning id into new_id;
  for i in 0 .. cardinality(s) - 1 loop
    insert into public.crew_meetup_votes (meetup_id, user_id, slot) values (new_id, me, i);
  end loop;
  select coalesce(nickname, '크루') into nick from public.profiles where id = me;
  if cardinality(s) = 1 then
    perform public.meetup_notify('📅 ' || nick || '님: ' || public.meetup_when(s[1]) || ' 만나요', t || ' · 갈 수 있으면 「갈게요」를 눌러 주세요');
  else
    perform public.meetup_notify('📅 ' || nick || '님이 만날 날을 물어봐요', t || ' · 후보 ' || cardinality(s) || '개 중 되는 날을 골라 주세요');
  end if;
  return new_id;
end $$;

-- 후보에 「돼요」/「갈게요」 켜기·끄기. 확정된 모임은 확정된 후보만 바꿀 수 있다
create or replace function public.vote_meetup(p_id uuid, p_slot int, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  m public.crew_meetups;
begin
  if me is null then raise exception 'login required'; end if;
  select * into m from public.crew_meetups where id = p_id;
  if m.id is null then raise exception 'meetup: 없어진 모임이에요'; end if;
  if p_slot < 0 or p_slot >= cardinality(m.slots) then raise exception 'meetup: 없는 후보'; end if;
  if m.fixed is not null and p_slot <> m.fixed then raise exception 'meetup: 이미 날짜가 정해졌어요'; end if;
  if p_on then
    insert into public.crew_meetup_votes (meetup_id, user_id, slot) values (p_id, me, p_slot) on conflict do nothing;
  else
    delete from public.crew_meetup_votes where meetup_id = p_id and user_id = me and slot = p_slot;
  end if;
end $$;

-- 올린 사람이 후보 하나로 확정(p_slot) 또는 다시 투표로(null). 확정하면 크루에 알림
create or replace function public.fix_meetup(p_id uuid, p_slot int)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  m public.crew_meetups;
  nick text;
  going int;
begin
  if me is null then raise exception 'login required'; end if;
  select * into m from public.crew_meetups where id = p_id;
  if m.id is null then raise exception 'meetup: 없어진 모임이에요'; end if;
  if m.host <> me then raise exception 'meetup: 올린 사람만 정할 수 있어요'; end if;
  if p_slot is not null and (p_slot < 0 or p_slot >= cardinality(m.slots)) then raise exception 'meetup: 없는 후보'; end if;
  update public.crew_meetups set fixed = p_slot where id = p_id;
  if p_slot is not null and m.fixed is distinct from p_slot then
    select count(*) into going from public.crew_meetup_votes where meetup_id = p_id and slot = p_slot;
    select coalesce(nickname, '크루') into nick from public.profiles where id = me;
    perform public.meetup_notify('📅 모임 확정: ' || public.meetup_when(m.slots[p_slot + 1]), m.title || ' · 지금 ' || going || '명 와요. 「갈게요」로 함께해요');
  end if;
end $$;

-- 올린 사람이 모임 지우기(취소)
create or replace function public.cancel_meetup(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from public.crew_meetups where id = p_id and host = auth.uid();
end $$;

revoke all on function public.meetup_notify(text, text) from public, anon, authenticated;
revoke all on function public.create_meetup(text, timestamptz[]) from public, anon;
revoke all on function public.vote_meetup(uuid, int, boolean) from public, anon;
revoke all on function public.fix_meetup(uuid, int) from public, anon;
revoke all on function public.cancel_meetup(uuid) from public, anon;
grant execute on function public.create_meetup(text, timestamptz[]) to authenticated;
grant execute on function public.vote_meetup(uuid, int, boolean) to authenticated;
grant execute on function public.fix_meetup(uuid, int) to authenticated;
grant execute on function public.cancel_meetup(uuid) to authenticated;
