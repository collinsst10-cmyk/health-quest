import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { addDays, weekStart, todayKey, DOW, parseKey } from '../utils/date.js';
import { workout, getState, sessionActions, elapsedSec, restLeft, records, exById } from '../workout/state.js';
import { periodStats, doneSessions, change, sessionSummary, estimateMinutes } from '../workout/calc.js';
import { dur, vol, delta, clock } from '../ui/format.js';
import { sessionRow } from './shared.js';
import { musclePicker, muscleTile } from '../ui/muscleMap.js';
import { openLibrary } from './library.js';

function weekBlock(st) {
  const today = todayKey();
  const ws = weekStart(today);
  const goal = st.settings.weeklyGoal;
  const cur = periodStats(st.sessions, ws, today);
  const dayIdx = (new Date().getDay() + 6) % 7;
  const prevSame = periodStats(st.sessions, addDays(ws, -7), addDays(ws, -7 + dayIdx));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    const list = cur.list.filter(s => s.date === d);
    return { d, sec: list.reduce((n, s) => n + sessionSummary(s).durationSec, 0), n: list.length, rest: st.restDays.includes(d) };
  });
  const maxSec = Math.max(1800, ...days.map(x => x.sec));
  const rate = Math.min(1, cur.days / goal);
  return `<section class="panel week-panel">
    <h2 class="block-title">이번 주 <span class="muted sm">${parseKey(ws).getMonth() + 1}/${parseKey(ws).getDate()} – ${parseKey(addDays(ws, 6)).getMonth() + 1}/${parseKey(addDays(ws, 6)).getDate()}</span></h2>
    <div class="week-top">
      <div class="goal-ring" style="--p:${rate}" role="img" aria-label="주간 목표 ${cur.days}/${goal}일">
        <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" class="ring-bg"/><circle cx="18" cy="18" r="15.5" class="ring-fg" pathLength="100" stroke-dasharray="${rate * 100} 100"/></svg>
        <div><b>${cur.days}<small>/${goal}</small></b><span>목표 ${Math.round(rate * 100)}%</span></div>
      </div>
      <div class="kpis">
        <div><small>운동 시간</small><b>${dur(cur.totalSec)}</b>${delta(change(cur.totalSec, prevSame.totalSec))}</div>
        <div><small>완료 세트</small><b>${cur.sets}</b>${delta(change(cur.sets, prevSame.sets))}</div>
        <div><small>총 볼륨</small><b>${vol(cur.volume)}</b>${delta(change(cur.volume, prevSame.volume))}</div>
      </div>
    </div>
    <div class="week-bars" role="img" aria-label="요일별 운동 시간">
      ${days.map((x, i) => `<a href="#/history?date=${x.d}" class="wb ${x.d === today ? 'today' : ''} ${x.d > today ? 'future' : ''}">
        <span class="wb-col"><i style="--h:${x.n ? Math.max(8, (x.sec / maxSec) * 100) : 0}%" class="${x.rest ? 'rest' : ''}"></i></span>
        <span class="wb-l">${DOW[(i + 1) % 7]}</span></a>`).join('')}
    </div>
    <div class="muted sm">지난주 같은 기간 대비</div>
  </section>`;
}

function todayBlock(st) {
  const active = st.active;
  const today = todayKey();
  const routine = st.routines.find(r => r.days?.includes(new Date().getDay()) && r.items.some(it => exById(it.exId)));
  const previous = doneSessions(st.sessions).at(-1);
  const complete = previous?.date === today ? previous : null;
  const rest = active?.rest;
  const current = active?.exercises.find(we => we.sets.some(set => !set.done));
  const next = current?.sets.findIndex(set => !set.done) + 1;
  const artPart = current?.part || (routine && exById(routine.items[0]?.exId)?.part) || (complete && complete.exercises[0]?.part);
  const summary = complete && sessionSummary(complete);
  const countdown = rest && restLeft(active);
  const primary = active ? `<a class="btn primary big" href="#/training">${icon('play')} 운동 복귀</a>`
    : routine ? `<button class="btn primary big" data-action="start-routine" data-id="${esc(routine.id)}">${icon('play')} 운동 시작</button>`
      : `<button class="btn primary big" data-action="start-free">${icon('play')} 자유 운동 시작</button>`;
  return `<section class="today-panel gym-hero">
    <div class="hero-art" aria-hidden="true">${muscleTile(artPart || '전신')}</div>
    <div class="hero-content">
      <div class="hero-state">${active ? rest ? '휴식 중' : '운동 중' : complete ? '오늘 운동 완료' : '오늘의 운동'}</div>
      <h1>${esc(active ? current?.name || active.name : routine?.name || (complete ? complete.name : '운동 시작'))}</h1>
      <p>${active ? `<span data-clock="${rest ? 'rest' : 'elapsed'}">${clock(rest ? countdown : elapsedSec(active))}</span>${next ? ` · 다음 ${next}세트` : ''}`
        : routine ? `${routine.items.length}종목 · 약 ${estimateMinutes(routine.items, st.settings.restDefault)}분${artPart ? ` · ${artPart}` : ''}`
          : complete ? `${dur(summary.durationSec)} · ${summary.sets}세트 · ${vol(summary.volume)}${records().events.some(e => e.sessionId === complete.id) ? ' · PR' : ''}` : '종목을 고르고 세트를 기록하세요.'}</p>
      <div class="hero-actions">${primary}${!active && complete ? `<a href="#/history?id=${encodeURIComponent(complete.id)}" class="btn ghost">결과</a>` : ''}</div>
    </div>
  </section>`;
}

const ui = { rear: false, parts: [] };

export function render(root, st) {
  const recent = doneSessions(st.sessions).slice(-4).reverse();
  const counts = periodStats(st.sessions, addDays(todayKey(), -6), todayKey()).partSets;
  const previous = recent[0];
  root.innerHTML = `<div class="home gym-home">
    ${todayBlock(st)}
    <div class="gym-quick">
      <button class="btn ghost" data-action="start-free">${icon('plus')} 자유 운동</button>
      <a class="btn ghost" href="#/routine">${icon('routine')} 나의 루틴</a>
      <button class="btn ghost" data-action="library">${icon('search')} 운동 도감</button>
      ${previous ? `<button class="btn ghost" data-action="repeat" data-id="${esc(previous.id)}">${icon('play')} 최근 운동</button>` : ''}
    </div>
    ${weekBlock(st)}
    <section class="panel map-panel">
      <h2 class="block-title">MUSCLE MAP <small>최근 7일 · 완료 세트</small></h2>
      ${musclePicker({ ...ui, counts })}
      ${ui.parts.length ? `<div class="map-selection"><div>${ui.parts.map(p => `<a class="link" href="#/history?part=${encodeURIComponent(p)}">${p} ${counts[p] || 0}세트 ${icon('chevron')}</a>`).join(' ')}</div><button class="btn primary" data-action="target-start">종목 선택</button></div>` : ''}
    </section>
    ${recent.length ? `<section class="panel recent-panel">
      <h2 class="block-title">최근 운동 <a href="#/history" class="link">운동일지 ${icon('chevron')}</a></h2>
      <div class="list-plain">${recent.map(s => sessionRow(s, { href: `#/history?id=${encodeURIComponent(s.id)}` })).join('')}</div>
    </section>` : ''}
  </div>`;
}

function go(result) {
  if (result.ok || result.reason === 'active') location.hash = '#/training';
  else toast('운동을 시작할 수 없습니다', 'warn');
}

export function onAction(action, el) {
  const part = el.dataset.v;
  if (action === 'muscle-side') { ui.rear = part === 'rear'; return true; }
  if (action === 'muscle-part') {
    ui.parts = ui.parts.includes(part) ? ui.parts.filter(p => p !== part) : [...ui.parts, part];
    return true;
  }
  if (action === 'target-start') openLibrary({ mode: 'pick', parts: ui.parts, onPick: ids => {
    if (getState().active) { sessionActions.addExercises('active', ids); location.hash = '#/training'; }
    else go(workout.start({ exIds: ids }));
  } });
  if (action === 'library') openLibrary({ mode: 'browse' });
  if (action === 'start-free') go(workout.start({}));
  if (action === 'start-routine') go(workout.start({ routineId: el.dataset.id }));
  if (action === 'repeat') go(workout.start({ fromSessionId: el.dataset.id }));
  return false;
}
