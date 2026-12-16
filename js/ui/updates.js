// 새 버전 알림 — 앱을 켰을 때 아직 안 본 「주요」 업데이트(major)가 있으면 화면 위에 작은 알림을 잠깐 띄운다 (강제 팝업 아님).
// 작은 개선만 올라온 버전은 알림·NEW 없이 소식 화면에만 쌓인다. 알림은 날짜마다 한 번만(하루에 여러 번 배포해도 한 번). 누르면 #/updates(업데이트 소식), ×를 누르거나 그냥 두면 사라지고 MY 「업데이트 소식」의 NEW·내 사진 빨간 테두리로 남는다.
// 소식을 열면 「본 버전」이 지금 버전이 되어 표시가 모두 사라진다. 기기마다 따로 기억한다(localStorage).
import { APP_VERSION } from '../version.js';
import { PATCH_NOTES, unseenNotes } from '../data/patchNotes.js';
import { esc } from '../utils/dom.js';

const SEEN = 'yongwon-gym-seen-version';     // 업데이트 소식을 마지막으로 연 버전
const SHOWN = 'yongwon-gym-update-banner';   // 알림을 이미 띄운 날짜(소식의 date)
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } };

/** 버전 번호 비교: a가 b보다 새 버전이면 true ('1.30.0' > '1.29.5') */
export function isNewerVersion(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/**
 * 서버에 올라가 있는 최신 버전 번호 (못 읽으면 null). 주소에 시각을 붙여 휴대폰·GitHub Pages 저장본을 건너뛰고 늘 새로 읽는다.
 * 안드로이드는 홈 화면 앱을 닫아도 뒤에 살아 있다가 그대로 다시 열려서, 앱을 켤 때만 확인하면 새 버전·업데이트 소식을 못 받는다.
 */
export async function latestVersion(fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(`./js/version.js?check=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.text()).match(/APP_VERSION\s*=\s*['"]([\d.]+)['"]/)?.[1] || null;
  } catch { return null; }
}

/** 아직 안 본 소식 (지금 버전 이하, 작은 개선 포함) */
export const pendingNotes = () => unseenNotes(get(SEEN), APP_VERSION, PATCH_NOTES);
/** 아직 안 본 주요 소식이 있는지 — MY NEW·내 사진 빨간 테두리 */
export const hasUnseen = () => pendingNotes().some(n => n.major);
/** 소식 화면을 열었을 때: 지금 버전까지 봤다고 기억 */
export function markSeen() { put(SEEN, APP_VERSION); put(SHOWN, PATCH_NOTES[0]?.date || ''); document.getElementById('upd-banner')?.remove(); }

/**
 * 처음 쓰는 사람(운동 기록이 없음)은 소식 없이 지금 버전부터 센다.
 * 이후 새 버전이 올라오면 한 번 알림을 띄운다. 운동 기록 화면·로그인 화면에서는 띄우지 않는다.
 */
export function initUpdates({ isNewUser = false, blocked = () => false } = {}) {
  if (!get(SEEN) && isNewUser) { markSeen(); return; }
  const notes = pendingNotes().filter(n => n.major);
  const day = notes[0]?.date;
  if (!day || get(SHOWN) >= day) return;
  const tryShow = (left = 20) => {
    if (blocked()) { if (left > 0) setTimeout(() => tryShow(left - 1), 3000); return; }
    put(SHOWN, day);
    show(notes.filter(n => n.date === day));
  };
  tryShow();
}

function show(notes) {
  if (document.getElementById('upd-banner')) return;
  const el = document.createElement('div');
  el.id = 'upd-banner';
  el.className = 'upd-banner';
  el.setAttribute('role', 'status');
  el.innerHTML = `<a href="#/updates" class="upd-go"><span class="upd-tag">NEW</span><span class="upd-txt"><b>새 업데이트</b><small>${esc(notes.map(n => n.title).join(' · '))}</small></span><span class="upd-more">보기</span></a>
    <button type="button" class="upd-x" aria-label="알림 닫기">×</button>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.upd-x').addEventListener('click', close);
  el.querySelector('.upd-go').addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(close, 9000);
}
