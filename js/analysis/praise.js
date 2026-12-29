// 칭찬칸: 운동을 끝내면 그날 가장 특별한 것 하나를 숫자로 칭찬한다 (사용자 요청: 칭찬은 어떤 날에도 꼭 나온다).
// 화면(window)에 손대지 않는 순수 계산. 표시 글자는 fmt 로 받는다.
import { doneSessions, sessionDay, sessionSummary as summary, workSets, e1rm } from '../workout/calc.js';
import { addDays, daysBetween } from '../utils/date.js';

const STEPS = { kg: [20, 30, 40, 50, 60, 80, 100, 120, 140, 160, 180, 200, 220, 250, 300], lb: [50, 100, 135, 185, 225, 275, 315, 365, 405, 495, 585] };
const TONS = [10, 30, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000];
const DAYS = [5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 365, 500, 750, 1000];
const RECENT = 3; // 최근 이만큼의 운동에서 나온 칭찬은 뒤로 미룬다

// 같은 운동을 여러 번 훑으므로 한 번 고르는 동안만 계산 결과를 기억한다 (기록을 고치면 다시 계산)
let memo = new Map();
const once = (key, fn) => { if (!memo.has(key)) memo.set(key, fn(key)); return memo.get(key); };
const sessionSummary = s => once(s, summary);
const lift = we => once(we, liftOf);

/** 한 종목을 한 번 한 기록 요약 */
function liftOf(we) {
  const sets = workSets(we).filter(x => +x.kg > 0 && +x.reps > 0);
  if (we.track !== 'wr' || !sets.length) return null;
  const kg = Math.max(...sets.map(x => +x.kg)), top = sets.filter(x => +x.kg === kg);
  return { exId: we.exId, name: we.name, sets, kg, reps: Math.max(...top.map(x => +x.reps)), e1: Math.max(...sets.map(x => e1rm(+x.kg, +x.reps))), vol: sets.reduce((n, x) => n + x.kg * x.reps, 0) };
}

/** 이 운동에서 할 수 있는 칭찬을 특별한 것부터 모두 늘어놓는다. 맨 끝 total 은 언제나 있다 */
function candidates(all, at, { goal, body, events, fmt }) {
  const s = all[at], past = all.slice(0, at), day = sessionDay(s), sm = sessionSummary(s), out = [];
  const add = (id, tag, what, val, sub = '') => out.push({ id, tag, what, val, sub });
  const days = [...new Set(past.map(sessionDay))].sort(), newDay = !days.includes(day), total = days.length + (newDay ? 1 : 0);
  const has = new Set([...days, day]);
  const inWeek = end => { let n = 0; for (let i = 0; i < 7; i++) if (has.has(addDays(end, -i))) n++; return n; };
  const set = x => `${fmt.w(x.kg, x.exId)} × ${x.reps}회`;
  // 종목마다: 오늘 기록과 그 전 기록들(최근 것이 앞)
  const before = new Map();
  for (let i = past.length - 1; i >= 0; i--) (past[i].exercises || []).forEach(we => { const l = lift(we); if (l) (before.get(we.exId) || before.set(we.exId, []).get(we.exId)).push({ ...l, day: sessionDay(past[i]) }); });
  const lifts = (s.exercises || []).map(lift).filter(Boolean).map(l => ({ ...l, old: before.get(l.exId) || [] }));
  const known = lifts.filter(l => l.old.length);

  // 1 신기록
  const prs = events.filter(e => e.sessionId === s.id);
  if (prs.length) {
    const e = prs[0], l = lifts.find(x => x.exId === e.exId), n = new Set(prs.map(x => x.exId)).size;
    add('pr', n > 1 ? `신기록 ${n}종목` : '신기록', e.name, l ? set(l) : fmt.pr(e.kind, e.value), l?.old[0] ? `지난번 ${set(l.old[0])}` : `전 기록 ${fmt.pr(e.kind, e.prev)}`);
  }
  // 15 운동한 날 돌파
  if (newDay && DAYS.includes(total)) add('days', '돌파', '지금까지 운동한 날', `${total}일`, '여기까지 온 사람 많지 않아요');
  // 11 누적 무게 돌파
  const sumT = past.reduce((n, x) => n + sessionSummary(x).volume, 0) / 1000, nowT = sumT + sm.volume / 1000;
  const ton = TONS.filter(t => sumT < t && nowT >= t).at(-1);
  if (ton) add('tons', '돌파', '지금까지 든 무게', `${ton.toLocaleString('ko-KR')}t`, `승용차 ${Math.round(ton / 1.5).toLocaleString('ko-KR')}대쯤`);
  // 2 딱 떨어지는 무게 돌파
  const step = known.map(l => {
    const u = fmt.unit(l.exId), now = fmt.num(l.kg, l.exId), was = Math.max(...l.old.map(o => fmt.num(o.kg, o.exId)));
    const v = (STEPS[u] || STEPS.kg).filter(t => was < t && now >= t).at(-1);
    return v ? { l, v, u } : null;
  }).filter(Boolean).sort((a, b) => b.v - a.v)[0];
  if (step) add('step', '돌파', step.l.name, `${step.v}${step.u}`, '처음 넘었어요');
  // 7 몸무게만큼 들기 (체중을 적어 둔 사람만)
  const bw = +[...(body || [])].filter(b => +b.weight > 0 && b.date <= day).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.weight || 0;
  const own = bw && known.find(l => l.kg >= bw && l.old.every(o => o.kg < bw));
  if (own) add('body', '내 몸무게 돌파', own.name, fmt.w(own.kg, own.exId), '처음으로 몸무게만큼 들었어요');
  // 16 복귀
  const gap = days.length && newDay ? daysBetween(days.at(-1), day) : 0;
  if (gap >= 14) add('back', '복귀', '다시 시작했어요', `${gap}일 만`, '돌아온 게 제일 커요');
  // 12 이번 주 목표
  const week = inWeek(day);
  if (newDay && week === goal) add('goal', '목표 달성', '이번 주 운동', `${week}번`, `목표 ${goal}번을 채웠어요`);
  // 5 여러 종목 모두 성장
  const better = l => l.e1 > l.old[0].e1 * 1.005 || (l.kg >= l.old[0].kg && l.vol > l.old[0].vol * 1.03);
  if (known.length >= 3 && known.every(better)) add('all', '전부 상승', '지난번보다 늘어난 종목', `${known.length}종목`, '하나도 안 빠졌어요');
  // 9·10 하루 최고 볼륨·세트
  if (past.length >= 5) {
    const sums = past.map(sessionSummary), v = Math.max(...sums.map(x => x.volume)), n = Math.max(...sums.map(x => x.sets));
    if (sm.volume > v && v > 0) add('vol', '하루 최고', '오늘 든 무게', fmt.vol(sm.volume), `전 최고 ${fmt.vol(v)}`);
    if (sm.sets > n) add('sets', '하루 최다', '오늘 한 세트', `${sm.sets}세트`, `전 최다 ${n}세트`);
  }
  // 14 이번 달 최다 (넘어선 날 한 번만)
  const month = {};
  has.forEach(d => { month[d.slice(0, 7)] = (month[d.slice(0, 7)] || 0) + 1; });
  const cur = month[day.slice(0, 7)], most = Math.max(0, ...Object.entries(month).filter(([k]) => k < day.slice(0, 7)).map(([, n]) => n));
  if (newDay && most >= 4 && cur === most + 1) add('month', '이번 달 최다', '이번 달 운동한 날', `${cur}일`, `전 최다 ${most}일`);
  // 6 한 달 전보다 성장
  const grown = known.map(l => {
    const o = l.old.find(x => { const d = daysBetween(x.day, day); return d >= 28 && d <= 56; });
    return o && l.kg > o.kg ? { l, o, up: l.kg / o.kg } : null;
  }).filter(Boolean).sort((a, b) => b.up - a.up)[0];
  if (grown) add('grow', '한 달 전보다', grown.l.name, fmt.up(grown.l.kg, grown.o.kg, grown.l.exId), `${fmt.w(grown.o.kg, grown.l.exId)} → ${fmt.w(grown.l.kg, grown.l.exId)}`);
  // 18 안 하던 부위
  const part = gap >= 14 ? null : sm.parts.map(p => { const last = past.findLast(x => sessionSummary(x).parts.includes(p)); return { p, d: last ? daysBetween(sessionDay(last), day) : 0 }; }).filter(x => x.d >= 14).sort((a, b) => b.d - a.d)[0];
  if (part) add('part', '빈 곳 채움', `${part.p} 운동`, `${part.d}일 만`, '안 하던 부위를 챙겼어요');
  // 19 처음 해 본 종목
  const seen = new Set(past.flatMap(x => (x.exercises || []).map(e => e.exId)));
  const fresh = past.length >= 3 && (s.exercises || []).find(we => workSets(we).length && !seen.has(we.exId));
  if (fresh) add('new', '새로운 도전', fresh.name, '첫 기록', '안 해 본 걸 해냈어요');
  // 3·4 지난번보다 무게·횟수
  const kgUp = known.filter(l => l.kg > l.old[0].kg).sort((a, b) => b.kg / b.old[0].kg - a.kg / a.old[0].kg)[0];
  if (kgUp) add('kg', '무게 상승', kgUp.name, fmt.up(kgUp.kg, kgUp.old[0].kg, kgUp.exId), `${fmt.w(kgUp.old[0].kg, kgUp.exId)} → ${fmt.w(kgUp.kg, kgUp.exId)}`);
  const repUp = known.filter(l => l.kg === l.old[0].kg && l.reps > l.old[0].reps).sort((a, b) => (b.reps - b.old[0].reps) - (a.reps - a.old[0].reps))[0];
  if (repUp) add('reps', '횟수 상승', repUp.name, `+${repUp.reps - repUp.old[0].reps}회`, `${fmt.w(repUp.kg, repUp.exId)}로 ${repUp.old[0].reps}회 → ${repUp.reps}회`);
  // 8 평소보다 많이
  const usual = past.filter(x => sessionSummary(x).parts[0] === sm.parts[0]).slice(-5).map(x => sessionSummary(x).volume);
  const avg = usual.length >= 2 ? usual.reduce((a, b) => a + b, 0) / usual.length : 0;
  if (avg > 0 && sm.volume >= avg * 1.1) add('more', '평소보다 더', '오늘 든 무게', `+${Math.round((sm.volume / avg - 1) * 100)}%`, `평소 ${fmt.vol(avg)} → ${fmt.vol(sm.volume)}`);
  // 13 몇 주 연속 목표 달성
  let run = 0;
  while (week >= goal && inWeek(addDays(day, -7 * run)) >= goal) run++;
  if (run >= 2) add('run', '연속 달성', '매주 목표를 채운 기간', `${run}주`, '이 흐름 그대로예요');
  // 17 마지막 세트까지 횟수 유지
  const even = lifts.filter(l => l.sets.length >= 3 && l.sets.every(x => +x.kg === +l.sets[0].kg) && +l.sets.at(-1).reps >= +l.sets[0].reps).sort((a, b) => b.sets.length - a.sets.length)[0];
  if (even) add('even', '끝까지 버팀', even.name, `${even.sets.length}세트`, '마지막까지 횟수가 안 줄었어요');
  // 20 남들 쉬는 날·시간 (직접 적은 기록은 시각을 모르므로 새벽은 빼고 본다)
  const dow = new Date(`${day}T00:00`).getDay(), hour = s.source === 'manual' || !(+s.startedAt > 0) ? 12 : new Date(+s.startedAt).getHours();
  if (hour >= 4 && hour < 7) add('off', '남들 잘 때', '새벽 운동', `${hour}시 시작`, '아무나 못 해요');
  else if (dow === 0 || dow === 6) add('off', '남들 쉴 때', '주말 운동', dow ? '토요일' : '일요일', '쉬는 날에도 나왔어요');
  // 언제나: 지금까지 운동한 날
  add('total', total === 1 ? '첫걸음' : '꾸준함', '지금까지 운동한 날', `${total}일`, total === 1 ? '시작이 제일 어려워요' : `이번 달 ${cur}일`);
  return out;
}

/** 이 운동의 칭찬 하나. 신기록은 늘 먼저, 나머지는 최근에 나온 종류를 건너뛴다 */
export function praiseOf(sessions, session, { goal = 3, body = [], events = [], fmt }) {
  const all = doneSessions(sessions), at = all.findIndex(x => x.id === session.id);
  if (at < 0) return null;
  memo = new Map();
  // 지난 칭찬을 저장해 두지 않고 앞 운동부터 다시 골라 본다. 시작점을 40회 단위로 고정해 다음 운동 때도 같은 순서가 나오게 한다
  const used = [], opt = { goal, body, events, fmt };
  for (let i = Math.max(0, Math.floor(at / 40) * 40 - 40); i < at; i++) used.push(choose(candidates(all, i, opt), used.slice(-RECENT)).id);
  return choose(candidates(all, at, opt), used.slice(-RECENT));
}
const choose = (list, used) => (list[0].id === 'pr' ? list[0] : list.find(x => !used.includes(x.id)) || [...list].sort((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id))[0]);
/** 테스트용: 가능한 칭찬 전부 */
export const praiseList = (sessions, session, opt) => { memo = new Map(); const all = doneSessions(sessions); return candidates(all, all.findIndex(x => x.id === session.id), { goal: 3, body: [], events: [], ...opt }); };
