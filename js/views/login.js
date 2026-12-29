// 첫 화면 로그인 — 로그인해야 앱을 쓸 수 있다. 구글·카카오 버튼 한 번이면 가입과 로그인이 끝난다.
// 이메일은 예비 수단: 6자리 코드(또는 메일 속 링크)로 비밀번호 없이 들어온다.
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

let ui = { step: 'email', email: '', busy: '', err: '', msg: '' };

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

function emailBlock() {
  const busy = !!ui.busy;
  if (ui.step === 'code') {
    return `<form class="lg-email" data-form="code">
      <p class="lg-sent"><b>${esc(ui.email)}</b> 로 로그인 메일을 보냈습니다. 이 기기에서 메일을 열고 <b>로그인</b> 버튼을 누르세요.</p>
      <p class="lg-sent">메일에 숫자 코드가 적혀 있으면 아래에 넣어도 됩니다.</p>
      <label class="field">로그인 코드<input id="lg-code" name="code" class="input lg-code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required placeholder="숫자 코드"></label>
      <button class="btn primary big" ${busy ? 'disabled' : ''}>${ui.busy === 'code' ? '확인 중…' : '로그인'}</button>
      <div class="lg-links"><button type="button" class="lg-link" data-action="resend" ${busy ? 'disabled' : ''}>코드 다시 받기</button><button type="button" class="lg-link" data-action="other-email">다른 이메일</button></div>
    </form>`;
  }
  return `<form class="lg-email" data-form="email">
    <label class="field">이메일로 로그인<input id="lg-email" name="email" type="email" class="input" autocomplete="email" required placeholder="you@example.com" value="${esc(ui.email)}"></label>
    <button class="btn ghost big" ${busy ? 'disabled' : ''}>${ui.busy === 'email' ? '보내는 중…' : '로그인 메일 받기'}</button>
  </form>`;
}

// 흑백 인물 사진: 남는 높이만큼만 차지해서 작은 폰에서도 로그인 버튼이 한 화면에 보인다
const HERO = '<div class="lg-hero" aria-hidden="true"><img src="./assets/login/hero.webp" width="1000" height="1000" alt=""></div>';

export function render(root, mode = 'login') {
  const brand = '<div class="lg-brand"><span class="brand-mark" aria-hidden="true"></span><span class="brand-text">YONGWON <span>GYM</span></span></div>';
  if (mode === 'loading') {
    root.innerHTML = `<div class="login-gate wp lg-wait">${brand}<p class="muted">불러오는 중…</p>${VER}</div>`;
    return;
  }
  if (mode === 'error') {
    root.innerHTML = `<div class="login-gate wp">${brand}
      <h1 class="lg-title">서버에 연결할 수 없습니다</h1>
      <p class="muted">${esc(social.error || '네트워크를 확인한 뒤 다시 시도하세요.')}</p>
      <button type="button" class="btn primary big" data-action="reload">다시 시도</button>
      ${VER}
    </div>`;
    return;
  }
  const local = doneSessions(getState().sessions).length;
  const busy = !!ui.busy;
  root.innerHTML = `<div class="login-gate wp lg-main">
    ${brand}
    ${HERO}
    <h1 class="lg-title">나만의 운동 기록,<br>지금 시작하세요</h1>
    <p class="lg-sub">로그인하면 어느 기기에서든 내 기록이 이어집니다.<br>처음이면 자동으로 가입됩니다.</p>
    ${local && !boundUid() ? `<div class="notice lg-note">이 기기에 있는 운동 기록 ${local}개는 로그인한 계정으로 옮겨집니다.</div>` : ''}
    ${S.pendingInvite() ? '<div class="notice lg-note">친구 초대 링크로 들어왔습니다. 로그인하면 바로 친구가 됩니다.</div>' : ''}
    <div class="lg-buttons">
      <button type="button" class="lg-oauth google" data-action="oauth" data-v="google" ${busy ? 'disabled' : ''}>${GOOGLE}<span>${ui.busy === 'google' ? '이동 중…' : 'Google로 계속하기'}</span></button>
      <button type="button" class="lg-oauth kakao" data-action="oauth" data-v="kakao" ${busy ? 'disabled' : ''}>${KAKAO}<span>${ui.busy === 'kakao' ? '이동 중…' : '카카오로 계속하기'}</span></button>
    </div>
    <div class="lg-or"><span>또는</span></div>
    ${emailBlock()}
    ${ui.err ? `<p class="danger-text sm lg-msg" role="alert">${esc(ui.err)}</p>` : ''}
    ${ui.msg ? `<p class="ok-text sm lg-msg" role="status">${esc(ui.msg)}</p>` : ''}
    <p class="lg-foot">운동 기록은 내 계정에만 보관되며 다른 사람은 볼 수 없습니다. 친구에게 보이는 것은 직접 공유한 운동뿐입니다.</p>
    ${VER}
  </div>`;
}

const fail = e => { ui.busy = ''; ui.err = errText(e); notify(); };

async function send(email) {
  ui = { ...ui, busy: 'email', err: '', msg: '', email };
  notify();
  try {
    await S.sendEmailCode(email);
    ui = { ...ui, step: 'code', busy: '' };
    notify();
    setTimeout(() => document.getElementById('lg-code')?.focus(), 50);
  } catch (e) { fail(e); }
}

export function onAction(action, el) {
  switch (action) {
    case 'reload': location.reload(); return false;
    case 'oauth':
      ui = { ...ui, busy: el.dataset.v, err: '', msg: '' };
      // 성공하면 구글·카카오 화면으로 이동하므로 화면을 되돌릴 필요가 없다
      S.signInWith(el.dataset.v).catch(fail);
      return true;
    case 'resend': send(ui.email); return false;
    case 'other-email': ui = { step: 'email', email: ui.email, busy: '', err: '', msg: '' }; return true;
    default: return false;
  }
}

export function onSubmit(form) {
  if (ui.busy) return false;
  if (form.dataset.form === 'email') { send(form.elements.email.value.trim()); return false; }
  if (form.dataset.form === 'code') {
    ui = { ...ui, busy: 'code', err: '', msg: '' };
    S.verifyEmailCode(ui.email, form.elements.code.value).then(() => { ui = { step: 'email', email: '', busy: '', err: '', msg: '' }; }).catch(fail);
    return true;
  }
  return false;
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
