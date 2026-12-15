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

test('크루 달력: 날짜 시트는 시작 시각 순으로 각자 시작 시각·시간·세트·무게를 보여 준다', async () => {
  const { dayList } = await import('../js/views/crewCalendar.js');
  const m = (id, nickname) => ({ id, nickname });
  const days = new Map([['2026-12-15', [
    { m: m('u1', '김준호'), rows: [{ summary: { title: '등 운동', start: '19:05', duration_sec: 3600, set_count: 13, volume_kg: 3742 } }] },
    { m: m('u2', '신상윤'), rows: [{ summary: { title: '분할-상체', start: '06:40', duration_sec: 4980, set_count: 21 } }] },
    { m: m('u3', '옛기록'), rows: [{ summary: { title: '하체' } }] },
  ]]]);
  const rw = { kings: ['u2'], fire: new Set(), weekOf: () => '' };
  const html = dayList('2026-12-15', { days, rw, ava: p => `<i>${p.nickname}</i>`, me: 'u1', loaded: true }, '2026-12-15');
  assert.match(html, /오전 6:40/);
  assert.match(html, /오후 7:05/);
  assert.match(html, /<b>13<\/b>세트/);
  assert.ok(html.indexOf('신상윤') < html.indexOf('김준호'), '이른 시각이 먼저');
  assert.ok(html.indexOf('김준호') < html.indexOf('옛기록'), '시각 없는 옛 기록은 맨 뒤');
  assert.match(html, /꾸준왕/);
  assert.match(dayList('2026-12-16', { days, rw, ava: () => '', me: 'u1', loaded: true }, '2026-12-15'), /아직 오지 않은 날/);
});

test('크루 요약에 시작 시각(HH:MM)이 실리고, 지난 기록 추가(manual)에는 없다', async () => {
  const { summaryOf } = await import('../js/social/payload.js');
  const s = { id: 'a', date: '2026-12-15', name: '등 운동', startedAt: new Date(2026, 11, 15, 7, 5).getTime(), endedAt: new Date(2026, 11, 15, 8, 0).getTime(), durationSec: 3300, status: 'done', source: 'free', exercises: [] };
  assert.equal(summaryOf(s).start, '07:05');
  assert.equal(summaryOf({ ...s, source: 'manual' }).start, undefined);
});

test('운동 끝 축하: 이번 주 몇 번째인지, 목표를 막 채웠는지, 이정표', async () => {
  const { resultWins } = await import('../js/views/training.js');
  const mk = (date, id = 's' + date) => ({ id, date, name: '운동', startedAt: Date.parse(date + 'T08:00:00'), endedAt: Date.parse(date + 'T09:00:00'), status: 'done', source: 'free', exercises: [] });
  const sessions = ['2026-12-10', '2026-12-12', '2026-12-15'].map(d => mk(d));
  const st = { sessions, settings: { weeklyGoal: 3 } };
  const r = resultWins(st, sessions[2]);
  assert.equal(r.week, 3);
  assert.equal(r.before, 2);
  assert.equal(r.goalHit, true);
  // 같은 날 두 번째 운동은 「막 달성」이 아니다
  const again = { ...mk('2026-12-15', 'x2'), startedAt: Date.parse('2026-12-15T18:00:00'), endedAt: Date.parse('2026-12-15T19:00:00') };
  const r2 = resultWins({ ...st, sessions: [...sessions, again] }, again);
  assert.equal(r2.goalHit, false);
  assert.equal(r2.before, 3);
  // 운동한 날 5일째 → 이정표
  const five = ['2026-12-01', '2026-12-03', '2026-12-10', '2026-12-12', '2026-12-15'].map(d => mk(d));
  assert.equal(resultWins({ sessions: five, settings: { weeklyGoal: 3 } }, five[4]).milestone, 5);
});

test('크루 달력: 보이는 멤버 모두 운동한 날은 전원 출석, 날짜 시트는 오늘·어제 남에게만 박수 버튼', async () => {
  const { dayList } = await import('../js/views/crewCalendar.js');
  const m = (id, nickname) => ({ id, nickname });
  const days = new Map([['2026-12-15', [
    { m: m('u1', '나'), rows: [{ summary: { start: '07:00' } }] },
    { m: m('u2', '친구'), rows: [{ summary: { start: '08:00' } }] },
  ]], ['2026-12-10', [{ m: m('u2', '친구'), rows: [{ summary: {} }] }]]]);
  const rw = { kings: [], fire: new Set(), weekOf: () => '' };
  const ctx = { days, rw, ava: () => '', me: 'u1', loaded: true };
  const today = dayList('2026-12-15', ctx, '2026-12-15');
  assert.equal((today.match(/data-action="cheer"/g) || []).length, 1, '나에게는 박수 버튼이 없다');
  assert.match(today, /data-id="u2"/);
  assert.doesNotMatch(dayList('2026-12-10', ctx, '2026-12-15'), /data-action="cheer"/, '지난 날에는 박수 없음');
});
