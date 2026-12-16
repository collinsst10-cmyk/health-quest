// 크루 모임(만나는 날 정하기) 계산 — 화면(window)에 손대지 않는다. 테스트가 그대로 불러온다.
// 모임 m = { id, host, title, slots: [ISO 시각…], fixed: 후보 번호|null, created_at, crew_meetup_votes: [{ user_id, slot }] }

export const MEET_MAX_SLOTS = 4;
export const MEET_DAYS = 14;               // 만들 때 고를 수 있는 날 (오늘부터 14일)
export const MEET_TITLES = ['같이 운동해요']; // 모임 이름은 고르지 않는다(사용자 요청) — 기본 이름 하나
// 시간 고르기: 헬스장 가는 시간대를 줄마다 버튼으로 (누르기만 하면 됨, 2026-12-16 사용자 요청)
export const HOUR_ROWS = [['아침', [6, 7, 8, 9, 10, 11]], ['낮', [12, 13, 14, 15, 16, 17]], ['저녁', [18, 19, 20, 21, 22, 23]]];
/** 19 → 「오후 7시」, 19·30분 → 「오후 7시 30분」 */
export const hourLabel = (h, half = false) => `${h < 12 ? '오전' : h === 12 ? '낮' : '오후'} ${h % 12 || 12}시${half ? ' 30분' : ''}`;
const GRACE = 3 * 3600 * 1000;             // 모임 시각이 지나도 3시간은 보인다 (운동하는 동안)
const DOW = '일월화수목금토';
const pad = n => String(n).padStart(2, '0');

const ms = x => +new Date(x);
/** 모임이 실제로 열리는(또는 열릴 수 있는 마지막) 시각 */
export const meetEnd = m => (m.fixed != null ? ms(m.slots[m.fixed]) : Math.max(...m.slots.map(ms)));
/** 아직 보여 줄 모임인지 (지난 지 3시간 안) */
export const isActive = (m, now = Date.now()) => meetEnd(m) > now - GRACE;

/** 후보별 사람: [{ i, at, ids:Set, n, best }] — best = 가장 많이 고른 후보(같으면 함께, 0명은 아님) */
export function slotStats(m) {
  const votes = m.crew_meetup_votes || m.votes || [];
  const rows = m.slots.map((at, i) => ({ i, at, ids: new Set(votes.filter(v => v.slot === i).map(v => v.user_id)) }));
  rows.forEach(r => { r.n = r.ids.size; });
  const top = Math.max(0, ...rows.map(r => r.n));
  rows.forEach(r => { r.best = top > 0 && r.n === top && rows.length > 1; });
  return rows;
}

/** 확정된 모임에 오는 사람 id 목록 */
export const goingIds = m => (m.fixed == null ? [] : [...slotStats(m)[m.fixed].ids]);
/** 내가 아직 하나도 안 고른 투표 중 모임인지 */
export const needsMyVote = (m, me) => m.fixed == null && m.host !== me && !(m.crew_meetup_votes || m.votes || []).some(v => v.user_id === me);

/** 보여 줄 순서: 내가 아직 안 고른 투표 → 가까운 확정 → 나머지 투표 (같으면 시각이 이른 순) */
export function sortMeetups(list, me, now = Date.now()) {
  const rank = m => (needsMyVote(m, me) ? 0 : m.fixed != null ? 1 : 2);
  return list.filter(m => isActive(m, now)).sort((a, b) => rank(a) - rank(b) || meetFirst(a) - meetFirst(b));
}
const meetFirst = m => (m.fixed != null ? ms(m.slots[m.fixed]) : Math.min(...m.slots.map(ms)));

/** 「12/20 (토)」 · 「오후 7:00」 */
export function whenParts(iso) {
  const d = new Date(iso);
  const h = d.getHours();
  return { date: `${d.getMonth() + 1}/${d.getDate()}`, dow: DOW[d.getDay()], time: `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(d.getMinutes())}`, key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, sat: d.getDay() === 6, sun: d.getDay() === 0 };
}
/** 「09:00」 → 「오전 9시」, 「19:30」 → 「오후 7:30」 */
export function timeLabel(t) {
  const [h, m] = String(t).split(':').map(Number);
  return `${h < 12 ? '오전' : h === 12 ? '낮' : '오후'} ${h % 12 || 12}${m ? `:${pad(m)}` : '시'}`;
}

/** D-day 글자: 오늘 / 내일 / D-3 / 지난 모임 */
export function dday(iso, now = new Date()) {
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  const b = new Date(iso); b.setHours(0, 0, 0, 0);
  const n = Math.round((b - a) / 86400000);
  if (n < 0) return '지난 모임';
  return n === 0 ? '오늘' : n === 1 ? '내일' : `D-${n}`;
}

/**
 * 만들기 화면에서 고른 날(YYYY-MM-DD)·시각(HH:MM)으로 후보 만들기 — 날 × 시각, 이른 순, 지난 시각은 뺀다.
 * 답: { slots: [ISO…], err } — 후보가 없거나 4개를 넘으면 err
 */
export function buildSlots(dates, times, now = Date.now()) {
  const out = [];
  for (const d of [...new Set(dates)]) for (const t of [...new Set(times)]) {
    const [y, mo, da] = d.split('-').map(Number);
    const [h, mi] = String(t).split(':').map(Number);
    if (![y, mo, da, h, mi].every(Number.isFinite)) continue;
    const at = new Date(y, mo - 1, da, h, mi);
    if (+at > now) out.push(at);
  }
  out.sort((a, b) => a - b);
  const slots = out.map(x => x.toISOString());
  if (!dates.length) return { slots, err: '날짜를 골라 주세요' };
  if (!times.length) return { slots, err: '시간을 골라 주세요' };
  if (!slots.length) return { slots, err: '이미 지난 시간이에요' };
  if (slots.length > MEET_MAX_SLOTS) return { slots, err: `후보는 ${MEET_MAX_SLOTS}개까지예요 (날짜 × 시간 = ${slots.length}개)` };
  return { slots, err: '' };
}

/** 달력에 찍을 확정 모임: 날짜(YYYY-MM-DD) → [{ m, at, going }] */
export function meetDays(list) {
  const map = new Map();
  for (const m of list || []) {
    if (m.fixed == null) continue;
    const at = m.slots[m.fixed];
    const { key } = whenParts(at);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ m, at, going: goingIds(m) });
  }
  return map;
}
