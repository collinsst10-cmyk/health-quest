// 첫 화면 로그인 — 로그인해야 앱을 쓸 수 있다. 구글·카카오 버튼 한 번이면 가입과 로그인이 끝난다.
// 한 번 로그인한 기기는 서버에 연결할 수 없을 때(오프라인)도 이 기기에 저장된 기록으로 계속 쓸 수 있다.
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { confirmSheet } from '../ui/sheet.js';
import * as S from '../social/social.js';
import { social, configured, errText, notify } from '../social/social.js';
import { boundUid } from '../sync/sync.js';
import { getState } from '../workout/state.js';
import { doneSessions } from '../workout/calc.js';
import { APP_VERSION } from '../version.js';

const VER = `<p class="lg-ver">v${APP_VERSION}</p>`;

let ui = { busy: '', err: '' };

/** 지금 로그인 화면을 보여야 하면 'login' · 'loading' · 'error', 아니면 null */
export function gateMode(skip = false) {
  if (!configured || skip || social.status === 'in' || social.status === 'off') return null;
  const known = !!boundUid();
  if (social.status === 'out') return known && navigator.onLine === false ? null : 'login';
  // 연결 중이거나 서버에 닿지 않을 때: 이미 로그인했던 기기는 저장된 기록으로 바로 쓴다
  return known ? null : social.status;
}

const GOOGLE = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
const KAKAO = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#000" d="M12 3.2c-5.1 0-9.3 3.3-9.3 7.3 0 2.6 1.7 4.9 4.3 6.2l-1.1 4c-.1.3.3.6.6.4l4.7-3.1c.3 0 .5.1.8.1 5.1 0 9.3-3.3 9.3-7.4S17.1 3.2 12 3.2z"/></svg>`;

// 흑백 인물 사진: 남는 높이만큼만 차지해서 작은 폰에서도 로그인 버튼이 한 화면에 보인다
const HERO = '<div class="lg-hero" aria-hidden="true"><img src="./assets/login/hero.webp" width="1000" height="1000" alt=""></div>';

const BRAND = '<div class="lg-brand"><span class="brand-mark" aria-hidden="true"></span><span class="brand-text">YONGWON <span>GYM</span></span></div>';

// 불러오는 중·연결 실패·로그인이 모두 같은 틀을 써서 상태가 바뀌어도 사진과 제목 자리가 움직이지 않는다
const frame = (title, body) => `<div class="login-gate wp">
    ${BRAND}
    ${HERO}
    <h1 class="lg-title">${title}</h1>
    ${body}
    ${VER}
  </div>`;
const TITLE = '나만의 운동 기록,<br>지금 시작하세요';
const SUB = '<p class="lg-sub">처음이면 자동으로 가입됩니다.</p>';
const FOOT = '<p class="lg-foot">내 기록은 나만 볼 수 있습니다.<br>친구에게는 직접 공유한 운동만 보입니다.</p>';

export function render(root, mode = 'login') {
  if (mode === 'loading') {
    root.innerHTML = frame(TITLE, `${SUB}<div class="lg-act lg-wait"><p role="status">불러오는 중…</p></div>${FOOT}`);
    return;
  }
  if (mode === 'error') {
    root.innerHTML = frame('서버에 연결할 수<br>없습니다', `<p class="lg-sub">${esc(social.error || '네트워크를 확인한 뒤 다시 시도하세요.')}</p>
    <div class="lg-act"><button type="button" class="lg-oauth retry" data-action="reload">다시 시도</button></div>`);
    return;
  }
  const local = doneSessions(getState().sessions).length;
  const off = ui.busy ? 'disabled' : '';
  root.innerHTML = frame(TITLE, `${SUB}
    ${local && !boundUid() ? `<div class="notice lg-note">이 기기에 있는 운동 기록 ${local}개는 로그인한 계정으로 옮겨집니다.</div>` : ''}
    ${S.pendingInvite() ? '<div class="notice lg-note">친구 초대 링크로 들어왔습니다. 로그인하면 바로 친구가 됩니다.</div>' : ''}
    <div class="lg-act">
      ${ui.err ? `<p class="danger-text sm lg-msg" role="alert">${esc(ui.err)}</p>` : ''}
      <button type="button" class="lg-oauth google" data-action="oauth" data-v="google" ${off}>${GOOGLE}<span>${ui.busy === 'google' ? '이동 중…' : 'Google로 계속하기'}</span></button>
      <button type="button" class="lg-oauth kakao" data-action="oauth" data-v="kakao" ${off}>${KAKAO}<span>${ui.busy === 'kakao' ? '이동 중…' : '카카오로 계속하기'}</span></button>
    </div>
    ${FOOT}`);
}

const fail = e => { ui = { busy: '', err: errText(e) }; notify(); };

export function onAction(action, el) {
  switch (action) {
    case 'reload': location.reload(); return false;
    case 'oauth':
      ui = { busy: el.dataset.v, err: '' };
      // 성공하면 구글·카카오 화면으로 이동하므로 화면을 되돌릴 필요가 없다
      S.signInWith(el.dataset.v).catch(fail);
      return true;
    default: return false;
  }
}

/**
 * 로그아웃 확인: 아직 못 올린 기록·진행 중인 운동이 있으면 사라진다고 알린다.
 * 로그아웃하면 이 기기의 기록은 지워지고(계정에는 남음) 로그인 화면으로 돌아간다.
 */
export async function confirmLogout() {
  const left = await S.pendingBeforeLogout();
  const active = !!getState().active;
  const warn = [
    left ? `아직 계정에 올라가지 않은 변경 ${left}건이 있습니다. 지금 로그아웃하면 이 변경은 사라집니다(인터넷 연결 후 다시 시도하면 올라갑니다).` : '',
    active ? '진행 중인 운동은 저장되지 않고 사라집니다.' : '',
  ].filter(Boolean).join(' ');
  const ok = await confirmSheet('로그아웃', `${warn ? `${warn} ` : ''}로그아웃하면 이 기기에서 운동 기록이 지워집니다. 계정에 저장된 기록은 다시 로그인하면 그대로 돌아옵니다.`, { ok: '로그아웃', danger: !!warn });
  if (!ok) return;
  toast('로그아웃 중…');
  await S.logout();
}
