-- 크루 알림: 크루 멤버 잠금 화면으로 보내는 알림 — 콕 찌르기(poke, 「운동하러 가자!」)와 박수(cheer) (2026-12-15)
-- 휴식 끝 알림(rest_push.sql)의 기기 등록(rest_push 표)과 보내는 함수(Edge Function rest-push)를 함께 쓴다.
-- rest_push.sql 다음에 Supabase SQL Editor에서 한 번 실행. 여러 번 실행해도 안전하다.
--
-- 막는 것: 로그인한 회원끼리만(크루 = 앱 회원 모두), 같은 사람에게 하루 콕 3번·박수 10번, 하루 전체 30번,
--          같은 사람에게 같은 종류는 1분에 한 번, 한마디는 40자까지,
--          받는 사람이 MY 「크루 알림 받기」를 끄면 보내지 않는다. 표는 직접 읽고 쓸 수 없고 아래 함수로만 다룬다.
-- 새 종류를 더하려면 crew_push_limit·crew_push_title 두 곳에 한 줄씩 넣는다.

create table if not exists public.crew_pushes (
  id         bigint generated always as identity primary key,
  kind       text not null,
  from_id    uuid not null references auth.users on delete cascade,
  to_id      uuid not null references auth.users on delete cascade,
  message    text,
  devices    smallint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists crew_pushes_from on public.crew_pushes (from_id, created_at desc);
alter table public.crew_pushes enable row level security;
revoke all on public.crew_pushes from anon, authenticated;

create table if not exists public.push_prefs (
  user_id    uuid primary key references auth.users on delete cascade,
  crew_off   boolean not null default false,   -- 크루 알림(콕·박수) 받지 않기
  updated_at timestamptz not null default now()
);
alter table public.push_prefs enable row level security;
revoke all on public.push_prefs from anon, authenticated;

-- 종류별 같은 사람에게 하루 최대 횟수 (null = 없는 종류)
create or replace function public.crew_push_limit(p_kind text)
returns int language sql immutable as $$
  select case p_kind when 'poke' then 3 when 'cheer' then 10 end;
$$;
-- 종류별 알림 제목과 기본 한마디
create or replace function public.crew_push_title(p_kind text, p_nick text)
returns text language sql immutable as $$
  select case p_kind when 'poke' then '👉 ' || p_nick || '님이 콕 찔렀어요' when 'cheer' then '👏 ' || p_nick || '님이 박수를 보냈어요' end;
$$;
create or replace function public.crew_push_default(p_kind text)
returns text language sql immutable as $$
  select case p_kind when 'poke' then '운동하러 가자!' when 'cheer' then '오늘 운동 멋져요!' end;
$$;

-- 한국 시간 오늘 0시
create or replace function public.kst_day_start()
returns timestamptz language sql stable as $$
  select date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
$$;

-- 받기 켜기/끄기 (MY → 크루 알림 받기)
create or replace function public.set_crew_push_off(p_off boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into public.push_prefs (user_id, crew_off) values (auth.uid(), coalesce(p_off, false))
  on conflict (user_id) do update set crew_off = excluded.crew_off, updated_at = now();
end $$;
create or replace function public.my_crew_push_off()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select crew_off from public.push_prefs where user_id = auth.uid()), false);
$$;

-- 보내기 전에: 받을 수 있는 사람인지, 오늘 몇 번 더 보낼 수 있는지
-- reason: null(보낼 수 있음) · 'self' · 'no_member' · 'off'(받기 끔) · 'no_device'(알림 켠 기기 없음)
--         · 'limit'(그 사람에게 오늘 다 씀) · 'daily'(오늘 30번 다 씀) · 'wait'(1분 안에 또)
create or replace function public.crew_push_status(p_to uuid, p_kind text default 'poke')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lim int := public.crew_push_limit(p_kind);
  sent_to int; sent_all int; last_at timestamptz; devs int; off boolean;
  why text := null;
begin
  if me is null then raise exception 'login required'; end if;
  if lim is null then raise exception 'bad kind'; end if;
  select count(*), max(created_at) into sent_to, last_at from public.crew_pushes
   where from_id = me and to_id = p_to and kind = p_kind and created_at >= public.kst_day_start();
  select count(*) into sent_all from public.crew_pushes where from_id = me and created_at >= public.kst_day_start();
  select count(*) into devs from public.rest_push where user_id = p_to;
  select coalesce((select crew_off from public.push_prefs where user_id = p_to), false) into off;
  if p_to = me then why := 'self';
  elsif not exists (select 1 from public.profiles where id = p_to) then why := 'no_member';
  elsif off then why := 'off';
  elsif devs = 0 then why := 'no_device';
  elsif sent_to >= lim then why := 'limit';
  elsif sent_all >= 30 then why := 'daily';
  elsif last_at > now() - interval '1 minute' then why := 'wait';
  end if;
  return jsonb_build_object('reason', why, 'left', greatest(lim - sent_to, 0), 'limit', lim, 'devices', devs);
end $$;

-- 보내기. 받는 사람의 등록된 기기(최대 5대)로 바로 알림을 보낸다. 답: { ok, reason, left, limit, devices }
create or replace function public.send_crew_push(p_to uuid, p_kind text, p_message text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  st jsonb;
  msg text := nullif(btrim(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g')), '');
  nick text;
  batch jsonb;
  vapid_key text;
begin
  st := public.crew_push_status(p_to, p_kind);
  if st->>'reason' is not null then return st || jsonb_build_object('ok', false); end if;
  msg := left(coalesce(msg, public.crew_push_default(p_kind)), 40);
  select nickname into nick from public.profiles where id = me;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'kind', p_kind,
                                      'title', public.crew_push_title(p_kind, coalesce(nick, '크루')), 'body', msg))
    into batch from (select * from public.rest_push where user_id = p_to order by updated_at desc limit 5) d;
  select decrypted_secret into vapid_key from vault.decrypted_secrets where name = 'rest_push_vapid_private';
  if batch is null or vapid_key is null then return st || jsonb_build_object('ok', false, 'reason', 'no_device'); end if;
  insert into public.crew_pushes (kind, from_id, to_id, message, devices) values (p_kind, me, p_to, msg, jsonb_array_length(batch));
  perform net.http_post(
    url := 'https://ebjaryjojwwysceltpih.supabase.co/functions/v1/rest-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('items', batch, 'key', vapid_key),
    timeout_milliseconds := 5000
  );
  return st || jsonb_build_object('ok', true, 'left', (st->>'left')::int - 1, 'devices', jsonb_array_length(batch));
end $$;

revoke all on function public.set_crew_push_off(boolean) from public, anon;
revoke all on function public.my_crew_push_off() from public, anon;
revoke all on function public.crew_push_status(uuid, text) from public, anon;
revoke all on function public.send_crew_push(uuid, text, text) from public, anon;
grant execute on function public.set_crew_push_off(boolean) to authenticated;
grant execute on function public.my_crew_push_off() to authenticated;
grant execute on function public.crew_push_status(uuid, text) to authenticated;
grant execute on function public.send_crew_push(uuid, text, text) to authenticated;
