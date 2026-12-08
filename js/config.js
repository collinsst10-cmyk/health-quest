// 커뮤니티 서버(Supabase) 연결 정보.
// Supabase 대시보드 → Project Settings → API 에서 Project URL 과 anon public 키를 복사해 넣는다.
// anon 키는 브라우저에 공개되도록 설계된 키이며, 데이터 접근은 supabase/schema.sql 의 RLS 정책이 서버에서 검증한다.
// service_role 키는 절대 여기에 넣지 않는다.
// 비워 두면 커뮤니티 기능만 꺼지고, 운동 기록은 지금처럼 이 기기에만 저장된다.
export const SUPABASE_URL = 'https://ebjaryjojwwysceltpih.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_qTTp9FElVhhpesLhQ37v3Q_5q0Xlzvg'; // publishable 키(공개용). secret 키는 넣지 않는다.
// 휴식 끝 푸시 알림용 공개 키(VAPID public, 공개해도 되는 값). 짝이 되는 비공개 키는 Supabase Edge Function Secrets에만 둔다.
export const VAPID_PUBLIC_KEY = 'BNU7csaH7ldn__hVZLHRt6EDYINhFSkbY2cqgMHHCJjFl7cAAEQyw3muroQit0czPqMGet6cjfHi3rYBzYZ-J6A';
