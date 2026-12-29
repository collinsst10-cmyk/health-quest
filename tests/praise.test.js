import test from 'node:test';
import assert from 'node:assert/strict';
import { praiseOf, praiseList } from '../js/analysis/praise.js';
import { computeRecords } from '../js/workout/calc.js';
import { addDays } from '../js/utils/date.js';

const D0 = '2026-03-02'; // 월요일
const fmt = { w: kg => `${kg}kg`, num: kg => kg, unit: () => 'kg', up: (a, b) => `+${a - b}kg`, vol: v => `${Math.round(v / 100) / 10}t`, pr: (k, v) => `${k} ${v}` };
let seq = 0;
const we = (exId, sets, part = '가슴', track = 'wr') => ({ id: `e${++seq}`, exId, name: exId, part, track, sets: sets.map(([kg, reps], i) => ({ id: `s${seq}-${i}`, kg, reps, sec: 60, done: true, kind: 'N' })) });
const sess = (n, exercises, hour = 19) => { const date = addDays(D0, n); return { id: `x${++seq}`, status: 'done', date, startedAt: new Date(`${date}T${String(hour).padStart(2, '0')}:00`).getTime(), durationSec: 3600, exercises }; };
const flat = (kg, reps, n = 3) => Array.from({ length: n }, () => [kg, reps]);
const ids = (list, opt = {}) => praiseList(list, list.at(-1), { fmt, ...opt }).map(x => x.id);
const get = (list, id, opt = {}) => praiseList(list, list.at(-1), { fmt, ...opt }).find(x => x.id === id);

test('칭찬칸: 어떤 날에도 칭찬이 하나는 나온다', () => {
  const bad = [
    [sess(0, [we('bench', flat(60, 10))])], // 첫날
    [sess(0, [we('bench', flat(60, 10))]), sess(2, [we('bench', [[40, 5], [40, 4], [40, 2]])])], // 크게 내려간 날
    [sess(0, [])], // 비어 있는 기록
    [sess(0, [we('run', [[0, 0]], '유산소', 'cardio')])],
    [sess(0, [we('bench', flat(60, 10))]), sess(0, [we('bench', [[50, 5]])], 21)], // 하루 두 번
  ];
  bad.forEach(list => {
    const p = praiseOf(list, list.at(-1), { fmt, events: computeRecords(list).events });
    assert.ok(p.tag && p.what && p.val, JSON.stringify(p));
    assert.doesNotMatch(Object.values(p).join(' '), /undefined|NaN|null|Infinity/);
  });
});

test('칭찬칸: 스무 가지를 알맞은 날에 가려낸다', () => {
  const base = [0, 2, 4, 7, 9].map(n => sess(n, [we('bench', flat(55, 8)), we('fly', flat(20, 10)), we('dips', flat(10, 8))]));
  const on = (n, ex, hour) => [...base, sess(n, ex, hour)];
  const up = on(11, [we('bench', flat(60, 8)), we('fly', flat(22, 10)), we('dips', flat(12, 8))]);
  assert.equal(praiseOf(up, up.at(-1), { fmt, events: computeRecords(up).events }).id, 'pr');
  assert.equal(get(up, 'step').val, '60kg');
  assert.equal(get(up, 'kg').val, '+2kg', '가장 많이 오른 비율(딥스 10 → 12)');
  assert.equal(get(up, 'all').val, '3종목');
  assert.ok(ids(up).includes('vol'));
  assert.equal(get(up, 'body', { body: [{ date: D0, weight: 58 }] }).what, 'bench');
  assert.ok(!ids(up).includes('body'), '체중을 안 적었으면 말하지 않는다');
  assert.equal(get(on(11, [we('bench', flat(55, 10))]), 'reps').val, '+2회');
  assert.ok(ids(on(11, [we('bench', flat(55, 8, 12))])).includes('sets'));
  assert.equal(get(on(30, [we('bench', flat(50, 8))]), 'back').val, '21일 만');
  assert.equal(get(on(40, [we('bench', flat(57, 8))]), 'grow').val, '+2kg');
  assert.equal(get(on(11, [we('squat', flat(50, 8), '하체')]), 'new').what, 'squat');
  assert.equal(get(on(11, [we('bench', flat(50, 8))]), 'even').val, '3세트');
  assert.equal(get(on(12, [we('bench', flat(50, 8))]), 'off').val, '토요일');
  assert.equal(get(on(11, [we('bench', flat(50, 8))], 5), 'off').what, '새벽 운동');
  assert.equal(get(on(11, [we('bench', flat(60, 12, 4))]), 'more').tag, '평소보다 더');
  assert.equal(get([base[0], base[1], base[2]], 'goal').val, '3번');
  assert.equal(get(on(11, [we('bench', flat(50, 8))]), 'run').val, '2주');
  assert.equal(get(base, 'days').val, '5일');
  assert.ok(ids(Array.from({ length: 4 }, (_, i) => sess(i, [we('bench', flat(100, 10))]))).includes('tons'), '누적 10t');
  const legs = [sess(0, [we('squat', flat(60, 8), '하체')]), ...base.slice(1), sess(18, [we('squat', flat(50, 8), '하체')])];
  assert.equal(get(legs, 'part').val, '18일 만');
  const months = [...[0, 2, 4, 7].map(n => sess(n, [we('bench', flat(50, 8))])), ...[30, 32, 34, 36, 38].map(n => sess(n, [we('bench', flat(50, 8))]))];
  assert.equal(get(months, 'month').val, '5일');
});

test('칭찬칸: 신기록이 없으면 같은 칭찬이 연달아 나오지 않는다', () => {
  const list = Array.from({ length: 24 }, (_, i) => sess(i * 2, [we('bench', flat(50, 8))]));
  const got = list.map((s, i) => praiseOf(list.slice(0, i + 1), s, { fmt }).id);
  got.slice(4).forEach((id, i) => assert.notEqual(id, got[i + 3], `${i + 4}번째`));
  assert.ok(new Set(got).size >= 5, got.join());
});
