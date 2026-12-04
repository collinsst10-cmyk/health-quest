// HOME — 흰 배경 두 쪽 화면.
// 1쪽: 인사 · 운동 시작 카드(운동 시작하기 / 자유 운동 / 루틴 선택) · 이번 주 운동 현황 · MY BODY 안내
// 2쪽: 이번 주 운동한 부위 근육 지도 · 부위별 세트 · 신체 성장(레벨)으로 이동
// 모든 수치는 저장된 운동 기록에서 계산한다(가짜 숫자를 넣지 않는다).
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose } from '../ui/sheet.js';
import { todayKey, weekStart, addDays, DOW } from '../utils/date.js';
import { workout, getState, elapsedSec, restLeft, exById } from '../workout/state.js';
import { periodStats, sessionSummary, estimateMinutes, doneSessions } from '../workout/calc.js';
import { clock } from '../ui/format.js';
import { muscleArt } from '../ui/muscleMap.js';
import { PARTS } from '../data/exerciseDb.js';
import { growthOf } from './game.js';

const todayRoutine = st => st.routines.find(r => r.days?.includes(new Date().getDay()) && r.items.some(it => exById(it.exId)));
const DUMBBELL = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/></svg>';
const LAYERS = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/></svg>';
const ARROW = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
const DOWN2 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 6 6 6-6M6 12l6 6 6-6"/></svg>';
const ICONS = {
  count: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  volume: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><ellipse cx="11" cy="7" rx="7" ry="3"/><path d="M4 7v4c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/><path d="M6 15.5c1.3.9 3.4 1.5 6 1.5 3.9 0 7-1.3 7-3v-1.5"/><path d="M8 19.5c1.2.6 2.8 1 4.5 1 3.9 0 7-1.3 7-3V16"/></svg>',
  time: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M10 3h4M18.5 6.5l1.5-1.5"/></svg>',
  body: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 5.5c2 .8 4.2 1.2 7 1.2s5-.4 7-1.2l-1.4 6.2c-.3 1.2-.4 2.4-.3 3.6l.7 4.2H6l.7-4.2c.1-1.2 0-2.4-.3-3.6z"/><path d="M12 10v6M9.5 13h5"/></svg>',
};

const pad2 = n => String(n).padStart(2, '0');
const fmtVolume = kg => (kg >= 1000 ? { v: (kg / 1000).toFixed(kg >= 100000 ? 0 : 1), u: 't' } : { v: String(Math.round(kg)), u: 'kg' });
const fmtTime = sec => (sec >= 3600 ? { v: (sec / 3600).toFixed(1), u: 'h' } : { v: String(Math.round(sec / 60)), u: '분' });

/** 이번 주(월~일) 요일별 값과 합계 */
function weekData(st, today) {
  const from = weekStart(today);
  const week = periodStats(st.sessions, from, today, st.settings.weeklyGoal);
  const days = Array.from({ length: 7 }, (_, i) => ({ key: addDays(from, i), count: 0, volume: 0, sec: 0 }));
  week.list.forEach(s => {
    const d = days.find(x => x.key === s.date);
    if (!d) return;
    const sm = sessionSummary(s);
    d.count++; d.volume += sm.volume; d.sec += sm.durationSec;
  });
  return { week, days };
}

function bars(days, field, today) {
  const max = Math.max(1, ...days.map(d => d[field]));
  return `<div class="hw-bars" aria-hidden="true">${days.map(d => {
    const future = d.key > today;
    const h = d[field] ? 28 + 72 * d[field] / max : 0;
    return `<i class="${future ? 'future' : d[field] ? 'on' : ''} ${d.key === today ? 'today' : ''}" style="--h:${h.toFixed(0)}%"></i>`;
  }).join('')}</div>`;
}

function statCard(kind, label, value, unit, days, field, today, aria) {
  return `<div class="hw-card" role="group" aria-label="${aria}">
    <div class="hw-label">${ICONS[kind]}<span>${label}</span></div>
    <b class="hw-num">${value}<small>${unit}</small></b>
    ${bars(days, field, today)}
  </div>`;
}

function page1(st, today) {
  const active = st.active;
  const routine = todayRoutine(st);
  const { week, days } = weekData(st, today);
  const vol = fmtVolume(week.volume);
  const tm = fmtTime(week.totalSec);
  const d = new Date();
  const dateText = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
  const rest = active?.rest;
  const last = doneSessions(st.sessions).at(-1);
  const doneToday = last?.date === today;

  const cta = active
    ? `<a href="#/training" class="hm-cta live" aria-label="진행 중인 운동 이어하기">
        <span class="cta-ico" aria-hidden="true">${icon('play')}</span><span class="cta-div" aria-hidden="true"></span><span class="cta-txt">${rest ? '휴식 중' : active.pausedAt ? '일시정지' : '운동 이어하기'}</span>
        <em data-clock="${rest ? 'rest' : 'elapsed'}">${clock(rest ? restLeft(active) : elapsedSec(active))}</em>${ARROW}<i class="cta-slash" aria-hidden="true"></i>
      </a>`
    : `<button type="button" class="hm-cta" data-action="start-main"><span class="cta-ico" aria-hidden="true">${icon('play')}</span><span class="cta-div" aria-hidden="true"></span><span class="cta-txt">운동 시작하기 ${ARROW}</span><i class="cta-slash" aria-hidden="true"></i></button>`;
  const sub = active
    ? `<p class="hm-note">${esc(active.name)} 진행 중</p>`
    : `<div class="hm-subs">
        <button type="button" class="hm-sub" data-action="start-free">${DUMBBELL}<span>자유 운동</span></button>
        <button type="button" class="hm-sub" data-action="pick-routine">${LAYERS}<span>루틴 선택하기</span></button>
      </div>
      ${doneToday ? `<p class="hm-note">${icon('check')} 오늘 운동 완료 · <a href="#/history?id=${encodeURIComponent(last.id)}">결과 보기</a></p>`
        : routine ? `<p class="hm-note">오늘 루틴 <b>${esc(routine.name)}</b> · ${routine.items.length}종목 · 약 ${estimateMinutes(routine.items, st.settings.restDefault)}분</p>` : ''}`;

  return `<section class="hm-page hm-p1" id="hm-p1" aria-label="홈">
    <header class="hm-hello">
      <p class="hm-date">${ICONS.count}<span>${dateText}</span></p>
      <h1 class="hm-title">오늘도 <em>강하게.</em></h1>
      <p class="hm-lead">꾸준한 운동이 더 강한 나를 만든다.</p>
    </header>

    <div class="hm-hero">
      <div class="hm-hero-top">
        <div class="hm-hero-copy">
          <span class="hm-tag">TRAINING</span>
          <p class="hm-slogan">NO<br>EXCUSES<em>.</em></p>
          <i class="hm-rule" aria-hidden="true"></i>
        </div>
        <img class="hm-athlete" src="./assets/home/athlete.png" alt="" decoding="async">
      </div>
      ${cta}
      ${sub}
    </div>

    <section class="hm-week" aria-labelledby="hm-week-title">
      <p class="hm-kicker">THIS WEEK</p>
      <h2 id="hm-week-title">이번 주 운동 현황</h2>
      <div class="hw-grid">
        ${statCard('count', '운동 횟수', pad2(week.sessions), '회', days, 'count', today, `이번 주 운동 ${week.sessions}회`)}
        ${statCard('volume', '총 볼륨', vol.v, vol.u, days, 'volume', today, `이번 주 총 볼륨 ${vol.v}${vol.u}`)}
        ${statCard('time', '운동 시간', tm.v, tm.u, days, 'sec', today, `이번 주 운동 시간 ${tm.v}${tm.u === 'h' ? '시간' : '분'}`)}
      </div>
    </section>

    <button type="button" class="hm-body" data-action="to-p2" aria-label="MY BODY: 내 몸의 성장과 신체 변화 보기">
      <span class="hm-body-ico">${ICONS.body}</span>
      <span class="hm-body-txt"><b>MY BODY</b><small>내 몸의 성장과 신체 변화를 확인하세요.</small></span>
      <span class="hm-body-page"><b>01</b> / 02</span>
    </button>

    <div class="hm-more">
      <span class="hm-dots" aria-hidden="true"><i class="on"></i><i></i></span>
      <button type="button" class="hm-down" data-action="to-p2" aria-label="다음 페이지로">${DOWN2}</button>
    </div>
  </section>`;
}

function page2(st, today) {
  const { week } = weekData(st, today);
  const counts = week.partSets;
  const g = growthOf(st);
  const trained = PARTS.filter(p => counts[p]);
  const maxSets = Math.max(1, ...PARTS.map(p => counts[p] || 0));
  return `<section class="hm-page hm-p2" id="hm-p2" aria-label="MY BODY">
    <button type="button" class="hm-up" data-action="to-p1" aria-label="이전 페이지로">${DOWN2}</button>
    <header class="hm-p2-head">
      <p class="hm-kicker">MY BODY</p>
      <h2>이번 주 운동한 부위</h2>
      <p class="hm-lead">${trained.length ? `${trained.length}개 부위 · ${week.sets}세트 완료` : '이번 주에 완료한 세트가 아직 없습니다'}</p>
    </header>
    <div class="hm-map">
      <figure>${muscleArt({ counts })}<figcaption>전면</figcaption></figure>
      <figure>${muscleArt({ rear: true, counts })}<figcaption>후면</figcaption></figure>
    </div>
    <ul class="hm-parts">
      ${PARTS.filter(p => p !== '전신').map(p => `<li class="${counts[p] ? 'on' : ''}">
        <span>${p}</span><i style="--w:${((counts[p] || 0) / maxSets * 100).toFixed(0)}%"></i><b>${counts[p] || 0}<small>세트</small></b>
      </li>`).join('')}
    </ul>
    <div class="hm-p2-links">
      <a href="#/growth" class="hm-link main"><span><small>신체 성장</small><b>Lv. ${g.player.lv} ${esc(g.stage.title)}</b></span>${icon('chevron')}</a>
      <a href="#/analytics" class="hm-link"><span><small>운동 분석</small><b>기간별 통계</b></span>${icon('chevron')}</a>
    </div>
    <p class="hm-p2-page"><span class="hm-dots" aria-hidden="true"><i></i><i class="on"></i></span> 02 / 02</p>
  </section>`;
}

export function render(root, st) {
  const today = todayKey();
  const prev = root.querySelector('.hm-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="yg-home"><div class="hm-pages">${page1(st, today)}${page2(st, today)}</div></div>`;
  const pages = root.querySelector('.hm-pages');
  if (prev) pages.scrollTop = prev; // 다시 그려도 보던 쪽을 유지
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

function scrollToPage(n) {
  const el = document.getElementById(`hm-p${n}`);
  const pages = el?.parentElement;
  if (!pages) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 홈 안의 두 쪽 상자만 움직인다 (scrollIntoView는 바깥 화면까지 같이 밀어 버린다)
  pages.scrollTo({ top: el.offsetTop - pages.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
}

export function onAction(action) {
  if (action === 'start-main') {
    const routine = todayRoutine(getState());
    go(workout.start(routine ? { routineId: routine.id } : {}));
  }
  if (action === 'start-free') go(workout.start({}));
  if (action === 'pick-routine') pickRoutine();
  if (action === 'to-p2') scrollToPage(2);
  if (action === 'to-p1') scrollToPage(1);
  return false;
}
