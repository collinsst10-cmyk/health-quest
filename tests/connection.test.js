// 인터넷이 약한 곳에서 로그인·동기화가 멈추지 않는지 지키는 검사 (2026-12-22 점검)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.document = { hidden: false, addEventListener() {} };

/** user_items 표만 흉내 낸 서버. down이면 모든 요청이 실패한다 */
function fakeServer() {
  const srv = { down: false, rows: new Map(), busy: 0, maxBusy: 0 };
  const reply = async fn => {
    srv.maxBusy = Math.max(srv.maxBusy, ++srv.busy);
    await new Promise(r => setTimeout(r, 5));
    srv.busy--;
    return srv.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: fn(), error: null };
  };
  srv.client = { from: () => ({
    upsert: rows => reply(() => { rows.forEach(r => srv.rows.set(`${r.kind}/${r.item_id}`, { ...r, updated_at: new Date().toISOString() })); return null; }),
    select: () => {
      const q = { eq: () => q, order: () => q, range: () => q, gte: () => q, then: (ok, no) => reply(() => [...srv.rows.values()]).then(ok, no) };
      return q;
    },
  }) };
  return srv;
}

test('첫 동기화가 끊겨도 다시 시도하면 이 기기에만 있던 기록이 계정으로 올라간다', async t => {
  t.mock.method(console, 'warn', () => {});
  const { initState, body } = await import('../js/workout/state.js');
  const sync = await import('../js/sync/sync.js');
  initState(localStorage);
  body.add({ date: '2026-12-01', weight: 70 });
  sync.initAccountSync();
  const srv = fakeServer();
  srv.down = true;
  await sync.startAccountSync(srv.client, { id: 'u1' });
  assert.equal(sync.account.state, 'offline');
  assert.equal(srv.rows.size, 0);
  srv.down = false;
  await sync.syncNow();
  assert.equal(sync.account.state, 'ok');
  assert.ok([...srv.rows.keys()].some(k => k.startsWith('body/')), '예전에는 앱을 다시 켤 때까지 올라가지 않았다');
  assert.equal(sync.boundUid(), 'u1');

  srv.maxBusy = 0;
  await Promise.all([sync.syncNow(), sync.syncNow(), sync.syncNow()]);
  assert.equal(srv.maxBusy, 1, '여러 번 불려도 한 번에 하나씩');
  sync.stopAccountSync();
});

test('로그인 라이브러리는 바깥 주소가 아니라 앱 파일에서 불러온다', () => {
  for (const f of ['js/social/social.js', 'js/social/adminAuth.js']) {
    assert.match(read(f), /import\('\.\.\/vendor\/supabase\.js'\)/);
    assert.doesNotMatch(read(f), /https:\/\/cdn\./);
  }
  assert.match(read('js/vendor/supabase.js'), /createClient/);
});

test('로그인 갱신 실패(INITIAL_SESSION, 세션 없음)를 로그아웃으로 여기지 않는다', () => {
  assert.match(read('js/social/social.js'), /event !== 'INITIAL_SESSION'/);
});
