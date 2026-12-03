import { esc } from '../utils/dom.js';
import { ENTRY_TYPES } from '../data/entryTypes.js';
import { rawEntryXp } from '../game/rules.js';
import { icon } from '../ui/components.js';

/** 기록 목록. 실제 인정된 EXP(한도·중복 반영)를 함께 보여준다. */
export function entryList(list, game, { empty = '기록이 없다.', showDate = false } = {}) {
  if (!list.length) return `<div class="empty">${esc(empty)}</div>`;
  return `<ul class="entries">${list.map(e => {
    const t = ENTRY_TYPES[e.type];
    const xp = game.entryXp.get(e.id) ?? 0;
    const limited = xp === 0 && rawEntryXp(e) > 0;
    const sub = t.sub(e.data);
    return `<li class="entry">
      <span class="e-icon">${t.icon}</span>
      <div class="e-body">
        <div class="e-title">${esc(t.title(e.data))}${e.demo ? ' <span class="tag">DEMO</span>' : ''}</div>
        <div class="e-sub">${showDate ? `${esc(e.date)} ` : ''}${esc(e.time || '')}${sub ? ` · ${esc(sub)}` : ''}</div>
      </div>
      <span class="e-xp ${limited ? 'limited' : ''}" title="${limited ? '일일 인정 한도 초과 또는 중복 기록' : ''}">${limited ? '한도' : `+${xp}`}</span>
      <button type="button" class="icon-btn del" data-action="delete-entry" data-id="${esc(e.id)}" aria-label="기록 삭제">${icon('x')}</button>
    </li>`;
  }).join('')}</ul>`;
}

export const pageHead = (kicker, title, extra = '') =>
  `<div class="page-head"><div><span class="hud-label">${kicker}</span><h1>${esc(title)}</h1></div>${extra}</div>`;

// ---------- 운동 기록 공용 조각 ----------
import { sessionSummary } from '../workout/calc.js';
import { records } from '../workout/state.js';
import { dur, vol, setText, partTag, dist, SET_KINDS } from '../ui/format.js';
import { shortDate, dowOf } from '../utils/date.js';

const PR_KIND = { e1rm: '추정 1RM', kg: '최고 중량', reps: '최대 반복', sec: '최장 시간', km: '최장 거리' };
export const prLabel = k => PR_KIND[k] || k;

/** 세션 한 줄 요약 행 (목록용) */
export function sessionRow(s, { href = null, action = null, showDate = true } = {}) {
  const sm = sessionSummary(s);
  const prs = records().events.filter(e => e.sessionId === s.id).length;
  const tag = href ? 'a' : 'button';
  const attrs = href ? `href="${href}"` : `type="button" data-action="${action}" data-id="${esc(s.id)}"`;
  return `<${tag} class="srow-item" ${attrs}>
    ${showDate ? `<span class="date-badge"><b>${shortDate(s.date)}</b><small>${dowOf(s.date)}</small></span>` : ''}
    <span class="si-body"><b>${esc(s.name)}${prs ? ' <span class="pr-badge sm">PR</span>' : ''}</b>
      <small>${sm.parts.slice(0, 3).map(esc).join(' · ') || '—'}</small></span>
    <span class="si-nums"><b>${dur(sm.durationSec)}</b><small>${sm.sets}세트${sm.volume ? ` · ${vol(sm.volume)}` : ''}</small></span>
  </${tag}>`;
}

/** 세션 상세 (종목별 세트) */
export function sessionDetail(s) {
  const prs = records().events.filter(e => e.sessionId === s.id);
  return `<ul class="sd-list">${s.exercises.map(we => {
    const p = prs.filter(e => e.exId === we.exId);
    let n = 0;
    return `<li><div class="sd-head"><b>${esc(we.name)}</b>${partTag(we.part)}${p.length ? `<span class="pr-badge sm" title="${p.map(e => prLabel(e.kind)).join(', ')}">PR</span>` : ''}</div>
      <div class="sd-sets">${we.sets.map(x => `<span class="sd-set k-${x.kind}"><i>${x.kind === 'N' ? ++n : SET_KINDS[x.kind].short}</i>${esc(setText(x, we.track))}${x.rpe != null ? `<small>@${x.rpe}</small>` : ''}</span>`).join('')}</div>
      ${we.note ? `<div class="sd-note">${esc(we.note)}</div>` : ''}</li>`;
  }).join('')}</ul>${s.note ? `<div class="sd-note main">${esc(s.note)}</div>` : ''}`;
}

/** 세션 요약 수치 */
export function summaryStats(s) {
  const sm = sessionSummary(s);
  return `<div class="stat-row">
    <div><small>시간</small><b>${dur(sm.durationSec)}</b></div>
    <div><small>종목</small><b>${sm.exercises}</b></div>
    <div><small>세트</small><b>${sm.sets}</b></div>
    ${sm.volume ? `<div><small>볼륨</small><b>${vol(sm.volume)}</b></div>` : ''}
    ${sm.cardioKm ? `<div><small>거리</small><b>${dist(sm.cardioKm)}</b></div>` : ''}
  </div>`;
}
