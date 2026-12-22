// 운동 시작 흐름 — 부위 선택(한 화면 카드 8종) → 부위별 운동 선택 → 종목을 누르면 세션 시작/추가.
// 부위·운동을 고르는 동안에는 세션을 만들지 않는다. 첫 종목을 고르는 순간 세션이 생기고 운동 시간이 흐른다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { exerciseThumb } from '../ui/exerciseArt.js';
import { clock, setText } from '../ui/format.js';
import { shortDate } from '../utils/date.js';
import { matchExercise } from '../data/exerciseDb.js';
import { BODY_PARTS, bodyPartById, bodyPartImage, inBodyPart, bodyPartOf, equipKind, EQUIP_KINDS } from '../data/bodyParts.js';
import { getState, allExercises, exById, workout, sessionActions as A, elapsedSec, toggleFavExercise } from '../workout/state.js';
import { lastPerformance, estimateMinutes } from '../workout/calc.js';
import { startRoutine } from './routine.js';
import { subPartsOf, subPartById } from '../data/subParts.js';
import { tierOf, TIER_INFO, TIER_ORDER, TIER_BASIS, TIER_SOURCES } from '../data/exerciseTiers.js';

const VIEW_KEY = 'yongwon-gym-pick-view';
const savedView = () => { try { return localStorage.getItem(VIEW_KEY) === 'rec' ? 'rec' : 'all'; } catch { return 'all'; } };
const ui = { q: '', equip: 'all', sub: 'all', part: null, searchOpen: false, view: savedView() };

/** 이 화면이 부위·운동 선택을 보여야 하는가 (진행 중 운동이 있으면 ?pick 또는 ?part 일 때만) */
export const isPicking = (st, params) => !!(params?.get('part') || params?.get('pick')) || !st.active;

const byName = (a, b) => a.ko.localeCompare(b.ko, 'ko');
const exercisesOf = bp => allExercises().filter(ex => inBodyPart(ex, bp));

/** 마지막 수행 정보 — 기록이 없으면 '기록 없음' */
function lastText(st, ex) {
  const last = lastPerformance(st.sessions, ex.id);
  if (!last) return '기록 없음';
  const top = ex.track === 'wr' ? [...last.sets].sort((a, b) => (+b.kg || 0) - (+a.kg || 0))[0] : last.sets[last.sets.length - 1];
  return `${shortDate(last.session.date)} · ${setText(top, ex.track) || `${last.sets.length}세트`}`;
}

function exRow(st, ex, { reason = false } = {}) {
  const tier = tierOf(ex.id);
  const fav = st.favs.includes(ex.id);
  const inSession = st.active?.exercises.some(we => we.exId === ex.id);
  const muscles = ex.primary.length ? ex.primary.join(', ') : ex.part;
  const last = lastText(st, ex);
  return `<li class="wp-ex">
    <button type="button" class="wp-ex-main" data-action="wp-pick" data-id="${esc(ex.id)}">
      ${exerciseThumb(ex)}
      <span class="wp-ex-body">
        <b>${reason && tier ? `<i class="wp-tier t-${tier[0]}" aria-label="${TIER_INFO[tier[0]].label}">${tier[0]}</i>` : ''}${esc(ex.ko)}${inSession ? ' <i class="wp-live">진행 중</i>' : ''}</b>
        <small class="${reason && tier ? 'wp-why' : ''}">${esc(reason && tier ? tier[1] : muscles)}</small>
        <span class="wp-ex-meta"><i class="wp-eq eq-${equipKind(ex)}">${ex.type === 'cardio' ? '유산소' : EQUIP_KINDS[equipKind(ex)]}</i><em class="${last === '기록 없음' ? 'none' : ''}">${esc(last)}</em></span>
      </span>
    </button>
    <button type="button" class="wp-fav ${fav ? 'on' : ''}" data-action="wp-fav" data-id="${esc(ex.id)}" aria-pressed="${fav}" aria-label="${esc(ex.ko)} 즐겨찾기">${icon('star')}</button>
  </li>`;
}

const exList = (st, list, empty, opts) => (list.length
  ? `<ul class="wp-list">${list.map(ex => exRow(st, ex, opts)).join('')}</ul>`
  : `<div class="wp-empty">${esc(empty)}</div>`);

/** 진행 중 운동에 종목을 더하러 왔을 때: 세션으로 돌아가는 머리줄 (경과 시간은 계속 흐른다) */
function liveHead(st) {
  const s = st.active;
  if (!s) return '';
  // 줄 전체가 「기록으로 돌아가기」 한 버튼이다 (부위로 돌아가는 버튼과 헷갈리지 않게 글로 적는다)
  return `<a href="#/training" class="wp-live-head" aria-label="진행 중인 운동 기록으로 돌아가기">
    <span class="wp-live-clock"><i class="wp-dot" aria-hidden="true"></i><span data-clock="elapsed">${clock(elapsedSec(s))}</span></span>
    <span class="wp-live-txt"><small>진행 중 · ${s.exercises.length}종목</small><b>${esc(s.name)}</b></span>
    <span class="wp-live-go">기록으로 ${icon('chevron')}</span>
  </a>`;
}

const search = (placeholder) => `<label class="wp-search">${icon('search')}
    <input id="wp-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(ui.q)}" aria-label="${esc(placeholder)}">
  </label>`;

// ---------- 부위 선택 ----------
function searchResults(st) {
  const list = allExercises().filter(ex => matchExercise(ex, ui.q)).sort(byName).slice(0, 40);
  return exList(st, list, `「${ui.q}」에 맞는 운동이 없습니다`);
}

/** 오늘 요일에 배정한 루틴이 있으면 부위를 고르지 않고 바로 시작 */
function todayRow(st) {
  const r = st.active ? null : st.routines.find(x => x.days?.includes(new Date().getDay()) && x.items.some(it => exById(it.exId)));
  if (!r) return '';
  return `<button type="button" class="wp-today" data-action="wp-routine" data-id="${esc(r.id)}">
    <span><small>오늘 루틴</small><b>${esc(r.name)}</b><em>${r.items.length}종목 · 약 ${estimateMinutes(r.items, st.settings.restDefault)}분</em></span><i>${icon('play')} 시작</i></button>`;
}

function partsHtml(st) {
  // 한 화면에 8개 부위: 2열 4줄의 같은 크기 카드가 남은 높이를 나눠 채운다 (스크롤 없음)
  const card = (bp, i) => `<a href="#/training?part=${bp.id}" class="wp-card" data-part="${bp.id}">
      <img src="${bodyPartImage(bp.id)}" alt="" loading="${i < 4 ? 'eager' : 'lazy'}" decoding="async">
      <span class="wp-card-txt"><small>${bp.en}</small><b>${bp.ko}</b><em>${exercisesOf(bp).length}개 운동</em></span>
      <span class="wp-card-go" aria-hidden="true">${icon('chevron')}</span>
    </a>`;
  const searching = ui.searchOpen || !!ui.q;
  return `<div class="wp wp-pick ${searching ? 'searching' : ''}">
    ${liveHead(st)}
    <header class="wp-head">
      <h1>오늘 어떤 부위를 <em>운동할까요?</em></h1>
      <div class="wp-tools">
        ${st.active ? '' : `<a href="#/routine" class="wp-tool">${icon('routine')}<span>루틴·최근</span></a>`}
        <button type="button" class="wp-tool icon ${searching ? 'on' : ''}" data-action="wp-search" aria-expanded="${searching}" aria-label="${searching ? '검색 닫기' : '전체 운동 검색'}">${icon(searching ? 'x' : 'search')}</button>
      </div>
    </header>
    ${searching ? search('전체 운동 검색') : todayRow(st)}
    <div class="wp-results" ${ui.q ? '' : 'hidden'}>${ui.q ? searchResults(st) : ''}</div>
    <div class="wp-browse" ${ui.q ? 'hidden' : ''}>
      <div class="wp-grid">${BODY_PARTS.map(card).join('')}</div>
    </div>
  </div>`;
}

// ---------- 부위별 운동 선택 ----------
function partResults(st, bp, all = exercisesOf(bp)) {
  // 종목마다 마지막으로 한 때 (목록을 정렬하는 동안 기록을 여러 번 뒤지지 않게 한 번만 모은다)
  const at = new Map();
  for (const s of st.sessions) if (s.status === 'done') for (const we of s.exercises) if (we.sets.some(x => x.done)) at.set(we.exId, Math.max(at.get(we.exId) || 0, s.startedAt));
  const filtered = all
    .filter(ex => (ui.equip === 'all' || equipKind(ex) === ui.equip) && matchExercise(ex, ui.q))
    // 즐겨찾기 → 본운동(스트레칭은 뒤) → 최근에 한 운동부터 → 이름순
    .sort((a, b) => (st.favs.includes(b.id) - st.favs.includes(a.id))
      || ((a.type === 'stretch') - (b.type === 'stretch'))
      || ((at.get(b.id) || 0) - (at.get(a.id) || 0)) || byName(a, b));
  return exList(st, filtered, ui.q ? `「${ui.q}」에 맞는 ${bp.ko} 운동이 없습니다` : '이 조건의 운동이 없습니다');
}

/** 추천: S·A·B·C급으로 묶고 이유를 보인다. 등급이 없는 종목(스트레칭·직접 추가한 운동)은 전체 목록에서 */
function recommendHtml(st, bp, all) {
  const groups = TIER_ORDER.map(t => [t, all.filter(ex => tierOf(ex.id)?.[0] === t).sort(byName)]).filter(([, list]) => list.length);
  const sources = TIER_SOURCES[bp.id] || [];
  return `${groups.map(([t, list]) => `<section class="wp-tier-sec">
      <h2><i class="wp-tier t-${t}">${t}</i>${TIER_INFO[t].label}<small>${TIER_INFO[t].desc}</small></h2>
      ${exList(st, list, '', { reason: true })}
    </section>`).join('') || '<div class="wp-empty">이 부위는 추천 등급이 아직 없습니다</div>'}
    <details class="wp-basis">
      <summary>${icon('note')} 추천 근거</summary>
      <p>${esc(TIER_BASIS[bp.id] || TIER_BASIS.default)}</p>
      <p>유튜브의 근거 기반 운동 순위(Jeff Nippard 등)와 관련 기사·연구를 모아 앱에 있는 운동에 맞게 정리했어요. 출처마다 등급이 다르면 여러 곳이 겹치는 쪽으로 정했어요. 몸 상태에 맞지 않거나 통증이 있으면 등급과 관계없이 피하세요.</p>
      ${sources.length ? `<ul>${sources.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>` : ''}
    </details>`;
}

/** 세부 부위 아이콘: 해부도에서 그 근육 자리만 확대 */
const IMG_RATIO = 1086 / 1448;
function subIcon(c, zoom = 3.2) {
  const fit = (f, z) => Math.min(100, Math.max(0, ((f * z - 0.5) / (z - 1)) * 100));
  return `<span class="wp-sub-ico" aria-hidden="true" style="background-image:url(./assets/game/anatomy-${c.side === 'back' ? 'back' : 'front'}.webp);background-size:${zoom * 100}% auto;background-position:${fit(c.x / 100, zoom).toFixed(1)}% ${fit(c.y / 100, zoom / IMG_RATIO).toFixed(1)}%"></span>`;
}

/** 세부 부위 칩 (전체 · 전면 · 측면 · 후면 …) — 해당 운동이 있는 칩만 */
function subChips(bp, whole) {
  const subs = subPartsOf(bp.id).map(sp => ({ sp, n: whole.filter(sp.test).length })).filter(x => x.n);
  if (subs.length < 2) return '';
  return `<div class="wp-subs" role="group" aria-label="${esc(bp.ko)} 세부 부위">
    <button type="button" class="wp-sub ${ui.sub === 'all' ? 'on' : ''}" data-action="wp-sub" data-v="all" aria-pressed="${ui.sub === 'all'}"><span class="wp-sub-ico all" aria-hidden="true">${esc(bp.ko)}</span><b>전체</b><small>${whole.length}</small></button>
    ${subs.map(({ sp, n }) => `<button type="button" class="wp-sub ${ui.sub === sp.id ? 'on' : ''}" data-action="wp-sub" data-v="${sp.id}" aria-pressed="${ui.sub === sp.id}">${sp.img ? `<img class="wp-sub-ico" src="./assets/workout/sub/${sp.img}.webp" alt="" width="46" height="46" loading="lazy" decoding="async">` : subIcon(sp.crop)}<b>${esc(sp.ko)}</b><small>${n}</small></button>`).join('')}
  </div>`;
}

function partHtml(st, bp) {
  const whole = exercisesOf(bp);
  const sub = subPartById(bp.id, ui.sub);
  if (!sub) ui.sub = 'all';
  const all = sub ? whole.filter(sub.test) : whole;
  const kinds = Object.keys(EQUIP_KINDS).filter(k => all.some(ex => equipKind(ex) === k));
  if (ui.equip !== 'all' && !kinds.includes(ui.equip)) ui.equip = 'all';
  const rec = ui.view === 'rec';
  return `<div class="wp wp-part">
    ${liveHead(st)}
    <header class="wp-hero">
      <img src="${bodyPartImage(bp.id)}" alt="">
      <a href="#/training${st.active ? '?pick=1' : ''}" class="wp-hero-back" aria-label="부위 다시 고르기">${icon('back')}<span>부위</span></a>
      <div class="wp-hero-txt"><small>${bp.en}</small><h1>${bp.ko}</h1><span>${whole.length}개 운동 · 눌러서 기록 시작</span></div>
    </header>
    <div class="wp-seg" role="tablist" aria-label="운동 보기 방식">
      <button type="button" role="tab" class="${rec ? '' : 'on'}" aria-selected="${!rec}" data-action="wp-view" data-v="all">전체 목록</button>
      <button type="button" role="tab" class="${rec ? 'on' : ''}" aria-selected="${rec}" data-action="wp-view" data-v="rec">추천 <small>S·A·B·C급</small></button>
    </div>
    ${subChips(bp, whole)}
    ${rec ? `<div class="wp-results wp-rec">${recommendHtml(st, bp, all)}</div>` : `${search(`${bp.ko} 운동 검색`)}
    ${kinds.length > 1 ? `<div class="wp-filters" role="group" aria-label="기구 유형">
      ${[['all', '전체'], ...kinds.map(k => [k, EQUIP_KINDS[k]])].map(([k, l]) => `<button type="button" class="wp-chip ${ui.equip === k ? 'on' : ''}" data-action="wp-equip" data-v="${k}" aria-pressed="${ui.equip === k}">${l}</button>`).join('')}
    </div>` : ''}
    <div class="wp-results">${partResults(st, bp, all)}</div>`}
  </div>`;
}

export function pickerHtml(st, params) {
  const bp = bodyPartById(params?.get('part'));
  // 부위가 바뀌면 검색어·필터를 비운다
  const key = bp?.id || 'parts';
  if (ui.part !== key) { ui.part = key; ui.q = ''; ui.equip = 'all'; ui.sub = 'all'; ui.searchOpen = false; }
  return bp ? partHtml(st, bp) : partsHtml(st);
}

// ---------- 종목 선택 → 세션 ----------
/** 고른 종목을 진행 중 세션에 넣고(없으면 이때 세션을 만든다) 기록할 운동의 id를 돌려준다 */
export function pickExercise(exId) {
  const ex = exById(exId);
  if (!ex || ex.inactive) return null;
  const bp = bodyPartOf(ex);
  const st = getState();
  if (!st.active) {
    const r = workout.start({ exIds: [exId], name: `${bp?.ko || ex.part} 운동` });
    if (!r.ok) { toast(r.reason === 'storage' ? '저장 공간이 부족해 시작하지 못했습니다' : '운동을 시작할 수 없습니다', 'warn'); return null; }
    A.setSessionField('active', { source: 'parts', autoName: true }, true);
    return r.session.exercises[0].id;
  }
  // 이미 넣어 둔 운동에 남은 세트가 있으면 그 운동으로 간다 (같은 종목 중복 방지)
  const open = st.active.exercises.find(we => we.exId === exId && we.sets.some(x => !x.done));
  if (open) return open.id;
  A.addExercises('active', [exId]);
  const s = getState().active;
  // 부위로 시작한 운동은 이름을 부위 조합으로 맞춘다 (사용자가 이름을 바꾸면 그대로 둔다)
  if (s.autoName) {
    const parts = [...new Set(s.exercises.map(we => bodyPartOf(exById(we.exId) || we)?.ko || we.part))];
    A.setSessionField('active', { name: `${parts.slice(0, 3).join('·')} 운동` }, true);
  }
  return s.exercises.at(-1)?.id ?? null;
}

/** 클릭 처리. 반환값: 다시 그릴지 여부. onPicked(weId)는 종목을 고른 뒤 호출 */
export function pickerAction(action, el, onPicked) {
  switch (action) {
    case 'wp-pick': {
      const weId = pickExercise(el.dataset.id);
      if (!weId) return true;
      ui.q = '';
      onPicked?.(weId);
      return true;
    }
    case 'wp-routine': startRoutine(el.dataset.id); return false;
    case 'wp-fav': toggleFavExercise(el.dataset.id); return false;
    case 'wp-equip': ui.equip = el.dataset.v; return true;
    case 'wp-sub': ui.sub = el.dataset.v; return true;
    case 'wp-view':
      // 전체 목록 / 추천: 마지막에 고른 쪽을 기억한다
      ui.view = el.dataset.v === 'rec' ? 'rec' : 'all';
      ui.q = '';
      try { localStorage.setItem(VIEW_KEY, ui.view); } catch { /* 저장 못 해도 이번엔 바뀐다 */ }
      return true;
    case 'wp-search':
      // 돋보기: 검색칸을 열면 바로 입력, 닫으면 검색어도 지운다
      ui.searchOpen = !(ui.searchOpen || ui.q);
      if (!ui.searchOpen) ui.q = '';
      else requestAnimationFrame(() => document.getElementById('wp-q')?.focus());
      return true;
    default: return false;
  }
}

/** 검색 입력: 목록만 바꿔 그려 입력 중인 칸의 포커스를 지킨다 */
export function pickerInput(el, root) {
  if (el.id !== 'wp-q') return false;
  ui.q = el.value.trim();
  const st = getState();
  const bp = bodyPartById(ui.part);
  const results = root.querySelector('.wp-results');
  if (!results) return true;
  if (bp) { const sub = subPartById(bp.id, ui.sub); const whole = exercisesOf(bp); results.innerHTML = partResults(st, bp, sub ? whole.filter(sub.test) : whole); }
  else {

    results.hidden = !ui.q;
    root.querySelector('.wp-browse')?.toggleAttribute('hidden', !!ui.q);
    results.innerHTML = ui.q ? searchResults(st) : '';
  }
  return true;
}
