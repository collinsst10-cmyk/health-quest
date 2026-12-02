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
