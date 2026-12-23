// 만능 트레이너 화면 — 한 화면씩 넘기는 6쪽: 오늘의 코칭 · 오늘 운동 · 종합 평가 · 종목별 목표 · 4주 계획 · 물어보기.
// 판단은 전부 js/analysis/coach.js 가 하고, 여기서는 보여 주기와 누르기만 맡는다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { todayKey, shortDate } from '../utils/date.js';
import { exById, updateSettings, getState, workout } from '../workout/state.js';
import { doneSessions, sessionDay } from '../workout/calc.js';
import { coach, reviewSession, gradeLabel, GOALS, MODES, PAINS, TRAINER } from '../analysis/coach.js';
import { SOURCES } from '../analysis/evidence.js';
import { w as wU, withUnit, exUnit, secText } from '../ui/format.js';
import { choose } from '../ui/sheet.js';

const ui = { mode: 'normal', modeDay: '', open: null };
const kg = (v, exId) => withUnit(exUnit(exId), () => wU(v));

// 같은 기록·설정이면 다시 계산하지 않는다 (홈에서도 쓰므로)
let memo = null;
function current(st, mode = 'normal') {
  const key = [st.sessions, st.settings, st.routines, st.body, st.restDays, st.profile, st.custom, todayKey(), mode];
  if (memo && memo.key.every((v, i) => v === key[i])) return memo.value;
  const value = coach(st, { today: todayKey(), exLookup: exById, w: kg, mode });
  memo = { key, value };
  return value;
}
const modeNow = () => (ui.modeDay === todayKey() ? ui.mode : 'normal'); // 컨디션은 그날만

/** 홈 인사말 아래 한 줄 */
export function coachBrief(st) {
  const c = current(st, modeNow());
  const { kind } = c.verdict;
  return kind === 'first' ? '첫 운동부터 같이' : kind === 'done' ? `다음 ${c.plan.name}` : kind === 'rest' ? '오늘은 쉬는 날'
    : kind === 'deload' ? '이번 주는 회복 주' : kind === 'return' ? '가볍게 다시 시작' : c.plan.name;
}

/** 운동 완료 화면의 「트레이너 한마디」 */
export function coachReview(st, s) {
  const r = reviewSession(st, s, { exLookup: exById, w: kg });
  if (!r) return '';
  return `<section class="co-review" aria-label="${TRAINER} 트레이너 한마디">${face()}<div><b>${TRAINER} 트레이너 한마디</b>${r.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div></section>`;
}

export const face = () => '<span class="co-face" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="#e51e2a"/><path d="M10 48c0-9 6-14 14-14s14 5 14 14z" fill="#fff"/><path d="M20 34l4 6 4-6z" fill="#e51e2a"/><circle cx="24" cy="23" r="9.5" fill="#ffd9bd"/><path d="M13.5 20c0-6.5 4.5-10.5 10.5-10.5S34.5 13.5 34.5 20z" fill="#17191d"/><path d="M12 20h25c2 0 3 .8 3 2H14c-1.2 0-2-.9-2-2z" fill="#17191d"/><circle cx="20.5" cy="25" r="1.3" fill="#17191d"/><circle cx="27.5" cy="25" r="1.3" fill="#17191d"/><path d="M20.5 28.5c1 1.3 6 1.3 7 0" fill="none" stroke="#17191d" stroke-width="1.4" stroke-linecap="round"/></svg></span>';

// ---------- 쪽 ----------
const PAGES = ['오늘의 코칭', '오늘 운동', '종합 평가', '다음 목표', '4주 계획', '물어보기'];
const kick = i => `<p class="st-kick"><b>0${i + 1}</b> ${PAGES[i]}</p>`;
const next = i => (i < PAGES.length - 1 ? `<button type="button" class="st-next" data-action="co-page" data-v="${i + 1}" aria-label="다음: ${PAGES[i + 1]}">${PAGES[i + 1]} ${icon('chevron')}</button>` : '');
const page = (i, body) => `<section class="st-page co-page co-p${i}" aria-label="${PAGES[i]}">${kick(i)}${body}${next(i)}</section>`;

const TAG = { up: ['무게 올리기', 'up'], rep: ['횟수 늘리기', 'rep'], hold: ['그대로', ''], down: ['무게 낮추기', 'down'], reset: ['정체 돌파', 'down'], deload: ['회복', 'down'], back: ['복귀', 'down'], new: ['처음', 'new'] };

function amount(it) {
  if (it.track === 'cardio') return `${it.reps || 20}분`;
  if (it.track === 'hold' || it.track === 'stretch') return `${it.reps || 30}초 · ${it.sets}세트`;
  const load = it.kg > 0 ? `${it.track === 'bw' ? '+' : it.track === 'assist' ? '보조 ' : ''}${kg(it.kg, it.exId)} × ` : '';
  return `${load}${it.reps}회 · ${it.sets}세트`;
}

function startButton(c, st) {
  if (st.active) return `<a href="#/training" class="co-go">${icon('play')} 하던 운동 이어하기</a>`;
  if (c.verdict.kind === 'done') return `<button type="button" class="co-go soft" data-action="co-page" data-v="1">다음 운동 미리 보기</button>`;
  if (!c.plan.items.length) return `<a href="#/training" class="co-go">${icon('play')} 직접 골라서 운동하기</a>`;
  const n = `${c.plan.items.length}종목 · 약 ${c.plan.minutes}분`;
  return c.verdict.kind === 'rest'
    ? `<button type="button" class="co-go soft" data-action="co-start">그래도 운동할래요 <small>${n}</small></button>`
    : `<button type="button" class="co-go" data-action="co-start">${icon('play')} 이대로 시작하기 <small>${n}</small></button>`;
}

function pageToday(c, st) {
  const { verdict: v, state: s } = c;
  const last = doneSessions(st.sessions).at(-1);
  const review = last && s.since != null && s.since <= 7 ? reviewSession(st, last, { exLookup: exById, w: kg }) : null;
  return page(0, `
    <div class="co-head">${face()}<div><b>${TRAINER} 트레이너</b><small>${s.sessions ? `운동 기록 ${s.sessions}번, 다 봤어요` : '기록이 쌓이면 더 잘 맞춰 줄게요'}</small></div>
      <button type="button" class="co-goal" data-action="co-goal" aria-label="운동 목표 바꾸기: 지금 ${GOALS[s.goal].ko}">${GOALS[s.goal].ko} ${icon('edit')}</button></div>
    <div class="co-say"><h2>${esc(v.title)}</h2>${v.say.map(t => `<p>${esc(t)}</p>`).join('')}</div>
    ${review ? `<div class="co-last"><small>지난 운동 (${shortDate(sessionDay(last))} ${esc(last.name)})</small>${review.lines.slice(0, 2).map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
    ${v.kind === 'done' ? '' : `<div class="co-ask"><b>오늘 컨디션은 어때요?</b>
      <div class="co-chips" role="group" aria-label="오늘 컨디션">${Object.entries(MODES).map(([k, t]) => `<button type="button" data-action="co-mode" data-v="${k}" aria-pressed="${s.ask === k}">${t}</button>`).join('')}</div>
      <b>불편한 곳이 있나요?</b>
      <div class="co-chips" role="group" aria-label="불편한 곳">${Object.entries(PAINS).map(([k, t]) => `<button type="button" data-action="co-pain" data-v="${k}" aria-pressed="${s.pain.includes(k)}">${t}</button>`).join('')}</div></div>`}
    ${startButton(c, st)}`);
}

function pagePlan(c, st) {
  const p = c.plan;
  const when = c.state.doneToday ? '다음 운동' : '오늘 운동';
  return page(1, `
    <h2 class="co-h">${when} <em>${esc(p.name)}</em></h2>
    <p class="co-sub">${p.items.length ? `${p.sets}세트 · 약 ${p.minutes}분 · 세트마다 1~3회 남기고 멈추기` : '불편한 곳을 피하면 추천할 종목이 없어요. 오늘은 쉬거나 직접 골라 주세요.'}</p>
    <ol class="co-plan${p.items.length > 4 ? ' tight' : ''}">${p.items.map(it => {
      const [t, cls] = TAG[it.kind];
      return `<li><div><b>${esc(it.name)}</b><em class="co-tag ${cls}">${t}</em></div><strong>${esc(amount(it))}${it.rest ? `<small>휴식 ${secText(it.rest)}</small>` : ''}</strong><p>${esc(it.why)}${it.extra ? ` ${esc(it.extra)}` : ''}</p></li>`;
    }).join('')}</ol>
    ${p.cardio && p.items.length ? `<p class="co-fin">${icon('run')} ${esc(p.cardio.why)}</p>` : ''}
    ${p.skipped.length ? `<p class="co-fin">${icon('info')} 루틴에서 뺀 종목: ${esc(p.skipped.join(', '))}</p>` : ''}
    ${c.verdict.kind === 'done' ? '' : startButton(c, st)}`);
}

function pageGrades(c) {
  const { good, fix } = c.summary;
  return page(2, `
    ${good || fix ? `<div class="co-sum">${good ? `<p class="good"><small>가장 잘하는 것</small><b>${good.label}</b></p>` : ''}${fix ? `<p class="fix"><small>먼저 챙길 것</small><b>${fix.label}</b></p>` : ''}</div>` : ''}
    <ul class="co-grades">${c.grades.map(g => `<li class="${g.level}"><div><b>${g.label}</b><em>${gradeLabel(g.level)}</em></div><strong>${esc(g.value)}</strong><p>${esc(g.line)}</p></li>`).join('')}</ul>
    ${c.state.ready ? `<a href="#/report" class="st-link">연구 근거와 함께 자세히 보기 ${icon('chevron')}</a>` : ''}`);
}

function spark(points) {
  if (points.length < 2) return '';
  const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
  const xy = points.map((v, i) => [4 + i * 56 / (points.length - 1), 24 - (v - lo) / span * 18]);
  return `<svg class="co-spark" viewBox="0 0 64 28" aria-hidden="true"><polyline points="${xy.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}"/><circle cx="${xy.at(-1)[0].toFixed(1)}" cy="${xy.at(-1)[1].toFixed(1)}" r="3"/></svg>`;
}

function pageTargets(c) {
  return page(3, `
    <h2 class="co-h">다음에 <em>이만큼</em></h2>
    ${c.targets.length ? `<ul class="co-tg">${c.targets.map(t => `<li>
      <div class="co-tg-h"><b>${esc(t.name)}</b>${spark(t.points)}</div>
      <p class="co-tg-n"><small>다음번</small><strong>${esc(amount(t.next))}</strong></p>
      <p>${t.best ? `지금 추정 1RM(한 번에 들 수 있는 무게) ${kg(t.best, t.exId)}. ` : ''}${t.weeks ? `지금 속도면 ${kg(t.mile, t.exId)}까지 약 ${t.weeks}주` : esc(t.next.why)}</p></li>`).join('')}</ul>`
      : '<div class="st-card"><p class="st-empty">같은 무게 운동을 두 번 이상 기록하면 다음 목표를 정해 드려요.</p></div>'}`);
}

function pageRoad(c) {
  return page(4, `
    <h2 class="co-h">앞으로 <em>4주</em></h2>
    <p class="co-sub">운동할 때마다 기록을 보고 다시 고쳐요.</p>
    <ol class="co-road">${c.roadmap.map((x, i) => `<li class="${x.tag === '회복' ? 'rest' : ''}"><small>${i ? `${i + 1}주차` : '이번 주'} · ${shortDate(x.from)}~${shortDate(x.to)}</small><b><em>${x.tag}</em>${esc(x.title)}</b><p>${esc(x.line)}</p></li>`).join('')}</ol>`);
}

function pageAsk(c) {
  const open = c.qa.find(q => q.id === ui.open) || null;
  return page(5, `
    <h2 class="co-h">무엇이든 <em>궁금할 때</em></h2>
    <div class="co-qs">${c.qa.map(q => `<button type="button" data-action="co-q" data-v="${q.id}" aria-pressed="${q === open}">${esc(q.q)}</button>`).join('')}</div>
    <div class="co-ans" aria-live="polite">${open ? `<p class="me">${esc(open.q)}</p><div class="tr">${face()}<div>${open.a.map(t => `<p>${esc(t)}</p>`).join('')}
      ${open.sources.length ? `<div class="rp-src">${open.sources.map(id => `<a href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener">${esc(SOURCES[id].short)}</a>`).join('')}</div>` : ''}</div></div>`
      : `<div class="tr">${face()}<div><p>궁금한 거 눌러요. 기록 보고 바로 답할게요.</p></div></div>`}</div>
    <p class="co-note">일반적인 운동 안내예요. 통증이나 질환이 있으면 의료진과 먼저 상의하세요.</p>`);
}

export function render(root, st) {
  const c = current(st, modeNow());
  const keep = root.querySelector('.co .st-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="wp st st-fps co"><div class="st-pages">${pageToday(c, st)}${pagePlan(c, st)}${pageGrades(c)}${pageTargets(c)}${pageRoad(c)}${pageAsk(c)}</div>
    <nav class="st-dots" aria-label="트레이너 쪽">${PAGES.map((l, i) => `<button type="button" data-action="co-page" data-v="${i}" aria-label="${i + 1}쪽: ${l}" ${i ? '' : 'aria-current="true"'}><i></i></button>`).join('')}</nav></div>`;
  const box = root.querySelector('.st-pages');
  box.scrollTop = keep;
  const sync = () => {
    const y = box.scrollTop + box.clientHeight / 3;
    let cur = 0;
    [...box.children].forEach((p, i) => { if (p.offsetTop - box.offsetTop <= y) cur = i; });
    root.querySelectorAll('.st-dots button').forEach((b, i) => { if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  box.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  sync();
}

function toPage(root, n) {
  const box = root.querySelector('.st-pages'), el = box?.children[n];
  if (!el) return;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (box.scrollHeight > box.clientHeight + 4) box.scrollTo({ top: el.offsetTop - box.offsetTop, behavior });
  else el.scrollIntoView({ behavior, block: 'start' });
}

const savePref = patch => updateSettings({ coach: { ...(getState().settings.coach || {}), ...patch } });

/** 계획 → 운동 시작 값. tip 은 기록 화면에 한 줄로 보인다 */
function startPlan(st) {
  const { plan } = current(st, modeNow());
  const items = plan.items.map(it => {
    const strength = ['wr', 'bw', 'assist', 'reps'].includes(it.track);
    return { exId: it.exId, sets: it.sets, kg: it.kg, reps: it.reps, rest: it.rest,
      ...(strength ? { coach: { kg: it.kg, reps: it.reps, sets: it.sets, tip: `목표 ${amount(it)}. ${it.why}` } } : {}) };
  });
  const r = workout.start({ plan: items, name: plan.name });
  if (r.ok || r.reason === 'active') location.hash = '#/training';
  else toast('운동을 시작하지 못했어요. 다시 눌러 주세요', 'warn');
}

export function onAction(action, el, root, st) {
  const v = el.dataset.v;
  switch (action) {
    case 'co-page': toPage(root, +v); return false;
    case 'co-mode': ui.mode = v; ui.modeDay = todayKey(); return true;
    case 'co-pain': {
      const cur = st.settings.coach?.pain || [];
      savePref({ pain: cur.includes(v) ? cur.filter(p => p !== v) : [...cur, v] });
      return true;
    }
    case 'co-goal':
      choose('운동 목표', Object.entries(GOALS).map(([k, g]) => ({ label: g.ko, value: k, active: k === (st.settings.coach?.goal || 'muscle') })))
        .then(goal => { if (goal) savePref({ goal }); });
      return false;
    case 'co-q': ui.open = ui.open === v ? null : v; return true;
    case 'co-start': startPlan(st); return false;
    default: return false;
  }
}
