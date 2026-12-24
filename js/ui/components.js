// 공용 UI 조각 — 모두 독창적으로 그린 SVG (공식 로고/캐릭터 원화 미사용)

import { esc, fmt, clamp, reducedMotion } from '../utils/dom.js';

// ---------- 아이콘 ----------
const ICONS = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  training: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  scouter: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  quest: '<path d="m12 3 2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.8z"/>',
  community: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2c3 .1 5.5 2.6 5.5 5.8"/>',
  trainer: '<path d="M7 9.5h12.5"/><path d="M7.5 9.5a4.6 4.6 0 0 1 9.2 0"/><path d="M8 9.5V11a4 4 0 0 0 8 0V9.5"/><path d="M4.5 21c.4-3.3 3.4-5 7.5-5s7.1 1.7 7.5 5"/>',
  mypage: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  fire: '<path d="M12 22c4 0 7-2.8 7-6.8 0-3.5-2.6-5.6-3.6-8.7-.6 2-1.8 3-3 3.4.4-3-1-6.4-4-7.9.3 3.3-1.5 5.5-2.9 7.5C4.3 11.4 5 13.2 5 15.2 5 19.2 8 22 12 22z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  weight: '<ellipse cx="12" cy="7" rx="7" ry="2.8"/><path d="M5 7v4c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V7M5 11v4c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-4"/>',
  run: '<circle cx="14.5" cy="4.5" r="2"/><path d="m7 20 3.5-5 3 2.5V22M9.5 9.5 13 8l3 3.5 3.5 1M13 8l-2.5 6.5M6 12l3.5-2.5"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  routine: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  history: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  pulse: '<path d="M3 12h4l2.5-6 5 12 2.5-6h4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  dots: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  drag: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  star: '<path d="m12 3 2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.8z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8.5 9h7M8.5 12.5h4"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.6v.2"/>',
  install: '<path d="M12 4v10M8 10l4 4 4-4"/><rect x="4" y="16.5" width="16" height="3.5" rx="1.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 13v4M8 20h8M9.5 17h5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  body: '<circle cx="12" cy="4.5" r="2"/><path d="M6 8.5h12M12 8.5v6M12 14.5l-3.5 6.5M12 14.5l3.5 6.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.2h-4.2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  comment: '<path d="M4 5.5h16v11H9l-5 4z"/>',
  userplus: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6.5 6.5-6.5 1.3 0 2.5.4 3.5 1M18 13v6M15 16h6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.5 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.5-3.5-8.5s1-5.9 3.5-8.5"/>',
  logout: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h10"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
};
export const icon = (name, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// ---------- 진행 막대 ----------
export const bar = (p, cls = '') =>
  `<div class="bar ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(clamp(p, 0, 1) * 100)}"><div style="--w:${clamp(p, 0, 1) * 100}%"></div></div>`;

// ---------- 드래곤볼(오리지널 구슬) ----------
const STAR_POS = {
  1: [[50, 50]],
  2: [[38, 50], [62, 50]],
  3: [[50, 36], [37, 60], [63, 60]],
  4: [[38, 38], [62, 38], [38, 62], [62, 62]],
  5: [[50, 32], [33, 48], [67, 48], [40, 68], [60, 68]],
  6: [[36, 34], [64, 34], [30, 54], [70, 54], [40, 72], [60, 72]],
  7: [[50, 28], [33, 40], [67, 40], [50, 52], [33, 64], [67, 64], [50, 76]],
};
const starPath = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
};
export function orb(star, on = true) {
  const r = star >= 6 ? 7 : star >= 4 ? 8.5 : 10;
  return `<svg class="orb ${on ? 'on' : 'off'}" viewBox="0 0 100 100" aria-label="${star}성 구슬 ${on ? '획득' : '미획득'}">
    <circle cx="50" cy="50" r="46" fill="${on ? 'url(#g-orb)' : 'url(#g-orb-off)'}"/>
    ${STAR_POS[star].map(([x, y]) => `<path d="${starPath(x, y, r)}" fill="${on ? '#e02a1b' : '#c9d3cf'}"/>`).join('')}
    <ellipse cx="36" cy="28" rx="16" ry="9" fill="#fff" opacity="${on ? 0.55 : 0.12}" transform="rotate(-30 36 28)"/>
  </svg>`;
}

// ---------- 캐릭터 (오리지널 전사 실루엣, 전투력 등급에 따라 오라 색 변화) ----------
export function fighter(color = '#2f9e83', size = '') {
  return `<svg class="fighter ${size}" viewBox="0 0 120 120" aria-hidden="true">
    <defs><radialGradient id="aura-${color.slice(1)}" cx="50%" cy="55%" r="50%">
      <stop offset="0" stop-color="${color}" stop-opacity=".55"/><stop offset=".7" stop-color="${color}" stop-opacity=".12"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>
    <path class="aura" d="M60 6c8 14 20 10 22 26 10-6 18 4 14 16 10 4 12 18 2 26 8 10 0 26-14 26H36c-14 0-22-16-14-26-10-8-8-22 2-26-4-12 4-22 14-16 2-16 14-12 22-26z" fill="url(#aura-${color.slice(1)})"/>
    <path d="M30 118c0-22 12-38 30-38s30 16 30 38z" fill="${color}"/>
    <path d="M47 84l13 18 13-18" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="52" y="66" width="16" height="16" rx="5" fill="#e8c9a8"/>
    <circle cx="60" cy="52" r="20" fill="#f1d3b2"/>
    <path d="M38 50c0-16 10-25 22-25s22 9 22 25l-6-4-4-10-6 6-6-9-6 9-6-6-4 10z" fill="#101a14"/>
    <rect x="39" y="41" width="42" height="6" rx="2" fill="#e5371f"/>
    <path d="M81 43l14-4-9 8z" fill="#e5371f"/>
    <path d="M51 55h6M63 55h6" stroke="#101a14" stroke-width="3" stroke-linecap="round"/>
    <path d="M55 63q5 3 10 0" stroke="#7a4a32" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// ---------- 스카우터 원형 게이지 ----------
export function gauge(p, color = '#2f9e83') {
  const R = 88, C = 2 * Math.PI * R, arc = C * 0.75;
  const ticks = Array.from({ length: 31 }, (_, i) => {
    const a = (135 + i * 9) * Math.PI / 180;
    const r1 = i % 5 ? 100 : 97, r2 = 104;
    return `<line x1="${110 + Math.cos(a) * r1}" y1="${110 + Math.sin(a) * r1}" x2="${110 + Math.cos(a) * r2}" y2="${110 + Math.sin(a) * r2}"/>`;
  }).join('');
  return `<svg class="gauge" viewBox="0 0 220 220" aria-hidden="true">
    <g class="gauge-ticks">${ticks}</g>
    <circle cx="110" cy="110" r="${R}" class="gauge-track" stroke-dasharray="${arc} ${C}" transform="rotate(135 110 110)"/>
    <circle cx="110" cy="110" r="${R}" class="gauge-fill" style="--arc:${arc};--off:${arc * (1 - clamp(p, 0, 1))};stroke:${color}" stroke-dasharray="${arc} ${C}" transform="rotate(135 110 110)"/>
    <circle cx="110" cy="110" r="72" class="gauge-inner"/>
    <g class="gauge-sweep"><path d="M110 110 L110 36 A74 74 0 0 1 162 58 Z"/></g>
  </svg>`;
}

// ---------- 레이더 차트 ----------
export function radar(stats, size = 300) {
  const c = size / 2, R = size / 2 - 46, n = stats.length;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v];
  };
  const ring = v => stats.map((_, i) => pt(i, v).join(',')).join(' ');
  const poly = stats.map((s, i) => pt(i, s.value / 100).join(',')).join(' ');
  return `<svg class="radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="능력치 레이더 차트">
    ${[0.25, 0.5, 0.75, 1].map(v => `<polygon points="${ring(v)}" class="radar-ring"/>`).join('')}
    ${stats.map((_, i) => `<line x1="${c}" y1="${c}" x2="${pt(i, 1)[0]}" y2="${pt(i, 1)[1]}" class="radar-axis"/>`).join('')}
    <polygon points="${poly}" class="radar-shape"/>
    ${stats.map((s, i) => { const [x, y] = pt(i, s.value / 100); return `<circle cx="${x}" cy="${y}" r="3.5" class="radar-dot"/>`; }).join('')}
    ${stats.map((s, i) => {
      const [x, y] = pt(i, 1.2);
      return `<text x="${x}" y="${y - 4}" class="radar-label">${esc(s.label)}</text><text x="${x}" y="${y + 11}" class="radar-val">${s.value}</text>`;
    }).join('')}
  </svg>`;
}

// ---------- 숫자 카운트업 ----------
export function countUp(el, to, duration = 1200) {
  if (!el) return;
  if (reducedMotion()) { el.textContent = fmt(to); return; }
  const start = performance.now();
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(to * eased);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- 토스트 ----------
export function toast(msg, kind = '') {
  const stack = document.getElementById('toast-stack');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  stack.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 400); }, kind ? 2800 : 1800);
}

// ---------- 레벨업 / 획득 연출 ----------
const overlayQueue = [];
let overlayOpen = false;

export function celebrate(item) {
  overlayQueue.push(item);
  if (!overlayOpen) nextOverlay();
}

function nextOverlay() {
  const item = overlayQueue.shift();
  const root = document.getElementById('overlay');
  if (!item) { overlayOpen = false; root.className = ''; root.innerHTML = ''; return; }
  overlayOpen = true;
  root.className = `show ${item.kind || ''}`;
  root.innerHTML = `<div class="burst" role="dialog" aria-live="assertive" aria-label="${esc(item.title)}">
      <div class="burst-rays"></div>
      ${item.visual || ''}
      <div class="burst-kicker">${esc(item.kicker)}</div>
      <div class="burst-title">${esc(item.title)}</div>
      ${item.sub ? `<div class="burst-sub">${esc(item.sub)}</div>` : ''}
      <button class="btn ghost burst-close" type="button">확인</button>
    </div>`;
  navigator.vibrate?.(item.kind === 'levelup' ? [60, 40, 120] : 50);
  let closed = false;
  const close = () => { if (closed) return; closed = true; clearTimeout(timer); root.className = ''; setTimeout(nextOverlay, 250); };
  const timer = setTimeout(close, 3600);
  root.querySelector('.burst-close').addEventListener('click', close, { once: true });
  root.addEventListener('click', e => { if (e.target === root) close(); }, { once: true });
}

/** 상태 변화 이벤트를 연출로 바꾼다 */
export function playEvents(ev = {}) {
  ev.dragonBalls?.forEach(b => celebrate({ kind: 'orb', kicker: 'DRAGON BALL GET', title: `${b.star}성 구슬 획득!`, sub: `${b.name} — ${b.desc}`, visual: `<div class="burst-orb">${orb(b.star)}</div>` }));
  if (ev.levelUp) {
    const l = ev.levelUp;
    celebrate({ kind: 'levelup', kicker: 'LEVEL UP', title: `Lv.${l.from} → Lv.${l.to}`, sub: l.newTitle ? `새 칭호 「${l.title}」 획득` : '전투력이 상승했다!', visual: `<div class="burst-num">${l.to}</div>` });
  }
  ev.achievements?.forEach(a => toast(`${a.icon} 업적 달성 — ${a.name}`, 'gold'));
  ev.quests?.forEach(q => toast(`✔ 퀘스트 완료 — ${q.name} +${q.xp} EXP`, 'lime'));
}
