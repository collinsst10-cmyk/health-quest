// 사용성 점검(2026-12-22)에서 고친 것 지키기
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.location ??= { hash: '' };
globalThis.matchMedia ??= () => ({ matches: false });

const { initState, getState, workout, sessionActions: A } = await import('../js/workout/state.js');
const { spareSet, nextText } = await import('../js/views/logger.js');
const { pickerHtml } = await import('../js/views/picker.js');
initState(localStorage);

test('세트 빼기: 아직 안 한 마지막 세트만 빼고, 완료한 세트와 하나 남은 세트는 지킨다', () => {
  assert.equal(spareSet({ sets: [{ id: 'a', done: false }] }), null);
  assert.equal(spareSet({ sets: [{ id: 'a', done: false }, { id: 'b', done: true }] }), null);
  assert.equal(spareSet({ sets: [{ id: 'a', done: true }, { id: 'b', done: false }] }).id, 'b');
});

test('휴식 화면의 다음 세트에는 값을 넣지 않아도 참고할 무게와 횟수가 보인다', () => {
  workout.start({ exIds: ['bench-press'] });
  let we = getState().active.exercises[0];
  A.updateSet('active', we.id, we.sets[0].id, { kg: 60, reps: 10 });
  A.toggleDone('active', we.id, we.sets[0].id);
  const s = getState().active;
  we = s.exercises[0];
  assert.match(nextText(we, we.sets[1], s), /60.*10/);
});

test('부위 목록은 최근에 한 운동부터 보인다', () => {
  workout.finish();
  workout.start({ exIds: ['incline-db-press'] });
  const we = getState().active.exercises[0];
  A.updateSet('active', we.id, we.sets[0].id, { kg: 20, reps: 10 });
  A.toggleDone('active', we.id, we.sets[0].id);
  workout.finish();
  const st = getState();
  st.sessions.at(-1).startedAt += 1000; // 같은 순간에 끝난 두 운동의 앞뒤를 정한다
  const ids = [...pickerHtml(st, new URLSearchParams('part=chest')).matchAll(/data-action="wp-pick" data-id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.slice(0, 2), ['incline-db-press', 'bench-press']);
});

test('신체 성장·운동분석·몸 기록은 휴대폰에서도 나의 현황에서 갈 수 있다', () => {
  const src = fs.readFileSync(new URL('../js/views/status.js', import.meta.url), 'utf8');
  for (const id of ['analytics', 'growth', 'body']) assert.match(src, new RegExp(`href="#/${id}"`));
});
