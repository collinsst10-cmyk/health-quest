// 업데이트 소식(패치 노트) — 회원이 「무엇이 바뀌었나요?」를 눌렀을 때 보는 내용.
// ▶ js/version.js의 APP_VERSION을 올릴 때 이 목록 맨 위에 한 덩어리를 추가한다 (tests/patch-notes.test.js가 맨 위 v가 APP_VERSION과 같은지 검사).
//   v: 버전 번호 · date: 'YYYY-MM-DD' · title: 한 줄 요약 · items: 회원이 알아듣는 말로 바뀐 점, 한 줄에 하나
//   코드 이름(파일·함수)은 쓰지 않는다. items는 한 줄에 짧은 문장 하나, 1~3줄 (사용자 요청: 간단하게).
// 이 파일은 화면(window)에 손대지 않는다 — 테스트가 그대로 불러온다.
export const PATCH_NOTES = [
  { v: '1.26.1', date: '2026-12-15', title: '업데이트 소식 다듬기',
    items: ['설명을 짧게 줄이고 닫기 버튼을 달았어요.'] },
  { v: '1.26.0', date: '2026-12-15', title: '크루 달력 보상 · 운동일지',
    items: ['한 주 3일 운동하면 크루 달력 이름표에 불꽃이 붙어요.', '이달 가장 많이 운동한 멤버는 왕관을 받아요.', '운동일지도 한 장씩 넘겨 봐요.'] },
  { v: '1.25.0', date: '2026-12-15', title: '운동마다 kg · lb',
    items: ['운동마다 kg과 lb를 따로 고를 수 있어요.'] },
  { v: '1.24.0', date: '2026-12-15', title: '업데이트 소식',
    items: ['새 버전이 나오면 위에 작은 알림이 떠요. MY에서도 볼 수 있어요.'] },
  { v: '1.23.0', date: '2026-12-15', title: '나의 현황 새 단장',
    items: ['한 장씩 넘겨 보는 5쪽으로 바뀌었어요.', '운동 달력에 도장·별·트로피가 찍혀요.'] },
  { v: '1.22.1', date: '2026-12-15', title: '나의 현황 다듬기',
    items: ['주 평균 운동 횟수를 더 정확하게 계산해요.'] },
  { v: '1.22.0', date: '2026-12-15', title: '원판 계산기 · 최고 기록 · 몸 기록',
    items: ['무게를 넣으면 끼울 원판을 알려 줘요.', '종목별 최고 기록 탭이 생겼어요.', '체중·치수·사진을 한곳에 남겨요.'] },
  { v: '1.21.1', date: '2026-12-15', title: '흰 디자인 통일',
    items: ['운동 분석·신체 성장도 흰 화면으로 바뀌었어요.'] },
  { v: '1.21.0', date: '2026-12-15', title: '분석 리포트',
    items: ['내 기록을 보고 이번 주 할 일을 알려 줘요.', '인터넷이 없어도 앱이 잘 열려요.'] },
  { v: '1.20.0', date: '2026-12-14', title: '자동으로 다음 세트',
    items: ['휴식이 끝나면 바로 기록 화면으로 넘어가요.'] },
  { v: '1.19.1', date: '2026-12-08', title: '로그인 화면 정리',
    items: ['버전 표시가 다른 내용과 겹치지 않아요.'] },
  { v: '1.18.1', date: '2026-12-05', title: '웜업 자동 추가',
    items: ['버튼 하나로 웜업 세트 3개를 넣어 줘요.'] },
  { v: '1.18.0', date: '2026-12-05', title: '세트 유형 · 슈퍼세트',
    items: ['세트마다 웜업·드랍·실패를 고를 수 있어요.', '두 운동을 묶어 번갈아 할 수 있어요.'] },
];

/** '1.9.1'과 '1.10.0'처럼 자리별 숫자로 비교한다. a가 크면 양수 */
export function compareVersion(a, b) {
  const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** 마지막으로 본 버전(seen) 다음부터 지금 버전(current)까지의 소식. seen이 없으면 지금 버전 소식만 */
export function unseenNotes(seen, current, notes = PATCH_NOTES) {
  const mine = notes.filter(n => compareVersion(n.v, current) <= 0);
  if (!seen) return mine.filter(n => n.v === current);
  return mine.filter(n => compareVersion(n.v, seen) > 0);
}
