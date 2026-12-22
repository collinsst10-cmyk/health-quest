// 용원헬스(YONGWON GYM) — 앱 진입점: 상태 초기화, 라우팅, 전역 이벤트 위임, 운동·휴식 타이머
import { initState, getState, subscribe, workout, elapsedSec, restLeft, restTiming, onSaveError } from './js/workout/state.js';
import { activateMuscleKey } from './js/ui/muscleMap.js';
import { admin, onAdmin, initAdmin, isAdminReturn } from './js/social/adminAuth.js';
import { closeMobilePreview } from './js/ui/mobilePreview.js';
import { restoreCatalog } from './js/data/catalog.js';
import { ROUTES, currentRoute } from './js/router.js';
import { icon, toast } from './js/ui/components.js';
import { initSheet, sheetOpen } from './js/ui/sheet.js';
import { initSortable } from './js/ui/sortable.js';
import { clock } from './js/ui/format.js';
import { esc } from './js/utils/dom.js';
import { initSocial, onSocial, onLive, social, chatUnread } from './js/social/social.js';
import { checkLevelUp } from './js/views/game.js';
import { initInstall, refresh as refreshInstall, installEnv } from './js/ui/install.js';
import { mirror, mirrorAll, startMirror, flushNow, restoreIfWiped, requestPersist } from './js/workout/backup.js';
import { KEYS } from './js/workout/store.js';
import * as loginView from './js/views/login.js';
import { APP_VERSION } from './js/version.js';
import { playSong, stopSong, songPlaying } from './js/workout/restSound.js';
import { initAccountSync, onAccount } from './js/sync/sync.js';
import { syncRestPush, restPushArmed, resetPush, autoRegisterPush } from './js/workout/restPush.js';
import { initUpdates, hasUnseen, latestVersion, isNewerVersion } from './js/ui/updates.js';

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const topActions = document.getElementById('top-actions');
const activeBar = document.getElementById('active-bar');
const topTitle = document.getElementById('top-title');
const topBack = document.getElementById('top-back');
topBack.addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = `#/${route.id}`; });
let route = null;
let params = new URLSearchParams();
// 로그인 전이면 어느 메뉴로 들어와도 로그인 화면을 보여 주고, 화면 이벤트도 로그인 화면이 받는다
let gate = null;
const view = () => (gate ? loginView : route.view);
// 관리자모드의 모바일 미리보기(iframe) 안에서는 회원 화면만 보여준다
const inPreview = window.self !== window.top;

// 크루 메뉴 숫자: 받은 친구 요청, 없으면 안 읽은 크루 채팅 수 (99+)
function navCrewBadge() {
  if (social.incoming) return `<i class="nav-badge" aria-label="받은 친구 요청 ${social.incoming}건">${social.incoming}</i>`;
  const n = chatUnread();
  return n ? `<i class="nav-badge" aria-label="안 읽은 크루 채팅 ${n}개">${n > 99 ? '99+' : n}</i>` : '';
}
// 휴대폰 아래 메뉴의 짧은 이름 대신 화면 읽기 기능이 읽을 이름을 붙인다
function navLabel(r) {
  if (r.id === 'training' && getState().active) return `${r.ko}, 운동 중`;
  if (r.id !== 'community') return !r.tab || r.ko.includes(r.tab) ? r.ko : `${r.tab} (${r.ko})`; // 보이는 글자가 이름에 들어가게
  const n = chatUnread();
  return social.incoming ? `${r.ko}, 받은 친구 요청 ${social.incoming}건` : n ? `${r.ko}, 안 읽은 채팅 ${n}개` : r.ko;
}
function renderNav() {
  navEl.innerHTML = ROUTES.filter(r => !r.hidden).map(r => `
    <a href="#/${r.id}" class="nav-item ${r.mobile ? '' : 'desk-only'}" data-route="${r.id}" aria-label="${navLabel(r)}" ${(r === route || (route?.id === 'routine' && r.id === 'training')) ? 'aria-current="page"' : ''}>
      ${icon(r.icon)}<span class="nav-en">${r.en}</span><span class="nav-ko">${r.ko}</span>${r.tab ? `<span class="nav-tab">${r.tab}</span>` : ''}
      ${r.id === 'training' && getState().active ? '<i class="live-dot" aria-label="운동 중"></i>' : ''}${r.id === 'community' ? navCrewBadge() : ''}
    </a>`).join('');
  const { profile } = getState();
  // 휴대폰 상단: 홈은 로고, 다른 화면은 제목(+특정 항목을 연 경우 뒤로가기)
  const sub = route && route.id !== 'home';
  document.body.classList.toggle('top-sub', !!sub);
  topTitle.textContent = sub ? (viewEl.querySelector('[data-top-title]')?.dataset.topTitle || route.ko) : '';
  // 화면 안에 큰 제목이 없으면 위쪽 제목이 그 화면의 제목이다 (화면 읽기 기능)
  const ownTitle = [...viewEl.querySelectorAll('h1')].some(h => h.offsetParent);
  if (sub && !ownTitle) { topTitle.setAttribute('role', 'heading'); topTitle.setAttribute('aria-level', '1'); topTitle.removeAttribute('aria-hidden'); }
  else { topTitle.removeAttribute('role'); topTitle.removeAttribute('aria-level'); topTitle.setAttribute('aria-hidden', 'true'); }
  // 운동 탭은 화면 안에 「부위」·「기록으로」 버튼이 있어 위쪽 뒤로가기를 겹쳐 두지 않는다
  topBack.hidden = !(sub && params.toString()) || route.id === 'training';
  topActions.innerHTML = `
    <span class="top-date">${new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</span>
    ${admin.status === 'in' && !inPreview ? `<a href="#/${route?.id === 'admin' ? 'home' : 'admin'}" class="btn ghost sm">${route?.id === 'admin' ? 'GYM MODE' : 'ADMIN MODE'}</a>` : ''}
    ${route?.id === 'home' ? `<a href="#/community" class="top-bell" aria-label="알림${social.incoming ? ` · 받은 친구 요청 ${social.incoming}건` : ''}"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>${social.incoming ? '<i class="bell-dot"></i>' : ''}</a>` : ''}
    <a href="#/mypage" class="top-avatar named ${route?.id === 'mypage' ? 'on' : ''}${hasUnseen() ? ' has-upd' : ''}" aria-label="마이페이지 (${esc(profile.nickname || '나')})${hasUnseen() ? ' · 새 업데이트 소식' : ''}">${profile.photo ? `<img src="${esc(profile.photo)}" alt="">` : ''}<span>${esc(profile.nickname || '나')}</span></a>`;
}

function renderActiveBar() {
  const s = getState().active;
  // 홈은 큰 '운동 이어하기' 버튼이 같은 역할을 하므로 바를 띄우지 않는다
  const show = s && route?.id !== 'training' && route?.id !== 'home';
  document.body.classList.toggle('has-active', !!show);
  if (!show) { activeBar.innerHTML = ''; return; }
  const left = restLeft(s);
  activeBar.innerHTML = `<a href="#/training" class="ab-inner">
    <span class="ab-dot ${s.pausedAt ? 'paused' : ''}"></span>
    <span class="ab-name">${esc(s.name)}</span>
    <span class="ab-clock" data-clock="elapsed">${clock(elapsedSec(s))}</span>
    ${left > 0 ? `<span class="ab-rest">휴식 <b data-clock="rest">${clock(left)}</b></span>` : ''}
    <span class="ab-go">이어하기 ${icon('chevron')}</span>
  </a>`;
}

// 안드로이드 위 상태 표시줄(과 지원하는 폰의 아래 버튼 줄) 색을 지금 화면 바탕색에 맞춘다 — 흰 홈에서는 흰색, 어두운 화면에서는 검정.
// 로딩 화면이 떠 있는 동안은 검정으로 두고, 로딩 화면이 사라질 때 다시 맞춘다.
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const splash = document.getElementById('splash');
  const bg = splash && !splash.classList.contains('out') ? '#000000' : getComputedStyle(document.body).backgroundColor;
  if (bg && bg !== 'rgba(0, 0, 0, 0)' && meta.content !== bg) meta.content = bg;
}

function renderView({ animate = false } = {}) {
  const state = getState();
  gate = loginView.gateMode(inPreview || route.id === 'admin');
  document.body.classList.toggle('gated', !!gate);
  if (gate) {
    loginView.render(viewEl, gate);
    document.body.dataset.mode = 'gym';
    document.body.classList.remove('is-training', 'has-active', 'home-white', 'pick-white');

    activeBar.innerHTML = '';
    refreshInstall(true);
    syncThemeColor();
    return;
  }
  // 다시 그려도 입력 중인 칸의 포커스와 커서를 유지
  const a = document.activeElement;
  const keep = a && viewEl.contains(a) && a.id ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  route.view.render(viewEl, state, params);
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch { /* number 입력 등 */ } }
  }
  if (animate) {
    viewEl.classList.remove('enter');
    void viewEl.offsetWidth;
    viewEl.classList.add('enter');
  }
  document.body.dataset.mode = route.id === 'admin' ? 'admin' : 'gym';
  document.body.classList.toggle('home-white', route.id === 'home');
  // 부위·운동 선택 화면은 홈과 같은 흰 바탕
  document.body.classList.toggle('pick-white', !!viewEl.querySelector('.wp'));
  // 기록 화면에서만 위·아래 메뉴를 숨긴다 (진행 중에 운동을 더 고르는 화면은 아래 메뉴를 그대로 보인다)
  document.body.classList.toggle('is-training', route.id === 'training' && !!state.active && !!viewEl.querySelector('.wl'));
  renderNav();
  renderActiveBar();
  syncThemeColor();
  // 설치 안내는 운동 중·관리자 화면에서는 띄우지 않는다
  refreshInstall(!!state.active || route.id === 'admin' || inPreview);
  document.dispatchEvent(new Event('yg:rendered'));
}

// 메뉴마다 스크롤 위치를 기억해 돌아왔을 때 다시 맞출 필요가 없게 한다
const scrollMemo = new Map();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function navigate() {
  const next = currentRoute();
  const changed = next.route !== route;
  // 같은 메뉴 안에서 다른 항목을 열면(예: 부위 선택 → 가슴 운동 목록) 맨 위부터 보여 준다
  const reopened = !changed && next.params.toString() !== params.toString();
  if (changed && route) scrollMemo.set(route.id, window.scrollY);
  // 메뉴 순서로 슬라이드 방향을 정한다 (왼쪽 메뉴로 가면 왼쪽에서 밀려 들어옴)
  document.documentElement.dataset.nav = route && changed && ROUTES.indexOf(next.route) < ROUTES.indexOf(route) ? 'back' : 'forward';
  const go = () => {
    route = next.route;
    if (route.id !== 'admin') closeMobilePreview();
    params = next.params;
    document.title = `${route.ko} · 용원헬스`;
    document.body.dataset.route = route.id;
    route.view.onEnter?.(params, getState());
    renderView({ animate: changed && !document.startViewTransition });
    if (changed) {
      // 특정 항목을 여는 이동이면 맨 위, 메뉴만 오가면 이전에 보던 위치로
      window.scrollTo(0, next.params.toString() ? 0 : scrollMemo.get(route.id) || 0);
      viewEl.focus({ preventScroll: true });
    } else if (reopened) window.scrollTo(0, 0);

    if (route.id === 'mypage' && params.get('section') === 'rest') {
      viewEl.querySelector('#rest-settings')?.scrollIntoView({ block: 'start' });
    }
  };
  if (changed && route && document.startViewTransition && !reduceMotion.matches) {
    // 빠르게 메뉴를 옮기거나 화면 크기가 바뀌면 전환이 취소되는데, 이는 정상이므로 오류로 남기지 않는다
    const t = document.startViewTransition(go);
    [t.ready, t.finished, t.updateCallbackDone].forEach(p => p?.catch(() => {}));
  }
  else go();
}

// 지금 보고 있는 메뉴를 다시 누르면 부드럽게 맨 위로
navEl.addEventListener('click', e => {
  const item = e.target.closest('.nav-item');
  if (!item || item.dataset.route !== route?.id || location.hash.includes('?')) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
});

// 하단 메뉴가 본문을 가리지 않게: 아래로 읽어 내려가면 숨기고, 위로 올리거나 맨 위·맨 아래에 닿으면 다시 보인다.
// 화면 안 상자(홈·운동일지 두 쪽, 시트)의 스크롤은 메뉴를 숨기지 않는다(capture로 받아 판단).
{
  // 부드러운 스크롤은 한 번에 몇 px씩만 움직이므로, 같은 방향으로 움직인 거리를 모아서 판단한다
  // 아이폰의 튕김(맨 위·맨 아래에서 넘쳤다 돌아오는 움직임)과 손가락 떨림에 깜빡이지 않도록
  // 위치를 0~끝 사이로 자르고, 숨길 때(아래로 56px)와 보일 때(위로 28px) 기준을 다르게 둔다. 한 프레임에 한 번만 판단.
  const track = new WeakMap();
  let hidden = false, frame = 0, last = null;
  const setHide = v => { if (v === hidden) return; hidden = v; document.body.classList.toggle('nav-hide', v); };
  // 숨기는 것은 화면 전체가 길게 스크롤될 때뿐이다. 홈 두 쪽·운동일지 두 쪽(스냅 상자)처럼 화면 안의 상자가 스크롤되는 곳은
  // 그 상자가 이미 메뉴 위에서 끝나도록 높이가 맞춰져 있어, 메뉴를 숨기면 빈칸만 생기고 메뉴를 못 쓰게 된다 → 늘 보인다.
  // 시트·창 안의 스크롤도 메뉴와 상관없다.
  const neverHide = el => document.body.dataset.route === 'home' || el !== document.scrollingElement;
  const judge = () => {
    frame = 0;
    const el = last;
    if (!el?.isConnected || neverHide(el)) { setHide(false); return; }
    const max = el.scrollHeight - el.clientHeight;
    if (max < 120) { setHide(false); return; } // 거의 안 넘어가는 짧은 화면은 늘 보이게
    const y = Math.min(Math.max(el.scrollTop, 0), max);
    const t = track.get(el) || { y, from: y, dir: 0 };
    const dir = Math.sign(y - t.y);
    if (dir && dir !== t.dir) { t.from = t.y; t.dir = dir; }
    t.y = y;
    track.set(el, t);
    if (y < 48 || max - y < 24) setHide(false); // 맨 위·맨 아래에 닿으면 다시 보인다 (마지막 버튼까지 메뉴로 갈 수 있게)
    else if (t.dir > 0 && y - t.from > 56) setHide(true);
    else if (t.dir < 0 && t.from - y > 28) setHide(false);
  };
  document.addEventListener('scroll', e => {
    const el = e.target === document ? document.scrollingElement : e.target;
    if (!el || !(el instanceof Element)) return;
    last = el;
    if (!frame) frame = requestAnimationFrame(judge);
  }, { capture: true, passive: true });
  window.addEventListener('hashchange', () => setHide(false));
  // 화면을 다시 그린 뒤 보던 상자가 사라졌거나 짧아졌으면(더 내릴 수 없으면) 메뉴를 다시 보인다
  document.addEventListener('yg:rendered', () => { if (hidden) { last ||= document.scrollingElement; judge(); } });
}

// ---------- 전역 이벤트 위임 ----------
document.addEventListener('keydown', activateMuscleKey);
document.addEventListener('error', event => {
  const fallback = event.target?.nextElementSibling;
  if (!fallback?.classList.contains('media-fallback')) return;
  event.target.hidden = true;
  fallback.hidden = false;
}, true);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || !viewEl.contains(el)) return;
  if (view().onAction?.(el.dataset.action, el, viewEl, getState(), params)) renderView();
});
document.addEventListener('input', e => {
  if (!viewEl.contains(e.target)) return;
  view().onInput?.(e.target, viewEl, getState());
});
document.addEventListener('change', async e => {
  const el = e.target.closest('[data-change]');
  if (!el || !viewEl.contains(el)) return;
  if (await view().onChange?.(el.dataset.change, el, viewEl, getState())) renderView();
});
document.addEventListener('submit', e => {
  if (!viewEl.contains(e.target)) return;
  e.preventDefault();
  if (view().onSubmit?.(e.target, viewEl, getState())) renderView();
});
viewEl.addEventListener('sorted', e => { if (view().onSort?.(e.detail.name, e.detail.from, e.detail.to, getState())) renderView(); });
// 숫자 입력칸은 탭하면 전체 선택 (한 손으로 바로 덮어쓰기)
let justFocused = null;
document.addEventListener('focusin', e => {
  if (!e.target.matches?.('input[type=number]')) return;
  justFocused = e.target;
  e.target.select?.();
  setTimeout(() => { if (document.activeElement === e.target) e.target.select?.(); }, 0);
});
// 포커스 직후의 mouseup이 선택을 해제하고 커서를 옮기지 않도록
document.addEventListener('mouseup', e => { if (e.target === justFocused) { e.preventDefault(); justFocused = null; } });
document.addEventListener('focusout', () => { justFocused = null; });

// ---------- 휴식 종료 알림 ----------
let audio;
function prepareAudio() {
  if (!getState().settings.sound) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    const first = !audio;
    audio ||= new Audio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    // 아이폰: 손가락으로 누를 때 소리 없는 소리를 한 번 내 두어야 나중에 타이머가 끝났을 때 소리가 난다
    if (first) { const b = audio.createBufferSource(); b.buffer = audio.createBuffer(1, 1, 22050); b.connect(audio.destination); b.start(0); }
  } catch { /* audio is optional */ }
}
document.addEventListener('pointerdown', prepareAudio, { passive: true });
document.addEventListener('keydown', prepareAudio);

let wakeLock;
let wakeRequest;
async function syncWakeLock() {
  const wantsLock = getState().active && getState().settings.wakeLock && !document.hidden;
  if (!wantsLock) {
    if (wakeLock && !wakeLock.released) await wakeLock.release().catch(() => {});
    wakeLock = null;
    return;
  }
  if (navigator.wakeLock && (!wakeLock || wakeLock.released) && !wakeRequest) {
    wakeRequest = navigator.wakeLock.request('screen');
    try {
      wakeLock = await wakeRequest;
      if (!(getState().active && getState().settings.wakeLock) || document.hidden) await wakeLock.release();
    } catch { /* the browser or device can decline a lock */ }
    finally { wakeRequest = null; }
  }
}

// 휴식 종료 알림음: 맑은 벨소리 「딩-동-딩」(사인파 + 배음, 부드럽게 사라짐). long이면 한 번 더 울린다
// 음악을 듣는 중이면 음악과 함께 들린다(음악을 끊지 않음). 아이폰 무음 모드에서는 웹 소리가 나지 않는다
function chime(at, freq, vol = 0.3) {
  [[1, vol], [2, vol * 0.28], [3, vol * 0.12]].forEach(([k, v]) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = freq * k;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    o.connect(g).connect(audio.destination);
    o.start(at); o.stop(at + 0.95);
  });
}
function beep(long = false) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const play = () => {
      const t = audio.currentTime + 0.03;
      const notes = [[0, 1318.5], [0.18, 1046.5], [0.36, 1568]]; // E6 · C6 · G6
      (long ? [0, 1.1] : [0]).forEach(d => notes.forEach(([dt, f]) => chime(t + d + dt, f)));
    };
    if (audio.state !== 'running') audio.resume().then(play).catch(() => {});
    else play();
  } catch { /* 소리를 낼 수 없는 환경 */ }
}
// 신호등 소리: 일본 횡단보도 신호처럼 높은 음이 빠르게 떨리는 「삐리리리 · 삐리리」 (직접 합성한 소리)
// 2.5~3.1kHz 사이를 초당 22번 오가며 떨게 해서 「리리리」가 되게 한다. long이면 두 번 반복
function trill(at, len, vol = 0.22) {
  const o = audio.createOscillator(), lfo = audio.createOscillator(), depth = audio.createGain(), g = audio.createGain();
  o.type = 'triangle'; o.frequency.value = 2800;
  lfo.type = 'square'; lfo.frequency.value = 22; depth.gain.value = 320;
  lfo.connect(depth).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
  g.gain.setValueAtTime(vol, at + len - 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(audio.destination);
  o.start(at); lfo.start(at); o.stop(at + len + 0.02); lfo.stop(at + len + 0.02);
}
function signal(long = false) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const play = () => {
      const t = audio.currentTime + 0.03;
      (long ? [0, 1.25] : [0]).forEach(d => { trill(t + d, 0.5); trill(t + d + 0.62, 0.34); }); // 삐리리리 · 삐리리
    };
    if (audio.state !== 'running') audio.resume().then(play).catch(() => {});
    else play();
  } catch { /* 소리를 낼 수 없는 환경 */ }
}
// 짧게 한 번 알릴 때(초과 알림·미리 듣기)도 고른 소리로
const tone = () => (getState().settings.restSound === 'signal' ? signal() : beep());
// 휴식 끝: 설정이 「내 노래」면 저장한 노래 구간, 「신호등」이면 신호등 소리, 아니면(또는 노래가 없으면) 벨소리
async function restSound() {
  if (getState().settings.restSound === 'song') {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== 'running') await audio.resume();
      if (await playSong(audio, 'rest')) return;
    } catch { /* 벨소리로 대신 */ }
  }
  if (getState().settings.restSound === 'signal') signal(true); else beep(true);
}
document.addEventListener('click', async event => {
  const btn = event.target.closest('[data-rest-preview]');
  if (!btn) return;
  prepareAudio();
  if (!audio) return;
  try {
    await audio.resume();
    if (btn.dataset.restPreview === 'song') {
      if (songPlaying('preview')) { stopSong('preview'); return; }
      if (!(await playSong(audio, 'preview'))) toast('노래를 먼저 넣어 주세요', 'warn');
    } else if (btn.dataset.restPreview === 'signal') signal(true);
    else beep();
  } catch { /* audio is optional */ }
});

// 휴식 끝 진동: 짧으면 주머니 속에서 못 느껴서 길게 여러 번 (약 4초). 세기는 웹에서 정할 수 없어 길이로 보완
const VIB_DONE = [700, 200, 700, 200, 700, 200, 1000];
const VIB_NAG = [500, 150, 500, 150, 500];
function vibrate(pattern) {
  if (!getState().settings.vibrate || !navigator.vibrate) return false; // 아이폰 사파리는 진동을 지원하지 않음
  try { navigator.vibrate(0); return navigator.vibrate(pattern); } catch { return false; } // 이전 진동을 멈추고 새로 시작
}
// 화면이 꺼졌거나 다른 앱을 보는 중에는 브라우저가 진동을 막는다 → 알림(진동 포함)으로 대신하고, 돌아오면 한 번 더 울린다
let missedAlert = false;
async function restNotify() {
  const { settings } = getState();
  if (!settings.notify || window.Notification?.permission !== 'granted') return;
  const opts = { body: '다음 세트를 시작하세요', tag: 'zt-rest', renotify: true, requireInteraction: false, vibrate: VIB_DONE, icon: './assets/icons/icon-192.png', badge: './assets/icons/badge-96.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification('휴식 끝 · 다음 세트!', opts); return; }
  } catch { /* 아래로 */ }
  try { new Notification('휴식 끝 · 다음 세트!', opts); } catch { /* 안드로이드 크롬은 이 방식을 막는다 */ }
}
document.addEventListener('visibilitychange', () => {
  // 앱으로 돌아오면 잠금 화면에 쌓인 휴식 알림은 치운다
  if (!document.hidden) navigator.serviceWorker?.getRegistration().then(reg => reg?.getNotifications()).then(list => list?.forEach(n => n.tag?.startsWith('zt-rest') && n.close())).catch(() => {});
  if (document.hidden || !missedAlert) return;
  missedAlert = false;
  const s = getState().active;
  if (s?.rest && restTiming(s).ended) vibrate(VIB_DONE);
});

// 초과된 뒤에도 15초마다 한 번씩 최대 4번 더 알린다 (휴식을 끝내거나 시간을 늘리면 멈춤)
let nag = null;
function restNag(s, overtime) {
  const key = s.rest.startedAt;
  if (nag?.key !== key) nag = { key, n: 0 };
  const due = Math.floor(overtime / 15);
  if (overtime > 75 || due <= nag.n || nag.n >= 4) return;
  nag.n = due;
  const { settings } = getState();
  vibrate(VIB_NAG);
  if (settings.sound && !songPlaying('rest')) tone();
}

function restDone() {
  const { settings } = getState();
  nag = null;
  if (!document.hidden) vibrate(VIB_DONE);
  if (document.hidden && settings.vibrate) missedAlert = true;
  if (settings.sound) restSound();
  if (!document.querySelector('dialog.rest-dock[open]')) toast('휴식 끝 · 다음 세트!', 'lime');
  // 서버 푸시가 예약돼 있으면 그쪽이 알리므로 겹치지 않게 기기 알림은 생략
  if (document.hidden && !restPushArmed(getState().active)) restNotify();
}

let keepSongUntil = 0;
// ---------- 타이머 표시 (화면 재렌더 없이 숫자만 갱신) ----------
function tick() {
  const s = getState().active;
  if (!s?.rest && Date.now() > keepSongUntil) stopSong('rest'); // 휴식을 끝내면 노래도 멈춘다 (자동으로 넘어간 경우엔 끝까지)
  if (!s) return;
  const el = clock(elapsedSec(s));
  document.querySelectorAll('[data-clock="elapsed"]').forEach(x => { if (x.textContent !== el) x.textContent = el; });
  if (s.rest) {
    const { left, ended, overtime, paused } = restTiming(s);
    const value = ended ? `+${clock(overtime)}` : clock(left);
    document.querySelectorAll('[data-clock="rest"]').forEach(x => { if (x.textContent !== value) x.textContent = value; });
    document.querySelector('.rest-inner')?.style.setProperty('--p', Math.min(1, s.rest.total ? left / s.rest.total : 0));
    const dock = document.querySelector('.rest-dock');
    dock?.classList.toggle('ending', left > 0 && left <= 10);
    dock?.classList.toggle('expired', ended);
    const label = dock?.querySelector('[data-rest-label]');
    const status = ended ? '휴식 끝 · 다음 세트!' : paused ? '휴식 일시정지' : '남은 휴식';
    if (label && label.textContent !== status) label.textContent = status;
    const less = dock?.querySelector('#rest-less');
    if (less) less.disabled = ended;
    if (ended && !paused && !s.rest.alerted) { workout.markRestAlerted(); restDone(); }
    // 휴식 화면의 「휴식 끝나면 자동으로 다음 세트」가 켜져 있으면 끝나자마자(알림 다음 틱) 기록 화면으로 넘어간다 — 끄면 버튼을 누를 때까지 초과 시간을 센다
    else if (ended && !paused && getState().settings.restAutoNext !== false) { const full = dock?.classList.contains('full'); keepSongUntil = Date.now() + 25000; workout.skipRest(); if (full) toast('휴식 끝 · 다음 세트 시작!', 'lime'); }
    else if (ended && !paused && overtime >= 15) restNag(s, overtime);
  }
}

// ---------- 시작 ----------
onSaveError(() => toast('저장 공간이 부족해 저장하지 못했습니다. 데이터를 내보내 백업하세요', 'warn'));
restoreCatalog();
initState(globalThis.localStorage, mirror);
initAccountSync();
// 기록 보호: localStorage가 비워졌으면 IndexedDB 사본으로 되살리고, 아니면 사본을 최신으로 맞춘다
(async () => {
  const keys = Object.values(KEYS).filter(k => k !== KEYS.legacy);
  try {
    if (await restoreIfWiped(localStorage, keys, [KEYS.sessions, KEYS.active, KEYS.routines])) {
      try { sessionStorage.setItem('yongwon-gym-restored', '1'); } catch { /* 무시 */ }
      location.reload();
      return;
    }
  } catch { /* 복구 실패 시 현재 상태로 계속 */ }
  mirrorAll(localStorage, keys);
  startMirror();
  try { if (sessionStorage.getItem('yongwon-gym-restored')) { sessionStorage.removeItem('yongwon-gym-restored'); toast('브라우저가 지운 운동 기록을 기기 안 사본에서 복구했습니다'); } } catch { /* 무시 */ }
})();
window.addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNow(); });
// 운동을 기록하기 시작하면 저장 공간을 지워지지 않게 요청
subscribe(ev => {
  if (ev.started) requestPersist();
  // 운동을 끝내면 기기 안 사본(IndexedDB)도 바로 맞춰, 앱이 곧바로 닫혀도 끝낸 기록이 남게
  if (ev.finished || ev.saved) void flushNow();
});
if (getState().sessions.length || installEnv().standalone) requestPersist();
// 네트워크 상태 안내: 운동 기록은 기기에 저장되므로 끊겨도 계속 기록 가능
window.addEventListener('offline', () => toast('오프라인입니다. 운동 기록은 이 기기에 계속 저장됩니다'));
window.addEventListener('online', () => toast('다시 연결되었습니다'));
initSheet();
initSortable(viewEl);
initInstall();
// 홈 화면 앱으로 실행 중이면 표시 (상태 표시줄 영역 등 CSS 분기)
document.documentElement.classList.toggle('standalone', installEnv().standalone);
// 휴대폰 키보드가 올라오면 하단 메뉴·고정 버튼이 입력칸을 가리지 않도록 숨김
if (window.visualViewport) {
  const vv = window.visualViewport;
  const onVV = () => document.body.classList.toggle('kb-open', vv.height < window.innerHeight * 0.78 && /input|textarea|select/i.test(document.activeElement?.tagName || ''));
  vv.addEventListener('resize', onVV);
  document.addEventListener('focusout', () => setTimeout(onVV, 120));
}
// 저장된 타이머는 화면이 닫힌 시간도 포함해 계산한다.


const applyTheme = () => {
  const t = getState().settings.theme;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
};
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

subscribe(ev => {
  if (ev.changed === 'settings' || ev.external) applyTheme();
  void syncWakeLock();
  if (ev.external && !sheetOpen()) toast('다른 창에서 바뀐 기록을 반영했습니다');
  renderView();
  // 운동을 마치거나 기록을 추가해 레벨이 오르면 연출 (계산은 기록이 바뀔 때만 다시 함, 미리보기 창에서는 생략)
  if (!inPreview && !gate) checkLevelUp(getState(), !!ev.remote);
});
onAdmin(() => { if (route?.id === 'admin') renderView(); else renderNav(); });
onSocial(() => { if (route) renderView(); if (social.status !== 'in') resetPush(); else autoRegisterPush(); void syncRestPush(getState().active, { notify: getState().settings.notify }); });
// 휴식이 시작·조절·종료될 때마다 서버의 「휴식 끝 알림」 예약을 맞춘다 (화면이 꺼져도 알림이 오게)
subscribe(() => { void syncRestPush(getState().active, { notify: getState().settings.notify }); });
// 「지금 운동 중」 변화는 크루·홈 화면에만 반영 (운동 기록 중인 화면은 다시 그리지 않는다)
onLive(() => { if ((route?.id === 'community' || route?.id === 'home') && !sheetOpen()) renderView(); });
onAccount(() => { if (route?.id === 'mypage' && !gate) renderView(); });
window.addEventListener('hashchange', navigate);
if (isAdminReturn()) { history.replaceState(null, '', `${location.pathname}${location.search}#/admin`); initAdmin(); }
else if (!location.hash) history.replaceState(null, '', '#/home');
navigate();
if (!inPreview) checkLevelUp(getState());
setInterval(tick, 250);
if (navigator.serviceWorker) {
  // 알림을 눌렀을 때 서비스워커가 갈 화면을 알려 준다 (예: 크루 모임 알림 → #/community?tab=meet)
  navigator.serviceWorker.addEventListener('message', e => { const h = e.data?.type === 'open' && String(e.data.hash || ''); if (h && h.startsWith('#/')) location.hash = h; });
  window.addEventListener('load', () => navigator.serviceWorker.register(`./gym-worker.js?v=${APP_VERSION}`).catch(() => {}));
}
// 안드로이드는 홈 화면 앱을 닫아도 뒤에 살아 있다가 그대로 다시 열린다 → 옛 버전 그대로라 새 기능·업데이트 소식이 안 떴다.
// 뒤에 5분 넘게 있다가 돌아오면 서버 버전을 확인하고, 새 버전이면 다시 불러온다(로딩 화면 → 업데이트 알림). 운동 기록 화면에서는 건드리지 않는다.
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (inPreview || away < 5 * 60000) return;
  navigator.serviceWorker?.getRegistration().then(reg => reg?.update()).catch(() => {});
  const v = await latestVersion();
  // 글을 쓰는 중(입력 칸에 커서)이거나 아래에서 올라온 창·대화상자가 열려 있으면 쓰던 내용이 날아가므로 미룬다 — 다음에 돌아올 때 다시 확인
  const busy = /input|textarea|select/i.test(document.activeElement?.tagName || '') || sheetOpen() || !!document.querySelector('dialog[open]');
  if (v && isNewerVersion(v, APP_VERSION) && !document.hidden && !gate && !busy && !document.body.classList.contains('is-training')) location.reload();
});
initSocial();
// 로딩 화면(index.html #splash): 로고는 곧바로 포스터로 바뀌고(약 0.5초), 포스터·로딩 막대를 약 2.5초 보여 준 뒤 홈 사진이 준비되면 막대를 채우고 사라진다 (늦어도 5초)
{
  const splash = document.getElementById('splash');
  if (splash) {
    const ver = document.getElementById('splash-ver');
    if (ver) ver.textContent = `v${APP_VERSION}`;
    const since = () => performance.now();
    const photo = document.querySelector('.hm-athlete');
    const ready = photo && !photo.complete ? new Promise(r => { photo.addEventListener('load', r, { once: true }); photo.addEventListener('error', r, { once: true }); }) : Promise.resolve();
    const minWait = new Promise(r => setTimeout(r, Math.max(0, (inPreview ? 0 : 2900) - since())));
    const maxWait = new Promise(r => setTimeout(r, Math.max(0, 5000 - since())));
    Promise.race([Promise.all([minWait, ready.then(() => photo?.decode?.().catch(() => {}))]), maxWait]).then(() => {
      splash.classList.add('done');
      setTimeout(() => { splash.classList.add('out'); syncThemeColor(); }, 250);
      setTimeout(() => splash.remove(), 750);
      // 새 버전 알림: 로딩 화면이 사라진 뒤 잠깐 (로그인 화면·운동 기록 중·설치 안내가 떠 있으면 비켜 있다가)
      if (!inPreview) setTimeout(() => initUpdates({
        isNewUser: !getState().sessions?.length,
        blocked: () => !!gate || document.body.classList.contains('is-training') || !!document.querySelector('#ig-root.open') || document.hidden,
      }), 1200);
    });
  }
}
// 관리자 세션이 저장돼 있으면 복원해 상단에 ADMIN MODE 버튼을 보인다 (관리자 화면에서는 화면이 직접 복원)
try { if (localStorage.getItem('yongwon-gym-admin-auth')) initAdmin(); } catch { /* storage can be disabled */ }
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); void syncWakeLock(); });
void syncWakeLock();

// 날짜가 바뀌면 화면 갱신
let lastDay = new Date().toDateString();
setInterval(() => {
  const d = new Date().toDateString();
  if (d !== lastDay) { lastDay = d; renderView(); }
}, 60000);

window.ZT = { getState };
