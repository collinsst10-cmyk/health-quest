// 업데이트 소식 — 버전별로 무엇이 바뀌었는지 회원이 알아듣는 말로 보여 준다. 내용은 js/data/patchNotes.js 한곳에서.
// 들어오면 「본 버전」을 지금 버전으로 기억하고, 이번에 처음 보는 소식에는 NEW를 붙인다.
import { APP_VERSION } from '../version.js';
import { PATCH_NOTES, compareVersion } from '../data/patchNotes.js';
import { pendingNotes, markSeen } from '../ui/updates.js';
import { esc } from '../utils/dom.js';

let fresh = new Set();   // 이번에 들어올 때 아직 안 본 버전
const koDate = d => { const [, m, day] = d.split('-').map(Number); return `${m}월 ${day}일`; };

export function onEnter() {
  fresh = new Set(pendingNotes().map(n => n.v));
  markSeen();
}

export function render(root) {
  const list = PATCH_NOTES.filter(n => compareVersion(n.v, APP_VERSION) <= 0);
  root.innerHTML = `<div class="wp upd" data-top-title="업데이트 소식">
    <div class="wp-head upd-head"><h1>업데이트 <em>소식</em></h1><p>지금 쓰는 버전 v${esc(APP_VERSION)}</p></div>
    ${list.map((n, i) => `<article class="upd-card${i === 0 ? ' latest' : ''}">
      <header><span class="upd-v">v${esc(n.v)}</span>${fresh.has(n.v) ? '<span class="upd-new">NEW</span>' : ''}<time datetime="${esc(n.date)}">${koDate(n.date)}</time></header>
      <h2>${esc(n.title)}</h2>
      <ul>${n.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    </article>`).join('')}
  </div>`;
}
