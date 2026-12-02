import { esc, fmt } from '../utils/dom.js';
import { bar, orb } from '../ui/components.js';
import { DAILY_XP_CAP, PER_DAY_LIMIT } from '../game/definitions.js';
import { pageHead } from './shared.js';
import { shortDate } from '../utils/date.js';

const questList = qs => `<ul class="quest-list">${qs.map(q => `
  <li class="quest ${q.done ? 'done' : ''}">
    <span class="q-icon">${q.done ? '✔' : q.icon}</span>
    <div class="q-body"><div class="q-name">${esc(q.name)} <small>${esc(q.desc)}</small></div>${bar(q.p, q.done ? 'done' : '')}</div>
    <span class="q-xp">${q.done ? 'CLEAR' : esc(q.text)}<small>+${q.xp} EXP</small></span>
  </li>`).join('')}</ul>`;

export function render(root, { game: g }) {
  const dbCount = g.dragonBalls.filter(b => b.date).length;
  const c = g.counters;
  const milestones = [
    { name: '누적 수련일', cur: c.workouts, goals: [10, 50, 100, 200], unit: '일' },
    { name: '개인 기록 갱신', cur: c.prs, goals: [1, 10, 30, 100], unit: '회' },
    { name: '최장 연속 활동', cur: c.maxStreak, goals: [7, 30, 100], unit: '일' },
    { name: '누적 볼륨', cur: Math.round(c.volume), goals: [10000, 100000, 500000], unit: 'kg' },
  ].map(x => ({ ...x, goal: x.goals.find(v => v > x.cur) ?? x.goals.at(-1) }));

  root.innerHTML = `
  ${pageHead('QUEST BOARD', '퀘스트', `<div class="head-stats"><span>오늘 <b>${g.todayXp.earned}</b>/${DAILY_XP_CAP} EXP</span></div>`)}

  <section class="panel db-panel scan">
    <header class="panel-head"><span class="hud-label">DRAGON BALL RADAR · ${dbCount}/7</span><span class="muted sm">미션을 달성해 7개를 모으자</span></header>
    <div class="db-grid">
      ${g.dragonBalls.map(b => `<div class="db-item ${b.date ? 'got' : ''}">
        ${orb(b.star, !!b.date)}
        <div class="db-name">${esc(b.name)}</div>
        <div class="db-desc">${b.date ? `획득 ${shortDate(b.date)}` : esc(b.desc)}</div>
      </div>`).join('')}
    </div>
  </section>

  <div class="quest-grid">
    <section class="panel">
      <header class="panel-head"><span class="hud-label">DAILY · 매일 0시 초기화</span><span class="muted sm">${g.quests.daily.filter(q => q.done).length}/${g.quests.daily.length}</span></header>
      ${questList(g.quests.daily)}
      <div class="cap-row"><span>일일 EXP 한도</span>${bar(g.todayXp.earned / DAILY_XP_CAP, 'cap')}<span class="num">${g.todayXp.earned}<small>/${DAILY_XP_CAP}</small></span></div>
      ${g.todayXp.capped ? '<p class="note warn">오늘은 EXP 한도에 도달했다. 충분히 쉬는 것도 수련이다.</p>' : ''}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">WEEKLY · 월요일 초기화</span><span class="muted sm">${g.quests.weekly.filter(q => q.done).length}/${g.quests.weekly.length}</span></header>
      ${questList(g.quests.weekly)}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">MONTHLY</span><span class="muted sm">${g.quests.monthly.filter(q => q.done).length}/${g.quests.monthly.length}</span></header>
      ${questList(g.quests.monthly)}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">MILESTONE · 누적 도전</span></header>
      <ul class="quest-list">${milestones.map(x => `
        <li class="quest ${x.cur >= x.goal ? 'done' : ''}"><span class="q-icon">🎯</span>
          <div class="q-body"><div class="q-name">${x.name} <small>다음 목표 ${fmt(x.goal)}${x.unit}</small></div>${bar(x.cur / x.goal)}</div>
          <span class="q-xp">${fmt(x.cur)}<small>/${fmt(x.goal)}${x.unit}</small></span></li>`).join('')}
      </ul>
    </section>
  </div>

  <details class="panel rules">
    <summary><span class="hud-label">EXP · 전투력 산정 규칙</span></summary>
    <ul>
      <li>운동 EXP = 15 + 운동시간(최대 90분)×0.5×강도 + 세트수(최대 20)×2. 하루 상위 ${PER_DAY_LIMIT.workout}회만 인정.</li>
      <li>같은 날 종목·시간·세트가 완전히 같은 기록은 중복으로 보고 EXP·전투력에 반영하지 않는다.</li>
      <li>식단 5(하루 ${PER_DAY_LIMIT.meal}회) · 물 컵당 2(하루 8컵) · 수면 7시간 이상 15 · 체중 5 · 컨디션 3 (각 하루 1회).</li>
      <li>하루 EXP(기록 + 일일 퀘스트)는 최대 ${DAILY_XP_CAP}. 주간·월간 퀘스트 보상은 달성한 날 별도로 지급된다.</li>
      <li>휴식일에도 수면·수분 회복 미션과 「계획된 휴식」 주간 퀘스트로 EXP를 얻을 수 있다.</li>
      <li>전투력 = 기본 1,000 + 레벨×200 + 상위 3종목 추정 1RM 합×6 + √(28일 볼륨)×12 + 수련일(최대 20일)×150 + 성장률×4,000 + 수련 시간(최대 1,500분).</li>
    </ul>
  </details>`;
}
