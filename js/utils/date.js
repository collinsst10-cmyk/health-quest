// 날짜 유틸 — 모든 날짜는 로컬 기준 'YYYY-MM-DD' 문자열 키로 다룬다.

export const pad = n => String(n).padStart(2, '0');
export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
export const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);
/** 월요일 시작 주의 첫날 */
export const weekStart = k => { const d = parseKey(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dateKey(d); };
/** 최근 7일(오늘 포함) [시작, 오늘] — 사용자 결정(2026-12-05): 주간 통계는 월~일이 아니라 최근 7일 기준 */
export const last7 = (today = todayKey()) => [addDays(today, -6), today];
export const monthKey = k => k.slice(0, 7);
export const todayKey = () => dateKey(new Date());
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const DOW = '일월화수목금토';
export const dowOf = k => DOW[parseKey(k).getDay()];
export const shortDate = k => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
