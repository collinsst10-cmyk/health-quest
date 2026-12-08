# 화면이 꺼져도 오는 휴식 끝 알림 — Supabase 설정 (한 번만)

휴대폰은 화면이 꺼지면 웹앱의 코드를 멈춰서, 앱 혼자서는 휴식 끝을 알릴 수 없다.
그래서 휴식이 시작될 때 앱이 「몇 시에 알려 줘」를 Supabase에 맡기고, Supabase가 그 시각에 Web Push를 보낸다.

- 앱 코드: `js/workout/restPush.js` (예약·취소), `gym-worker.js` (`push` 받으면 알림 띄움)
- 서버: `supabase/rest_push.sql` (예약 표 + 5초 cron), `supabase/functions/rest-push/index.ts` (푸시 보내기)
- 받는 조건: 로그인 + MY → 「휴식 종료 알림」 켜기. 아이폰은 iOS 16.4 이상, 홈 화면에 추가한 앱에서만.

## 1. Edge Function 만들기
Supabase 대시보드 → Edge Functions → Deploy a new function → Via Editor
- 이름: `rest-push`
- 내용: `supabase/functions/rest-push/index.ts`를 통째로 붙여 넣고 Deploy
- 만든 뒤 함수 설정(Details)에서 **Enforce JWT verification(Verify JWT) 끄기** → Save

(CLI가 있으면 `supabase functions deploy rest-push --no-verify-jwt` 로 대신해도 된다.)

## 2. Secrets 넣기
Edge Functions → Secrets 에 아래 3개 추가 (값은 따로 받은 비공개 메모에 있다. 저장소에는 올리지 않는다)
- `VAPID_PUBLIC_KEY` — `js/config.js`의 `VAPID_PUBLIC_KEY`와 같은 값
- `VAPID_PRIVATE_KEY`
- `REST_PUSH_SECRET`

## 3. SQL 실행
SQL Editor에서 `supabase/rest_push.sql` 전체를 실행한다 (pg_cron·pg_net 확장도 켜 준다).
이어서 한 줄 더 실행 (REST_PUSH_SECRET과 같은 값):
```sql
select vault.create_secret('<REST_PUSH_SECRET 값>', 'rest_push_secret');
```

## 4. 확인
- 휴대폰 앱에서 로그인 → MY → 「휴식 종료 알림」 끄고 다시 켜기 → 「화면이 꺼져 있어도 휴식 끝 알림이 와요」
- 세트 완료 → 화면 끄기 → 휴식이 끝나면 잠금 화면 알림
- 안 오면: SQL Editor에서 `select * from cron.job_run_details order by start_time desc limit 5;` (cron 오류),
  `select * from net._http_response order by created desc limit 5;` (함수 응답, 403이면 비밀값 불일치),
  Edge Functions → rest-push → Logs (`push failed 4xx`).

## 알아 둘 점
- 5초마다 확인하고 몇 초 먼저 꺼내 정확한 시각까지 기다렸다 보낸다. 보통 0~2초 안에 온다.
- 아이폰 무음 모드·집중 모드에서는 소리·진동 없이 알림만 뜰 수 있다 (휴대폰 설정).
- 알림 소리는 기본 알림음이다. 「내 노래」는 앱이 켜져 있을 때만 나온다 (웹 알림은 소리를 고를 수 없다).
- 로그인하지 않았거나 서버 설정 전이면 예전처럼 앱이 켜져 있을 때만 알린다.
