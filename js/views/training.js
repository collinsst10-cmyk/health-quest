// TRAINING — 운동 시작, 실시간 기록, 완료 결과
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet, promptSheet } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { loggerHtml, loggerAction, loggerInput, loggerSort, focusHtml, focusIndex } from './logger.js';
import { sessionRow, sessionDetail, summaryStats, prLabel } from './shared.js';
import { getState, subscribe, workout, sessionActions as A, elapsedSec, restTiming, records, routines, sessions as Sx, routineLastRun, exById } from '../workout/state.js';
import { sessionSummary, doneSessions, estimateMinutes, change, isFilled } from '../workout/calc.js';
import { clock, dur, vol, w, delta, partTag, secText, dist, setText } from '../ui/format.js';
import { openShare } from './shareSheet.js';
import { pickerHtml, pickerAction, pickerInput } from './picker.js';
import { bodyPartOf } from '../data/bodyParts.js';

/** 결과 화면의 부위별 요약: 부위 선택 카드(가슴·등…·유산소) 기준으로 완료 세트를 묶는다 */
function partGroups(s) {
  const groups = new Map();
  for (const we of s.exercises) {
    const sets = we.sets.filter(x => x.done).length;
    if (!sets) continue;
    const ko = bodyPartOf(exById(we.exId) || we)?.ko || we.part;
    const g = groups.get(ko) || { ko, names: [], sets: 0 };
    if (!g.names.includes(we.name)) g.names.push(we.name);
    g.sets += sets;
    groups.set(ko, g);
  }
  return [...groups.values()].sort((a, b) => b.sets - a.sets);
}

import { parseKey } from '../utils/date.js';

const ui = { resultId: null, focus: null, restMini: false, restKey: null };

// 완료 직후 결과 화면 (상태 이벤트가 화면을 다시 그리기 전에 결과 id를 정한다)
subscribe(ev => {
  if (ev.finished) ui.resultId = ev.finished;
  if (ev.started) { ui.resultId = null; ui.focus = null; ui.restMini = false; }
});

// ---------- 공용: 루틴 카드 ----------
export function routineCard(r, { compact = false } = {}) {
  const exs = r.items.map(it => exById(it.exId)).filter(Boolean);
  const parts = [...new Set(exs.map(x => x.part))];
  const sets = r.items.reduce((s, it) => s + (+it.sets || 0), 0);
  const last = routineLastRun(r.id);
  const ago = last ? Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(last).setHours(0, 0, 0, 0)) / 86400000) : null;
  const lastTxt = ago == null ? '실행 기록 없음' : ago === 0 ? '오늘 실행' : `${ago}일 전`;
  return `<article class="rcard ${compact ? 'compact' : ''}" style="--rc:${r.color}">
    <div class="rc-main">
      <div class="rc-title"><b>${esc(r.name)}</b>${r.fav ? `<span class="fav-dot">${icon('star')}</span>` : ''}</div>
      <div class="rc-parts">${parts.slice(0, 4).map(partTag).join('')}</div>
      <div class="rc-nums"><span><b>${r.items.length}</b>종목</span><span><b>${sets}</b>세트</span><span><b>${estimateMinutes(r.items, getState().settings.restDefault)}</b>분</span><span class="muted">${lastTxt}</span></div>
    </div>
    <button type="button" class="btn primary sm rc-start" data-action="start-routine" data-id="${r.id}">${icon('play')} 시작</button>
  </article>`;
}

// ---------- 시작 화면: 부위 선택 아래의 다른 시작 방법 (루틴·최근 운동·빈 운동) ----------
function startExtras(st) {
  const todayDow = new Date().getDay();
  const todays = st.routines.filter(r => r.days?.includes(todayDow));
  const others = st.routines.filter(r => !todays.includes(r)).sort((a, b) => (b.fav - a.fav) || (routineLastRun(b.id) - routineLastRun(a.id)));
  const recent = doneSessions(st.sessions).slice(-5).reverse();
  return `
  <div class="train-start wp-more">
    <h2 class="wp-more-title">다른 방법으로 시작 <span class="head-actions"><a href="#/routine" class="btn ghost sm">나의 루틴</a><button type="button" class="btn ghost sm" data-action="library">${icon('search')} 운동 도감</button></span></h2>
    <section class="panel quick-start">
      <button type="button" class="qs-btn primary" data-action="start-free">${icon('play')}<span><b>빈 운동 시작</b><small>하면서 종목 추가</small></span></button>
      <button type="button" class="qs-btn" data-action="start-pick">${icon('plus')}<span><b>종목 골라서 시작</b><small>라이브러리에서 선택</small></span></button>
    </section>

    ${todays.length ? `<section class="block"><h2 class="block-title">오늘의 루틴</h2><div class="rgrid">${todays.map(r => routineCard(r)).join('')}</div></section>` : ''}

    <section class="block">
      <h2 class="block-title">내 루틴 <a href="#/routine" class="link">관리 ${icon('chevron')}</a></h2>
      ${others.length ? `<div class="rgrid">${others.slice(0, 6).map(r => routineCard(r, { compact: true })).join('')}</div>`
        : todays.length ? '' : `<div class="empty-card">저장된 루틴이 없습니다. <a href="#/routine" class="link">루틴 만들기 ${icon('chevron')}</a></div>`}
    </section>

    <section class="block">
      <h2 class="block-title">최근 운동 불러오기</h2>
      ${recent.length ? `<div class="list-card">${recent.map(s => `<div class="repeat-row">${sessionRow(s, { href: `#/history?id=${encodeURIComponent(s.id)}` })}<button type="button" class="btn ghost sm" data-action="repeat" data-id="${esc(s.id)}">다시 하기</button></div>`).join('')}</div>`
        : '<div class="empty-card">완료한 운동이 아직 없습니다</div>'}
    </section>
  </div>`;
}

// ---------- 진행 중 ----------
function liveView(st, setsOpen, optionsOpen) {
  const s = st.active;
  const done = s.exercises.reduce((n, we) => n + we.sets.filter(x => x.done).length, 0);
  const total = s.exercises.reduce((n, we) => n + we.sets.length, 0);
  const vol0 = sessionSummary(s).volume;
  const { left, ended, overtime, paused } = restTiming(s);
  // 새 휴식이 시작될 때마다 크게(휴대폰은 전체 화면) 보여 준다
  if (s.rest && s.rest.startedAt !== ui.restKey) { ui.restKey = s.rest.startedAt; ui.restMini = false; }
  if (!s.rest) ui.restKey = null;
  const hasPending = we => we.sets.some(set => !set.done);
  const nextExercise = s.exercises.find(we => we.id === ui.focus && hasPending(we)) ?? s.exercises.find(hasPending);
  const nextIndex = nextExercise?.sets.findIndex(set => !set.done);
  const nextSet = nextExercise?.sets[nextIndex];
  const nextNumber = nextSet?.kind === 'W' ? '웜업' : nextSet && `${nextExercise.sets.slice(0, nextIndex + 1).filter(set => set.kind !== 'W').length}세트`;
  const restTag = ui.restMini ? 'div' : 'dialog';
  const ready = !s.rest && s.restReady;
  const readyWe = ready ? s.exercises.find(we => we.id === ready.weId) : null;
  const readyIdx = readyWe ? readyWe.sets.findIndex(set => set.id === ready.setId) : -1;
  const readySet = readyWe?.sets[readyIdx];
  const readyLabel = readySet ? `${readyWe.name} ${readySet.kind === 'W' ? '웜업' : `${readyWe.sets.slice(0, readyIdx + 1).filter(set => set.kind !== 'W').length}세트`} 완료` : '세트 완료';
  return `
  <div class="live ${s.rest ? 'has-rest' : ''} ${ready ? 'has-ready' : ''}">
    <header class="live-bar ${s.pausedAt ? 'paused' : ''}">
      <button type="button" class="live-name" data-action="rename">${esc(s.name)} ${icon('edit')}</button>
      <div class="live-clock"><span data-clock="elapsed">${clock(elapsedSec(s))}</span>${s.pausedAt ? '<small>일시정지</small>' : ''}</div>
      <button type="button" class="icon-btn live-pp" data-action="${s.pausedAt ? 'resume' : 'pause'}" aria-label="${s.pausedAt ? '재개' : '일시정지'}">${icon(s.pausedAt ? 'play' : 'pause')}</button>
      <button type="button" class="btn ghost sm" data-action="finish">운동 종료</button>
    </header>
    <div class="live-progress"><div style="--w:${total ? (done / total) * 100 : 0}%"></div></div>

    <div class="live-grid">
      <div class="live-main">
        ${focusHtml(s, ui.focus)}
        ${loggerHtml(s, 'active', { open: setsOpen, done, total })}
        <details class="live-options" ${optionsOpen ? 'open' : ''}>
          <summary>운동 옵션 ${icon('chevron')}</summary>
          <button type="button" class="btn ghost wide" data-action="rest-start" data-v="${st.settings.restDefault}">${icon('timer')} 휴식 시작</button>
          <a href="#/mypage?section=rest" class="btn ghost wide">휴식 설정</a>
        <label class="field session-note">전체 메모<textarea class="input" data-session-f="note" rows="2" maxlength="500" placeholder="컨디션, 특이사항">${esc(s.note || '')}</textarea></label>
        <button type="button" class="btn ghost danger-text wide" data-action="discard">${icon('trash')} 이 운동 취소</button>
        </details>
      </div>
      <aside class="live-side">
        <section class="panel side-stats">
          <div class="stat-row tight">
            <div><small>완료 세트</small><b>${done}<i>/${total}</i></b></div>
            <div><small>볼륨</small><b>${vol(vol0)}</b></div>
            <div><small>종목</small><b>${s.exercises.length}</b></div>
          </div>
          <ol class="side-ex">${s.exercises.map(we => { const d = we.sets.filter(x => x.done).length; return `<li class="${d === we.sets.length && d ? 'ok' : ''}"><span>${esc(we.name)}</span><small>${d}/${we.sets.length}</small></li>`; }).join('')}</ol>
        </section>
        <section class="panel side-rest">
          <div class="hud-label">${icon('timer')} 휴식 타이머</div>
          <div class="quick-rest">${[60, 90, 120, 180].map(x => `<button type="button" class="chip sm" data-action="rest-start" data-v="${x}">${secText(x)}</button>`).join('')}</div>
        </section>
      </aside>
    </div>

    ${ready ? `<div class="rest-ready" role="region" aria-label="휴식 시작">
      <div class="rr-text"><small>${icon('check')} ${esc(readyLabel)}</small><b>쉬는 시간 <span>${clock(ready.seconds)}</span></b></div>
      <button type="button" class="btn primary rr-go" data-action="rest-ready-start">${icon('timer')} 휴식 시작</button>
      <button type="button" class="rr-close" data-action="rest-ready-close" aria-label="휴식 없이 계속">${icon('x')}</button>
    </div>` : ''}
    ${s.rest ? `<${restTag} class="rest-dock on ${ui.restMini ? 'mini' : 'full'} ${left > 0 && left <= 10 ? 'ending' : ''} ${ended ? 'expired' : ''}" aria-label="휴식 타이머">
      <div class="rest-inner" style="--p:${s.rest.total ? Math.min(1, left / s.rest.total) : 0}">
        <div class="rest-head"><span>${icon('timer')} <b data-rest-label role="status">${ended ? '휴식 끝 · 다음 세트!' : paused ? '휴식 일시정지' : '남은 휴식'}</b></span>
          <span class="rest-elapsed">운동 <b data-clock="elapsed">${clock(elapsedSec(s))}</b></span>
          <button type="button" id="rest-size" class="rest-size" data-action="rest-mini" aria-label="${ui.restMini ? '타이머 크게 보기' : '타이머 작게 보기'}">${ui.restMini ? '크게' : '작게'}</button></div>
        <div class="rest-ring" role="timer"><span data-clock="rest">${ended ? `+${clock(overtime)}` : clock(left)}</span></div>
        <div class="rest-next"><small>다음</small>${nextExercise ? `<b>${esc(nextExercise.name)} · ${nextNumber}</b> <em>${isFilled(nextSet, nextExercise.track) ? esc(setText(nextSet, nextExercise.track)) : ''}</em>` : '<b>남은 세트 없음</b>'}</div>
        <div class="rest-adj">
          <button type="button" class="btn ghost" id="rest-less" data-action="rest-adj" data-v="-30" ${ended ? 'disabled' : ''}>−30초</button>
          <button type="button" class="btn ghost" id="rest-add" data-action="rest-adj" data-v="30">+30초</button>
        </div>
        <button type="button" id="rest-go" class="btn primary rest-go" data-action="rest-skip">${icon('play')} ${nextExercise ? '다음 세트 시작' : '운동 화면으로'}</button>
      </div>
    </${restTag}>` : ''}
  </div>`;
}

// ---------- 완료 결과 ----------
function resultView(st) {
  const s = st.sessions.find(x => x.id === ui.resultId);
  if (!s) { ui.resultId = null; return pickerHtml(st, null, startExtras(st)); }
  const sm = sessionSummary(s);
  const prs = records().events.filter(e => e.sessionId === s.id);
  // 이전 동일 운동: 같은 루틴, 없으면 같은 이름
  const prev = doneSessions(st.sessions).filter(x => x.id !== s.id && x.startedAt < s.startedAt && (s.routineId ? x.routineId === s.routineId : x.name === s.name)).pop();
  const psm = prev && sessionSummary(prev);
  const fromRoutine = s.routineId && st.routines.some(r => r.id === s.routineId);
  return `
  <div class="result">
    <section class="panel result-hero">
      <div class="result-check">${icon('check')}</div>
      <h1>운동 완료</h1>
      <div class="muted">${esc(s.name)} · ${parseKey(s.date).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</div>
      ${summaryStats(s)}
      <div class="rc-parts center">${sm.parts.map(partTag).join('')}</div>
    </section>

    <section class="panel">
      <h2 class="block-title">부위별 요약</h2>
      <ul class="part-sum">${partGroups(s).map(g => `<li><span class="ptag">${esc(g.ko)}</span><span>${g.names.map(esc).join(', ')}</span><b>${g.sets}세트</b></li>`).join('')}</ul>
    </section>

    ${prs.length ? `<section class="panel"><h2 class="block-title">${icon('trophy')} 개인 최고 기록 ${prs.length}개</h2>
      <ul class="pr-list">${prs.map(e => `<li><b>${esc(e.name)}</b><span>${prLabel(e.kind)}</span><span class="pr-val">${fmtPr(e.kind, e.value)} <small>이전 ${fmtPr(e.kind, e.prev)}</small></span></li>`).join('')}</ul></section>` : ''}

    <section class="panel">
      <h2 class="block-title">이전 동일 운동 대비</h2>
      ${psm ? `<div class="cmp-grid">
          <div><small>시간</small><b>${dur(sm.durationSec)}</b>${delta(change(sm.durationSec, psm.durationSec))}</div>
          <div><small>세트</small><b>${sm.sets}</b>${delta(change(sm.sets, psm.sets))}</div>
          ${sm.volume || psm.volume ? `<div><small>볼륨</small><b>${vol(sm.volume)}</b>${delta(change(sm.volume, psm.volume))}</div>` : ''}
        </div><div class="muted sm">비교 대상: ${esc(prev.date)} ${esc(prev.name)}</div>`
        : '<div class="empty">비교할 이전 동일 운동이 없습니다</div>'}
    </section>

    <section class="panel">
      <h2 class="block-title">기록</h2>
      ${sessionDetail(s)}
      <button type="button" class="btn ghost sm" data-action="result-note">${icon('note')} ${s.note ? '메모 수정' : '메모 남기기'}</button>
    </section>

    <div class="btn-col">
      ${fromRoutine ? '' : `<button type="button" class="btn ghost big" data-action="save-routine">${icon('routine')} 새 루틴으로 저장</button>`}
      <button type="button" class="btn ghost big" data-action="share">${icon('share')} 운동 결과 공유</button>
      <a href="#/history?id=${encodeURIComponent(s.id)}" class="btn ghost big">${icon('history')} 운동일지에서 보기</a>
      <button type="button" class="btn primary big" data-action="close-result">확인</button>
    </div>
  </div>`;
}

const fmtPr = (k, v) => (k === 'e1rm' || k === 'kg' ? w(v) : k === 'reps' ? `${v}회` : k === 'sec' ? secText(v) : k === 'km' ? dist(v) : v);

// 현재 세트 카드에서 세트 완료·운동 넘김·휴식 건너뛰기를 하면, 카드가 화면에서 벗어나 있을 때만 부드럽게 맞춘다.
// (아래 전체 세트 목록을 고치는 중에는 화면을 끌어올리지 않는다)
let alignFocus = 0; // 요청 시각 — 바로 이어지는 다시 그리기에서만 유효
function keepFocusInView(root) {
  if (Date.now() - alignFocus > 800) return;
  alignFocus = 0;
  requestAnimationFrame(() => {
    const card = root.querySelector('.focus') || root.querySelector('.srow:not(.done)');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const bar = root.querySelector('.live-bar')?.getBoundingClientRect().bottom || 0;
    const dock = root.querySelector('.rest-dock.on .rest-inner')?.getBoundingClientRect().top || innerHeight;
    if (r.top >= bar - 1 && r.bottom <= dock) return;
    card.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

export function render(root, st, params = null) {
  const setsOpen = root.querySelector('.live-sets')?.open;
  const optionsOpen = root.querySelector('.live-options')?.open;
  // ?part=… 부위별 운동 선택, ?pick=1 진행 중 운동에 다음 운동 추가. 운동 전이면 부위 선택이 첫 화면이다
  const picking = !!(params?.get('part') || params?.get('pick'));
  root.innerHTML = picking ? pickerHtml(st, params)
    : st.active ? liveView(st, setsOpen, optionsOpen)
      : ui.resultId ? resultView(st) : pickerHtml(st, params, startExtras(st));
  if (picking) return;
  const dialog = root.querySelector('dialog.rest-dock');
  if (dialog) {
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      ui.restMini = true;
      render(root, getState());
      root.querySelector('#rest-size')?.focus({ preventScroll: true });
    });
    dialog.showModal();
  }
  if (st.active) keepFocusInView(root); else alignFocus = 0;
}

// ---------- 이벤트 ----------
async function begin(opts) {
  const r = workout.start(opts);
  if (r.ok) { ui.resultId = null; return; }
  if (r.reason === 'active') toast('진행 중인 운동이 있습니다. 먼저 완료하거나 취소하세요', 'warn');
}

async function finish(st) {
  const s = st.active;
  const undone = s.exercises.reduce((n, we) => n + we.sets.filter(x => !x.done).length, 0);
  const filledUndone = s.exercises.reduce((n, we) => n + we.sets.filter(x => !x.done && isFilled(x, we.track)).length, 0);
  const anyDone = s.exercises.some(we => we.sets.some(x => x.done));
  if (!anyDone) {
    if (await confirmSheet('완료한 세트가 없습니다', '저장할 기록이 없습니다. 이 운동을 취소할까요?', { ok: '운동 취소', danger: true })) workout.discard();
    return;
  }
  const msg = undone ? `완료 체크하지 않은 ${undone}세트${filledUndone ? `(값 입력됨 ${filledUndone})` : ''}는 기록에서 제외됩니다.` : '운동을 마치고 오늘 기록을 저장할까요?';
  if (!await confirmSheet('운동 종료', msg, { ok: '종료하고 저장' })) return;
  const r = workout.finish();
  if (r.ok) window.scrollTo(0, 0);
}

export function onAction(action, el, root, st) {
  if (action.startsWith('wp-')) {
    // 종목을 고르면 그 운동의 기록 화면으로 (세션이 없으면 이때 만들어진다)
    return pickerAction(action, el, weId => {
      ui.focus = weId; ui.resultId = null; alignFocus = Date.now();
      if (location.hash !== '#/training') location.hash = '#/training';
      window.scrollTo(0, 0);
    });
  }
  const s = st.active;
  if (s && action === 'toggle-done' && el.closest('.focus')) {
    // 포커스한 운동의 세트를 모두 끝내면 다음 미완료 운동으로 자동 이동
    const weId = el.closest('[data-we]').dataset.we;
    alignFocus = Date.now();
    loggerAction(action, el, 'active', s);
    const we = getState().active?.exercises.find(x => x.id === weId);
    if (we && !we.sets.some(x => !x.done)) { ui.focus = null; return true; }
    return false;
  }
  if (s && loggerAction(action, el, 'active', s)) return false;
  switch (action) {
    case 'focus-go': {
      const we = s?.exercises[+el.dataset.v];
      if (we) { ui.focus = we.id; alignFocus = Date.now(); }
      return true;
    }
    case 'rest-mini': ui.restMini = !ui.restMini; return true;
    case 'library': openLibrary({ mode: 'browse' }); return false;
    case 'start-free': begin({}); return false;
    case 'start-pick': openLibrary({ mode: 'pick', title: '시작할 운동 선택', onPick: ids => begin({ exIds: ids }) }); return false;
    case 'start-routine': begin({ routineId: el.dataset.id }); return false;
    case 'repeat': begin({ fromSessionId: el.dataset.id }); return false;
    case 'rename':
      promptSheet('운동 이름', { value: s.name, maxlength: 30 }).then(v => { if (v?.trim()) A.setSessionField('active', { name: v.trim() }, false); });
      return false;
    case 'pause': workout.pause(); return false;
    case 'resume': workout.resume(); return false;
    case 'finish': finish(st); return false;
    case 'discard':
      confirmSheet('운동 취소', '진행 중인 기록이 모두 삭제됩니다.', { ok: '운동 취소', danger: true }).then(ok => { if (ok) { workout.discard(); toast('운동을 취소했습니다'); } });
      return false;
    case 'rest-adj': workout.adjustRest(+el.dataset.v); return false;
    case 'rest-skip':
      alignFocus = Date.now();
      if (s?.pausedAt) workout.resume();
      workout.skipRest();
      root.querySelector('.focus-done, .focus-allset .primary')?.focus({ preventScroll: true });
      return false;
    case 'rest-start': workout.startRest(+el.dataset.v); return false;
    case 'rest-ready-start': workout.startRest(); return false;
    case 'rest-ready-close': workout.dismissRestReady(); return false;
    case 'close-result': ui.resultId = null; return true;
    case 'result-note': {
      const sess = st.sessions.find(x => x.id === ui.resultId);
      promptSheet('운동 메모', { value: sess?.note || '', multiline: true, maxlength: 500 }).then(v => { if (v != null) Sx.update(sess.id, { note: v.trim() }); });
      return false;
    }
    case 'save-routine': {
      const sess = st.sessions.find(x => x.id === ui.resultId);
      promptSheet('루틴 이름', { value: sess.name === '자유 운동' ? '' : sess.name, placeholder: '예: 상체 A', maxlength: 30 }).then(v => {
        if (v == null) return;
        const r = routines.fromSession(sess, v.trim() || sess.name);
        Sx.update(sess.id, { routineId: r.id, name: r.name });
        toast(`「${r.name}」 루틴으로 저장했습니다`);
      });
      return false;
    }
    case 'share': {
      const sess = st.sessions.find(x => x.id === ui.resultId);
      openShare(sess, shareSummary);
      return false;
    }
    default: return false;
  }
}

export function shareSummary(s) {
  const sm = sessionSummary(s);
  const prs = records().events.filter(e => e.sessionId === s.id);
  return [
    `[용원헬스] ${s.name} · ${s.date}`,
    `${dur(sm.durationSec)} · ${sm.exercises}종목 · ${sm.sets}세트${sm.volume ? ` · ${vol(sm.volume)}` : ''}${sm.cardioKm ? ` · ${dist(sm.cardioKm)}` : ''}`,
    s.exercises.map(we => `- ${we.name} ${we.sets.length}세트`).join('\n'),
    prs.length ? `🏆 PR: ${prs.map(e => `${e.name} ${prLabel(e.kind)} ${fmtPr(e.kind, e.value)}`).join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

export function onInput(el, root, st) {
  if (pickerInput(el, root)) return;
  if (!st.active) return;

  if (el.dataset.sessionF) { A.setSessionField('active', { [el.dataset.sessionF]: el.value }, true); return; }
  loggerInput(el, 'active');
}

export function onSort(name, from, to, st) {
  if (name === 'exercises' && st.active) loggerSort('active', from, to);
}
