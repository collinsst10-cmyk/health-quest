// 신체 성장 — 부위별로 완료한 세트를 센다. 저장된 운동 기록만으로 계산하는 순수 함수 모음.
// 레벨·경험치는 쓰지 않는다 (사용자 요청 2026-12-29: 「레벨업 요소는 다 빼라」).

import { doneSessions, doneSets } from '../workout/calc.js';
import { addDays, weekStart } from '../utils/date.js';

// ---------- 부위 ----------
// x, y: 해부도 그림(assets/game/anatomy-*.webp)에서 근육 점의 위치(%). label: 그림 속 이름표의 위치(%, 왼쪽·위·너비·높이)
export const MUSCLES = [
  { id: 'chest', ko: '가슴', side: 'front', x: 44.7, y: 22.4, label: [10.5, 16.5, 16.4, 4.2] },
  { id: 'frontDelt', ko: '전면 어깨', side: 'front', x: 65.6, y: 17.9, label: [75.9, 10.5, 20.5, 4] },
  { id: 'sideDelt', ko: '측면 어깨', side: 'front', x: 69, y: 21.7, label: [77, 18.2, 20.2, 4] },
  { id: 'biceps', ko: '이두', side: 'front', x: 33.1, y: 29.4, label: [6.5, 27.4, 15, 4] },
  { id: 'forearm', ko: '전완', side: 'front', x: 27.6, y: 40, label: [5.1, 37.8, 14.8, 4] },
  { id: 'abs', ko: '복근', side: 'front', x: 52.8, y: 37.3, label: [75.9, 32.6, 15.8, 4] },
  { id: 'quads', ko: '대퇴사두', side: 'front', x: 40.1, y: 59.5, label: [7.7, 58.5, 19.8, 4.1] },
  { id: 'calves', ko: '종아리', side: 'both', x: 63.5, y: 78.5, label: [75.5, 74.1, 17.1, 4], back: { x: 53.5, y: 80.5, label: [66.9, 78.7, 18, 3.8] } },
  { id: 'traps', ko: '승모', side: 'back', x: 46, y: 15.6, label: [67.4, 9, 15, 3.8] },
  { id: 'rearDelt', ko: '후면 어깨', side: 'back', x: 57.8, y: 20.6, label: [69.6, 17.4, 20.6, 3.8] },
  { id: 'triceps', ko: '삼두', side: 'back', x: 60, y: 28.8, label: [72, 25.9, 14.4, 3.8] },
  { id: 'lats', ko: '광배', side: 'back', x: 47.4, y: 32.5, label: [70.2, 34.7, 14.8, 3.9] },
  { id: 'erectors', ko: '척추기립근', side: 'back', x: 43, y: 40.2, label: [70.4, 42.8, 22.5, 3.9] },
  { id: 'glutes', ko: '둔근', side: 'back', x: 49.2, y: 51.2, label: [71.1, 53, 14.8, 3.8] },
  { id: 'hamstrings', ko: '햄스트링', side: 'back', x: 52, y: 63.3, label: [67.3, 64.1, 19.3, 3.8] },
];
export const MUSCLE_BY_ID = Object.fromEntries(MUSCLES.map(m => [m.id, m]));
// 목록 순서는 그림 위에서 아래로 (종아리는 양쪽 그림에 모두 나온다)
export const musclesOn = side => MUSCLES.filter(m => m.side === side || m.side === 'both')
  .map(m => (side === 'back' && m.back ? { ...m, ...m.back } : m))
  .sort((a, b) => (side === 'back' ? a.y - b.y : 0));

// 종목 데이터의 근육 이름 → 부위 id
const NAME_RULES = [
  [/대흉/, ['chest']],
  [/전면·측면/, ['frontDelt', 'sideDelt']],
  [/전면 삼각/, ['frontDelt']],
  [/측면 삼각/, ['sideDelt']],
  [/후면 삼각/, ['rearDelt']],
  [/^삼각근$|^어깨$/, ['frontDelt', 'sideDelt']],
  [/이두|상완근/, ['biceps']],
  [/삼두/, ['triceps']],
  [/전완|완요골/, ['forearm']],
  [/복직|복사|복횡|코어/, ['abs']],
  [/대퇴사두/, ['quads']],
  [/햄스트링|대퇴이두/, ['hamstrings']],
  [/둔근/, ['glutes']],
  [/비복|가자미|종아리/, ['calves']],
  [/광배|능형|대원/, ['lats']],
  [/승모/, ['traps']],
  [/척추기립/, ['erectors']],
  [/^하체$/, ['quads', 'hamstrings', 'glutes', 'calves']],
  [/^전신$/, ['chest', 'lats', 'quads', 'glutes', 'abs', 'frontDelt']],
];
// 종목 정보를 찾지 못한 기록(삭제된 사용자 종목 등)은 기록에 남은 부위로 대신한다
const PART_FALLBACK = {
  가슴: ['chest'], 등: ['lats'], 어깨: ['frontDelt', 'sideDelt'], 하체: ['quads', 'glutes'],
  이두: ['biceps'], 삼두: ['triceps'], 전완: ['forearm'], 복근: ['abs'], 전신: ['chest', 'lats', 'quads', 'abs'],
};

export function musclesFromNames(names) {
  const out = new Set();
  for (const raw of names || []) {
    const name = String(raw).trim();
    for (const [re, ids] of NAME_RULES) if (re.test(name)) ids.forEach(id => out.add(id));
  }
  return [...out];
}

/** 종목 → { primary: [부위], secondary: [부위] } (주동근에 이미 있으면 보조근에서 뺀다) */
export function exerciseTargets(ex, fallbackPart) {
  let primary = ex ? musclesFromNames(ex.primary) : [];
  if (!primary.length) primary = PART_FALLBACK[ex?.part || fallbackPart] || [];
  const secondary = ex ? musclesFromNames(ex.secondary).filter(id => !primary.includes(id)) : [];
  return { primary, secondary };
}

// ---------- 계산 ----------
export const RECENT_DAYS = 28; // 「최근 4주」

/** 하루 단위 부위별 세트 수 (주로 쓰는 부위만, 준비 세트 제외): [{date, muscles: {id: 세트}, exercises: {id: {exId: 세트}}}] */
export function dailyLog(sessions, exLookup = () => null) {
  const map = new Map();
  for (const s of doneSessions(sessions)) {
    const day = map.get(s.date) || { date: s.date, muscles: {}, exercises: {} };
    for (const we of s.exercises || []) {
      const n = doneSets(we).filter(x => x.kind !== 'W').length;
      if (!n) continue;
      for (const id of exerciseTargets(exLookup(we.exId), we.part).primary) {
        day.muscles[id] = (day.muscles[id] || 0) + n;
        const by = (day.exercises[id] ||= {});
        by[we.exId] = (by[we.exId] || 0) + n;
      }
    }
    map.set(s.date, day);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** 부위마다 최근 4주 세트, 마지막으로 한 날, 많이 한 운동 3개. max: 가장 많이 한 부위의 세트 수 */
export function computeGrowth(sessions, exLookup, today) {
  const days = dailyLog(sessions, exLookup);
  const from = addDays(today, -(RECENT_DAYS - 1));
  const muscles = Object.fromEntries(MUSCLES.map(m => {
    const by = {};
    let sets = 0, last = null;
    for (const d of days) {
      if (!d.muscles[m.id] || d.date > today) continue;
      last = d.date;
      if (d.date < from) continue;
      sets += d.muscles[m.id];
      for (const [ex, n] of Object.entries(d.exercises[m.id])) by[ex] = (by[ex] || 0) + n;
    }
    return [m.id, { sets, last, top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([exId, n]) => ({ exId, sets: n })) }];
  }));
  return { days, muscles, max: Math.max(0, ...Object.values(muscles).map(m => m.sets)) };
}

/** 최근 weeks주의 주별 세트 수 (월요일 시작, 마지막은 이번 주) */
export function muscleTrend(days, muscleId, today, weeks = 4) {
  const start = weekStart(today);
  return Array.from({ length: weeks }, (_, i) => {
    const from = addDays(start, -7 * (weeks - 1 - i)), to = addDays(from, 6);
    return { from, sets: days.reduce((n, d) => n + (d.date >= from && d.date <= to && d.date <= today ? d.muscles[muscleId] || 0 : 0), 0) };
  });
}
