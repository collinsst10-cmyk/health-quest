// 운동 기록 화면의 동작(state.js actions): 세트 추가·복제·삭제, 순서 바꾸기, 웜업 넣기,
// 지난 기록 편집(초안), 루틴 만들기·공유 코드, 백업 가져오기·내보내기, 시작할 때 기록 정리
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initState, getState, workout, sessionActions as A, drafts, sessions, routines, body,
  importAll, exportAll, exportCsv, updateSettings, exById,
} from '../js/workout/state.js';
import { KEYS } from '../js/workout/store.js';
import { sessionSummary } from '../js/workout/calc.js';

function storage(seed = {}) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), raw: m };
}
const active = () => getState().active;
const fill = (we, kg, reps) => we.sets.forEach(s => A.updateSet('active', we.id, s.id, { kg, reps }));

test('세트 추가: 마지막 세트 값을 이어받고, 웜업 뒤에는 일반 세트, 30세트까지만', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press'] });
  let we = active().exercises[0];
  assert.equal(we.sets.length, 3, '기록이 없으면 3세트');
  A.updateSet('active', we.id, we.sets[2].id, { kg: 80, reps: 6, kind: 'F' });
  A.addSet('active', we.id);
  we = active().exercises[0];
  const added = we.sets[3];
  assert.deepEqual([added.kg, added.reps, added.kind, added.done], [80, 6, 'F', false]);
  assert.notEqual(added.id, we.sets[2].id);

  A.updateSet('active', we.id, added.id, { kind: 'W' });
  A.addSet('active', we.id);
  assert.equal(active().exercises[0].sets[4].kind, 'N', '웜업 다음에 추가하면 일반 세트');

  for (let i = 0; i < 40; i++) A.addSet('active', we.id);
  assert.equal(active().exercises[0].sets.length, 30);
  workout.discard();
});

test('세트 복제는 바로 아래에 안 한 세트로, 삭제는 그 세트만', () => {
  initState(storage());
  workout.start({ exIds: ['squat'] });
  const we = active().exercises[0];
  const [s1, s2] = we.sets;
  A.toggleDone('active', we.id, s1.id, { kg: 100, reps: 5 });
  A.duplicateSet('active', we.id, s1.id);
  let sets = active().exercises[0].sets;
  assert.equal(sets.length, 4);
  assert.deepEqual([sets[1].kg, sets[1].reps, sets[1].done], [100, 5, false]);
  assert.equal(sets[2].id, s2.id, '복제본은 원본 바로 아래');
  A.deleteSet('active', we.id, s2.id);
  sets = active().exercises[0].sets;
  assert.equal(sets.length, 3);
  assert.ok(!sets.some(s => s.id === s2.id));
  workout.discard();
});

test('운동 순서 바꾸기: 범위를 벗어나면 그대로', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press', 'squat', 'lat-pulldown'] });
  const ids = () => active().exercises.map(x => x.exId);
  A.moveExercise('active', 0, 2);
  assert.deepEqual(ids(), ['squat', 'lat-pulldown', 'bench-press']);
  A.moveExercise('active', 0, 5);
  A.moveExercise('active', -1, 0);
  assert.deepEqual(ids(), ['squat', 'lat-pulldown', 'bench-press']);
  A.removeExercise('active', active().exercises[1].id);
  assert.deepEqual(ids(), ['squat', 'bench-press']);
  workout.discard();
});

test('웜업 넣기: 첫 본 세트 앞에, 안 한 웜업은 바꿔 넣고, 빈 본 세트 무게를 채운다', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press'] });
  const we = active().exercises[0];
  const plan = [{ kg: 40, reps: 10 }, { kg: 60, reps: 5 }];
  assert.deepEqual(A.addWarmups('active', we.id, plan, 100), { ok: true, n: 2 });
  let sets = active().exercises[0].sets;
  assert.deepEqual(sets.map(s => s.kind), ['W', 'W', 'N', 'N', 'N']);
  assert.deepEqual(sets.map(s => s.kg), [40, 60, 100, 100, 100]);

  // 첫 웜업만 하고 다시 넣으면: 한 웜업은 남고, 안 한 웜업은 새 계획으로 바뀐다
  A.toggleDone('active', we.id, sets[0].id);
  A.addWarmups('active', we.id, [{ kg: 50, reps: 8 }, { kg: 70, reps: 3 }], 100);
  sets = active().exercises[0].sets;
  assert.deepEqual(sets.map(s => [s.kind, s.kg, s.done]), [['W', 40, true], ['W', 50, false], ['W', 70, false], ['N', 100, false], ['N', 100, false], ['N', 100, false]]);
  assert.equal(A.addWarmups('active', we.id, []).ok, false, '빈 계획은 아무것도 안 함');
  workout.discard();
});

test('운동 끝내기: 완료 세트가 하나도 없으면 저장하지 않고 진행 중으로 남는다', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press'] });
  assert.deepEqual(workout.finish(), { ok: false, reason: 'empty' });
  assert.ok(active());
  assert.equal(getState().sessions.length, 0);
  assert.equal(workout.start({ exIds: ['squat'] }).reason, 'active', '진행 중이면 새 운동을 만들지 않는다');
  workout.discard();
  assert.equal(active(), null);
});

test('지난 기록 추가·편집: 고른 날 저녁 6시로, 완료 세트만 저장, 편집은 같은 id로 덮어쓴다', () => {
  initState(storage());
  drafts.createForDate('2026-11-03');
  const d = getState().draft.session;
  assert.equal(d.date, '2026-11-03');
  assert.equal(new Date(d.startedAt).getHours(), 18);
  A.addExercises('draft', ['bench-press', 'plank']);
  const [bench, plank] = getState().draft.session.exercises;
  assert.ok(bench.sets.every(s => s.done), '지난 기록에 넣는 세트는 완료로 시작');
  bench.sets.forEach(s => A.updateSet('draft', bench.id, s.id, { kg: 60, reps: 10 }));
  // 플랭크는 시간을 안 적었으니 저장 때 빠진다
  const res = drafts.save();
  assert.ok(res.ok);
  assert.equal(getState().draft, null);
  assert.deepEqual(res.session.exercises.map(x => x.exId), ['bench-press']);
  assert.equal(res.session.endedAt, res.session.startedAt + 3600 * 1000);
  assert.equal(sessionSummary(res.session).volume, 1800);
  assert.ok(plank);

  assert.ok(drafts.edit(res.session.id));
  const e = getState().draft.session.exercises[0];
  A.deleteSet('draft', e.id, e.sets[0].id);
  drafts.save();
  assert.equal(getState().sessions.length, 1, '편집은 새 기록을 만들지 않는다');
  assert.equal(sessionSummary(getState().sessions[0]).volume, 1200);

  assert.equal(drafts.edit('없는 id'), false);
  drafts.createForDate('2026-11-04');
  drafts.cancel();
  assert.equal(getState().draft, null);
  assert.equal(getState().sessions.length, 1);
});

test('같은 운동 다시 하기: 무게·횟수·유형은 가져오고 완료 표시는 지운다', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press'] });
  const we = active().exercises[0];
  A.updateSet('active', we.id, we.sets[0].id, { kind: 'W' });
  fill(active().exercises[0], 70, 8);
  active().exercises[0].sets.forEach(s => A.toggleDone('active', we.id, s.id));
  const done = workout.finish().session;
  const again = workout.start({ fromSessionId: done.id });
  assert.ok(again.ok);
  const sets = again.session.exercises[0].sets;
  assert.deepEqual(sets.map(s => [s.kind, s.kg, s.reps, s.done]), [['W', 70, 8, false], ['N', 70, 8, false], ['N', 70, 8, false]]);
  assert.notEqual(again.session.id, done.id);
  assert.equal(again.session.source, 'repeat');
  assert.equal(workout.start({ fromSessionId: 'x' }).reason, 'active');
  workout.discard();
  assert.equal(workout.start({ fromSessionId: '없는 기록' }).reason, 'missing');
});

test('기록으로 루틴 만들기: 세트 수는 본 세트만 세고, 목표값은 마지막 본 세트', () => {
  initState(storage());
  const session = { id: 's', name: '가슴', exercises: [
    { exId: 'bench-press', track: 'wr', rest: 120, sets: [
      { kind: 'W', kg: 40, reps: 10, done: true }, { kind: 'W', kg: 60, reps: 5, done: true },
      { kind: 'N', kg: 80, reps: 8, done: true }, { kind: 'N', kg: 85, reps: 6, done: true },
    ] },
    { exId: 'treadmill', track: 'cardio', rest: 0, sets: [{ kind: 'N', sec: 1200, km: 3, done: true }] },
    { exId: 'plank', track: 'hold', rest: null, sets: [{ kind: 'N', sec: 60, done: true }] },
  ] };
  const r = routines.fromSession(session, '내 가슴 루틴');
  assert.equal(r.name, '내 가슴 루틴');
  assert.deepEqual(r.items.map(it => [it.exId, it.sets, it.kg, it.reps, it.rest]), [
    ['bench-press', 2, 85, 6, 120],
    ['treadmill', 1, null, 20, 0],
    ['plank', 1, null, 60, null],
  ]);
  // 루틴으로 시작하면 본 세트 수만큼, 목표값이 채워진다
  const s = workout.start({ routineId: r.id }).session;
  assert.equal(s.source, 'routine');
  assert.deepEqual(s.exercises[0].sets.map(x => [x.kind, x.kg, x.reps]), [['N', 85, 6], ['N', 85, 6]]);
  assert.equal(s.exercises[0].rest, 120);
  assert.deepEqual(s.exercises[1].sets.map(x => x.sec), [1200], '유산소 목표는 분 → 초');
  assert.deepEqual(s.exercises[2].sets.map(x => x.sec), [60]);
  workout.discard();
});

test('루틴 공유 코드: 한글 이름과 사용자 운동까지 그대로 옮겨지고, 잘못된 코드는 무시', () => {
  const src = storage();
  initState(src);
  const r = routines.blank();
  r.name = '  상체 데이 💪  ';
  r.items = [routines.item('bench-press', { kg: 60 }), routines.item('treadmill')];
  routines.save(r);
  const code = routines.toCode(r.id);
  assert.match(code, /^ZTR1\./);
  assert.equal(routines.toCode('없음'), '');

  initState(storage());
  const got = routines.fromCode(`친구가 보낸 코드: ${code} 받아줘`);
  assert.ok(got);
  assert.equal(got.name, '상체 데이 💪');
  assert.notEqual(got.id, r.id);
  assert.deepEqual(got.items.map(it => [it.exId, it.sets, it.kg, it.reps, it.rest]), [['bench-press', 3, 60, 10, null], ['treadmill', 1, null, null, 0]]);
  assert.equal(routines.fromCode('ZTR1.@@@'), null);
  assert.equal(routines.fromCode('그냥 글자'), null);
  assert.equal(routines.fromCode(`ZTR1.${btoa(JSON.stringify({ n: 'x', i: [['no-such-exercise', 3]] }))}`), null, '아는 운동이 하나도 없으면 만들지 않는다');
  assert.equal(getState().routines.length, 1);
});

test('루틴 복제·이름 정리', () => {
  initState(storage());
  const r = routines.save({ ...routines.blank(), name: '', fav: true, days: [1], items: [routines.item('squat')] });
  assert.equal(r.name, '새 루틴');
  const long = routines.save({ ...routines.blank(), name: 'ㄱ'.repeat(50) });
  assert.equal(long.name.length, 30);
  const c = routines.duplicate(r.id);
  assert.equal(c.name, '새 루틴 복사본');
  assert.equal(c.fav, false);
  assert.deepEqual(c.days, []);
  assert.notEqual(c.items[0].id, r.items[0].id);
  assert.equal(routines.duplicate('없음'), null);
  routines.remove(r.id);
  assert.ok(!getState().routines.some(x => x.id === r.id));
});

test('사용자 운동이 든 루틴 코드는 받는 쪽에 그 운동을 만든다', () => {
  initState(storage());
  // 사용자 운동은 state를 통해 만든다 (addCustomExercise)
  const code = (() => {
    const payload = { n: '내 운동', c: '#329F87', i: [['custom-abc', 2, 20, 12, 60, { ko: '케이블 무언가', type: 'strength', part: '등', track: 'wr' }]] };
    return `ZTR1.${btoa(unescape(encodeURIComponent(JSON.stringify(payload))))}`;
  })();
  const got = routines.fromCode(code);
  assert.ok(got);
  const ex = exById(got.items[0].exId);
  assert.equal(ex.ko, '케이블 무언가');
  assert.equal(ex.custom, true);
  assert.deepEqual([got.items[0].sets, got.items[0].kg, got.items[0].reps, got.items[0].rest], [2, 20, 12, 60]);
});

test('백업 가져오기: 다른 앱 파일은 거부, 같은 id는 건너뛰고, 날짜가 이상하거나 끝나지 않은 기록은 뺀다', () => {
  initState(storage());
  assert.throws(() => importAll({ app: 'other', sessions: [] }), /invalid/);
  assert.throws(() => importAll('{"app":"yongwon-gym"}'), /invalid/);
  const ok = id => ({ id, date: '2026-12-01', startedAt: new Date(2026, 11, 1, 9).getTime(), status: 'done', exercises: [] });
  const n = importAll({
    app: 'yongwon-gym',
    sessions: [ok('a'), ok('b'), { ...ok('c'), date: '12/01' }, { ...ok('d'), status: 'active' }, null],
    favs: ['squat'], restDays: ['2026-12-03', '2026-12-02'],
    body: [{ id: 'b1', date: '2026-12-01', weight: 70 }],
  });
  assert.equal(n, 2);
  assert.deepEqual(getState().restDays, ['2026-12-02', '2026-12-03']);
  // 같은 파일을 다시 가져오면 아무것도 늘지 않는다
  const json = exportAll();
  assert.equal(importAll(json), 0);
  assert.deepEqual(getState().favs, ['squat']);
  assert.equal(getState().body.length, 1);
  assert.equal(JSON.parse(json).app, 'yongwon-gym');
});

test('CSV 내보내기: 쉼표·따옴표·줄바꿈이 든 글자를 감싸고, 끝난 기록만 시간순', () => {
  initState(storage());
  importAll({ app: 'yongwon-gym', sessions: [
    { id: '2', date: '2026-12-02', startedAt: 2, status: 'done', name: '둘째', exercises: [
      { name: '벤치, "프레스"', part: '가슴', type: 'strength', note: '어깨\n조심', sets: [{ kind: 'W', kg: 40, reps: 10 }, { kind: 'N', kg: 60, reps: 8 }] },
    ] },
    { id: '1', date: '2026-12-01', startedAt: 1, status: 'done', name: '첫째', exercises: [
      { name: '스쿼트', part: '하체', type: 'strength', note: '', sets: [{ kind: 'N', kg: 100, reps: 5, rpe: 8 }] },
    ] },
  ] });
  const lines = exportCsv().split(/\n(?=\d{4}-|date)/);
  assert.equal(lines[0], 'date,session,exercise,part,type,set,set_type,weight_kg,reps,seconds,distance_km,rpe,rir,note');
  assert.equal(lines[1], '2026-12-01,첫째,스쿼트,하체,strength,1,N,100,5,,,8,,');
  assert.equal(lines[2], '2026-12-02,둘째,"벤치, ""프레스""",가슴,strength,1,W,40,10,,,,,"어깨\n조심"');
  assert.equal(lines[3], '2026-12-02,둘째,"벤치, ""프레스""",가슴,strength,2,N,60,8,,,,,');
});

test('신체 기록: 숫자가 하나도 없으면 저장하지 않고, 날짜순으로 쌓는다', () => {
  initState(storage());
  assert.equal(body.add({ date: '2026-12-01', weight: '', muscle: 0 }), null);
  body.add({ date: '2026-12-05', weight: '71.5', note: '무시' });
  const first = body.add({ date: '2026-12-01', weight: 72, fatPct: 18 });
  assert.deepEqual(getState().body.map(x => x.date), ['2026-12-01', '2026-12-05']);
  assert.equal(getState().body[1].weight, 71.5);
  assert.equal('note' in getState().body[1], false);
  body.remove(first.id);
  assert.equal(getState().body.length, 1);
});

test('기록 선택 삭제·전체 삭제는 진행 중인 운동을 건드리지 않는다', () => {
  initState(storage());
  importAll({ app: 'yongwon-gym', sessions: ['a', 'b', 'c'].map((id, i) => ({ id, date: `2026-12-0${i + 1}`, startedAt: i + 1, status: 'done', exercises: [] })) });
  workout.start({ exIds: ['squat'] });
  sessions.removeMany(['a', 'c']);
  assert.deepEqual(getState().sessions.map(x => x.id), ['b']);
  sessions.update('b', { name: '바뀐 이름' });
  assert.equal(getState().sessions[0].name, '바뀐 이름');
  sessions.removeAll();
  assert.equal(getState().sessions.length, 0);
  assert.ok(active());
  workout.discard();
});

test('시작할 때 정리: 저장 중 앱이 꺼져 「진행 중」에 남은 끝난 운동은 완료 세트만 기록으로 옮긴다', () => {
  const leftover = {
    id: 'x1', date: '2026-12-10', startedAt: 1, status: 'done', name: '자유 운동', rest: { endsAt: 5 }, restReady: {}, pausedAt: 3,
    exercises: [
      { exId: 'bench-press', track: 'wr', sets: [{ kg: 60, reps: 8, done: true }, { kg: 60, reps: 8, done: false }] },
      { exId: 'squat', track: 'wr', sets: [{ kg: 100, reps: 5, done: false }] },
    ],
  };
  const db = storage({ [KEYS.active]: leftover, [KEYS.meta]: { migratedV2: true, gymDesign: true } });
  initState(db);
  assert.equal(active(), null);
  const [s] = getState().sessions;
  assert.equal(s.id, 'x1');
  assert.deepEqual(s.exercises.map(x => [x.exId, x.sets.length]), [['bench-press', 1]]);
  assert.ok(!('rest' in s) && !('restReady' in s) && !('pausedAt' in s));
  assert.equal(db.raw.has(KEYS.active), false, '저장소의 진행 중 칸도 비운다');

  // 이미 기록에 있으면 진행 중 사본만 치운다 (두 번 생기지 않음)
  const db2 = storage({ [KEYS.active]: { ...leftover, status: 'active' }, [KEYS.sessions]: [s], [KEYS.meta]: { migratedV2: true, gymDesign: true } });
  initState(db2);
  assert.equal(active(), null);
  assert.equal(getState().sessions.length, 1);

  // 아직 진행 중인 운동은 그대로 둔다
  const db3 = storage({ [KEYS.active]: { ...leftover, id: 'x2', status: 'active' }, [KEYS.meta]: { migratedV2: true, gymDesign: true } });
  initState(db3);
  assert.equal(active().id, 'x2');
});

test('지난 기록이 있으면 같은 세트 수로 시작한다 (최대 20세트)', () => {
  initState(storage());
  updateSettings({ autoRest: false });
  workout.start({ exIds: ['bench-press'] });
  const we = active().exercises[0];
  for (let i = 0; i < 2; i++) A.addSet('active', we.id);
  active().exercises[0].sets.forEach(s => A.toggleDone('active', we.id, s.id, { kg: 50, reps: 10 }));
  workout.finish();
  const next = workout.start({ exIds: ['bench-press'] }).session;
  assert.equal(next.exercises[0].sets.length, 5);
  workout.discard();
});
