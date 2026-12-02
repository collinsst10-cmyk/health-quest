import { esc, fmt } from '../utils/dom.js';
import { addDays, DOW, parseKey } from '../utils/date.js';
import { bar, orb, fighter, gauge, icon, countUp } from '../ui/components.js';

function greeting(name) {
  const h = new Date().getHours();
  if (h < 6) return `${name}, 늦은 밤이다. 휴식도 수련이다.`;
  if (h < 12) return `${name}, 오늘의 수련을 시작하자.`;
  if (h < 18) return `${name}, 전투력을 끌어올릴 시간이다.`;
  return `${name}, 오늘의 기록으로 마무리하자.`;
}

export function render(root, { game: g, profile }) {
  const bp = g.bp.total;
  const delta = bp - g.bpWeekAgo;
  const t = g.tier;
  const s = g.todayDay.summary;
  const trainedToday = s.workouts > 0;

  // 이번 주 월~일
  const ws = g.week.start;
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(ws, i);
    const day = g.days.find(d => d.date === date);
    return { date, dow: DOW[parseKey(date).getDay()], trained: day?.summary.workouts > 0, rest: day && !day.summary.workouts && day.recovered, future: date > g.today, today: date === g.today };
  });

  const dbCount = g.dragonBalls.filter(b => b.date).length;
  const recent = g.recentAchievements[0];
  const dailyDone = g.quests.daily.filter(q => q.done).length;

  root.innerHTML = `
  <div class="home-grid">
    <section class="panel hero scan" aria-label="전투력">
      <header class="panel-head">
        <span class="hud-label">SCOUTER · POWER LEVEL</span>
        <span class="hud-label live">● LIVE</span>
      </header>
      <div class="hero-body">
        <div class="reticle">
          ${gauge(t.progress, t.color)}
          <div class="reticle-avatar">${fighter(t.color)}</div>
        </div>
        <div class="power">
          <div class="power-greet">${esc(greeting(profile.nickname))}</div>
          <div class="power-label">전투력</div>
          <div class="power-num" id="bp-num" style="--c:${t.color}">${fmt(bp)}</div>
          <div class="power-tier"><span class="tier-chip" style="--c:${t.color}">${esc(t.name)}</span>
            ${t.next ? `<span class="muted">다음 등급 「${esc(t.next.name)}」까지 ${fmt(t.next.min - bp)}</span>` : ''}</div>
          <div class="power-delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${fmt(Math.abs(delta))} <small>7일 전 대비</small></div>
        </div>
      </div>
      <a href="#/training" class="btn primary big cta">${icon('bolt')} ${trainedToday ? '추가 수련 기록' : '오늘의 수련 시작'}</a>
    </section>

    <section class="panel level-card" aria-label="레벨">
      <header class="panel-head"><span class="hud-label">LEVEL · EXP</span><a href="#/mypage" class="link">칭호 ${icon('chevron')}</a></header>
      <div class="level-row">
        <div class="lv-badge"><small>LV</small><b>${g.level.lv}</b></div>
        <div class="lv-info">
          <div class="lv-title">${esc(g.levelTitle)}</div>
          ${bar(g.level.cur / g.level.need, 'exp big')}
          <div class="lv-meta"><span>${fmt(g.level.cur)} / ${fmt(g.level.need)} EXP</span><span>다음 레벨까지 <b>${fmt(g.level.need - g.level.cur)}</b></span></div>
        </div>
      </div>
      <div class="cap-row">
        <span>오늘 획득 EXP</span>
        ${bar(g.todayXp.earned / g.todayXp.cap, 'cap')}
        <span class="num">${g.todayXp.earned}<small>/${g.todayXp.cap}</small></span>
      </div>
    </section>

    <section class="tiles" aria-label="수련 현황">
      <a href="#/training" class="panel tile ${trainedToday ? 'ok' : 'wait'}">
        <span class="hud-label">TODAY</span>
        <div class="tile-main">${trainedToday ? '수련 완료' : '수련 대기'}</div>
        <div class="tile-sub">${trainedToday ? `${s.sets}세트 · ${s.minutes}분 · ${fmt(s.volume)}kg` : '아직 운동 기록이 없다'}</div>
      </a>
      <a href="#/scouter" class="panel tile">
        <span class="hud-label">THIS WEEK</span>
        <div class="tile-main"><b>${g.week.workDays}</b><small>회 수련</small></div>
        <div class="week-dots">${weekDays.map(d => `<span class="wd ${d.trained ? 'on' : d.rest ? 'rest' : ''} ${d.future ? 'future' : ''} ${d.today ? 'today' : ''}" title="${d.date}"><i></i>${d.dow}</span>`).join('')}</div>
      </a>
      <a href="#/mypage" class="panel tile">
        <span class="hud-label">STREAK</span>
        <div class="tile-main fire">${icon('fire')}<b>${g.streak}</b><small>일 연속</small></div>
        <div class="tile-sub">최고 기록 ${g.maxStreak}일 · 휴식·회복 기록도 인정</div>
      </a>
    </section>

    <section class="panel" aria-label="오늘의 퀘스트">
      <header class="panel-head"><span class="hud-label">DAILY QUEST · ${dailyDone}/${g.quests.daily.length}</span><a href="#/quest" class="link">전체 ${icon('chevron')}</a></header>
      <ul class="quest-list compact">
        ${g.quests.daily.map(q => `
          <li class="quest ${q.done ? 'done' : ''}">
            <span class="q-icon">${q.done ? '✔' : q.icon}</span>
            <div class="q-body"><div class="q-name">${esc(q.name)} <small>${esc(q.desc)}</small></div>${bar(q.p, q.done ? 'done' : '')}</div>
            <span class="q-xp">${q.done ? 'CLEAR' : esc(q.text)}<small>+${q.xp}</small></span>
          </li>`).join('')}
      </ul>
    </section>

    <a href="#/quest" class="panel db-mini" aria-label="드래곤볼 수집 현황">
      <header class="panel-head"><span class="hud-label">DRAGON BALL · ${dbCount}/7</span><span class="link">${icon('chevron')}</span></header>
      <div class="orb-row">${g.dragonBalls.map(b => orb(b.star, !!b.date)).join('')}</div>
      <div class="tile-sub">${dbCount === 7 ? '7개를 모두 모았다! 소원을 빌 시간이다.' : `다음 구슬: ${esc(g.dragonBalls.find(b => !b.date).desc)}`}</div>
    </a>

    <a href="#/mypage" class="panel recent-ach" aria-label="최근 획득 업적">
      <header class="panel-head"><span class="hud-label">LATEST ACHIEVEMENT</span><span class="link">${icon('chevron')}</span></header>
      ${recent ? `<div class="ach-row"><span class="ach-icon">${recent.icon}</span><div><div class="ach-name">${esc(recent.name)}</div><div class="tile-sub">${esc(recent.desc)} · ${recent.date}</div></div></div>`
        : '<div class="tile-sub">첫 운동을 기록하면 첫 업적이 열린다.</div>'}
    </a>
  </div>`;

  countUp(root.querySelector('#bp-num'), bp);
}
