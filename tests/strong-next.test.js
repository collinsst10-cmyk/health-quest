// Strong 벤치마크: 원판 계산기 · 최고 기록(RM 표·신기록) · 몸 기록 계산
import test from 'node:test';
import assert from 'node:assert/strict';
import { platesFor, totalOf, sideText, platesOf, barOf, PLATES } from '../js/workout/plates.js';
import { repMaxTable, prHistory, weightForReps, repsForWeight, e1rm } from '../js/workout/calc.js';
import { latest, valueAt, compareAt, daysSincePhoto } from '../js/utils/bodyLog.js';

test('원판: 가장 적은 장수로 (77.5kg = 빈 봉 20 + 한쪽 25·2.5)', () => {
  const r = platesFor(77.5, { bar: 20, plates: PLATES.kg });
  assert.equal(r.ok, true);
  assert.deepEqual(r.side, [25, 2.5, 0.25].slice(0, 2).concat(r.side.slice(2)));
  assert.equal(sideText(platesFor(72.5, { bar: 20, plates: PLATES.kg }).side), '25 + 1.25');
  assert.equal(totalOf(20, r.side), 77.5);
});

test('원판: 같은 원판이 두 장이면 ×2, 빈 봉만이면 원판 없음', () => {
  assert.equal(sideText(platesFor(100, { bar: 20, plates: PLATES.kg }).side), '25 + 15');
  assert.deepEqual(platesFor(20, { bar: 20, plates: PLATES.kg }).side, []);
  assert.equal(sideText(platesFor(140, { bar: 20, plates: PLATES.kg }).side), '25×2 + 10');
});

test('원판: 15kg이 없으면 다른 원판으로, 못 맞추면 가까운 두 무게', () => {
  const plates = platesOf({ plateOff: { kg: [15, 0.5] } }, 'kg');
  assert.ok(!plates.includes(15));
  assert.equal(sideText(platesFor(50, { bar: 20, plates }).side), '10 + 5');
  const r = platesFor(73, { bar: 20, plates });
  assert.equal(r.ok, false);
  assert.equal(r.below, 72.5);
  assert.equal(r.above, 75);
  assert.equal(platesFor(15, { bar: 20, plates }).light, true);
});

test('원판: 최소 개수 조합 (큰 것부터 넣으면 못 만드는 경우도)', () => {
  // 20·15만 있을 때 한쪽 30 = 15×2 (20부터 넣으면 10이 남아 실패)
  assert.deepEqual(platesFor(80, { bar: 20, plates: [20, 15] }).side, [15, 15]);
});

test('빈 봉 설정: 없으면 단위별 기본값, 0도 쓸 수 있음', () => {
  assert.equal(barOf({}, 'kg'), 20);
  assert.equal(barOf({}, 'lb'), 45);
  assert.equal(barOf({ plateBar: { kg: 15 } }, 'kg'), 15);
  assert.equal(barOf({ plateBar: { kg: 0 } }, 'kg'), 0);
});

const S = (id, date, sets, exId = 'bench') => ({ id, date, status: 'done', startedAt: Date.parse(date), exercises: [{ exId, track: 'wr', sets: sets.map(([kg, reps, kind = 'N']) => ({ kg, reps, kind, done: true })) }] });
const sessions = [
  S('a', '2026-09-14', [[60, 8]]),
  S('b', '2026-11-22', [[40, 10, 'W'], [90, 1], [85, 3]]),
  S('c', '2026-12-03', [[75, 8], [75, 8]]),
  S('d', '2026-12-10', [[82.5, 5], [80, 6]]),
];

test('RM 표: r회 이상 한 세트 중 가장 무거운 무게와 날짜, 웜업 제외', () => {
  const { oneRm, rows } = repMaxTable(sessions, 'bench');
  const at = r => rows.find(x => x.reps === r);
  assert.equal(at(1).kg, 90);
  assert.equal(at(3).kg, 85);
  assert.equal(at(5).kg, 82.5);
  assert.equal(at(5).date, '2026-12-10');
  assert.equal(at(8).kg, 75);
  assert.equal(at(10).kg, 0, '10회 이상 한 적 없음 (웜업 40×10은 제외)');
  assert.equal(oneRm, e1rm(82.5, 5));
  assert.ok(Math.abs(at(5).est - 82.5) < 1e-9, '추정값은 1RM 공식의 역');
});

test('무게 추천: 1RM에서 횟수별 무게, 무게에서 대략 횟수', () => {
  assert.equal(Math.round(weightForReps(96, 8) * 10) / 10, 75.8);
  assert.equal(repsForWeight(96, 80), 6);
  assert.equal(weightForReps(0, 5), 0);
});

test('신기록 모음: 최근 것부터, 깬 기록 이름표, 첫 기록은 기준', () => {
  const h = prHistory(sessions, 'bench');
  assert.deepEqual(h.map(x => x.date), ['2026-12-10', '2026-12-03', '2026-11-22', '2026-09-14']);
  assert.equal(h.at(-1).first, true);
  assert.deepEqual(h.at(-1).tags, []);
  const kinds = x => x.tags.map(t => (t.kind === 'rm' ? `${t.reps}RM` : t.kind)).sort();
  assert.deepEqual(kinds(h[2]), ['3RM', 'e1rm', 'kg'].sort(), '볼륨은 첫 기록(480)보다 적음, 1회 최고는 최고 중량으로');
  assert.ok(kinds(h[1]).includes('8RM') && kinds(h[1]).includes('volume'));
  assert.ok(kinds(h[0]).includes('5RM') && kinds(h[0]).includes('e1rm'));
});

const body = [
  { id: 1, date: '2026-10-04', weight: 80, waist: 84 },
  { id: 2, date: '2026-11-29', weight: 79.2 },
  { id: 3, date: '2026-12-13', weight: 78.4, waist: 82, chest: 101.5 },
];

test('몸 기록: 최근 값과 4주 이상 전 측정과의 변화', () => {
  assert.deepEqual(latest(body, 'weight'), { value: 78.4, date: '2026-12-13', diff: -1.6, base: '2026-10-04' });
  assert.equal(latest(body, 'chest').diff, null);
  assert.equal(latest(body, 'arm'), null);
});

test('몸 기록: 사진 날짜에 맞는 측정값과 두 날짜 변화', () => {
  assert.equal(valueAt(body, 'weight', '2026-12-01'), 79.2);
  assert.equal(valueAt(body, 'weight', '2026-09-01'), 80, '그 전 측정이 없으면 다음 측정');
  assert.deepEqual(compareAt(body, '2026-10-04', '2026-12-13').map(x => [x[0], x[3]]), [['weight', -1.6], ['waist', -2]]);
  assert.equal(daysSincePhoto([{ date: '2026-11-29' }, { date: '2026-12-01' }], '2026-12-15'), 14);
  assert.equal(daysSincePhoto([], '2026-12-15'), null);
});
