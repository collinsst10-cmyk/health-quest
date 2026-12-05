import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attendance, growth, partVolume, partMap, prevMonth, withRanks, volOfExercise } from '../js/utils/crewRank.js';
import { checkinsFrom } from '../js/social/payload.js';

const ex = (name, kg, reps, sets = 3, more = {}) => ({ name, track: 'wr', sets, best: { kg, reps }, ...more });
const row = (user_id, workout_date, exercises = [], volume_kg = 0) => ({ user_id, workout_date, summary: { volume_kg, exercises } });
const names = partMap([{ ko: '벤치프레스', part: '가슴' }, { ko: '스쿼트', part: '하체' }, { ko: '랫풀다운', part: '등' }, { ko: '바벨 컬', part: '이두' }]);

test('prevMonth: 해를 넘긴다', () => {
  assert.equal(prevMonth('2026-01'), '2025-12');
  assert.equal(prevMonth('2026-12', 1), '2027-01');
});

test('withRanks: 같은 값은 같은 순위', () => {
  assert.deepEqual(withRanks([{ v: 5 }, { v: 5 }, { v: 3 }], x => x.v).map(x => x.rank), [1, 1, 3]);
});

test('출석왕: 하루 여러 번은 1일, 다른 달은 빼고, 같으면 총 무게 순', () => {
  const rows = [
    row('a', '2026-12-01', [], 100), row('a', '2026-12-01', [], 100), row('a', '2026-12-03', [], 100),
    row('b', '2026-12-02', [], 5000), row('b', '2026-12-04', [], 5000),
    row('c', '2026-11-30', [], 9999),
  ];
  const r = attendance(rows, '2026-12');
  assert.deepEqual(r.map(x => [x.id, x.days, x.rank]), [['b', 2, 1], ['a', 2, 2]]);
});

test('증량왕: 두 달 모두 한 종목만 비교해 상승률 평균, 2종목 미만은 순위 밖', () => {
  const rows = [
    row('a', '2026-11-10', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5)]),
    row('a', '2026-12-02', [ex('벤치프레스', 110, 5), ex('스쿼트', 100, 5), ex('랫풀다운', 60, 10)]),
    row('b', '2026-11-10', [ex('벤치프레스', 50, 5)]),
    row('b', '2026-12-02', [ex('벤치프레스', 60, 5)]),
  ];
  const g = growth(rows, '2026-12');
  assert.equal(g.ranked.length, 1);
  assert.equal(g.ranked[0].id, 'a');
  assert.equal(g.ranked[0].pct, 5); // (10% + 0%) / 2
  assert.equal(g.ranked[0].n, 2);
  assert.deepEqual(g.ranked[0].top, { name: '벤치프레스', from: 100, to: 110 });
  assert.deepEqual(g.short, [{ id: 'b', n: 1 }]);
});

test('증량왕: 같은 달 안에서는 최고 기록(추정 1RM)으로 비교', () => {
  const rows = [
    row('a', '2026-11-01', [ex('벤치프레스', 100, 1), ex('스쿼트', 100, 1)]),
    row('a', '2026-11-20', [ex('벤치프레스', 80, 1), ex('스쿼트', 80, 1)]),
    row('a', '2026-12-01', [ex('벤치프레스', 100, 1), ex('스쿼트', 100, 1)]),
  ];
  assert.equal(growth(rows, '2026-12').ranked[0].pct, 0);
});

test('부위 총 무게: 요약의 부위·무게를 쓰고, 예전 기록은 이름으로 부위를, 최고 세트×세트 수로 무게를 어림', () => {
  const rows = [
    row('a', '2026-12-01', [ex('벤치프레스', 100, 5, 3), ex('스쿼트', 100, 5, 2)]), // 예전 형식: 1500 가슴, 1000 하체
    row('b', '2026-12-01', [ex('내 가슴 운동', 50, 10, 4, { part: '가슴', vol: 1800 }), ex('바벨 컬', 30, 10, 3)]),
    row('c', '2026-12-01', [{ name: '플랭크', track: 'hold', sets: 3, best: { sec: 60 } }]),
  ];
  const chest = partVolume(rows, '2026-12', '가슴', names);
  assert.deepEqual(chest.map(x => [x.id, x.vol]), [['b', 1800], ['a', 1500]]);
  assert.equal(chest[1].best.name, '벤치프레스');
  const upper = partVolume(rows, '2026-12', 'upper', names);
  assert.deepEqual(upper.map(x => [x.id, x.vol]), [['b', 2700], ['a', 1500]]);
  assert.deepEqual(partVolume(rows, '2026-12', 'lower', names).map(x => [x.id, x.vol]), [['a', 1000]]);
  assert.deepEqual(partVolume(rows, '2026-12', '팔', names).map(x => x.id), ['b']);
});

test('volOfExercise: 무게 운동만, 요약의 총 무게가 0이어도 그대로', () => {
  assert.equal(volOfExercise({ track: 'bw', sets: 3, best: { reps: 10 } }), 0);
  assert.equal(volOfExercise(ex('a', 10, 10, 3, { vol: 0 })), 0);
  assert.equal(volOfExercise(ex('a', 10, 10, 3)), 300);
});

test('크루 요약에 종목별 부위와 총 무게가 실린다', () => {
  const s = { id: 's1', date: '2026-12-01', status: 'done', name: '가슴', exercises: [
    { name: '벤치프레스', part: '가슴', track: 'wr', sets: [{ kg: 100, reps: 5, done: true }, { kg: 90, reps: 8, done: true }, { kg: 100, reps: 5, done: false }] },
    { name: '안 한 운동', part: '등', track: 'wr', sets: [{ kg: 50, reps: 5, done: false }] },
    { name: '푸시업', part: '가슴', track: 'bw', sets: [{ reps: 20, done: true }] },
  ] };
  const [c] = checkinsFrom([s], '2026-11-01', true);
  assert.deepEqual(c.summary.exercises.map(x => [x.name, x.part, x.vol]), [['벤치프레스', '가슴', 1220], ['푸시업', '가슴', undefined]]);
});
