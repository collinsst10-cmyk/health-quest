// HOME — 흰 배경 두 쪽 화면.
// 1쪽: 인사 · 운동 시작 카드(운동 시작하기 하나) · 운동 준비(운동 루틴 / 기록 설정 → 설정 화면) · MY BODY 안내
// 2쪽(한 화면에 다 보이게, 핵심만): 최근 7일 운동 현황 · 최근 7일 운동한 부위 근육 지도 · 「나의 현황」으로 이동.
//   부위별 세트·신체 성장·운동 분석은 각 메뉴(나의 현황 등)에서 본다 — 사용자 요청(2026-12-05)
// 모든 수치는 저장된 운동 기록에서 계산한다(가짜 숫자를 넣지 않는다).
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, DOW } from '../utils/date.js';
import { elapsedSec, restLeft, exById } from '../workout/state.js';
import { recentWeek, sessionDay, estimateMinutes, doneSessions } from '../workout/calc.js';
import { clock } from '../ui/format.js';
import { muscleArt } from '../ui/muscleMap.js';
import { PARTS } from '../data/exerciseDb.js';
import { TRAINER } from '../analysis/coach.js';
import { coachBrief, face } from './coach.js';
import { startRoutine } from './routine.js';
import { social, liveList } from '../social/social.js';

const todayRoutine = st => st.routines.find(r => r.days?.includes(new Date().getDay()) && r.items.some(it => exById(it.exId)));
const SLIDERS = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
const LAYERS = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/></svg>';
const ARROW = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
const CHECK = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 12.5 4 4 9-9"/></svg>';
const POSTURE = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="4.5" r="2"/><path d="M12 7.5v13M8.5 10.5h7M9.5 14h5M10 17.5h4"/></svg>';
const DOWN2 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 6 6 6-6M6 12l6 6 6-6"/></svg>';
const ICONS = {
  count: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  volume: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><ellipse cx="11" cy="7" rx="7" ry="3"/><path d="M4 7v4c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/><path d="M6 15.5c1.3.9 3.4 1.5 6 1.5 3.9 0 7-1.3 7-3v-1.5"/><path d="M8 19.5c1.2.6 2.8 1 4.5 1 3.9 0 7-1.3 7-3V16"/></svg>',
  time: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M10 3h4M18.5 6.5l1.5-1.5"/></svg>',
  body: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 5.5c2 .8 4.2 1.2 7 1.2s5-.4 7-1.2l-1.4 6.2c-.3 1.2-.4 2.4-.3 3.6l.7 4.2H6l.7-4.2c.1-1.2 0-2.4-.3-3.6z"/><path d="M12 10v6M9.5 13h5"/></svg>',
};

const fmtVolume = kg => (kg >= 1000 ? { v: (kg / 1000).toFixed(kg >= 100000 ? 0 : 1), u: 't' } : { v: String(Math.round(kg)), u: 'kg' });
const fmtTime = sec => (sec >= 3600 ? { v: (sec / 3600).toFixed(1), u: 'h' } : { v: String(Math.round(sec / 60)), u: '분' });

/** 최근 7일(오늘 포함) 날짜별 값과 합계 */
const weekData = (st, today) => recentWeek(st.sessions, today, st.settings?.weeklyGoal);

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
  const d = new Date();
  const dateText = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
  const rest = active?.rest;
  const last = doneSessions(st.sessions).at(-1);
  const doneToday = !!last && sessionDay(last) === today;

  // 오늘 운동을 끝냈으면: 빨간 시작 버튼 대신 검은 '완료' 카드(결과 보기) + 작은 '한 번 더 운동하기'
  const cta = active
    ? `<a href="#/training" class="hm-cta live" aria-label="진행 중인 운동 이어하기">
        <span class="cta-txt"><span class="cta-play" aria-hidden="true">${icon('play')}</span>${rest ? '휴식 중' : active.pausedAt ? '일시정지' : '운동 이어하기'}</span>
        <em data-clock="${rest ? 'rest' : 'elapsed'}">${clock(rest ? restLeft(active) : elapsedSec(active))}</em>${ARROW}<i class="cta-slash" aria-hidden="true"></i>
      </a>`
    : doneToday
    ? `<a href="#/history?id=${encodeURIComponent(last.id)}" class="hm-cta done" aria-label="오늘 운동 완료, 결과 보기">
        <span class="cta-check" aria-hidden="true">${CHECK}</span><span class="cta-done-txt"><b>오늘 운동 완료</b><small>${esc(last.name || '운동')}</small></span><span class="cta-more">결과 보기 ${ARROW}</span>
      </a>`
    : `<button type="button" class="hm-cta" data-action="start-main"><span class="cta-txt"><span class="cta-play" aria-hidden="true">${icon('play')}</span>운동 시작하기 ${ARROW}</span><i class="cta-slash" aria-hidden="true"></i></button>`;
  const sub = active
    ? `<p class="hm-note">${esc(active.name)} 진행 중</p>`
    : doneToday ? `<button type="button" class="hm-again" data-action="start-main">${icon('play')} 한 번 더 운동하기</button>`
    : routine ? `<button type="button" class="hm-routine" data-action="start-today" data-id="${esc(routine.id)}" aria-label="오늘 루틴 ${esc(routine.name)} 바로 시작">${icon('play')}<span>오늘 루틴 <b>${esc(routine.name)}</b></span><small>${routine.items.length}종목 · 약 ${estimateMinutes(routine.items, st.settings.restDefault)}분</small></button>` : '';

  return `<section class="hm-page hm-p1" id="hm-p1" aria-label="홈">
    <header class="hm-hello">
      <p class="hm-date">${ICONS.count}<span>${dateText}</span></p>
      <h1 class="hm-title">오늘도 <em>강하게.</em></h1>
    </header>

    <div class="hm-hero">
      <div class="hm-hero-top">
        <div class="hm-hero-copy">
          <span class="hm-tag">TRAINING</span>
          <p class="hm-slogan">NO<br>EXCUSES<em>.</em></p>
          <i class="hm-rule" aria-hidden="true"></i>
        </div>
        <img class="hm-athlete" src="./assets/home/athlete.png" alt="" width="364" height="384" fetchpriority="high">
        <div class="hm-pills">${coachPill(st, routine)}${livePill()}</div>
      </div>
      ${cta}
      ${sub}
    </div>

${setup(st, routine)}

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

/** 이상용 트레이너의 오늘 한 줄 (누르면 「오늘 운동」). 바로 아래 「오늘 루틴」과 같은 말이면 이름만 보인다 */
function coachPill(st, routine) {
  const brief = coachBrief(st);
  return `<a href="#/coach?p=today" class="hm-live hm-coach" aria-label="${TRAINER} 트레이너: ${esc(brief)}">${face()}<b>${TRAINER}</b><span>${esc(brief === routine?.name ? '트레이너' : brief)}</span></a>`;
}

/** 지금 운동 중인 다른 멤버 (로그인했을 때만, 누르면 크루 화면) — 사용자 요청(2026-12-05) */
function livePill() {
  if (social.status !== 'in') return '';
  const list = liveList().filter(x => x.id !== social.user?.id);
  const on = list.filter(x => x.online);
  const face = p => `<span class="hl-ava">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p.nickname || '?').slice(0, 1))}</span>`;
  const label = list.length ? `지금 운동 중 ${list.length}명: ${list.map(x => x.profile.nickname).join(', ')}` : '지금 운동 중인 멤버 없음';
  return `<a href="#/community" class="hm-live ${list.length ? 'on' : ''}" aria-label="${esc(label)}, 크루 화면으로">
      <i class="hl-dot ${on.length ? '' : 'off'}" aria-hidden="true"></i>
      ${list.length ? `<span class="hl-faces" aria-hidden="true">${list.slice(0, 3).map(x => face(x.profile)).join('')}</span><b>${list.length === 1 ? esc(list[0].profile.nickname) : `${list.length}명`}</b><span>운동 중</span>` : '<span>운동 중인 멤버 없음</span>'}
    </a>`;
}

/** 첫 화면: 운동 시작·기록 전에 맞춰 둘 것 (누르면 설정 화면으로) */
function setup(st, routine) {
  const s = st.settings;
  const n = st.routines.length;
  const restTxt = s.restDefault >= 60 ? `${Math.floor(s.restDefault / 60)}분${s.restDefault % 60 ? ` ${s.restDefault % 60}초` : ''}` : `${s.restDefault}초`;
  // 제목(SET UP·운동 준비)과 설명문 없이 버튼 두 개만 — 사용자 요청(2026-12-05). 자세한 값은 화면 읽기용 이름에만 둔다.
  return `<nav class="hm-setup" aria-label="운동 준비">
      <div class="hs-grid">
        <a href="#/routine" class="hs-btn" aria-label="운동 루틴: ${n ? `${n}개${routine ? `, 오늘 ${esc(routine.name)}` : ''}` : '루틴 만들기'}"><span class="hs-ico">${LAYERS}</span><span class="hs-txt"><b>운동 루틴</b></span>${icon('chevron')}</a>
        <a href="#/mypage?section=record" class="hs-btn" aria-label="기록 설정: 휴식 ${restTxt}, ${esc(s.unit)}, 주 ${s.weeklyGoal}일"><span class="hs-ico">${SLIDERS}</span><span class="hs-txt"><b>기록 설정</b></span>${icon('chevron')}</a>
        <a href="#/community" class="hs-btn" aria-label="친구공유: 크루 화면으로"><span class="hs-ico">${icon('community')}</span><span class="hs-txt"><b>친구공유</b></span>${icon('chevron')}</a>
        <a href="#/posture" class="hs-btn" aria-label="체형교정"><span class="hs-ico">${POSTURE}</span><span class="hs-txt"><b>체형교정</b></span>${icon('chevron')}</a>
      </div>
    </nav>`;
}

function weekSection(st, today) {
  const { week, days } = weekData(st, today);
  const vol = fmtVolume(week.volume);
  const tm = fmtTime(week.totalSec);
  return `<section class="hm-week" aria-labelledby="hm-week-title">
      <p class="hm-kicker">LAST 7 DAYS</p>
      <h2 id="hm-week-title">최근 7일 운동 현황</h2>
      <div class="hw-grid">
        ${statCard('count', '운동 횟수', String(week.sessions), '회', days, 'count', today, `최근 7일 운동 ${week.sessions}회`)}
        ${statCard('volume', '총 볼륨', vol.v, vol.u, days, 'volume', today, `최근 7일 총 볼륨 ${vol.v}${vol.u}`)}
        ${statCard('time', '운동 시간', tm.v, tm.u, days, 'sec', today, `최근 7일 운동 시간 ${tm.v}${tm.u === 'h' ? '시간' : '분'}`)}
      </div>
    </section>`;
}

function page2(st, today) {
  const { week } = weekData(st, today);
  const counts = week.partSets;
  const trained = PARTS.filter(p => counts[p]);
  return `<section class="hm-page hm-p2" id="hm-p2" aria-label="MY BODY">
    <button type="button" class="hm-up" data-action="to-p1" aria-label="이전 페이지로">${DOWN2}</button>
    ${weekSection(st, today)}
    <div class="hm-map" role="group" aria-label="최근 7일 운동한 부위">
      <p class="hm-map-title"><b>최근 7일 운동한 부위</b><span>${trained.length ? `${trained.length}개 부위 · ${week.sets}세트` : '아직 없음'}</span></p>
      <figure>${muscleArt({ counts })}<figcaption>전면</figcaption></figure>
      <figure>${muscleArt({ rear: true, counts })}<figcaption>후면</figcaption></figure>
      ${trained.length ? `<ul class="hm-trained">${trained.sort((a, b) => counts[b] - counts[a]).map(p => `<li>${p} <b>${counts[p]}</b></li>`).join('')}</ul>` : ''}
    </div>
    <a href="#/status" class="hm-link main hm-go-status"><span><small>부위 균형 · 근력 변화 · 인바디</small><b>나의 현황에서 자세히 보기</b></span>${icon('chevron')}</a>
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

function scrollToPage(n) {
  const el = document.getElementById(`hm-p${n}`);
  const pages = el?.parentElement;
  if (!pages) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 홈 안의 두 쪽 상자만 움직인다 (scrollIntoView는 바깥 화면까지 같이 밀어 버린다)
  pages.scrollTo({ top: el.offsetTop - pages.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
}

export function onAction(action, el) {
  // 운동 시작하기: 세션은 아직 만들지 않고 부위 선택으로 간다 (첫 종목을 고를 때 시작)
  if (action === 'start-main') location.hash = '#/training';

  // 오늘 요일에 배정한 루틴은 부위를 고르지 않고 바로 시작
  if (action === 'start-today') startRoutine(el.dataset.id);

  if (action === 'to-p2') scrollToPage(2);
  if (action === 'to-p1') scrollToPage(1);
  return false;
}
