// ANALYTICS — 기간별 통계, 종목별 성장, 부위별 운동량, 신체 변화. 실제 기록이 없으면 빈 상태만 보여준다.
import { musclePicker } from '../ui/muscleMap.js';
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet } from '../ui/sheet.js';
import { records, exById, body as B } from '../workout/state.js';
import { periodStats, doneSessions, exerciseSeries, buckets, change, byDate, lastTrainedByPart } from '../workout/calc.js';
import { addDays, todayKey, parseKey, daysBetween } from '../utils/date.js';
import { dur, vol, w, delta, deltaAbs, PART_COLORS, toW, unit, secText, dist, big } from '../ui/format.js';
import { barChart, lineChart, heatmap } from '../ui/charts.js';
import { sessionRow, prLabel } from './shared.js';
import { PARTS } from '../data/exerciseDb.js';

const PERIODS = [['week', '7일'], ['month', '월간'], ['3m', '3개월'], ['6m', '6개월'], ['year', '연간'], ['all', '전체'], ['custom', '기간 지정']];
const ui = { period: 'month', from: addDays(todayKey(), -29), to: todayKey(), bar: 'sessions', bucket: null, ex: null, exMetric: 'e1rm', exPoint: null, part: null, bodyMetric: 'weight' };

function range(st) {
  const today = todayKey();
  const first = doneSessions(st.sessions)[0]?.date || today;
  switch (ui.period) {
    case 'week': return [addDays(today, -6), today]; // 최근 7일
    case 'month': return [`${today.slice(0, 7)}-01`, today];
    case '3m': return [addDays(today, -89), today];
    case '6m': return [addDays(today, -181), today];
    case 'year': return [addDays(today, -364), today];
    case 'all': return [first < today ? first : addDays(today, -29), today];
    default: return ui.from <= ui.to ? [ui.from, ui.to] : [ui.to, ui.from];
  }
}

const unitFor = (from, to) => { const n = daysBetween(from, to) + 1; return n <= 31 ? 'day' : n <= 200 ? 'week' : 'month'; };
const bucketLabel = (b, u) => { const d = parseKey(b.from); return u === 'month' ? `${d.getMonth() + 1}월` : `${d.getMonth() + 1}/${d.getDate()}`; };

const BAR_METRICS = {
  sessions: { label: '횟수', get: s => s.sessions, fmt: v => `${v}회` },
  time: { label: '시간', get: s => s.totalSec / 60, fmt: v => dur(v * 60) },
  sets: { label: '세트', get: s => s.sets, fmt: v => `${v}세트` },
  volume: { label: '볼륨', get: s => toW(s.volume), fmt: v => `${big(v)}${unit()}` },
};

function statsBlock(st, from, to) {
  const len = daysBetween(from, to) + 1;
  const cur = periodStats(st.sessions, from, to, st.settings.weeklyGoal);
  const prev = periodStats(st.sessions, addDays(from, -len), addDays(from, -1), st.settings.weeklyGoal);
  const k = (label, value, d) => `<div class="kpi"><small>${label}</small><b>${value}</b>${d}</div>`;
  return { cur, html: `<section class="panel">
    <div class="kpi-grid">
      ${k('운동 횟수', `${cur.sessions}<i>회</i>`, delta(change(cur.sessions, prev.sessions)))}
      ${k('누적 시간', dur(cur.totalSec), delta(change(cur.totalSec, prev.totalSec)))}
      ${k('평균 시간', dur(cur.avgSec), delta(change(cur.avgSec, prev.avgSec)))}
      ${k('완료 세트', `${cur.sets}<i>세트</i>`, delta(change(cur.sets, prev.sets)))}
      ${k('총 볼륨', vol(cur.volume), delta(change(cur.volume, prev.volume)))}
      ${k('주간 목표 달성', cur.goalRate == null ? '—' : `${Math.round(cur.goalRate * 100)}<i>%</i>`, prev.goalRate == null || cur.goalRate == null ? delta(null) : deltaAbs((cur.goalRate - prev.goalRate) * 100, v => `${Math.round(v)}%p`))}
    </div>
    <div class="muted sm">이전 ${len}일(${prev.sessions}회) 대비 · 주간 목표 ${st.settings.weeklyGoal}일</div>
  </section>` };
}

function trendBlock(st, from, to) {
  const u = unitFor(from, to);
  const bs = buckets(from, to, u);
  const m = BAR_METRICS[ui.bar];
  const items = bs.map(b => { const s = periodStats(st.sessions, b.from, b.to); return { key: b.from, label: bucketLabel(b, u), value: Math.round(m.get(s) * 10) / 10, stat: s, b }; });
  const sel = items.find(i => i.key === ui.bucket);
  return `<section class="panel">
    <h2 class="block-title">추이 <span class="muted sm">${u === 'day' ? '일별' : u === 'week' ? '주별' : '월별'}</span>
      <div class="seg sm-seg">${Object.entries(BAR_METRICS).map(([key, x]) => `<button type="button" class="${ui.bar === key ? 'active' : ''}" data-action="bar" data-v="${key}">${x.label}</button>`).join('')}</div></h2>
    <div class="chart-wrap">${barChart(items, { fmt: m.fmt, selected: ui.bucket, action: 'bucket', empty: '이 기간에 완료한 운동이 없습니다' })}</div>
    ${sel ? `<div class="drill">
      <div class="drill-head"><b>${sel.b.from === sel.b.to ? sel.b.from : `${sel.b.from} ~ ${sel.b.to}`}</b><span>${sel.stat.sessions}회 · ${dur(sel.stat.totalSec)} · ${sel.stat.sets}세트 · ${vol(sel.stat.volume)}</span></div>
      <div class="list-plain">${sel.stat.list.length ? [...sel.stat.list].reverse().map(s => sessionRow(s, { href: `#/history?id=${encodeURIComponent(s.id)}` })).join('') : '<div class="empty">기록 없음</div>'}</div>
    </div>` : '<div class="muted sm">막대를 누르면 해당 기간의 기록을 볼 수 있습니다</div>'}
  </section>`;
}

function heatBlock(st, from, to) {
  const hmFrom = daysBetween(from, to) < 120 ? addDays(to, -181) : from;
  return `<section class="panel">
    <h2 class="block-title">운동 캘린더 <span class="muted sm">세트 수 기준</span></h2>
    <div class="chart-wrap scroll">${heatmap(byDate(st.sessions), hmFrom, to, { action: 'day' })}</div>
  </section>`;
}

function exerciseBlock(st, from, to) {
  const freq = {};
  doneSessions(st.sessions).forEach(s => s.exercises.forEach(we => { freq[we.exId] = (freq[we.exId] || 0) + 1; }));
  const ids = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  if (!ids.length) return `<section class="panel"><h2 class="block-title">종목별 성장</h2><div class="empty">완료한 운동 기록이 쌓이면 종목별 변화가 표시됩니다</div></section>`;
  if (!ui.ex || !ids.includes(ui.ex)) ui.ex = ids[0];
  const ex = exById(ui.ex);
  const name = ex?.ko || st.sessions.flatMap(s => s.exercises).find(x => x.exId === ui.ex)?.name || ui.ex;
  const track = ex?.track || st.sessions.flatMap(s => s.exercises).find(x => x.exId === ui.ex)?.track || 'wr';
  const all = exerciseSeries(st.sessions, ui.ex);
  const series = all.filter(p => p.date >= from && p.date <= to);
  const metrics = track === 'wr' ? [['e1rm', '추정 1RM'], ['kg', '최고 중량'], ['volume', '볼륨'], ['reps', '최대 반복']]
    : ['bw', 'assist', 'reps'].includes(track) ? [['reps', '최대 반복'], ['sets', '세트']]
    : track === 'cardio' ? [['km', '거리'], ['sec', '시간']]
    : [['sec', '시간']];
  if (!metrics.some(([k]) => k === ui.exMetric)) ui.exMetric = metrics[0][0];
  const fmt = v => (['e1rm', 'kg', 'volume'].includes(ui.exMetric) ? w(v, 0) : ui.exMetric === 'sec' ? secText(Math.round(v)) : ui.exMetric === 'km' ? dist(v) : `${Math.round(v)}`);
  const prEvents = records().events.filter(e => e.exId === ui.ex);
  const prSessions = new Set(prEvents.map(e => e.sessionId));
  const pts = series.map(p => ({ x: p.date, y: ['e1rm', 'kg', 'volume'].includes(ui.exMetric) ? toW(p[ui.exMetric]) : p[ui.exMetric], key: p.sessionId, pr: prSessions.has(p.sessionId) }));
  const best = records().best.get(ui.ex) || {};
  const first = series[0], last = series[series.length - 1];
  const selP = series.find(p => p.sessionId === ui.exPoint);
  const selS = selP && st.sessions.find(s => s.id === selP.sessionId);
  return `<section class="panel ex-growth">
    <h2 class="block-title">종목별 성장</h2>
    <div class="filter-row">
      <select class="input" data-a="ex" data-change="a" aria-label="종목 선택">${ids.map(id => `<option value="${esc(id)}" ${id === ui.ex ? 'selected' : ''}>${esc(exById(id)?.ko || st.sessions.flatMap(s => s.exercises).find(x => x.exId === id)?.name || id)} (${freq[id]})</option>`).join('')}</select>
      <div class="seg sm-seg">${metrics.map(([k, l]) => `<button type="button" class="${ui.exMetric === k ? 'active' : ''}" data-action="ex-metric" data-v="${k}">${l}</button>`).join('')}</div>
    </div>
    <div class="kv-grid four">
      ${track === 'wr' ? `<div><small>추정 1RM</small><b>${best.e1rm ? w(best.e1rm) : '—'}</b></div><div><small>최고 중량</small><b>${best.kg ? w(best.kg) : '—'}</b></div>` : ''}
      ${['bw', 'assist', 'reps'].includes(track) ? `<div><small>최대 반복</small><b>${best.reps ? `${best.reps}회` : '—'}</b></div>` : ''}
      ${track === 'cardio' ? `<div><small>최장 거리</small><b>${best.km ? dist(best.km) : '—'}</b></div>` : ''}
      ${track === 'hold' || track === 'stretch' ? `<div><small>최장 시간</small><b>${best.sec ? secText(best.sec) : '—'}</b></div>` : ''}
      <div><small>기간 내 기록</small><b>${series.length}회</b></div>
      ${track === 'wr' ? `<div><small>볼륨 변화</small><b>${first && last && series.length > 1 ? delta(change(last.volume, first.volume)) : '—'}</b></div>` : ''}
    </div>
    <div class="chart-wrap">${lineChart(pts, { fmt: v => `${Math.round(v * 10) / 10}`, action: 'ex-point', selected: ui.exPoint, empty: all.length >= 2 ? '이 기간의 기록이 2회 미만입니다. 기간을 넓혀 보세요' : '같은 종목을 2회 이상 기록하면 그래프가 그려집니다' })}</div>
    ${selP ? `<div class="drill"><div class="drill-head"><b>${selP.date}</b><span>${fmt(selP[ui.exMetric])}</span></div>${selS ? sessionRow(selS, { href: `#/history?id=${encodeURIComponent(selS.id)}` }) : ''}</div>` : ''}
    <h3 class="sub-title">최고 기록 달성 이력</h3>
    ${prEvents.length ? `<ul class="pr-mini">${prEvents.slice(-8).reverse().map(e => `<li><span class="pr-badge sm">PR</span><b>${prLabel(e.kind)}</b><span>${e.kind === 'reps' ? `${e.value}회` : e.kind === 'sec' ? secText(e.value) : e.kind === 'km' ? dist(e.value) : w(e.value)}</span><small>${e.date}</small></li>`).join('')}</ul>` : '<div class="empty">아직 갱신한 기록이 없습니다 (첫 기록은 기준값)</div>'}
  </section>`;
}

function partBlock(st, cur) {
  const total = Object.values(cur.partSets).reduce((a, b) => a + b, 0);
  const last = lastTrainedByPart(st.sessions);
  const today = todayKey();
  const rows = PARTS.map(p => ({ p, sets: cur.partSets[p] || 0, days: cur.partDays[p] || 0, share: total ? (cur.partSets[p] || 0) / total : 0, last: last[p] }));
  const top = [...rows].sort((a, b) => b.share - a.share)[0];
  const stale = rows.filter(r => r.p !== '전신' && (!r.last || daysBetween(r.last, today) > 14));
  const maxSets = Math.max(1, ...rows.map(r => r.sets));
  return `<section class="panel part-panel">
    <h2 class="block-title">부위별 운동량</h2>
    ${total ? `<div class="part-grid">
      <div class="bodymap-wrap">${musclePicker({ rear: !!ui.rear, parts: ui.part ? [ui.part] : [], counts: cur.partSets })}</div>
      <table class="ptable"><thead><tr><th>부위</th><th>세트</th><th>빈도</th><th>비중</th><th>최근</th></tr></thead><tbody>
        ${rows.map(r => `<tr class="${r.p === ui.part ? 'sel' : ''}" data-action="part" data-v="${r.p}"><td><i class="pdot" style="--c:${PART_COLORS[r.p]}"></i>${r.p}</td><td><span class="mini-bar"><i style="--w:${(r.sets / maxSets) * 100}%;--c:${PART_COLORS[r.p]}"></i></span>${r.sets}</td><td>${r.days}일</td><td>${Math.round(r.share * 100)}%</td><td class="muted">${!r.last ? '—' : daysBetween(r.last, today) === 0 ? '오늘' : `${daysBetween(r.last, today)}일 전`}</td></tr>`).join('')}
      </tbody></table>
    </div>
    <div class="insights">
      ${top.share > 0.4 ? `<div class="insight warn">${icon('analytics')} <b>${top.p}</b> 비중이 ${Math.round(top.share * 100)}%로 높습니다</div>` : `<div class="insight ok">${icon('check')} 부위별 운동량이 고르게 분포되어 있습니다</div>`}
      ${stale.length ? `<div class="insight">${icon('clock')} 2주 이상 운동하지 않은 부위: <b>${stale.map(r => r.p).join(', ')}</b></div>` : ''}
    </div>` : '<div class="empty">이 기간에 완료한 세트가 없습니다</div>'}
  </section>`;
}

const BODY_METRICS = [['weight', '체중', 'kg'], ['muscle', '골격근량', 'kg'], ['fatKg', '체지방량', 'kg'], ['fatPct', '체지방률', '%'], ['waist', '허리', 'cm'], ['chest', '가슴', 'cm'], ['arm', '팔', 'cm'], ['thigh', '허벅지', 'cm']];

function bodyBlock(st) {
  const m = BODY_METRICS.find(x => x[0] === ui.bodyMetric);
  const pts = st.body.filter(b => b[m[0]] > 0).map(b => ({ x: b.date, y: b[m[0]] }));
  const lastV = pts[pts.length - 1], firstV = pts[0];
  return `<section class="panel body-panel">
    <h2 class="block-title">신체 변화 <span class="lock-note">${icon('lock')} 기본 비공개</span></h2>
    <a href="#/body" class="body-link">${icon('body')} 몸 기록에서 진행 사진 · 치수 보기 ${icon('chevron')}</a>
    <div class="chips scroll-x">${BODY_METRICS.map(([k, l]) => `<button type="button" class="chip sm ${ui.bodyMetric === k ? 'active' : ''}" data-action="body-metric" data-v="${k}">${l}</button>`).join('')}</div>
    ${pts.length ? `<div class="body-now"><b>${lastV.y}<small>${m[2]}</small></b>${pts.length > 1 ? deltaAbs(lastV.y - firstV.y, v => `${Math.round(v * 10) / 10}${m[2]}`) : ''}<span class="muted sm">${lastV.x} 측정</span></div>` : ''}
    <div class="chart-wrap">${lineChart(pts, { fmt: v => `${Math.round(v * 10) / 10}`, empty: pts.length ? '2회 이상 측정하면 그래프가 그려집니다' : `${m[1]} 측정 기록이 없습니다` })}</div>
    <details class="body-form-wrap" ${st.body.length ? '' : 'open'}>
      <summary>${icon('plus')} 측정값 기록</summary>
      <form class="body-form" data-form="body">
        <label class="field">날짜<input class="input" type="date" name="date" value="${todayKey()}" max="${todayKey()}"></label>
        ${BODY_METRICS.map(([k, l, u]) => `<label class="field">${l} (${u})<input class="input num" type="number" inputmode="decimal" step="0.1" min="0" name="${k}"></label>`).join('')}
        <button class="btn primary wide">저장</button>
      </form>
    </details>
    ${st.body.length ? `<ul class="body-list">${[...st.body].reverse().slice(0, 6).map(b => `<li><b>${b.date}</b><span>${BODY_METRICS.filter(([k]) => b[k]).map(([k, l, u]) => `${l} ${b[k]}${u}`).join(' · ')}</span><button type="button" class="icon-btn sm" data-action="body-del" data-id="${b.id}" aria-label="측정 기록 삭제">${icon('x')}</button></li>`).join('')}</ul>` : ''}
  </section>`;
}

export function onEnter(params) {
  const ex = params.get('ex');
  if (ex) ui.ex = ex;
}

export function render(root, st) {
  const [from, to] = range(st);
  const { cur, html } = statsBlock(st, from, to);
  // 흰 바탕 디자인(.wp 팔레트 → body.pick-white) — 나의 현황·MY와 같은 카드·빨강 포인트 (workout.css 「운동분석 an-」)
  root.innerHTML = `<div class="wp an" data-top-title="운동분석">
  <div class="wp-head an-head"><h1>운동 <em>분석</em></h1></div>
  <div class="an-period">
    <div class="period-bar">
      <div class="seg period-seg">${PERIODS.map(([k, l]) => `<button type="button" class="${ui.period === k ? 'active' : ''}" data-action="period" data-v="${k}">${l}</button>`).join('')}</div>
      ${ui.period === 'custom' ? `<div class="custom-range"><input class="input sm" type="date" data-a="from" data-change="a" value="${ui.from}" max="${todayKey()}"><span>~</span><input class="input sm" type="date" data-a="to" data-change="a" value="${ui.to}" max="${todayKey()}"></div>` : `<span class="muted sm">${from} ~ ${to}</span>`}
    </div>
  </div>
  <div class="analytics-grid">
    <div class="a-full">${html}</div>
    <div class="a-main">${trendBlock(st, from, to)}${exerciseBlock(st, from, to)}</div>
    <div class="a-side">${partBlock(st, cur)}${heatBlock(st, from, to)}${bodyBlock(st)}</div>
  </div></div>`;
}

export function onAction(action, el) {
  const v = el.dataset.v;
  switch (action) {
    case 'period': ui.period = v; ui.bucket = null; ui.exPoint = null; return true;
    case 'bar': ui.bar = v; return true;
    case 'bucket': ui.bucket = ui.bucket === v ? null : v; return true;
    case 'ex-metric': ui.exMetric = v; return true;
    case 'ex-point': ui.exPoint = ui.exPoint === v ? null : v; return true;
    case 'muscle-side': ui.rear = v === 'rear'; return true;
    case 'muscle-part':
    case 'part': ui.part = ui.part === v ? null : v; return true;
    case 'day': location.hash = `#/history?date=${v}`; return false;
    case 'body-metric': ui.bodyMetric = v; return true;
    case 'body-del':
      confirmSheet('측정 기록 삭제', '이 측정 기록을 삭제할까요?', { ok: '삭제', danger: true }).then(ok => { if (ok) B.remove(el.dataset.id); });
      return false;
    default: return false;
  }
}

export function onInput(el) {
  const a = el.dataset.a;
  if (a === 'ex') { ui.ex = el.value; ui.exPoint = null; return; }
  if (a === 'from' && el.value) ui.from = el.value;
  if (a === 'to' && el.value) ui.to = el.value;
}

export function onChange() { return true; }

export function onSubmit(form) {
  if (form.dataset.form !== 'body') return false;
  const data = Object.fromEntries(new FormData(form));
  const r = B.add(data);
  if (!r) { toast('측정값을 하나 이상 입력하세요', 'warn'); return false; }
  toast('측정값을 저장했습니다');
  return false;
}
