// 앱 설치(PWA) 안내 — 환경 감지, 첫 방문 설치 안내 화면, 하단 설치 배너.
// 일반 브라우저의 주소창은 숨길 수 없으므로, 홈 화면에 설치해 독립 실행하도록 안내한다.
// 브라우저마다 누를 버튼이 달라서, 그 브라우저 화면을 닮은 그림과 「여기」 화살표로 순서를 보여 준다.
import { esc } from '../utils/dom.js';
import { icon, toast } from './components.js';

const KEY = 'yongwon-gym-install';
let deferred = null; // Android·PC Chrome 설치 프롬프트
let bar = null;
let guide = null; // 설치 안내 화면 (#ig-root)
const listeners = new Set();
const inPreview = () => typeof window !== 'undefined' && window.self !== window.top;

const ua = () => navigator.userAgent || '';
export function installEnv() {
  const u = ua();
  const ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(u);
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const kakao = /KAKAOTALK/i.test(u);
  const inApp = kakao || /Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(inapp|DaumApps|everytimeApp|BAND\/|; wv\)/i.test(u);
  const iosBrowser = ios && !inApp ? (/CriOS/.test(u) ? 'chrome' : /FxiOS|EdgiOS|Whale|NAVER/.test(u) ? 'other' : 'safari') : '';
  // iOS 26부터 Safari 아래 막대가 「⋯」 하나로 바뀌었다 (UA의 OS 번호는 18로 고정돼 Version/ 값으로 본다)
  const safariVer = iosBrowser === 'safari' ? +(u.match(/Version\/(\d+)/)?.[1] || 0) : 0;
  const samsung = /SamsungBrowser/i.test(u);
  const mobile = ios || android || matchMedia('(pointer: coarse)').matches;
  return { ios, android, standalone, kakao, inApp, iosBrowser, safariVer, samsung, mobile, canPrompt: !!deferred };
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
  try { await navigator.clipboard.writeText(location.href.split('#')[0]); toast('주소를 복사했어요. Safari 주소창에 붙여넣어 여세요'); }
  catch { toast('오른쪽 아래 ⋯ 메뉴에서 「다른 브라우저로 열기」를 눌러 주세요'); }
}

async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' }));
  deferred = null;
  if (outcome === 'accepted') { savePref({ never: true }); closeGuide(); toast('설치했어요. 홈 화면의 YONGWON GYM 아이콘으로 실행하세요'); }
  refresh();
  renderGuide();
  return true;
}

/* ---------- 그림 (브라우저 화면을 닮은 작은 그림) ---------- */
const svg = (d, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const G = {
  share: svg('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>'),
  dots: svg('<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'),
  kebab: svg('<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>'),
  burger: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  addSq: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'),
  back: svg('<path d="m15 6-6 6 6 6"/>'),
  fwd: svg('<path d="m9 6 6 6-6 6"/>'),
  book: svg('<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>'),
  tabs: svg('<rect x="4" y="7" width="12" height="13" rx="2"/><path d="M8 4h10a2 2 0 0 1 2 2v10"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  star: svg('<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>'),
  dl: svg('<path d="M12 4v10M8 10l4 4 4-4"/><rect x="4" y="16.5" width="16" height="3.5" rx="1.5"/>'),
  lock: svg('<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/>'),
  monitor: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/><path d="M12 7v5M9.5 9.5 12 12l2.5-2.5"/>'),
};
const DOTS = `<span class="ig-k">${G.dots}</span>`;
const host = () => esc(location.host || 'yongwon gym');
const hot = (inner, label = '') => `<span class="ig-hot">${inner}${label ? `<em>${label}</em>` : ''}</span>`;
const url = (left = '', right = '') => `<span class="ig-url">${left}${G.lock}<span>${host()}</span>${right}</span>`;
const row = (ic, text, on = false) => `<span class="ig-row${on ? ' on' : ''}"><span>${text}</span>${ic}</span>`;

const mocks = () => ({
  // iOS 26 Safari: 아래 주소 막대 오른쪽 ⋯
  safariBar: `<div class="ig-mock bar">${G.back}${url()}${hot(G.dots)}</div>`,
  // iOS 18 이하 Safari: 아래 도구 막대 가운데 공유
  safariTool: `<div class="ig-mock bar tool">${G.back}${G.fwd}${hot(G.share)}${G.book}${G.tabs}</div>`,
  safariMenu: `<div class="ig-mock list">${row(G.share, '공유', true)}</div>`,
  shareSheet: `<div class="ig-mock list">${row(G.copy, '복사')}${row(G.addSq, '홈 화면에 추가', true)}</div>`,
  addDone: `<div class="ig-mock add"><span class="ig-dim">취소</span><b>홈 화면에 추가</b>${hot('추가', '')}<span class="ig-app"><img src="./assets/icons/icon-192.png" alt="" width="28" height="28">YONGWON GYM<i class="ig-tog" title="웹 앱으로 열기"></i></span></div>`,
  chromeIosBar: `<div class="ig-mock bar">${url('', hot(G.share))}</div>`,
  chromeBar: `<div class="ig-mock bar">${url()}${hot(G.kebab)}</div>`,
  chromeMenu: `<div class="ig-mock list">${row(G.star, '북마크')}${row(G.addSq, '홈 화면에 추가 · 앱 설치', true)}</div>`,
  samsungBar: `<div class="ig-mock bar tool">${G.back}${G.fwd}${G.star}${G.tabs}${hot(G.burger)}</div>`,
  samsungMenu: `<div class="ig-mock list">${row(G.addSq, '현재 페이지 추가', true)}${row(G.star, '북마크')}</div>`,
  install: `<div class="ig-mock add"><b>앱을 설치할까요?</b><span class="ig-dim">취소</span>${hot('설치', '')}</div>`,
  pcBar: `<div class="ig-mock bar">${url('', hot(G.monitor))}${G.kebab}</div>`,
});

const step = (n, text, mock = '') => `<li><div class="ig-st"><b>${n}</b><span>${text}</span></div>${mock}</li>`;

/** 지금 브라우저에 맞는 설치 순서 — { steps, point(화살표 위치), cta } */
function plan(env) {
  const MOCK = mocks();
  if (env.inApp) {
    return {
      note: `${env.kakao ? '카카오톡' : '이 앱'} 안에서는 설치가 안 돼요. ${env.ios ? 'Safari' : 'Chrome'}로 열어 주세요.`,
      cta: `<button type="button" class="ig-cta" data-ig="external">${env.ios ? 'Safari로 열기' : 'Chrome으로 열기'}</button>`,
      steps: [
        step(1, `위 버튼이 안 되면 오른쪽 아래(또는 위) ${DOTS} 누르기`),
        step(2, `<b>${env.ios ? 'Safari로 열기' : '다른 브라우저로 열기'}</b> 누르기`),
        step(3, '열린 화면에서 다시 이 안내를 따라 하기'),
      ],
      point: env.kakao ? 'br' : '',
    };
  }
  if (env.ios && env.iosBrowser === 'safari' && env.safariVer >= 26) {
    return {
      steps: [
        step(1, `화면 맨 아래 ${DOTS} 버튼 누르기`, MOCK.safariBar),
        step(2, '<b>공유</b> 누르기', MOCK.safariMenu),
        step(3, '아래로 내려서 <b>홈 화면에 추가</b> 누르기<small>안 보이면 「더 보기」를 누르세요</small>', MOCK.shareSheet),
        step(4, '오른쪽 위 <b>추가</b> 누르면 끝!', MOCK.addDone),
      ],
      point: 'br', pointText: '여기',
    };
  }
  if (env.ios && env.iosBrowser === 'safari') {
    return {
      steps: [
        step(1, '화면 아래 가운데 <b>공유</b> 버튼 누르기', MOCK.safariTool),
        step(2, '아래로 내려서 <b>홈 화면에 추가</b> 누르기', MOCK.shareSheet),
        step(3, '오른쪽 위 <b>추가</b> 누르면 끝!', MOCK.addDone),
      ],
      point: 'bc', pointText: '여기 공유',
    };
  }
  if (env.ios && env.iosBrowser === 'chrome') {
    return {
      steps: [
        step(1, '주소창 오른쪽 <b>공유</b> 버튼 누르기', MOCK.chromeIosBar),
        step(2, '아래로 내려서 <b>홈 화면에 추가</b> 누르기', MOCK.shareSheet),
        step(3, '오른쪽 위 <b>추가</b> 누르면 끝!', MOCK.addDone),
      ],
      note: '잘 안 되면 Safari로 여는 게 가장 쉬워요.',
      cta2: '<button type="button" class="ig-sub" data-ig="copy">주소 복사해서 Safari로 열기</button>',
      point: 'tr', pointText: '여기 공유',
    };
  }
  if (env.ios) {
    return {
      note: '이 브라우저에서는 설치가 어려워요. Safari로 열어 주세요.',
      cta: '<button type="button" class="ig-cta" data-ig="copy">주소 복사하기</button>',
      steps: [step(1, '위 버튼으로 주소 복사'), step(2, '<b>Safari</b> 열고 주소창에 붙여넣기'), step(3, '다시 나오는 이 안내 따라 하기')],
    };
  }
  if (deferred) {
    return {
      note: '아래 버튼 한 번이면 설치돼요.',
      cta: `<button type="button" class="ig-cta" data-ig="install">${G.dl} 앱 설치하기</button>`,
      steps: [step(1, '<b>앱 설치하기</b> 누르기'), step(2, '나오는 창에서 <b>설치</b> 누르면 끝!', MOCK.install)],
    };
  }
  if (env.android && env.samsung) {
    return {
      steps: [
        step(1, '화면 아래 오른쪽 <b>≡</b> 메뉴 누르기', MOCK.samsungBar),
        step(2, '<b>현재 페이지 추가</b> → <b>홈 화면</b> 누르기', MOCK.samsungMenu),
        step(3, '<b>추가</b> 누르면 끝!'),
      ],
      point: 'br', pointText: '여기',
    };
  }
  if (env.android) {
    return {
      steps: [
        step(1, '오른쪽 위 <b>⋮</b> 버튼 누르기', MOCK.chromeBar),
        step(2, '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b> 누르기', MOCK.chromeMenu),
        step(3, '<b>설치</b> 누르면 끝!', MOCK.install),
      ],
      point: 'tr', pointText: '여기',
    };
  }
  return {
    note: '휴대폰에서 이 주소를 열면 더 편하게 쓸 수 있어요.',
    steps: [
      step(1, 'Chrome·Edge 주소창 오른쪽 <b>설치</b> 아이콘 누르기', MOCK.pcBar),
      step(2, '<b>설치</b> 누르면 끝!'),
    ],
  };
}

function guideHtml() {
  const env = installEnv();
  const p = plan(env);
  const ok = env.standalone;
  return `<div class="ig-card" role="dialog" aria-modal="true" aria-labelledby="ig-title">
      <button type="button" class="ig-x" data-ig="later" aria-label="닫기">${icon('x')}</button>
      <div class="ig-head">
        <img src="./assets/icons/icon-192.png" alt="" width="60" height="60">
        <div><h2 id="ig-title">${ok ? '이미 앱으로 실행 중이에요' : '앱으로 설치하세요'}</h2>
        <p>${ok ? '홈 화면 아이콘으로 열면 돼요.' : '홈 화면에 아이콘이 생기고,<br>주소창 없이 <b>앱처럼</b> 열려요.'}</p></div>
      </div>
      ${ok ? '' : `${p.note ? `<p class="ig-note">${p.note}</p>` : ''}${p.cta || ''}
      <ol class="ig-steps">${p.steps.join('')}</ol>${p.cta2 || ''}`}
      <div class="ig-foot">
        <button type="button" class="ig-later" data-ig="later">${ok ? '닫기' : '나중에 할게요'}</button>
        ${ok || pref().never ? '' : '<button type="button" class="ig-never" data-ig="never">다시 보지 않기</button>'}
      </div>
    </div>
    ${!ok && p.point ? `<div class="ig-point ${p.point}" aria-hidden="true"><span>${p.pointText || '여기'}</span><i></i></div>` : ''}`;
}

function renderGuide() {
  if (!guide || !guide.classList.contains('open')) return;
  const sc = guide.querySelector('.ig-card')?.scrollTop || 0;
  guide.innerHTML = guideHtml();
  const card = guide.querySelector('.ig-card');
  if (card) card.scrollTop = sc;
}

function closeGuide() {
  if (!guide) return;
  guide.classList.remove('open');
  document.body.classList.remove('ig-open');
  guide.innerHTML = '';
}

/** 설치 안내 화면 열기 (MY 「앱으로 설치하기」, 하단 배너 「방법」, 첫 방문) */
export function openInstallGuide() {
  if (!guide) mountGuide();
  guide.classList.add('open');
  document.body.classList.add('ig-open');
  renderGuide();
}

function mountGuide() {
  guide = document.createElement('div');
  guide.id = 'ig-root';
  document.body.append(guide);
  guide.addEventListener('click', e => {
    const b = e.target.closest('[data-ig]');
    if (!b) return;
    const a = b.dataset.ig;
    if (a === 'install') promptInstall();
    else if (a === 'external') openExternal();
    else if (a === 'copy') copyLink();
    else if (a === 'later') { savePref({ later: Date.now() + 864e5 }); closeGuide(); refresh(); }
    else if (a === 'never') { savePref({ never: true }); closeGuide(); refresh(); toast('설치 안내를 숨겼어요. MY에서 다시 볼 수 있어요'); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && guide.classList.contains('open')) closeGuide(); });
}

/** 첫 방문(브라우저로 열었을 때) 설치 안내 — 로딩 화면이 사라진 뒤 한 번 띄운다. 「나중에」는 하루 동안 숨김 */
function welcome() {
  const env = installEnv();
  const p = pref();
  if (env.standalone || inPreview() || p.never || (p.later && Date.now() < p.later)) return;
  if (/^#\/admin/.test(location.hash)) return;
  const t0 = Date.now();
  const wait = () => {
    if (document.getElementById('splash') && Date.now() - t0 < 8000) { setTimeout(wait, 250); return; }
    setTimeout(() => { if (!installEnv().standalone && !document.body.classList.contains('sheet-open')) openInstallGuide(); }, 400);
  };
  wait();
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
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; refresh(); renderGuide(); listeners.forEach(fn => fn()); });
  window.addEventListener('appinstalled', () => { deferred = null; savePref({ never: true }); closeGuide(); refresh(); });
  refresh();
  welcome();
}
