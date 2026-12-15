// 몸 기록 계산 (화면 없이 쓰는 순수 함수) — 최근 값과 변화, 날짜에 맞는 측정값, 사진 간격
import { daysBetween } from './date.js';

export const BODY_METRICS = [
  ['weight', '체중', 'kg', 0.1], ['muscle', '골격근량', 'kg', 0.1], ['fatKg', '체지방량', 'kg', 0.1], ['fatPct', '체지방률', '%', 0.1],
  ['waist', '허리', 'cm', 0.5], ['chest', '가슴', 'cm', 0.5], ['arm', '팔', 'cm', 0.5], ['thigh', '허벅지', 'cm', 0.5],
];
export const HERO_METRICS = ['weight', 'muscle', 'fatPct'];
export const SIZE_METRICS = ['waist', 'chest', 'arm', 'thigh'];

const sorted = body => [...(body || [])].filter(b => b?.date).sort((a, b) => a.date.localeCompare(b.date));
export const r1 = v => Math.round(v * 10) / 10;

/**
 * 항목 하나의 최근 값과 비교 기준(가능하면 4주 이상 전, 없으면 바로 앞 측정)
 * @returns {{ value: number, date: string, diff: number|null, base: string|null } | null}
 */
export function latest(body, key) {
  const list = sorted(body).filter(b => +b[key] > 0);
  const last = list.at(-1);
  if (!last) return null;
  const older = list.slice(0, -1);
  const base = [...older].reverse().find(b => daysBetween(b.date, last.date) >= 28) || older.at(-1) || null;
  return { value: +last[key], date: last.date, diff: base ? r1(+last[key] - +base[key]) : null, base: base?.date || null };
}

/** date 당일이나 그 전 가장 가까운 측정값 (없으면 그 뒤 첫 측정) */
export function valueAt(body, key, date, { after = true } = {}) {
  const list = sorted(body).filter(b => +b[key] > 0);
  const before = list.filter(b => b.date <= date).at(-1);
  return before ? +before[key] : after ? list.find(b => b.date > date)?.[key] ?? null : null;
}

/** 두 날짜 사이 항목별 변화 [[key, label, unit, diff]] — 앞 날짜는 그날까지(없으면 처음 측정), 뒤 날짜는 그날까지의 값. 같은 측정을 비교하면 빼기 */
export function compareAt(body, from, to) {
  return BODY_METRICS.flatMap(([k, l, u]) => {
    const list = sorted(body).filter(x => +x[k] > 0);
    const ea = list.filter(x => x.date <= from).at(-1) || list[0];
    const eb = list.filter(x => x.date <= to).at(-1);
    return ea && eb && ea !== eb && ea.date < eb.date ? [[k, l, u, r1(+eb[k] - +ea[k])]] : [];
  });
}

/** 마지막 사진 후 며칠 (사진이 없으면 null) */
export function daysSincePhoto(photos, today) {
  const last = [...(photos || [])].map(p => p.date).sort().at(-1);
  return last ? daysBetween(last, today) : null;
}
