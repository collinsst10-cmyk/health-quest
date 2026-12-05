// 크루 랭킹 계산 (화면·서버와 상관없는 순수 함수 — 시험에서 바로 불러 쓴다)
// 멤버 피드백(2026-12-05): 월별 빈도 랭킹·증량 랭킹·상체왕·하체왕·부위별 랭킹. 기준은 사용자 결정:
//  - 출석왕: 그 달 운동한 날 수(하루 여러 번은 1일). 같으면 총 무게가 많은 사람이 위.
//  - 증량왕: 지난달과 그 달 모두 한 무게 운동의 최고 기록(추정 1RM) 상승률 평균. 2종목 이상 비교돼야 순위에 든다.
//  - 상체왕·하체왕·부위별: 그 달 그 부위 운동의 총 무게(무게×횟수).
import { e1rm } from '../workout/calc.js';

export const MIN_GROWTH_EXERCISES = 2;

/** 화면의 부위 칸 → 운동 데이터의 부위들 */
export const PART_GROUPS = [
  ['가슴', ['가슴']], ['등', ['등']], ['어깨', ['어깨']], ['팔', ['이두', '삼두', '전완']], ['하체', ['하체']], ['복근', ['복근']],
];
export const UPPER = ['가슴', '등', '어깨', '이두', '삼두', '전완'];
export const LOWER = ['하체'];
export const partsOf = group => (group === 'upper' ? UPPER : group === 'lower' ? LOWER : (PART_GROUPS.find(([k]) => k === group) || [, [group]])[1]);

/** 달 이동: shiftMonth('2026-12', -1) → '2026-11' */
export function prevMonth(month, n = -1) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const inMonth = (rows, month) => rows.filter(c => (c.workout_date || '').startsWith(month));
const byUser = rows => {
  const m = new Map();
  for (const c of rows) { if (!m.has(c.user_id)) m.set(c.user_id, []); m.get(c.user_id).push(c); }
  return m;
};

/** 종목의 부위: 새 기록은 요약에 부위가 있고, 예전 기록은 종목 이름으로 찾는다 */
export const partOfExercise = (x, partByName) => x.part || partByName?.get(x.name) || null;
/** 종목의 총 무게: 새 기록은 요약에 있고, 예전 기록은 최고 세트 × 세트 수로 어림한다 */
export function volOfExercise(x) {
  if (x.track !== 'wr') return 0;
  if (Number.isFinite(+x.vol) && x.vol !== undefined && x.vol !== null) return +x.vol;
  return (+x.best?.kg || 0) * (+x.best?.reps || 0) * (+x.sets || 0);
}

/** 같은 값이면 같은 순위 (1, 1, 3 …) */
export function withRanks(list, key) {
  let prev = null, rank = 0;
  return list.map((x, i) => { const k = key(x); if (k !== prev) { rank = i + 1; prev = k; } return { ...x, rank }; });
}

/** 출석왕: [{ id, days, vol }] 많은 순 */
export function attendance(rows, month) {
  const out = [];
  for (const [id, list] of byUser(inMonth(rows, month))) {
    out.push({ id, days: new Set(list.map(c => c.workout_date)).size, vol: list.reduce((n, c) => n + (+c.summary?.volume_kg || 0), 0) });
  }
  out.sort((a, b) => b.days - a.days || b.vol - a.vol);
  return withRanks(out, x => `${x.days}|${x.vol}`).map(x => ({ ...x, value: x.days }));
}

/** 부위 총 무게: group = 'upper' | 'lower' | '가슴' … → [{ id, vol, days, best: { name, kg, reps } }] 많은 순 (0인 사람은 빠짐) */
export function partVolume(rows, month, group, partByName) {
  const parts = partsOf(group);
  const out = [];
  for (const [id, list] of byUser(inMonth(rows, month))) {
    let vol = 0, best = null;
    const days = new Set();
    for (const c of list) for (const x of c.summary?.exercises || []) {
      if (!parts.includes(partOfExercise(x, partByName))) continue;
      const v = volOfExercise(x);
      if (v > 0) { vol += v; days.add(c.workout_date); }
      const e = x.track === 'wr' ? e1rm(+x.best?.kg, +x.best?.reps) : 0;
      if (e > 0 && (!best || e > best.e)) best = { name: x.name, kg: +x.best.kg, reps: +x.best.reps, e };
    }
    if (vol > 0) out.push({ id, vol: Math.round(vol), days: days.size, best });
  }
  out.sort((a, b) => b.vol - a.vol);
  return withRanks(out, x => x.vol).map(x => ({ ...x, value: x.vol }));
}

/** 종목별 그 달 최고 세트(추정 1RM 기준) */
function bestByExercise(list) {
  const m = new Map();
  for (const c of list) for (const x of c.summary?.exercises || []) {
    if (x.track !== 'wr') continue;
    const e = e1rm(+x.best?.kg, +x.best?.reps);
    if (!(e > 0)) continue;
    const cur = m.get(x.name);
    if (!cur || e > cur.e) m.set(x.name, { e, kg: +x.best.kg, reps: +x.best.reps });
  }
  return m;
}

/**
 * 증량왕: 지난달 대비 종목별 최고 기록(추정 1RM) 상승률의 평균(%).
 * → { ranked: [{ id, pct, n, top: { name, from, to } }], short: [{ id, n }] }  (short = 비교할 종목이 부족한 사람)
 */
export function growth(rows, month) {
  const prev = prevMonth(month);
  const now = byUser(inMonth(rows, month));
  const before = byUser(inMonth(rows, prev));
  const ranked = [], short = [];
  for (const [id, list] of now) {
    const a = bestByExercise(before.get(id) || []);
    const b = bestByExercise(list);
    const diffs = [];
    for (const [name, cur] of b) {
      const old = a.get(name);
      if (old) diffs.push({ name, r: cur.e / old.e - 1, from: old.kg, to: cur.kg });
    }
    if (diffs.length < MIN_GROWTH_EXERCISES) { short.push({ id, n: diffs.length }); continue; }
    const pct = Math.round((diffs.reduce((n, d) => n + d.r, 0) / diffs.length) * 1000) / 10;
    const top = diffs.reduce((x, y) => (y.r > x.r ? y : x));
    ranked.push({ id, pct, n: diffs.length, top: { name: top.name, from: top.from, to: top.to } });
  }
  ranked.sort((a, b) => b.pct - a.pct || b.n - a.n);
  return { ranked: withRanks(ranked, x => x.pct).map(x => ({ ...x, value: x.pct })), short };
}

/** 이름 → 부위 (운동 목록에서) */
export function partMap(exercises) {
  const m = new Map();
  for (const ex of exercises || []) if (ex?.ko && ex?.part) m.set(ex.ko, ex.part);
  return m;
}
