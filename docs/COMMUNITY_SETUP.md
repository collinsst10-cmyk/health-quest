# 커뮤니티(Phase 4) 서버 연결 — Supabase

`js/config.js` 가 비어 있으면 커뮤니티는 "서버 미연결"로 표시되고, 운동 기록 기능은 그대로 이 기기(localStorage)에서만 동작합니다.
아래 순서대로 한 번만 설정하면 로그인·친구·피드·공동 목표가 켜집니다.

## 1. 프로젝트 만들기
1. https://supabase.com 에 로그인 → **New project**.
2. 이름(예: `yongwon-gym`), 데이터베이스 비밀번호(따로 보관), 지역(**Northeast Asia (Seoul)** 권장)을 정하고 생성합니다.

## 2. 스키마 적용
1. 왼쪽 메뉴 **SQL Editor** → **New query**.
2. `supabase/schema.sql` 전체를 붙여 넣고 **Run**.
   - 여러 번 실행해도 안전합니다. 스키마를 고친 뒤에도 같은 파일을 다시 실행하면 됩니다.
3. **Table Editor** 에 `profiles`, `friendships`, `workout_posts` 등 9개 테이블이 보이고, 각각 **RLS enabled** 로 표시되면 정상입니다.

## 3. 로그인 설정
**Authentication → URL Configuration**
- **Site URL**: `https://collinsst10-cmyk.github.io/health-quest/`
- **Redirect URLs** 에 추가:
  - `https://collinsst10-cmyk.github.io/health-quest/`
  - `http://localhost:5180/` (로컬 개발용, 쓰는 포트에 맞게)

**Authentication → Sign In / Providers → Email**
- Email 로그인이 켜져 있는지 확인합니다. **Confirm email** 은 켜 두는 것을 권장합니다(가입 시 인증 메일 발송).
- 기본 메일 발송은 시간당 몇 통으로 제한됩니다. 사용자가 늘면 **Authentication → Emails → SMTP Settings** 에서 자체 SMTP를 연결하세요.

## 4. 사이트에 연결
**Project Settings → API** (또는 **Data API**) 에서 두 값을 복사해 `js/config.js` 에 넣습니다.

```js
export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJ...';   // anon public 키 (또는 publishable 키)
```

- **anon / publishable 키는 공개되어도 되는 키**입니다. 브라우저에서 누구나 볼 수 있으며, 접근 권한은 서버의 RLS 정책이 검사합니다.
- **service_role / secret 키는 절대 넣지 마세요.** 이 키는 RLS를 무시합니다.

커밋·배포하면 GitHub Pages 에서 바로 동작합니다.

## 서버에 저장되는 것
| 데이터 | 언제 | 누가 볼 수 있나 |
| --- | --- | --- |
| 프로필(닉네임·사진·공개 범위 설정) | 로그인 시 | 로그인한 사용자 (친구 검색용) |
| 운동한 날짜(세션 id + 날짜만) | 로그인 중 운동 완료·수정·삭제 시 자동 | 본인, 운동 기록 공개 범위가 비공개가 아닐 때 친구, 같은 공동 목표 참여자 |
| 피드 게시물(운동 요약·PR·메모·사진·루틴 코드) | 사용자가 **피드에 올리기** 를 누를 때만 | 게시물마다 고른 공개 범위(전체/친구/나만) |
| 좋아요·댓글 | 사용자가 누를 때 | 그 게시물을 볼 수 있는 사람 |
| 친구 관계·초대 코드·공동 목표 | 사용자가 만들 때 | 당사자 / 초대 코드는 본인만 |

- 친구·피드 쪽으로는 세트별 원본 기록, 신체 정보(체중·체지방 등)를 보내지 않습니다. 회원 본인만 볼 수 있는 계정 기록 보관은 `docs/LOGIN_SETUP.md` 를 보세요.
- 이 기기에서 운동 기록을 수정하면 이미 올린 게시물의 통계도 다시 계산되고, 삭제하면 해당 게시물과 날짜도 서버에서 지워집니다. 다른 기기에서 올린 기록은 건드리지 않습니다.
- 커뮤니티 → 계정 메뉴 → **서버에 올린 내 공유 데이터 삭제** 로 게시물·댓글·좋아요·날짜를 한 번에 지울 수 있습니다. 계정 자체 삭제는 Supabase 대시보드 **Authentication → Users** 에서 관리자가 합니다.

## 권한 검증 (RLS) 테스트
`supabase/schema.sql` 의 정책은 PGlite(브라우저용 PostgreSQL)로 다음을 확인했습니다.
- 비로그인 사용자는 아무것도 읽을 수 없음
- 친구가 아니면 전체 공개 게시물만, 친구면 친구 공개까지, 비공개 게시물은 본인만
- 볼 수 없는 게시물에는 좋아요·댓글 불가
- 다른 사람 이름으로 게시·프로필 수정 불가, 친구 요청을 스스로 수락 불가
- 초대 코드는 본인만 조회, 잘못된 코드 거부
- 운동 기록 비공개 사용자의 운동 날짜는 친구도 볼 수 없음(같은 공동 목표 참여자는 집계를 위해 볼 수 있음)
- 공동 목표에는 만든 사람이 자기 친구만 추가 가능, 탈퇴 후에는 참여자 날짜를 볼 수 없음

## 무료 요금제 주의
- 무료 프로젝트는 **1주일 동안 요청이 없으면 일시 정지**됩니다. 대시보드에서 **Restore** 를 누르면 데이터 그대로 다시 켜집니다.
- 그동안에도 운동 기록 기능은 정상 동작하고, 커뮤니티만 "서버에 연결할 수 없습니다"로 표시됩니다.
