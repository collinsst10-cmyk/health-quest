import { esc, fmt } from '../utils/dom.js';
import { bar, icon, toast } from '../ui/components.js';
import { DEMO_FRIENDS, DEMO_FEED, DEMO_CHALLENGES } from '../data/community.js';
import { pageHead } from './shared.js';

const RANKS = [
  { id: 'bp', label: '전투력', value: p => p.bp, show: v => fmt(v) },
  { id: 'week', label: '주간 수련', value: p => p.weekDays, show: v => `${v}일` },
  { id: 'streak', label: '꾸준함', value: p => p.streak, show: v => `${v}일 연속` },
  { id: 'growth', label: '성장률', value: p => p.growth, show: v => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` },
];

const ui = { rank: 'bp', cheered: new Set() };

function me(g, profile) {
  return {
    id: 'me', me: true, name: profile.nickname, level: g.level.lv, bp: g.bp.total,
    weekDays: g.week.workDays, monthDays: g.month.workDays, monthSets: g.month.sets,
    streak: g.streak, growth: g.metrics.growth * 100, color: g.tier.color,
  };
}

const avatar = p => `<span class="avatar" style="--c:${p.color}">${esc(p.name.slice(0, 1))}</span>`;

export function render(root, { game: g, profile }) {
  const mine = me(g, profile);
  const rank = RANKS.find(r => r.id === ui.rank);
  const board = [mine, ...DEMO_FRIENDS].sort((a, b) => rank.value(b) - rank.value(a));
  const myPos = board.findIndex(p => p.me) + 1;
  const trained = g.todayDay.summary.workouts > 0;

  root.innerHTML = `
  ${pageHead('COMMUNITY', '커뮤니티', `<span class="tag demo">친구·피드는 시연 데이터</span>`)}
  <div class="community-grid">
    <section class="panel">
      <header class="panel-head"><span class="hud-label">RANKING · 내 순위 ${myPos}위</span></header>
      <div class="seg" role="tablist">${RANKS.map(r => `<button type="button" role="tab" aria-selected="${r.id === ui.rank}" class="${r.id === ui.rank ? 'active' : ''}" data-action="rank" data-v="${r.id}">${r.label}</button>`).join('')}</div>
      <ol class="rank-list">
        ${board.map((p, i) => `<li class="${p.me ? 'me' : ''} ${i < 3 ? `top${i + 1}` : ''}">
          <span class="rank-no">${i + 1}</span>${avatar(p)}
          <div class="r-body"><div class="r-name">${esc(p.name)}${p.me ? ' <small>(나)</small>' : ''}</div><div class="e-sub">Lv.${p.level}</div></div>
          <b class="r-val">${rank.show(rank.value(p))}</b></li>`).join('')}
      </ol>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">SHARE · 수련 인증</span></header>
      <div class="share-box">
        <p>${trained ? `오늘 ${g.todayDay.summary.sets}세트 · ${g.todayDay.summary.minutes}분 수련 완료! 친구들에게 인증하자.` : '오늘 수련을 완료하면 인증을 공유할 수 있다.'}</p>
        <div class="quick-row">
          <button type="button" class="btn primary" data-action="share-today" ${trained ? '' : 'disabled'}>${icon('share')} 오늘 수련 인증</button>
          <button type="button" class="btn ghost" data-action="invite">${icon('plus')} 친구 초대</button>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">FRIENDS · ${DEMO_FRIENDS.length}</span></header>
      <ul class="friend-list">${DEMO_FRIENDS.map(f => `<li>${avatar(f)}<div class="r-body"><div class="r-name">${esc(f.name)} <small>Lv.${f.level}</small></div><div class="e-sub">${esc(f.status)}</div></div>
        <div class="f-bp"><small>전투력</small><b>${fmt(f.bp)}</b><span class="chg ${f.bp > mine.bp ? 'down' : 'up'}">${f.bp > mine.bp ? `-${fmt(f.bp - mine.bp)}` : `+${fmt(mine.bp - f.bp)}`}</span></div></li>`).join('')}
      </ul>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">GROUP CHALLENGE</span></header>
      ${DEMO_CHALLENGES.map(ch => {
        const myVal = mine[ch.metric] ?? 0;
        const members = [[`${profile.nickname} (나)`, myVal], ...ch.members].sort((a, b) => b[1] - a[1]);
        return `<div class="challenge">
          <div class="q-name">${esc(ch.name)} <small>${esc(ch.desc)}</small></div>
          ${members.map(([n, v]) => `<div class="ch-row ${n.endsWith('(나)') ? 'me' : ''}"><span>${esc(n)}</span>${bar(v / ch.goal, v >= ch.goal ? 'done' : '')}<b>${v}/${ch.goal}${ch.unit}</b></div>`).join('')}
        </div>`;
      }).join('')}
    </section>

    <section class="panel feed-panel">
      <header class="panel-head"><span class="hud-label">FEED</span></header>
      <ul class="feed">${DEMO_FEED.map(p => {
        const f = DEMO_FRIENDS.find(x => x.id === p.friend);
        const on = ui.cheered.has(p.id);
        return `<li>${avatar(f)}<div class="r-body"><div class="r-name">${esc(f.name)} <span class="tag">${esc(p.tag)}</span> <small class="muted">${esc(p.ago)}</small></div><div>${esc(p.text)}</div></div>
          <button type="button" class="cheer ${on ? 'on' : ''}" data-action="cheer" data-id="${p.id}" aria-pressed="${on}">🔥 ${p.cheers + (on ? 1 : 0)}</button></li>`;
      }).join('')}</ul>
    </section>
  </div>`;
}

async function shareText(text) {
  try {
    if (navigator.share) { await navigator.share({ title: 'Z-TRAINING', text }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('클립보드에 복사했다'); } catch { toast('복사할 수 없는 환경이다', 'warn'); }
}

export function onAction(action, el, root, { game: g, profile }) {
  switch (action) {
    case 'rank': ui.rank = el.dataset.v; return true;
    case 'cheer': ui.cheered.has(el.dataset.id) ? ui.cheered.delete(el.dataset.id) : ui.cheered.add(el.dataset.id); return true;
    case 'share-today': {
      const s = g.todayDay.summary;
      shareText(`[Z-TRAINING] ${profile.nickname} · Lv.${g.level.lv} · 전투력 ${fmt(g.bp.total)}\n오늘 ${s.sets}세트 · ${s.minutes}분 · ${fmt(s.volume)}kg 수련 완료! 🔥 ${g.streak}일 연속`);
      return false;
    }
    case 'invite':
      shareText(`Z-TRAINING에서 같이 수련하자! 전투력 ${fmt(g.bp.total)}에 도전해 봐 → ${location.origin}${location.pathname}`);
      return false;
    default: return false;
  }
}
