-- 휴식 끝 알림(화면이 꺼져도 오는 알림) — Supabase SQL Editor에서 한 번 실행
-- 순서: docs/REST_PUSH_SETUP.md 참고 (Edge Function rest-push 배포 → 이 SQL → 금고에 VAPID 비공개 키 저장)
--
-- 흐름: 세트를 끝내 휴식이 시작되면 앱이 set_rest_push(기기, 끝나는 시각)을 부른다.
--       휴식을 건너뛰거나 시간을 바꾸면 다시 부른다(null = 취소).
--       cron이 5초마다 곧 끝나는 휴식을 꺼내 Edge Function으로 넘기고, 함수가 끝 시각에 맞춰 푸시를 보낸다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.rest_push (
  endpoint   text primary key,                 -- 기기(브라우저)마다 하나인 푸시 주소
  user_id    uuid not null references auth.users on delete cascade,
  p256dh     text not null,
  auth       text not null,
  fire_at    timestamptz,                      -- 알림을 보낼 시각 (null = 예정 없음)
  label      text,                             -- 알림에 쓸 「다음에 할 것」 (예: 벤치프레스 3세트 차례)
  repeats    smallint not null default 0,      -- 끝 알림 뒤에 더 보낼 횟수 (20초 간격)
  updated_at timestamptz not null default now()
);
create index if not exists rest_push_fire_at on public.rest_push (fire_at) where fire_at is not null;

-- 표는 직접 읽고 쓸 수 없게 막고(정책 없음), 아래 함수로만 다룬다
alter table public.rest_push enable row level security;
revoke all on public.rest_push from anon, authenticated;

-- 이 기기 등록 (같은 기기에서 다른 계정으로 로그인하면 그 계정으로 넘어간다)
create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'bad endpoint'; end if;
  insert into public.rest_push (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, fire_at = null, updated_at = now();
end $$;

-- 휴식 끝 알림 예약(시각) 또는 취소(null). 등록된 기기가 아니면 false
-- 예약하면 끝 알림 + 20초·40초 뒤 두 번 더 보낸다. 앱을 열면(휴식이 끝나 기록 화면으로 가면) 앱이 취소한다
drop function if exists public.set_rest_push(text, timestamptz); -- 예전(문구 없는) 버전
create or replace function public.set_rest_push(p_endpoint text, p_fire_at timestamptz, p_label text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_fire_at is not null and (p_fire_at < now() - interval '5 seconds' or p_fire_at > now() + interval '1 hour') then
    p_fire_at := null; -- 이미 지났거나 너무 먼 시각은 보내지 않는다
  end if;
  update public.rest_push
     set fire_at = p_fire_at,
         label = left(p_label, 80),
         repeats = case when p_fire_at is null then 0 else 2 end,
         updated_at = now()
   where endpoint = p_endpoint and user_id = auth.uid();
  return found;
end $$;

revoke all on function public.save_push_sub(text, text, text) from public, anon;
revoke all on function public.set_rest_push(text, timestamptz, text) from public, anon;
grant execute on function public.save_push_sub(text, text, text) to authenticated;
grant execute on function public.set_rest_push(text, timestamptz, text) to authenticated;

-- 5초마다: 앞으로 6초 안에 보낼 알림을 꺼내 Edge Function에 넘긴다 (더 보낼 횟수가 남았으면 20초 뒤로 다시 예약)
create or replace function public.rest_push_tick()
returns void language plpgsql security definer set search_path = public as $$
declare
  batch jsonb;
  vapid_key text;
begin
  with due as (
    select endpoint, fire_at as old, repeats as left_before from public.rest_push
     where fire_at is not null and fire_at <= now() + interval '6 seconds'
     for update skip locked
  ), done as (
    update public.rest_push r
       set fire_at = case when due.left_before > 0 then due.old + interval '20 seconds' end,
           repeats = greatest(due.left_before - 1, 0)
      from due
     where r.endpoint = due.endpoint
    returning r.endpoint, r.p256dh, r.auth, r.label, due.old, due.left_before
  )
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'label', label,
                                      'n', 2 - least(left_before, 2),
                                      'at', (extract(epoch from old) * 1000)::bigint))
    into batch from done;
  if batch is null then return; end if;
  select decrypted_secret into vapid_key from vault.decrypted_secrets where name = 'rest_push_vapid_private';
  if vapid_key is null then return; end if;
  perform net.http_post(
    url := 'https://ebjaryjojwwysceltpih.supabase.co/functions/v1/rest-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('items', batch, 'key', vapid_key),
    timeout_milliseconds := 5000
  );
end $$;
revoke all on function public.rest_push_tick() from public, anon, authenticated;

-- 이미 있으면 지우고 다시 등록
select cron.unschedule('rest-push') where exists (select 1 from cron.job where jobname = 'rest-push');
select cron.schedule('rest-push', '5 seconds', 'select public.rest_push_tick()');

-- 마지막으로, VAPID 비공개 키(js/config.js 공개 키의 짝)를 금고(Vault)에 한 번 저장한다. 저장소에는 올리지 않는다:
--   select vault.create_secret('<VAPID 비공개 키>', 'rest_push_vapid_private');
