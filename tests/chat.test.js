// 크루 채팅(카톡 단톡방처럼) — 말풍선 묶기·안 읽은 수·글 다듬기·서버 SQL·알림 문구
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatRows, mergeMessages, unreadCount, myUnread, cleanBody, timeLabel, dateLabel, CHAT_MAX, workoutCardText, isWorkoutCard, QUICK_PHRASES } from '../js/utils/chat.js';

const src = readFileSync(new URL('../supabase/functions/rest-push/index.ts', import.meta.url), 'utf8');
const fn = await import('data:text/javascript,' + encodeURIComponent(src));
const sql = readFileSync(new URL('../supabase/crew_chat.sql', import.meta.url), 'utf8');

const at = (d, h, mi = 0, s = 0) => new Date(2026, 11, d, h, mi, s).toISOString();
const msg = (id, user_id, iso, body = 'hi') => ({ id, user_id, body, deleted: false, created_at: iso });

test('같은 사람이 같은 분에 이어 보내면 한 묶음: 이름은 첫 줄, 시각은 마지막 줄', () => {
  const list = [msg(1, 'a', at(19, 9, 5, 1)), msg(2, 'a', at(19, 9, 5, 30)), msg(3, 'a', at(19, 9, 6)), msg(4, 'b', at(19, 9, 6, 10)), msg(5, 'me', at(19, 9, 6, 20))];
  const rows = chatRows(list, 'me').filter(r => r.type === 'msg');
  assert.deepEqual(rows.map(r => [r.id, r.first, r.last]), [[1, true, false], [2, false, true], [3, true, true], [4, true, true], [5, true, true]]);
  assert.equal(rows[4].mine, true);
  assert.equal(rows[0].mine, false);
});

test('날짜가 바뀌면 구분선', () => {
  const rows = chatRows([msg(1, 'a', at(18, 23, 59)), msg(2, 'a', at(19, 0, 0))], 'me');
  assert.deepEqual(rows.map(r => r.type), ['date', 'msg', 'date', 'msg']);
  assert.equal(rows[2].label, '2026년 12월 19일 토요일');
  assert.equal(rows[3].first, true, '날이 바뀌면 다시 이름이 보인다');
});

test('안 읽은 사람 수: 보낸 사람 빼고 last_read가 모자란 사람', () => {
  const reads = new Map([['a', 10], ['b', 4], ['me', 3]]);
  const ids = ['a', 'b', 'c', 'me'];
  assert.equal(unreadCount(msg(5, 'a', at(19, 9)), ids, reads), 3, 'b·c·me');
  assert.equal(unreadCount(msg(4, 'a', at(19, 9)), ids, reads), 2, 'c·me');
  const rows = chatRows([{ ...msg(9e15 + 1, 'me', at(19, 9)), pending: true }], 'me', ids, reads);
  assert.equal(rows[1].unread, 0, '보내는 중인 메시지엔 숫자 없음');
});

test('내가 안 읽은 수: 내 글·지운 글 빼고', () => {
  const list = [msg(1, 'a', at(19, 9)), msg(2, 'me', at(19, 9)), msg(3, 'b', at(19, 9)), { ...msg(4, 'b', at(19, 9)), deleted: true }];
  assert.equal(myUnread(list, 'me', 0), 2);
  assert.equal(myUnread(list, 'me', 1), 1);
  assert.equal(myUnread(list, 'me', undefined), 2);
});

test('합치기: 중복 없이 번호 순, 같은 번호는 새 값(지움)으로', () => {
  const r = mergeMessages([msg(3, 'a', at(19, 9)), msg(1, 'a', at(19, 9))], [msg(2, 'b', at(19, 9)), { id: 3, deleted: true, body: '-' }]);
  assert.deepEqual(r.map(x => x.id), [1, 2, 3]);
  assert.equal(r[2].deleted, true);
  assert.equal(r[2].user_id, 'a', '지움 표시만 와도 보낸 사람은 남는다');
});

test('보낼 글 다듬기', () => {
  assert.equal(cleanBody('  안녕 \r\n\r\n\r\n\r\n하세요  '), '안녕 \n\n하세요');
  assert.equal(cleanBody('   \n '), '');
  assert.equal(cleanBody('가'.repeat(600)).length, CHAT_MAX);
});

test('시각 표시', () => {
  assert.equal(timeLabel(at(19, 0, 5)), '오전 12:05');
  assert.equal(timeLabel(at(19, 15, 30)), '오후 3:30');
  assert.equal(dateLabel(at(21, 8)), '2026년 12월 21일 월요일');
});

test('채팅 알림: 같은 이름표라 하나로 바뀌고, 누르면 크루 → 채팅', () => {
  const m = fn.message({ kind: 'chat', title: '💬 크루 채팅', body: '민수: 오늘 몇 시에 와요?' });
  assert.equal(m.tag, 'zt-chat');
  assert.equal(m.url, '#/community?tab=chat');
  assert.equal(m.body, '민수: 오늘 몇 시에 와요?');
});

test('서버 SQL: 쓰기는 함수로만, 실시간 등록, 보내기 제한, 알림 조절', () => {
  assert.match(sql, /revoke all on public\.crew_chat from anon, authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*crew_chat/);
  assert.match(sql, /alter publication supabase_realtime add table public\.crew_chat;/);
  assert.match(sql, /alter publication supabase_realtime add table public\.crew_chat_reads;/);
  assert.match(sql, /between 1 and 500/);
  assert.match(sql, /interval '10 seconds'\) >= 8/);
  assert.match(sql, /'kind', 'chat'/);
  assert.match(sql, /chat_off/);
  assert.match(sql, /interval '5 minutes'/, '안 읽은 채로는 5분에 한 번만 알림');
  assert.match(sql, /revoke all on function public\.chat_notify\(text, text\) from public, anon, authenticated/);
  assert.match(sql, /update public\.crew_chat set deleted = true, body = '-' where id = p_id and user_id = auth\.uid\(\)/, '지우기는 내 글만');
});

test('운동 인증 카드: 날짜·부위·숫자·신기록 줄, 첫 줄로 카드인지 안다', () => {
  const t = workoutCardText({ date: '2026-12-19', parts: ['가슴', '삼두'], durationSec: 3900, exercises: 6, sets: 18, volume: 6240.4, prs: ['벤치프레스 신기록', '딥스 신기록', '플라이 신기록'] });
  assert.equal(t, '🏋️ 운동 인증 · 12/19(토)\n가슴 · 삼두\n1시간 5분 · 6종목 · 18세트 · 6,240kg\n🏆 벤치프레스 신기록, 딥스 신기록 외 1개');
  assert.ok(isWorkoutCard(t));
  assert.ok(!isWorkoutCard('운동 인증 해요'));
  assert.equal(workoutCardText({ date: '2026-12-21', parts: [], durationSec: 2700 }), '🏋️ 운동 인증 · 12/21(월)\n운동 완료\n45분');
  assert.ok(QUICK_PHRASES.every(q => q.length <= CHAT_MAX));
});
