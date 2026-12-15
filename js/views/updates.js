// 업데이트 소식 — 날짜마다 한 장: 주요 소식은 크게, 작은 개선은 「작은 개선 n개」 아래 접어 둔다. 내용은 js/data/patchNotes.js 한곳에서.
// 들어오면 「본 버전」을 지금 버전으로 기억하고, 이번에 처음 보는 주요 소식이 있는 날에는 NEW를 붙인다.
import { APP_VERSION } from '../version.js';
import { PATCH_NOTES, compareVersion, groupByDay } from '../data/patchNotes.js';
import { pendingNotes, markSeen } from '../ui/updates.js';
import { esc } from '../utils/dom.js';

let fresh = new Set();   // 이번에 들어올 때 아직 안 본 버전
const koDate = d => { const [, m, day] = d.split('-').map(Number); return `${m}월 ${day}일`; };

export function onEnter() {
  fresh = new Set(pendingNotes().map(n => n.v));
  markSeen();
}

const itemList = notes => notes.map(n => `<li><b>${esc(n.title)}</b>${n.items.map(t => `<span>${esc(t)}</span>`).join('')}</li>`).join('');

export function render(root) {
  const days = groupByDay(PATCH_NOTES.filter(n => compareVersion(n.v, APP_VERSION) <= 0));
  root.innerHTML = `<div class="wp upd" data-top-title="업데이트 소식">
    <div class="wp-head upd-head"><h1>업데이트 <em>소식</em></h1><button type="button" class="upd-close" data-action="upd-close" aria-label="업데이트 소식 닫기">×</button><p>지금 버전 v${esc(APP_VERSION)}</p></div>
    ${days.map((d, i) => `<article class="upd-card${i === 0 ? ' latest' : ''}">
      <header><h2>${koDate(d.date)} 업데이트</h2>${d.major.some(n => fresh.has(n.v)) ? '<span class="upd-new">NEW</span>' : ''}<span class="upd-v">v${esc(d.from === d.to ? d.to : `${d.from}–${d.to}`)}</span></header>
      ${d.major.length ? `<ul class="upd-major">${itemList(d.major)}</ul>` : ''}
      ${d.minor.length ? `<details class="upd-minor"${d.major.length ? '' : ' open'}><summary>작은 개선 ${d.minor.length}개</summary><ul>${itemList(d.minor)}</ul></details>` : ''}
    </article>`).join('')}
  </div>`;
}

export function onAction(action) {
  if (action === 'upd-close') {
    // 앱 안에서 들어왔으면 이전 화면으로, 바로 열었으면 MY로
    if (history.length > 1) history.back(); else location.hash = '#/mypage';
  }
  return false;
}
