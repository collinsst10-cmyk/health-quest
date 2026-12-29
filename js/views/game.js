// 부위 그림 공용 — 부위별 세트 계산 캐시, 해부도에서 근육만 확대한 타일
import { todayKey } from '../utils/date.js';
import { exById } from '../workout/state.js';
import { computeGrowth, MUSCLE_BY_ID } from '../game/growth.js';

const ART = './assets/game/';
let cache = { sessions: null, custom: null, day: null, value: null };

/** 기록이 바뀌었거나 날짜가 바뀌었을 때만 다시 계산 */
export function growthOf(st) {
  const day = todayKey();
  if (cache.sessions !== st.sessions || cache.custom !== st.custom || cache.day !== day) {
    cache = { sessions: st.sessions, custom: st.custom, day, value: computeGrowth(st.sessions, exById, day) };
  }
  return cache.value;
}

/** 해부도에서 해당 근육 부분만 확대해 보여주는 타일 */
const IMG_RATIO = 1086 / 1448;
export function muscleCrop(id, { zoom = 3, side } = {}) {
  const m = MUSCLE_BY_ID[id];
  const rear = side ? side === 'back' : m.side === 'back';
  const pt = rear && m.back ? m.back : m;
  const fit = (f, s) => Math.min(100, Math.max(0, ((f * s - 0.5) / (s - 1)) * 100));
  const sy = zoom / IMG_RATIO;
  return `<span class="mcrop" aria-hidden="true" style="background-image:url(${ART}anatomy-${rear ? 'back' : 'front'}.webp);background-size:${zoom * 100}% auto;background-position:${fit(pt.x / 100, zoom).toFixed(1)}% ${fit(pt.y / 100, sy).toFixed(1)}%"></span>`;
}
