import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { analyze, theilSen, setRir, setE1rm, exerciseTrend, volumeZone, restReport, flatten, parseGoal, josa, median } from '../js/analysis/insights.js';
import { setWeights, musclesOfName } from '../js/analysis/muscles.js';
import { SOURCES } from '../js/analysis/evidence.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';
import { addDays } from '../js/utils/date.js';

const today = '2026-12-14';
const lookup = id => BUILTIN_EXERCISES.find(e => e.id === id) || null;
const at = (key, h = 19) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, h).getTime(); };
let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, done: true, ...extra });
const sess = (date, exercises) => ({ id: `x${++n}`, date, startedAt: at(date), status: 'done', durationSec: 3600, exercises });
const we = (exId, sets, extra = {}) => { const ex = lookup(exId); return { id: `w${++n}`, exId, name: ex.ko, part: ex.part, type: ex.type, track: ex.track, sets, ...extra }; };

test('보조근은 0.5세트, 주동근은 1세트로 센다 (벤치프레스 → 가슴 1, 삼두·전면 어깨 0.5)', () => {
  const w = setWeights(lookup('bench-press'));
  assert.deepEqual(w, { chest: 1, triceps: 0.5, frontDelt: 0.5 });
  assert.deepEqual(musclesOfName('전면·측면 삼각근'), ['frontDelt', 'sideDelt']);
  // 근육 이름이 없으면 부위로 대신
  assert.deepEqual(setWeights(null, '등'), { back: 1 });
});

test('RIR 해석: 직접 적은 RIR → RPE → 실패 세트(F)는 0', () => {
  assert.equal(setRir({ rir: 2 }), 2);
  assert.equal(setRir({ rpe: 8.5 }), 1.5);
  assert.equal(setRir({ kind: 'F' }), 0);
  assert.equal(setRir({}), null);
});

test('추정 1RM은 남은 반복을 더해 계산하고, 10회 넘는 세트는 쓰지 않는다', () => {
  assert.equal(Math.round(setE1rm({ kg: 100, reps: 5 })), 117);
  assert.equal(Math.round(setE1rm({ kg: 100, reps: 5, rir: 3 })), 127);
  assert.equal(setE1rm({ kg: 50, reps: 15 }), 0);
});

test('Theil–Sen 기울기는 튀는 값 하나에 흔들리지 않는다', () => {
  const pts = [0, 1, 2, 3, 4, 5].map(x => ({ x, y: 2 * x + 10 }));
  pts[3].y = 100;
  assert.equal(theilSen(pts).slope, 2);
  assert.equal(median([3, 1, 2]), 2);
});

test('주간 세트 구간', () => {
  assert.equal(volumeZone(2), 'low');
  assert.equal(volumeZone(8), 'efficient');
  assert.equal(volumeZone(15), 'standard');
  assert.equal(volumeZone(24), 'high');
});

test('종목 추세: 상승 / 정체 / 피로를 가른다', () => {
  const days = Array.from({ length: 16 }, (_, i) => addDays(today, -7 * 15 + i * 7));
  const up = days.map((day, i) => ({ day, e1rm: 100 + i * 2 }));
  assert.equal(exerciseTrend(up, today).status, 'rising');
  const flat = days.map((day, i) => ({ day, e1rm: i < 8 ? 100 + i * 2 : 114 }));
  const t = exerciseTrend(flat, today);
  assert.equal(t.status, 'plateau');
  assert.ok(t.sincePr >= 4);
  const tired = days.map((day, i) => ({ day, e1rm: i < 14 ? 100 + i : 100 }));
  assert.equal(exerciseTrend(tired, today).status, 'fatigue');
  assert.equal(exerciseTrend(up.slice(-2), today).status, 'sparse');
});

test('휴식: 세트 완료 시각 간격에서 세트 시간을 빼고, 슈퍼세트는 뺀다', () => {
  const t0 = at(today);
  const sets = [0, 1, 2].map(i => set(100, 5, { doneAt: t0 + i * 135000 }));
  const rows = flatten([sess(today, [we('squat', sets), we('lateral-raise', [set(8, 15, { doneAt: t0 }), set(8, 15, { doneAt: t0 + 20000 })], { ss: 'A' })])], lookup);
  const r = restReport(rows, today, today);
  assert.equal(r.compound, 120); // 135초 − 5회×3초
  assert.equal(r.nIsolation, 0);
});

test('개인 목표 문구에서 종목과 무게를 읽는다', () => {
  const names = [{ exId: 'bench-press', name: '벤치프레스' }, { exId: 'incline-bench-press', name: '인클라인 벤치프레스' }];
  assert.deepEqual(parseGoal('벤치프레스 100kg', names), { exId: 'bench-press', name: '벤치프레스', target: 100 });
  assert.equal(parseGoal('인클라인 벤치프레스 80kg', names).exId, 'incline-bench-press');
  assert.equal(parseGoal('살 빼기', names), null);
});

test('조사', () => {
  assert.equal(josa('가슴', '은', '는'), '가슴은');
  assert.equal(josa('측면 어깨', '은', '는'), '측면 어깨는');
});

test('기록이 3회 미만이면 수집 중 안내만 준다', () => {
  const r = analyze({ sessions: [sess(today, [we('squat', [set(100, 5)])])], body: [], settings: {}, profile: {} }, { today, exLookup: lookup });
  assert.equal(r.ready, false);
  assert.equal(r.findings[0].id, 'collecting');
});

test('웜업 세트는 볼륨에 넣지 않는다', () => {
  const s = [0, 2, 4].map(d => sess(addDays(today, -d), [we('bench-press', [set(40, 10, { kind: 'W' }), set(100, 5), set(100, 5)])]));
  const r = analyze({ sessions: s, body: [], settings: {}, profile: {} }, { today, exLookup: lookup });
  assert.equal(r.stats.volume.find(v => v.muscle === 'chest').week, 6);
});

test('모든 결론은 등록된 출처만 쓴다', () => {
  for (const sc of ['novice', 'plateau', 'break']) {
    const data = JSON.parse(execFileSync(process.execPath, ['tools/analysis-sim.mjs', sc, today], { encoding: 'utf8' }));
    const r = analyze(data, { today, exLookup: lookup });
    r.findings.forEach(f => f.sources.forEach(id => assert.ok(SOURCES[id], `${f.id}: ${id}`)));
    const ids = r.findings.map(f => f.id);
    if (sc === 'novice') { assert.ok(ids.includes('trend-up')); assert.ok(ids.includes('goal')); assert.ok(!ids.includes('fatigue')); }
    if (sc === 'plateau') { assert.ok(ids.includes('fatigue')); assert.ok(ids.includes('trend-plateau')); assert.ok(ids.includes('vol-session')); assert.ok(ids.includes('rest-short-c')); }
    if (sc === 'break') { assert.equal(r.findings[0].id, 'break-long'); assert.ok(!ids.includes('fatigue')); }
  }
});
