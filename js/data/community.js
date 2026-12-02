// COMMUNITY 시연 데이터 — 4단계(회원/친구 서버)에서 API 응답으로 교체될 부분.
// 화면은 이 모양의 데이터만 기대하므로 같은 필드로 내려주면 그대로 동작한다.

export const DEMO_FRIENDS = [
  { id: 'f1', name: '번개주먹', level: 22, bp: 18420, weekDays: 4, monthDays: 9, streak: 12, growth: 6.2, color: '#ff8a1f', status: '하체 수련 완료' },
  { id: 'f2', name: '새벽러너', level: 15, bp: 9870, weekDays: 5, monthDays: 11, streak: 21, growth: 3.1, color: '#4dffd2', status: '러닝 5km' },
  { id: 'f3', name: '스쿼트요정', level: 18, bp: 13250, weekDays: 3, monthDays: 8, streak: 5, growth: 11.4, color: '#ffe14d', status: '스쿼트 PR 갱신!' },
  { id: 'f4', name: '철판김', level: 27, bp: 24100, weekDays: 2, monthDays: 6, streak: 2, growth: 1.8, color: '#ff4136', status: '휴식일 🌙' },
  { id: 'f5', name: '헬린이탈출', level: 7, bp: 4310, weekDays: 3, monthDays: 7, streak: 8, growth: 14.9, color: '#b6ff3b', status: '첫 풀업 성공' },
];

export const DEMO_FEED = [
  { id: 'p1', friend: 'f3', ago: '12분 전', text: '스쿼트 개인 기록 갱신! 100kg × 5', tag: 'PR', cheers: 8 },
  { id: 'p2', friend: 'f1', ago: '1시간 전', text: '하체 수련 완료 · 18세트 · 72분', tag: '인증', cheers: 5 },
  { id: 'p3', friend: 'f4', ago: '3시간 전', text: '오늘은 계획된 휴식일. 수면 8시간 회복 미션 달성', tag: '회복', cheers: 3 },
  { id: 'p4', friend: 'f5', ago: '어제', text: '드디어 첫 풀업 성공 🎉 레벨 7 달성', tag: '레벨업', cheers: 14 },
  { id: 'p5', friend: 'f2', ago: '어제', text: '21일 연속 수련 달성 🔥', tag: '연속', cheers: 9 },
];

/** metric: 내 값은 게임 상태에서 계산 (monthSets | monthDays | weekDays) */
export const DEMO_CHALLENGES = [
  { id: 'c1', name: '이달의 200세트', desc: '한 달 동안 누적 200세트', metric: 'monthSets', goal: 200, unit: '세트', members: [['번개주먹', 164], ['스쿼트요정', 131], ['철판김', 88]] },
  { id: 'c2', name: '12일 수련 원정대', desc: '이번 달 12일 이상 수련', metric: 'monthDays', goal: 12, unit: '일', members: [['새벽러너', 11], ['번개주먹', 9], ['헬린이탈출', 7]] },
];
