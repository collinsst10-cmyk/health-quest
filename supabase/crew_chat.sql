-- 크루 채팅: 카톡 단톡방처럼 크루(앱 회원 모두)가 한 방에서 이야기한다 (2026-12-19)
-- poke.sql(크루 알림)·rest_push.sql 다음에 Supabase SQL Editor에서 한 번 실행. 여러 번 실행해도 안전하다.
--
-- 표: crew_chat(메시지) · crew_chat_reads(각자 어디까지 읽었는지 → 말풍선 옆 「안 읽은 사람 수」)
-- 읽기: 로그인한 회원 누구나(크루끼리 공개). 쓰기는 아래 함수로만.
-- 실시간: 두 표를 supabase_realtime 에 넣어 새 메시지·읽음이 바로 보인다.
-- 막는 것: 글 1~500자, 10초에 8개·하루 500개까지, 지우기는 내 글만(「삭제된 메시지입니다」로 남는다).
-- 알림: 잠금 화면 푸시(Edge Function rest-push kind 'chat'). 「크루 알림 받기」나 「채팅 알림」을 끈 사람,
--       1분 안에 채팅을 읽고 있던 사람은 빼고, 안 읽은 채로 이미 알림을 받았으면 5분에 한 번만.

create table if not exists public.crew_chat (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 500),
  deleted    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists crew_chat_user_time on public.crew_chat (user_id, created_at desc);

create table if not exists public.crew_chat_reads (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  last_read  bigint not null default 0,          -- 여기까지(메시지 id) 읽음
  read_at    timestamptz,                        -- 마지막으로 읽은 시각(채팅 화면을 보고 있었는지)
  pushed_at  timestamptz                         -- 마지막 채팅 알림을 보낸 시각
);

alter table public.push_prefs add column if not exists chat_off boolean not null default false;  -- 채팅 알림만 끄기

alter table public.crew_chat enable row level security;
alter table public.crew_chat_reads enable row level security;
revoke all on public.crew_chat from anon, authenticated;
revoke all on public.crew_chat_reads from anon, authenticated;
grant select on public.crew_chat to authenticated;
grant select on public.crew_chat_reads to authenticated;
drop policy if exists "chat read" on public.crew_chat;
create policy "chat read" on public.crew_chat for select to authenticated using (true);
drop policy if exists "chat reads read" on public.crew_chat_reads;
create policy "chat reads read" on public.crew_chat_reads for select to authenticated using (true);

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'crew_chat') then
    alter publication supabase_realtime add table public.crew_chat;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'crew_chat_reads') then
    alter publication supabase_realtime add table public.crew_chat_reads;
  end if;
end $$;

-- 새 메시지 알림 (보낸 사람 빼고). 보낸 기기 수를 돌려준다
create or replace function public.chat_notify(p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who uuid[];
  batch jsonb;
  vapid_key text;
begin
  select array_agg(p.id) into who
    from public.profiles p
    left join public.crew_chat_reads r on r.user_id = p.id
    left join public.push_prefs f on f.user_id = p.id
   where p.id <> me
     and not coalesce(f.crew_off, false) and not coalesce(f.chat_off, false)
     and (r.read_at is null or r.read_at < now() - interval '1 minute')
     and (r.pushed_at is null or r.pushed_at < coalesce(r.read_at, '-infinity') or r.pushed_at < now() - interval '5 minutes');
  if who is null then return 0; end if;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'kind', 'chat',
                                      'title', left(p_title, 60), 'body', left(p_body, 60)))
    into batch
    from (select d.*, row_number() over (partition by d.user_id order by d.updated_at desc) as n
            from public.rest_push d where d.user_id = any (who)) x
   where n <= 5;
  select decrypted_secret into vapid_key from vault.decrypted_secrets where name = 'rest_push_vapid_private';
  if batch is null or vapid_key is null then return 0; end if;
  insert into public.crew_chat_reads (user_id, pushed_at)
  select u, now() from unnest(who) u
  on conflict (user_id) do update set pushed_at = now();
  perform net.http_post(
    url := 'https://ebjaryjojwwysceltpih.supabase.co/functions/v1/rest-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('items', batch, 'key', vapid_key),
    timeout_milliseconds := 5000
  );
  return jsonb_array_length(batch);
end $$;

-- 보내기. 답: 새 메시지 id
create or replace function public.send_crew_chat(p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  t text := btrim(coalesce(p_body, ''), E' \t\r\n');
  new_id bigint;
  nick text;
begin
  if me is null then raise exception 'login required'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'no member'; end if;
  t := regexp_replace(t, E'\n{3,}', E'\n\n', 'g');
  if char_length(t) < 1 then raise exception 'chat: 내용을 입력해 주세요'; end if;
  if char_length(t) > 500 then raise exception 'chat: 500자까지 보낼 수 있어요'; end if;
  if (select count(*) from public.crew_chat where user_id = me and created_at > now() - interval '10 seconds') >= 8 then
    raise exception 'chat: 너무 빨라요. 잠시 뒤에 보내 주세요';
  end if;
  if (select count(*) from public.crew_chat where user_id = me and created_at >= public.kst_day_start()) >= 500 then
    raise exception 'chat: 오늘은 더 보낼 수 없어요';
  end if;
  insert into public.crew_chat (user_id, body) values (me, t) returning id into new_id;
  insert into public.crew_chat_reads (user_id, last_read, read_at) values (me, new_id, now())
  on conflict (user_id) do update set last_read = greatest(crew_chat_reads.last_read, new_id), read_at = now();
  select coalesce(nickname, '크루') into nick from public.profiles where id = me;
  perform public.chat_notify('💬 크루 채팅', nick || ': ' || regexp_replace(t, E'\\s+', ' ', 'g'));
  return new_id;
end $$;

-- 여기까지 읽음 (뒤로 가지 않는다)
create or replace function public.read_crew_chat(p_last bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  top bigint;
begin
  if me is null then raise exception 'login required'; end if;
  select coalesce(max(id), 0) into top from public.crew_chat;
  insert into public.crew_chat_reads (user_id, last_read, read_at) values (me, least(greatest(coalesce(p_last, 0), 0), top), now())
  on conflict (user_id) do update set last_read = greatest(crew_chat_reads.last_read, least(coalesce(p_last, 0), top)), read_at = now();
end $$;

-- 내 메시지 지우기 (자리는 남고 「삭제된 메시지입니다」로 보인다)
create or replace function public.delete_crew_chat(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  update public.crew_chat set deleted = true, body = '-' where id = p_id and user_id = auth.uid();
end $$;

-- 채팅 알림 켜기/끄기 (채팅 화면 위 🔔)
create or replace function public.set_chat_push_off(p_off boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into public.push_prefs (user_id, chat_off) values (auth.uid(), coalesce(p_off, false))
  on conflict (user_id) do update set chat_off = excluded.chat_off, updated_at = now();
end $$;
create or replace function public.my_chat_push_off()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select chat_off from public.push_prefs where user_id = auth.uid()), false);
$$;

revoke all on function public.chat_notify(text, text) from public, anon, authenticated;
revoke all on function public.send_crew_chat(text) from public, anon;
revoke all on function public.read_crew_chat(bigint) from public, anon;
revoke all on function public.delete_crew_chat(bigint) from public, anon;
revoke all on function public.set_chat_push_off(boolean) from public, anon;
revoke all on function public.my_chat_push_off() from public, anon;
grant execute on function public.send_crew_chat(text) to authenticated;
grant execute on function public.read_crew_chat(bigint) to authenticated;
grant execute on function public.delete_crew_chat(bigint) to authenticated;
grant execute on function public.set_chat_push_off(boolean) to authenticated;
grant execute on function public.my_chat_push_off() to authenticated;
