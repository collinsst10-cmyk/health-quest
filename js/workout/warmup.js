// 웜업 세트 자동 계산 (순수 함수) — 본 세트 무게의 40%×10, 60%×5, 80%×3.
// 무게는 화면 단위(kg/lb) 그대로 받아 기구 단위(step)로 맞추고, 바벨은 빈 봉보다 가볍게 하지 않는다.

export const WARMUP_STEPS = [[0.4, 10], [0.6, 5], [0.8, 3]];

/**
 * @param {number} target 본 세트 무게
 * @param {{ step?: number, bar?: number }} o step: 무게 단위, bar: 빈 봉 무게(바벨이 아니면 0)
 * @returns {{ kg: number, reps: number }[]} 가벼운 것부터. 본 세트가 너무 가벼우면 빈 배열
 */
export function warmupPlan(target, { step = 2.5, bar = 0 } = {}) {
  target = +target;
  if (!(target > 0) || !(step > 0)) return [];
  const out = [];
  for (const [pct, reps] of WARMUP_STEPS) {
    const kg = Math.max(bar, Math.round((target * pct) / step) * step);
    const v = Math.round(kg * 100) / 100;
    // 본 세트와 같거나 무겁고, 바로 앞 웜업과 같은 무게는 뺀다
    if (v <= 0 || v >= target || out.some(x => x.kg === v)) continue;
    out.push({ kg: v, reps });
  }
  return out;
}
