// 휴식 끝 알림·콕 찌르기 보내기 (Supabase Edge Function: rest-push)
// 데이터베이스의 cron(5초마다, supabase/rest_push.sql)이 곧 휴식이 끝나는 기기 목록을 넘겨 주면,
// 정확한 끝 시각까지 기다렸다가 그 기기로 Web Push를 보낸다. 화면이 꺼져 있어도 휴대폰이 알림을 띄운다.
// 외부 라이브러리 없이 표준 WebCrypto만 쓴다 (VAPID 서명: RFC 8292, 내용 암호화 aes128gcm: RFC 8291).
//
// 배포할 때 「Verify JWT」는 끈다 — 대신 요청에 실린 VAPID 비공개 키가 맞는지로 cron만 부를 수 있게 막는다.

const enc = new TextEncoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};

/** VAPID 서명 헤더 (Authorization: vapid t=…, k=…) */
export async function vapidAuth(endpoint, { publicKey, privateKey, subject }, now = Date.now()) {
  const pub = unb64u(publicKey);
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', d: privateKey, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${publicKey}`;
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** 받는 기기만 풀 수 있게 알림 내용을 암호화 (aes128gcm) */
export async function encrypt(payload, { p256dh, auth }) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(enc.encode(payload), new Uint8Array([2])); // 마지막 레코드 표시
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
  const rs = new Uint8Array([0, 0, 16, 0]); // 레코드 크기 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/** 한 기기로 알림 하나 보내기. 응답 상태 코드를 돌려준다 (404·410 = 지워진 구독) */
export async function sendPush(sub, data, vapid, fetchFn = fetch, ttl = 120) {
  const res = await fetchFn(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuth(sub.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl), // 휴식 알림은 2분 안에 못 전하면 버린다 (늦으면 의미 없음). 콕 찌르기는 6시간
      Urgency: 'high',
    },
    body: await encrypt(JSON.stringify(data), sub),
  });
  return res.status;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 알림 내용: n=0 끝났을 때, n=1·2 20초·40초 지나도 앱을 안 열었을 때 (앱을 열면 남은 알림은 취소된다) */
export function message({ n = 0, label = null, at = 0, kind = '', title = '', body = '' }) {
  // 크루 알림(콕 찌르기 poke · 박수 cheer, supabase/poke.sql send_crew_push): 제목·한마디가 실려 온다. 종류마다 같은 tag라 여러 번 와도 하나로 바뀌며 다시 울린다
  if (kind === 'poke' || kind === 'cheer') return { title: String(title).slice(0, 60) || '크루 알림', body: String(body).slice(0, 60), tag: `zt-${kind}` };
  // 크루 모임(supabase/meetup.sql): 누르면 크루 → 모임 화면이 열린다
  if (kind === 'meet') return { title: String(title).slice(0, 60) || '📅 크루 모임', body: String(body).slice(0, 60), tag: 'zt-meet', url: '#/community?tab=meet' };
  // 크루 채팅(supabase/crew_chat.sql): 같은 tag라 여러 개 와도 하나로 바뀐다. 누르면 크루 → 채팅
  if (kind === 'chat') return { title: String(title).slice(0, 60) || '💬 크루 채팅', body: String(body).slice(0, 60), tag: 'zt-chat', url: '#/community?tab=chat' };
  n = Number(n) || 0;
  const what = label || '다음 세트';
  if (n === 0) return { title: '⏰ 휴식 끝! 다음 세트 GO', body: `${what} · 지금 시작하세요`, tag: 'zt-rest', at: Number(at) };
  return { title: `⏰ 휴식 끝난 지 ${n * 20}초`, body: `${what} · 쉬는 시간이 길어지고 있어요`, tag: `zt-rest-${n}`, at: Number(at) };
}

async function deliver(items, vapid) {
  await Promise.all(items.map(async it => {
    const wait = Number(it.at) - Date.now();
    if (wait > 0) await sleep(Math.min(wait, 10000)); // cron이 몇 초 먼저 넘겨 준다 → 정확한 시각에 보낸다
    try {
      const status = await sendPush(it, message(it), vapid, fetch, it.kind ? 6 * 3600 : 120);
      if (status >= 400) console.log('push failed', status, new URL(it.endpoint).host);
    } catch (e) { console.log('push error', String(e)); }
  }));
}

// 이 앱의 공개 키 (js/config.js와 같음). 비공개 키는 데이터베이스 금고(Vault)에만 있고 cron이 요청에 실어 보낸다.
// → 함수에 따로 넣을 Secret이 없고, 비공개 키를 모르는 사람은 이 함수를 써서 알림을 보낼 수 없다.
const VAPID_PUBLIC_KEY = 'BNU7csaH7ldn__hVZLHRt6EDYINhFSkbY2cqgMHHCJjFl7cAAEQyw3muroQit0czPqMGet6cjfHi3rYBzYZ-J6A';
const SUBJECT = 'https://collinsst10-cmyk.github.io/health-quest/';

/** 요청에 온 비공개 키가 앱 공개 키의 짝인지 확인 */
export async function keyMatches(privateKey, publicKey = VAPID_PUBLIC_KEY) {
  try {
    const pub = unb64u(publicKey);
    const key = await crypto.subtle.importKey('jwk', {
      kty: 'EC', crv: 'P-256', d: privateKey, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true,
    }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const data = enc.encode('check');
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data);
    const ver = await crypto.subtle.importKey('raw', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, ver, sig, data);
  } catch { return false; }
}

if (globalThis.Deno) {
  Deno.serve(async req => {
    if (req.method !== 'POST') return new Response('ok');
    const { items = [], key = '' } = await req.json().catch(() => ({}));
    if (!(await keyMatches(key))) return new Response('forbidden', { status: 403 });
    const vapid = { publicKey: VAPID_PUBLIC_KEY, privateKey: key, subject: SUBJECT };
    const job = deliver(items.slice(0, 500), vapid);
    // cron 쪽 연결은 바로 끝내고, 보내기는 뒤에서 마저 한다
    if (globalThis.EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(job); else await job;
    return Response.json({ queued: items.length });
  });
}
