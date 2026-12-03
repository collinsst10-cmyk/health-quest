// HISTORY — 월간/주간 캘린더, 날짜별 운동 기록, 지난 기록 추가·수정·삭제·복제, 검색·필터
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet } from '../ui/sheet.js';
import { loggerHtml, loggerAction, loggerInput, loggerSort } from './logger.js';
import { sessionRow, sessionDetail, summaryStats } from './shared.js';
import { shareSummary } from './training.js';
import { getState, drafts, sessions as Sx, workout, toggleRestDay, sessionActions as A, exById } from '../workout/state.js';
import { byDate, doneSessions, sessionSummary } from '../workout/calc.js';
import { addDays, weekStart, todayKey, dateKey, parseKey, DOW, pad } from '../utils/date.js';
import { TYPE_COLORS, dur } from '../ui/format.js';
import { PARTS, TYPES } from '../data/exerciseDb.js';
import { openShare } from './shareSheet.js';

const ui = { mode: 'month', cursor: todayKey(), selected: todayKey(), openId: null, q: '', ex: '', part: '', routine: '' };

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
          <span class="dots">${v ? v.sessions.slice(0, 3).map(s => `<i style="--c:${TYPE_COLORS[sessionSummary(s).mainType] || TYPE_COLORS.other}"></i>`).join('') : rest ? '<em>휴식</em>' : ''}</span>
          ${ui.mode === 'week' && v ? `<small>${dur(v.sec)}</small>` : ''}
        </button>`;
      }).join('')}
    </div>
    <div class="legend">${Object.entries(TYPES).filter(([k]) => k !== 'other').map(([k, t]) => `<span><i style="--c:${TYPE_COLORS[k]}"></i>${t.label}</span>`).join('')}<span><i class="rest-i"></i>휴식일</span></div>
  </section>`;
}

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
        ${ui.openId === s.id ? `${sessionDetail(s)}
          <div class="ds-actions">
            <button type="button" class="btn ghost sm" data-action="edit" data-id="${esc(s.id)}">${icon('edit')} 수정</button>
            <button type="button" class="btn ghost sm" data-action="repeat" data-id="${esc(s.id)}">${icon('copy')} 다시 하기</button>
            <button type="button" class="btn ghost sm" data-action="share" data-id="${esc(s.id)}">${icon('share')} 공유</button>
            <button type="button" class="btn ghost sm danger-text" data-action="delete" data-id="${esc(s.id)}">${icon('trash')} 삭제</button>
          </div>` : ''}
      </article>`).join('') : `<div class="empty">${rest ? '휴식일로 기록된 날입니다' : future ? '아직 오지 않은 날입니다' : '운동 기록이 없습니다'}</div>`}
    ${future ? '' : `<div class="btn-row">
      <button type="button" class="btn ghost sm" data-action="add-past">${icon('plus')} 이 날짜에 기록 추가</button>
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
    if (!filtering) return s.date.slice(0, 7) === ui.cursor.slice(0, 7);
    if (ui.routine && s.routineId !== ui.routine) return false;
    if (ui.part && !s.exercises.some(we => we.part === ui.part)) return false;
    if (ui.ex && !s.exercises.some(we => we.exId === ui.ex)) return false;
    if (q && ![s.name, s.note, ...s.exercises.map(we => `${we.name} ${exById(we.exId)?.en || ''} ${we.note}`)].some(t => String(t || '').toLowerCase().replace(/\s/g, '').includes(q))) return false;
    return true;
  });
  return `<section class="panel journal">
    <h2 class="block-title">운동 일지 <span class="muted sm">${filtering ? `검색 결과 ${list.length}건` : `${monthLabel(ui.cursor)} · ${list.length}건`}</span></h2>
    <div class="filter-row">
      <label class="search-box">${icon('search')}<input id="h-q" type="search" placeholder="운동명·메모 검색" value="${esc(ui.q)}" data-h="q"></label>
      <select class="input sm" data-h="ex" aria-label="운동 종목 필터"><option value="">모든 종목</option>${usedEx.map(([id, n]) => `<option value="${esc(id)}" ${ui.ex === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    </div>
    <div class="filter-row">
      <select class="input sm" data-h="part" aria-label="부위 필터"><option value="">모든 부위</option>${PARTS.map(p => `<option ${ui.part === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
      <select class="input sm" data-h="routine" aria-label="루틴 필터"><option value="">모든 루틴</option>${[...routineNames].map(([id, name]) => `<option value="${esc(id)}" ${ui.routine === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
    </div>
    <div class="list-plain">${list.length ? list.map(s => sessionRow(s, { action: 'goto' })).join('') : '<div class="empty">해당하는 기록이 없습니다</div>'}</div>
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
  const id = params.get('id');
  const date = params.get('date');
  ui.part = PARTS.includes(params.get('part')) ? params.get('part') : '';
  if (id) {
    const s = st.sessions.find(x => x.id === id);
    if (s) { ui.selected = s.date; ui.cursor = s.date; ui.openId = s.id; }
  } else if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    ui.selected = date; ui.cursor = date;
    const first = st.sessions.find(x => x.date === date && x.status === 'done');
    ui.openId = first?.id || null;
  }
}

export function render(root, st) {
  if (st.draft) { root.innerHTML = editor(st); return; }
  const days = byDate(st.sessions);
  root.innerHTML = `
  <div class="page-head"><h1>운동일지</h1></div>
  <div class="history-grid">
    <div class="h-left">${calendar(st, days)}</div>
    <div class="h-right">${dayPanel(st, days)}</div>
    <div class="h-full">${journal(st)}</div>
  </div>`;
}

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
      const first = st.sessions.find(x => x.date === ui.selected && x.status === 'done');
      ui.openId = first?.id || null;
      if (ui.mode === 'month' && ui.selected.slice(0, 7) !== ui.cursor.slice(0, 7)) ui.cursor = ui.selected;
      return true;
    }
    case 'toggle': ui.openId = ui.openId === id ? null : id; return true;
    case 'goto': {
      const s = st.sessions.find(x => x.id === id);
      if (s) { ui.selected = s.date; ui.cursor = s.date; ui.openId = s.id; window.scrollTo({ top: 0, behavior: 'smooth' }); }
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
    case 'draft-cancel':
      confirmSheet('편집 취소', '변경한 내용이 저장되지 않습니다.', { ok: '나가기' }).then(ok => { if (ok) drafts.cancel(); });
      return false;
    case 'draft-save': {
      const r = drafts.save();
      if (!r.ok) { toast('완료 체크된 세트가 1개 이상 있어야 저장됩니다', 'warn'); return false; }
      ui.selected = ui.cursor = r.session.date; ui.openId = r.session.id;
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
