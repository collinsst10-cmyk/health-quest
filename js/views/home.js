// HOME — 첫 화면은 "운동 시작" 하나에 집중한다. 주간 통계·근육 지도·최근 기록은 운동분석/운동일지 메뉴에 있다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose } from '../ui/sheet.js';
import { todayKey, weekStart } from '../utils/date.js';
import { workout, getState, elapsedSec, restLeft, exById } from '../workout/state.js';
import { periodStats, doneSessions, estimateMinutes } from '../workout/calc.js';
import { clock } from '../ui/format.js';
import { openLibrary } from './library.js';

const todayRoutine = st => st.routines.find(r => r.days?.includes(new Date().getDay()) && r.items.some(it => exById(it.exId)));

export function render(root, st) {
  const active = st.active;
  const today = todayKey();
  const routine = todayRoutine(st);
  const last = doneSessions(st.sessions).at(-1);
  const doneToday = last?.date === today;
  const week = periodStats(st.sessions, weekStart(today), today);
  const goal = st.settings.weeklyGoal;

  if (active) {
    const rest = active.rest;
    root.innerHTML = `<div class="start-home">
      <p class="sh-top">${rest ? '휴식 중' : active.pausedAt ? '일시정지' : '운동 중'}</p>
      <div class="sh-center">
        <a href="#/training" class="start-btn live" aria-label="진행 중인 운동 이어하기">
          <span class="sb-ring" aria-hidden="true"></span>
          ${icon('play')}<b>운동 이어하기</b>
          <small><span data-clock="${rest ? 'rest' : 'elapsed'}">${clock(rest ? restLeft(active) : elapsedSec(active))}</span>${rest ? ' 휴식' : ''}</small>
        </a>
        <p class="sh-sub">${esc(active.name)}</p>
      </div>
      <div class="sh-actions"></div>
    </div>`;
    return;
  }

  root.innerHTML = `<div class="start-home">
    <p class="sh-top">이번 주 <b>${week.days}</b> / ${goal}일 운동</p>
    <div class="sh-center">
      <button type="button" class="start-btn" data-action="start-main">
        <span class="sb-ring" aria-hidden="true"></span>
        ${icon('play')}<b>운동 시작</b>
      </button>
      <p class="sh-sub">${routine ? `오늘 루틴 <b>${esc(routine.name)}</b> · ${routine.items.length}종목 · 약 ${estimateMinutes(routine.items, st.settings.restDefault)}분`
        : doneToday ? `오늘 운동 완료 · <a class="link" href="#/history?id=${encodeURIComponent(last.id)}">결과 보기</a>`
          : '종목은 운동하면서 추가할 수 있어요'}</p>
    </div>
    <div class="sh-actions">
      <button type="button" class="sh-act" data-action="pick-routine">${icon('routine')}<span>루틴으로</span></button>
      <button type="button" class="sh-act" data-action="pick-parts">${icon('plus')}<span>종목 골라</span></button>
      <button type="button" class="sh-act" data-action="repeat" ${last ? `data-id="${esc(last.id)}"` : 'disabled'}>${icon('history')}<span>지난 운동</span></button>
    </div>
  </div>`;
}

function go(result) {
  if (result.ok || result.reason === 'active') location.hash = '#/training';
  else toast('운동을 시작할 수 없습니다', 'warn');
}

async function pickRoutine() {
  const st = getState();
  if (!st.routines.length) { location.hash = '#/routine'; toast('먼저 루틴을 만들어 주세요'); return; }
  const today = todayRoutine(st);
  const list = [...st.routines].sort((a, b) => (b === today) - (a === today) || (b.fav - a.fav));
  const id = await choose('루틴으로 시작', [
    ...list.map(r => ({ value: r.id, icon: 'play', label: r.name, hint: `${r.items.length}종목${r === today ? ' · 오늘' : ''}` })),
    { sep: true },
    { value: '#manage', icon: 'routine', label: '루틴 관리' },
  ]);
  if (id === '#manage') location.hash = '#/routine';
  else if (id) go(workout.start({ routineId: id }));
}

export function onAction(action, el) {
  if (action === 'start-main') {
    const routine = todayRoutine(getState());
    go(workout.start(routine ? { routineId: routine.id } : {}));
  }
  if (action === 'pick-routine') pickRoutine();
  if (action === 'pick-parts') openLibrary({ mode: 'pick', title: '시작할 운동 선택', onPick: ids => go(workout.start({ exIds: ids })) });
  if (action === 'repeat' && el.dataset.id) go(workout.start({ fromSessionId: el.dataset.id }));
  return false;
}
