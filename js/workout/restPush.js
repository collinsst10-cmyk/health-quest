// 화면이 꺼져도 오는 휴식 끝 알림 (Web Push)
// 휴대폰은 화면이 꺼지면 웹앱의 타이머 코드를 멈춘다. 그래서 휴식이 시작될 때 「몇 시에 알려 줘」를 서버에 맡겨 두고,
// 서버(supabase/rest_push.sql + functions/rest-push)가 그 시각에 푸시를 보내면 휴대폰이 잠금 화면에 알림을 띄운다.
// 조건: 로그인 + 알림 허용. 아이폰은 iOS 16.4 이상, 홈 화면에 추가한 앱에서만 된다(애플 제한).
import { VAPID_PUBLIC_KEY } from '../config.js';
import { social, savePushSub, setRestPush } from '../social/social.js';
import { setNo } from '../ui/format.js';

/** 지금 휴식 상태라면 알림을 보낼 시각(ms), 아니면 null — 일시정지·이미 끝남·곧 끝남(1초 이내)은 예약하지 않는다 */
export function restPushTarget(active, now = Date.now()) {
  const rest = active?.rest;
  if (!rest || active.pausedAt || rest.pausedLeft != null || rest.alerted) return null;
  return rest.endsAt > now + 1000 ? rest.endsAt : null;
}

/** 알림에 넣을 「다음에 할 것」: 「벤치프레스 3세트 차례」 (그 운동을 다 했으면 다음 운동) */
export function restPushLabel(active) {
  const list = active?.exercises || [];
  const at = Math.max(0, list.findIndex(e => e.id === active?.rest?.weId));
  for (const we of [...list.slice(at), ...list.slice(0, at)]) {
    const i = (we.sets || []).findIndex(s => !s.done);
    if (i < 0) continue;
    return we === list[at] ? `${we.name} ${setNo(we.sets, i)}세트 차례` : `${we.name} 시작할 차례`;
  }
  return null;
}

export const pushSupported = () => !!(globalThis.navigator?.serviceWorker && globalThis.PushManager && globalThis.Notification && VAPID_PUBLIC_KEY);

const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
const SAVED = 'yongwon-gym-push'; // 서버에 등록한 { user, endpoint } — 매번 다시 올리지 않게

let endpoint = null;
let armed = null;     // 서버에 예약해 둔 시각 (예약 성공했을 때만)
let wanted;           // 마지막으로 원한 시각 (undefined = 아직 모름)
let queue = Promise.resolve();
let failedAt = 0;     // 서버 설정 전·오프라인이면 1분 동안 다시 묻지 않는다

/**
 * 약속(Promise)이 ms 안에 끝나지 않으면 code 이름의 오류로 끝낸다.
 * (2026-12-19) 안드로이드 삼성 인터넷에서 알림 허용 창·푸시 구독이 답 없이 멈춰, 「크루 알림 받기」 스위치가 켜진 채
 * 아무것도 서버에 등록되지 않았다 → 다시 열면 꺼져 보였다. 멈추면 기다리지 말고 실패로 알려 준다.
 */
export function withTimeout(p, ms, code) {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(Error(code), { code })), ms); })])
    .finally(() => clearTimeout(t));
}

/** 이 기기의 푸시 구독을 만들고 서버에 등록. 안 되면 null (로그인 안 함·권한 없음·미지원) */
export async function ensurePush({ force = false } = {}) {
  if (!pushSupported() || Notification.permission !== 'granted' || social.status !== 'in' || !social.user) return null;
  const reg = await withTimeout(navigator.serviceWorker.ready, 10000, 'sw');
  let sub = await withTimeout(reg.pushManager.getSubscription(), 10000, 'subscribe');
  if (!sub) {
    sub = await withTimeout(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }), 20000, 'subscribe');
    force = true;
  }
  const json = sub.toJSON();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVED)); } catch { /* 무시 */ }
  if (force || saved?.user !== social.user.id || saved?.endpoint !== json.endpoint) {
    await withTimeout(savePushSub(json.endpoint, json.keys.p256dh, json.keys.auth), 15000, 'server');
    try { localStorage.setItem(SAVED, JSON.stringify({ user: social.user.id, endpoint: json.endpoint })); } catch { /* 무시 */ }
  }
  endpoint = json.endpoint;
  return endpoint;
}

/** 알림 켜기(버튼을 누른 그 순간에 불러야 아이폰이 허용 창을 띄운다): 권한 요청 → 이 기기 서버 등록 */
export async function enableRestAlerts() {
  if (!globalThis.Notification) return { granted: false };
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') return { granted: false };
  if (social.status !== 'in') return { granted: true, push: false, reason: 'login' };
  try { return { granted: true, push: !!(await ensurePush({ force: true })) }; } catch { return { granted: true, push: false }; }
}

/** 휴식 상태가 바뀔 때마다 부른다: 시작·시간 조절이면 예약을 맞추고, 건너뛰기·일시정지·운동 끝이면 취소 */
export function syncRestPush(active, { notify = true } = {}) {
  const target = notify ? restPushTarget(active) : null;
  if (target === wanted) return queue;
  wanted = target;
  queue = queue.then(async () => {
    if (wanted !== target) return; // 더 새 요청이 뒤에 있다
    try {
      if (target == null && armed == null) return;
      if (Date.now() - failedAt < 60000) { wanted = undefined; return; }
      const ep = endpoint || await ensurePush();
      if (!ep) { armed = null; return; }
      const label = target == null ? null : restPushLabel(active);
      let ok = await setRestPush(ep, target == null ? null : new Date(target).toISOString(), label);
      if (!ok && target != null) { await ensurePush({ force: true }); ok = await setRestPush(ep, new Date(target).toISOString(), label); }
      armed = ok && target != null ? target : null;
    } catch {
      armed = null;
      failedAt = Date.now();
      if (wanted === target) wanted = undefined; // 다음 변화 때 다시 시도
    }
  });
  return queue;
}

/** 서버가 이 휴식의 끝 알림을 보내기로 되어 있으면 true → 기기 안 알림은 겹치지 않게 생략 */
export const restPushArmed = active => armed != null && armed === active?.rest?.endsAt;

/**
 * 알림이 이미 허용된 기기는 로그인된 채 앱을 켤 때 이 기기를 조용히 서버에 (다시) 등록한다 — 앱을 켤 때 한 번.
 * 안드로이드는 휴식 알림 등에서 알림을 허용해 두면 「크루 알림 받기」 스위치가 켜져 보이지만, 스위치를 직접 누르지 않으면
 * 서버에 기기가 등록되지 않아 콕·박수를 못 받았다. 서버가 지운(만료된) 등록도 이때 되살린다.
 */
let autoFor = null;
export function autoRegisterPush() {
  if (!pushSupported() || Notification.permission !== 'granted' || social.status !== 'in' || !social.user) return;
  if (autoFor === social.user.id) return;
  autoFor = social.user.id;
  ensurePush({ force: true }).catch(() => { autoFor = null; });
}

/** 다른 계정으로 바뀌거나 로그아웃하면 다시 등록하게 */
export function resetPush() { endpoint = null; armed = null; wanted = undefined; failedAt = 0; autoFor = null; }
