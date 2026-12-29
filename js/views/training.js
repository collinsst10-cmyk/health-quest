// TRAINING — 운동 시작, 실시간 기록, 완료 결과
import { coachReview, coachNext, coachItems, coachTip, coachPraise } from './coach.js';
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet, promptSheet, choose } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { nextText, loggerAction, loggerInput, loggerSort, exercisePage } from './logger.js';
import { groupOf, nextInRound, roundStart } from '../workout/superset.js';
import { prLabel } from './shared.js';
import { getState, subscribe, workout, sessionActions as A, elapsedSec, restTiming, records, routines, sessions as Sx, routineLastRun, exById, updateSettings, canReopen } from '../workout/state.js';
import { sessionSummary, estimateMinutes, isFilled, doneSessions, workSets } from '../workout/calc.js';
import { clock, dur, w, partTag, secText, dist, setText, toW, unit, vol, inKg, withUnit, exUnit, setName, setNo } from '../ui/format.js';
import { openShare } from './shareSheet.js';
import { enableRestAlerts } from '../workout/restPush.js';
import { pickerHtml, pickerAction, pickerInput } from './picker.js';

/** 휴식 화면 배경: 모든 부위에 같은 그림 하나. 바꾸려면 이 파일만 교체 (세로 9:16, 가운데 어둡게) */
const REST_BG = './assets/workout/rest-bg.webp';

import { parseKey } from '../utils/date.js';
import { achievements, MILESTONES } from './status.js';

const celebrated = new Set(); // 축하 효과는 운동마다 한 번만 (다시 그려도 반복하지 않게)
const ui = { resultId: null, focus: null, restMini: false, restKey: null, tab: 'log', sel: null };

// 완료 직후 결과 화면 (상태 이벤트가 화면을 다시 그리기 전에 결과 id를 정한다)
subscribe(ev => {
  if (ev.finished) ui.resultId = ev.finished;
  if (ev.started) { ui.resultId = null; ui.focus = null; ui.restMini = false; ui.tab = 'log'; ui.sel = null; }
});

// ---------- 공용: 루틴 카드 ----------
// 휴식 화면 설정 한 줄: 자동 넘김 · 잠금화면 알림 · 끝 소리 (MY 설정과 같은 값). ±초 버튼과 같은 폭의 카드 3칸
function restOptions(set) {
  const autoNext = set.restAutoNext !== false;
  const canNotify = !!globalThis.Notification;
  const notifyOn = canNotify && set.notify && Notification.permission === 'granted';
  const sound = set.sound === false ? 'off' : ['signal', 'song'].includes(set.restSound) ? set.restSound : 'chime';
  const order = sound === 'song' ? ['song', 'chime', 'signal', 'off'] : ['chime', 'signal', 'off'];
  const next = order[(order.indexOf(sound) + 1) % order.length];
  const names = { chime: '벨', signal: '신호등', song: '내 노래', off: '끔' };
  const opt = (on, ico, label, value, attrs) =>
    `<button type="button" class="ro ${on ? 'on' : ''}" ${attrs}>${icon(ico)}<span><small>${label}</small><b>${value}</b></span></button>`;
  return `<div class="rest-opts" role="group" aria-label="휴식 설정">
    ${opt(autoNext, 'play', '자동 넘김', autoNext ? '켜짐' : '꺼짐', `role="switch" aria-checked="${autoNext}" data-action="rest-auto" aria-label="휴식 끝나면 자동으로 다음 세트"`)}
    ${canNotify ? opt(notifyOn, 'bell', '잠금 알림', notifyOn ? '켜짐' : '꺼짐', `role="switch" aria-checked="${notifyOn}" data-action="rest-notify" aria-label="화면 꺼져도 휴식 끝 알림"`) : ''}
    ${opt(sound !== 'off', 'pulse', '끝 소리', names[sound], `data-action="rest-sound" data-v="${next}" ${next !== 'off' ? `data-rest-preview="${next === 'chime' ? '' : next}"` : ''} aria-label="휴식 끝 소리: ${names[sound]} (누르면 ${names[next]})"`)}
  </div>`;
}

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

// ---------- 진행 중: 운동 기록 화면 + 휴식 화면 ----------
function liveView(st) {
  const s = st.active;
  const { left, ended, overtime, paused } = restTiming(s);
  // 새 휴식이 시작될 때마다 크게(휴대폰은 전체 화면) 보여 준다
  if (s.rest && s.rest.startedAt !== ui.restKey) { ui.restKey = s.rest.startedAt; ui.restMini = false; }
  if (!s.rest) { ui.restKey = null; ui.restPick = false; }
  const hasPending = we => we.sets.some(set => !set.done);
  const nextExercise = s.exercises.find(we => we.id === ui.focus && hasPending(we)) ?? s.exercises.find(hasPending);
  const nextIndex = nextExercise?.sets.findIndex(set => !set.done);
  const nextSet = nextExercise?.sets[nextIndex];
  const nextNumber = nextSet && setName(nextSet.kind, setNo(nextExercise.sets, nextIndex));
  const restTag = ui.restMini ? 'div' : 'dialog';
  const ready = !s.rest && s.restReady;
  const setLabel = (weId, setId) => {
    const we = s.exercises.find(x => x.id === weId);
    const i = we ? we.sets.findIndex(set => set.id === setId) : -1;
    if (i < 0) return '';
    return setName(we.sets[i].kind, setNo(we.sets, i));
  };
  const readyWe = ready ? s.exercises.find(we => we.id === ready.weId) : null;
  const readyLabel = readyWe ? `${readyWe.name} ${setLabel(ready.weId, ready.setId)} 완료` : '세트 완료';
  const restWe = s.rest ? s.exercises.find(x => x.id === s.rest.weId) : null;
  const restDone = s.rest ? setLabel(s.rest.weId, s.rest.setId) : '';
  return `
  <div class="wp wl ${s.rest ? 'has-rest' : ''} ${ready ? 'has-ready' : ''}">
    ${exercisePage(s, ui.focus, { tab: ui.tab, clockText: clock(elapsedSec(s)), paused: !!s.pausedAt, sel: ui.sel, bestReps: ui.bestReps || 8 })}
  </div>
  ${ready ? `<div class="rest-ready" role="region" aria-label="휴식 시작">
    <div class="rr-text"><small>${icon('check')} ${esc(readyLabel)}</small><b>쉬는 시간 <span>${clock(ready.seconds)}</span></b></div>
    <button type="button" class="btn primary rr-go" data-action="rest-ready-start">${icon('timer')} 휴식 시작</button>
    <button type="button" class="rr-close" data-action="rest-ready-close" aria-label="휴식 없이 계속">${icon('x')}</button>
  </div>` : ''}
  ${s.rest ? `<${restTag} class="rest-dock on ${ui.restMini ? 'mini' : 'full'} ${left > 0 && left <= 10 ? 'ending' : ''} ${ended ? 'expired' : ''} ${paused ? 'paused' : ''}" aria-label="휴식 타이머">
    ${ui.restMini ? '' : `<img class="rest-bg" src="${REST_BG}" alt="">`}
    <div class="rest-inner" style="--p:${s.rest.total ? Math.min(1, left / s.rest.total) : 0}">
      <div class="rest-head">
        <span class="rest-title"><b>휴식 중</b>${restDone ? `<small>${esc(restWe?.name || '')} ${esc(restDone)} 완료</small>` : ''}</span>
        <button type="button" id="rest-size" class="rest-size" data-action="rest-mini" aria-label="${ui.restMini ? '휴식 타이머 크게 보기' : '타이머를 작게 줄이고 기록 화면 보기'}">${ui.restMini ? '크게' : `${icon('note')}<span>기록 보기</span>`}</button>
      </div>
      <div class="rest-ring" role="timer">
        ${ui.restMini ? '' : restArc(s.rest, left, ended, paused)}
        <button type="button" class="rest-pp" data-action="${s.pausedAt ? 'resume' : 'pause'}" aria-label="${s.pausedAt ? '다시 시작' : '일시정지'}">${icon(s.pausedAt ? 'play' : 'pause')}</button>
        <small data-rest-label role="status">${ended ? '휴식 끝 · 다음 세트!' : paused ? '휴식 일시정지' : '남은 휴식'}</small>
        <span data-clock="rest">${ended ? `+${clock(overtime)}` : clock(left)}</span>
        <button type="button" class="rest-total ${ui.restPick ? 'on' : ''}" aria-expanded="${!!ui.restPick}" data-action="rest-set" aria-label="휴식 시간 바꾸기 (지금 ${secText(s.rest.total)})">설정 ${clock(s.rest.total)} ${icon('chevron')}</button>
      </div>
      <div class="rest-next"><small>다음</small>${nextExercise ? `<b>${esc(nextExercise.name)} · ${nextNumber}</b> <em>${esc(nextText(nextExercise, nextSet, s))}</em>` : '<b>남은 세트 없음</b>'}</div>
      ${ui.restPick && !ui.restMini ? `<div class="rest-presets" role="group" aria-label="휴식 시간 고르기">${REST_PRESETS.map(x => `<button type="button" class="rest-chip ${s.rest.total === x ? 'on' : ''}" data-action="rest-preset" data-v="${x}">${clock(x)}</button>`).join('')}</div>` : ''}
      <div class="rest-adj" role="group" aria-label="휴식 시간 조절">
        ${[-30, -10, 10, 30].map(d => `<button type="button" class="rest-chip" ${d === -30 ? 'id="rest-less"' : d === 30 ? 'id="rest-add"' : ''} data-action="rest-adj" data-v="${d}" ${d < 0 && ended ? 'disabled' : ''} aria-label="${d < 0 ? `${-d}초 줄이기` : `${d}초 늘리기`}">${d < 0 ? '−' : '+'}${Math.abs(d)}<i>초</i></button>`).join('')}
      </div>
      ${ui.restMini ? '' : restOptions(st.settings)}
      <button type="button" id="rest-go" class="btn primary rest-go" data-action="rest-skip" autofocus>${nextExercise ? '다음 세트 시작' : '운동 화면으로'} <span aria-hidden="true">${icon('chevron')}</span></button>
    </div>
  </${restTag}>` : ''}`;
}

/**
 * 휴식 원: 남은 시간만큼 빨간 호가 끊김 없이 줄어든다.
 * 남은 비율에서 시작해 남은 초 동안 0까지 줄어드는 CSS 애니메이션 (일시정지하면 멈춘다)
 */
function restArc(rest, left, ended, paused) {
  const ms = ended ? 0 : rest.pausedLeft ?? Math.max(0, rest.endsAt - Date.now());
  const from = rest.total ? Math.min(1, ms / (rest.total * 1000)) : 0;
  return `<svg class="rest-arc" viewBox="0 0 100 100" aria-hidden="true">
    <circle class="rest-track" cx="50" cy="50" r="46" pathLength="100"/>
    <circle class="rest-fill ${ended || paused ? 'still' : ''}" cx="50" cy="50" r="46" pathLength="100"
      style="--from:${(100 * (1 - from)).toFixed(3)};stroke-dashoffset:${(100 * (1 - from)).toFixed(3)};animation-duration:${(ms / 1000).toFixed(2)}s"/>
  </svg>`;
}

const REST_PRESETS = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

// ---------- 완료 결과 ----------
/** 총 볼륨: 1톤이 넘으면 t로 짧게 */
function volShort(kg) {
  const v = toW(kg) || 0;
  return v >= 1000 ? { n: `${Math.round(v / 100) / 10}`, u: unit() === 'lb' ? 'k lb' : 't' } : { n: `${Math.round(v)}`, u: unit() };
}

function resultView(st) {
  const s = st.sessions.find(x => x.id === ui.resultId);
  if (!s) { ui.resultId = null; return pickerHtml(st, null); }
  const sm = sessionSummary(s);
  const prs = records().events.filter(e => e.sessionId === s.id);
  const fromRoutine = s.routineId && st.routines.some(r => r.id === s.routineId);
  const v = volShort(sm.volume);
  const third = sm.volume || !sm.cardioKm ? { ic: 'weight', k: '총 볼륨', n: v.n, u: v.u } : { ic: 'run', k: '총 거리', n: dist(sm.cardioKm).replace(/[a-z]+$/i, ''), u: dist(sm.cardioKm).match(/[a-z]+$/i)?.[0] || '' };
  const minutes = Math.max(1, Math.round(sm.durationSec / 60));
  const party = !celebrated.has(s.id) && (prs.length > 0 || resultWins(st, s).goalHit);
  const calm = celebrated.has(s.id);
  celebrated.add(s.id);
  // 한 화면씩 넘기는 3쪽: ① 체크(끝났다는 확인·오늘 숫자) ② 성과(이번 주·신기록·평소와 비교) ③ 마무리(다음 운동·메모·공유)
  // 「확인」은 쪽 밖에 고정해 어느 쪽에서나 바로 끝낼 수 있다. 한 쪽은 반드시 한 화면에 들어와야 한다.
  const pages = [
    `<header class="rs-top"><h1>운동 완료!</h1><p><b>${parseKey(s.date).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</b></p></header>
    ${coachReview(st, s)}
    ${statStrip(st, s, sm, third, minutes)}
    ${coachPraise(st, s, records().events, { pr: fmtPr, vol: v => { const x = volShort(v); return `${x.n}${x.u}`; } })}
    ${coachTip(st, s, sm.parts)}`,
    `<h2 class="rs-h">오늘의 <em>성과</em></h2>
    ${winHtml(st, s)}
    ${coachItems(st, s)}
    ${liftedHtml(sm.volume)}`,
    `<h2 class="rs-h">다음을 <em>준비해요</em></h2>
    ${coachNext(st, s)}
    <button type="button" class="rs-note" data-action="result-note">${icon('edit')}<span><small>오늘의 운동 메모</small><b class="${s.note ? '' : 'empty'}">${s.note ? esc(s.note) : '눌러서 컨디션이나 다음 목표를 남겨 보세요'}</b></span></button>
    <div class="rs-links">
      <button type="button" data-action="share">${icon('share')}공유</button>
      ${fromRoutine ? '' : `<button type="button" data-action="save-routine">${icon('routine')}루틴으로 저장</button>`}
      <a href="#/history?id=${encodeURIComponent(s.id)}">${icon('history')}자세히 보기</a>
    </div>
    ${canReopen(s) ? `<button type="button" class="rs-reopen" data-action="reopen" data-id="${esc(s.id)}">${icon('back')} 아직 안 끝났어요 · 이어서 운동하기</button>` : ''}`,
  ];
  const nextBtn = i => (i < pages.length - 1 ? `<button type="button" class="st-next" data-action="rs-page" data-v="${i + 1}">${RS_PAGES[i + 1]} ${icon('chevron')}</button>` : '');
  return `
  <div class="wp rs st-fps rs-fps ${calm ? 'calm' : ''}">
    ${party ? `<div class="rs-confetti" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>` : ''}
    <div class="st-pages">${pages.map((p, i) => `<section class="st-page rs-p${i}" aria-label="${RS_PAGES[i]}">${p}${nextBtn(i)}</section>`).join('')}</div>
    <div class="rs-foot"><button type="button" class="btn primary big rs-save" data-action="close-result">확인</button></div>
    <nav class="st-dots" aria-label="완료 화면 쪽">${RS_PAGES.map((l, i) => `<button type="button" data-action="rs-page" data-v="${i}" aria-label="${i + 1}쪽: ${l}" ${i ? '' : 'aria-current="true"'}><i></i></button>`).join('')}</nav>
  </div>`;
}
const RS_PAGES = ['운동 완료', '오늘의 성과', '다음 준비'];

/** 완료 화면: 메모를 저장해 다시 그려도 보던 쪽에 머물고, 오른쪽 점이 지금 쪽을 따라간다 */
function bindResult(root, keep) {
  const box = root.querySelector('.rs-fps .st-pages');
  if (!box) return;
  if (keep) { box.style.scrollBehavior = 'auto'; box.scrollTop = keep; box.style.scrollBehavior = ''; }
  const dots = [...root.querySelectorAll('.rs-fps .st-dots button')];
  const sync = () => {
    const y = box.scrollTop + box.clientHeight / 3;
    let cur = 0;
    [...box.children].forEach((p, i) => { if (p.offsetTop - box.offsetTop <= y) cur = i; });
    dots.forEach((b, i) => { if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  box.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  sync();
  playResult(root, box);
}
/** 완료 화면 연출 (css는 coach.css): 처음 열 때 한 번만. 한마디가 찍히고 → 숫자가 올라가고 → 칭찬칸이 터진다. 2쪽은 넘겨서 보일 때 시작 */
function playResult(root, box) {
  if (root.querySelector('.rs-fps').classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (getState().settings.vibrate) setTimeout(() => box.isConnected && navigator.vibrate?.([35, 900, 20]), 560);
  root.querySelectorAll('.rs-strip b').forEach((b, i) => {
    const node = b.firstChild, end = node?.nodeType === 3 ? node.data : '', to = parseFloat(end);
    if (!(to > 0) || !/^[\d.]+$/.test(end)) return;
    const point = (end.split('.')[1] || '').length, from = performance.now() + 950 + i * 130;
    node.data = (0).toFixed(point);
    const tick = now => {
      const t = Math.min(1, Math.max(0, (now - from) / 700));
      node.data = t === 1 ? end : (to * (1 - (1 - t) ** 3)).toFixed(point);
      if (t < 1 && node.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const later = box.children[1];
  if (!later || !window.IntersectionObserver) return;
  later.classList.add('wait');
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { later.classList.replace('wait', 'play'); io.disconnect(); } }, { threshold: .3 });
  io.observe(later);
}
function toResultPage(root, n) {
  const box = root.querySelector('.rs-fps .st-pages'), el = box?.children[n];
  if (!el) return;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (box.scrollHeight > box.clientHeight + 4) box.scrollTo({ top: el.offsetTop - box.offsetTop, behavior });
  else el.scrollIntoView({ behavior, block: 'start' });
}

/** 신기록이 얼마나 올랐는지: 「+2.5kg」 */
function prUp(e) {
  const d = +e.value - +(e.prev || 0);
  if (!(e.prev > 0) || !(d > 0)) return '';
  const t = e.kind === 'e1rm' || e.kind === 'kg' ? `+${w(d)}` : e.kind === 'reps' ? `+${d}회` : e.kind === 'sec' ? `+${secText(d)}` : e.kind === 'km' ? `+${dist(d)}` : '';
  return t ? ` <em class="rs-up">${esc(t)}</em>` : '';
}

/**
 * 운동을 끝낸 순간의 성취 (2026-12-15 사용자 요청: 성취감을 더): 이번 주(최근 7일) 몇 번째인지, 목표를 막 채웠는지,
 * 몇 주 연속 목표 달성 중인지, 운동한 날 수 이정표(10일·20일…)를 막 넘었는지
 */
export function resultWins(st, s) {
  const a = achievements(st, s.date);
  const sameDay = doneSessions(st.sessions).filter(x => x.date === s.date && x.id !== s.id && (x.endedAt || 0) < (s.endedAt || Infinity)).length > 0;
  const before = sameDay ? a.week : a.week - 1; // 이 운동 전 이번 주 운동한 날
  const goalHit = !sameDay && before < a.goal && a.week >= a.goal;
  const milestone = !sameDay && MILESTONES.includes(a.total) && a.total > 1 ? a.total : 0;
  return { ...a, before, goalHit, milestone, sameDay };
}

function winHtml(st, s) {
  const r = resultWins(st, s);
  const { goal, week, before, streak } = r;
  const C = 2 * Math.PI * 30;
  const pct = n => Math.min(1, n / goal);
  const head = r.goalHit ? '이번 주 목표 달성!' : week > goal ? `목표보다 ${week - goal}번 더 했어요` : week === goal ? '이번 주 목표 달성 중' : `목표까지 ${goal - week}번 남았어요`;
  const chips = [
    streak >= 2 ? `<span class="rs-chip fire">${icon('fire')}${streak}주 연속 목표 달성</span>` : '',
    r.milestone ? `<span class="rs-chip gold">${icon('trophy')}운동한 날 ${r.milestone}일 돌파</span>` : '',
  ].filter(Boolean).join('');
  return `<section class="rs-win ${week >= goal ? 'met' : ''}" aria-label="이번 주 ${week}번째 운동">
    <div class="rs-ring" style="--from:${C * (1 - pct(before))};--to:${C * (1 - pct(week))};--c:${C}">
      <svg viewBox="0 0 72 72" aria-hidden="true"><circle class="bg" cx="36" cy="36" r="30"/><circle class="fg" cx="36" cy="36" r="30"/></svg>
      <b>${week}<small>/${goal}</small></b>
    </div>
    <div class="rs-win-t"><small>이번 주 ${week}번째 운동</small><b>${head}</b>${chips ? `<span class="rs-chips">${chips}</span>` : ''}</div>
  </section>`;
}

/**
 * 평소와의 차이(%): 이 운동 전에 한 같은 부위 운동(최근 5번) 평균과 견준다.
 * 같은 부위 기록이 없으면 최근 운동 5번과 견주고, 지난 기록이 아예 없으면 null
 */
function usualDiff(st, s, sm) {
  const all = doneSessions(st.sessions);
  const at = all.findIndex(x => x.id === s.id);
  const before = at < 0 ? all : all.slice(0, at); // 이 운동보다 먼저 한 운동만
  const same = sm.parts[0] ? before.filter(x => sessionSummary(x).parts.includes(sm.parts[0])) : [];
  const base = (same.length ? same : before).slice(-5).map(sessionSummary);
  if (!base.length) return null;
  const pct = k => { const usual = base.reduce((n, x) => n + (x[k] || 0), 0) / base.length; return usual > 0 ? Math.round(((sm[k] || 0) / usual - 1) * 100) : null; };
  return { pct };
}

/** 오늘 숫자 한 줄: 시간·볼륨(유산소는 거리)·세트와 평소와의 차이 */
function statStrip(st, s, sm, third, minutes) {
  const d = usualDiff(st, s, sm);
  const diff = k => { const p = d?.pct(k); return p == null ? '' : `<em class="${p > 0 ? 'up' : p < 0 ? 'down' : ''}" aria-label="평소보다 ${Math.abs(p)}% ${p < 0 ? '적게' : '더'}">${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%</em>`; };
  return `<section class="rs-strip"><div><small>운동 시간</small><b>${minutes}<i>분</i></b></div>
      <div><small>${third.k}</small><b>${esc(third.n)}<i>${esc(third.u)}</i>${diff(third.ic === 'run' ? 'cardioKm' : 'volume')}</b></div>
      <div><small>총 세트</small><b>${sm.sets}<i>세트</i>${diff('sets')}</b></div></section>`;
}

// 오늘 든 무게를 눈에 보이는 것으로 (한 개 무게는 어림값, kg)
const HEAVY = [['승용차', 1500, '대'], ['그랜드피아노', 450, '대'], ['쌀 한 가마', 80, '개']];
function liftedHtml(volume) {
  const x = HEAVY.find(([, v]) => volume >= v * 2);
  if (!x) return '';
  const v = volShort(volume);
  return `<section class="rs-lift">${icon('weight')}<div><small>오늘 든 무게를 다 더하면 ${v.n}${v.u}</small><b>${x[0]} 약 <em>${Math.round(volume / x[1])}${x[2]}</em></b></div></section>`;
}

const fmtPr = (k, v) => (k === 'e1rm' || k === 'kg' ? w(v) : k === 'reps' ? `${v}회` : k === 'sec' ? secText(v) : k === 'km' ? dist(v) : v);

// 세트 완료·운동 넘김·휴식 건너뛰기 뒤에 지금 세트 줄이 머리줄과 아래 버튼 사이에 보이도록 맞춘다.
// (세트 표의 숫자를 고치는 중에는 화면을 움직이지 않는다)
let alignFocus = 0; // 요청 시각 — 바로 이어지는 다시 그리기에서만 유효
function keepFocusInView(root) {
  if (Date.now() - alignFocus > 800) return;
  alignFocus = 0;
  requestAnimationFrame(() => {
    const row = root.querySelector('.wl-set.cur');
    if (!row) { window.scrollTo(0, 0); return; }
    const r = row.getBoundingClientRect();
    const top = root.querySelector('.wl-top')?.getBoundingClientRect().bottom || 0;
    const foot = root.querySelector('.wl-foot')?.getBoundingClientRect().top || innerHeight;
    if (r.top >= top - 1 && r.bottom <= foot + 1) return;
    row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

export function render(root, st, params = null) {
  // ?part=… 부위별 운동 선택, ?pick=1 진행 중 운동에 다음 운동 추가. 운동 전이면 부위 선택이 첫 화면이다
  const picking = !!(params?.get('part') || params?.get('pick'));
  const keep = root.querySelector('.rs-fps .st-pages')?.scrollTop || 0;
  root.innerHTML = picking ? pickerHtml(st, params)
    : st.active ? liveView(st)
      : ui.resultId ? resultView(st) : pickerHtml(st, params);
  if (picking) return;
  bindResult(root, keep);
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

function discard() {
  confirmSheet('운동 취소', '진행 중인 기록이 모두 삭제됩니다.', { ok: '운동 취소', danger: true }).then(ok => { if (ok) { workout.discard(); toast('운동을 취소했습니다'); } });
}

/** 운동 전체 일시정지 — 멈춘 시간은 운동 시간에서 빠지므로, 멈추기 전에 기록 정확도 안내를 한 번 보인다 */
async function togglePause(st) {
  const s = st.active;
  if (!s) return;
  if (s.pausedAt) { workout.resume(); toast('운동 시간을 다시 재요'); return; }
  const ok = await confirmSheet('운동 일시정지',
    '멈춘 동안은 운동 시간이 흐르지 않아요. 실제로 헬스장에 있던 시간과 기록이 달라져 운동 시간·휴식 기록의 정확도가 떨어질 수 있어요. 전화나 급한 일처럼 잠깐 자리를 비울 때만 써 주세요.',
    { ok: '일시정지' });
  if (ok) workout.pause();
}

/** ⋯ 메뉴: 운동 종료·일시정지·메모·이 운동 설정·취소 */
async function sessionMenu(st) {
  const s = st.active;
  if (!s) return;
  const we = s.exercises.find(x => x.id === ui.focus) || s.exercises.find(x => x.sets.some(y => !y.done)) || s.exercises[0];
  const v = await choose(s.name, [
    { label: '운동 종료하고 저장', value: 'finish', icon: 'check' },
    { label: s.pausedAt ? '다시 시작' : '일시정지', value: 'pause', icon: s.pausedAt ? 'play' : 'pause' },
    { label: '휴식 바로 시작', value: 'rest', icon: 'timer', hint: secText(st.settings.restDefault) },
    { sep: true },
    ...(we ? [{ label: `${we.name} 설정`, value: 'we', icon: 'dots', hint: '메모·교체·휴식·삭제' }] : []),
    { label: '운동 이름 바꾸기', value: 'rename', icon: 'edit' },
    { label: s.note ? '전체 메모 수정' : '전체 메모', value: 'note', icon: 'note' },
    { label: '휴식 설정', value: 'rest-settings', icon: 'settings' },
    { sep: true },
    { label: '이 운동 취소', value: 'discard', icon: 'trash', danger: true },
  ]);
  if (v === 'finish') finish(getState());
  else if (v === 'pause') togglePause(getState());
  else if (v === 'rest') workout.startRest(st.settings.restDefault);
  else if (v === 'we' && we) {
    const btn = document.querySelector(`.wl-sets[data-we="${we.id}"]`) || document.querySelector('.wl-btns');
    if (btn) loggerAction('we-menu', btn, 'active', getState().active);
  }
  else if (v === 'rename') promptSheet('운동 이름', { value: s.name, maxlength: 30 }).then(x => { if (x?.trim()) A.setSessionField('active', { name: x.trim(), autoName: false }, false); });
  else if (v === 'note') promptSheet('전체 메모', { value: s.note || '', placeholder: '컨디션, 특이사항', multiline: true, maxlength: 500 }).then(x => { if (x != null) A.setSessionField('active', { note: x.trim() }, false); });
  else if (v === 'rest-settings') location.hash = '#/mypage?section=rest';
  else if (v === 'discard') discard();
}

export function onAction(action, el, root, st) {
  if (action.startsWith('wp-')) {
    // 종목을 고르면 그 운동의 기록 화면으로 (세션이 없으면 이때 만들어진다)
    return pickerAction(action, el, weId => {
      ui.focus = weId; ui.resultId = null; ui.sel = null; alignFocus = Date.now();
      if (location.hash !== '#/training') location.hash = '#/training';
      window.scrollTo(0, 0);
    });
  }
  const s = st.active;
  if (s && (action === 'wl-done' || (action === 'toggle-done' && el.closest('.wl-set.cur')))) {
    // 지금 세트 완료: 아래 큰 버튼은 휴식까지 바로 시작한다. 이 운동을 다 끝내면 다음 남은 운동으로 넘어간다
    const weId = el.closest('[data-we]')?.dataset.we;
    const setId = el.closest('[data-set]')?.dataset.set;
    if (!weId || !setId) return false;
    alignFocus = Date.now();
    ui.sel = null;
    loggerAction('toggle-done', el, 'active', s);
    const now = getState().active;
    if (action === 'wl-done' && now?.restReady?.setId === setId) workout.startRest();
    const we = now?.exercises.find(x => x.id === weId);
    // 슈퍼세트: 묶음 안 다음 운동으로 (한 바퀴가 끝났으면 묶음의 첫 운동으로)
    const ss = we && groupOf(now, we).length ? nextInRound(now, we) || roundStart(now, we) : null;
    if (ss) ui.focus = ss.id;
    else if (we && !we.sets.some(x => !x.done)) {
      const next = now.exercises.find(x => x.sets.some(y => !y.done));
      ui.focus = next ? next.id : weId;
    }
    return true;
  }
  if (s && loggerAction(action, el, 'active', s)) return false;
  switch (action) {
    case 'focus-go': {
      const we = s?.exercises[+el.dataset.v];
      if (we) { ui.focus = we.id; ui.tab = 'log'; ui.sel = null; alignFocus = Date.now(); }
      return true;
    }
    // 세트 표의 숫자를 누르면 그 세트를 아래 입력 패드로 고친다 (지금 세트를 다시 누르면 원래대로)
    case 'wl-sel': ui.sel = el.closest('[data-set]')?.dataset.set || null; ui.tab = 'log'; return true;
    case 'wl-tab': ui.tab = el.dataset.v; return true;
    case 'best-reps': ui.bestReps = +el.dataset.v; return true;
    case 'wl-menu': sessionMenu(st); return false;
    case 'wl-pause': togglePause(st); return false;
    case 'rest-mini': ui.restMini = !ui.restMini; return true;
    case 'library': openLibrary({ mode: 'browse' }); return false;
    case 'pause': workout.pause(); return false;
    case 'resume': workout.resume(); return false;
    case 'finish': finish(st); return false;
    case 'discard': discard(); return false;
    case 'rest-adj': workout.adjustRest(+el.dataset.v); return false;
    // 휴식 화면은 전체 화면 대화상자라 아래에서 올라오는 시트를 못 쓴다 → 화면 안에서 시간 목록을 펼친다
    case 'rest-set': ui.restPick = !ui.restPick; return true;
    // 휴식 끝나면 자동으로 다음 세트: 체크하면 바로 넘어가고, 끄면 「다음 세트 시작」을 눌러야 넘어간다
    case 'rest-auto': updateSettings({ restAutoNext: st.settings.restAutoNext === false }); return true;
    // 휴식 끝 소리: 고르면 미리 한 번 들려준다(app.js의 미리 듣기), 「끔」은 소리 끄기
    case 'rest-sound': {
      const v = el.dataset.v;
      updateSettings(v === 'off' ? { sound: false } : { sound: true, restSound: v });
      return true;
    }
    // 잠금 화면 알림: 켜면 알림 권한을 묻고 이 기기를 서버 알림에 등록한다
    case 'rest-notify':
      if (st.settings.notify && globalThis.Notification?.permission === 'granted') { updateSettings({ notify: false }); toast('잠금화면 알림을 껐어요'); return true; }
      enableRestAlerts().then(r => {
        if (!r.granted) { toast('알림이 허용되지 않았어요. 아이폰 설정 → 알림에서 YONGWON GYM을 허용해 주세요', 'warn'); return; }
        updateSettings({ notify: true });
        toast(r.push ? '화면이 꺼져 있어도 휴식 끝 알림이 와요' : r.reason === 'login' ? '알림을 켰어요. 로그인하면 화면이 꺼져 있어도 와요' : '알림을 켰어요');
      });
      return false;
    case 'rest-preset': ui.restPick = false; workout.setRest(+el.dataset.v); return false;
    case 'rest-skip':
      alignFocus = Date.now();
      if (s?.pausedAt) workout.resume();
      workout.skipRest();
      root.querySelector('.focus-done, .focus-allset .primary')?.focus({ preventScroll: true });
      return false;
    case 'rest-start': workout.startRest(+el.dataset.v); return false;
    case 'rest-ready-start': workout.startRest(); return false;
    case 'rest-ready-close': workout.dismissRestReady(); return false;
    case 'reopen': {
      const r = workout.reopen(el.dataset.id);
      if (r.ok) { ui.resultId = null; toast('운동을 이어서 기록해요'); window.scrollTo(0, 0); return true; }
      toast(r.reason === 'active' ? '진행 중인 운동이 있어요' : '끝낸 지 오래된 기록은 「수정」으로 고쳐 주세요', 'warn');
      return true;
    }
    case 'rs-page': toResultPage(root, +el.dataset.v); return false;
    case 'close-result': ui.resultId = null; window.scrollTo(0, 0); location.hash = '#/home'; return false;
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
  return inKg(() => shareLines(s)); // 공유 글은 항상 kg
}

function shareLines(s) {
  const sm = sessionSummary(s);
  const prs = records().events.filter(e => e.sessionId === s.id);
  return [
    `[용원헬스] ${s.name} · ${s.date}`,
    `${dur(sm.durationSec)} · ${sm.exercises}종목 · ${sm.sets}세트${sm.volume ? ` · ${vol(sm.volume)}` : ''}${sm.cardioKm ? ` · ${dist(sm.cardioKm)}` : ''}`,
    // 위 줄의 세트 수처럼 웜업은 빼고 센다 (웜업만 한 운동은 「웜업」으로)
    s.exercises.map(we => { const n = workSets(we).length; return `- ${we.name} ${n ? `${n}세트` : '웜업'}`; }).join('\n'),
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
