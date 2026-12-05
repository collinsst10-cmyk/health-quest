// 크루 공용 달력 — 날짜마다 그날 운동한 멤버 이름이 뜬다. 날짜를 누르면 아래에 누가 무슨 운동을 했는지 나온다.
// 멤버의 피드백(2026-12-05)으로 크루 탭 안 「달력」 칸에 넣었다(사용자 결정). 「숨김」 멤버는 빠진다(서버도 돌려주지 않는다).
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, parseKey, DOW } from '../utils/date.js';
import { dur, vol as volU, inKg } from '../ui/format.js';
import { monthCells, shiftMonth, monthRange, dayMap, colorOf } from '../utils/crewCal.js';
import * as S from '../social/social.js';

const vol = kg => inKg(() => volU(kg));
const cal = { month: null, sel: null, rows: new Map(), loading: false, err: '' };

/** 크루 화면에 다시 들어오면 새로 불러온다 */
export function resetCalendar() { cal.rows.clear(); cal.err = ''; }

function load(month, ids) {
  if (cal.rows.has(month) || cal.loading) return;
  cal.loading = true; cal.err = '';
  const [from, to] = monthRange(month);
  S.loadCrewRange(ids, from, to)
    .then(rows => { cal.rows.set(month, rows); })
    .catch(e => { cal.err = S.errText(e); })
    .finally(() => { cal.loading = false; S.notify(); });
}

/** members: 크루 멤버 목록(이미 불러온 것), ava: 동그란 프로필, hidden: 숨김 여부 */
export function calendarTab({ members, ava, hidden }) {
  const today = todayKey();
  if (!cal.month) cal.month = today.slice(0, 7);
  if (!cal.sel || cal.sel.slice(0, 7) !== cal.month) cal.sel = cal.month === today.slice(0, 7) ? today : `${cal.month}-01`;
  const me = S.social.user.id;
  if (members && !cal.err) load(cal.month, members.map(m => m.id));
  const rows = cal.rows.get(cal.month);
  const days = rows ? dayMap(rows, members, me, hidden) : new Map();
  const [y, mo] = cal.month.split('-').map(Number);
  const inMonth = [...days.entries()].filter(([d]) => d.startsWith(cal.month));
  const people = new Set(inMonth.flatMap(([, l]) => l.map(x => x.m.id))).size;
  const times = inMonth.reduce((n, [, l]) => n + l.reduce((k, x) => k + x.rows.length, 0), 0);

  const tag = x => `<span class="cc-name ${x.m.id === me ? 'mine' : `c${colorOf(x.m.id)}`}">${esc(x.m.nickname)}</span>`;
  const cell = d => {
    const list = days.get(d) || [];
    const out = !d.startsWith(cal.month);
    const label = `${parseKey(d).getMonth() + 1}월 ${parseKey(d).getDate()}일${list.length ? ` ${list.map(x => x.m.nickname).join(', ')} 운동` : ''}`;
    return `<button type="button" class="cc-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === cal.sel ? 'sel' : ''} ${d > today ? 'future' : ''}" data-action="cal-pick" data-v="${d}" aria-label="${esc(label)}">
      <span class="cc-n">${parseKey(d).getDate()}</span>${list.slice(0, 3).map(tag).join('')}${list.length > 3 ? `<span class="cc-more">+${list.length - 3}</span>` : ''}</button>`;
  };

  const sel = days.get(cal.sel) || [];
  const sd = parseKey(cal.sel);
  const row = (x, r) => {
    const sm = r.summary || {};
    const stats = [sm.duration_sec ? dur(sm.duration_sec) : '', sm.set_count ? `${sm.set_count}세트` : '', +sm.volume_kg ? vol(+sm.volume_kg) : ''].filter(Boolean).join(' · ');
    return `<li><a class="cm-act" href="#/community?user=${encodeURIComponent(x.m.id)}">${ava(x.m, `c${colorOf(x.m.id)}`)}
      <span class="cm-act-main"><b>${esc(x.m.nickname)}${x.m.id === me ? ' <i class="cm-me">나</i>' : ''}</b><small>${esc(sm.title || '운동')}${stats ? ` · ${esc(stats)}` : ''}</small></span>
      ${icon('chevron', 'cc-go')}</a></li>`;
  };

  return `<section class="cm-activity cc" aria-label="크루 운동 달력">
    <header class="cc-head">
      <button type="button" class="cc-nav" data-action="cal-prev" aria-label="이전 달">${icon('back')}</button>
      <b>${y}년 ${mo}월</b>
      <button type="button" class="cc-nav flip" data-action="cal-next" aria-label="다음 달">${icon('back')}</button>
    </header>
    <p class="cc-sum">${rows ? (times ? `이번 달 <em>${people}명</em> · 총 ${times}회 운동` : '이 달에는 아직 운동한 멤버가 없어요') : '&nbsp;'}
      ${cal.month !== today.slice(0, 7) ? '<button type="button" class="cc-today" data-action="cal-today">오늘</button>' : ''}</p>
    ${cal.err ? `<p class="cm-sec-empty">${esc(cal.err)} <button type="button" class="link" data-action="cal-retry">다시 시도</button></p>` : ''}
    <div class="cc-grid ${rows ? '' : 'is-loading'}">
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<span class="cc-dow ${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DOW[d]}</span>`).join('')}
      ${monthCells(cal.month).map(cell).join('')}
    </div>
    <div class="cc-day">
      <div class="cc-day-head"><b>${sd.getMonth() + 1}월 ${sd.getDate()}일 (${DOW[sd.getDay()]})</b><span>${sel.length ? `${sel.length}명 운동` : ''}</span></div>
      ${!rows ? '<div class="loading">불러오는 중…</div>'
        : sel.length ? `<ul class="cm-acts">${sel.flatMap(x => x.rows.map(r => row(x, r))).join('')}</ul>`
        : `<p class="cm-sec-empty">${cal.sel > today ? '아직 오지 않은 날이에요.' : '이날 운동한 멤버가 없어요.'}</p>`}
    </div>
  </section>`;
}

/** 달력 버튼 처리 — 다시 그려야 하면 true */
export function calendarAction(action, el) {
  if (action === 'cal-prev') cal.month = shiftMonth(cal.month, -1);
  else if (action === 'cal-next') cal.month = shiftMonth(cal.month, 1);
  else if (action === 'cal-today') { cal.month = todayKey().slice(0, 7); cal.sel = todayKey(); }
  else if (action === 'cal-pick') {
    const d = el.dataset.v;
    if (!d.startsWith(cal.month)) cal.month = d.slice(0, 7);
    cal.sel = d;
  } else if (action === 'cal-retry') { cal.err = ''; cal.rows.delete(cal.month); }
  else return false;
  return true;
}
