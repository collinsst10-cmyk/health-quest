import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionSummary, computeRecords, lastPerformance, periodStats, isFilled, e1rm, buckets, estimateMinutes } from '../js/workout/calc.js';
import { migrateLegacy } from '../js/workout/migrate.js';
import { BUILTIN_EXERCISES, matchExercise } from '../js/data/exerciseDb.js';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}

let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, sec: null, km: null, done: true, ...extra });
const we = (exId, track, sets, extra = {}) => ({ id: `w${++n}`, exId, name: exId, part: '가슴', type: track === 'cardio' ? 'cardio' : 'weight', track, rest: 90, note: '', sets, ...extra });
const session = (date, exercises, extra = {}) => ({ id: `ss${++n}`, name: 't', date, startedAt: new Date(`${date}T18:00:00`).getTime(), durationSec: 3600, exercises, status: 'done', ...extra });

test('미완료 세트는 운동량 집계에서 제외', () => {
  const s = session('2026-12-01', [we('bench-press', 'wr', [set(60, 10), set(70, 8), set(80, 5, { done: false })])]);
  const sm = sessionSummary(s);
  assert.equal(sm.sets, 2);
  assert.equal(sm.volume, 60 * 10 + 70 * 8);
});

test('유형이 다른 운동량은 합산하지 않는다', () => {
  const s = session('2026-12-01', [
    we('bench-press', 'wr', [set(50, 10)]),
    we('treadmill', 'cardio', [set(null, null, { sec: 1200, km: 3 })]),
    we('push-up', 'bw', [set(null, 20)]),
  ]);
  const sm = sessionSummary(s);
  assert.equal(sm.volume, 500);
  assert.equal(sm.cardioKm, 3);
  assert.equal(sm.cardioSec, 1200);
  assert.equal(sm.reps, 30);
  assert.equal(sm.exercises, 3);
});

test('isFilled: 기록 방식별 필수값', () => {
  assert.ok(isFilled({ kg: 0, reps: 10 }, 'wr'));
  assert.ok(!isFilled({ kg: 60, reps: null }, 'wr'));
  assert.ok(isFilled({ kg: null, reps: 12 }, 'bw'));
  assert.ok(isFilled({ sec: 60 }, 'hold'));
  assert.ok(isFilled({ km: 5 }, 'cardio'));
  assert.ok(!isFilled({}, 'cardio'));
});

test('PR: 첫 기록은 기준값, 이후 갱신만 PR. 웜업 제외. 삭제하면 재계산', () => {
  const a = session('2026-11-01', [we('squat', 'wr', [set(100, 5)])]);
  const b = session('2026-11-08', [we('squat', 'wr', [set(140, 3, { kind: 'W' }), set(105, 5)])]);
  const c = session('2026-11-15', [we('squat', 'wr', [set(100, 5)])]);
  const r = computeRecords([c, a, b]);
  assert.equal(r.best.get('squat').kg, 105);
  assert.ok(Math.abs(r.best.get('squat').e1rm - e1rm(105, 5)) < 1e-9);
  const prs = r.events.filter(e => e.sessionId === b.id).map(e => e.kind).sort();
  assert.deepEqual(prs, ['e1rm', 'kg']);
  assert.equal(r.events.filter(e => e.sessionId === a.id).length, 0);
  const r2 = computeRecords([a, c]);
  assert.equal(r2.best.get('squat').kg, 100);
  assert.equal(r2.events.length, 0);
});

test('이전 기록: 가장 최근 완료 세션, 현재 세션 제외', () => {
  const a = session('2026-11-01', [we('bench-press', 'wr', [set(60, 10)])]);
  const b = session('2026-11-05', [we('bench-press', 'wr', [set(65, 8), set(65, 7)])]);
  const act = { ...session('2026-11-06', [we('bench-press', 'wr', [set(70, 5)])]), status: 'active' };
  const p = lastPerformance([a, b, act], 'bench-press', act.id);
  assert.equal(p.session.id, b.id);
  assert.equal(p.sets.length, 2);
});

test('기간 통계와 주간 목표 달성률', () => {
  const list = [
    session('2026-11-30', [we('bench-press', 'wr', [set(50, 10)])]),
    session('2026-12-01', [we('bench-press', 'wr', [set(50, 10)])]),
    session('2026-12-02', [we('bench-press', 'wr', [set(50, 10)])], { status: 'active' }),
  ];
  const st = periodStats(list, '2026-11-30', '2026-12-06', 4);
  assert.equal(st.sessions, 2);
  assert.equal(st.volume, 1000);
  assert.equal(st.goalRate, 0.5);
  assert.equal(st.partSets['가슴'], 2);
});

test('buckets: 주 단위는 월요일 시작', () => {
  const b = buckets('2026-12-03', '2026-12-20', 'week');
  assert.equal(b[0].from, '2026-11-30');
  assert.equal(b.length, 3);
  assert.equal(buckets('2026-01-15', '2026-03-02', 'month').length, 3);
});

test('예상 시간', () => {
  assert.equal(estimateMinutes([{ sets: 3, rest: 90 }, { sets: 3, rest: 90 }]), 15);
});

test('종목 검색: 한글·영문·띄어쓰기 무시', () => {
  const bench = BUILTIN_EXERCISES.find(x => x.id === 'bench-press');
  assert.ok(matchExercise(bench, '벤치'));
  assert.ok(matchExercise(bench, 'bench press'));
  assert.ok(matchExercise(bench, 'BENCHPRESS'));
  assert.ok(!matchExercise(bench, '스쿼트'));
  assert.equal(new Set(BUILTIN_EXERCISES.map(x => x.id)).size, BUILTIN_EXERCISES.length);
});

test('기존 기록 이전: 시연 데이터 제외, 날짜별 세션으로 묶음', () => {
  let i = 0;
  const uid = () => `u${++i}`;
  const legacy = [
    { id: 'a', type: 'workout', date: '2026-11-01', time: '18:00', data: { name: '벤치프레스', part: '가슴', sets: [{ kg: 60, reps: 10 }] } },
    { id: 'b', type: 'workout', date: '2026-11-01', time: '18:30', data: { name: '나만의 운동', part: '팔', sets: [{ kg: 10, reps: 12 }] } },
    { id: 'c', demo: true, type: 'workout', date: '2026-11-02', time: '18:00', data: { name: '스쿼트', sets: [{ kg: 80, reps: 5 }] } },
    { id: 'd', type: 'weight', date: '2026-11-01', time: '07:00', data: { kg: 72.5 } },
  ];
  const { sessions, custom, body } = migrateLegacy(legacy, uid);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].exercises.length, 2);
  assert.equal(sessions[0].exercises[0].exId, 'bench-press');
  assert.equal(custom.length, 1);
  assert.equal(custom[0].part, '이두');
  assert.equal(body[0].weight, 72.5);
});

test('상태: 진행 중 운동 중복 방지, 자동 저장, 완료 시 미완료 세트 제외', async () => {
  const storage = memStorage();
  globalThis.localStorage = storage;
  const st = await import('../js/workout/state.js');
  st.initState(storage);
  st.updateSettings({ autoRest: false }); // 자동 휴식을 끈 사용자: 휴식 시작 버튼 흐름
  const r1 = st.workout.start({ exIds: ['bench-press'] });

  assert.ok(r1.ok);
  assert.equal(st.workout.start({ exIds: ['squat'] }).ok, false);
  const s = st.getState().active;
  const w = s.exercises[0];
  st.sessionActions.updateSet('active', w.id, w.sets[0].id, { kg: 60, reps: 10 });
  assert.ok(JSON.parse(storage.getItem('zt.active.v1')).exercises[0].sets[0].kg === 60, '입력 즉시 저장');
  const t = st.sessionActions.toggleDone('active', w.id, w.sets[0].id);
  assert.ok(t.ok);
  assert.equal(st.getState().active.rest, null, '세트 완료만으로는 휴식을 시작하지 않음');
  assert.ok(st.getState().active.restReady, '세트 완료 시 휴식 시작 버튼 준비');
  st.workout.startRest();
  assert.ok(st.getState().active.rest, '버튼을 누르면 휴식 타이머 시작');
  const fail = st.sessionActions.toggleDone('active', w.id, w.sets[1].id);
  assert.equal(fail.ok, false);
  const fin = st.workout.finish();
  assert.ok(fin.ok);
  assert.equal(fin.session.exercises[0].sets.length, 1);
  assert.equal(st.getState().active, null);
  assert.equal(JSON.parse(storage.getItem('zt.sessions.v1')).length, 1);

  // 루틴 → 공유 코드 → 가져오기
  const r = st.routines.fromSession(fin.session, 'PUSH');
  const code = st.routines.toCode(r.id);
  const imported = st.routines.fromCode(code);
  assert.equal(imported.name, 'PUSH');
  assert.equal(imported.items[0].exId, 'bench-press');

  // 편집 후 저장 → 같은 id로 갱신
  st.drafts.edit(fin.session.id);
  const d = st.getState().draft.session;
  st.sessionActions.addSet('draft', d.exercises[0].id);
  st.drafts.save();
  assert.equal(st.getState().sessions.length, 1);
  assert.equal(st.getState().sessions[0].exercises[0].sets.length, 2);

  const csv = st.exportCsv().split('\n');
  assert.equal(csv.length, 3);
});
