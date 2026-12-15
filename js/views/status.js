// 나의 현황 — 하단 메뉴 가운데 둥근 버튼.
// 저장된 운동 기록과 인바디(신체 측정) 기록만으로 최근 상태를 분석해 결론 몇 줄로 보여 준다.
// 기록이 없으면 지어낸 숫자 없이 빈 상태만 보여 준다. 모든 수치는 매번 기록에서 다시 계산한다.
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, addDays, daysBetween, shortDate, weekStart, monthKey, parseKey, dateKey } from '../utils/date.js';
import { doneSessions, sessionSummary, exerciseSeries } from '../workout/calc.js';
import { PARTS } from '../data/exerciseDb.js';
import { reportCard } from './report.js';
import { w as wU, vol as volU } from '../ui/format.js';

const WEEKS = 4;
const MAJOR = ['가슴', '등', '어깨', '하체'];
const r1 = v => Math.round(v * 10) / 10;
const signed = (v, u = '') => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(r1(v))}${u}`;
const pct = (cur, prev) => (prev > 0 ? Math.round((cur - prev) / prev * 100) : null);

/** 기간 [from, to] 의 완료 세션 요약 */
function period(done, from, to) {
  const list = done.filter(s => s.date >= from && s.date <= to);
  const sums = list.map(sessionSummary);
  const partSets = {};
  sums.forEach(sm => Object.entries(sm.partSets).forEach(([p, n]) => { partSets[p] = (partSets[p] || 0) + n; }));
  return {
    list,
    days: new Set(list.map(s => s.date)).size,
    sessions: list.length,
    volume: sums.reduce((n, x) => n + x.volume, 0),
    sec: sums.reduce((n, x) => n + x.durationSec, 0),
    sets: sums.reduce((n, x) => n + x.sets, 0),
    partSets,
  };
}

/** 분석: 꾸준함 · 운동량 · 부위 균형 · 근력 · 신체 변화 */
export function analyze(st, today = todayKey()) {
  const done = doneSessions(st.sessions);
  const goal = st.settings.weeklyGoal || 3;
  // 최근 4주를 7일씩(오늘로 끝나는 7일 = 지금) 나눠 운동한 날 수 — 월~일이 아니라 최근 7일 기준(사용자 결정)
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const from = addDays(today, -7 * (WEEKS - i) + 1);
    const to = addDays(from, 6);
    return { from, to, days: new Set(done.filter(s => s.date >= from && s.date <= to).map(s => s.date)).size, current: i === WEEKS - 1 };
  });
  // 첫 운동 전 주는 「0회」가 아니라 「시작 전」 — 평균·연속 달성에서 뺀다 (앱을 쓴 지 얼마 안 됐는데 0이 섞여 평균이 낮게 나오던 문제)
  const first = done.reduce((m, s) => (!m || s.date < m ? s.date : m), null);
  weeks.forEach(w => { w.pre = !first || w.to < first; });
  const from = addDays(today, -7 * WEEKS + 1);
  const cur = period(done, from, today);
  const prev = period(done, addDays(from, -7 * WEEKS), addDays(from, -1));
  const last = done.at(-1);
  const since = last ? daysBetween(last.date, today) : null;
  // 지금 7일을 뺀 앞의 7일 구간들 평균
  const fullWeeks = weeks.filter(w => !w.current && !w.pre);
  const avg = fullWeeks.length ? fullWeeks.reduce((n, w) => n + w.days, 0) / fullWeeks.length : 0;
  let streak = 0;
  for (let i = fullWeeks.length - 1; i >= 0 && fullWeeks[i].days >= goal; i--) streak++;

  // 부위 균형 (최근 4주 세트)
  const parts = PARTS.filter(p => p !== '전신').map(p => ({ part: p, sets: cur.partSets[p] || 0 }));
  const missing = MAJOR.filter(p => !cur.partSets[p]);
  const trained = parts.filter(p => p.sets).sort((a, b) => b.sets - a.sets);

  // 근력: 최근 8주 동안 2회 이상 한 무게 운동 중 추정 1RM 변화
  const from8 = addDays(today, -56);
  const ids = new Map();
  done.filter(s => s.date >= from8).forEach(s => s.exercises.forEach(we => { if (we.track === 'wr') ids.set(we.exId, we.name); }));
  const lifts = [...ids].map(([id, name]) => {
    const pts = exerciseSeries(st.sessions, id).filter(p => p.date >= from8 && p.e1rm > 0);
    if (pts.length < 2) return null;
    return { name, first: pts[0].e1rm, last: pts.at(-1).e1rm, best: Math.max(...pts.map(p => p.e1rm)), n: pts.length, diff: pts.at(-1).e1rm - pts[0].e1rm };
  }).filter(Boolean).sort((a, b) => b.n - a.n).slice(0, 4);

  // 신체(인바디) — 가장 최근 측정과 그 이전 측정(가능하면 4주 이상 전)
  const body = [...(st.body || [])].sort((a, b) => a.date.localeCompare(b.date));
  const bLast = body.at(-1);
  const bBase = bLast ? ([...body].reverse().find(b => b !== bLast && daysBetween(b.date, bLast.date) >= 28) || body.find(b => b !== bLast)) : null;
  const bodyDiff = k => (bLast?.[k] > 0 && bBase?.[k] > 0 ? bLast[k] - bBase[k] : null);

  // ---------- 결론 (데이터가 있는 것만) ----------
  const notes = [];
  if (done.length) {
    if (since >= 4) notes.push({ tone: 'warn', text: `마지막 운동 후 <b>${since}일</b>이 지났어요. 오늘 가볍게라도 시작해 보세요.` });
    const nowDays = weeks.at(-1).days;
    const span = fullWeeks.length === 1 ? '지난주' : `지난 ${fullWeeks.length}주 평균`;
    if (fullWeeks.length) {
      if (avg >= goal) notes.push({ tone: 'good', text: `${span} <b>주 ${r1(avg)}회</b> 운동해서 목표(주 ${goal}회)를 지키고 있어요.${streak >= 2 ? ` ${streak}주 연속 달성이에요.` : ''}` });
      else notes.push({ tone: 'warn', text: `${span} <b>주 ${r1(avg)}회</b>로 목표(주 ${goal}회)보다 ${r1(goal - avg)}회 적어요.${nowDays ? ` 최근 7일은 <b>${nowDays}회</b>예요.` : ''}` });
    } else if (nowDays) notes.push({ tone: nowDays >= goal ? 'good' : 'info', text: `최근 7일 <b>${nowDays}회</b> 운동했어요 (목표 주 ${goal}회). 한 주가 더 지나면 평균을 내 드려요.` });
    const vp = pct(cur.volume, prev.volume);
    if (vp != null && Math.abs(vp) >= 10) notes.push({ tone: vp > 0 ? 'good' : 'warn', text: `최근 4주 총 볼륨이 그 전 4주보다 <b>${Math.abs(vp)}% ${vp > 0 ? '늘었어요' : '줄었어요'}</b>.` });
    if (cur.sessions && missing.length) notes.push({ tone: 'warn', text: `최근 4주 동안 <b>${missing.join('·')}</b> 운동 기록이 없어요. 균형을 맞춰 보세요.` });
    else if (trained.length >= 2 && trained[0].sets >= trained.at(-1).sets * 3) notes.push({ tone: 'info', text: `<b>${trained[0].part}</b>(${trained[0].sets}세트)에 비해 <b>${trained.at(-1).part}</b>(${trained.at(-1).sets}세트)가 적어요.` });
    const up = lifts.filter(l => l.diff > 0).sort((a, b) => b.diff / b.first - a.diff / a.first)[0];
    if (up) notes.push({ tone: 'good', text: `<b>${esc(up.name)}</b> 추정 1RM이 8주 사이 <b>${up.diff > 0 ? '+' : ''}${wU(up.diff)}</b> 올랐어요.` });
  }
  const dm = bodyDiff('muscle'), df = bodyDiff('fatPct'), dw = bodyDiff('weight');
  if (dm != null && df != null) {
    if (dm > 0 && df < 0) notes.push({ tone: 'good', text: `근육은 늘고 체지방은 줄고 있어요 (골격근 <b>${signed(dm, 'kg')}</b>, 체지방률 <b>${signed(df, '%p')}</b>).` });
    else if (dm < 0 && df > 0) notes.push({ tone: 'warn', text: `골격근이 ${signed(dm, 'kg')}, 체지방률이 ${signed(df, '%p')} 변했어요. 근력 운동과 단백질 섭취를 늘려 보세요.` });
    else notes.push({ tone: 'info', text: `골격근 ${signed(dm, 'kg')}, 체지방률 ${signed(df, '%p')} 변했어요.` });
  } else if (dw != null) notes.push({ tone: 'info', text: `체중이 ${shortDate(bBase.date)} 대비 <b>${signed(dw, 'kg')}</b> 변했어요.` });

  return { done, goal, weeks, avg, streak, since, cur, prev, parts, missing, lifts, body, bLast, bBase, bodyDiff, notes };
}


// 무게는 기록 설정 단위(kg/lb)로 — 운동일지와 같은 숫자가 보이게
const fmtVol = kg => volU(kg);

// ---------- 성취 (한 화면씩 넘기는 나의 현황) ----------
const MILESTONES = [1, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 365, 500, 750, 1000];

/** 기록 갱신(추정 1RM이 그 종목의 이전 최고를 넘은 날) → Map(date → [종목 이름]) */
export function prDays(sessions) {
  const out = new Map();
  const names = new Map();
  doneSessions(sessions).forEach(s => s.exercises.forEach(we => { if (we.track === 'wr') names.set(we.exId, we.name); }));
  names.forEach((name, id) => {
    let best = 0;
    exerciseSeries(sessions, id).forEach(p => {
      if (p.e1rm > 0 && best > 0 && p.e1rm > best + 0.01) out.set(p.date, [...(out.get(p.date) || []), name]);
      best = Math.max(best, p.e1rm);
    });
  });
  return out;
}

/** 쌓아 온 것: 누적 운동일·연속 달성 주(최근 7일 기준)·다음 목표 일수·누적 볼륨 */
export function achievements(st, today = todayKey()) {
  const done = doneSessions(st.sessions);
  const goal = st.settings.weeklyGoal || 3;
  const dates = [...new Set(done.map(s => s.date))].filter(d => d <= today).sort();
  const has = new Set(dates);
  const first = dates[0] || null;
  const inWin = end => { let n = 0; for (let i = 0; i < 7; i++) if (has.has(addDays(end, -i))) n++; return n; };
  const week = inWin(today);
  // 연속 달성: 지금 7일이 이미 목표를 채웠으면 포함, 아직이면 그 앞 7일부터 센다 (이번 주가 진행 중이라 끊긴 걸로 보지 않음)
  let streak = 0;
  for (let i = week >= goal ? 0 : 1; first; i++) {
    const end = addDays(today, -7 * i);
    if (end < first || inWin(end) < goal) break;
    streak++;
  }
  const total = dates.length;
  const next = MILESTONES.find(m => m > total) || null;
  const prevM = [...MILESTONES].reverse().find(m => m <= total) || 0;
  const prs = prDays(st.sessions);
  const from28 = addDays(today, -27);
  const pr28 = [...prs].filter(([d]) => d >= from28 && d <= today).reduce((n, [, l]) => n + l.length, 0);
  const volume = done.reduce((n, s) => n + sessionSummary(s).volume, 0);
  return { goal, week, streak, total, first, next, prevM, prs, pr28, volume, has, sinceStart: first ? daysBetween(first, today) + 1 : 0 };
}

/** 달력 한 달: 월요일 시작 주 단위 칸. 주마다 운동한 날 수와 목표 달성 여부 */
export function monthGrid(ym, has, prs, goal, today = todayKey()) {
  const first = `${ym}-01`;
  const start = weekStart(first);
  const last = addDays(`${monthKey(addDays(first, 31))}-01`, -1);
  const rows = [];
  for (let d = start; d <= last; d = addDays(d, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(d, i);
      return { k, n: +k.slice(8), out: monthKey(k) !== ym, on: has.has(k), pr: prs.get(k) || null, today: k === today, future: k > today };
    });
    const n = days.filter(x => x.on).length;
    rows.push({ days, n, met: n >= goal, done: days[6].k < today || days.some(x => x.today) });
  }
  const inMonth = rows.flatMap(r => r.days).filter(x => !x.out);
  return {
    ym, rows,
    days: inMonth.filter(x => x.on).length,
    prs: inMonth.reduce((n, x) => n + (x.pr?.length || 0), 0),
    metWeeks: rows.filter(r => r.met).length,
  };
}

let ui = { month: null };

const fmtMin = sec => (sec >= 3600 ? `${r1(sec / 3600)}시간` : `${Math.round(sec / 60)}분`);
// 누적으로 들어 올린 무게를 익숙한 물건으로 (kg 기준)
function liftedLike(kg) {
  if (kg >= 6000) return `아프리카코끼리 <b>${r1(kg / 6000)}마리</b>`;
  if (kg >= 1500) return `승용차 <b>${r1(kg / 1500)}대</b>`;
  if (kg >= 300) return `그랜드 피아노 <b>${r1(kg / 300)}대</b>`;
  return '';
}

function delta(cur, prev) {
  const p = pct(cur, prev);
  if (p == null) return '<em class="st-d">이전 기록 없음</em>';
  return `<em class="st-d ${p > 0 ? 'up' : p < 0 ? 'down' : ''}">${p > 0 ? '▲' : p < 0 ? '▼' : ''}${Math.abs(p)}%</em>`;
}

function bodyCard(a) {
  const M = [['weight', '체중', 'kg'], ['muscle', '골격근량', 'kg'], ['fatPct', '체지방률', '%']];
  if (!a.bLast) {
    return `<section class="st-card" aria-labelledby="st-body"><h2 id="st-body">인바디 · 신체 변화</h2>
      <p class="st-empty">인바디 결과(체중·골격근량·체지방률)를 기록하면 운동 기록과 함께 분석해 드려요.</p>
      <a href="#/body" class="st-link">인바디 기록하기 ${icon('chevron')}</a></section>`;
  }
  return `<section class="st-card" aria-labelledby="st-body"><h2 id="st-body">인바디 · 신체 변화</h2>
    <p class="st-sub">${a.bLast.date} 측정${a.bBase ? ` · ${a.bBase.date}와 비교` : ''}</p>
    <div class="st-body">${M.map(([k, l, u]) => {
      const d = a.bodyDiff(k);
      // 근육은 늘면, 체지방률은 줄면 좋은 쪽
      const good = d == null || d === 0 || k === 'weight' ? '' : (k === 'fatPct' ? d < 0 : d > 0) ? 'up' : 'down';
      return `<div><small>${l}</small><b>${a.bLast[k] > 0 ? `${a.bLast[k]}<i>${u}</i>` : '–'}</b>${d != null ? `<em class="st-d ${good}">${signed(d, k === 'fatPct' ? '%p' : u)}</em>` : ''}</div>`;
    }).join('')}</div>
    ${a.body.length < 2 ? '<p class="st-empty sm">한 번 더 측정하면 변화를 비교해 드려요.</p>' : ''}
    <a href="#/body" class="st-link">몸 기록 · 진행 사진 ${icon('chevron')}</a></section>`;
}

const PAGES = [['week', '이번 주'], ['cal', '운동 달력'], ['why', '분석 결론'], ['grow', '근력 성장'], ['load', '운동량 · 몸']];
const kicker = (i, title) => `<p class="st-kick"><b>${String(i + 1).padStart(2, '0')}</b> ${title}</p>`;
const nextHint = i => (i < PAGES.length - 1 ? `<button type="button" class="st-next" data-action="st-page" data-v="${i + 1}" aria-label="다음: ${PAGES[i + 1][1]}">${PAGES[i + 1][1]} ${icon('chevron')}</button>` : '');

function ring(n, goal) {
  const r = 52, c = 2 * Math.PI * r, p = Math.min(1, n / goal);
  return `<svg class="st-ring" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="${r}" class="bg"/>
    <circle cx="64" cy="64" r="${r}" class="fg" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/></svg>`;
}

function pageWeek(a, ac) {
  const left = Math.max(0, ac.goal - ac.week);
  const head = ac.week >= ac.goal ? '이번 주 목표 달성!' : ac.week ? `${left}번만 더 하면 목표 달성` : '이번 주 첫 운동을 시작해요';
  const sub = ac.week >= ac.goal ? (ac.streak >= 2 ? `${ac.streak}주 연속으로 목표를 지키고 있어요.` : '이 흐름 그대로 다음 주도 이어 가요.')
    : a.since === 0 ? '오늘도 운동했어요. 잘하고 있어요.' : a.since != null ? `마지막 운동 ${a.since}일 전` : '';
  const mp = ac.next ? Math.round((ac.total - ac.prevM) / (ac.next - ac.prevM) * 100) : 100;
  return `<section class="st-page st-p-week" id="st-p0" aria-label="이번 주">
    ${kicker(0, '이번 주')}
    <div class="st-hero ${ac.week >= ac.goal ? 'met' : ''}">
      <div class="st-ring-box">${ring(ac.week, ac.goal)}<div class="st-ring-txt"><b>${ac.week}<i>/${ac.goal}</i></b><small>최근 7일</small></div></div>
      <h2>${head}</h2><p>${sub}</p>
    </div>
    <div class="st-badges">
      <div><span>${icon('fire')}</span><b>${ac.streak}<i>주</i></b><small>연속 목표 달성</small></div>
      <div><span>${icon('check')}</span><b>${ac.total}<i>일</i></b><small>누적 운동</small></div>
      <div><span>${icon('trophy')}</span><b>${ac.pr28}<i>개</i></b><small>4주간 기록 갱신</small></div>
    </div>
    <div class="st-mile">
      <p>${ac.next ? `누적 <b>${ac.next}일</b>까지 <b>${ac.next - ac.total}일</b> 남았어요` : `누적 <b>${ac.total}일</b> — 전설이에요`}</p>
      <i style="--p:${mp}%"></i>
      <small>${ac.first ? `${shortDate(ac.first)}에 시작해 ${ac.sinceStart}일째` : ''}</small>
    </div>
    ${nextHint(0)}
  </section>`;
}

function pageCal(a, ac, today) {
  const ym = ui.month || monthKey(today);
  const g = monthGrid(ym, ac.has, ac.prs, ac.goal, today);
  const [y, m] = ym.split('-').map(Number);
  const prevYm = monthKey(addDays(`${ym}-01`, -1));
  const prevDays = monthGrid(prevYm, ac.has, ac.prs, ac.goal, today).days;
  const isNow = ym === monthKey(today);
  const more = g.days - prevDays;
  const msg = !g.days ? (isNow ? '이번 달 첫 도장을 찍어 볼까요?' : '이 달에는 운동 기록이 없어요.')
    : more > 0 && prevDays ? `지난달보다 <b>${more}일</b> 더 운동했어요` : g.metWeeks ? `목표를 채운 주가 <b>${g.metWeeks}주</b> 있어요` : `<b>${g.days}일</b> 도장을 찍었어요`;
  return `<section class="st-page st-p-cal" id="st-p1" aria-label="운동 달력">
    ${kicker(1, '운동 달력')}
    <div class="st-card st-cal">
      <div class="st-cal-head"><button type="button" class="st-cal-nav" data-action="st-month" data-v="-1" aria-label="이전 달">${icon('back')}</button>
        <h2>${y}년 ${m}월</h2>
        <button type="button" class="st-cal-nav" data-action="st-month" data-v="1" aria-label="다음 달" ${isNow ? 'disabled' : ''}>${icon('chevron')}</button></div>
      <p class="st-cal-msg">${msg}</p>
      <div class="st-cal-dow">${'월화수목금토일'.split('').map(d => `<span>${d}</span>`).join('')}<span aria-hidden="true"></span></div>
      ${g.rows.map(r => `<div class="st-cal-row ${r.met ? 'met' : ''}">${r.days.map(x => `<span class="d ${x.out ? 'out' : ''} ${x.on ? 'on' : ''} ${x.today ? 'today' : ''} ${x.future ? 'future' : ''}" ${x.on ? `aria-label="${x.n}일 운동${x.pr ? `, 기록 갱신 ${x.pr.length}개` : ''}"` : ''}>${x.n}${x.pr ? `<i class="pr" aria-hidden="true">${icon('star')}</i>` : ''}</span>`).join('')}
        <span class="wkm" ${r.met ? 'aria-label="이 주 목표 달성"' : 'aria-hidden="true"'}>${r.met ? icon('trophy') : r.n ? `<small>${r.n}</small>` : ''}</span></div>`).join('')}
      <div class="st-cal-legend"><span><i class="on"></i>운동한 날</span><span><i class="pr">${icon('star')}</i>기록 갱신</span><span><i class="wkm">${icon('trophy')}</i>주 ${ac.goal}회 달성</span></div>
    </div>
    <div class="st-cal-sum">
      <div><b>${g.days}<i>일</i></b><small>운동한 날</small></div>
      <div><b>${g.metWeeks}<i>주</i></b><small>목표 달성 주</small></div>
      <div><b>${g.prs}<i>개</i></b><small>기록 갱신</small></div>
    </div>
    ${nextHint(1)}
  </section>`;
}

function pageWhy(a, st) {
  return `<section class="st-page st-p-why" id="st-p2" aria-label="분석 결론">
    ${kicker(2, '분석 결론')}
    <section class="st-card st-sum" aria-labelledby="st-sum">
      <h2 id="st-sum">${icon('bolt')} 한눈에 보는 결론</h2>
      ${a.notes.length ? `<ul>${a.notes.slice(0, 4).map(n => `<li class="${n.tone}">${n.text}</li>`).join('')}</ul>` : '<p class="st-empty">기록이 조금 더 쌓이면 결론을 정리해 드려요.</p>'}
    </section>
    ${reportCard(st)}
    ${nextHint(2)}
  </section>`;
}

function pageGrow(a, ac) {
  const top = [...a.lifts].filter(l => l.diff > 0).sort((x, y) => y.diff / y.first - x.diff / x.first)[0];
  return `<section class="st-page st-p-grow" id="st-p3" aria-label="근력 성장">
    ${kicker(3, '근력 성장')}
    ${top ? `<div class="st-win">${icon('trophy')}<small>8주 사이 가장 많이 오른 종목</small><b>${esc(top.name)}</b>
      <strong>+${wU(top.diff)}</strong><p>추정 1RM ${wU(top.first, 0)} → <b>${wU(top.last, 0)}</b> (${Math.round(top.diff / top.first * 100)}% 상승)</p></div>`
      : '<div class="st-win quiet"><small>근력 성장</small><b>같은 무게 운동을 두 번 이상 기록하면</b><p>종목별로 얼마나 강해졌는지 보여 드려요.</p></div>'}
    <section class="st-card" aria-labelledby="st-str">
      <h2 id="st-str">근력 변화 <small>최근 8주 · 추정 1RM</small></h2>
      ${a.lifts.length ? `<ul class="st-lifts">${a.lifts.map(l => `<li><span>${esc(l.name)}<small>${l.n}회 기록</small></span><b>${wU(l.last, 0)}</b><em class="st-d ${l.diff > 0 ? 'up' : l.diff < 0 ? 'down' : ''}">${l.diff > 0 ? '+' : l.diff < 0 ? '−' : '±'}${wU(Math.abs(l.diff))}</em></li>`).join('')}</ul>`
        : '<p class="st-empty">같은 무게 운동을 두 번 이상 기록하면 근력 변화를 보여 드려요.</p>'}
      <a href="#/report" class="st-link">종목별 추세 · 정체 판정 보기 ${icon('chevron')}</a>
    </section>
    ${nextHint(3)}
  </section>`;
}

function pageLoad(a, ac) {
  const maxSets = Math.max(1, ...a.parts.map(p => p.sets));
  const like = liftedLike(ac.volume);
  return `<section class="st-page st-p-load" id="st-p4" aria-label="운동량과 몸">
    ${kicker(4, '운동량 · 몸')}
    ${ac.volume ? `<div class="st-lifted"><small>지금까지 들어 올린 무게</small><b>${volU(ac.volume)}</b>${like ? `<p>${like} 무게예요</p>` : ''}</div>` : ''}
    <section class="st-card" aria-labelledby="st-vol">
      <h2 id="st-vol">운동량 <small>최근 4주 · 그 전 4주와 비교</small></h2>
      <div class="st-nums">
        <div><small>운동한 날</small><b>${a.cur.days}<i>일</i></b>${delta(a.cur.days, a.prev.days)}</div>
        <div><small>총 볼륨</small><b>${fmtVol(a.cur.volume)}</b>${delta(a.cur.volume, a.prev.volume)}</div>
        <div><small>운동 시간</small><b>${fmtMin(a.cur.sec)}</b>${delta(a.cur.sec, a.prev.sec)}</div>
      </div>
    </section>
    <section class="st-card" aria-labelledby="st-parts">
      <h2 id="st-parts">부위 균형 <small>최근 4주 세트</small></h2>
      <ul class="st-parts">${a.parts.map(p => `<li class="${p.sets ? '' : 'zero'} ${a.missing.includes(p.part) ? 'miss' : ''}"><span>${p.part}</span><i style="--w:${(p.sets / maxSets * 100).toFixed(0)}%"></i><b>${p.sets}</b></li>`).join('')}</ul>
    </section>
    ${bodyCard(a)}
    <a href="#/analytics" class="st-link st-more">기간별 자세한 운동 분석 ${icon('chevron')}</a>
    <a href="#/growth" class="st-link st-more">신체 성장 · 레벨 ${icon('chevron')}</a>
  </section>`;
}

export function render(root, st) {
  const today = todayKey();
  const a = analyze(st, today);
  if (!a.done.length && !a.bLast) {
    const head = `<div class="wp-head st-head"><h1>나의 <em>현황</em></h1><p>최근 ${WEEKS}주 운동 기록과 인바디 기록으로 분석했어요.</p></div>`;
    root.innerHTML = `<div class="wp st">${head}
      <section class="st-card st-zero"><p>아직 분석할 기록이 없어요.<br>운동을 기록하거나 인바디 결과를 넣으면 여기서 내 상태를 정리해 드려요.</p>
        <a href="#/training" class="st-go">운동 시작하기 ${icon('chevron')}</a>
        <a href="#/body" class="st-link">인바디 기록하기 ${icon('chevron')}</a></section></div>`;
    return;
  }
  const ac = achievements(st, today);
  // 다시 그릴 때(동기화·달 바꾸기) 보던 쪽을 그대로 유지
  const keep = root.querySelector('.st-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="wp st st-fps">
    <div class="st-pages">${pageWeek(a, ac)}${pageCal(a, ac, today)}${pageWhy(a, st)}${pageGrow(a, ac)}${pageLoad(a, ac)}</div>
    <nav class="st-dots" aria-label="나의 현황 쪽">${PAGES.map(([, l], i) => `<button type="button" data-action="st-page" data-v="${i}" aria-label="${i + 1}쪽: ${l}" ${i ? '' : 'aria-current="true"'}><i></i></button>`).join('')}</nav>
  </div>`;
  const box = root.querySelector('.st-pages');
  if (!box) return;
  box.scrollTop = keep;
  const sync = () => {
    const pages = [...box.children];
    const y = box.scrollTop + box.clientHeight / 3;
    let cur = 0;
    pages.forEach((p, i) => { if (p.offsetTop - box.offsetTop <= y) cur = i; });
    root.querySelectorAll('.st-dots button').forEach((b, i) => { if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  box.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  sync();
}

function toPage(root, n) {
  const box = root.querySelector('.st-pages');
  const el = box?.children[n];
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 쪽 상자만 움직인다 (데스크톱처럼 상자가 스크롤되지 않으면 화면 자체를 움직임)
  if (box.scrollHeight > box.clientHeight + 4) box.scrollTo({ top: el.offsetTop - box.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
  else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

export function onAction(action, el, root) {
  if (action === 'st-page') { toPage(root, +el.dataset.v); return false; }
  if (action === 'st-month') {
    const today = todayKey();
    const cur = ui.month || monthKey(today);
    const d = parseKey(`${cur}-01`);
    d.setMonth(d.getMonth() + (+el.dataset.v));
    const next = monthKey(dateKey(d));
    ui.month = next > monthKey(today) ? monthKey(today) : next;
    return true;
  }
  return false;
}
