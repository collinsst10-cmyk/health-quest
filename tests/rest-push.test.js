import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createECDH, createDecipheriv, hkdfSync, createVerify, randomBytes } from 'node:crypto';
import { restPushTarget, restPushLabel } from '../js/workout/restPush.js';

// Edge Function(Deno용 .ts지만 타입 없는 JS) 그대로 불러와 시험
const src = readFileSync(new URL('../supabase/functions/rest-push/index.ts', import.meta.url), 'utf8');
const fn = await import('data:text/javascript,' + encodeURIComponent(src));

test('휴식 알림 예약 시각: 진행 중인 휴식만, 일시정지·끝남·곧 끝남은 취소', () => {
  const now = 1_000_000;
  const rest = { startedAt: now, endsAt: now + 90_000, total: 90, pausedLeft: null };
  assert.equal(restPushTarget({ rest }, now), now + 90_000);
  assert.equal(restPushTarget({ rest: null }, now), null);
  assert.equal(restPushTarget(null, now), null);
  assert.equal(restPushTarget({ rest: { ...rest, pausedLeft: 30_000 } }, now), null, '휴식 일시정지');
  assert.equal(restPushTarget({ rest, pausedAt: now }, now), null, '운동 일시정지');
  assert.equal(restPushTarget({ rest: { ...rest, alerted: true } }, now), null, '이미 알림');
  assert.equal(restPushTarget({ rest: { ...rest, endsAt: now + 500 } }, now), null, '1초 안에 끝남 → 기기가 알린다');
});

test('푸시 내용 암호화(aes128gcm): 받는 기기 키로 풀면 원래 내용', async () => {
  // 브라우저 쪽 구독 키 흉내
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const authSecret = randomBytes(16);
  const sub = { p256dh: ua.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') };
  const body = Buffer.from(await fn.encrypt(JSON.stringify({ title: '휴식 끝' }), sub));

  const salt = body.subarray(0, 16);
  assert.equal(body.readUInt32BE(16), 4096);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const cipher = body.subarray(21 + idlen);
  const shared = ua.computeSecret(asPublic);
  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, '마지막 레코드 표시');
  assert.deepEqual(JSON.parse(plain.subarray(0, -1).toString()), { title: '휴식 끝' });
});

test('VAPID 서명: 푸시 서버 주소 기준 aud, 공개 키로 검증됨', async () => {
  const k = createECDH('prime256v1'); k.generateKeys();
  const vapid = { publicKey: k.getPublicKey().toString('base64url'), privateKey: k.getPrivateKey().toString('base64url'), subject: 'https://example.com/' };
  const header = await fn.vapidAuth('https://web.push.apple.com/abc', vapid, 1_700_000_000_000);
  const [, jwt, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, vapid.publicKey);
  const [h, b, s] = jwt.split('.');
  const claims = JSON.parse(Buffer.from(b, 'base64url'));
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, 'https://example.com/');
  const pub = k.getPublicKey();
  const jwk = { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') };
  const ok = createVerify('sha256').update(`${h}.${b}`).verify({ key: jwk, format: 'jwk', dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
  assert.ok(ok);
});

test('보내기: 헤더와 상태 코드', async () => {
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const k = createECDH('prime256v1'); k.generateKeys();
  const vapid = { publicKey: k.getPublicKey().toString('base64url'), privateKey: k.getPrivateKey().toString('base64url'), subject: 'mailto:a@b.c' };
  let seen;
  const status = await fn.sendPush({ endpoint: 'https://fcm.googleapis.com/x', p256dh: ua.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') },
    { title: 't' }, vapid, async (url, init) => { seen = { url, init }; return { status: 201 }; });
  assert.equal(status, 201);
  assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(seen.init.headers.Urgency, 'high');
  assert.match(seen.init.headers.Authorization, /^vapid t=/);
});

test('함수 호출 확인: 앱 공개 키의 짝인 비공개 키만 통과', async () => {
  const k = createECDH('prime256v1'); k.generateKeys();
  const other = createECDH('prime256v1'); other.generateKeys();
  const pub = k.getPublicKey().toString('base64url');
  assert.equal(await fn.keyMatches(k.getPrivateKey().toString('base64url'), pub), true);
  assert.equal(await fn.keyMatches(other.getPrivateKey().toString('base64url'), pub), false);
  assert.equal(await fn.keyMatches('', pub), false);
});

test('알림 문구: 다음에 할 세트·운동, 늦어지면 다시 알림', () => {
  const sets = (...done) => done.map((d, i) => ({ id: 's' + i, kind: 'N', done: d }));
  const active = { rest: { weId: 'a' }, exercises: [
    { id: 'a', name: '벤치프레스', sets: sets(true, true, false) },
    { id: 'b', name: '스쿼트', sets: sets(false) },
  ] };
  assert.equal(restPushLabel(active), '벤치프레스 3세트 차례');
  active.exercises[0].sets[2].done = true;
  assert.equal(restPushLabel(active), '스쿼트 시작할 차례');
  active.exercises[1].sets[0].done = true;
  assert.equal(restPushLabel(active), null);
  assert.deepEqual(fn.message({ n: 0, label: '벤치프레스 3세트 차례', at: 5 }), { title: '⏰ 휴식 끝! 다음 세트 GO', body: '벤치프레스 3세트 차례 · 지금 시작하세요', tag: 'zt-rest', at: 5 });
  const late = fn.message({ n: 2 });
  assert.equal(late.title, '⏰ 휴식 끝난 지 40초');
  assert.equal(late.tag, 'zt-rest-2');
});
