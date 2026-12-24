// 분석 리포트 — 「나의 현황」에서 들어가는 전체 화면. 운동과학 연구를 근거로 한 결론(js/analysis)을 보여 준다.
// 숫자는 매번 기록에서 다시 계산하고, 결론마다 근거 논문 링크를 단다. 기록이 적으면 무엇이 쌓이면 열리는지만 안내한다.
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey } from '../utils/date.js';
import { exById } from '../workout/state.js';
import { analyze, SOURCES } from '../analysis/insights.js';
import { TRAINER } from '../analysis/coach.js';
import { w as wU } from '../ui/format.js';

const STATUS = { rising: ['up', '▲ 상승'], flat: ['flat', '■ 유지'], plateau: ['flat', '■ 정체'], fatigue: ['down', '▼ 하락'], falling: ['down', '▼ 하락'] };
const LEVEL = { warn: '확인 필요', info: '참고', good: '좋아요' };
const MAX = 24;
const x = v => Math.min(100, v / MAX * 100).toFixed(1);

/** 「나의 현황」 위쪽 카드: 이번 주 할 일 3개 + 리포트로 가는 길 */
export function reportCard(st) {
  const r = analyze(st, { today: todayKey(), exLookup: exById });
  const list = r.ready ? (r.actions.length ? r.actions : r.findings.filter(f => f.level === 'good').slice(0, 2)) : r.findings;
  return `<section class="st-card rp-card" aria-labelledby="rp-card">
    <h2 id="rp-card">${icon('analytics')} 이번 주 할 일 <small>운동과학 근거</small></h2>
    <ul class="rp-todo">${list.map(f => `<li class="${f.level}">${esc(f.title)}</li>`).join('')}</ul>
    <a href="#/coach?p=today" class="st-link co-link">${icon('bolt')} ${TRAINER} 트레이너에게 오늘 운동 추천받기 ${icon('chevron')}</a>
    <a href="#/report" class="st-link">근거와 함께 전체 분석 보기 ${icon('chevron')}</a>
  </section>`;
}

function volumeCard(r) {
  const vol = r.stats.volume.filter(v => v.avg4w > 0);
  if (!vol.length) return '';
  return `<section class="st-card" aria-labelledby="rp-vol">
    <h2 id="rp-vol">근육별 주간 세트 <small>최근 4주 평균</small></h2>
    <p class="rp-note">주동근 1세트, 보조근 0.5세트로 셉니다. 초록 띠는 근비대 연구에서 대부분의 효과가 나오는 주 10–20세트예요.</p>
    <ul class="rp-vol">${vol.map(v => `<li class="${v.zone}"><span>${esc(v.ko)}</span>
      <i><em style="left:${x(10)}%;width:${(x(20) - x(10)).toFixed(1)}%"></em><b style="width:${x(v.avg4w)}%"></b></i>
      <strong>${v.avg4w}</strong><small>주 ${v.freq4w}회</small></li>`).join('')}</ul>
  </section>`;
}

function liftCard(r) {
  const lifts = r.stats.lifts.filter(l => l.trend.status !== 'sparse');
  return `<section class="st-card" aria-labelledby="rp-lift">
    <h2 id="rp-lift">종목별 성장 <small>최근 8주 · 추정 1RM</small></h2>
    ${lifts.length ? `<ul class="rp-lifts">${lifts.map(l => {
      const [cls, label] = STATUS[l.trend.status];
      return `<li><span>${esc(l.name)}<small>${l.trend.n}회 · 마지막 갱신 ${l.trend.lastPrDay || '—'}</small></span><b>${wU(l.trend.level, 0)}</b><em class="rp-st ${cls}">${label} ${l.trend.pctWeek > 0 ? '+' : ''}${l.trend.pctWeek}%/주</em></li>`;
    }).join('')}</ul>` : '<p class="st-empty">같은 종목을 2주 넘게 4회 이상(10회 이하 반복) 기록하면 추세를 판정해요.</p>'}
  </section>`;
}

function findingCard(f) {
  return `<li class="rp-f ${f.level}">
    <div class="rp-fh"><span class="rp-lv">${LEVEL[f.level]}</span><small>${esc(f.area)}</small></div>
    <b>${esc(f.title)}</b>
    <p>${esc(f.body)}</p>
    ${f.sources.length ? `<div class="rp-src">${f.sources.map(id => `<a href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener">${esc(SOURCES[id].short)}</a>`).join('')}</div>` : ''}
  </li>`;
}

export function render(root, st) {
  const r = analyze(st, { today: todayKey(), exLookup: exById });
  const head = `<div class="wp-head st-head"><h1>분석 <em>리포트</em></h1><p>쌓인 운동 기록을 운동과학 연구 기준에 비춰 정리했어요. 연구의 평균값이라 참고용이에요.</p></div>`;
  if (!r.ready) {
    root.innerHTML = `<div class="wp st">${head}<section class="st-card"><p class="st-empty">${esc(r.findings[0].body)}</p>
      <a href="#/training" class="st-link">운동 시작하기 ${icon('chevron')}</a></section></div>`;
    return;
  }
  const c = r.stats.consistency;
  root.innerHTML = `<div class="wp st">${head}
    ${r.actions.length ? `<section class="st-card st-sum" aria-labelledby="rp-do"><h2 id="rp-do">${icon('bolt')} 이번 주 할 일</h2>
      <ul>${r.actions.map(a => `<li class="${a.level}">${esc(a.title)}</li>`).join('')}</ul></section>` : ''}
    <section class="st-card" aria-labelledby="rp-f"><h2 id="rp-f">결론과 근거 <small>운동한 날 ${c.trainingDays}일 · 최근 8주 주 ${c.avg}일</small></h2>
      <ul class="rp-fs">${r.findings.map(findingCard).join('')}</ul></section>
    ${volumeCard(r)}
    ${liftCard(r)}
    <p class="rp-foot">종목마다 마지막 세트에 RIR(남은 반복)을 적고, 주 2–3회 아침 체중을 적으면 정체·피로·체중 판정이 더 정확해져요.</p>
    <a href="#/status" class="st-link st-more">나의 현황으로 ${icon('chevron')}</a>
  </div>`;
}

export function onAction() { return false; }
