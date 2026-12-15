// 크루 공용 달력의 계산 (화면·서버와 상관없는 순수 함수 — 시험에서 바로 불러 쓴다)
import { addDays, parseKey, dateKey, weekStart } from './date.js';

/** 그 달(YYYY-MM)을 월요일부터 채운 칸들의 날짜 — 항상 7의 배수, 최소 5주 */
export function monthCells(month) {
  const first = `${month}-01`;
  const d = parseKey(first);
  const last = dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const start = weekStart(first);
  let count = (Math.floor((parseKey(last) - parseKey(start)) / 86400000 / 7) + 1) * 7;
  if (count < 35) count = 35;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** 달 이동: shiftMonth('2026-12', 1) → '2027-01' */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 그 달의 첫날·마지막 날 */
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  return [`${month}-01`, dateKey(new Date(y, m, 0))];
}

/**
 * 날짜별 운동한 사람: Map<날짜, [{ m, rows }]>
 * - 숨김 멤버(hidden(m) true)와 멤버 목록에 없는 사람은 빠진다
 * - 한 사람이 하루에 여러 번 해도 이름은 한 번, 기록(rows)은 모두
 * - 순서: 나 먼저, 그다음 멤버 목록 순서(닉네임 순)
 */
export function dayMap(rows, members, meId, hidden = () => false) {
  const order = new Map(members.map((m, i) => [m.id, i]));
  const byId = new Map(members.map(m => [m.id, m]));
  const out = new Map();
  for (const r of rows) {
    const m = byId.get(r.user_id);
    if (!m || hidden(m)) continue;
    const day = String(r.workout_date).slice(0, 10);
    if (!out.has(day)) out.set(day, []);
    const list = out.get(day);
    let e = list.find(x => x.m.id === m.id);
    if (!e) list.push(e = { m, rows: [] });
    e.rows.push(r);
  }
  const rank = x => (x.m.id === meId ? -1 : order.get(x.m.id));
  for (const list of out.values()) list.sort((a, b) => rank(a) - rank(b));
  return out;
}

/** 멤버마다 늘 같은 이름표 색 (0~5) */
export function colorOf(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 6;
}

/**
 * 크루 달력 보상 (그 달 기준)
 * - fire: Set("멤버id|주 시작 월요일") — 그 주(월~일)에 3일 이상 운동한 멤버 (불러온 그 달 기록 안에서 센다)
 * - kings: 이번 달 운동한 날이 가장 많은 멤버 id들 (최소 4일, 같으면 함께)
 * days: dayMap 결과 (Map<날짜, [{ m, rows }]>)
 */
export function crewRewards(days, month, { weekGoal = 3, kingMin = 4 } = {}) {
  const weekOf = d => weekStart(d);
  const perWeek = new Map();
  const perMonth = new Map();
  for (const [d, list] of days) for (const x of list) {
    const k = `${x.m.id}|${weekOf(d)}`;
    perWeek.set(k, (perWeek.get(k) || 0) + 1);
    if (d.startsWith(month)) perMonth.set(x.m.id, (perMonth.get(x.m.id) || 0) + 1);
  }
  const fire = new Set([...perWeek].filter(([, n]) => n >= weekGoal).map(([k]) => k));
  const top = Math.max(0, ...perMonth.values());
  const kings = top >= kingMin ? [...perMonth].filter(([, n]) => n === top).map(([id]) => id) : [];
  const fireCount = [...fire].filter(k => monthCells(month).filter(d => d.startsWith(month)).some(d => weekOf(d) === k.split('|')[1])).length;
  return { fire, kings, kingDays: top, fireCount, weekOf };
}
