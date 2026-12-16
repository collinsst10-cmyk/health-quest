// 크루 모임(만나는 날 정하기) — 후보 만들기·투표 집계·보이는 순서·달력 표시·서버 SQL
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSlots, slotStats, goingIds, needsMyVote, sortMeetups, isActive, dday, timeLabel, whenParts, meetDays, MEET_MAX_SLOTS } from '../js/utils/meetup.js';

const src = readFileSync(new URL('../supabase/functions/rest-push/index.ts', import.meta.url), 'utf8');
const fn = await import('data:text/javascript,' + encodeURIComponent(src));

const NOW = +new Date(2026, 11, 16, 10, 0); // 12/16(수) 오전 10시 · 12/20은 일요일
const at = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString();

test('후보 = 고른 날 × 시간, 이른 순, 지난 시각은 빼고 4개까지', () => {
  const r = buildSlots(['2026-12-20', '2026-12-18'], ['19:00'], NOW);
  assert.equal(r.err, '');
  assert.deepEqual(r.slots, [at(18, 19), at(20, 19)]);
  assert.equal(buildSlots(['2026-12-16'], ['07:00'], NOW).err, '이미 지난 시간이에요');
  assert.deepEqual(buildSlots(['2026-12-16'], ['07:00', '19:00'], NOW).slots, [at(16, 19)], '오늘 지난 시간만 빠진다');
  assert.match(buildSlots(['2026-12-17', '2026-12-18', '2026-12-19'], ['18:00', '20:00'], NOW).err, /4개까지.*6개/);
  assert.equal(buildSlots([], ['19:00'], NOW).err, '날짜를 골라 주세요');
  assert.equal(buildSlots(['2026-12-17'], [], NOW).err, '시간을 골라 주세요');
  assert.equal(MEET_MAX_SLOTS, 4);
});

const poll = {
  id: 'm1', host: 'a', title: '하체 같이', fixed: null,
  slots: [at(18, 19), at(20, 19), at(21, 20)],
  crew_meetup_votes: [
    { user_id: 'a', slot: 0 }, { user_id: 'a', slot: 1 }, { user_id: 'a', slot: 2 },
    { user_id: 'b', slot: 1 }, { user_id: 'c', slot: 1 }, { user_id: 'c', slot: 0 },
  ],
};

test('후보별 사람 수와 가장 많은 후보', () => {
  const rows = slotStats(poll);
  assert.deepEqual(rows.map(r => r.n), [2, 3, 1]);
  assert.deepEqual(rows.map(r => r.best), [false, true, false]);
  assert.ok(rows[1].ids.has('b'));
  assert.equal(slotStats({ ...poll, slots: [at(18, 19)], crew_meetup_votes: [{ user_id: 'a', slot: 0 }] })[0].best, false, '후보 하나면 「가장 많아요」 없음');
});

test('확정하면 그 후보를 고른 사람이 참석자', () => {
  assert.deepEqual(goingIds(poll), []);
  assert.deepEqual(goingIds({ ...poll, fixed: 1 }).sort(), ['a', 'b', 'c']);
});

test('내가 아직 안 고른 투표가 먼저, 지난 모임은 3시간 뒤 사라진다', () => {
  assert.equal(needsMyVote(poll, 'd'), true);
  assert.equal(needsMyVote(poll, 'b'), false);
  assert.equal(needsMyVote(poll, 'a'), false, '올린 사람은 아님');
  assert.equal(needsMyVote({ ...poll, fixed: 1 }, 'd'), false, '확정된 모임은 투표 아님');
  const fixedSoon = { ...poll, id: 'm2', fixed: 0 };
  const old = { ...poll, id: 'm3', fixed: 0, slots: [at(15, 19)] };
  const list = sortMeetups([fixedSoon, old, poll], 'd', NOW);
  assert.deepEqual(list.map(m => m.id), ['m1', 'm2']);
  assert.equal(isActive({ fixed: 0, slots: [at(16, 8)] }, NOW), true, '2시간 지난 모임은 아직 보임');
  assert.equal(isActive({ fixed: 0, slots: [at(16, 6)] }, NOW), false);
});

test('날짜·시간 글자', () => {
  const now = new Date(NOW);
  assert.equal(dday(at(16, 20), now), '오늘');
  assert.equal(dday(at(17, 7), now), '내일');
  assert.equal(dday(at(20, 19), now), 'D-4');
  assert.equal(timeLabel('19:00'), '오후 7시');
  assert.equal(timeLabel('07:30'), '오전 7:30');
  assert.equal(timeLabel('12:00'), '낮 12시');
  const w = whenParts(at(20, 19));
  assert.deepEqual([w.date, w.dow, w.time, w.key, w.sun], ['12/20', '일', '오후 7:00', '2026-12-20', true]);
});

test('크루 달력에는 확정된 모임만 그 날짜에', () => {
  const map = meetDays([poll, { ...poll, id: 'm2', fixed: 1 }]);
  assert.deepEqual([...map.keys()], ['2026-12-20']);
  assert.equal(map.get('2026-12-20')[0].going.length, 3);
});

test('알림: 모임 알림은 누르면 모임 화면으로', () => {
  assert.deepEqual(fn.message({ kind: 'meet', title: '📅 모임 확정: 12/20(토) 오후 7:00', body: '하체 같이' }),
    { title: '📅 모임 확정: 12/20(토) 오후 7:00', body: '하체 같이', tag: 'zt-meet', url: '#/community?tab=meet' });
  const sw = readFileSync(new URL('../gym-worker.js', import.meta.url), 'utf8');
  assert.ok(sw.includes("data: { url: d.url || '' }") && sw.includes("type: 'open'"), '서비스워커가 갈 화면을 넘긴다');
});

test('서버 SQL: 쓰기는 함수로만, 올린 사람만 확정·취소, 만들기 제한, 받기 끔 존중', () => {
  const sql = readFileSync(new URL('../supabase/meetup.sql', import.meta.url), 'utf8');
  for (const s of [
    'revoke all on public.crew_meetups from anon, authenticated', 'revoke all on public.crew_meetup_votes from anon, authenticated',
    'grant select on public.crew_meetups to authenticated', 'cardinality(slots) between 1 and 4', "m.host <> me then raise exception",
    "host = auth.uid()", '>= 5 then', '>= 3 then', "interval '60 days'", 'crew_off', "'kind', 'meet'",
    'revoke all on function public.meetup_notify(text, text) from public, anon, authenticated', "p_slot <> m.fixed",
  ]) assert.ok(sql.includes(s), s);
});

test('시간 버튼: 아침·낮·저녁 줄, 「오후 7시 30분」 읽기', async () => {
  const { HOUR_ROWS, hourLabel } = await import('../js/utils/meetup.js');
  assert.deepEqual(HOUR_ROWS.map(r => r[0]), ['아침', '낮', '저녁']);
  assert.equal(HOUR_ROWS.flatMap(r => r[1]).length, 18);
  assert.equal(hourLabel(19), '오후 7시');
  assert.equal(hourLabel(19, true), '오후 7시 30분');
  assert.equal(hourLabel(12), '낮 12시');
  assert.equal(hourLabel(6), '오전 6시');
});
