// 용원헬스(YONGWON GYM) — 앱 진입점: 상태 초기화, 라우팅, 전역 이벤트 위임, 운동·휴식 타이머
import { initState, getState, subscribe, workout, elapsedSec, restLeft, onSaveError } from './js/workout/state.js';
import { ROUTES, currentRoute } from './js/router.js';
import { icon, toast } from './js/ui/components.js';
import { initSheet, sheetOpen } from './js/ui/sheet.js';
import { initSortable } from './js/ui/sortable.js';
import { clock } from './js/ui/format.js';
import { esc } from './js/utils/dom.js';
import { initSocial, onSocial, social } from './js/social/social.js';

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const topActions = document.getElementById('top-actions');
const activeBar = document.getElementById('active-bar');
let route = null;
let params = new URLSearchParams();

function renderNav() {
  navEl.innerHTML = ROUTES.map(r => `
    <a href="#/${r.id}" class="nav-item ${r.mobile ? '' : 'desk-only'}" data-route="${r.id}" ${r === route ? 'aria-current="page"' : ''}>
      ${icon(r.icon)}<span class="nav-en">${r.en}</span><span class="nav-ko">${r.ko}</span>
      ${r.id === 'training' && getState().active ? '<i class="live-dot" aria-label="운동 중"></i>' : ''}${r.id === 'community' && social.incoming ? `<i class="nav-badge" aria-label="받은 친구 요청 ${social.incoming}건">${social.incoming}</i>` : ''}
    </a>`).join('');
  const { profile } = getState();
  topActions.innerHTML = `
    <a href="#/community" class="top-btn mob-only ${route?.id === 'community' ? 'on' : ''}" aria-label="커뮤니티">${icon('community')}${social.incoming ? '<i class="nav-badge"></i>' : ''}</a>
    <a href="#/mypage" class="top-avatar ${route?.id === 'mypage' ? 'on' : ''}" aria-label="마이페이지">${profile.photo ? `<img src="${esc(profile.photo)}" alt="">` : esc((profile.nickname || '나').slice(0, 1))}</a>`;
}

function renderActiveBar() {
  const s = getState().active;
  const show = s && route?.id !== 'training';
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

function renderView({ animate = false } = {}) {
  const state = getState();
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
  renderNav();
  renderActiveBar();
}

function navigate() {
  const next = currentRoute();
  const changed = next.route !== route;
  const go = () => {
    route = next.route;
    params = next.params;
    document.title = `${route.ko} · 용원헬스`;
    document.body.dataset.route = route.id;
    route.view.onEnter?.(params, getState());
    renderView({ animate: changed && !document.startViewTransition });
    if (changed) { window.scrollTo(0, 0); viewEl.focus({ preventScroll: true }); }
  };
  if (changed && route && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // 빠르게 메뉴를 옮기거나 화면 크기가 바뀌면 전환이 취소되는데, 이는 정상이므로 오류로 남기지 않는다
    const t = document.startViewTransition(go);
    [t.ready, t.finished, t.updateCallbackDone].forEach(p => p?.catch(() => {}));
  }
  else go();
}

// ---------- 전역 이벤트 위임 ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || !viewEl.contains(el)) return;
  if (route.view.onAction?.(el.dataset.action, el, viewEl, getState(), params)) renderView();
});
document.addEventListener('input', e => {
  if (!viewEl.contains(e.target)) return;
  route.view.onInput?.(e.target, viewEl, getState());
});
document.addEventListener('change', async e => {
  const el = e.target.closest('[data-change]');
  if (!el || !viewEl.contains(el)) return;
  if (await route.view.onChange?.(el.dataset.change, el, viewEl, getState())) renderView();
});
document.addEventListener('submit', e => {
  if (!viewEl.contains(e.target)) return;
  e.preventDefault();
  if (route.view.onSubmit?.(e.target, viewEl, getState())) renderView();
});
viewEl.addEventListener('sorted', e => { if (route.view.onSort?.(e.detail.name, e.detail.from, e.detail.to, getState())) renderView(); });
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
function beep() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = i === 2 ? 1180 : 880;
      g.gain.setValueAtTime(0.0001, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.18);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.2);
    });
  } catch { /* 소리를 낼 수 없는 환경 */ }
}
function restDone() {
  const { settings } = getState();
  if (settings.vibrate) navigator.vibrate?.([200, 100, 200]);
  if (settings.sound) beep();
  toast('휴식 종료 — 다음 세트!', 'lime');
  if (document.hidden && settings.notify && window.Notification?.permission === 'granted') {
    try { new Notification('휴식 종료', { body: '다음 세트를 시작하세요', tag: 'zt-rest' }); } catch { /* 일부 브라우저는 페이지 알림 미지원 */ }
  }
}

// ---------- 타이머 표시 (화면 재렌더 없이 숫자만 갱신) ----------
function tick() {
  const s = getState().active;
  if (!s) return;
  const el = clock(elapsedSec(s));
  document.querySelectorAll('[data-clock="elapsed"]').forEach(x => { if (x.textContent !== el) x.textContent = el; });
  if (s.rest) {
    const left = restLeft(s);
    document.querySelectorAll('[data-clock="rest"]').forEach(x => { x.textContent = clock(left); });
    document.querySelector('.rest-inner')?.style.setProperty('--p', s.rest.total ? left / s.rest.total : 0);
    if (left <= 0 && s.rest.pausedLeft == null) { workout.skipRest(); restDone(); }
  }
}

// ---------- 시작 ----------
onSaveError(() => toast('저장 공간이 부족해 저장하지 못했습니다. 데이터를 내보내 백업하세요', 'warn'));
initState();
initSheet();
initSortable(viewEl);
// 재접속 시 이미 끝난 휴식은 알림 없이 정리
{ const s = getState().active; if (s?.rest && s.rest.pausedLeft == null && restLeft(s) <= 0) workout.skipRest(true); }

const applyTheme = () => {
  const t = getState().settings.theme;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
};
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

subscribe(ev => {
  if (ev.changed === 'settings') applyTheme();
  if (ev.external && !sheetOpen()) toast('다른 창에서 바뀐 기록을 반영했습니다');
  renderView();
});
onSocial(() => { if (route) renderView(); });
window.addEventListener('hashchange', navigate);
if (!location.hash) history.replaceState(null, '', '#/home');
navigate();
setInterval(tick, 250);
initSocial();
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

// 날짜가 바뀌면 화면 갱신
let lastDay = new Date().toDateString();
setInterval(() => {
  const d = new Date().toDateString();
  if (d !== lastDay) { lastDay = d; renderView(); }
}, 60000);

window.ZT = { getState };
