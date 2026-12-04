import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postFromSession, postStats, checkinsFrom, diffCheckins, weekDays, statsChanged } from '../js/social/payload.js';

let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, sec: null, km: null, done: true, ...extra });
const we = (name, track, sets, extra = {}) => ({ id: `w${++n}`, exId: name, name, part: '가슴', type: 'weight', track, rest: 90, sets, ...extra });
const session = (date, exercises, extra = {}) => ({ id: `ss${++n}`, name: '상체', date, startedAt: Date.parse(`${date}T18:00:00`), durationSec: 3000, exercises, status: 'done', note: '세트 메모', ...extra });

test('피드 게시물: 완료 세트만 요약하고 웜업은 대표 세트에서 제외', () => {
  const s = session('2026-12-01', [
    we('벤치프레스', 'wr', [set(40, 10, { kind: 'W' }), set(60, 8), set(65, 5), set(70, 3, { done: false })]),
    we('러닝', 'cardio', [set(null, null, { sec: 1200, km: 3 })], { part: '전신', type: 'cardio' }),
    we('플랭크', 'hold', [set(null, null, { done: false, sec: 60 })]),
  ]);
  const p = postFromSession(s, { prEvents: [{ sessionId: s.id, name: '벤치프레스', kind: 'kg', value: 65 }, { sessionId: 'other', name: 'x', kind: 'kg', value: 1 }], visibility: 'public' });
  assert.equal(p.set_count, 4);
  assert.equal(p.exercise_count, 2, '완료 세트가 없는 종목은 빠진다');
  assert.equal(p.volume_kg, 40 * 10 + 60 * 8 + 65 * 5, '볼륨은 웨이트 종목만');
  assert.equal(p.cardio_km, 3);
  assert.deepEqual(p.exercises[0].best, { kg: 65, reps: 5 });
  assert.deepEqual(p.exercises[1].best, { sec: 1200, km: 3 });
  assert.deepEqual(p.prs, [{ name: '벤치프레스', kind: 'kg', value: 65 }], '다른 세션의 PR은 넣지 않는다');
  assert.equal(p.note, null, '세션 메모는 사용자가 넣을 때만 공유');
  assert.equal(p.visibility, 'public');
  assert.ok(!JSON.stringify(p).includes('"id":"s'), '세트 원본 id는 보내지 않는다');
});

test('기록을 고치면 게시물 통계가 달라진 것으로 판단', () => {
  const s = session('2026-12-01', [we('스쿼트', 'wr', [set(100, 5), set(100, 5)])]);
  const row = JSON.parse(JSON.stringify(postStats(s, [])));
  row.volume_kg = String(row.volume_kg); // 서버 numeric은 문자열로 올 수 있다
  assert.equal(statsChanged(row, postStats(s, [])), false);
  s.exercises[0].sets[1].done = false;
  assert.equal(statsChanged(row, postStats(s, [])), true);
});

test('체크인: 완료 세션 날짜만, 바뀐 것만 추가·삭제', () => {
  const a = session('2026-11-28', []), b = session('2026-12-01', []), c = session('2026-12-02', [], { status: 'active' });
  const local = checkinsFrom([a, b, c], '2026-11-30');
  assert.deepEqual(local, [{ session_id: b.id, workout_date: '2026-12-01' }]);
  const remote = [{ session_id: b.id, workout_date: '2026-11-30' }, { session_id: 'gone', workout_date: '2026-12-01' }];
  const { add, remove } = diffCheckins(local, remote);
  assert.deepEqual(add, local, '날짜가 바뀐 세션은 다시 넣는다');
  assert.deepEqual(remove, ['gone'], '로컬에 없는 세션만 지운다(날짜가 바뀐 것은 고쳐 올림)');
});

test('크루 요약: 운동 요약을 함께 올리고, 서버 키 순서가 달라도 같으면 다시 올리지 않는다', () => {
  const s = session('2026-12-01', [we('스쿼트', 'wr', [set(100, 5), set(100, 5)])]);
  const local = checkinsFrom([s], '2026-11-30', true);
  assert.equal(local[0].summary.volume_kg, 1000);
  assert.equal(local[0].summary.exercises[0].name, '스쿼트');
  assert.equal('note' in local[0].summary, false);
  const flip = o => (Array.isArray(o) ? o.map(flip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, flip(v)])) : o);
  const remote = [{ session_id: s.id, workout_date: '2026-12-01', summary: flip(JSON.parse(JSON.stringify(local[0].summary))) }];
  assert.deepEqual(diffCheckins(local, remote).add, []);
  remote[0].summary = {};
  assert.equal(diffCheckins(local, remote).add.length, 1, '요약이 비어 있으면(숨김을 푼 뒤 등) 다시 올린다');
});

test('주간 운동일: 하루 여러 번은 1일, 사용자·기간별', () => {
  const ck = [
    { user_id: 'u', workout_date: '2026-11-30' }, { user_id: 'u', workout_date: '2026-11-30' },
    { user_id: 'u', workout_date: '2026-12-03' }, { user_id: 'u', workout_date: '2026-12-08' },
    { user_id: 'v', workout_date: '2026-12-01' },
  ];
  assert.equal(weekDays(ck, 'u', '2026-11-30', '2026-12-06'), 2);
  assert.equal(weekDays(ck, 'v', '2026-11-30', '2026-12-06'), 1);
});
