// 나의 현황 — 하단 메뉴 가운데 둥근 버튼.
// 저장된 운동 기록과 인바디(신체 측정) 기록만으로 최근 상태를 분석해 결론 몇 줄로 보여 준다.
// 기록이 없으면 지어낸 숫자 없이 빈 상태만 보여 준다. 모든 수치는 매번 기록에서 다시 계산한다.
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, addDays, daysBetween, shortDate } from '../utils/date.js';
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
const weekLabel = w => { const [fm, fd] = shortDate(w.from).split('/'); const [tm, td] = shortDate(w.to).split('/'); return fm === tm ? `${fm}/${fd}–${td}` : `${fm}/${fd}–${tm}/${td}`; };
const fmtMin = sec => (sec >= 3600 ? `${r1(sec / 3600)}시간` : `${Math.round(sec / 60)}분`);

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

export function render(root, st) {
  const a = analyze(st);
  const head = `<div class="wp-head st-head"><h1>나의 <em>현황</em></h1><p>최근 ${WEEKS}주 운동 기록과 인바디 기록으로 분석했어요.</p></div>`;
  if (!a.done.length && !a.bLast) {
    root.innerHTML = `<div class="wp st">${head}
      <section class="st-card st-zero"><p>아직 분석할 기록이 없어요.<br>운동을 기록하거나 인바디 결과를 넣으면 여기서 내 상태를 정리해 드려요.</p>
        <a href="#/training" class="st-go">운동 시작하기 ${icon('chevron')}</a>
        <a href="#/body" class="st-link">인바디 기록하기 ${icon('chevron')}</a></section></div>`;
    return;
  }
  const maxSets = Math.max(1, ...a.parts.map(p => p.sets));
  const maxDays = Math.max(a.goal, ...a.weeks.map(w => w.days));
  root.innerHTML = `<div class="wp st">${head}
    <section class="st-card st-sum" aria-labelledby="st-sum">
      <h2 id="st-sum">${icon('bolt')} 한눈에 보는 결론</h2>
      ${a.notes.length ? `<ul>${a.notes.slice(0, 5).map(n => `<li class="${n.tone}">${n.text}</li>`).join('')}</ul>` : '<p class="st-empty">기록이 조금 더 쌓이면 결론을 정리해 드려요.</p>'}
    </section>

    ${reportCard(st)}

    <section class="st-card" aria-labelledby="st-cons">
      <h2 id="st-cons">꾸준함</h2>
      <p class="st-sub">주 ${a.goal}회 목표 · ${a.since == null ? '' : a.since === 0 ? '오늘 운동함' : `마지막 운동 ${a.since}일 전`}</p>
      <div class="st-weeks">${a.weeks.map(w => `<div class="${w.days >= a.goal ? 'ok' : ''} ${w.current ? 'now' : ''} ${w.pre ? 'pre' : ''}">
        <i style="--h:${(w.days / maxDays * 100).toFixed(0)}%"></i><b>${w.pre ? '–' : w.days}</b><small>${w.current ? '최근 7일' : w.pre ? '시작 전' : weekLabel(w)}</small></div>`).join('')}
        <span class="st-goal" style="--g:${(a.goal / maxDays * 100).toFixed(0)}%" aria-hidden="true"></span></div>
    </section>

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

    <section class="st-card" aria-labelledby="st-str">
      <h2 id="st-str">근력 변화 <small>최근 8주 · 추정 1RM</small></h2>
      ${a.lifts.length ? `<ul class="st-lifts">${a.lifts.map(l => `<li><span>${esc(l.name)}<small>${l.n}회 기록</small></span><b>${wU(l.last, 0)}</b><em class="st-d ${l.diff > 0 ? 'up' : l.diff < 0 ? 'down' : ''}">${l.diff > 0 ? '+' : l.diff < 0 ? '−' : '±'}${wU(Math.abs(l.diff))}</em></li>`).join('')}</ul>`
        : '<p class="st-empty">같은 무게 운동을 두 번 이상 기록하면 근력 변화를 보여 드려요.</p>'}
    </section>

    ${bodyCard(a)}
    <a href="#/analytics" class="st-link st-more">기간별 자세한 운동 분석 ${icon('chevron')}</a>
    <a href="#/growth" class="st-link st-more">신체 성장 · 레벨 ${icon('chevron')}</a>
  </div>`;
}

export function onAction() { return false; }
