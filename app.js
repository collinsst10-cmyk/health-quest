// Z-TRAINING — 앱 진입점: 상태 초기화, 라우팅, 전역 이벤트 위임
import { initState, getState, subscribe, actions } from './js/state.js';
import { ROUTES, currentRoute } from './js/router.js';
import { icon, playEvents, toast } from './js/ui/components.js';
import { esc, fmt } from './js/utils/dom.js';
import { ENTRY_TYPES } from './js/data/entryTypes.js';

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const hudEl = document.getElementById('hud-mini');
let route = null;

function renderNav() {
  navEl.innerHTML = ROUTES.map(r => `
    <a href="#/${r.id}" class="nav-item" data-route="${r.id}" ${r === route ? 'aria-current="page"' : ''}>
      ${icon(r.icon)}<span class="nav-en">${r.en}</span><span class="nav-ko">${r.ko}</span>
    </a>`).join('');
}

function renderHud() {
  const { game: g } = getState();
  hudEl.innerHTML = `
    <span class="hud-lv">LV<b>${g.level.lv}</b></span>
    <span class="hud-exp" title="EXP ${g.level.cur}/${g.level.need}"><i style="width:${(g.level.cur / g.level.need) * 100}%"></i></span>
    <span class="hud-bp" style="--c:${g.tier.color}"><small>BP</small>${fmt(g.bp.total)}</span>`;
}

function renderView({ animate = false } = {}) {
  const state = getState();
  route.view.render(viewEl, state);
  if (animate) {
    viewEl.classList.remove('enter');
    void viewEl.offsetWidth;
    viewEl.classList.add('enter');
  }
  renderHud();
}

function navigate() {
  const next = currentRoute();
  const changed = next !== route;
  route = next;
  document.title = `${route.en} · Z-TRAINING`;
  document.body.dataset.route = route.id;
  renderNav();
  renderView({ animate: changed });
  if (changed) { window.scrollTo(0, 0); viewEl.focus({ preventScroll: true }); }
}

// ---------- 전역 이벤트 위임 ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || !viewEl.contains(el)) return;
  const action = el.dataset.action;
  if (action === 'delete-entry') {
    const entry = getState().entries.find(x => x.id === el.dataset.id);
    if (entry && confirm(`「${ENTRY_TYPES[entry.type].title(entry.data)}」 기록을 삭제할까?`)) {
      actions.deleteEntry(entry.id);
      toast('기록을 삭제했다');
    }
    return;
  }
  if (route.view.onAction?.(action, el, viewEl, getState())) renderView();
});

document.addEventListener('submit', e => {
  if (!viewEl.contains(e.target)) return;
  e.preventDefault();
  route.view.onSubmit?.(e.target, viewEl, getState());
});

document.addEventListener('change', async e => {
  const el = e.target.closest('[data-change]');
  if (!el || !viewEl.contains(el)) return;
  if (await route.view.onChange?.(el.dataset.change, el, viewEl, getState())) renderView();
});

// ---------- 시작 ----------
initState();
subscribe(events => {
  renderView();
  playEvents(events);
});
window.addEventListener('hashchange', navigate);
if (!location.hash) history.replaceState(null, '', '#/home');
navigate();

// 자정이 지나 날짜가 바뀌면 화면을 갱신
let lastDay = getState().game.today;
setInterval(() => {
  const today = getState().game.today;
  if (today !== lastDay) { lastDay = today; renderView(); }
}, 60000);

// 디버그/확장용
window.ZT = { getState, actions, esc };
