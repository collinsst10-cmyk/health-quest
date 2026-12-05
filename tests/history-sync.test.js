// 「오늘 운동 완료」(홈)와 운동일지 달력·일지·최근 7일이 같은 기록을 같은 날짜로 세는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { initState, getState } from '../js/workout/state.js';
import { byDate, recentWeek, sessionDay, normalizeSessions, doneSessions } from '../js/workout/calc.js';
import { todayKey } from '../js/utils/date.js';
import { ROUTES } from '../js/router.js';

function storage(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), raw: m };
}
const today = todayKey();
const chest = (patch = {}) => ({
  id: 'chest-1', name: '가슴 운동', date: today, startedAt: Date.now() - 3600e3, endedAt: Date.now(), durationSec: 3000, status: 'done', source: 'free', note: '',
  exercises: [{ id: 'we1', exId: 'bench-press', name: '벤치프레스', part: '가슴', type: 'strength', track: 'wr', note: '', sets: [{ id: 'a', kind: 'N', kg: 60, reps: 10, done: true }] }],
  ...patch,
});
const history = ROUTES.find(r => r.id === 'history').view;
const render = () => { const root = { innerHTML: '', querySelector: () => null }; history.render(root, getState()); return root.innerHTML; };
const homeDone = st => { const last = doneSessions(st.sessions).at(-1); return !!last && sessionDay(last) === today; };

test('원인: 날짜 모양이 어긋난 기록도 홈·달력·일지·최근 7일이 모두 오늘로 센다', () => {
  // 예전에는 홈은 sessionDay(시작 시각)로, 운동일지는 date 글자 그대로 세어 홈에만 「오늘 운동 완료」가 보였다
  const odd = chest({ date: `${today}T03:00:00.000Z` });
  assert.equal(byDate([odd]).get(today)?.sessions.length, 1, '달력·날짜 카드');
  assert.equal(recentWeek([odd], today).week.sessions, 1, '최근 7일');
  initState(storage({ 'zt.sessions.v1': [odd] }));
  const st = getState();
  assert.equal(st.sessions[0].date, today, '저장된 날짜를 한 번 고쳐 둔다');
  assert.ok(homeDone(st));
  const html = render();
  assert.match(html, /data-v="[^"]+"[^>]*aria-label="[^"]*운동 1회/, '달력에 오늘 표시');
  assert.match(html, /<b>가슴 운동<\/b>/, '날짜 카드에 기록');
  assert.match(html, /\d+년 \d+월 · 1건/, '이달 일지 1건');
  assert.doesNotMatch(html, /운동 기록이 없습니다/);
});

test('끝낸 운동이 「진행 중」 칸에 남아 있으면 기록으로 한 번만 옮긴다', () => {
  const s = storage({ 'zt.active.v1': chest({ id: 'stuck', rest: null }) });
  initState(s);
  assert.deepEqual(getState().sessions.map(x => x.id), ['stuck']);
  assert.equal(getState().active, null);
  // 이미 기록에 있으면 진행 중 사본만 치우고 중복을 만들지 않는다
  initState(storage({ 'zt.sessions.v1': [chest()], 'zt.active.v1': { ...chest(), status: 'active' } }));
  assert.equal(getState().sessions.length, 1);
  assert.equal(getState().active, null);
  // 진짜 진행 중인 다른 운동은 그대로 둔다
  initState(storage({ 'zt.sessions.v1': [chest()], 'zt.active.v1': chest({ id: 'live', status: 'active' }) }));
  assert.equal(getState().active?.id, 'live');
  assert.equal(getState().sessions.length, 1);
});

test('기록 정리: 같은 id 중복은 하나로, 고칠 것이 없으면 같은 배열', () => {
  const a = chest();
  const list = [a, chest({ id: 'b', date: '2026-12-1', startedAt: new Date(2026, 11, 1, 9).getTime() })];
  const out = normalizeSessions([...list, { ...a, status: 'active' }, null]);
  assert.deepEqual(out.map(x => x.id), ['chest-1', 'b']);
  assert.equal(out[0].status, 'done', '완료된 쪽을 남긴다');
  assert.equal(out[1].date, '2026-12-01');
  const clean = [chest()];
  assert.equal(normalizeSessions(clean), clean);
});
