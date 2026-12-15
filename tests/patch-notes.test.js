// 업데이트 소식(패치 노트) 규칙: 버전을 올리면 js/data/patchNotes.js 맨 위에 그 버전 소식이 있어야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_VERSION } from '../js/version.js';
import { PATCH_NOTES, compareVersion, unseenNotes, groupByDay } from '../js/data/patchNotes.js';

test('맨 위 소식이 지금 버전(APP_VERSION)이다 — 버전을 올렸으면 patchNotes.js 맨 위에 한 덩어리 추가', () => {
  assert.equal(PATCH_NOTES[0].v, APP_VERSION);
});

test('소식은 새 버전부터 차례로, 버전이 겹치지 않고, 날짜·제목·내용이 있다', () => {
  PATCH_NOTES.forEach((n, i) => {
    assert.match(n.v, /^\d+\.\d+\.\d+$/);
    assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(n.title && n.items.length && n.items.every(t => typeof t === 'string' && t.trim()), n.v);
    if (i) assert.ok(compareVersion(PATCH_NOTES[i - 1].v, n.v) > 0, `${PATCH_NOTES[i - 1].v} 다음에 ${n.v}`);
  });
});

test('버전 비교는 자리별 숫자로 (1.10.0 > 1.9.1)', () => {
  assert.ok(compareVersion('1.10.0', '1.9.1') > 0);
  assert.equal(compareVersion('1.2', '1.2.0'), 0);
  assert.ok(compareVersion('1.22.0', '1.22.1') < 0);
});

test('안 본 소식: 마지막으로 본 버전 다음부터 지금 버전까지', () => {
  const notes = [{ v: '1.3.0' }, { v: '1.2.1' }, { v: '1.2.0' }, { v: '1.1.0' }];
  assert.deepEqual(unseenNotes('1.2.0', '1.3.0', notes).map(n => n.v), ['1.3.0', '1.2.1']);
  assert.deepEqual(unseenNotes('1.3.0', '1.3.0', notes), []);
  // 처음(본 기록 없음)이면 지금 버전 소식만
  assert.deepEqual(unseenNotes(null, '1.3.0', notes).map(n => n.v), ['1.3.0']);
  // 아직 배포 전인 미래 버전 소식은 보이지 않는다
  assert.deepEqual(unseenNotes('1.1.0', '1.2.0', notes).map(n => n.v), ['1.2.0']);
});

test('같은 날 버전은 한 장으로 묶고, 주요(major)와 작은 개선을 나눈다', () => {
  const notes = [
    { v: '1.3.1', date: '2026-12-16', title: 'c' },
    { v: '1.3.0', date: '2026-12-16', title: 'b', major: true },
    { v: '1.2.0', date: '2026-12-15', title: 'a', major: true },
  ];
  const days = groupByDay(notes);
  assert.equal(days.length, 2);
  assert.equal(days[0].date, '2026-12-16');
  assert.equal(`${days[0].from}–${days[0].to}`, '1.3.0–1.3.1');
  assert.deepEqual(days[0].major.map(n => n.v), ['1.3.0']);
  assert.deepEqual(days[0].minor.map(n => n.v), ['1.3.1']);
});

test('소식은 짧게: 버전마다 항목 2줄 이하 (사용자 요청)', () => {
  PATCH_NOTES.forEach(n => assert.ok(n.items.length <= 2, `${n.v} 항목은 2줄 이하로`));
});
