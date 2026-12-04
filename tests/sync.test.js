import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, diffSnap, rowFor, applyRows, localOnly, itemData } from '../js/sync/items.js';

const s1 = { id: 'a', date: '2026-12-01', startedAt: 1, exercises: [] };
const s2 = { id: 'b', date: '2026-12-02', startedAt: 2, exercises: [] };

test('바뀐 항목만 올릴 목록에 들어간다', () => {
  const before = snapshot('sessions', [s1, s2]);
  const edited = { ...s2, exercises: [{ id: 'x' }] };
  const s3 = { id: 'c', startedAt: 3, exercises: [] };
  const { up, del } = diffSnap(before, snapshot('sessions', [s1, edited, s3]));
  assert.deepEqual(up.sort(), ['b', 'c']);
  assert.deepEqual(del, []);
  const gone = diffSnap(snapshot('sessions', [s1, s2]), snapshot('sessions', [s2]));
  assert.deepEqual(gone, { up: [], del: ['a'] });
});

test('새 객체라도 내용이 같으면 변경으로 보지 않는다', () => {
  const { up } = diffSnap(snapshot('sessions', [s1]), snapshot('sessions', [structuredClone(s1)]));
  assert.deepEqual(up, []);
});

test('즐겨찾기·휴식일은 값 자체가 id', () => {
  const { up, del } = diffSnap(snapshot('restDays', ['2026-12-01']), snapshot('restDays', ['2026-12-03']));
  assert.deepEqual(up, ['2026-12-03']);
  assert.deepEqual(del, ['2026-12-01']);
  assert.deepEqual(rowFor('restDays', '2026-12-01', ['2026-12-03']), { kind: 'restDays', item_id: '2026-12-01', data: null, deleted: true });
});

test('설정은 기기별 알림 권한을 빼고 올리고, 받을 때는 기기 값을 유지', () => {
  assert.equal('notify' in itemData('settings', { theme: 'dark', notify: true }), false);
  const next = applyRows('settings', { theme: 'dark', notify: true }, [{ kind: 'settings', item_id: 'main', data: { theme: 'light', restDefault: 120 } }], { defaults: { unit: 'kg' } });
  assert.deepEqual(next, { unit: 'kg', theme: 'light', restDefault: 120, notify: true });
});

test('서버에서 받은 항목을 합치고, 지운 항목은 빼고, 날짜순으로 정렬', () => {
  const remote = [
    { kind: 'sessions', item_id: 'c', data: { id: 'c', startedAt: 0 }, deleted: false },
    { kind: 'sessions', item_id: 'a', data: null, deleted: true },
    { kind: 'routines', item_id: 'r', data: { id: 'r' }, deleted: false },
  ];
  assert.deepEqual(applyRows('sessions', [s1, s2], remote).map(x => x.id), ['c', 'b']);
});

test('이 기기에서 아직 올리지 않은 항목은 서버 내용으로 덮어쓰지 않는다', () => {
  const remote = [{ kind: 'sessions', item_id: 'a', data: { id: 'a', startedAt: 1, name: '서버' }, deleted: false }];
  const out = applyRows('sessions', [{ ...s1, name: '로컬' }], remote, { skip: id => id === 'a' });
  assert.equal(out[0].name, '로컬');
});

test('받을 것이 없으면 같은 배열을 그대로 돌려준다 (불필요한 저장 방지)', () => {
  const list = [s1];
  assert.equal(applyRows('sessions', list, [{ kind: 'body', item_id: 'z', data: {}, deleted: false }]), list);
});

test('처음 연결할 때 이 기기에만 있는 기록을 찾는다', () => {
  assert.deepEqual(localOnly('sessions', [s1, s2], new Set(['a'])), ['b']);
  assert.deepEqual(localOnly('profile', { nickname: '나' }, new Set(['main'])), []);
  assert.deepEqual(localOnly('profile', { nickname: '나' }, new Set()), ['main']);
});
