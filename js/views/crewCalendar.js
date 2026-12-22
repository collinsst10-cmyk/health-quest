// 크루 공용 달력 — 날짜마다 그날 운동한 멤버 이름이 뜬다. 날짜를 누르면 아래에 누가 무슨 운동을 했는지 나온다.
// 멤버의 피드백(2026-12-05)으로 크루 탭 안 「달력」 칸에 넣었다(사용자 결정). 「숨김」 멤버는 빠진다(서버도 돌려주지 않는다).
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { todayKey, parseKey, DOW, addDays } from '../utils/date.js';
import { dur, vol as volU, inKg } from '../ui/format.js';
import { monthCells, shiftMonth, monthRange, dayMap, colorOf, crewRewards } from '../utils/crewCal.js';
import * as S from '../social/social.js';
import { openSheet, renderSheet } from '../ui/sheet.js';
import { meetCalendar } from './meetup.js';
import { whenParts } from '../utils/meetup.js';

const vol = kg => inKg(() => volU(kg));
const cal = { month: null, sel: null, rows: new Map(), loading: false, err: '', last: null };
const cheered = new Set(); // 이번에 박수 보낸 사람 (「id|날짜」)
// 왕관 그림 (꾸준왕)
const CROWN = '<svg class="ico cc-crown" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/></svg>';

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
  // 보상 (2026-12-15 사용자 요청: 이름별 일수 대신 꾸준한 사람이 특별해 보이게)
  //  - 불꽃 이름표: 그 주(월~일)에 3일 이상 운동한 멤버는 그 주 달력 이름표가 금빛 불꽃으로
  //  - 이달의 꾸준왕: 이번 달 운동한 날이 가장 많은 멤버(4일 이상, 같으면 함께) — 달 내내 이름표에 왕관
  const rw = crewRewards(days, cal.month);
  const kings = rw.kings.map(id => [...days.values()].flat().find(x => x.m.id === id)?.m).filter(Boolean);
  const tag = (x, d) => {
    const king = rw.kings.includes(x.m.id), fire = rw.fire.has(`${x.m.id}|${rw.weekOf(d)}`);
    return `<span class="cc-name ${x.m.id === me ? 'mine' : `c${colorOf(x.m.id)}`} ${fire ? 'fire' : ''} ${king ? 'king' : ''}">${king ? CROWN : ''}${esc(x.m.nickname)}</span>`;
  };
  // 전원 출석: 보이는 멤버(숨김 제외) 모두가 운동한 날은 칸이 금빛으로 반짝인다 (2026-12-15 사용자 요청: 달력에서 성취감)
  const crewN = (members || []).filter(m => !hidden?.(m)).length;
  const meets = meetCalendar(); // 확정된 크루 모임 날 → 📅 (2026-12-16)
  const cell = d => {
    const list = days.get(d) || [];
    const mt = meets.get(d);
    const all = crewN >= 2 && new Set(list.map(x => x.m.id)).size >= crewN;
    const out = !d.startsWith(cal.month);
    const label = `${parseKey(d).getMonth() + 1}월 ${parseKey(d).getDate()}일${list.length ? ` ${list.map(x => x.m.nickname).join(', ')} 운동` : ''}${all ? ', 전원 출석' : ''}${mt ? `, 크루 모임 ${mt.map(x => x.m.title).join(', ')}` : ''}`;
    return `<button type="button" class="cc-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === cal.sel ? 'sel' : ''} ${d > today ? 'future' : ''} ${list.length ? 'hit' : ''} ${all ? 'all' : ''} ${mt ? 'meet' : ''}" data-action="cal-pick" data-v="${d}" ${list.length ? `data-n="${list.length}"` : ''} aria-label="${esc(label)}">
      <span class="cc-n">${parseKey(d).getDate()}${mt ? '<i class="cc-mt" aria-hidden="true">📅</i>' : ''}</span>${all ? '<i class="cc-all">전원</i>' : ''}${list.slice(0, 3).map(x => tag(x, d)).join('')}${list.length > 3 ? `<span class="cc-more">+${list.length - 3}</span>` : ''}</button>`;
  };

  // 한 화면 달력: 이름표가 있는 주(지난 주·이번 주)는 남는 높이를 나눠 받아 커지고, 빈 주는 낮게 (2026-12-15·12-19 사용자 요청)
  const cells = monthCells(cal.month);
  const weekRows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
    .map(w => (w.some(d => d <= today && d.startsWith(cal.month)) ? 'minmax(min-content, 1fr)' : 'min-content')).join(' ');
  const grid = `<section class="cm-activity cc" aria-label="크루 운동 달력">
    <header class="cc-head">
      <button type="button" class="cc-nav" data-action="cal-prev" aria-label="이전 달">${icon('back')}</button>
      <b>${y}년 ${mo}월</b>
      <button type="button" class="cc-nav flip" data-action="cal-next" aria-label="다음 달">${icon('back')}</button>
    </header>
    <p class="cc-sum">${rows ? (times ? `이번 달 <em>${new Set(inMonth.flatMap(([, l]) => l.map(x => x.m.id))).size}명</em> · 총 ${times}회 운동` : '이 달에는 아직 운동한 멤버가 없어요') : '&nbsp;'}
      ${cal.month !== today.slice(0, 7) ? '<button type="button" class="cc-today" data-action="cal-today">오늘</button>' : ''}</p>
    ${cal.err ? `<p class="cm-sec-empty">${esc(cal.err)} <button type="button" class="link" data-action="cal-retry">다시 시도</button></p>` : ''}
    <div class="cc-grid ${rows ? '' : 'is-loading'}" style="grid-template-rows: auto ${weekRows}">
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<span class="cc-dow ${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DOW[d]}</span>`).join('')}
      ${cells.map(cell).join('')}
    </div>
    ${rows ? `<div class="cc-reward ${kings.length ? 'has-king' : ''}">
      ${kings.length ? `<div class="cc-king">${CROWN}<span><small>${cal.month === today.slice(0, 7) ? '지금' : `${mo}월`} 이달의 꾸준왕</small><b>${kings.map(m => esc(m.nickname)).join(' · ')}</b></span><em>${rw.kingDays}일</em></div>`
        : `<p class="cc-king-empty">${CROWN} 이번 달 4일 이상 운동하면 <b>꾸준왕</b> 왕관을 받아요</p>`}
      <p class="cc-fire-note">${icon('fire')}<span>한 주 3일 운동하면 그 주 이름표가 <b>불꽃</b></span></p>
    </div>` : ''}
  </section>`;

  cal.last = { days, rw, ava, me, loaded: !!rows, meets };
  return { grid };
}

/**
 * 달력과 꾸준왕이 한 화면에 다 들어오게: 넘치면 칸마다 보이는 이름표를 3개 → 2개 → 1개로 줄이고 나머지는 「+n」으로 (2026-12-22)
 * page: 달력이 든 쪽, room: 한 화면 높이
 */
export function fitCalendar(page, room) {
  if (!page?.querySelector('.cc-grid')) return;
  for (let max = 2; max >= 1 && page.scrollHeight > room + 1; max--) {
    page.querySelectorAll('.cc-cell[data-n]').forEach(cell => {
      const names = [...cell.querySelectorAll('.cc-name')];
      if (names.length <= max) return;
      names.slice(max).forEach(x => x.remove());
      let more = cell.querySelector('.cc-more');
      if (!more) { more = document.createElement('span'); more.className = 'cc-more'; cell.append(more); }
      more.textContent = `+${+cell.dataset.n - max}`;
    });
  }
}

/** 예전 한 덩어리 모양 (데스크톱·시험용) */
export function calendarTab(opts) {
  return calendarPages(opts).grid;
}

// 시작 시각 「19:05」 → 「오후 7:05」
const ampm = t => {
  const [h, m] = String(t).split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(m).padStart(2, '0')}`;
};

/**
 * 날짜를 누르면 그 자리에서 작은 시트로: 그날 운동한 멤버마다 몇 시에 시작했고 얼마나 했는지 (2026-12-15 사용자 요청)
 * 예전에는 2쪽 「고른 날」로 넘겨야 보였다.
 */
/** 그날 확정된 크루 모임 줄 (누르면 모임 탭으로) */
function meetRows(d, meets) {
  const list = meets?.get(d) || [];
  return list.length ? `<ul class="cc-meet">${list.map(x => `<li><a href="#/community?tab=meet" data-sheet-close><span aria-hidden="true">📅</span>
    <span class="cc-meet-main"><b>${esc(x.m.title)}</b><small>${esc(whenParts(x.at).time)} · 🙋 ${x.going.length}명 갈게요</small></span>${icon('chevron', 'cc-go')}</a></li>`).join('')}</ul>` : '';
}

export function dayList(d, { days, rw, ava, me, loaded, meets }, today = todayKey()) {
  const list = (days.get(d) || []).flatMap(x => x.rows.map(r => ({ x, r, sm: r.summary || {} })))
    .sort((a, b) => String(a.sm.start || '99').localeCompare(String(b.sm.start || '99')));
  if (!loaded) return '<div class="loading">불러오는 중…</div>';
  const mt = meetRows(d, meets);
  if (!list.length) return `${mt}${mt && d > today ? '' : `<p class="cc-pop-empty">${d > today ? '아직 오지 않은 날이에요.' : '이날 운동한 멤버가 없어요.'}</p>`}`;
  return `${mt}<ul class="cc-pop">${list.map(({ x, sm }) => {
    const king = rw.kings.includes(x.m.id), fire = rw.fire.has(`${x.m.id}|${rw.weekOf(d)}`);
    const nums = [sm.set_count ? `<b>${sm.set_count}</b>세트` : '', +sm.volume_kg ? `<b>${esc(vol(+sm.volume_kg))}</b>` : '', +sm.cardio_km ? `<b>${+sm.cardio_km}</b>km` : ''].filter(Boolean).join('<i>·</i>');
    const canCheer = x.m.id !== me && d >= addDays(today, -1) && d <= today;
    const sent = cheered.has(`${x.m.id}|${d}`);
    return `<li class="${canCheer ? 'can-cheer' : ''}"><a class="cc-pop-row" href="#/community?user=${encodeURIComponent(x.m.id)}" data-sheet-close>${ava(x.m, x.m.id === me ? 'mine' : `c${colorOf(x.m.id)}`)}
      <span class="cc-pop-main"><span class="cc-pop-name"><b>${esc(x.m.nickname)}</b>${x.m.id === me ? '<i class="cm-me">나</i>' : ''}${king ? `<i class="cc-badge king">${CROWN}꾸준왕</i>` : ''}${fire ? `<i class="cc-badge fire">${icon('fire')}주 3회</i>` : ''}</span>
        <small>${esc(sm.title || '운동')}</small></span>
      <span class="cc-pop-time">${sm.start ? `<em>${ampm(sm.start)}</em>` : ''}${sm.duration_sec ? `<span>${esc(dur(sm.duration_sec))}</span>` : ''}</span>
      ${nums ? `<span class="cc-pop-nums">${nums}</span>` : ''}</a>${canCheer ? `<button type="button" class="cc-cheer ${sent ? 'sent' : ''}" data-action="cheer" data-id="${esc(x.m.id)}" data-name="${esc(x.m.nickname)}" ${sent ? 'disabled' : ''} aria-label="${esc(x.m.nickname)}님에게 박수 보내기"><span aria-hidden="true">👏</span>${sent ? '보냄' : '박수'}</button>` : ''}</li>`;
  }).join('')}</ul>`;
}

// 박수 보내기 — 크루 알림(콕 찌르기와 같은 서버 함수, kind 'cheer')을 쓴다. 하루 횟수 제한·수신 끔은 서버가 판단
const CHEER_WHY = { self: '나에게는 보낼 수 없어요', no_member: '같은 크루 멤버가 아니에요', off: '크루 알림을 꺼 둔 멤버예요', no_device: '알림을 받을 기기가 없는 멤버예요', limit: '오늘은 이 멤버에게 더 보낼 수 없어요', daily: '오늘 보낼 수 있는 알림을 다 썼어요', wait: '조금 뒤에 다시 보내 주세요' };
function sendCheer(id, name, d) {
  const key = `${id}|${d}`;
  if (cheered.has(key)) return;
  if (typeof S.sendCrewPush !== 'function') { toast('박수는 곧 열려요'); return; }
  cheered.add(key);
  S.sendCrewPush(id, 'cheer').then(r => {
    if (r?.ok) toast(`👏 ${name}님에게 박수를 보냈어요`);
    else { if (r?.reason !== 'limit' && r?.reason !== 'daily') cheered.delete(key); toast(CHEER_WHY[r?.reason] || '박수를 보내지 못했어요', 'warn'); }
  }).catch(e => { cheered.delete(key); toast(S.errText(e), 'warn'); }).finally(() => renderSheet());
}

function openDay(d) {
  const ctx = cal.last;
  if (!ctx) return;
  const dt = parseKey(d);
  const n = (ctx.days.get(d) || []).length;
  openSheet({
    title: `${dt.getMonth() + 1}월 ${dt.getDate()}일 (${DOW[dt.getDay()]})${n ? ` · ${n}명 운동` : ''}`,
    onAction: (a, el) => {
      if (a !== 'cheer') return false;
      sendCheer(el.dataset.id, el.dataset.name, d);
      return true;
    },
    render: () => `<div class="cc cc-sheet">${dayList(d, cal.last || ctx)}<p class="cc-fire-note">${icon('fire')}<span>한 주 3일 운동하면 그 주 이름표가 <b>불꽃</b></span></p></div>`,
  });
}

/** 달력 버튼 처리 — 다시 그려야 하면 true */
export function calendarAction(action, el) {
  if (action === 'cal-prev') cal.month = shiftMonth(cal.month, -1);
  else if (action === 'cal-next') cal.month = shiftMonth(cal.month, 1);
  else if (action === 'cal-today') { cal.month = todayKey().slice(0, 7); cal.sel = todayKey(); }
  else if (action === 'cal-pick') {
    const d = el.dataset.v;
    cal.sel = d;
    // 다른 달 날짜는 그 달로 넘어가기만 한다(그 달 기록을 아직 안 불러왔을 수 있다)
    if (!d.startsWith(cal.month)) cal.month = d.slice(0, 7);
    else openDay(d);
  } else if (action === 'cal-retry') { cal.err = ''; cal.rows.delete(cal.month); }
  else return false;
  return true;
}
