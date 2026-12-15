// 새 버전 알림 — 앱을 켰을 때 아직 안 본 업데이트 소식이 있으면 화면 위에 작은 알림을 잠깐 띄운다 (강제 팝업 아님).
// 알림은 버전마다 한 번만. 누르면 #/updates(업데이트 소식), ×를 누르거나 그냥 두면 사라지고 MY 「업데이트 소식」의 NEW·내 사진 빨간 테두리로 남는다.
// 소식을 열면 「본 버전」이 지금 버전이 되어 표시가 모두 사라진다. 기기마다 따로 기억한다(localStorage).
import { APP_VERSION } from '../version.js';
import { PATCH_NOTES, unseenNotes } from '../data/patchNotes.js';
import { esc } from '../utils/dom.js';

const SEEN = 'yongwon-gym-seen-version';     // 업데이트 소식을 마지막으로 연 버전
const SHOWN = 'yongwon-gym-update-banner';   // 알림을 이미 띄운 버전
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } };

/** 아직 안 본 소식 (지금 버전 이하) */
export const pendingNotes = () => unseenNotes(get(SEEN), APP_VERSION, PATCH_NOTES);
export const hasUnseen = () => pendingNotes().length > 0;
/** 소식 화면을 열었을 때: 지금 버전까지 봤다고 기억 */
export function markSeen() { put(SEEN, APP_VERSION); put(SHOWN, APP_VERSION); document.getElementById('upd-banner')?.remove(); }

/**
 * 처음 쓰는 사람(운동 기록이 없음)은 소식 없이 지금 버전부터 센다.
 * 이후 새 버전이 올라오면 한 번 알림을 띄운다. 운동 기록 화면·로그인 화면에서는 띄우지 않는다.
 */
export function initUpdates({ isNewUser = false, blocked = () => false } = {}) {
  if (!get(SEEN) && isNewUser) { put(SEEN, APP_VERSION); put(SHOWN, APP_VERSION); return; }
  const notes = pendingNotes();
  if (!notes.length || get(SHOWN) === APP_VERSION) return;
  const tryShow = (left = 20) => {
    if (blocked()) { if (left > 0) setTimeout(() => tryShow(left - 1), 3000); return; }
    put(SHOWN, APP_VERSION);
    show(notes[0]);
  };
  tryShow();
}

function show(note) {
  if (document.getElementById('upd-banner')) return;
  const el = document.createElement('div');
  el.id = 'upd-banner';
  el.className = 'upd-banner';
  el.setAttribute('role', 'status');
  el.innerHTML = `<a href="#/updates" class="upd-go"><span class="upd-tag">NEW</span><span class="upd-txt"><b>v${esc(APP_VERSION)} 업데이트</b><small>${esc(note.title)}</small></span><span class="upd-more">보기</span></a>
    <button type="button" class="upd-x" aria-label="알림 닫기">×</button>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.upd-x').addEventListener('click', close);
  el.querySelector('.upd-go').addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(close, 9000);
}
