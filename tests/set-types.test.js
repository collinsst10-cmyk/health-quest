// 세트 유형(웜업·드랍·실패)과 슈퍼세트
import test from 'node:test';
import assert from 'node:assert/strict';
import { setNo, setBadge, setName } from '../js/ui/format.js';
import { sessionSummary, workSets } from '../js/workout/calc.js';
import { groupOf, nextInRound, roundStart, groupLetter, link, unlink } from '../js/workout/superset.js';

const st = (kind, kg = 50, reps = 8, done = true) => ({ id: Math.random().toString(36).slice(2), kind, kg, reps, done });

test('세트 번호: 웜업은 안 세고, 실패는 번호를 올리고, 드랍은 앞 세트 번호를 잇는다', () => {
  const sets = [st('W'), st('W'), st('N'), st('N'), st('F'), st('D')];
  assert.deepEqual(sets.map((x, i) => setBadge(x.kind, setNo(sets, i))), ['W', 'W', '1', '2', 'F<small>3</small>', 'D<small>3</small>']);
  assert.equal(setName('W', 1), '웜업');
  assert.equal(setName('D', 3), '3세트 드랍');
  assert.equal(setNo([st('D')], 0), 1, '맨 앞 드랍도 1');
});

test('웜업은 볼륨·세트 수에서 빠지고 드랍·실패는 들어간다', () => {
  const we = { exId: 'b', part: '가슴', type: 'strength', track: 'wr', sets: [st('W', 40, 12), st('N', 70, 8), st('F', 70, 5), st('D', 50, 8), st('N', 70, 8, false)] };
  assert.equal(workSets(we).length, 3);
  const sm = sessionSummary({ exercises: [we], durationSec: 0 });
  assert.equal(sm.sets, 3);
  assert.equal(sm.volume, 70 * 8 + 70 * 5 + 50 * 8);
  assert.equal(sm.partSets['가슴'], 3);
});

const ex = (id, n = 3, done = 0) => ({ id, sets: Array.from({ length: n }, (_, i) => ({ done: i < done })) });

test('슈퍼세트: 묶으면 붙여 놓고, 묶음 안에서는 쉬지 않고 다음 운동, 한 바퀴 끝나면 첫 운동', () => {
  const s = { exercises: [ex('a'), ex('x'), ex('b')] };
  assert.ok(link(s, 'a', 'b', 'g'));
  assert.deepEqual(s.exercises.map(x => x.id), ['a', 'b', 'x']);
  const [a, b, x] = s.exercises;
  assert.equal(groupLetter(s, a), 'A');
  assert.equal(groupOf(s, x).length, 0);
  a.sets[0].done = true;
  assert.equal(nextInRound(s, a)?.id, 'b', 'A 1세트 뒤에는 쉬지 않고 B');
  b.sets[0].done = true;
  assert.equal(nextInRound(s, b), null, 'B가 마지막이면 휴식');
  assert.equal(roundStart(s, b)?.id, 'a', '휴식 뒤 다시 A');
  // B를 다 끝내면 A만 남는다
  b.sets.forEach(y => { y.done = true; });
  assert.equal(nextInRound(s, a), null);
  // 세 번째 운동을 더하면 같은 묶음
  link(s, 'b', 'x', 'h');
  assert.deepEqual(s.exercises.map(y => [y.id, y.ss]), [['a', 'g'], ['b', 'g'], ['x', 'g']]);
  unlink(s, 'x');
  unlink(s, 'b');
  assert.ok(s.exercises.every(y => !y.ss), '하나만 남으면 묶음도 풀린다');
});

import { warmupPlan } from '../js/workout/warmup.js';

test('웜업 자동 계산: 본 세트의 40·60·80%, 기구 단위로 맞추고 빈 봉보다 가볍지 않게', () => {
  assert.deepEqual(warmupPlan(100, { step: 2.5, bar: 20 }), [{ kg: 40, reps: 10 }, { kg: 60, reps: 5 }, { kg: 80, reps: 3 }]);
  assert.deepEqual(warmupPlan(60, { step: 2.5, bar: 20 }), [{ kg: 25, reps: 10 }, { kg: 35, reps: 5 }, { kg: 47.5, reps: 3 }]);
  assert.deepEqual(warmupPlan(30, { step: 2.5, bar: 20 }), [{ kg: 20, reps: 10 }, { kg: 25, reps: 3 }], '같은 무게는 한 번만');
  assert.deepEqual(warmupPlan(20, { step: 2.5, bar: 20 }), [], '빈 봉이면 웜업 없음');
  assert.deepEqual(warmupPlan(14, { step: 2 }), [{ kg: 6, reps: 10 }, { kg: 8, reps: 5 }, { kg: 12, reps: 3 }], '덤벨 2kg 단위');
  assert.deepEqual(warmupPlan(0), []);
});
