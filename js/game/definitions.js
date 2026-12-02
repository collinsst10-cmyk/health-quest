// Z-TRAINING 게임 콘텐츠 정의 — 수치 조정은 이 파일에서만 한다.
// 각 check 함수는 실제 기록에서 계산된 집계값만 받는다 (순수 함수).

/** 하루 획득 가능한 EXP 상한 (기록 EXP + 일일 퀘스트 EXP). 무리한 반복 입력 방지. */
export const DAILY_XP_CAP = 300;
/** 물 EXP는 하루 8컵까지만 인정 */
export const WATER_XP_CUPS = 8;
/** 종류별 하루 EXP 인정 횟수 (운동은 중복 제외 후 상위 2회) */
export const PER_DAY_LIMIT = { workout: 2, meal: 4, sleep: 1, weight: 1, mood: 1 };

export const LEVEL_TITLES = [
  { lv: 1, name: '수련 입문자' },
  { lv: 3, name: '견습 전사' },
  { lv: 5, name: '하급 전사' },
  { lv: 10, name: '중급 전사' },
  { lv: 15, name: '엘리트 전사' },
  { lv: 20, name: '초전사' },
  { lv: 30, name: '전설의 전사' },
];

/** 전투력 등급 (스카우터 판독 결과) */
export const POWER_TIERS = [
  { min: 0, name: '일반인', color: '#cfe8d6' },
  { min: 2000, name: '수련생', color: '#b6ff3b' },
  { min: 5000, name: '숙련자', color: '#4dffd2' },
  { min: 10000, name: '강자', color: '#ffe14d' },
  { min: 20000, name: '초인', color: '#ff8a1f' },
  { min: 50000, name: '측정 불가', color: '#ff4136' },
];

const pct = (cur, goal) => Math.min(1, goal ? cur / goal : 0);
const prog = (cur, goal, unit) => ({ p: pct(cur, goal), text: `${Math.min(cur, goal)}/${goal}${unit}` });
const round1 = n => Math.round(n * 10) / 10;

/** 일일 퀘스트 — 입력: 하루 요약 */
export const DAILY_QUESTS = [
  {
    id: 'd-train', name: '오늘의 수련', desc: '운동 1회 기록하기', xp: 30, icon: '⚡',
    check: s => prog(s.workouts, 1, '회'),
  },
  {
    id: 'd-push', name: '한계 돌파', desc: '10세트 이상 또는 40분 이상 수련', xp: 30, icon: '🔥',
    check: s => {
      const a = pct(s.sets, 10), b = pct(s.minutes, 40);
      return { p: Math.max(a, b), text: a >= b ? `${Math.min(s.sets, 10)}/10세트` : `${Math.min(s.minutes, 40)}/40분` };
    },
  },
  {
    id: 'd-recover', name: '회복도 수련이다', desc: '수면 7시간 이상 또는 물 8컵', xp: 20, icon: '🌙',
    check: s => {
      const a = pct(s.sleep, 7), b = pct(s.water, 8);
      return { p: Math.max(a, b), text: a >= b ? `수면 ${round1(Math.min(s.sleep, 7))}/7h` : `물 ${Math.min(s.water, 8)}/8컵` };
    },
  },
];

/** 주간 퀘스트 (월~일) — 입력: 기간 누적값 */
export const WEEKLY_QUESTS = [
  { id: 'w-days', name: '주 3일 수련', desc: '이번 주 3일 이상 운동', xp: 100, icon: '📅', check: a => prog(a.workDays, 3, '일') },
  { id: 'w-rest', name: '계획된 휴식', desc: '운동 없이 회복 미션을 달성한 날 1일', xp: 50, icon: '🛌', check: a => prog(a.restDays, 1, '일') },
  { id: 'w-pr', name: '자기 기록 돌파', desc: '개인 기록 1회 갱신', xp: 80, icon: '📈', check: a => prog(a.prs, 1, '회') },
  { id: 'w-sets', name: '주간 40세트', desc: '이번 주 누적 40세트', xp: 80, icon: '🏋️', check: a => prog(a.sets, 40, '세트') },
];

/** 월간 퀘스트 */
export const MONTHLY_QUESTS = [
  { id: 'm-days', name: '월 12일 수련', desc: '이번 달 12일 이상 운동', xp: 300, icon: '🗓️', check: a => prog(a.workDays, 12, '일') },
  { id: 'm-pr', name: '성장의 증명', desc: '이번 달 개인 기록 3회 갱신', xp: 200, icon: '🚀', check: a => prog(a.prs, 3, '회') },
  { id: 'm-rest', name: '회복 마스터', desc: '이번 달 회복 미션 15일 달성', xp: 150, icon: '🌙', check: a => prog(a.recoverDays, 15, '일') },
];

/** 드래곤볼 7개 — 입력: 누적 카운터 */
export const DRAGON_BALLS = [
  { star: 1, name: '시작의 구슬', desc: '첫 운동 기록', check: c => c.workouts >= 1 },
  { star: 2, name: '끈기의 구슬', desc: '3일 연속 활동', check: c => c.maxStreak >= 3 },
  { star: 3, name: '회복의 구슬', desc: '회복 미션 5회 달성', check: c => c.recoverDays >= 5 },
  { star: 4, name: '돌파의 구슬', desc: '개인 기록 3회 갱신', check: c => c.prs >= 3 },
  { star: 5, name: '완주의 구슬', desc: '주간 퀘스트 올클리어 1회', check: c => c.weeklyAllClear >= 1 },
  { star: 6, name: '인내의 구슬', desc: '누적 수련 50일', check: c => c.workouts >= 50 },
  { star: 7, name: '각성의 구슬', desc: '레벨 25 달성', check: c => c.level >= 25 },
];

/** 업적 (배지). title 이 있으면 칭호도 함께 해금 */
export const ACHIEVEMENTS = [
  { id: 'first', name: '첫 수련', desc: '첫 운동 기록', icon: '⚡', check: c => c.workouts >= 1 },
  { id: 'w10', name: '수련 10일', desc: '누적 수련 10일', icon: '🥉', check: c => c.workouts >= 10 },
  { id: 'w50', name: '수련 50일', desc: '누적 수련 50일', icon: '🥈', check: c => c.workouts >= 50 },
  { id: 'w100', name: '수련 100일', desc: '누적 수련 100일', icon: '🥇', title: '백전의 전사', check: c => c.workouts >= 100 },
  { id: 'pr1', name: '한계 돌파', desc: '첫 개인 기록 갱신', icon: '📈', check: c => c.prs >= 1 },
  { id: 'pr10', name: '끝없는 성장', desc: '개인 기록 10회 갱신', icon: '🚀', title: '성장하는 자', check: c => c.prs >= 10 },
  { id: 'st7', name: '7일 연속', desc: '7일 연속 활동', icon: '🔥', check: c => c.maxStreak >= 7 },
  { id: 'st30', name: '30일 연속', desc: '30일 연속 활동', icon: '☄️', title: '불굴의 수련자', check: c => c.maxStreak >= 30 },
  { id: 'vol10', name: '10톤 클럽', desc: '누적 볼륨 10,000kg', icon: '🏋️', check: c => c.volume >= 10000 },
  { id: 'vol100', name: '100톤 클럽', desc: '누적 볼륨 100,000kg', icon: '🏔️', title: '강철의 전사', check: c => c.volume >= 100000 },
  { id: 'rest10', name: '회복의 달인', desc: '회복 미션 10회 달성', icon: '🌙', check: c => c.recoverDays >= 10 },
  { id: 'allclear', name: '주간 올클리어', desc: '주간 퀘스트 전부 완료', icon: '🏆', check: c => c.weeklyAllClear >= 1 },
  { id: 'lv10', name: '레벨 10', desc: '레벨 10 달성', icon: '⭐', check: c => c.level >= 10 },
  { id: 'lv20', name: '레벨 20', desc: '레벨 20 달성', icon: '🌟', check: c => c.level >= 20 },
  { id: 'db7', name: '일곱 개의 구슬', desc: '드래곤볼 7개 수집', icon: '🐉', title: '소원을 이룬 자', check: c => c.dragonBalls >= 7 },
];
