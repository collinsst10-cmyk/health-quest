// 업데이트 소식(패치 노트) — 회원이 「무엇이 바뀌었나요?」를 눌렀을 때 보는 내용.
// ▶ js/version.js의 APP_VERSION을 올릴 때 이 목록 맨 위에 한 덩어리를 추가한다 (tests/patch-notes.test.js가 맨 위 v가 APP_VERSION과 같은지 검사).
//   v: 버전 번호 · date: 'YYYY-MM-DD' · title: 짧은 제목 · items: 짧은 문장 1~2줄 (사용자 요청: 간단하게, 코드 이름 쓰지 않기)
//   major: true → 회원이 체감할 큰 기능일 때만. 주요 소식만 알림(배너·NEW)을 띄우고 화면에 크게 보인다.
//   major가 없으면 작은 개선 — 화면에서 「작은 개선 n개」 아래에 접혀 있고 알림을 띄우지 않는다.
// 같은 날 버전은 화면에서 하루 한 장으로 합쳐 보이고, 알림도 하루에 한 번만 뜬다 (사용자 요청: 하루치는 합치기).
// 이 파일은 화면(window)에 손대지 않는다 — 테스트가 그대로 불러온다.
export const PATCH_NOTES = [
  { v: '1.30.2', date: '2026-12-19', title: '크루 알림 켜기 고침',
    items: ['일부 안드로이드 폰에서 「크루 알림 받기」를 켜도 다시 열면 꺼져 있던 것을 고쳤어요.', '켜지 못하면 어디서 알림을 허용하면 되는지 알려 줘요.'] },
  { v: '1.30.1', date: '2026-12-16', title: '더 빠르고 편하게',
    items: ['인터넷이 약한 곳에서도 앱이 빨리 열리고, 업데이트 때 받는 양이 줄었어요.', '콕·박수 알림을 누르면 크루 화면으로 바로 가요. 아이폰에서 선택 칸을 눌러도 화면이 커지지 않아요.'] },
  { v: '1.30.0', date: '2026-12-16', major: true, title: '📅 크루 모임 날 정하기',
    items: ['크루 → 모임에서 되는 날짜·시간을 올리면 크루에게 알림이 가고, 각자 「돼요」로 골라요.', '날이 정해지면 「갈게요」로 함께하고, 크루 달력에 📅 가 떠요.'] },
  { v: '1.29.6', date: '2026-12-16', title: '안드로이드 폰 고침',
    items: ['안드로이드에서도 새 버전과 업데이트 소식이 바로 떠요.', '알림을 허용한 폰은 콕·박수를 자동으로 받을 수 있게 했어요.'] },
  { v: '1.29.5', date: '2026-12-15', title: '등 운동 동작 그림 10개',
    items: ['머신 로우, 시티드 케이블 로우, 해머 아이소래터럴 로우 등 등 운동 10개에 동작 그림이 생겼어요.'] },
  { v: '1.29.4', date: '2026-12-15', title: '콕 찌르기 더 쉽게',
    items: ['멤버 목록에서 바로 「콕」을 보낼 수 있어요.', '「크루 알림 받기」는 크루 → 멤버 맨 위에서 켜요.'] },
  { v: '1.29.3', date: '2026-12-15', title: '해머 아이소래터럴 로우 추가',
    items: ['등 운동에 「해머 아이소래터럴 로우」가 생겼어요. 원판 계산은 기구 시작 무게 5.4kg부터 해요.'] },
  { v: '1.29.2', date: '2026-12-15', title: '크루 탭 정리',
    items: ['크루 탭은 달력과 멤버 목록 두 칸으로 줄였어요.'] },
  { v: '1.29.1', date: '2026-12-15', title: '업데이트 소식 닫기 버튼',
    items: ['스크롤해도 닫기 버튼이 오른쪽 위에 계속 보여요.'] },
  { v: '1.29.0', date: '2026-12-15', major: true, title: '🎉 운동 끝 축하 · 👏 박수',
    items: ['운동을 끝내면 이번 주 목표·연속 기록·신기록을 축하해 줘요. 달력엔 연속 줄·금빛 주·전원 출석이 떠요.', '크루 달력 날짜에서 오늘 운동한 멤버에게 박수를 보낼 수 있어요.'] },
  { v: '1.28.0', date: '2026-12-15', major: true, title: '💪 크루 콕 찌르기',
    items: ['멤버 화면의 「콕」으로 「운동하러 가자!」 알림을 보내요. 하고 싶은 말도 쓸 수 있어요.', '받으려면 홈 화면 앱의 크루 → 멤버에서 「크루 알림 받기」를 켜 주세요.'] },
  { v: '1.27.3', date: '2026-12-15', major: true, title: '크루 달력 날짜 누르면 바로 보기',
    items: ['날짜를 누르면 각자 몇 시에 시작해 얼마나 했는지 바로 떠요.', '달력과 꾸준왕이 한 화면에 다 보여요.'] },
  { v: '1.27.2', date: '2026-12-15', title: '업데이트 소식 정리',
    items: ['같은 날 소식은 한 장으로 묶고, 주요 소식만 알려요.'] },
  { v: '1.27.1', date: '2026-12-15', title: '운동 끝내기 버튼',
    items: ['「운동 끝내기」 버튼을 더 잘 보이게 했어요.'] },
  { v: '1.27.0', date: '2026-12-15', major: true, title: '화면이 꺼져도 휴식 끝 알림',
    items: ['화면을 꺼 둬도 휴식이 끝나면 잠금 화면에 알림이 와요.', '휴식 끝 소리에 「신호등」이 생겼어요.'] },
  { v: '1.26.2', date: '2026-12-15', title: '실수로 끝낸 운동 이어하기',
    items: ['실수로 끝낸 운동을 12시간 안에 이어서 할 수 있어요.'] },
  { v: '1.26.1', date: '2026-12-15', title: '업데이트 소식 다듬기',
    items: ['소식 화면에 닫기 버튼이 생겼어요.'] },
  { v: '1.26.0', date: '2026-12-15', major: true, title: '크루 달력 보상 · 운동일지',
    items: ['한 주 3일 운동하면 불꽃, 이달 최다 운동 멤버는 왕관!', '운동일지도 한 장씩 넘겨 봐요.'] },
  { v: '1.25.0', date: '2026-12-15', major: true, title: '운동마다 kg · lb',
    items: ['운동마다 kg과 lb를 따로 고를 수 있어요.'] },
  { v: '1.24.0', date: '2026-12-15', title: '업데이트 소식',
    items: ['새 소식을 앱 안에서 볼 수 있어요.'] },
  { v: '1.23.0', date: '2026-12-15', major: true, title: '나의 현황 새 단장',
    items: ['한 장씩 넘겨 보는 5쪽, 운동 달력에 도장·별·트로피가 찍혀요.'] },
  { v: '1.22.1', date: '2026-12-15', title: '나의 현황 다듬기',
    items: ['주 평균 운동 횟수를 더 정확하게 계산해요.'] },
  { v: '1.22.0', date: '2026-12-15', major: true, title: '원판 계산기 · 최고 기록 · 몸 기록',
    items: ['끼울 원판 계산, 종목별 최고 기록, 체중·사진 기록이 생겼어요.'] },
  { v: '1.21.1', date: '2026-12-15', title: '흰 디자인 통일',
    items: ['운동 분석·신체 성장도 흰 화면으로 바뀌었어요.'] },
  { v: '1.21.0', date: '2026-12-15', major: true, title: '분석 리포트',
    items: ['내 기록을 보고 이번 주 할 일을 알려 줘요.'] },
  { v: '1.20.0', date: '2026-12-14', major: true, title: '자동으로 다음 세트',
    items: ['휴식이 끝나면 바로 기록 화면으로 넘어가요.'] },
  { v: '1.19.1', date: '2026-12-08', title: '로그인 화면 정리',
    items: ['버전 표시가 다른 내용과 겹치지 않아요.'] },
  { v: '1.18.1', date: '2026-12-05', major: true, title: '웜업 자동 추가',
    items: ['버튼 하나로 웜업 세트 3개를 넣어 줘요.'] },
  { v: '1.18.0', date: '2026-12-05', major: true, title: '세트 유형 · 슈퍼세트',
    items: ['세트마다 웜업·드랍·실패를 고르고, 두 운동을 묶어 번갈아 해요.'] },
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

/** 같은 날 버전을 하나로: [{ date, from, to, versions, major: [소식], minor: [소식] }] (새 날짜부터) */
export function groupByDay(notes) {
  const days = [];
  for (const n of notes) {
    let d = days.find(x => x.date === n.date);
    if (!d) days.push(d = { date: n.date, from: n.v, to: n.v, versions: [], major: [], minor: [] });
    d.versions.push(n.v);
    if (compareVersion(n.v, d.to) > 0) d.to = n.v;
    if (compareVersion(n.v, d.from) < 0) d.from = n.v;
    (n.major ? d.major : d.minor).push(n);
  }
  return days.sort((a, b) => b.date.localeCompare(a.date));
}
