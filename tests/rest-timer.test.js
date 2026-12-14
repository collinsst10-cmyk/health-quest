// 쉬는시간 타이머: 세트 완료 → 휴식, 일시정지·다시 시작, ±시간 조절, 다시 맞추기, 건너뛰기,
// 세트별·운동별 휴식 시간, 유산소·스트레칭, 슈퍼세트, 경과 시간. 시각은 Date.now를 바꿔 끼워 고정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initState, getState, workout, sessionActions as A, updateSettings, restTiming, restLeft, elapsedSec, exerciseRest } from '../js/workout/state.js';

function storage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
const T0 = new Date(2026, 11, 14, 19, 0, 0).getTime();
let now = T0;
const realNow = Date.now;
test.beforeEach(() => { now = T0; Date.now = () => now; });
test.afterEach(() => { Date.now = realNow; });
const tick = sec => { now += sec * 1000; };
const active = () => getState().active;
const rest = () => active().rest;

/** 벤치프레스 하나로 운동 시작, 기본 휴식 60초 */
function begin(settings = {}, exIds = ['bench-press']) {
  initState(storage());
  updateSettings({ restDefault: 60, autoRest: true, ...settings });
  workout.start({ exIds });
  return active().exercises;
}
const finishSet = (we, i = 0, fill = { kg: 60, reps: 8 }) => A.toggleDone('active', we.id, active().exercises.find(x => x.id === we.id).sets[i].id, fill);

test('restTiming: 남은 시간은 올림, 초과 시간은 내림, 끝난 순간부터 ended', () => {
  const s = { rest: { endsAt: T0 + 10_000 } };
  assert.deepEqual(restTiming(s, T0 + 9_001), { left: 1, overtime: 0, ended: false, paused: false });
  assert.deepEqual(restTiming(s, T0 + 10_000), { left: 0, overtime: 0, ended: true, paused: false });
  assert.deepEqual(restTiming(s, T0 + 12_999), { left: 0, overtime: 2, ended: true, paused: false });
  assert.deepEqual(restTiming({ rest: { endsAt: T0, pausedLeft: 4_500 } }, T0 + 99_000), { left: 5, overtime: 0, ended: false, paused: true }, '일시정지 중에는 시계가 흘러도 그대로');
  assert.deepEqual(restTiming({ rest: null }), { left: 0, overtime: 0, ended: false, paused: false });
  assert.equal(restLeft(null), 0);
});

test('세트를 끝내면 그 운동의 휴식 시간으로 시작하고, 세트에 따로 적은 휴식이 먼저다', () => {
  const [we] = begin();
  assert.ok(finishSet(we).ok);
  assert.deepEqual([rest().startedAt, rest().endsAt, rest().total, rest().setId], [T0, T0 + 60_000, 60, we.sets[0].id]);

  A.setExerciseField('active', we.id, { rest: 150 });
  tick(5);
  finishSet(we, 1);
  assert.equal(rest().total, 150, '운동별 휴식');
  assert.equal(rest().endsAt, now + 150_000);

  A.updateSet('active', we.id, we.sets[2].id, { rest: 30 });
  finishSet(we, 2);
  assert.equal(rest().total, 30, '세트별 휴식이 운동별보다 먼저');
  workout.discard();
});

test('세트 완료를 취소하면 그 세트의 휴식도 사라진다 (다른 세트의 휴식은 남는다)', () => {
  const [we] = begin();
  finishSet(we, 0);
  finishSet(we, 1);
  const r = rest();
  A.toggleDone('active', we.id, we.sets[0].id);
  assert.deepEqual(rest(), r, '앞 세트를 취소해도 지금 휴식은 그대로');
  A.toggleDone('active', we.id, we.sets[1].id);
  assert.equal(rest(), null);
  workout.discard();
});

test('유산소·스트레칭은 쉬지 않는다', () => {
  const [run, str] = begin({}, ['treadmill', 'hamstring-stretch']);
  assert.equal(exerciseRest(run), 0);
  assert.equal(exerciseRest(str), 0);
  finishSet(run, 0, { sec: 600 });
  assert.equal(rest(), null);
  assert.equal(active().restReady, null);
  workout.discard();
});

test('자동 휴식이 꺼져 있으면 「휴식 시작」 준비만, 마지막 세트 뒤에는 준비도 안 한다', () => {
  const [we] = begin({ autoRest: false });
  finishSet(we, 0);
  assert.equal(rest(), null);
  assert.deepEqual(active().restReady, { seconds: 60, weId: we.id, setId: we.sets[0].id, at: T0 });
  tick(3);
  workout.startRest();
  assert.deepEqual([rest().startedAt, rest().total, rest().setId], [now, 60, we.sets[0].id]);
  assert.equal(active().restReady, null);

  workout.skipRest();
  finishSet(we, 1);
  workout.dismissRestReady();
  assert.equal(active().restReady, null);
  finishSet(we, 2);
  assert.equal(active().restReady, null, '남은 세트가 없으면 휴식 버튼을 띄우지 않는다');
  workout.startRest(45);
  assert.equal(rest().total, 45, '직접 시작할 때는 준 시간');
  workout.discard();
});

test('운동을 일시정지하면 휴식도 멈추고, 다시 시작하면 남은 시간부터 이어간다', () => {
  const [we] = begin();
  finishSet(we);
  tick(20);
  workout.pause();
  assert.equal(rest().pausedLeft, 40_000);
  tick(300);
  assert.deepEqual(restTiming(active(), now), { left: 40, overtime: 0, ended: false, paused: true });
  assert.equal(elapsedSec(active(), now), 20, '일시정지 동안 운동 시간도 멈춘다');
  workout.pause();
  assert.equal(active().pausedAt, T0 + 20_000, '두 번 눌러도 처음 멈춘 시각 그대로');

  workout.resume();
  assert.equal(rest().pausedLeft, null);
  assert.equal(rest().endsAt, now + 40_000);
  assert.equal(active().pausedMs, 300_000);
  tick(10);
  assert.equal(restLeft(active(), now), 30);
  assert.equal(elapsedSec(active(), now), 30);
  workout.resume();
  assert.equal(active().pausedMs, 300_000, '멈추지 않았을 때 다시 시작은 아무것도 안 함');
  workout.discard();
});

test('일시정지 중에 세트를 끝내거나 휴식을 시작하면 멈춘 채로 시작한다', () => {
  const [we] = begin({ autoRest: true });
  workout.pause();
  tick(100);
  finishSet(we);
  assert.equal(rest().pausedLeft, 60_000);
  assert.equal(restLeft(active(), now + 999_000), 60);
  workout.skipRest();
  workout.startRest(30);
  assert.equal(rest().pausedLeft, 30_000);
  workout.resume();
  assert.equal(rest().endsAt, now + 30_000);
  workout.discard();
});

test('±시간 조절: 남은 시간에 더하고 빼며, 0 밑으로 내려가지 않는다', () => {
  const [we] = begin();
  finishSet(we);
  tick(10);
  workout.adjustRest(15);
  assert.equal(restLeft(active(), now), 65);
  assert.equal(rest().total, 75);
  workout.adjustRest(-100);
  assert.equal(restLeft(active(), now), 0);
  assert.equal(rest().total, 1, '전체 시간은 1초 밑으로 안 내려감');
  workout.discard();
});

test('±시간 조절: 이미 끝난 휴식에서 빼기는 무시, 더하기는 지금부터 그만큼 다시 쉰다', () => {
  const [we] = begin();
  finishSet(we);
  tick(75);
  workout.markRestAlerted();
  assert.equal(rest().alerted, true);
  const before = { ...rest() };
  workout.adjustRest(-10);
  assert.deepEqual(rest(), before);
  workout.adjustRest(10);
  assert.equal(restLeft(active(), now), 10);
  assert.equal(rest().total, 10);
  assert.equal(rest().alerted, false, '다시 쉬면 끝 알림도 다시');
  workout.discard();
});

test('±시간 조절은 일시정지 중에도 멈춘 남은 시간을 바꾼다', () => {
  const [we] = begin();
  finishSet(we);
  workout.pause();
  workout.adjustRest(30);
  assert.equal(rest().pausedLeft, 90_000);
  assert.equal(restLeft(active(), now + 500_000), 90);
  workout.discard();
});

test('휴식 시간 다시 맞추기: 지금부터 새 시간, 어느 세트의 휴식인지는 그대로, 0 이하는 무시', () => {
  const [we] = begin();
  finishSet(we);
  tick(50);
  workout.markRestAlerted();
  workout.setRest(120);
  assert.deepEqual([rest().startedAt, rest().endsAt, rest().total, rest().setId, rest().alerted], [now, now + 120_000, 120, we.sets[0].id, false]);
  workout.setRest(0);
  workout.setRest(-5);
  assert.equal(rest().total, 120);
  workout.skipRest();
  assert.equal(rest(), null);
  workout.setRest(60);
  assert.equal(rest(), null, '휴식 중이 아니면 아무것도 안 함');
  workout.discard();
});

test('슈퍼세트: 묶음 안에서는 쉬지 않고 넘어가고, 한 바퀴 끝에 마지막 운동의 휴식으로 쉰다', () => {
  const [a, b, c] = begin({}, ['bench-press', 'lat-pulldown', 'squat']);
  A.linkSuperset('active', a.id, b.id);
  A.setExerciseField('active', b.id, { rest: 90 });
  const r1 = finishSet(a);
  assert.deepEqual([r1.chain, r1.next], [b.id, b.id]);
  assert.equal(rest(), null, 'A 다음에는 쉬지 않음');
  const r2 = finishSet(b);
  assert.deepEqual([r2.chain, r2.next], [null, a.id], '한 바퀴 끝 → 휴식 뒤 A');
  assert.equal(rest().total, 90);
  // 묶음 밖 운동은 평소처럼
  const r3 = finishSet(c, 0, { kg: 100, reps: 5 });
  assert.deepEqual([r3.chain, r3.next, rest().total], [null, null, 60]);
  A.unlinkSuperset('active', a.id);
  assert.ok(active().exercises.every(x => !x.ss));
  workout.discard();
});

test('운동 시간: 시작부터 지금까지에서 멈춘 시간을 뺀다', () => {
  assert.equal(elapsedSec(null), 0);
  assert.equal(elapsedSec({ startedAt: T0, pausedMs: 0 }, T0 + 61_900), 61);
  assert.equal(elapsedSec({ startedAt: T0, pausedMs: 30_000 }, T0 + 61_900), 31);
  assert.equal(elapsedSec({ startedAt: T0, pausedMs: 0, pausedAt: T0 + 5_000 }, T0 + 99_000), 5);
  assert.equal(elapsedSec({ startedAt: T0 + 5_000 }, T0), 0, '기기 시계가 뒤로 가도 음수가 아님');
});

test('운동을 끝내면 휴식·일시정지 흔적 없이 운동 시간(멈춘 시간 제외)으로 저장한다', () => {
  const [we] = begin();
  finishSet(we);
  tick(100);
  workout.pause();
  tick(1000);
  workout.resume();
  tick(200);
  const { session } = workout.finish();
  assert.equal(session.durationSec, 300);
  assert.equal(session.endedAt, now);
  assert.ok(!('rest' in session) && !('restReady' in session) && !('pausedAt' in session));
  assert.equal(session.exercises[0].sets.length, 1, '안 한 세트는 빠진다');
});
