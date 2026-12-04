import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeGrowth, exerciseTargets, levelFrom, muscleNeed, playerNeed, stageFor, muscleTrend, XP, MUSCLES, musclesOn } from '../js/game/growth.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';

const lookup = id => BUILTIN_EXERCISES.find(x => x.id === id) || null;
let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, sec: null, km: null, done: true, ...extra });
const we = (exId, sets, extra = {}) => ({ id: `w${++n}`, exId, name: exId, part: lookup(exId)?.part || '가슴', type: 'weight', track: 'wr', sets, ...extra });
const session = (date, exercises, extra = {}) => ({ id: `ss${++n}`, name: 't', date, startedAt: new Date(`${date}T18:00:00`).getTime(), durationSec: 3600, exercises, status: 'done', ...extra });

test('기록이 없으면 모든 레벨이 1, EXP 0', () => {
  const g = computeGrowth([], lookup, '2026-12-04');
  assert.equal(g.player.lv, 1);
  assert.equal(g.player.xp, 0);
  assert.ok(Object.values(g.muscles).every(m => m.lv === 1 && m.xp === 0));
  assert.equal(g.tired, false);
  assert.equal(g.stage.img, 'char-1');
});

test('종목의 주동근·보조근을 부위로 나눈다', () => {
  assert.deepEqual(exerciseTargets(lookup('bench-press')), { primary: ['chest'], secondary: ['triceps', 'frontDelt'] });
  assert.deepEqual(exerciseTargets(lookup('overhead-press')).primary, ['frontDelt', 'sideDelt']);
  assert.deepEqual(exerciseTargets(lookup('squat')).primary.sort(), ['glutes', 'quads']);
  assert.deepEqual(exerciseTargets(null, '등').primary, ['lats']);
});

test('완료 세트만 EXP, 주동근 10 · 보조근 4', () => {
  const g = computeGrowth([session('2026-12-01', [we('bench-press', [set(60, 10), set(60, 10), set(60, 10, { done: false })])])], lookup, '2026-12-01');
  assert.equal(g.muscles.chest.xp, 2 * XP.primarySet);
  assert.equal(g.muscles.triceps.xp, 2 * XP.secondarySet);
  assert.equal(g.totalSets, 2);
  assert.equal(g.player.xp, 2 * XP.playerPerSet + XP.playerPerDay);
});

test('미완료 세션은 계산하지 않는다', () => {
  const g = computeGrowth([session('2026-12-01', [we('bench-press', [set(60, 10)])], { status: 'active' })], lookup, '2026-12-01');
  assert.equal(g.totalSessions, 0);
  assert.equal(g.muscles.chest.xp, 0);
});

test('한 부위의 하루 EXP는 상한까지만', () => {
  const sets = Array.from({ length: 30 }, () => set(60, 10));
  const g = computeGrowth([session('2026-12-01', [we('bench-press', sets)])], lookup, '2026-12-01');
  assert.equal(g.muscles.chest.xp, XP.muscleDayCap);
  assert.equal(g.muscles.chest.top[0].xp, XP.muscleDayCap);
});

test('레벨 곡선과 캐릭터 단계', () => {
  assert.deepEqual(levelFrom(muscleNeed(1) - 1, muscleNeed).lv, 1);
  assert.deepEqual(levelFrom(muscleNeed(1), muscleNeed).lv, 2);
  assert.equal(playerNeed(12), 1000);
  assert.equal(stageFor(1).img, 'char-1');
  assert.equal(stageFor(12).title, '수련자');
  assert.equal(stageFor(99).img, 'char-7');
});

test('3일 이상 쉬면 지친 상태', () => {
  const s = [session('2026-12-01', [we('bench-press', [set(60, 10)])])];
  assert.equal(computeGrowth(s, lookup, '2026-12-03').tired, false);
  assert.equal(computeGrowth(s, lookup, '2026-12-04').tired, true);
  assert.equal(computeGrowth(s, lookup, '2026-12-04').restDays, 3);
});

test('주간 추이는 그 주 끝까지 쌓인 EXP의 레벨', () => {
  const s = [];
  for (let d = 1; d <= 28; d += 2) s.push(session(`2026-11-${String(d).padStart(2, '0')}`, [we('bench-press', Array.from({ length: 10 }, () => set(60, 10)))]));
  const g = computeGrowth(s, lookup, '2026-12-04');
  const t = muscleTrend(g.days, 'chest', '2026-12-04', 4);
  assert.equal(t.length, 4);
  assert.ok(t.every((p, i) => i === 0 || p.y >= t[i - 1].y));
  assert.equal(t.at(-1).y, g.muscles.chest.lv);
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
