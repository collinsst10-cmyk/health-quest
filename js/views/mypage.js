import { esc, fmt } from '../utils/dom.js';
import { todayKey, shortDate } from '../utils/date.js';
import { ENTRY_TYPES } from '../data/entryTypes.js';
import { fighter, icon, toast } from '../ui/components.js';
import { actions } from '../state.js';
import { entryList, pageHead } from './shared.js';

const ui = { filter: 'all', limit: 10 };

function activeTitle(g, profile) {
  return g.titles.find(t => t.id === profile.titleId)?.name || g.levelTitle;
}

function monthChart(months) {
  const W = 320, H = 140, pad = 24;
  const maxXp = Math.max(1, ...months.map(m => m.xp));
  const maxBp = Math.max(1, ...months.map(m => m.bp));
  const bw = (W - pad * 2) / months.length;
  const pts = months.map((m, i) => [pad + bw * i + bw / 2, H - 22 - (m.bp / maxBp) * (H - 44)]);
  return `<svg class="month-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="월별 EXP와 전투력">
    ${months.map((m, i) => {
      const h = (m.xp / maxXp) * (H - 44);
      return `<rect x="${pad + bw * i + bw * 0.22}" y="${H - 22 - h}" width="${bw * 0.56}" height="${h}" rx="3" class="mc-bar"><title>${m.month}: ${fmt(m.xp)} EXP</title></rect>
        <text x="${pad + bw * i + bw / 2}" y="${H - 6}" class="mc-label">${+m.month.slice(5)}월</text>`;
    }).join('')}
    <polyline points="${pts.map(p => p.join(',')).join(' ')}" class="mc-line"/>
    ${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3" class="mc-dot"><title>전투력 ${fmt(months[i].bp)}</title></circle>`).join('')}
  </svg>`;
}

export function render(root, state) {
  const { game: g, profile, entries, hasDemo } = state;
  const title = activeTitle(g, profile);
  const filtered = entries.filter(e => ui.filter === 'all' || e.type === ui.filter)
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const shown = filtered.slice(0, ui.limit);
  const got = g.achievements.filter(a => a.date).length;

  root.innerHTML = `
  ${pageHead('MY PAGE', '마이 페이지')}
  <div class="mypage-grid">
    <section class="panel profile-card scan">
      <div class="profile-row">
        <div class="profile-avatar">${fighter(g.tier.color)}</div>
        <div class="profile-info">
          <div class="p-title">「${esc(title)}」</div>
          <div class="p-name">${esc(profile.nickname)} <button type="button" class="icon-btn sm" data-action="rename" aria-label="닉네임 변경">✎</button></div>
          <div class="p-meta"><span>Lv.<b>${g.level.lv}</b></span><span>전투력 <b style="color:${g.tier.color}">${fmt(g.bp.total)}</b></span><span>${esc(g.tier.name)}</span></div>
          <div class="e-sub">수련 시작 ${esc(profile.createdAt || '-')} · 누적 ${fmt(g.totalXp)} EXP · 수련 ${g.counters.workouts}일</div>
        </div>
      </div>
      <label class="field">대표 칭호
        <select class="input" data-change="title">${g.titles.map(t => `<option value="${t.id}" ${t.name === title ? 'selected' : ''}>${esc(t.name)} — ${esc(t.source)}</option>`).join('')}</select>
      </label>
    </section>

    <section class="panel power-card-wrap">
      <header class="panel-head"><span class="hud-label">POWER CARD</span></header>
      <div class="power-card" id="power-card">
        <div class="pc-top"><span>Z-TRAINING</span><span>${todayKey()}</span></div>
        <div class="pc-main">
          ${fighter(g.tier.color, 'pc-fighter')}
          <div><div class="pc-label">BATTLE POWER</div><div class="pc-num" style="color:${g.tier.color}">${fmt(g.bp.total)}</div>
          <div class="pc-name">${esc(profile.nickname)} · Lv.${g.level.lv}</div><div class="pc-title">「${esc(title)}」</div></div>
        </div>
        <div class="pc-stats">${g.stats.map(s => `<span><small>${esc(s.label)}</small>${s.value}</span>`).join('')}</div>
      </div>
      <button type="button" class="btn primary" data-action="share-card">${icon('share')} 전투력 카드 공유</button>
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">MONTHLY GROWTH</span><span class="muted sm"><i class="lg bar-lg"></i>EXP <i class="lg line-lg"></i>전투력</span></header>
      ${monthChart(g.months)}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">BADGES · ${got}/${g.achievements.length}</span></header>
      <div class="badge-grid">
        ${g.achievements.map(a => `<div class="badge ${a.date ? 'got' : ''}" title="${esc(a.desc)}">
          <span class="b-icon">${a.date ? a.icon : '🔒'}</span><span class="b-name">${esc(a.name)}</span><span class="b-desc">${a.date ? shortDate(a.date) : esc(a.desc)}</span></div>`).join('')}
      </div>
    </section>

    <section class="panel history">
      <header class="panel-head"><span class="hud-label">HISTORY · ${filtered.length}건</span>
        <select class="input sm" data-change="filter" aria-label="기록 종류">
          <option value="all">전체</option>
          ${Object.entries(ENTRY_TYPES).map(([k, t]) => `<option value="${k}" ${k === ui.filter ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}
        </select>
      </header>
      ${entryList(shown, g, { empty: '기록이 없다.', showDate: true })}
      ${filtered.length > shown.length ? `<button type="button" class="btn ghost wide" data-action="more">더 보기 (${filtered.length - shown.length})</button>` : ''}
    </section>

    <section class="panel">
      <header class="panel-head"><span class="hud-label">DATA</span></header>
      <p class="note">기록은 이 브라우저에 저장된다. 다른 기기로 옮기거나 백업하려면 JSON으로 내보내자.</p>
      <div class="quick-row wrap">
        <button type="button" class="btn ghost" data-action="export">JSON 내보내기</button>
        <label class="btn ghost file">JSON 가져오기<input type="file" accept="application/json" data-change="import" hidden></label>
        ${hasDemo ? '<button type="button" class="btn ghost" data-action="clear-demo">시연 데이터 삭제</button>' : '<button type="button" class="btn ghost" data-action="load-demo">시연 데이터 불러오기</button>'}
        <button type="button" class="btn danger" data-action="reset">전체 삭제</button>
      </div>
    </section>
  </div>`;
}

export function onAction(action, el, root, { game: g, profile }) {
  switch (action) {
    case 'rename': {
      const v = prompt('새 닉네임 (최대 12자)', profile.nickname);
      if (v && v.trim()) actions.updateProfile({ nickname: v.trim().slice(0, 12) });
      return false;
    }
    case 'more': ui.limit += 20; return true;
    case 'share-card': {
      const text = `[Z-TRAINING 전투력 카드]\n${profile.nickname} 「${activeTitle(g, profile)}」 Lv.${g.level.lv}\n전투력 ${fmt(g.bp.total)} (${g.tier.name})\n${g.stats.map(s => `${s.label} ${s.value}`).join(' · ')}`;
      (navigator.share ? navigator.share({ title: 'Z-TRAINING', text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => toast('클립보드에 복사했다'), () => toast('복사할 수 없는 환경이다', 'warn')));
      return false;
    }
    case 'export': {
      const blob = new Blob([actions.exportData()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `z-training-${todayKey()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      return false;
    }
    case 'clear-demo':
      if (confirm('시연 데이터를 모두 삭제할까? 직접 입력한 기록은 유지된다.')) { actions.clearDemo(); toast('시연 데이터를 삭제했다'); }
      return false;
    case 'load-demo':
      actions.loadDemo(); toast('시연 데이터를 불러왔다');
      return false;
    case 'reset':
      if (confirm('모든 기록을 삭제할까? 되돌릴 수 없다.')) { actions.resetAll(); toast('모든 기록을 삭제했다'); }
      return false;
    default: return false;
  }
}

export async function onChange(kind, el) {
  if (kind === 'filter') { ui.filter = el.value; ui.limit = 10; return true; }
  if (kind === 'title') { actions.updateProfile({ titleId: el.value }); toast('대표 칭호를 변경했다'); return false; }
  if (kind === 'import') {
    const file = el.files[0];
    if (!file) return false;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error();
      toast(`${actions.importEntries(data)}개 기록을 가져왔다`);
    } catch {
      toast('올바른 백업 파일이 아니다', 'warn');
    }
    el.value = '';
  }
  return false;
}
