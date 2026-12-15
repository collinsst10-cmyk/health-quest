// 원판 계산기 — 바벨 무게를 「한쪽에 끼울 원판」으로, 끼운 원판을 무게로 바꾼다.
// 화면 단위(kg/lb) 그대로 계산하고, 저장값 변환은 부르는 쪽(format.js toW/fromW)이 맡는다.
// window·DOM을 쓰지 않는다 (테스트에서 바로 불러 쓴다).

export const PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
  lb: [45, 35, 25, 10, 5, 2.5],
};
export const BARS = {
  kg: [[20, '올림픽 봉'], [15, '여성용 봉'], [10, 'EZ 바']],
  lb: [[45, '올림픽 봉'], [35, '여성용 봉'], [25, 'EZ 바']],
};
// 원판 색 (국제 규격): 25 빨강 · 20 파랑 · 15 노랑 · 10 초록 · 5 흰색 · 2.5 검정 · 1.25 은색
const COLORS = { 25: '#e51e2a', 20: '#1f5fd1', 15: '#f2c21b', 10: '#1f9a4d', 5: '#f4f5f6', 2.5: '#2a2d33', 1.25: '#b8bdc3', 0.5: '#d6d9dd' };
const COLORS_LB = { 45: '#1f5fd1', 35: '#f2c21b', 25: '#1f9a4d', 10: '#f4f5f6', 5: '#e51e2a', 2.5: '#2a2d33' };
export const plateColor = (p, u = 'kg') => (u === 'lb' ? COLORS_LB : COLORS)[p] || '#b8bdc3';

const SCALE = 100; // 0.01 단위까지 정수로 계산
const toInt = v => Math.round(v * SCALE);

// 원판을 끼우는 머신의 시작 무게(빈 기구) — 기구에 붙은 표기 그대로. 이 종목들은 바벨처럼 원판 계산기를 쓴다.
// 해머 스트렝스 아이소래터럴 로우: 「Start 12 lbs./5.4Kg」 (2026-12 사용자 헬스장 사진)
export const MACHINE_START = {
  'iso-lateral-row': { kg: 5.4, lb: 12 },
};
export const machineStart = (exId, u = 'kg') => MACHINE_START[exId]?.[u] ?? null;
/** 이 종목의 「빈 무게」: 시작 무게가 있는 머신이면 그 값, 아니면 설정의 빈 봉 */
export function barFor(settings = {}, u = 'kg', exId = null) {
  const m = machineStart(exId, u);
  return m != null ? m : barOf(settings, u);
}

/** 설정에서 이 단위로 쓸 원판 (끈 원판 제외) */
export function platesOf(settings = {}, u = 'kg') {
  const off = new Set((settings.plateOff?.[u] || []).map(Number));
  return PLATES[u].filter(p => !off.has(p));
}
/** 설정의 빈 봉 무게 (화면 단위) */
export function barOf(settings = {}, u = 'kg') {
  const v = +settings.plateBar?.[u];
  return v >= 0 && Number.isFinite(v) && settings.plateBar?.[u] != null ? v : BARS[u][0][0];
}

/**
 * 한쪽 무게를 가진 원판으로 정확히 만들 수 있는 가장 적은 개수의 조합.
 * @returns {number[]|null} 큰 원판부터 (안쪽부터 끼우는 순서), 못 만들면 null
 */
function solveSide(side, plates) {
  const target = toInt(side);
  if (target < 0) return null;
  if (target === 0) return [];
  const ps = [...plates].sort((a, b) => b - a).map(toInt).filter(p => p > 0);
  if (!ps.length) return null;
  const best = new Array(target + 1).fill(Infinity);
  const from = new Array(target + 1).fill(-1);
  best[0] = 0;
  for (let v = 1; v <= target; v++) {
    for (const p of ps) {
      if (p <= v && best[v - p] + 1 < best[v]) { best[v] = best[v - p] + 1; from[v] = p; }
    }
  }
  if (!Number.isFinite(best[target])) return null;
  const out = [];
  for (let v = target; v > 0; v -= from[v]) out.push(from[v] / SCALE);
  return out.sort((a, b) => b - a);
}

/** [20, 5, 1.25, 1.25] → [[20,1],[5,1],[1.25,2]] */
export function groupPlates(list) {
  const m = new Map();
  for (const p of list) m.set(p, (m.get(p) || 0) + 1);
  return [...m].sort((a, b) => b[0] - a[0]);
}

/**
 * 총무게 → 한쪽 원판.
 * @returns {{ ok: boolean, side: number[], perSide: number, below?: number, above?: number, light?: boolean }}
 *  ok=false 이면 below/above 에 가장 가까운 맞출 수 있는 무게 (없으면 null)
 */
export function platesFor(total, { bar = 20, plates = PLATES.kg } = {}) {
  total = +total;
  if (!(total > 0)) return { ok: false, side: [], perSide: 0, empty: true };
  if (total < bar - 1e-9) return { ok: false, side: [], perSide: 0, light: true, below: null, above: bar };
  const perSide = Math.round(((total - bar) / 2) * SCALE) / SCALE;
  const side = solveSide(perSide, plates);
  if (side) return { ok: true, side, perSide };
  const small = Math.min(...plates.filter(p => p > 0)) * 2;
  const step = Number.isFinite(small) ? small : 2.5;
  let below = null, above = null;
  for (let k = 1; k <= 400 && (below == null || above == null); k++) {
    const lo = Math.round((total - k * step / 10) * SCALE) / SCALE;
    const hi = Math.round((total + k * step / 10) * SCALE) / SCALE;
    if (below == null && lo >= bar && solveSide((lo - bar) / 2, plates)) below = lo;
    if (above == null && solveSide((hi - bar) / 2, plates)) above = hi;
  }
  return { ok: false, side: [], perSide, below, above };
}

/** 한쪽 원판 목록 → 총무게 */
export const totalOf = (bar, side) => Math.round((bar + 2 * side.reduce((n, p) => n + p, 0)) * SCALE) / SCALE;

/** 「20 + 5 + 1.25」 */
export const sideText = side => groupPlates(side).map(([p, n]) => (n > 1 ? `${p}×${n}` : `${p}`)).join(' + ');
