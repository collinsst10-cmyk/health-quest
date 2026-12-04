# 운동 그림 라이브러리

앱의 모든 운동 그림(홈·운동 선택·기록·상세·루틴·추천·통계·공유·RPG)은 이 폴더 하나에서 나갑니다.
화면 코드는 `js/ui/exerciseImage.js`의 `ExerciseImage` · `exerciseImageSrc` 만 쓰고, 그림 파일을 직접 가리키지 않습니다.

## 구조
```
assets/exercises/
  library.json            메타데이터 원본 (종목 ID ↔ 그림, 버전·생성 일시·프롬프트·출처·해시·검수 상태, 제작 대기열)
  library.js              앱이 읽는 사본 — 도구가 자동으로 씀, 직접 고치지 않음
  {부위}/{종목ID}/v{버전}/original.* · thumbnail.webp · start.* · end.*
  _inbox/                 새로 만든 그림을 넣는 곳 (git 제외, 등록되면 비워짐)
```
- 연결 기준은 **종목 ID** 입니다. 운동명이 바뀌거나 종목이 비활성화돼도 연결과 파일이 그대로 남습니다.
- 버전 폴더는 한 번 만들면 바꾸지 않습니다. 교체하면 새 버전이 생기고 옛 버전은 보존됩니다 → 언제든 복원.
- 앱에는 **검수 완료(approved)** 버전만 나갑니다. 새 그림은 검수 대기로 등록됩니다.
- 같은 그림(파일 해시 동일)은 다시 저장하지 않습니다.
- 파일은 저장소에 커밋되어 배포와 함께 모든 기기에 같은 그림이 나갑니다 (새로고침·로그아웃·재배포에도 유지).

## 작업 흐름 (`npm run images -- <명령>`)
1. `status` — 등록 현황과 파일·해시 검사
2. `queue` — 미등록 종목을 제작 대기열에 넣기 (관리자 화면의 요청 파일: `queue --from 파일.json`, 재제작: `queue ID --regenerate`)
3. `prompts` — 대기열 프롬프트 출력 → 그림 생성 (생성 API 사용은 사전 승인 필요)
4. 만든 그림을 `_inbox/{종목ID}.png` (선택: `{ID}.start.png`, `{ID}.end.png`, `{ID}.prompt.txt`)로 넣고 `ingest`
   - 저장·재확인까지 끝나야 등록 완료, 실패하면 대기열에 실패로 기록되고 다시 `ingest` 하면 이어서 진행
5. 관리자 화면 → 이미지 라이브러리에서 미리보기 후 `approve ID [버전]` (반려: `reject ID 버전`)
6. 되돌리기: `restore ID 버전`
7. 백업: `backup` (그림+메타데이터 tar.gz) · 복원: `restore-backup 파일`

`sharp` 가 설치돼 있으면(`npm i -D sharp`) 등록할 때 목록용 `thumbnail.webp`(폭 640px)를 자동으로 만들고, 없으면 원본을 그대로 씁니다.
