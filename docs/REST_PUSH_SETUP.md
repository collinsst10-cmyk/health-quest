# 화면이 꺼져도 오는 휴식 끝 알림 — Supabase 설정

휴대폰은 화면이 꺼지면 웹앱의 코드를 멈춰서, 앱 혼자서는 휴식 끝을 알릴 수 없다.
그래서 휴식이 시작될 때 앱이 「몇 시에 알려 줘」를 Supabase에 맡기고, Supabase가 그 시각에 Web Push를 보낸다.

- 앱 코드: `js/workout/restPush.js` (예약·취소), `gym-worker.js` (`push` 받으면 알림 띄움)
- 서버: `supabase/rest_push.sql` (예약 표 + 5초 cron), `supabase/functions/rest-push/index.ts` (푸시 보내기)
- 받는 조건: 로그인 + MY → 「휴식 종료 알림」 켜기. 아이폰은 iOS 16.4 이상, 홈 화면에 추가한 앱에서만.

## 설정 상태 (2026-12-15, Supabase 연결로 적용 완료)
1. Edge Function `rest-push` 배포, Verify JWT 끔
2. `supabase/rest_push.sql` 실행 (pg_cron·pg_net 켜짐, cron `rest-push` 5초마다)
3. 금고(Vault)에 VAPID 비공개 키 저장: 이름 `rest_push_vapid_private`
   - Edge Function Secrets는 쓰지 않는다. cron이 금고의 비공개 키를 요청에 실어 보내고,
     함수는 그 키가 `js/config.js` 공개 키의 짝인지 확인한 뒤에만 보낸다.

다시 설정해야 하면 위 순서대로 하고, 비공개 키는 저장소 밖 비공개 메모에서 꺼내
`select vault.create_secret('<비공개 키>', 'rest_push_vapid_private');` 를 한 번 실행한다.

## 확인
- 휴대폰 앱에서 로그인 → MY → 「휴식 종료 알림」 끄고 다시 켜기 → 「화면이 꺼져 있어도 휴식 끝 알림이 와요」
- 세트 완료 → 화면 끄기 → 휴식이 끝나면 잠금 화면 알림
- 안 오면: `select * from public.rest_push;` (기기 등록 여부),
  `select * from cron.job_run_details order by start_time desc limit 5;` (cron 오류),
  `select * from net._http_response order by created desc limit 5;` (함수 응답, 403이면 금고 키 불일치),
  Edge Functions → rest-push → Logs (`push failed 4xx`).

## 알아 둘 점
- 5초마다 확인하고 몇 초 먼저 꺼내 정확한 시각까지 기다렸다 보낸다. 보통 0~2초 안에 온다.
- 아이폰 무음 모드·집중 모드에서는 소리·진동 없이 알림만 뜰 수 있다 (휴대폰 설정).
- 알림 소리는 기본 알림음이다. 「내 노래」는 앱이 켜져 있을 때만 나온다 (웹 알림은 소리를 고를 수 없다).
