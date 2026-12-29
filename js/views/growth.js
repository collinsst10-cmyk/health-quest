// GROWTH — 신체 성장: 전면/후면 해부도에서 부위를 골라 최근 4주 세트와 주간 추이를 본다.
// 계산은 js/game/growth.js. 레벨·경험치는 쓰지 않는다 (사용자 요청 2026-12-29).
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { barChart } from '../ui/charts.js';
import { exById } from '../workout/state.js';
import { todayKey, daysBetween } from '../utils/date.js';
import { MUSCLE_BY_ID, musclesOn, muscleTrend } from '../game/growth.js';
import { growthOf, muscleCrop } from './game.js';

const ui = { side: 'front', muscle: 'chest', weeks: 4 };

export function onEnter(params) {
  const m = params.get('m');
  if (m && MUSCLE_BY_ID[m]) {
    ui.muscle = m;
    if (MUSCLE_BY_ID[m].side !== 'both') ui.side = MUSCLE_BY_ID[m].side;
  }
}

const lastText = last => {
  if (!last) return '아직 기록 없음';
  const d = daysBetween(last, todayKey());
  return d === 0 ? '오늘 운동' : d === 1 ? '어제 운동' : `${d}일 전 운동`;
};

const dayLabel = key => { const [, m, d] = key.split('-'); return `${+m}/${+d}`; };

export function render(root, st) {
  const g = growthOf(st);
  const list = musclesOn(ui.side);
  if (!list.some(m => m.id === ui.muscle)) ui.muscle = list[0].id;
  const sel = MUSCLE_BY_ID[ui.muscle];
  const ms = g.muscles[ui.muscle];
  const trend = muscleTrend(g.days, ui.muscle, todayKey(), ui.weeks);
  const rear = ui.side === 'back';
  const share = n => (g.max ? n / g.max * 100 : 0).toFixed(1); // 막대: 가장 많이 한 부위가 100%

  // 흰 바탕 디자인(.wp 팔레트 → body.pick-white) — 나의 현황·MY와 같은 카드·빨강 포인트 (workout.css 「신체 성장 gw-」)
  root.innerHTML = `<div class="wp gw growth-view" data-top-title="신체 성장">
    <header class="wp-head gw-head"><h1>신체 <em>성장</em></h1><p>최근 4주 동안 부위마다 몇 세트 했는지 보여 줘요</p></header>

    <div class="seg gseg" role="tablist" aria-label="전면 후면">
      <button type="button" role="tab" data-action="g-side" data-v="front" aria-selected="${!rear}">전면</button>
      <button type="button" role="tab" data-action="g-side" data-v="back" aria-selected="${rear}">후면</button>
    </div>

    <div class="growth-main">
      <figure class="anatomy">
        <img src="./assets/game/anatomy-${rear ? 'back' : 'front'}.webp" alt="${rear ? '후면' : '전면'} 근육 부위 그림" decoding="async">
        ${list.map(m => `<button type="button" class="hot ${m.id === ui.muscle ? 'on' : ''}" data-action="g-muscle" data-v="${m.id}"
          style="left:${m.label[0]}%;top:${m.label[1]}%;width:${m.label[2]}%;height:${m.label[3]}%" aria-pressed="${m.id === ui.muscle}" aria-label="${esc(m.ko)} ${g.muscles[m.id].sets}세트">
          <em>${g.muscles[m.id].sets}세트</em></button>
          <span class="hot-dot ${m.id === ui.muscle ? 'on' : ''}" style="left:${m.x}%;top:${m.y}%" aria-hidden="true"></span>`).join('')}
      </figure>

      <ul class="mlist">
        ${list.map(m => {
          const v = g.muscles[m.id];
          return `<li><button type="button" class="mrow ${m.id === ui.muscle ? 'on' : ''}" data-action="g-muscle" data-v="${m.id}" aria-pressed="${m.id === ui.muscle}">
            ${muscleCrop(m.id, { side: ui.side })}
            <span class="mrow-body"><span class="mrow-top"><b>${esc(m.ko)}</b><span class="mrow-lv">${v.sets}세트</span></span>
            <span class="xp-bar sm"><i style="--w:${share(v.sets)}%"></i></span></span>
          </button></li>`;
        }).join('')}
      </ul>
    </div>

    <section class="mdetail panel">
      <div class="md-head">
        ${muscleCrop(ui.muscle, { zoom: 2.6, side: ui.side })}
        <div class="md-info">
          <span class="md-name">${esc(sel.ko)}</span>
          <span class="md-xp">최근 4주</span>
          <b class="md-lv">${ms.sets}<i>세트</i></b>
          <span class="muted sm">${lastText(ms.last)}</span>
        </div>
      </div>

      <div class="md-trend">
        <div class="md-trend-head"><h3>주마다 한 세트</h3>
          <div class="seg sm" role="group" aria-label="기간">${[4, 8, 12].map(w => `<button type="button" data-action="g-weeks" data-v="${w}" aria-pressed="${ui.weeks === w}">${w}주</button>`).join('')}</div>
        </div>
        ${barChart(trend.map(w => ({ label: dayLabel(w.from), value: w.sets, key: w.from, title: `${dayLabel(w.from)}부터 한 주: ${w.sets}세트` })), { height: 160, selected: trend.at(-1).from, fmt: v => `${v}세트`, empty: '이 부위를 운동하면 그래프가 그려져요' })}
      </div>

      <div class="md-top">
        <h3>많이 한 운동</h3>
        ${ms.top.length ? `<ol>${ms.top.map(t => `<li><span>${esc(exById(t.exId)?.ko || '삭제된 종목')}</span><b>${t.sets}세트</b></li>`).join('')}</ol>`
          : `<p class="muted sm">최근 4주 기록이 없어요. <a class="link" href="#/home">운동 시작</a></p>`}
      </div>
    </section>

    <p class="muted sm growth-foot">${icon('analytics')} 볼륨·횟수 같은 자세한 통계는 <a class="link" href="#/analytics">운동분석</a>에서 볼 수 있어요</p>
  </div>`;
}

export function onAction(action, el) {
  if (action === 'g-side') { ui.side = el.dataset.v; return true; }
  if (action === 'g-muscle') { ui.muscle = el.dataset.v; return true; }
  if (action === 'g-weeks') { ui.weeks = +el.dataset.v; return true; }
  return false;
}
