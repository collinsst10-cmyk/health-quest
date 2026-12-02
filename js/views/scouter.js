import { esc, fmt } from '../utils/dom.js';
import { radar, bar } from '../ui/components.js';
import { pageHead } from './shared.js';

const BP_PARTS = [
  ['base', '기본'], ['level', '레벨'], ['strength', '근력(상위 3종목 1RM)'], ['volume', '28일 볼륨'],
  ['consistency', '수련일(28일)'], ['growth', '성장률'], ['stamina', '수련 시간(28일)'],
];

export function render(root, { game: g }) {
  const m = g.metrics;
  const maxPart = Math.max(...Object.values(g.bp.parts), 1);
  const avg = Math.round(g.stats.reduce((s, x) => s + x.value, 0) / g.stats.length);

  root.innerHTML = `
  ${pageHead('SCOUTER ANALYSIS', '능력치 분석', `<div class="head-stats"><span>종합 <b>${avg}</b></span><span>전투력 <b>${fmt(g.bp.total)}</b></span></div>`)}
  <div class="scouter-grid">
    <section class="panel scan radar-panel">
      <header class="panel-head"><span class="hud-label">ABILITY RADAR</span><span class="muted sm">최근 28일 기준</span></header>
      ${radar(g.stats)}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">STATS</span></header>
      <ul class="stat-bars">
        ${g.stats.map(s => `<li><span>${esc(s.label)}</span>${bar(s.value / 100, `stat-${s.id}`)}<b>${s.value}</b></li>`).join('')}
      </ul>
      <p class="note">능력치는 절대 수치뿐 아니라 <b>이전 28일 대비 나의 성장률</b>을 함께 반영한다. 중량이 낮아도 꾸준히 발전하면 오른다.</p>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">BATTLE POWER BREAKDOWN</span></header>
      <ul class="bp-parts">
        ${BP_PARTS.map(([k, label]) => `<li><span>${label}</span>${bar(g.bp.parts[k] / maxPart, 'bp')}<b>${fmt(g.bp.parts[k])}</b></li>`).join('')}
      </ul>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">GROWTH · 28일 vs 이전 28일</span></header>
      ${m.growthByExercise.length ? `<ul class="growth-list">
        ${m.growthByExercise.slice(0, 6).map(x => `<li><span>${esc(x.name)}</span><span class="muted">${x.prev.toFixed(1)} → <b>${x.now.toFixed(1)}</b>kg</span>
          <span class="chg ${x.change >= 0 ? 'up' : 'down'}">${x.change >= 0 ? '▲' : '▼'} ${(Math.abs(x.change) * 100).toFixed(1)}%</span></li>`).join('')}
      </ul>` : '<div class="empty">같은 종목을 4주 이상 기록하면 성장률이 측정된다.</div>'}
      <div class="mini-stats">
        <div><small>28일 볼륨</small><b>${fmt(m.volume28)}kg</b></div>
        <div><small>28일 세트</small><b>${m.sets28}</b></div>
        <div><small>평균 반복</small><b>${m.avgReps.toFixed(1)}회</b></div>
        <div><small>누적 볼륨</small><b>${fmt(m.allVolume)}kg</b></div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">RECENT PR</span><span class="muted sm">총 ${g.prs.length}회</span></header>
      ${g.prs.length ? `<ul class="pr-list">${g.prs.slice(-6).reverse().map(p => `<li><span>${esc(p.name)}</span><span class="muted">${p.date}</span><b>${p.value.toFixed(1)}${p.unit}</b></li>`).join('')}</ul>`
        : '<div class="empty">같은 종목에서 이전보다 높은 추정 1RM(또는 맨몸 반복수)을 기록하면 PR이 된다.</div>'}
    </section>
  </div>`;
}
