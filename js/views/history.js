// HISTORY — 월간/주간 캘린더, 날짜별 운동 기록, 지난 기록 추가·수정·삭제·복제, 검색·필터
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet } from '../ui/sheet.js';
import { loggerHtml, loggerAction, loggerInput, loggerSort } from './logger.js';
import { sessionRow, sessionDetail, summaryStats } from './shared.js';
import { shareSummary } from './training.js';
import { getState, drafts, sessions as Sx, workout, toggleRestDay, sessionActions as A, exById, canReopen } from '../workout/state.js';
import { byDate, doneSessions, sessionDay } from '../workout/calc.js';
import { addDays, weekStart, todayKey, dateKey, parseKey, DOW, pad } from '../utils/date.js';
import { dur } from '../ui/format.js';
import { PARTS } from '../data/exerciseDb.js';
import { openShare } from './shareSheet.js';

const ui = { mode: 'month', cursor: todayKey(), selected: todayKey(), day: todayKey(), openId: null, q: '', ex: '', part: '', routine: '', pick: null };

/** 지금 일지 목록에 보이는 기록 (선택 모드의 「전체 선택」 대상) */
let shownIds = [];

const monthLabel = k => { const d = parseKey(k); return `${d.getFullYear()}년 ${d.getMonth() + 1}월`; };

function calendar(st, days) {
  const today = todayKey();
  let start, count;
  if (ui.mode === 'month') {
    const first = `${ui.cursor.slice(0, 7)}-01`;
    start = weekStart(first);
    const d = parseKey(first);
    const last = dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    count = Math.ceil((parseKey(last) - parseKey(start)) / 86400000 / 7 + 0.01) * 7;
    if (count < 35) count = 35;
  } else {
    start = weekStart(ui.cursor);
    count = 7;
  }
  const cells = Array.from({ length: count }, (_, i) => addDays(start, i));
  const title = ui.mode === 'month' ? monthLabel(ui.cursor)
    : `${parseKey(start).getMonth() + 1}/${parseKey(start).getDate()} – ${parseKey(addDays(start, 6)).getMonth() + 1}/${parseKey(addDays(start, 6)).getDate()}`;
  return `<section class="panel cal-panel">
    <header class="cal-head">
      <button type="button" class="icon-btn" data-action="prev" aria-label="이전">${icon('back')}</button>
      <b>${title}</b>
      <button type="button" class="icon-btn flip" data-action="next" aria-label="다음">${icon('back')}</button>
      <div class="seg sm-seg"><button type="button" class="${ui.mode === 'month' ? 'active' : ''}" data-action="mode" data-v="month">월</button><button type="button" class="${ui.mode === 'week' ? 'active' : ''}" data-action="mode" data-v="week">주</button></div>
      <button type="button" class="btn ghost sm" data-action="today">오늘</button>
    </header>
    <div class="cal ${ui.mode}">
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<span class="cal-dow ${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DOW[d]}</span>`).join('')}
      ${cells.map(d => {
        const v = days.get(d);
        const out = ui.mode === 'month' && d.slice(0, 7) !== ui.cursor.slice(0, 7);
        const rest = st.restDays.includes(d);
        return `<button type="button" class="cal-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === ui.selected ? 'sel' : ''} ${v ? 'has' : ''} ${rest ? 'rest' : ''} ${d > today ? 'future' : ''}" data-action="pick" data-v="${d}" aria-label="${d}${v ? ` 운동 ${v.sessions.length}회` : ''}${rest ? ' 휴식일' : ''}">
          <span class="cn">${parseKey(d).getDate()}</span>
          <span class="dots">${v ? Array.from({ length: Math.min(3, v.sessions.length) }, () => '<i></i>').join('') : rest ? '<em>휴식</em>' : ''}</span>
          ${ui.mode === 'week' && v ? `<small>${dur(v.sec)}</small>` : ''}
        </button>`;
      }).join('')}
    </div>
    ${monthStats(st, days)}
    <div class="legend h-legend"><span><i class="lg-on"></i>운동한 날</span><span><i class="lg-today"></i>오늘</span><span><i class="lg-sel"></i>선택한 날</span><span><i class="lg-rest"></i>휴식일</span></div>
  </section>`;
}

/** 달력 아래 한 줄: 이번 달(또는 이번 주) 운동한 날 수 · 횟수 · 시간 */
function monthStats(st, days) {
  const inRange = ui.mode === 'month'
    ? [...days.entries()].filter(([d]) => d.slice(0, 7) === ui.cursor.slice(0, 7))
    : [...days.entries()].filter(([d]) => d >= weekStart(ui.cursor) && d <= addDays(weekStart(ui.cursor), 6));
  const count = inRange.reduce((n, [, v]) => n + v.sessions.length, 0);
  const sec = inRange.reduce((n, [, v]) => n + (v.sec || 0), 0);
  return `<div class="h-month">
    <span><b>${inRange.length}</b><small>운동한 날</small></span>
    <span><b>${count}</b><small>운동 횟수</small></span>
    <span><b>${sec ? dur(sec) : '0분'}</b><small>운동 시간</small></span>
  </div>`;
}

/** 휴대폰: 달력·날짜별 기록 아래에서 전체 일지(검색·삭제)로 내려가는 버튼 */
const journalHint = () => `<button type="button" class="h-next" data-action="h-page">전체 일지 · 검색·삭제 ${icon('chevron')}</button>`;

function dayPanel(st, days) {
  const d = ui.selected;
  const v = days.get(d);
  const rest = st.restDays.includes(d);
  const future = d > todayKey();
  return `<section class="panel day-panel">
    <h2 class="block-title">${parseKey(d).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</h2>
    ${v ? v.sessions.map(s => `<article class="day-session ${ui.openId === s.id ? 'open' : ''}">
        <button type="button" class="ds-head" data-action="toggle" data-id="${esc(s.id)}" aria-expanded="${ui.openId === s.id}">
          <b>${esc(s.name)}</b><small>${new Date(s.startedAt).toTimeString().slice(0, 5)}</small>${icon('chevron')}
        </button>
        ${summaryStats(s)}
        ${canReopen(s) ? `<button type="button" class="ds-reopen" data-action="reopen" data-id="${esc(s.id)}">${icon('play')} 아직 안 끝났어요 · 이어서 운동하기</button>` : ''}
        ${ui.openId === s.id ? `${sessionDetail(s)}
          <div class="ds-actions">
            <button type="button" class="btn ghost sm" data-action="edit" data-id="${esc(s.id)}">${icon('edit')} 수정</button>
            <button type="button" class="btn ghost sm" data-action="repeat" data-id="${esc(s.id)}">${icon('copy')} 다시 하기</button>
            <button type="button" class="btn ghost sm" data-action="share" data-id="${esc(s.id)}">${icon('share')} 공유</button>
            <button type="button" class="btn ghost sm danger-text" data-action="delete" data-id="${esc(s.id)}">${icon('trash')} 삭제</button>
          </div>` : ''}
      </article>`).join('') : `<div class="empty">${rest ? '휴식일로 기록된 날입니다' : future ? '아직 오지 않은 날입니다' : '운동 기록이 없습니다'}</div>`}
    ${future ? '' : `<div class="btn-row">
      <button type="button" class="btn primary sm h-add" data-action="add-past">${icon('plus')} 이 날짜에 기록 추가</button>
      <button type="button" class="btn ghost sm" data-action="rest">${rest ? '휴식일 해제' : '휴식일로 표시'}</button>
    </div>`}
  </section>`;
}

function journal(st) {
  const all = doneSessions(st.sessions).reverse();
  const usedEx = [...new Map(all.flatMap(s => s.exercises.map(we => [we.exId, we.name]))).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const q = ui.q.trim().toLowerCase().replace(/\s/g, '');
  const routineNames = new Map(all.filter(s => s.routineId).map(s => [s.routineId, s.name]));
  for (const routine of st.routines) if (routineNames.has(routine.id)) routineNames.set(routine.id, routine.name);
  const filtering = q || ui.ex || ui.part || ui.routine;
  const list = all.filter(s => {
    if (!filtering) return sessionDay(s).slice(0, 7) === ui.cursor.slice(0, 7);
    if (ui.routine && s.routineId !== ui.routine) return false;
    if (ui.part && !s.exercises.some(we => we.part === ui.part)) return false;
    if (ui.ex && !s.exercises.some(we => we.exId === ui.ex)) return false;
    if (q && ![s.name, s.note, ...s.exercises.map(we => `${we.name} ${exById(we.exId)?.en || ''} ${we.note}`)].some(t => String(t || '').toLowerCase().replace(/\s/g, '').includes(q))) return false;
    return true;
  });
  shownIds = list.map(s => s.id);
  const pick = ui.pick;
  const row = s => (pick
    ? `<div class="h-pick ${pick.has(s.id) ? 'on' : ''}"><span class="h-check" aria-hidden="true">${icon('check')}</span>${sessionRow(s, { action: 'pick-toggle' }).replace('class="srow-item"', `class="srow-item" aria-pressed="${pick.has(s.id)}"`)}</div>`
    : sessionRow(s, { action: 'goto' }));
  const allOn = list.length > 0 && list.every(s => pick?.has(s.id));
  return `<section class="panel journal ${pick ? 'picking' : ''}">
    <h2 class="block-title">운동 일지 <span class="muted sm">${filtering ? `검색 결과 ${list.length}건` : `${monthLabel(ui.cursor)} · ${list.length}건`}</span>
      ${all.length ? `<button type="button" class="btn ghost sm h-pick-btn" data-action="${pick ? 'pick-end' : 'pick-start'}">${pick ? '완료' : '선택·삭제'}</button>` : ''}</h2>
    <div class="filter-row h-search">
      <label class="search-box">${icon('search')}<input id="h-q" type="search" placeholder="운동명·메모 검색" value="${esc(ui.q)}" data-h="q"></label>
    </div>
    <div class="h-filters">
      <select class="input sm ${ui.ex ? 'on' : ''}" data-h="ex" aria-label="운동 종목 필터"><option value="">모든 종목</option>${usedEx.map(([id, n]) => `<option value="${esc(id)}" ${ui.ex === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <select class="input sm ${ui.part ? 'on' : ''}" data-h="part" aria-label="부위 필터"><option value="">모든 부위</option>${PARTS.map(p => `<option ${ui.part === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
      <select class="input sm ${ui.routine ? 'on' : ''}" data-h="routine" aria-label="루틴 필터"><option value="">모든 루틴</option>${[...routineNames].map(([id, name]) => `<option value="${esc(id)}" ${ui.routine === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
    </div>
    <div class="list-plain">${list.length ? list.map(row).join('') : '<div class="empty">해당하는 기록이 없습니다</div>'}</div>
    ${pick ? `<div class="h-selbar" role="group" aria-label="선택한 기록">
        <button type="button" class="btn ghost sm" data-action="pick-all" ${list.length ? '' : 'disabled'}>${allOn ? '선택 해제' : `전체 선택 (${list.length})`}</button>
        <button type="button" class="btn danger solid sm" data-action="pick-delete" ${pick.size ? '' : 'disabled'}>${icon('trash')} ${pick.size ? `${pick.size}건 삭제` : '삭제할 기록 선택'}</button>
      </div>
      <button type="button" class="link danger-text h-wipe" data-action="delete-all">${icon('trash')} 저장된 기록 전체 삭제 (${all.length}건)</button>` : ''}
  </section>`;
}

function editor(st) {
  const d = st.draft;
  const s = d.session;
  const t = new Date(s.startedAt);
  return `<div class="page-head"><button type="button" class="link back-link" data-action="draft-cancel">${icon('back')} 취소</button><h1>${d.mode === 'new' ? '지난 기록 추가' : '기록 수정'}</h1><button type="button" class="btn primary sm" data-action="draft-save">저장</button></div>
  <div class="editor">
    <section class="panel editor-meta">
      <label class="field">운동 이름<input id="d-name" class="input" maxlength="30" value="${esc(s.name)}" data-d="name"></label>
      <div class="grid-3">
        <label class="field">날짜<input id="d-date" class="input" type="date" max="${todayKey()}" value="${s.date}" data-d="date"></label>
        <label class="field">시작 시각<input id="d-time" class="input" type="time" value="${pad(t.getHours())}:${pad(t.getMinutes())}" data-d="time"></label>
        <label class="field">운동 시간(분)<input id="d-min" class="input num" type="number" inputmode="numeric" min="1" max="600" value="${Math.round((s.durationSec || 0) / 60)}" data-d="min"></label>
      </div>
      <p class="muted sm">체크된 세트만 저장됩니다. 저장하면 통계와 개인 최고 기록이 다시 계산됩니다.</p>
    </section>
    ${loggerHtml(s, 'draft')}
    <label class="field session-note">전체 메모<textarea class="input" data-d="note" rows="2" maxlength="500">${esc(s.note || '')}</textarea></label>
  </div>`;
}

export function onEnter(params, st) {
  // 앱을 켜 둔 채 날짜가 바뀌었으면 오늘로 (휴대폰 앱은 며칠씩 켜져 있을 수 있다)
  const today = todayKey();
  if (ui.day !== today) { if (ui.selected === ui.day) ui.selected = today; if (ui.cursor === ui.day) ui.cursor = today; ui.day = today; }
  const id = params.get('id');
  const date = params.get('date');
  ui.part = PARTS.includes(params.get('part')) ? params.get('part') : '';
  if (id) {
    const s = st.sessions.find(x => x.id === id);
    if (s) { ui.selected = ui.cursor = sessionDay(s) || today; ui.openId = s.id; }
  } else if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    ui.selected = date; ui.cursor = date;
    ui.openId = firstOn(st, date)?.id || null;
  }
}

/** 그 날짜의 첫 완료 기록 (홈과 같은 날짜 기준 sessionDay) */
const firstOn = (st, day) => doneSessions(st.sessions).find(x => sessionDay(x) === day);

export function render(root, st) {
  if (st.draft) { root.innerHTML = editor(st); return; }
  const days = byDate(st.sessions);
  // 홈·운동 화면과 같은 흰 바탕·빨강 테마 (.wp 팔레트, body.pick-white)
  // 휴대폰: 한 화면씩 넘기는 두 쪽 (2026-12-15 사용자 요청 「가능하면 다 Full page scroll」)
  //   1쪽 달력 + 고른 날의 기록 · 2쪽 전체 일지(검색·삭제, 길면 그 안에서 스크롤). PC: 달력|날짜별 기록, 아래 전체 일지
  const keep = root.querySelector('.h-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="wp wh h-wrap h-fps">
  <div class="page-head"><h1>운동일지</h1></div>
  <div class="history-grid h-pages">
    <div class="h-page h-page-1">
      <section class="h-left" aria-label="달력">${calendar(st, days)}</section>
      <section class="h-right" aria-label="날짜별 기록">${dayPanel(st, days)}${journalHint()}</section>
    </div>
    <div class="h-page h-page-2">
      <section class="h-full" id="h-journal" aria-label="전체 일지">${journal(st)}</section>
    </div>
  </div></div>`;
  const box = root.querySelector('.h-pages');
  if (box) box.scrollTop = keep;
  if (goPage != null) {
    const n = goPage;
    goPage = null;
    requestAnimationFrame(() => toPage(root, n));
  }
}

/** 쪽 이동: 휴대폰은 두 쪽 상자 안에서, PC는 화면 자체를 */
function toPage(root, n) {
  const box = root.querySelector('.h-pages');
  const el = box?.querySelector(`.h-page-${n + 1}`);
  if (!el) return;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (box.scrollHeight > box.clientHeight + 4 && getComputedStyle(box).overflowY !== 'visible') box.scrollTo({ top: el.offsetTop - box.offsetTop, behavior });
  else (n ? root.querySelector('#h-journal') : root).scrollIntoView({ block: 'start', behavior });
}

/** 다시 그린 뒤 넘어갈 쪽 (0 달력, 1 전체 일지) */
let goPage = null;

export function onAction(action, el, root, st) {
  if (st.draft && loggerAction(action, el, 'draft', st.draft.session)) return false;
  const id = el.dataset.id;
  switch (action) {
    case 'prev':
    case 'next': {
      const dir = action === 'prev' ? -1 : 1;
      if (ui.mode === 'week') ui.cursor = addDays(ui.cursor, 7 * dir);
      else { const d = parseKey(ui.cursor); ui.cursor = dateKey(new Date(d.getFullYear(), d.getMonth() + dir, 1)); }
      return true;
    }
    case 'mode': ui.mode = el.dataset.v; ui.cursor = ui.selected; return true;
    case 'today': ui.cursor = ui.selected = todayKey(); return true;
    case 'pick': {
      ui.selected = el.dataset.v;
      ui.openId = firstOn(st, ui.selected)?.id || null;
      if (ui.mode === 'month' && ui.selected.slice(0, 7) !== ui.cursor.slice(0, 7)) ui.cursor = ui.selected;
      return true; // 고른 날의 기록은 달력 바로 아래 카드에 보인다
    }
    case 'h-page': toPage(root, 1); return false;
    case 'reopen': {
      // 실수로 끝낸 운동을 다시 진행 중으로 (끝낸 지 12시간 안)
      const r = workout.reopen(id);
      if (r.ok) { toast('운동을 이어서 기록해요'); location.hash = '#/training'; return false; }
      toast(r.reason === 'active' ? '진행 중인 운동이 있어요' : '끝낸 지 오래된 기록은 「수정」으로 고쳐 주세요', 'warn');
      return true;
    }
    case 'toggle': ui.openId = ui.openId === id ? null : id; return true;
    case 'goto': {
      const s = st.sessions.find(x => x.id === id);
      if (s) { ui.selected = ui.cursor = sessionDay(s) || ui.selected; ui.openId = s.id; goPage = 0; window.scrollTo({ top: 0, behavior: 'smooth' }); }
      return true;
    }
    case 'edit': drafts.edit(id); window.scrollTo(0, 0); return false;
    case 'add-past': drafts.createForDate(ui.selected); window.scrollTo(0, 0); return false;
    case 'repeat': {
      const r = workout.start({ fromSessionId: id });
      if (r.ok) location.hash = '#/training'; else toast('진행 중인 운동이 있습니다', 'warn');
      return false;
    }
    case 'share': openShare(st.sessions.find(x => x.id === id), shareSummary); return false;
    case 'delete': {
      const s = st.sessions.find(x => x.id === id);
      confirmSheet('기록 삭제', `${s.date} 「${s.name}」 기록을 삭제할까요? 통계와 개인 최고 기록이 다시 계산됩니다.`, { ok: '삭제', danger: true }).then(ok => {
        if (ok) { Sx.remove(id); toast('기록을 삭제했습니다'); }
      });
      return false;
    }
    case 'rest': toggleRestDay(ui.selected); return false;
    // ---- 일지 선택 삭제 ----
    case 'pick-start': ui.pick = new Set(); return true;
    case 'pick-end': ui.pick = null; return true;
    case 'pick-toggle':
      if (!ui.pick) return false;
      if (ui.pick.has(id)) ui.pick.delete(id); else ui.pick.add(id);
      return true;
    case 'pick-all': {
      if (!ui.pick) return false;
      const allOn = shownIds.length && shownIds.every(x => ui.pick.has(x));
      shownIds.forEach(x => (allOn ? ui.pick.delete(x) : ui.pick.add(x)));
      return true;
    }
    case 'pick-delete': {
      const ids = [...(ui.pick || [])].filter(x => st.sessions.some(s => s.id === x));
      if (!ids.length) return false;
      confirmSheet('선택한 기록 삭제', `선택한 운동 기록 ${ids.length}건을 삭제할까요? 삭제하면 되돌릴 수 없고, 통계와 개인 최고 기록이 다시 계산됩니다.`, { ok: `${ids.length}건 삭제`, danger: true }).then(ok => {
        if (!ok) return;
        Sx.removeMany(ids);
        if (ids.includes(ui.openId)) ui.openId = null;
        ui.pick = null;
        toast(`기록 ${ids.length}건을 삭제했습니다`);
      });
      return false;
    }
    case 'delete-all': {
      const n = doneSessions(st.sessions).length;
      if (!n) return false;
      confirmSheet('기록 전체 삭제', `저장된 운동 기록 ${n}건을 모두 삭제할까요? 삭제하면 되돌릴 수 없고, 통계·개인 최고 기록·성장 레벨이 모두 처음으로 돌아갑니다. 진행 중인 운동은 지워지지 않습니다.`, { ok: '동의하고 모두 삭제', danger: true }).then(ok => {
        if (!ok) return;
        Sx.removeAll();
        ui.pick = null; ui.openId = null;
        toast(`기록 ${n}건을 모두 삭제했습니다`);
      });
      return false;
    }
    case 'draft-cancel':
      confirmSheet('편집 취소', '변경한 내용이 저장되지 않습니다.', { ok: '나가기' }).then(ok => { if (ok) drafts.cancel(); });
      return false;
    case 'draft-save': {
      const r = drafts.save();
      if (!r.ok) { toast('완료 체크된 세트가 1개 이상 있어야 저장됩니다', 'warn'); return false; }
      ui.selected = ui.cursor = sessionDay(r.session) || ui.selected; ui.openId = r.session.id;
      toast('기록을 저장했습니다');
      return false;
    }
    default: return false;
  }
}

export function onInput(el, root, st) {
  if (el.dataset.h === 'q') { ui.q = el.value; renderListOnly(root, st); return; }
  if (['ex', 'part', 'routine'].includes(el.dataset.h)) { ui[el.dataset.h] = el.value; renderListOnly(root, st); return; }
  if (!st.draft) return;
  const k = el.dataset.d;
  const s = st.draft.session;
  if (k === 'name') A.setSessionField('draft', { name: el.value.slice(0, 30) || '운동' });
  else if (k === 'note') A.setSessionField('draft', { note: el.value });
  else if (k === 'min') A.setSessionField('draft', { durationSec: Math.max(0, Math.round(+el.value || 0) * 60) });
  else if (k === 'date' || k === 'time') {
    const date = k === 'date' ? el.value : s.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayKey()) return;
    const t = k === 'time' ? el.value : `${pad(new Date(s.startedAt).getHours())}:${pad(new Date(s.startedAt).getMinutes())}`;
    const [h, m] = (t || '18:00').split(':').map(Number);
    const [y, mo, d] = date.split('-').map(Number);
    A.setSessionField('draft', { date, startedAt: new Date(y, mo - 1, d, h || 0, m || 0).getTime() });
  } else loggerInput(el, 'draft');
}

function renderListOnly(root, st) {
  const box = root.querySelector('.journal');
  if (!box) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = journal(st);
  box.querySelector('.list-plain').replaceWith(tmp.querySelector('.list-plain'));
  box.querySelector('.block-title').replaceWith(tmp.querySelector('.block-title'));
}

export function onSort(name, from, to, st) {
  if (name === 'exercises' && st.draft) loggerSort('draft', from, to);
}
