// 크루 공용 달력 — 날짜마다 그날 운동한 멤버 이름이 뜬다. 날짜를 누르면 아래에 누가 무슨 운동을 했는지 나온다.
// 멤버의 피드백(2026-12-05)으로 크루 탭 안 「달력」 칸에 넣었다(사용자 결정). 「숨김」 멤버는 빠진다(서버도 돌려주지 않는다).
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, parseKey, DOW } from '../utils/date.js';
import { dur, vol as volU, inKg } from '../ui/format.js';
import { monthCells, shiftMonth, monthRange, dayMap, colorOf } from '../utils/crewCal.js';
import * as S from '../social/social.js';

const vol = kg => inKg(() => volU(kg));
const cal = { month: null, sel: null, who: null, rows: new Map(), loading: false, err: '' };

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

/**
 * 크루 달력을 두 쪽으로 (한 화면씩 넘기는 크루 달력, 2026-12-15 사용자 요청: 달력이 먼저 크게 보이고 누가 언제 했는지 한눈에)
 * - grid: 달력(칸마다 운동한 멤버 이름표) + 이번 달 멤버별 운동일(누르면 그 사람 날만 강조) + 고른 날 한 줄
 * - day: 고른 날 누가 무슨 운동을 했는지
 * members: 크루 멤버 목록(이미 불러온 것), ava: 동그란 프로필, hidden: 숨김 여부
 */
export function calendarPages({ members, ava, hidden }) {
  const today = todayKey();
  if (!cal.month) cal.month = today.slice(0, 7);
  if (!cal.sel || cal.sel.slice(0, 7) !== cal.month) cal.sel = cal.month === today.slice(0, 7) ? today : `${cal.month}-01`;
  const me = S.social.user.id;
  if (members && !cal.err) load(cal.month, members.map(m => m.id));
  const rows = cal.rows.get(cal.month);
  const days = rows ? dayMap(rows, members, me, hidden) : new Map();
  const [y, mo] = cal.month.split('-').map(Number);
  const inMonth = [...days.entries()].filter(([d]) => d.startsWith(cal.month));
  const times = inMonth.reduce((n, [, l]) => n + l.reduce((k, x) => k + x.rows.length, 0), 0);
  // 이번 달 멤버별 운동한 날 수 (많은 순, 같으면 나 먼저)
  const counts = new Map();
  inMonth.forEach(([, l]) => l.forEach(x => counts.set(x.m.id, { m: x.m, n: (counts.get(x.m.id)?.n || 0) + 1 })));
  const board = [...counts.values()].sort((a, b) => b.n - a.n || (a.m.id === me ? -1 : b.m.id === me ? 1 : 0));
  if (cal.who && !counts.has(cal.who)) cal.who = null;

  const tag = x => `<span class="cc-name ${x.m.id === me ? 'mine' : `c${colorOf(x.m.id)}`} ${cal.who && cal.who !== x.m.id ? 'dim' : ''}">${esc(x.m.nickname)}</span>`;
  const cell = d => {
    const list = days.get(d) || [];
    const out = !d.startsWith(cal.month);
    const hit = cal.who ? list.some(x => x.m.id === cal.who) : list.length > 0;
    const label = `${parseKey(d).getMonth() + 1}월 ${parseKey(d).getDate()}일${list.length ? ` ${list.map(x => x.m.nickname).join(', ')} 운동` : ''}`;
    return `<button type="button" class="cc-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === cal.sel ? 'sel' : ''} ${d > today ? 'future' : ''} ${hit ? 'hit' : ''} ${cal.who && !hit ? 'fade' : ''}" data-action="cal-pick" data-v="${d}" aria-label="${esc(label)}">
      <span class="cc-n">${parseKey(d).getDate()}</span>${list.slice(0, 3).map(tag).join('')}${list.length > 3 ? `<span class="cc-more">+${list.length - 3}</span>` : ''}</button>`;
  };

  const sel = days.get(cal.sel) || [];
  const sd = parseKey(cal.sel);
  const selTxt = `${sd.getMonth() + 1}월 ${sd.getDate()}일 (${DOW[sd.getDay()]})`;
  const row = (x, r) => {
    const sm = r.summary || {};
    const stats = [sm.duration_sec ? dur(sm.duration_sec) : '', sm.set_count ? `${sm.set_count}세트` : '', +sm.volume_kg ? vol(+sm.volume_kg) : ''].filter(Boolean).join(' · ');
    return `<li><a class="cm-act" href="#/community?user=${encodeURIComponent(x.m.id)}">${ava(x.m, `c${colorOf(x.m.id)}`)}
      <span class="cm-act-main"><b>${esc(x.m.nickname)}${x.m.id === me ? ' <i class="cm-me">나</i>' : ''}</b><small>${esc(sm.title || '운동')}${stats ? ` · ${esc(stats)}` : ''}</small></span>
      ${icon('chevron', 'cc-go')}</a></li>`;
  };

  const grid = `<section class="cm-activity cc" aria-label="크루 운동 달력">
    <header class="cc-head">
      <button type="button" class="cc-nav" data-action="cal-prev" aria-label="이전 달">${icon('back')}</button>
      <b>${y}년 ${mo}월</b>
      <button type="button" class="cc-nav flip" data-action="cal-next" aria-label="다음 달">${icon('back')}</button>
    </header>
    <p class="cc-sum">${rows ? (times ? `이번 달 <em>${counts.size}명</em> · 총 ${times}회 운동` : '이 달에는 아직 운동한 멤버가 없어요') : '&nbsp;'}
      ${cal.month !== today.slice(0, 7) ? '<button type="button" class="cc-today" data-action="cal-today">오늘</button>' : ''}</p>
    ${cal.err ? `<p class="cm-sec-empty">${esc(cal.err)} <button type="button" class="link" data-action="cal-retry">다시 시도</button></p>` : ''}
    <div class="cc-grid ${rows ? '' : 'is-loading'} ${cal.who ? 'filtering' : ''}">
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<span class="cc-dow ${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DOW[d]}</span>`).join('')}
      ${monthCells(cal.month).map(cell).join('')}
    </div>
    ${board.length ? `<div class="cc-board" role="group" aria-label="이번 달 멤버별 운동한 날 (누르면 그 멤버 날만 표시)">${board.map(({ m, n }) => `<button type="button" class="cc-chip ${m.id === me ? 'mine' : `c${colorOf(m.id)}`} ${cal.who === m.id ? 'on' : ''}" data-action="cal-who" data-v="${esc(m.id)}" aria-pressed="${cal.who === m.id}"><i></i>${esc(m.nickname)}<b>${n}일</b></button>`).join('')}</div>` : ''}
    <button type="button" class="cc-selbar" data-action="cal-day">${selTxt} <em>${sel.length ? `${sel.length}명 운동` : '기록 없음'}</em> <span>자세히 ${icon('chevron')}</span></button>
  </section>`;

  const day = `<section class="cm-activity cc cc-day" aria-label="${esc(selTxt)} 운동한 멤버">
      <div class="cc-day-head"><b>${selTxt}</b><span>${sel.length ? `${sel.length}명 운동` : ''}</span></div>
      ${!rows ? '<div class="loading">불러오는 중…</div>'
        : sel.length ? `<ul class="cm-acts">${sel.flatMap(x => x.rows.map(r => row(x, r))).join('')}</ul>`
        : `<p class="cm-sec-empty">${cal.sel > today ? '아직 오지 않은 날이에요.' : '이날 운동한 멤버가 없어요.'}</p>`}
      <button type="button" class="cc-back" data-action="cal-top">${icon('back')} 달력으로</button>
    </section>`;
  return { grid, day };
}

/** 예전 한 덩어리 모양 (데스크톱·시험용) */
export function calendarTab(opts) {
  const { grid, day } = calendarPages(opts);
  return grid + day;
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
  } else if (action === 'cal-who') cal.who = cal.who === el.dataset.v ? null : el.dataset.v;
  else if (action === 'cal-retry') { cal.err = ''; cal.rows.delete(cal.month); }
  else return false;
  return true;
}
