// HOME — 오늘의 운동, 주간 현황, 성장 현황, 최근 기록. 모든 수치는 실제 완료 기록에서 계산한다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { addDays, weekStart, todayKey, DOW, parseKey } from '../utils/date.js';
import { workout, elapsedSec, records, exById } from '../workout/state.js';
import { periodStats, doneSessions, exerciseSeries, change, sessionSummary } from '../workout/calc.js';
import { dur, vol, w, delta, clock, PART_COLORS } from '../ui/format.js';
import { sparkline } from '../ui/charts.js';
import { routineCard } from './training.js';
import { sessionRow, prLabel } from './shared.js';
import { PARTS } from '../data/exerciseDb.js';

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

function growthBlock(st) {
  const since = addDays(todayKey(), -90);
  const recentList = doneSessions(st.sessions).filter(s => s.date >= since);
  const freq = {};
  recentList.forEach(s => s.exercises.forEach(we => { if (we.track === 'wr') freq[we.exId] = (freq[we.exId] || 0) + 1; }));
  const top = Object.entries(freq).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  const prs = records().events.slice(-4).reverse();
  const partWeek = periodStats(st.sessions, weekStart(todayKey()), todayKey()).partSets;
  const maxPart = Math.max(1, ...Object.values(partWeek));
  return `<section class="panel growth-panel">
    <h2 class="block-title">성장 현황 <a href="#/analytics" class="link">분석 ${icon('chevron')}</a></h2>
    ${top.length ? `<ul class="lift-list">${top.map(id => {
      const series = exerciseSeries(st.sessions, id).filter(p => p.date >= since);
      const first = series[0], last = series[series.length - 1];
      return `<li><a href="#/analytics?ex=${encodeURIComponent(id)}"><span class="ll-name"><b>${esc(exById(id)?.ko || id)}</b><small>최근 최고 ${w(last.kg)} · 추정 1RM ${w(last.e1rm)}</small></span>
        ${sparkline(series.map(p => p.e1rm))}${delta(change(last.e1rm, first.e1rm))}</a></li>`;
    }).join('')}</ul>` : '<div class="empty">같은 웨이트 종목을 2회 이상 기록하면 중량 변화가 표시됩니다</div>'}

    <h3 class="sub-title">최근 개인 최고 기록</h3>
    ${prs.length ? `<ul class="pr-mini">${prs.map(e => `<li><span class="pr-badge sm">PR</span><b>${esc(e.name)}</b><span>${prLabel(e.kind)} ${e.kind === 'reps' ? `${e.value}회` : e.kind === 'sec' ? `${e.value}초` : e.kind === 'km' ? `${e.value.toFixed(2)}km` : w(e.value)}</span><small>${e.date.slice(5).replace('-', '/')}</small></li>`).join('')}</ul>`
      : '<div class="empty">이전 기록을 넘어서면 여기에 표시됩니다</div>'}

    <h3 class="sub-title">이번 주 부위별 세트</h3>
    ${Object.keys(partWeek).length ? `<ul class="hbars">${PARTS.filter(p => partWeek[p]).map(p => `<li><span>${p}</span><i style="--w:${(partWeek[p] / maxPart) * 100}%;--c:${PART_COLORS[p]}"></i><b>${partWeek[p]}</b></li>`).join('')}</ul>`
      : '<div class="empty">이번 주 완료한 세트가 없습니다</div>'}
  </section>`;
}

function todayBlock(st) {
  const today = todayKey();
  const dow = new Date().getDay();
  const s = st.active;
  if (s) {
    const done = s.exercises.reduce((n, we) => n + we.sets.filter(x => x.done).length, 0);
    return `<section class="panel today-panel live-card">
      <div class="tp-head"><span class="live-pill">운동 중</span><b>${esc(s.name)}</b></div>
      <div class="tp-live"><span data-clock="elapsed">${clock(elapsedSec(s))}</span><small>${s.exercises.length}종목 · ${done}세트 완료</small></div>
      <a href="#/training" class="btn primary big">${icon('play')} 이어하기</a>
    </section>`;
  }
  const todays = st.routines.filter(r => r.days?.includes(dow));
  const doneToday = doneSessions(st.sessions).filter(x => x.date === today);
  const favs = st.routines.filter(r => r.fav && !todays.includes(r)).slice(0, 3);
  return `<section class="panel today-panel">
    <h2 class="block-title">오늘의 운동 <span class="muted sm">${parseKey(today).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</span></h2>
    ${doneToday.length ? `<div class="done-today">${icon('check')} 오늘 ${doneToday.length}회 완료 · ${doneToday.reduce((n, x) => n + sessionSummary(x).sets, 0)}세트</div>` : ''}
    ${todays.length ? `<div class="rgrid one">${todays.map(r => routineCard(r)).join('')}</div>`
      : `<div class="no-plan">예정된 루틴이 없습니다${st.routines.length ? '' : ' · <a href="#/routine" class="link">루틴 만들기</a>'}</div>`}
    ${favs.length ? `<div class="chips wrap fav-start">${favs.map(r => `<button type="button" class="chip" data-action="start-routine" data-id="${r.id}" style="--rc:${r.color}">${icon('play')} ${esc(r.name)}</button>`).join('')}</div>` : ''}
    <div class="btn-row">
      <button type="button" class="btn ghost" data-action="start-free">${icon('plus')} 자유 운동 시작</button>
      <a href="#/training" class="btn ghost">${icon('routine')} 다른 방식으로 시작</a>
    </div>
  </section>`;
}

export function render(root, st) {
  const recent = doneSessions(st.sessions).slice(-5).reverse();
  const isNew = !st.sessions.length;
  root.innerHTML = `
  <div class="home">
    ${todayBlock(st)}
    ${isNew ? `<section class="panel welcome">
      <h2 class="block-title">첫 운동을 기록해 보세요</h2>
      <p class="muted">세트를 완료할 때마다 자동 저장되고, 기록이 쌓이면 이번 주 현황·중량 변화·개인 최고 기록이 이 화면에 나타납니다.</p>
    </section>` : `
    ${weekBlock(st)}
    ${growthBlock(st)}
    <section class="panel recent-panel">
      <h2 class="block-title">최근 운동 <a href="#/history" class="link">운동일지 ${icon('chevron')}</a></h2>
      <div class="list-plain">${recent.map(s => sessionRow(s, { href: `#/history?id=${encodeURIComponent(s.id)}` })).join('')}</div>
    </section>`}
  </div>`;
}

export function onAction(action, el) {
  const go = r => { if (r.ok) location.hash = '#/training'; else if (r.reason === 'active') toast('진행 중인 운동이 있습니다', 'warn'); };
  if (action === 'start-free') go(workout.start({}));
  if (action === 'start-routine') go(workout.start({ routineId: el.dataset.id }));
  return false;
}
