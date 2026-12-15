// 나의 현황 꾸준함: 첫 운동 전 주는 평균에서 빠진다 (쓰기 시작한 지 얼마 안 된 사람이 「주 0.3회」로 나오던 문제)
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/views/status.js';
import { consistencyReport } from '../js/analysis/insights.js';

const sess = date => ({ id: date, date, startedAt: Date.parse(date), status: 'done', durationSec: 3600, exercises: [] });
const st = dates => ({ sessions: dates.map(sess), settings: { weeklyGoal: 3, unit: 'kg' }, body: [] });

test('나의 현황: 첫 운동 전 주는 「시작 전」, 평균은 그 뒤 주만', () => {
  const a = analyze(st(['2026-12-08', '2026-12-10', '2026-12-15']), '2026-12-15');
  assert.deepEqual(a.weeks.map(w => w.pre), [true, true, false, false]);
  assert.equal(a.avg, 1); // 12/2–8 주 1회만
  assert.match(a.notes[0].text, /지난주 <b>주 1회<\/b>/);
  assert.match(a.notes[0].text, /최근 7일은 <b>2회<\/b>/);
});

test('나의 현황: 오래 써 온 사람은 쉰 주도 평균에 들어간다', () => {
  const a = analyze(st(['2026-10-01', '2026-12-08', '2026-12-15']), '2026-12-15');
  assert.ok(a.weeks.every(w => !w.pre));
  assert.equal(Math.round(a.avg * 10) / 10, 0.3);
});

test('분석 엔진 꾸준함: 시작 전 주는 평균·달성률에서 뺀다', () => {
  const rows = ['2026-12-03', '2026-12-05', '2026-12-07', '2026-12-10'].map(day => ({ day }));
  const c = consistencyReport(rows, '2026-12-15', 3);
  assert.equal(c.weeks, 2);
  assert.equal(c.metRate, 0.5);
});

test('나의 현황 성취: 연속 달성 주·누적 일·기록 갱신 날', async () => {
  const { achievements, monthGrid } = await import('../js/views/status.js');
  const set = (kg, reps) => ({ kind: 'N', kg, reps, done: true });
  const s = (date, kg) => ({ id: date, date, startedAt: Date.parse(date), status: 'done', durationSec: 3600,
    exercises: [{ exId: 'row', name: '로우', part: '등', track: 'wr', sets: [set(kg, 10)] }] });
  const days = ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-09', '2026-12-11', '2026-12-13'];
  const st = { sessions: days.map((d, i) => s(d, 50 + (i === 4 ? 10 : 0))), settings: { weeklyGoal: 3 }, body: [] };
  const ac = achievements(st, '2026-12-14');
  assert.equal(ac.total, 6);
  assert.equal(ac.week, 3);
  assert.equal(ac.streak, 2);
  assert.deepEqual([...ac.prs.keys()], ['2026-12-11']);
  assert.equal(ac.next, 10);
  const g = monthGrid('2026-12', ac.has, ac.prs, 3, '2026-12-14');
  assert.equal(g.days, 6);
  assert.equal(g.prs, 1);
  assert.equal(g.rows[0].days[0].k, '2026-11-30'); // 월요일 시작
  assert.equal(g.metWeeks, 2);
});

test('크루 달력 보상: 주 3일이면 불꽃, 이달 최다(4일 이상)는 꾸준왕', async () => {
  const { crewRewards } = await import('../js/utils/crewCal.js');
  const A = { m: { id: 'a' } }, B = { m: { id: 'b' } };
  const days = new Map([['2026-12-01', [A]], ['2026-12-02', [A, B]], ['2026-12-03', [A]], ['2026-12-09', [A]], ['2026-12-10', [B]]]);
  const r = crewRewards(days, '2026-12');
  assert.ok(r.fire.has('a|2026-11-30'));
  assert.ok(!r.fire.has('b|2026-11-30'));
  assert.deepEqual(r.kings, ['a']);
  assert.equal(r.kingDays, 4);
});

test('실수로 끝낸 운동 이어하기: 12시간 안이면 다시 진행 중, 끝낸 뒤 시간은 빼고', async () => {
  const { initState, getState, workout, sessionActions: A, canReopen, elapsedSec } = await import('../js/workout/state.js');
  const mem = new Map();
  initState({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) });
  workout.start({ exIds: ['bench-press'] });
  const we = getState().active.exercises[0];
  A.toggleDone('active', we.id, we.sets[0].id, { kg: 60, reps: 8 });
  const done = workout.finish().session;
  assert.ok(canReopen(getState().sessions.find(x => x.id === done.id)));
  const real = Date.now;
  Date.now = () => real() + 30 * 60 * 1000; // 30분 뒤 이어하기
  try {
    const r = workout.reopen(done.id);
    assert.ok(r.ok);
    assert.equal(getState().active.id, done.id);
    assert.ok(!getState().sessions.some(x => x.id === done.id));
    assert.ok(elapsedSec(getState().active) < done.durationSec + 5, '끝낸 뒤 30분은 운동 시간에 안 들어감');
    assert.equal(workout.reopen(done.id).ok, false);
  } finally { Date.now = real; }
});
