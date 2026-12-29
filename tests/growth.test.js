import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { computeGrowth, exerciseTargets, muscleTrend, MUSCLES, musclesOn } from '../js/game/growth.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';

const lookup = id => BUILTIN_EXERCISES.find(x => x.id === id) || null;
let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, sec: null, km: null, done: true, ...extra });
const we = (exId, sets, extra = {}) => ({ id: `w${++n}`, exId, name: exId, part: lookup(exId)?.part || '가슴', type: 'weight', track: 'wr', sets, ...extra });
const session = (date, exercises, extra = {}) => ({ id: `ss${++n}`, name: 't', date, startedAt: new Date(`${date}T18:00:00`).getTime(), durationSec: 3600, exercises, status: 'done', ...extra });

test('기록이 없으면 모든 부위가 0세트', () => {
  const g = computeGrowth([], lookup, '2026-12-04');
  assert.ok(Object.values(g.muscles).every(m => m.sets === 0 && m.last === null && !m.top.length));
  assert.equal(g.max, 0);
});

test('종목의 주동근·보조근을 부위로 나눈다', () => {
  assert.deepEqual(exerciseTargets(lookup('bench-press')), { primary: ['chest'], secondary: ['triceps', 'frontDelt'] });
  assert.deepEqual(exerciseTargets(lookup('overhead-press')).primary, ['frontDelt', 'sideDelt']);
  assert.deepEqual(exerciseTargets(lookup('squat')).primary.sort(), ['glutes', 'quads']);
  assert.deepEqual(exerciseTargets(null, '등').primary, ['lats']);
});

test('완료한 본 세트만 주동근에 센다', () => {
  const g = computeGrowth([session('2026-12-01', [we('bench-press', [set(40, 10, { kind: 'W' }), set(60, 10), set(60, 10), set(60, 10, { done: false })])])], lookup, '2026-12-01');
  assert.equal(g.muscles.chest.sets, 2);
  assert.deepEqual(g.muscles.chest.top, [{ exId: 'bench-press', sets: 2 }]);
  assert.equal(g.muscles.triceps.sets, 0);
  assert.equal(g.max, 2);
});

test('미완료 세션은 계산하지 않는다', () => {
  const g = computeGrowth([session('2026-12-01', [we('bench-press', [set(60, 10)])], { status: 'active' })], lookup, '2026-12-01');
  assert.equal(g.muscles.chest.sets, 0);
});

test('세트는 최근 4주만, 마지막 운동일은 전체에서', () => {
  const at = d => [session(d, [we('bench-press', [set(60, 10)])])];
  assert.equal(computeGrowth(at('2026-11-07'), lookup, '2026-12-04').muscles.chest.sets, 1);
  const old = computeGrowth(at('2026-11-06'), lookup, '2026-12-04').muscles.chest;
  assert.equal(old.sets, 0);
  assert.equal(old.last, '2026-11-06');
});

test('주간 추이는 월요일부터 그 주에 한 세트', () => {
  const s = ['2026-11-22', '2026-11-23', '2026-11-29', '2026-12-04'].map(d => session(d, [we('bench-press', [set(60, 10), set(60, 10)])]));
  const g = computeGrowth(s, lookup, '2026-12-04');
  assert.deepEqual(muscleTrend(g.days, 'chest', '2026-12-04', 4).map(w => [w.from, w.sets]), [['2026-11-09', 0], ['2026-11-16', 2], ['2026-11-23', 4], ['2026-11-30', 2]]);
});

test('회원 화면에 레벨·경험치가 없다 (사용자 요청 2026-12-29)', () => {
  // quest.js · scouter.js 는 메뉴에서 뺀 예전 화면이라 회원에게 보이지 않는다
  const hidden = ['quest.js', 'scouter.js'];
  const files = ['app.js', 'js/ui/components.js', ...fs.readdirSync(new URL('../js/views/', import.meta.url)).filter(f => f.endsWith('.js') && !hidden.includes(f)).map(f => `js/views/${f}`)];
  for (const f of files) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
    assert.doesNotMatch(src, /Lv\.|레벨|경험치|LEVEL UP|EVOLUTION|\bE?XP\b/, f);
  }
});

test('해부도 위치 값이 그림 범위 안', () => {
  for (const side of ['front', 'back']) {
    for (const m of musclesOn(side)) {
      const [l, t, w, h] = m.label;
      assert.ok(m.x > 0 && m.x < 100 && m.y > 0 && m.y < 100, m.id);
      assert.ok(l >= 0 && t >= 0 && l + w <= 100 && t + h <= 100, m.id);
    }
  }
  assert.equal(MUSCLES.length, 15);
});
