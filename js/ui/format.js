// 표시용 포맷 — 저장은 항상 kg·km·초, 화면에서만 사용자의 단위로 바꾼다.
import { getState } from '../workout/state.js';
import { esc } from '../utils/dom.js';

const LB = 0.45359237;
const MI = 1.609344;

let forced = null;
/** 기록 화면은 설정 단위(kg/lb), 크루·공유 화면은 서로 바로 비교하도록 항상 kg (2026-12-05 사용자 결정) */
export const unit = () => forced || getState().settings.unit;
/** fn 안에서는 설정과 상관없이 u(kg/lb)로 표시·입력한다 */
export function withUnit(u, fn) {
  const prev = forced; forced = u === 'kg' || u === 'lb' ? u : prev;
  try { return fn(); } finally { forced = prev; }
}
/** fn 안에서는 설정과 상관없이 kg로 표시한다 */
export const inKg = fn => withUnit('kg', fn);
/**
 * 종목별 무게 단위 — 헬스장 기구마다 kg/lb 표기가 달라서 기록 화면에서 종목마다 고른다 (2026-12-15).
 * 고른 적 없으면 기록 설정 단위. 저장은 늘 kg라 합계·PR·분석·크루는 그대로다.
 */
export const exUnit = exId => {
  const s = getState().settings;
  const u = s.exUnit?.[exId];
  return u === 'kg' || u === 'lb' ? u : s.unit;
};
export const distUnit = () => getState().settings.distUnit;

const round = (v, d = 1) => { const p = 10 ** d; return Math.round(v * p) / p; };

/** kg → 표시 단위 숫자 */
export const toW = kg => (kg == null || kg === '' ? null : round(unit() === 'lb' ? +kg / LB : +kg, 2));
/** 표시 단위 입력 → kg */
export const fromW = v => (v == null || v === '' ? null : unit() === 'lb' ? +v * LB : +v);
export const toD = km => (km == null || km === '' ? null : round(distUnit() === 'mi' ? +km / MI : +km, 2));
export const fromD = v => (v == null || v === '' ? null : distUnit() === 'mi' ? +v * MI : +v);

const nf = (v, d = 1) => (+v || 0).toLocaleString('ko-KR', { maximumFractionDigits: d });
export const w = (kg, d = 1) => `${nf(toW(kg), d)}${unit()}`;
export const wNum = (kg, d = 1) => nf(toW(kg), d);
export const dist = km => `${nf(toD(km), 2)}${distUnit()}`;
export const big = v => {
  const n = +v || 0;
  if (Math.abs(n) >= 10000) return `${nf(n / 1000, 1)}k`;
  return nf(n, 0);
};
/** 볼륨: 큰 수는 t(톤) 대신 k로 줄인다 */
// 총 무게: 1만 이상은 「18.4톤」(kg) / 「18.4k lb」처럼 줄인다 (예전엔 18.4kkg로 겹쳐 보였음)
export const vol = kg => {
  const n = +toW(kg) || 0;
  if (Math.abs(n) >= 10000) return unit() === 'lb' ? `${nf(n / 1000, 1)}k lb` : `${nf(n / 1000, 1)}톤`;
  return `${nf(n, 0)}${unit()}`;
};

/** 초 → 52분 / 1시간 5분 */
export function dur(sec) {
  const m = Math.round((+sec || 0) / 60);
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`;
}
/** 초 → 12:05 / 1:02:03 */
export function clock(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = n => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
export const secText = s => (s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`);

/** 세트 한 줄 표기 */
export function setText(s, track) {
  switch (track) {
    case 'wr': return `${wNum(s.kg)}×${s.reps}`;
    case 'assist': return `보조 ${wNum(s.kg)}×${s.reps}`;
    case 'reps': return `${s.reps}회`;
    case 'bw': return s.kg > 0 ? `+${wNum(s.kg)}×${s.reps}` : `${s.reps}회`;
    case 'hold':
    case 'stretch': return secText(+s.sec || 0);
    case 'cardio': return [s.sec ? dur(s.sec) : '', s.km ? dist(s.km) : '', s.kmh ? `${nf(toD(s.kmh), 1)}${distUnit()}/h` : '', s.incline ? `경사 ${nf(s.incline, 1)}%` : ''].filter(Boolean).join(' · ');

    default: return '';
  }
}

/** 변화량 뱃지 (null이면 비교 불가) */
export function delta(ratio, { invert = false } = {}) {
  if (ratio == null || !Number.isFinite(ratio)) return '<span class="delta none">—</span>';
  const up = ratio >= 0;
  const good = invert ? !up : up;
  return `<span class="delta ${Math.abs(ratio) < 0.005 ? 'flat' : good ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(Math.round(ratio * 100))}%</span>`;
}
export function deltaAbs(diff, fmtFn = v => nf(v, 1)) {
  if (diff == null || !Number.isFinite(diff)) return '<span class="delta none">—</span>';
  if (Math.abs(diff) < 1e-9) return '<span class="delta flat">±0</span>';
  return `<span class="delta ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${fmtFn(Math.abs(diff))}</span>`;
}

export const SET_KINDS = {
  W: { short: 'W', label: '웜업 세트', name: '웜업' },
  N: { short: '', label: '일반 세트', name: '일반' },
  D: { short: 'D', label: '드랍 세트', name: '드랍' },
  F: { short: 'F', label: '실패 세트', name: '실패' },
  // 예전 기록용 — 슈퍼세트는 이제 세트가 아니라 운동끼리 묶는다 (고르는 목록에는 없음)
  S: { short: 'S', label: '슈퍼세트', name: '슈퍼', old: true },
};

/** i번째 세트의 번호: 일반·실패 세트만 번호를 올리고, 웜업은 안 세고, 드랍은 바로 앞 세트 번호를 이어 쓴다 */
export const setNo = (sets, i) => Math.max(1, sets.slice(0, i + 1).filter(x => x.kind !== 'W' && x.kind !== 'D').length);

/** 세트 번호 표시: 웜업은 W(번호 안 셈), 드랍·실패는 D3·F3처럼 본 세트 번호를 붙인다 */
export function setBadge(kind, n) {
  if (kind === 'W') return 'W';
  if (kind === 'D' || kind === 'F') return `${kind}<small>${n}</small>`;
  return String(n);
}
/** 세트 이름 (읽어 주기·제목용): 웜업 / 3세트 / 3세트 드랍 */
export const setName = (kind, n) => (kind === 'W' ? '웜업' : `${n}세트${kind === 'D' || kind === 'F' ? ` ${SET_KINDS[kind].name}` : ''}`);

export const PART_COLORS = {
  가슴: '#329F87', 등: '#5B9BD5', 어깨: '#E3A12F', 하체: '#E7AE91', 이두: '#9C89D9', 삼두: '#D9707A', 전완: '#7695AD', 복근: '#6FB7A8', 전신: '#8A9A95',
};
export const TYPE_COLORS = { weight: '#329F87', bodyweight: '#6FB7A8', cardio: '#5B9BD5', stretch: '#9C89D9', other: '#E7AE91' };

export const partTag = p => `<span class="ptag" style="--c:${PART_COLORS[p] || '#8A9A95'}">${esc(p)}</span>`;
