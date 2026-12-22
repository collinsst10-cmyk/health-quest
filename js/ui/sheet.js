// 바텀 시트(모바일) / 가운데 대화상자(PC). 한 번에 하나만 열린다.
// render()는 시트 본문 HTML을 돌려주고, onAction이 true를 돌려주면 다시 그린다.
import { esc } from '../utils/dom.js';
import { icon } from './components.js';

let cur = null;
let backTo = null;   // 시트를 연 버튼 — 닫으면 키보드·화면 읽기 위치를 여기로 돌려준다
let watcher = null;  // 안드로이드 뒤로 가기 감지
const root = () => document.getElementById('sheet');

// 시트가 떠 있는 동안 뒤 화면은 누르거나 읽히지 않게 (키보드 Tab·화면 읽기가 시트 밖으로 새지 않게)
const behind = on => ['.topbar', '#nav', '#view', '#active-bar'].forEach(s => document.querySelector(s)?.toggleAttribute('inert', on));

// 안드로이드의 뒤로 가기: 예전에는 시트가 떠 있는 채로 뒤 화면이 바뀌었다 → 시트만 닫는다 (지원하는 브라우저만)
function watchBack() {
  watcher?.destroy();
  watcher = null;
  if (!('CloseWatcher' in window)) return;
  try { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; closeSheet(); }; } catch { /* 미지원 */ }
}

/**
 * full: 휴대폰에서 화면 전체를 쓰는 화면(운동 선택 등). 왼쪽 뒤로가기 화살표로 닫는다.
 * head: 머리줄 오른쪽 버튼 { label, action } — 누르면 onAction(action)으로 전달
 */
export function openSheet({ title, render, onAction = () => false, onInput = null, onClose = null, wide = false, full = false, head = null }) {
  // 다른 시트가 열려 있으면 닫는다. 그 시트를 기다리던 choose·confirmSheet·promptSheet도 「취소」로 끝나게 onClose를 부른다
  // (예전에는 조용히 닫아 기다리던 쪽이 영영 끝나지 않았다)
  if (cur) closeSheet();
  const from = document.activeElement;
  backTo = from && from !== document.body && !from.matches('input, textarea') ? { el: from, id: from.id, action: from.dataset?.action, key: from.dataset?.v ?? from.dataset?.id } : null;
  cur = { title, render, onAction, onInput, onClose, wide, full };
  const el = root();
  el.innerHTML = `<div class="sheet-backdrop" data-sheet-close></div>
    <section class="sheet ${wide ? 'wide' : ''} ${full ? 'full' : ''}" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(title)}">
      <div class="sheet-grip" aria-hidden="true"></div>
      ${full
        ? `<header class="sheet-head full-head"><button type="button" class="icon-btn" data-sheet-close aria-label="뒤로">${icon('back')}</button><h2>${esc(title)}</h2>${head ? `<button type="button" class="head-act" data-action="${esc(head.action)}">${esc(head.label)}</button>` : '<span></span>'}</header>`
        : `<header class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-sheet-close aria-label="닫기">${icon('x')}</button></header>`}
      <div class="sheet-body"></div>
    </section>`;
  el.classList.add('open');
  document.body.classList.add('sheet-open');
  behind(true);
  watchBack();
  renderSheet();
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { if (cur && !el.contains(document.activeElement)) (el.querySelector('[autofocus]') || el.querySelector('.sheet'))?.focus({ preventScroll: true }); }, 60);
}

export function renderSheet() {
  if (!cur) return;
  const body = root().querySelector('.sheet-body');
  const scroll = body.scrollTop;
  const active = document.activeElement;
  const keepId = active && body.contains(active) && active.id;
  const caret = keepId ? [active.selectionStart, active.selectionEnd] : null;
  // 가로로 넘기는 칩 줄은 다시 그려도 보던 위치를 유지
  const xs = new Map([...body.querySelectorAll('[data-x]')].map(x => [x.dataset.x, x.scrollLeft]));
  body.innerHTML = cur.render();
  body.scrollTop = scroll;
  body.querySelectorAll('[data-x]').forEach(x => { x.scrollLeft = xs.get(x.dataset.x) || 0; });
  if (keepId) {
    const el = body.querySelector(`#${CSS.escape(keepId)}`);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(...caret); } catch { /* 일부 입력은 커서 위치를 지원하지 않음 */ } }
  }
}

export function closeSheet(silent = false) {
  if (!cur) return;
  const c = cur;
  cur = null;
  const el = root();
  el.classList.remove('show');
  document.body.classList.remove('sheet-open');
  behind(false);
  watcher?.destroy();
  watcher = null;
  returnFocus();
  setTimeout(() => { if (!cur) { el.classList.remove('open'); el.innerHTML = ''; } }, 220);
  if (!silent) c.onClose?.();
}

// 화면이 다시 그려져 버튼이 새것으로 바뀌었을 수 있어, 없으면 같은 동작의 버튼을 찾는다
function returnFocus() {
  const b = backTo;
  backTo = null;
  if (!b) return;
  setTimeout(() => {
    if (cur || (document.activeElement && document.activeElement !== document.body && document.activeElement.isConnected && !root().contains(document.activeElement))) return;
    const el = b.el.isConnected ? b.el : (b.id && document.getElementById(b.id))
      || (b.action && [...document.querySelectorAll(`[data-action="${CSS.escape(b.action)}"]`)].find(x => (x.dataset.v ?? x.dataset.id) === b.key));
    el?.focus?.({ preventScroll: true });
  }, 0);
}

export const sheetOpen = () => !!cur;

export function initSheet() {
  const el = root();
  el.addEventListener('click', e => {
    if (e.target.closest('[data-sheet-close]')) { closeSheet(); return; }
    const a = e.target.closest('[data-action]');
    if (!a || !cur) return;
    const r = cur.onAction(a.dataset.action, a, el);
    if (r === 'close') closeSheet();
    else if (r) renderSheet();
  });
  el.addEventListener('input', e => {
    if (!cur?.onInput) return;
    if (cur.onInput(e.target, el)) renderSheet();
  });
  el.addEventListener('change', e => {
    if (!cur?.onInput || e.target.type === 'text' || e.target.type === 'search') return;
    if (cur.onInput(e.target, el, true)) renderSheet();
  });
  el.addEventListener('submit', e => {
    e.preventDefault();
    if (!cur) return;
    const r = cur.onAction('submit', e.target, el);
    if (r === 'close') closeSheet();
    else if (r) renderSheet();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) closeSheet(); });
}

/** 선택지 시트 (간단한 액션 목록) */
export function choose(title, options) {
  return new Promise(resolve => {
    let picked = null;
    openSheet({
      title,
      render: () => `<div class="menu-list">${options.map((o, i) => o.sep ? '<hr>' : `<button type="button" class="menu-item ${o.danger ? 'danger' : ''} ${o.active ? 'active' : ''}" data-action="pick" data-i="${i}">${o.icon ? icon(o.icon) : ''}<span>${esc(o.label)}</span>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</button>`).join('')}</div>`,
      onAction: (a, el) => { if (a === 'pick') { picked = options[+el.dataset.i].value; resolve(picked); return 'close'; } return false; },
      onClose: () => { if (picked == null) resolve(null); },
    });
  });
}

/** 확인 대화상자 */
export function confirmSheet(title, message, { ok = '확인', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    openSheet({
      title,
      render: () => `<p class="sheet-msg">${esc(message)}</p><div class="btn-row"><button type="button" class="btn ghost" data-action="no">취소</button><button type="button" class="btn ${danger ? 'danger solid' : 'primary'}" data-action="yes">${esc(ok)}</button></div>`,
      onAction: a => { done = true; resolve(a === 'yes'); return 'close'; },
      onClose: () => { if (!done) resolve(false); },
    });
  });
}

/** 한 줄 입력 대화상자 */
export function promptSheet(title, { value = '', placeholder = '', ok = '저장', multiline = false, maxlength = 200, type = 'text' } = {}) {
  return new Promise(resolve => {
    let done = false;
    openSheet({
      title,
      render: () => `<form class="prompt-form">${multiline
        ? `<textarea id="prompt-v" class="input" rows="4" maxlength="${maxlength}" placeholder="${esc(placeholder)}" autofocus>${esc(value)}</textarea>`
        : `<input id="prompt-v" class="input" type="${type === 'password' ? 'password' : 'text'}" ${type === 'password' ? 'autocomplete="new-password"' : ''} maxlength="${maxlength}" placeholder="${esc(placeholder)}" value="${esc(value)}" autofocus>`}
        <div class="btn-row"><button type="button" class="btn ghost" data-sheet-close>취소</button><button class="btn primary">${esc(ok)}</button></div></form>`,
      onAction: (a, el, root) => {
        if (a !== 'submit') return false;
        done = true; resolve(root.querySelector('#prompt-v').value); return 'close';
      },
      onClose: () => { if (!done) resolve(null); },
    });
  });
}
