// 관리자모드 — 회원 화면을 휴대폰 크기 틀 안에서 미리보기.
// 관리자 화면이 다시 그려져도 미리보기(iframe)가 새로고침되지 않도록 body 아래 별도 요소로 둔다.
import { esc } from '../utils/dom.js';

const DEVICES = [
  ['iphone', 'iPhone 15 · 393×852', 393, 852],
  ['iphone-se', 'iPhone SE · 375×667', 375, 667],
  ['galaxy', 'Galaxy S24 · 360×780', 360, 780],
  ['galaxy-plus', 'Galaxy S24+ · 384×832', 384, 832],
  ['fold', 'Galaxy Fold 펼침 · 673×841', 673, 841],
  ['tablet', '태블릿 · 768×1024', 768, 1024],
];
const PAGES = [['home', '홈'], ['training', '운동'], ['history', '운동일지'], ['analytics', '운동분석'], ['mypage', '마이페이지'], ['community', '커뮤니티']];
const KEY = 'yongwon-gym-admin-preview';

let el = null;
let pref = { device: 'iphone', page: 'home', rotate: false };
try { pref = { ...pref, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* storage can be disabled */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* ignore */ } };

const device = () => DEVICES.find(d => d[0] === pref.device) || DEVICES[0];
const size = () => { const [, , w, h] = device(); return pref.rotate ? [h, w] : [w, h]; };
const appUrl = page => new URL(`./#/${page}`, location.href).href;

export const previewOpen = () => !!el;

export function toggleMobilePreview() { if (el) closeMobilePreview(); else openMobilePreview(); }

export function closeMobilePreview() {
  if (!el) return;
  el.remove();
  el = null;
  window.removeEventListener('resize', fit);
  document.removeEventListener('keydown', onKey);
  document.body.classList.remove('has-mpreview');
}

function onKey(e) { if (e.key === 'Escape' && el) closeMobilePreview(); }

export function openMobilePreview() {
  if (el) return;
  const [w, h] = size();
  el = document.createElement('aside');
  el.className = 'mpreview';
  el.setAttribute('aria-label', '모바일 미리보기');
  el.innerHTML = `
    <div class="mpreview-bar">
      <b>모바일 미리보기</b>
      <select class="input" data-mp="page" aria-label="미리볼 화면">${PAGES.map(([id, label]) => `<option value="${id}" ${id === pref.page ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
      <select class="input" data-mp="device" aria-label="기기 크기">${DEVICES.map(([id, label]) => `<option value="${id}" ${id === pref.device ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
      <div class="mpreview-tools">
        <button type="button" class="btn ghost sm" data-mp="rotate" aria-pressed="${pref.rotate}">가로/세로</button>
        <button type="button" class="btn ghost sm" data-mp="reload">새로고침</button>
        <a class="btn ghost sm" data-mp="open" href="${esc(appUrl(pref.page))}" target="_blank" rel="noopener">새 창</a>
        <button type="button" class="btn ghost sm" data-mp="close" aria-label="미리보기 닫기">닫기</button>
      </div>
    </div>
    <div class="mpreview-stage">
      <div class="mpreview-phone" style="width:${w}px;height:${h}px">
        <iframe title="회원 화면 모바일 미리보기" src="${esc(appUrl(pref.page))}" width="${w}" height="${h}"></iframe>
      </div>
    </div>
    <p class="mpreview-note">실제 이 기기의 기록 데이터로 보여주는 화면입니다. 미리보기에서 바꾼 내용도 저장됩니다.</p>`;
  document.body.append(el);
  document.body.classList.add('has-mpreview');
  el.addEventListener('change', onChange);
  el.addEventListener('click', onClick);
  window.addEventListener('resize', fit);
  document.addEventListener('keydown', onKey);
  el.querySelector('iframe').addEventListener('load', syncPage);
  fit();
}

function frame() { return el?.querySelector('iframe'); }

// 미리보기 안에서 메뉴를 옮기면 위쪽 화면 선택도 따라간다
function syncPage() {
  const win = frame()?.contentWindow;
  if (!win) return;
  const update = () => {
    const page = win.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
    const sel = el?.querySelector('[data-mp="page"]');
    if (sel && PAGES.some(p => p[0] === page)) sel.value = page;
    const open = el?.querySelector('[data-mp="open"]');
    if (open) open.href = win.location.href;
  };
  try { win.addEventListener('hashchange', update); update(); } catch { /* 다른 출처면 무시 */ }
}

function onChange(e) {
  const kind = e.target.dataset.mp;
  if (kind === 'page') {
    pref.page = e.target.value; save();
    const win = frame()?.contentWindow;
    try { win.location.hash = `#/${pref.page}`; } catch { frame().src = appUrl(pref.page); }
  } else if (kind === 'device') {
    pref.device = e.target.value; save(); resize();
  }
}

function onClick(e) {
  const btn = e.target.closest('[data-mp]');
  if (!btn || btn.tagName === 'SELECT') return;
  const kind = btn.dataset.mp;
  if (kind === 'close') closeMobilePreview();
  else if (kind === 'reload') { try { frame().contentWindow.location.reload(); } catch { frame().src = frame().src; } }
  else if (kind === 'rotate') { pref.rotate = !pref.rotate; save(); btn.setAttribute('aria-pressed', pref.rotate); resize(); }
}

function resize() {
  const [w, h] = size();
  const phone = el.querySelector('.mpreview-phone');
  phone.style.width = `${w}px`; phone.style.height = `${h}px`;
  const f = frame(); f.width = w; f.height = h;
  fit();
}

// 화면이 작으면 휴대폰 틀 전체를 비율 그대로 축소한다
function fit() {
  if (!el) return;
  const stage = el.querySelector('.mpreview-stage');
  const phone = el.querySelector('.mpreview-phone');
  const [w, h] = size();
  const pad = 28; // 틀 테두리 여유
  const scale = Math.min(1, (stage.clientWidth - 8) / (w + pad), (stage.clientHeight - 8) / (h + pad));
  phone.style.transform = `scale(${Math.max(0.3, scale)})`;
  phone.style.marginBottom = `${-(h + pad) * (1 - scale)}px`;
  phone.style.marginRight = `${-(w + pad) * (1 - scale)}px`;
  el.querySelector('.mpreview-note').dataset.scale = scale < 1 ? `${Math.round(scale * 100)}% 축소` : '';
}
