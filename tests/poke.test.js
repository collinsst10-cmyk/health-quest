import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pokeText, pokeReason, POKE_MAX, POKE_PRESETS, crewPushFail } from '../js/views/poke.js';
import { withTimeout } from '../js/workout/restPush.js';

const src = readFileSync(new URL('../supabase/functions/rest-push/index.ts', import.meta.url), 'utf8');
const fn = await import('data:text/javascript,' + encodeURIComponent(src));

test('콕 찌르기 한마디: 비면 기본 문구, 공백 정리, 40자까지', () => {
  assert.equal(pokeText(''), '운동하러 가자!');
  assert.equal(pokeText('   '), POKE_PRESETS[0]);
  assert.equal(pokeText('  오늘\n  하체   가자 '), '오늘 하체 가자');
  assert.equal([...pokeText('가'.repeat(60))].length, POKE_MAX);
  assert.equal([...pokeText('🔥'.repeat(50))].length, POKE_MAX, '이모지도 한 글자로 센다');
});

test('보낼 수 없는 까닭을 사람이 읽는 말로', () => {
  assert.equal(pokeReason(null, '민수'), null);
  assert.match(pokeReason('no_device', '민수'), /민수님은 아직 알림을 켜지 않아/);
  assert.match(pokeReason('off', '민수'), /꺼 두었어요/);
  assert.match(pokeReason('limit', '민수'), /3번 다 보냈어요/);
  assert.match(pokeReason('wait'), /1분 뒤/);
  assert.ok(pokeReason('???'));
});

test('서버 알림 내용: 콕·박수는 실려 온 제목·한마디, 종류마다 tag', () => {
  assert.deepEqual(fn.message({ kind: 'poke', title: '👉 콜린스님이 콕 찔렀어요', body: '운동하러 가자!' }),
    { title: '👉 콜린스님이 콕 찔렀어요', body: '운동하러 가자!', tag: 'zt-poke' });
  assert.equal(fn.message({ kind: 'cheer', title: '👏 박수', body: 'x'.repeat(100) }).body.length, 60);
  assert.equal(fn.message({ kind: 'cheer', title: 't', body: 'b' }).tag, 'zt-cheer');
  assert.equal(fn.message({ n: 0, label: '스쿼트 2세트 차례', at: 1 }).tag, 'zt-rest', '휴식 알림은 그대로');
});

test('서버 SQL: 같은 크루만·하루 횟수·글자 수·받기 끔·기기 없음을 막는다', () => {
  const sql = readFileSync(new URL('../supabase/poke.sql', import.meta.url), 'utf8');
  for (const s of ["when 'poke' then 3", "when 'cheer' then 10", 'sent_all >= 30', "interval '1 minute'", ', 40)', "why := 'off'", "why := 'no_device'", "why := 'self'", 'security definer', 'revoke all on public.crew_pushes from anon, authenticated'])
    assert.ok(sql.includes(s), s);
});

test('크루 알림 켜기: 멈추면 시간 제한으로 실패하고, 까닭마다 안내가 다르다', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'subscribe'), e => e.code === 'subscribe');
  assert.equal(await withTimeout(Promise.resolve(7), 20, 'x'), 7);
  assert.match(crewPushFail('perm-wait', true), /삼성 인터넷 설정/);
  assert.match(crewPushFail('denied'), /막혀/);
  assert.match(crewPushFail('subscribe'), /다시 열고/);
  assert.ok(crewPushFail(undefined));
});
