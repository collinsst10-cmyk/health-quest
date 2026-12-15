// 해머 아이소래터럴 로우: 종목 DB 연결 + 기구 시작 무게(5.4kg / 12lb)로 원판 계산
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_EXERCISES, exerciseParts, matchExercise } from '../js/data/exerciseDb.js';
import { TIERS } from '../js/data/exerciseTiers.js';
import { platesFor, barFor, machineStart, sideText, totalOf, PLATES } from '../js/workout/plates.js';

const ex = BUILTIN_EXERCISES.find(x => x.id === 'iso-lateral-row');

test('해머 아이소래터럴 로우는 등 · 머신 종목이고 검색된다', () => {
  assert.ok(ex);
  assert.equal(ex.part, '등');
  assert.equal(ex.equip, '머신');
  assert.equal(ex.track, 'wr');
  assert.ok(exerciseParts(ex).includes('어깨'), '후면 삼각근 → 어깨도 근육 지도에');
  for (const q of ['해머', '아이소', 'iso-lateral', '아이소래터럴로우']) assert.ok(matchExercise(ex, q), q);
  assert.equal(TIERS[ex.id]?.[0], 'A');
  assert.equal(BUILTIN_EXERCISES.filter(x => x.id === ex.id).length, 1);
});

test('원판 계산은 기구 시작 무게부터', () => {
  assert.equal(machineStart('iso-lateral-row', 'kg'), 5.4);
  assert.equal(machineStart('iso-lateral-row', 'lb'), 12);
  assert.equal(machineStart('machine-row'), null);
  assert.equal(barFor({ plateBar: { kg: 15 } }, 'kg', 'iso-lateral-row'), 5.4);
  assert.equal(barFor({ plateBar: { kg: 15 } }, 'kg', 'bench-press'), 15);
  const r = platesFor(45.4, { bar: 5.4, plates: PLATES.kg });
  assert.ok(r.ok);
  assert.equal(sideText(r.side), '20');
  assert.equal(totalOf(5.4, [20, 10]), 65.4);
  assert.equal(sideText(platesFor(102, { bar: 12, plates: PLATES.lb }).side), '45');
});
