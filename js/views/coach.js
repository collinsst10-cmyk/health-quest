// 이상용 트레이너 화면(아래 메뉴 「이상용」) — 한 화면씩 넘기는 8쪽을 다섯 구역으로 묶는다: 분석 · 평가 · 지도 · 오늘 운동 · 질문.
// 판단은 전부 js/analysis/coach.js 가 하고, 여기서는 보여 주기와 누르기만 맡는다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { todayKey, shortDate, addDays, dowOf } from '../utils/date.js';
import { exById, updateSettings, getState, workout } from '../workout/state.js';
import { doneSessions, sessionDay } from '../workout/calc.js';
import { coach, reviewSession, gradeLabel, GOALS, MODES, PAINS, TRAINER } from '../analysis/coach.js';
import { praiseOf } from '../analysis/praise.js';
import { SOURCES } from '../analysis/evidence.js';
import { w as wU, toW, withUnit, exUnit, secText } from '../ui/format.js';
import { choose } from '../ui/sheet.js';
import { face, checkArt } from '../ui/trainer.js';

const ui = { mode: 'normal', modeDay: '', open: null, back: 0, goto: null }; // back: 몇 번 전 운동을 보는가 · goto: 들어올 때 열 구역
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

/** 운동 완료 화면의 한마디: 펜으로 체크해 주는 트레이너 + 크게 쓴 말(빨간 펜 밑줄) + 결과 표시 */
export function coachReview(st, s) {
  const r = reviewSession(st, s, { exLookup: exById, w: kg });
  const [big, more, mood] = r?.quote || ['끝까지 했습니다.', '다음에 또 봅시다.'];
  const n = { up: r?.ups.length || 0, down: r?.downs.length || 0, same: r?.same.length || 0 }, all = n.up + n.down + n.same;
  const say = n.up && n.down ? `<b class="up">${n.up}종목</b> 늘고 <b class="down">${n.down}종목</b> 줄었어요` : n.up ? `${n.up === all ? '' : `${all}종목 중 `}<b class="up">${n.up}종목</b> 늘었어요`
    : n.down ? `${n.down === all ? '' : `${all}종목 중 `}<b class="down">${n.down}종목</b> 줄었어요` : `<b>${n.same}종목</b> 그대로예요`;
  return `<section class="co-quote" aria-label="트레이너 ${TRAINER}의 한마디"><div class="co-q-t">
    <blockquote><strong><u>${esc(big.replace('안 ', '안\u00a0'))}</u></strong><p>${esc(more)}</p></blockquote>
    ${all ? `<div class="co-q-c"><small>지난번보다</small><p>${say}</p><span class="co-q-b" aria-hidden="true">${['up', 'same', 'down'].map(k => `<i class="${k}"></i>`.repeat(n[k])).join('')}</span></div>` : ''}</div><div class="co-q-a">${checkArt(mood === 'stern')}<p class="co-q-n">트레이너<b>${TRAINER}</b></p></div></section>`;
}

/** 마지막 운동이면 종목마다 다음번 목표, 지난 운동이면 없음 (목표는 늘 가장 최근 기록에서 나온다) */
const nextTargets = (st, s) => (doneSessions(st.sessions).at(-1)?.id === s.id ? current(st, modeNow()).nextOf : {});

/** 운동 완료 화면의 종목별 결과와 다음 목표 */
export function coachItems(st, s) {
  const items = reviewSession(st, s, { exLookup: exById, w: kg })?.items || [];
  if (!items.length) return '';
  const max = items.length > 6 ? 5 : 6, rest = items.length - max, nx = nextTargets(st, s);
  return `<section class="rs-items"><ul>${items.slice(0, max).map(x => `<li><div><b>${esc(x.name)}</b><em class="co-tag ${LEVEL[x.level][1]}">${LEVEL[x.level][0]}</em></div>
    <p><span>${x.before ? `${esc(x.before)} → ` : ''}<strong>${esc(x.now || `${x.sets}세트`)}</strong></span>${nx[x.exId] ? `<small>다음엔 <b>${esc(amount(nx[x.exId]))}</b></small>` : ''}</p></li>`).join('')}</ul>${rest > 0 ? `<p class="co-fin">외 ${rest}종목은 「자세히 보기」에 있어요.</p>` : ''}</section>`;
}

/** 운동 완료 화면의 Tip: 글 대신 짧은 값 두 개. 왼쪽은 다음 목표(횟수가 뚝 떨어진 날은 세트 사이 휴식), 오른쪽은 쉬게 할 부위 */
export function coachTip(st, s, parts = []) {
  const items = reviewSession(st, s, { exLookup: exById, w: kg })?.items || [], nx = nextTargets(st, s);
  const pick = lv => items.find(x => x.level === lv && nx[x.exId]), tired = items.find(x => / → .*쉬어요/.test(x.tip));
  const it = pick('down') || pick('pr') || pick('up') || pick('same') || pick('first');
  const goal = tired ? ['세트 사이 휴식', tired.tip.match(/([^ ]+(?: 30초)?)은 쉬어요/)[1], tired.name] : it ? ['다음 목표', amount(nx[it.exId]).split(' · ')[0], it.name] : null;
  const body = parts.filter(p => BODY_PARTS.includes(p)).slice(0, 2), until = addDays(sessionDay(s), 1);
  const rest = body.length ? ['쉬는 부위', body.join('·'), `${sessionDay(s) === todayKey() ? '내일' : `${shortDate(until)}(${dowOf(until)})`}까지`] : null;
  const tips = [goal, rest].filter(Boolean);
  if (!tips.length) return '';
  return `<section class="rs-tip" aria-label="상용이의 TIP"><h2>${face()}상용이의 TIP</h2><div>${tips.map(([k, v, sub]) => `<p><small>${esc(k)}</small><b>${esc(v)}</b><span>${esc(sub)}</span></p>`).join('')}</div></section>`;
}

/** 칭찬칸: 그날 가장 특별한 것 하나 (고르는 규칙은 analysis/praise.js) */
/** 칭찬 종류 → 아이콘 그림 (assets/coach/praise-*.webp) */
const PRAISE_ART = { pr: 'trophy', days: 'flag', tons: 'flag', step: 'flag', body: 'flag', kg: 'up', reps: 'up', all: 'up', grow: 'up', vol: 'barbell', sets: 'barbell', more: 'barbell', goal: 'target', month: 'target', run: 'flame', total: 'flame', back: 'helmet', new: 'helmet', even: 'shield', part: 'shield', off: 'moon' };
export function coachPraise(st, s, events, { pr, vol }) {
  const num = (v, exId) => withUnit(exUnit(exId), () => +toW(v));
  const fmt = { w: kg, num, unit: exUnit, pr, vol, up: (a, b, exId) => `+${Math.round((num(a, exId) - num(b, exId)) * 10) / 10}${exUnit(exId)}` };
  const p = praiseOf(st.sessions, s, { goal: st.settings.weeklyGoal || 3, body: st.body, events, fmt });
  if (!p) return '';
  return `<section class="rs-say${p.id === 'pr' ? ' gold' : ''}" aria-label="칭찬" data-kind="${p.id}"><span class="rs-ic"><img src="./assets/coach/praise-${PRAISE_ART[p.id] || 'trophy'}.webp" alt="" width="56" height="56"></span><div><small>${esc(p.tag)}</small><h2>${esc(p.what)}</h2></div><p><b>${esc(p.val)}</b>${p.sub ? `<span>${esc(p.sub)}</span>` : ''}</p></section>`;
}
const BODY_PARTS = ['가슴', '등', '하체', '어깨', '팔', '이두', '삼두', '복근'];

export { face };

/** 운동 완료 화면의 마지막 쪽: 오늘 운동이면 다음에 할 운동을 알려 준다 */
export function coachNext(st, s) {
  if (sessionDay(s) !== todayKey()) return '';
  const { verdict: v } = current(st, modeNow());
  return v.kind === 'done' ? says(v.title, v.say) : '';
}

// ---------- 쪽 ----------
// 위 칸막이(구역)를 누르면 그 구역 첫 쪽으로 간다. 지도 구역은 세 쪽(고칠 점·다음 목표·4주 계획), 오늘 구역은 두 쪽.
const PAGES = [['analysis', '운동 분석'], ['grades', '종합 평가'], ['guide', '개선 지도'], ['guide', '다음 목표'], ['guide', '4주 계획'], ['today', '오늘 준비'], ['today', '오늘 운동'], ['ask', '물어보기']];
const SECTIONS = { analysis: '분석', grades: '평가', guide: '지도', today: '오늘 운동', ask: '질문' };
const firstPage = sec => PAGES.findIndex(([s]) => s === sec);
const next = i => (i < PAGES.length - 1 ? `<button type="button" class="st-next" data-action="co-page" data-v="${i + 1}" aria-label="다음: ${PAGES[i + 1][1]}">${PAGES[i + 1][1]} ${icon('chevron')}</button>` : '');
const page = (i, body, more = true) => `<section class="st-page co-page co-p${i}" aria-label="${PAGES[i][1]}">${body}${more ? next(i) : ''}</section>`;
/** 트레이너가 말하는 칸. 왼쪽은 트레이너 그림 자리 */
const says = (title, lines = [], stern = false) => `<div class="co-hero">${face(stern)}<div class="co-say"><h2>${esc(title)}</h2>${lines.map(t => `<p>${esc(t)}</p>`).join('')}</div></div>`;

const LEVEL = { pr: ['최고 기록', 'pr'], up: ['늘었어요', 'up'], same: ['비슷해요', ''], down: ['내려갔어요', 'down'], first: ['첫 기록', 'new'], done: ['완료', ''] };
const MAX_ROWS = 6;

function pageAnalysis(c, st) {
  const list = doneSessions(st.sessions).filter(s => s.exercises?.length);
  if (!list.length) {
    return page(0, `${says('기록이 없습니다. 시작부터 합니다.', ['한 번 하고 오세요. 뭐가 부족한지 제가 바로 짚겠습니다.'])}
      <button type="button" class="co-go" data-action="co-page" data-v="${firstPage('today')}">첫 운동 보러 가기</button>`);
  }
  const back = Math.min(ui.back, list.length - 1), at = list.length - 1 - back, s = list[at];
  const r = reviewSession(st, s, { exLookup: exById, w: kg });
  const items = r?.items || [], sets = items.reduce((n, x) => n + x.sets, 0);
  const n = lv => items.filter(x => x.level === lv).length, better = n('pr') + n('up');
  const head = n('pr') ? `최고 기록 ${n('pr')}개. 이겁니다.` : n('down') > better ? '이래 가지고는 안 됩니다.' : better ? `${better}종목 늘었습니다. 더 갑니다.` : n('first') && n('first') >= items.length / 2 ? '시작했으면 끝을 봅니다.' : '제자리입니다. 더 나와야 합니다.';
  const step = (d, label, off) => `<button type="button" data-action="co-session" data-v="${back + d}" aria-label="${label}" ${off ? 'disabled' : ''}>${icon(d > 0 ? 'back' : 'chevron')}</button>`;
  return page(0, `${says(head, (r?.lines || []).map(l => (head.startsWith('이래') ? l.replace(' 이래 가지고는 안 됩니다.', '') : l)), r?.quote[2] === 'stern')}
    <div class="co-pick">${step(1, '이전 운동 보기', at === 0)}<p aria-live="polite"><b>${shortDate(sessionDay(s))} ${esc(s.name)}</b><small>${back ? `${back}번 전 운동` : '가장 최근 운동'} · ${items.length}종목 ${sets}세트</small></p>${step(-1, '다음 운동 보기', back === 0)}</div>
    <ul class="co-rows">${items.slice(0, MAX_ROWS).map(x => {
      const [t, cls] = LEVEL[x.level], nx = back ? null : c.nextOf[x.exId];
      return `<li><div><b>${esc(x.name)}</b><em class="co-tag ${cls}">${t}</em></div><strong>${x.before ? `<small>${esc(x.before)}</small> → ` : ''}${esc(x.now || `${x.sets}세트`)}</strong>${x.tip ? `<p class="fix">${esc(x.tip)}</p>` : ''}${nx ? `<p>다음엔 <b>${esc(amount(nx))}</b></p>` : ''}</li>`;
    }).join('')}</ul>
    ${items.length > MAX_ROWS ? `<p class="co-fin">나머지 ${items.length - MAX_ROWS}종목은 기록에서 볼 수 있어요.</p>` : ''}`);
}

const num = (x, v) => (x.exId ? kg(v, x.exId) : `${v}`);
const unit = x => (x.exId ? '' : x.unit);
function pageFix(c) {
  const { fixes, wins, state } = c;
  if (!state.ready) return page(2, says('세 번만 기록하세요.', ['그때부터 봐주는 거 없이 하나씩 고칩니다.']));
  const n = fixes.length;
  const title = n ? `${n}개, 반드시 고칩니다.` : state.since >= 10 ? '지금은 복귀가 먼저입니다.' : '고칠 게 없습니다. 더 올립니다.';
  return page(2, `${says(title, [n ? '운동할 때마다 다시 재겠습니다. 말 말고 숫자로 보여 주세요.' : state.since >= 10 ? '몇 번 더 하면 고칠 점을 새로 잡겠습니다.' : '인정합니다. 멈추지 말고 다음 목표로 갑니다.'])}
    ${n ? `<ol class="co-fixes">${fixes.map((x, i) => `<li><div><i>${i + 1}</i><b>${esc(x.title)}</b>${x.dir === 'up' ? '<em class="co-tag up">나아지는 중</em>' : x.dir === 'down' ? '<em class="co-tag down">더 신경 써요</em>' : ''}</div>
      <p>${esc(x.why)} <strong>${esc(x.how)}</strong></p>
      <div class="co-prog">${x.exId ? '' : `<span aria-hidden="true"><i style="width:${x.pct}%"></i></span>`}<small>${x.exId ? '추정 1RM ' : ''}${x.before != null ? `2주 전 ${num(x, x.before)} → ` : ''}<b>지금 ${num(x, x.now)}</b> → 목표 ${num(x, x.target)}${unit(x)}</small></div></li>`).join('')}</ol>` : ''}
    ${wins.length ? `<div class="co-wins"><b>${icon('check')} 2주 동안 나아진 것</b>${wins.map(x => `<p>${esc(x.label)}${x.exId ? ' 추정 1RM' : ''} <span>${num(x, x.before)} → ${num(x, x.now)}${unit(x)}</span></p>`).join('')}</div>` : ''}`);
}

const TAG = { up: ['무게 올리기', 'up'], rep: ['횟수 늘리기', 'rep'], hold: ['그대로', ''], down: ['무게 낮추기', 'down'], reset: ['정체 돌파', 'down'], deload: ['회복', 'down'], back: ['복귀', 'down'], new: ['처음', 'new'] };

function amount(it) {
  if (it.track === 'cardio') return `${it.reps || 20}분`;
  if (it.track === 'hold' || it.track === 'stretch') return `${it.reps || 30}초 · ${it.sets}세트`;
  const load = it.kg > 0 ? `${it.track === 'bw' ? '+' : it.track === 'assist' ? '보조 ' : ''}${kg(it.kg, it.exId)} × ` : '';
  return `${load}${it.reps}회 · ${it.sets}세트`;
}

function startButton(c, st) {
  if (st.active) return `<a href="#/training" class="co-go">${icon('play')} 하던 운동 이어하기</a>`;
  if (c.verdict.kind === 'done') return `<button type="button" class="co-go soft" data-action="co-page" data-v="${firstPage('today') + 1}">다음 운동 미리 보기</button>`;
  if (!c.plan.items.length) return `<a href="#/training" class="co-go">${icon('play')} 직접 골라서 운동하기</a>`;
  const n = `${c.plan.items.length}종목 · 약 ${c.plan.minutes}분`;
  return c.verdict.kind === 'rest'
    ? `<button type="button" class="co-go soft" data-action="co-start">그래도 운동할래요 <small>${n}</small></button>`
    : `<button type="button" class="co-go" data-action="co-start">${icon('play')} 이대로 시작하기 <small>${n}</small></button>`;
}

function pageToday(c, st) {
  const { verdict: v, state: s } = c;
  return page(5, `
    ${says(v.title, v.say)}
    <div class="co-ask"><b>운동 목표</b>
      <div class="co-chips"><button type="button" class="co-goal" data-action="co-goal" aria-label="운동 목표 바꾸기: 지금 ${GOALS[s.goal].ko}">${GOALS[s.goal].ko} ${icon('edit')}</button></div></div>
    ${v.kind === 'done' ? '' : `<div class="co-ask"><b>오늘 컨디션은 어때요?</b>
      <div class="co-chips" role="group" aria-label="오늘 컨디션">${Object.entries(MODES).map(([k, t]) => `<button type="button" data-action="co-mode" data-v="${k}" aria-pressed="${s.ask === k}">${t}</button>`).join('')}</div>
      <b>불편한 곳이 있나요?</b>
      <div class="co-chips" role="group" aria-label="불편한 곳">${Object.entries(PAINS).map(([k, t]) => `<button type="button" data-action="co-pain" data-v="${k}" aria-pressed="${s.pain.includes(k)}">${t}</button>`).join('')}</div></div>`}
    ${startButton(c, st)}`);
}

function pagePlan(c, st) {
  const p = c.plan;
  const when = c.state.doneToday ? '다음 운동' : '오늘 운동';
  return page(6, `
    <h2 class="co-h">${when} <em>${esc(p.name)}</em></h2>
    <p class="co-sub">${p.items.length ? `${p.sets}세트 · 약 ${p.minutes}분 · 세트마다 1~3회 남기고 멈추기` : '불편한 곳을 피하면 추천할 종목이 없어요. 오늘은 쉬거나 직접 골라 주세요.'}</p>
    <ol class="co-plan${p.items.length > 4 ? ' tight' : ''}">${p.items.map(it => {
      const [t, cls] = TAG[it.kind];
      return `<li><div><b>${esc(it.name)}</b><em class="co-tag ${cls}">${t}</em></div><strong>${esc(amount(it))}${it.rest ? `<small>휴식 ${secText(it.rest)}</small>` : ''}</strong><p>${esc(it.why)}${it.extra ? ` ${esc(it.extra)}` : ''}</p></li>`;
    }).join('')}</ol>
    ${p.cardio && p.items.length ? `<p class="co-fin">${icon('run')} ${esc(p.cardio.why)}</p>` : ''}
    ${p.skipped.length ? `<p class="co-fin">${icon('info')} 루틴에서 뺀 종목: ${esc(p.skipped.join(', '))}</p>` : ''}
    ${c.verdict.kind === 'done' ? '' : startButton(c, st)}`, false);
}

function pageGrades(c) {
  const { good, fix } = c.summary;
  return page(1, `
    ${good || fix ? `<div class="co-sum">${good ? `<p class="good"><small>가장 잘하는 것</small><b>${good.label}</b></p>` : ''}${fix ? `<p class="fix"><small>먼저 챙길 것</small><b>${fix.label}</b></p>` : ''}</div>` : ''}
    <ul class="co-grades">${c.grades.map(g => `<li class="${g.level}"><div><b>${g.label}</b><em>${gradeLabel(g.level)}</em></div><strong>${esc(g.value)}</strong><p>${esc(g.line)}</p></li>`).join('')}</ul>
    ${c.state.ready ? `<a href="#/report" class="st-link">연구 근거와 함께 자세히 보기 ${icon('chevron')}</a>` : ''}`, false);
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
  return page(7, `
    <h2 class="co-h">무엇이든 <em>궁금할 때</em></h2>
    <div class="co-qs">${c.qa.map(q => `<button type="button" data-action="co-q" data-v="${q.id}" aria-pressed="${q === open}">${esc(q.q)}</button>`).join('')}</div>
    <div class="co-ans" aria-live="polite">${open ? `<p class="me">${esc(open.q)}</p><div class="tr">${face()}<div>${open.a.map(t => `<p>${esc(t)}</p>`).join('')}
      ${open.sources.length ? `<div class="rp-src">${open.sources.map(id => `<a href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener">${esc(SOURCES[id].short)}</a>`).join('')}</div>` : ''}</div></div>`
      : `<div class="tr">${face()}<div><p>궁금한 거 누르세요. 기록 보고 바로 답합니다.</p></div></div>`}</div>
    <p class="co-note">일반적인 운동 안내예요. 통증이나 질환이 있으면 의료진과 먼저 상의하세요.</p>`);
}

/** 메뉴로 들어오면 분석부터, 홈의 오늘 운동 링크(?p=today)로 들어오면 그 구역부터 */
export function onEnter(params) {
  ui.back = 0;
  ui.goto = SECTIONS[params?.get('p')] ? params.get('p') : 'analysis';
}

export function render(root, st) {
  const c = current(st, modeNow());
  const keep = root.querySelector('.co .st-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="wp st st-fps co"><nav class="co-tabs" aria-label="트레이너 구역">${Object.entries(SECTIONS).map(([k, t]) => `<button type="button" data-action="co-page" data-v="${firstPage(k)}" data-sec="${k}">${t}</button>`).join('')}</nav>
    <div class="st-pages">${pageAnalysis(c, st)}${pageGrades(c)}${pageFix(c)}${pageTargets(c)}${pageRoad(c)}${pageToday(c, st)}${pagePlan(c, st)}${pageAsk(c)}</div>
    <nav class="st-dots" aria-label="트레이너 쪽">${PAGES.map(([, l], i) => `<button type="button" data-action="co-page" data-v="${i}" aria-label="${i + 1}쪽: ${l}" ${i ? '' : 'aria-current="true"'}><i></i></button>`).join('')}</nav></div>`;
  const box = root.querySelector('.st-pages');
  box.scrollTop = keep;
  if (ui.goto) {
    const el = box.children[firstPage(ui.goto)];
    ui.goto = null;
    if (el) { box.style.scrollBehavior = 'auto'; box.scrollTop = el.offsetTop - box.offsetTop; box.style.scrollBehavior = ''; }
  }
  const sync = () => {
    const y = box.scrollTop + box.clientHeight / 3;
    let cur = 0;
    [...box.children].forEach((p, i) => { if (p.offsetTop - box.offsetTop <= y) cur = i; });
    root.querySelectorAll('.st-dots button').forEach((b, i) => { if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    root.querySelectorAll('.co-tabs button').forEach(b => { if (b.dataset.sec === PAGES[cur][0]) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  box.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  sync();
}

function toPage(root, n) { // 멀리 있는 쪽은 바로 옮긴다: 쪽마다 멈추는 스크롤이라 부드럽게 가면 중간에 걸린다
  const box = root.querySelector('.st-pages'), el = box?.children[n];
  if (!el) return;
  const far = box ? Math.abs(el.offsetTop - box.offsetTop - box.scrollTop) > box.clientHeight * 1.6 : false;
  const behavior = far || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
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
    case 'co-session': ui.back = Math.max(0, +v); return true;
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
