// HOME — 플레이어 화면: 캐릭터·레벨·EXP·부위 성장과 "운동 시작". 모든 수치는 운동 기록에서 계산한다(js/game/growth.js).
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose } from '../ui/sheet.js';
import { todayKey, weekStart } from '../utils/date.js';
import { workout, getState, elapsedSec, restLeft, exById } from '../workout/state.js';
import { periodStats, doneSessions, estimateMinutes } from '../workout/calc.js';
import { clock } from '../ui/format.js';
import { openLibrary } from './library.js';
import { growthOf, charImg, muscleCrop } from './game.js';
import { GROUPS } from '../game/growth.js';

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

  const g = growthOf(st);
  const { player, stage } = g;
  const status = g.tired ? `${g.restDays}일째 쉬는 중… 오늘 다시 시작해요`
    : doneToday ? '오늘 운동 완료! 근육이 자라는 중'
      : !g.lastDay ? '첫 운동을 기록하면 성장이 시작됩니다'
        : stage.next ? `Lv.${stage.next.lv}에 「${stage.next.title}」(으)로 진화` : '최종 단계 도달';
  root.innerHTML = `<div class="game-home">
    <section class="player-hero ${g.tired ? 'tired' : ''}" aria-label="플레이어 정보">
      <div class="ph-art">${charImg(g)}</div>
      <div class="ph-info">
        <span class="ph-kicker">PLAYER</span>
        <b class="ph-lv"><i>Lv.</i> ${player.lv}</b>
        <span class="ph-title">${esc(stage.title)}</span>
      </div>
      <p class="ph-status">${esc(status)}</p>
      <div class="ph-exp">
        <div class="ph-exp-top"><span>EXP</span><span><b>${player.cur.toLocaleString()}</b> / ${player.need.toLocaleString()}</span></div>
        <div class="xp-bar" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="${player.need}" aria-valuenow="${player.cur}"><i style="--w:${(player.p * 100).toFixed(1)}%"></i></div>
      </div>
    </section>

    <div class="game-stats">
      <div class="gs">${icon('training')}<small>운동 완료</small><b>${g.totalSessions}<i>회</i></b></div>
      <div class="gs">${icon('routine')}<small>누적 세트</small><b>${g.totalSets.toLocaleString()}</b></div>
      <div class="gs">${icon('analytics')}<small>이번 주 XP</small><b class="gold">+${g.weekXp.toLocaleString()}</b></div>
    </div>

    <section class="growth-strip">
      <header><h2>신체 성장</h2><a href="#/growth" class="link">전체 보기 ${icon('chevron')}</a></header>
      <div class="gstrip">
        ${GROUPS.map(gr => `<a class="gtile" href="#/growth?m=${gr.focus}">${muscleCrop(gr.focus, { zoom: gr.id === 'legs' ? 2.4 : 3 })}<span>${gr.ko}</span><b>Lv. ${g.groups[gr.id]}</b></a>`).join('')}
      </div>
    </section>

    <div class="start-area">
      <button type="button" class="gold-btn" data-action="start-main">${icon('training')}<b>운동 시작</b></button>
      <p class="sh-sub">${routine ? `오늘 루틴 <b>${esc(routine.name)}</b> · ${routine.items.length}종목 · 약 ${estimateMinutes(routine.items, st.settings.restDefault)}분`
        : doneToday ? `<a class="link" href="#/history?id=${encodeURIComponent(last.id)}">오늘 운동 결과 보기</a>`
          : `이번 주 <b>${week.days}</b> / ${goal}일 운동`}</p>
      <div class="sh-actions">
        <button type="button" class="sh-act" data-action="pick-routine">${icon('routine')}<span>루틴으로</span></button>
        <button type="button" class="sh-act" data-action="pick-parts">${icon('plus')}<span>종목 골라</span></button>
        <button type="button" class="sh-act" data-action="repeat" ${last ? `data-id="${esc(last.id)}"` : 'disabled'}>${icon('history')}<span>지난 운동</span></button>
      </div>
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
