import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthCells, shiftMonth, monthRange, dayMap, colorOf } from '../js/utils/crewCal.js';

test('monthCells: 월요일부터 시작해 그 달을 모두 담는다', () => {
  const c = monthCells('2026-12'); // 12/1은 화요일
  assert.equal(c[0], '2026-11-30');
  assert.equal(c.length % 7, 0);
  assert.ok(c.includes('2026-12-31'));
  assert.equal(monthCells('2026-02').length, 35);
});

test('shiftMonth · monthRange', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.deepEqual(monthRange('2026-02'), ['2026-02-01', '2026-02-28']);
});

test('dayMap: 숨김·모르는 사람 빼고, 하루 여러 번은 이름 한 번, 나 먼저', () => {
  const members = [{ id: 'a', nickname: '가' }, { id: 'b', nickname: '나' }, { id: 'h', nickname: '숨' }, { id: 'me', nickname: '하' }];
  const rows = [
    { user_id: 'b', workout_date: '2026-12-05' }, { user_id: 'b', workout_date: '2026-12-05' },
    { user_id: 'me', workout_date: '2026-12-05' }, { user_id: 'a', workout_date: '2026-12-05' },
    { user_id: 'h', workout_date: '2026-12-05' }, { user_id: 'x', workout_date: '2026-12-05' },
    { user_id: 'a', workout_date: '2026-12-04T09:00:00' },
  ];
  const m = dayMap(rows, members, 'me', p => p.id === 'h');
  assert.deepEqual(m.get('2026-12-05').map(x => x.m.id), ['me', 'a', 'b']);
  assert.equal(m.get('2026-12-05')[2].rows.length, 2);
  assert.deepEqual(m.get('2026-12-04').map(x => x.m.id), ['a']);
});

test('colorOf: 같은 사람은 늘 같은 색', () => {
  assert.equal(colorOf('abc'), colorOf('abc'));
  assert.ok(colorOf('abc') >= 0 && colorOf('abc') < 6);
});
