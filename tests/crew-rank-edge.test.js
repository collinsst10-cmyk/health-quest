// 크루 랭킹의 경계 상황: 빈 데이터, 요약이 빠진 기록, 동점, 다른 달·해 넘김, 무게 없는 운동, 하락한 사람
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attendance, growth, partVolume, partMap, partsOf, prevMonth, withRanks, volOfExercise, partOfExercise, MIN_GROWTH_EXERCISES } from '../js/utils/crewRank.js';

const ex = (name, kg, reps, sets = 3, more = {}) => ({ name, track: 'wr', sets, best: { kg, reps }, ...more });
const row = (user_id, workout_date, exercises = [], volume_kg = 0) => ({ user_id, workout_date, summary: { volume_kg, exercises } });
const names = partMap([{ ko: '벤치프레스', part: '가슴' }, { ko: '스쿼트', part: '하체' }, { ko: '랫풀다운', part: '등' }, { ko: '데드리프트', part: '하체' }]);

test('빈 데이터: 모든 랭킹이 빈 목록', () => {
  assert.deepEqual(attendance([], '2026-12'), []);
  assert.deepEqual(partVolume([], '2026-12', 'upper', names), []);
  assert.deepEqual(growth([], '2026-12'), { ranked: [], short: [] });
});

test('요약·날짜가 빠진 기록도 화면을 깨지 않는다', () => {
  const rows = [
    { user_id: 'a', workout_date: '2026-12-01' },
    { user_id: 'a', workout_date: '2026-12-02', summary: null },
    { user_id: 'b', workout_date: null, summary: { volume_kg: 999 } },
    { user_id: 'c', summary: { exercises: [ex('벤치프레스', 100, 5)] } },
  ];
  assert.deepEqual(attendance(rows, '2026-12').map(x => [x.id, x.days, x.vol]), [['a', 2, 0]]);
  assert.deepEqual(partVolume(rows, '2026-12', 'upper', names), []);
  assert.deepEqual(growth(rows, '2026-12'), { ranked: [], short: [{ id: 'a', n: 0 }] });
});

test('출석왕: 날짜도 총 무게도 같으면 같은 순위, 다음 사람은 건너뛴 순위', () => {
  const rows = [
    row('a', '2026-12-01', [], 100), row('b', '2026-12-01', [], 100),
    row('c', '2026-12-01', [], 50), row('c', '2026-12-09', [], 0), row('c', '2026-12-31', [], 0),
    row('d', '2026-12-05', [], 10),
  ];
  assert.deepEqual(attendance(rows, '2026-12').map(x => [x.id, x.value, x.rank]), [['c', 3, 1], ['a', 1, 2], ['b', 1, 2], ['d', 1, 4]]);
});

test('달 경계: 12월 31일은 12월, 1월 1일은 1월', () => {
  const rows = [row('a', '2026-12-31', [], 1), row('a', '2027-01-01', [], 1), row('a', '2027-01-02', [], 1)];
  assert.equal(attendance(rows, '2026-12')[0].days, 1);
  assert.equal(attendance(rows, '2027-01')[0].days, 2);
  assert.equal(prevMonth('2027-01'), '2026-12');
  assert.equal(prevMonth('2026-03', -3), '2025-12');
});

test('증량왕: 1월이면 지난해 12월과 비교한다', () => {
  const rows = [
    row('a', '2026-12-10', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5)]),
    row('a', '2027-01-10', [ex('벤치프레스', 120, 5), ex('스쿼트', 110, 5)]),
  ];
  const [r] = growth(rows, '2027-01').ranked;
  assert.equal(r.pct, 15);
  assert.deepEqual(r.top, { name: '벤치프레스', from: 100, to: 120 });
});

test('증량왕: 줄어든 사람도 순위에 들고(음수), 같은 상승률은 같은 순위, 비교 종목이 많은 쪽이 위', () => {
  const rows = [
    row('down', '2026-11-01', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5)]),
    row('down', '2026-12-01', [ex('벤치프레스', 90, 5), ex('스쿼트', 90, 5)]),
    row('two', '2026-11-01', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5)]),
    row('two', '2026-12-01', [ex('벤치프레스', 110, 5), ex('스쿼트', 110, 5)]),
    row('three', '2026-11-01', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5), ex('랫풀다운', 50, 10)]),
    row('three', '2026-12-01', [ex('벤치프레스', 110, 5), ex('스쿼트', 110, 5), ex('랫풀다운', 55, 10)]),
  ];
  const g = growth(rows, '2026-12');
  assert.deepEqual(g.ranked.map(x => [x.id, x.pct, x.n, x.rank]), [['three', 10, 3, 1], ['two', 10, 2, 1], ['down', -10, 2, 3]]);
  assert.equal(MIN_GROWTH_EXERCISES, 2);
});

test('증량왕: 무게 운동이 아닌 것·값이 없는 세트·지난달에만 한 사람은 비교하지 않는다', () => {
  const rows = [
    row('a', '2026-11-01', [ex('벤치프레스', 100, 5), { name: '풀업', track: 'bw', best: { reps: 10 } }, ex('스쿼트', 0, 5)]),
    row('a', '2026-12-01', [ex('벤치프레스', 105, 5), { name: '풀업', track: 'bw', best: { reps: 15 } }, ex('스쿼트', 100, 5)]),
    row('gone', '2026-11-01', [ex('벤치프레스', 100, 5), ex('스쿼트', 100, 5)]),
  ];
  const g = growth(rows, '2026-12');
  assert.deepEqual(g.ranked, []);
  assert.deepEqual(g.short, [{ id: 'a', n: 1 }], '지난달에만 운동한 사람은 목록에 없다');
});

test('증량왕: 반올림은 소수 첫째 자리', () => {
  const rows = [
    row('a', '2026-11-01', [ex('벤치프레스', 30, 1), ex('스쿼트', 30, 1)]),
    row('a', '2026-12-01', [ex('벤치프레스', 31, 1), ex('스쿼트', 30, 1)]),
  ];
  assert.equal(growth(rows, '2026-12').ranked[0].pct, 1.7); // 3.33…% / 2
});

test('부위 총 무게: 무게가 0인 사람은 빠지고, 운동한 날은 그 부위 무게가 있는 날만 센다', () => {
  const rows = [
    row('a', '2026-12-01', [ex('벤치프레스', 100, 5, 2)]),
    row('a', '2026-12-02', [ex('스쿼트', 100, 5, 2)]),
    row('a', '2026-12-03', [ex('벤치프레스', 50, 10, 1, { vol: 400 })]),
    row('b', '2026-12-01', [{ name: '푸시업', part: '가슴', track: 'bw', sets: 3, best: { reps: 30 } }]),
  ];
  const chest = partVolume(rows, '2026-12', '가슴', names);
  assert.deepEqual(chest.map(x => [x.id, x.vol, x.days, x.rank]), [['a', 1400, 2, 1]]);
  assert.deepEqual(chest[0].best, { name: '벤치프레스', kg: 100, reps: 5, e: 100 * (1 + 5 / 30) }, '최고 세트는 추정 1RM 기준');
});

test('부위 총 무게: 같은 무게는 같은 순위, 소수는 반올림', () => {
  const rows = [
    row('a', '2026-12-01', [ex('스쿼트', 0, 0, 0, { vol: 1000.4 })]),
    row('b', '2026-12-01', [ex('데드리프트', 0, 0, 0, { vol: 999.6 })]),
    row('c', '2026-12-01', [ex('스쿼트', 0, 0, 0, { vol: 10 })]),
  ];
  assert.deepEqual(partVolume(rows, '2026-12', 'lower', names).map(x => [x.id, x.vol, x.rank]), [['a', 1000, 1], ['b', 1000, 1], ['c', 10, 3]]);
});

test('부위 묶음: 팔은 이두·삼두·전완, 모르는 이름은 그 이름 하나', () => {
  assert.deepEqual(partsOf('팔'), ['이두', '삼두', '전완']);
  assert.deepEqual(partsOf('upper'), ['가슴', '등', '어깨', '이두', '삼두', '전완']);
  assert.deepEqual(partsOf('lower'), ['하체']);
  assert.deepEqual(partsOf('엉덩이'), ['엉덩이']);
  assert.equal(partOfExercise({ name: '벤치프레스' }, names), '가슴');
  assert.equal(partOfExercise({ name: '벤치프레스', part: '어깨' }, names), '어깨', '요약에 적힌 부위가 먼저');
  assert.equal(partOfExercise({ name: '모르는 운동' }, names), null);
  assert.equal(partOfExercise({ name: '벤치프레스' }), null);
  assert.equal(partMap([null, { ko: 'x' }, { part: '가슴' }]).size, 0);
});

test('volOfExercise: 글자로 온 무게도 숫자로, 요약이 없으면 0', () => {
  assert.equal(volOfExercise({ track: 'wr', vol: '1500' }), 1500);
  assert.equal(volOfExercise({ track: 'wr' }), 0);
  assert.equal(volOfExercise({ track: 'wr', sets: '2', best: { kg: '50', reps: '10' } }), 1000);
  assert.equal(volOfExercise({ track: 'cardio', vol: 99 }), 0);
});

test('withRanks: 빈 목록, 모두 같은 값', () => {
  assert.deepEqual(withRanks([], x => x), []);
  assert.deepEqual(withRanks([{ v: 1 }, { v: 1 }, { v: 1 }], x => x.v).map(x => x.rank), [1, 1, 1]);
});
