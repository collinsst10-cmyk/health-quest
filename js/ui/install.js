// 앱 설치(PWA) 안내 — 환경 감지, 설치 배너, 설치 방법 시트.
// 일반 브라우저의 주소창은 숨길 수 없으므로, 홈 화면에 설치해 독립 실행하도록 안내만 한다.
import { esc } from '../utils/dom.js';
import { icon, toast } from './components.js';
import { openSheet } from './sheet.js';

const KEY = 'yongwon-gym-install';
let deferred = null; // Android Chrome 설치 프롬프트
let bar = null;
const listeners = new Set();

const ua = () => navigator.userAgent || '';
export function installEnv() {
  const u = ua();
  const ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(u);
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const kakao = /KAKAOTALK/i.test(u);
  const inApp = kakao || /Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(inapp|DaumApps|everytimeApp|BAND\//i.test(u);
  const iosBrowser = ios && !inApp ? (/CriOS/.test(u) ? 'chrome' : /FxiOS|EdgiOS|Whale/.test(u) ? 'other' : 'safari') : '';
  return { ios, android, standalone, kakao, inApp, iosBrowser, mobile: ios || android || matchMedia('(pointer: coarse)').matches, canPrompt: !!deferred };
}

function pref() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function savePref(p) { try { localStorage.setItem(KEY, JSON.stringify({ ...pref(), ...p })); } catch { /* storage can be disabled */ } }
const hidden = () => { const p = pref(); return p.never || (p.until && Date.now() < p.until); };

/** 카카오톡 등 인앱 브라우저에서 기본 브라우저로 다시 열기 */
export function openExternal() {
  const url = location.href;
  const env = installEnv();
  if (env.kakao) { location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`; return; }
  if (env.android) { location.href = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`; return; }
  copyLink();
}
async function copyLink() {
  try { await navigator.clipboard.writeText(location.href); toast('주소를 복사했습니다. Safari에 붙여넣어 여세요'); }
  catch { toast('오른쪽 아래 ⋯ 메뉴에서 「다른 브라우저로 열기」를 눌러 주세요'); }
}

async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' }));
  deferred = null;
  if (outcome === 'accepted') { savePref({ never: true }); toast('설치했습니다. 홈 화면의 YONGWON GYM 아이콘으로 실행하세요'); }
  refresh();
  return true;
}

const step = (n, html) => `<li><b>${n}</b><span>${html}</span></li>`;
const shareGlyph = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';

function guideHtml() {
  const env = installEnv();
  const head = `<div class="ig-head"><img src="./assets/icons/icon-192.png" alt="" width="56" height="56"><div><b>YONGWON GYM</b><small>홈 화면에 설치하면 주소창 없이 전체 화면 앱으로 실행됩니다</small></div></div>`;
  if (env.standalone) return `${head}<p class="ig-ok">${icon('check')} 이미 앱으로 실행 중입니다.</p>`;
  let body;
  if (env.inApp) {
    body = `<p class="ig-note">${env.kakao ? '카카오톡' : '앱 안'} 브라우저에서는 설치할 수 없습니다. 기본 브라우저로 열어 설치하세요.</p>
      <button type="button" class="btn primary big" data-action="ig-external">${env.ios ? 'Safari로 열기' : 'Chrome으로 열기'}</button>
      <ol class="ig-steps">${step(1, '안 열리면 오른쪽 아래(또는 위) <b>⋯</b> 메뉴')}${step(2, '<b>다른 브라우저로 열기</b> 선택')}</ol>`;
  } else if (env.ios) {
    body = `<ol class="ig-steps">
      ${step(1, env.iosBrowser === 'safari' ? `아래 도구 막대의 <b>공유</b> ${shareGlyph} 버튼` : `주소창 오른쪽의 <b>공유</b> ${shareGlyph} 버튼 (iOS 16.4 이상)`)}
      ${step(2, '목록을 내려 <b>홈 화면에 추가</b>')}
      ${step(3, '오른쪽 위 <b>추가</b> → 홈 화면의 YONGWON GYM 아이콘으로 실행')}
    </ol>${env.iosBrowser === 'other' ? '<p class="ig-note">이 브라우저에서 메뉴가 보이지 않으면 Safari로 열어 설치하세요.</p>' : ''}`;
  } else if (deferred) {
    body = `<button type="button" class="btn primary big" data-action="ig-install">${icon('install')} 앱 설치하기</button>`;
  } else if (env.android) {
    body = `<ol class="ig-steps">${step(1, 'Chrome 오른쪽 위 <b>⋮</b> 메뉴')}${step(2, '<b>앱 설치</b> 또는 <b>홈 화면에 추가</b>')}${step(3, '홈 화면의 YONGWON GYM 아이콘으로 실행')}</ol>`;
  } else {
    body = `<ol class="ig-steps">${step(1, 'Chrome·Edge 주소창 오른쪽의 <b>설치</b> 아이콘')}${step(2, '또는 휴대폰에서 이 주소를 열어 홈 화면에 추가')}</ol>`;
  }
  return `${head}${body}
    <p class="ig-note">설치해도 기록은 이 기기에 그대로 남습니다. 브라우저 방문 기록을 지우면 기록이 지워질 수 있으니 MY에서 백업하세요.</p>
    ${pref().never ? '' : '<button type="button" class="link ig-never" data-action="ig-never">설치 안내 다시 보지 않기</button>'}`;
}

export function openInstallGuide() {
  openSheet({
    title: '앱으로 설치',
    render: guideHtml,
    onAction: a => {
      if (a === 'ig-install') { promptInstall(); return 'close'; }
      if (a === 'ig-external') { openExternal(); return false; }
      if (a === 'ig-never') { savePref({ never: true }); refresh(); toast('설치 안내를 숨겼습니다. MY에서 다시 볼 수 있습니다'); return 'close'; }
      return false;
    },
  });
}

/** 하단 설치 배너: 휴대폰 브라우저에서만, 운동 중·이미 설치·숨김 상태면 표시하지 않는다 */
export function refresh(busy = false) {
  if (!bar) return;
  const env = installEnv();
  const show = env.mobile && !env.standalone && !hidden() && !busy;
  document.body.classList.toggle('has-install', show);
  if (!show) { bar.innerHTML = ''; return; }
  const text = env.inApp ? '기본 브라우저에서 열어 앱으로 설치' : '앱으로 설치하면 화면이 넓어져요';
  bar.innerHTML = `<div class="ib-inner">
    <img src="./assets/icons/icon-192.png" alt="" width="32" height="32">
    <span>${esc(text)}</span>
    <button type="button" class="ib-go" data-ib="go">${env.inApp ? '열기' : deferred ? '설치' : '방법'}</button>
    <button type="button" class="ib-x" data-ib="close" aria-label="설치 안내 닫기">${icon('x')}</button>
  </div>`;
}

export const onInstallChange = fn => listeners.add(fn);

export function initInstall() {
  bar = document.createElement('div');
  bar.className = 'install-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', '앱 설치 안내');
  document.body.append(bar);
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-ib]');
    if (!b) return;
    if (b.dataset.ib === 'close') { savePref({ until: Date.now() + 7 * 864e5 }); refresh(); return; }
    const env = installEnv();
    if (env.inApp) openExternal();
    else if (deferred) promptInstall();
    else openInstallGuide();
  });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; refresh(); listeners.forEach(fn => fn()); });
  window.addEventListener('appinstalled', () => { deferred = null; savePref({ never: true }); refresh(); });
  refresh();
}
