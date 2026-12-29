// 바이킹 프레스: 종목 DB·티어·근육 분석·자세 팁·아픈 곳 규칙까지 연결됐는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_EXERCISES, exerciseMovement, matchExercise } from '../js/data/exerciseDb.js';
import { TIERS } from '../js/data/exerciseTiers.js';
import { setWeights } from '../js/analysis/muscles.js';
import { painBlocks, stepKg } from '../js/analysis/coach.js';

const ex = BUILTIN_EXERCISES.find(x => x.id === 'viking-press');

test('바이킹 프레스는 어깨 · 머신 복합 운동이고 검색된다', () => {
  assert.ok(ex);
  assert.deepEqual([ex.part, ex.equip, ex.track], ['어깨', '머신', 'wr']);
  assert.equal(exerciseMovement(ex), 'compound');
  for (const q of ['바이킹', '바이킹프레스', 'viking']) assert.ok(matchExercise(ex, q), q);
  assert.equal(TIERS[ex.id]?.[0], 'A');
});

test('근육 세트는 전면 어깨 1, 측면 어깨·삼두·가슴 0.5로 센다', () => {
  assert.deepEqual(setWeights(ex), { sideDelt: 0.5, triceps: 0.5, chest: 0.5, frontDelt: 1 });
});

test('무게 한 칸은 머신 설정을 따르고, 어깨나 허리가 아프면 추천에서 빠진다', () => {
  assert.equal(stepKg(ex, { equipmentSteps: { 머신: 5 } }), 5);
  for (const p of ['shoulder', 'back']) assert.ok(painBlocks(ex.id, setWeights(ex), [p]), p);
  assert.ok(!painBlocks(ex.id, setWeights(ex), ['knee']));
});
