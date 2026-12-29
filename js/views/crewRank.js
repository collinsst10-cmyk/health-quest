// 크루 랭킹 — 「이달의 왕」 카드 + 출석왕·증량왕·상체왕·하체왕·부위별 순위 (크루 › 멤버 칸).
// 멤버 피드백(2026-12-05)으로 만들었다. 계산은 js/utils/crewRank.js, 기준 설명은 화면의 회색 상자에 그대로 보인다.
// 「숨김」 멤버(나 포함)는 순위에서 빠진다(서버도 남의 숨김 기록은 돌려주지 않는다).
import { esc } from '../utils/dom.js';
import { icon } from '../ui/components.js';
import { todayKey, shortDate } from '../utils/date.js';
import { vol as volU, w as wU, inKg } from '../ui/format.js';
import { catalogList } from '../data/catalog.js';
import { attendance, growth, partVolume, partMap, prevMonth, PART_GROUPS, MIN_GROWTH_EXERCISES } from '../utils/crewRank.js';
import * as S from '../social/social.js';

const vol = kg => inKg(() => volU(kg));
const w = kg => inKg(() => wU(kg));
const st = { month: null, cat: 'days', part: '가슴', rows: new Map(), loading: false, err: '', rule: false, playAt: 0 };
const CATS = [['days', '출석왕'], ['growth', '증량왕'], ['upper', '상체왕'], ['lower', '하체왕'], ['part', '부위별']];
const BACK_MONTHS = 11; // 1년 전까지 넘겨 볼 수 있다

/** 크루 화면에 다시 들어오면 새로 불러온다 */
export function resetRank() { st.rows.clear(); st.err = ''; st.playAt = 0; }

/** 이달의 왕 등장 효과: 크루에 들어와 그 쪽을 처음 볼 때 한 번만. 도중에 화면을 다시 그려도 이어서 움직인다 (--el = 지난 시간) */
const FX_MS = 2400;
const fxOf = () => { const el = Date.now() - st.playAt; return !st.playAt ? ' wait' : el < FX_MS ? ` play" style="--el:${el}ms` : ''; };
export function watchKings(root) {
  const page = root.querySelector('.cr-kpage.wait');
  if (!page) return;
  const play = () => { if (!page.isConnected || st.playAt) return; st.playAt = Date.now(); page.classList.replace('wait', 'play'); };
  if (!globalThis.IntersectionObserver) { play(); return; }
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); play(); } }, { threshold: .4 });
  io.observe(page);
}

const end = month => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m, 0); return `${month}-${String(d.getDate()).padStart(2, '0')}`; };
function load(month, ids) {
  if (st.rows.has(month) || st.loading) return;
  st.loading = true; st.err = '';
  S.loadCrewRange(ids, `${prevMonth(month)}-01`, end(month)) // 증량왕은 지난달과 비교하므로 두 달치
    .then(rows => { st.rows.set(month, rows); })
    .catch(e => { st.err = S.errText(e); })
    .finally(() => { st.loading = false; S.notify(); });
}

const RULES = {
  days: '<b>이 달에 운동한 날</b>을 셉니다. 하루에 여러 번 해도 1일. 같으면 총 무게가 많은 사람이 위.',
  growth: `<b>지난달보다 최고 기록이 얼마나 올랐나</b>(%)입니다. 두 달 모두 한 무게 운동끼리 비교해 종목별 상승률의 평균을 냅니다. ${MIN_GROWTH_EXERCISES}종목 이상 비교돼야 순위에 들어요. 무거운 걸 드는 사람이 유리하지 않게 kg 대신 %로 봅니다.`,
  upper: '<b>이 달 상체 운동(가슴·등·어깨·팔)으로 든 총 무게</b>(무게×횟수)입니다. 옆의 기록은 상체 최고 세트.',
  lower: '<b>이 달 하체 운동으로 든 총 무게</b>(무게×횟수)입니다. 옆의 기록은 하체 최고 세트.',
  part: p => `<b>이 달 ${p} 운동으로 든 총 무게</b>(무게×횟수)입니다. 옆의 기록은 ${p} 최고 세트.`,
};
const pct = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
const bestTxt = b => (b ? `${b.name} ${w(b.kg)} × ${b.reps}` : '');

/** 예전 한 덩어리 모양 (데스크톱) */
export function rankSection(opts) { return rankPages(opts).join(''); }

/**
 * 크루 랭킹을 두 쪽으로 (2026-12-19 사용자 요청: 크루 메뉴는 스크롤 대신 한 화면씩)
 * ① 이달의 왕 4명(큰 카드) ② 랭킹(종류 고르기 + 시상대 1~3위 + 4위부터 목록, 기준은 ⓘ를 눌러야 보인다)
 * members: 크루 멤버 목록(이미 불러온 것), ava: 동그란 프로필
 */
export function rankPages({ members, ava }) {
  const today = todayKey();
  const cur = today.slice(0, 7);
  if (!st.month) st.month = cur;
  const me = S.social.user.id;
  const shown = members.filter(m => m.share_workouts !== 'private');
  const hidden = members.filter(m => m.share_workouts === 'private');
  const byId = new Map(shown.map(m => [m.id, m]));
  if (!st.err) load(st.month, shown.map(m => m.id));
  const raw = st.rows.get(st.month);
  const rows = raw ? raw.filter(c => byId.has(c.user_id)) : null;
  const names = partMap(catalogList());
  const [y, mo] = st.month.split('-').map(Number);
  const oldest = prevMonth(cur, -BACK_MONTHS);

  // 순위 계산
  const days = rows ? attendance(rows, st.month) : [];
  const grow = rows ? growth(rows, st.month) : { ranked: [], short: [] };
  const upper = rows ? partVolume(rows, st.month, 'upper', names) : [];
  const lower = rows ? partVolume(rows, st.month, 'lower', names) : [];
  const list = st.cat === 'days' ? days : st.cat === 'growth' ? grow.ranked : st.cat === 'upper' ? upper : st.cat === 'lower' ? lower : rows ? partVolume(rows, st.month, st.part, names) : [];

  const big = x => (st.cat === 'days' ? `${x.days}일` : st.cat === 'growth' ? pct(x.pct) : vol(x.vol));
  const subOf = x => {
    if (st.cat === 'days') return x.vol ? `총 ${vol(x.vol)}` : '';
    if (st.cat === 'growth') return `${x.top.name} ${w(x.top.from)}→${w(x.top.to)} · ${x.n}종목 비교`;
    return [bestTxt(x.best), x.days ? `${x.days}일` : ''].filter(Boolean).join(' · ');
  };
  const nameOf = (m, isMe) => `${esc(m.nickname)}${isMe ? ' <i class="cm-me">나</i>' : ''}`;
  const href = id => `#/community?user=${encodeURIComponent(id)}`;

  const KING_WHY = { 출석왕: '운동한 날이 가장 많은', 증량왕: '최고 기록이 가장 많이 오른', 상체왕: '상체로 가장 많이 든', 하체왕: '하체로 가장 많이 든' };
  const king = (art, label, x, val, top) => {
    const m = x && byId.get(x.id);
    const inner = `<span class="cr-k-ic"><img class="cr-k-art" src="./assets/crew/king-${art}.webp" alt="" width="96" height="96" decoding="async"></span><span class="cr-k-label">${label}</span><b>${m ? `${ava(m)}<span>${nameOf(m, x.id === me)}</span>` : '아직 없음'}</b>${m ? `<em>${val}</em>` : '<em>&nbsp;</em>'}<small>${KING_WHY[label]}</small>`;
    return m ? `<a class="cr-king ${top ? 'gold' : ''}" href="${href(x.id)}">${inner}</a>` : `<div class="cr-king none">${inner}</div>`;
  };
  const kings = `<div class="cr-kings">
      ${king('days', '출석왕', days[0], days[0] ? `${days[0].days}일` : '', true)}
      ${king('growth', '증량왕', grow.ranked[0], grow.ranked[0] ? pct(grow.ranked[0].pct) : '')}
      ${king('upper', '상체왕', upper[0], upper[0] ? vol(upper[0].vol) : '')}
      ${king('lower', '하체왕', lower[0], lower[0] ? vol(lower[0].vol) : '')}
    </div>`;

  const top3 = list.slice(0, 3);
  const pod = [top3[1], top3[0], top3[2]].map((x, i) => {
    if (!x) return '<div class="cr-pd empty"></div>';
    const m = byId.get(x.id);
    const place = [2, 1, 3][i];
    return `<a class="cr-pd p${place}" href="${href(x.id)}" aria-label="${x.rank}위 ${esc(m.nickname)}">
      <span class="cr-pd-ava">${x.rank === 1 ? '<i class="cr-crown" aria-hidden="true">👑</i>' : ''}${ava(m)}</span>
      <b class="cr-pd-nm">${esc(m.nickname)}</b><span class="cr-pd-vl">${big(x)}</span><span class="cr-pd-bar">${x.rank}</span></a>`;
  }).join('');

  const row = x => {
    const m = byId.get(x.id);
    const sub = subOf(x);
    return `<li><a class="cr-row ${x.id === me ? 'me' : ''}" href="${href(x.id)}"><span class="cr-rk">${x.rank}</span>${ava(m)}
      <span class="cr-mn"><b>${nameOf(m, x.id === me)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
      <span class="cr-nb ${st.cat === 'growth' ? (x.pct > 0 ? 'up' : 'flat') : ''}">${big(x)}</span></a></li>`;
  };
  const outRow = (m, why) => `<li><a class="cr-row out" href="${href(m.id)}"><span class="cr-rk">–</span>${ava(m)}
      <span class="cr-mn"><b>${nameOf(m, m.id === me)}</b><small>${why}</small></span><span class="cr-nb"></span></a></li>`;
  const ranked = new Set(list.map(x => x.id));
  const rest = shown.filter(m => !ranked.has(m.id));
  const short = new Map(grow.short.map(x => [x.id, x.n]));
  const why = m => {
    if (st.cat === 'growth') return short.has(m.id) ? `지난달과 비교할 종목이 부족해요 (${short.get(m.id)}/${MIN_GROWTH_EXERCISES})` : '이 달 기록 없음';
    if (st.cat === 'days') return '이 달 기록 없음';
    const label = st.cat === 'upper' ? '상체' : st.cat === 'lower' ? '하체' : st.part;
    return `이 달 ${esc(label)} 무게 운동 없음`;
  };

  const chips = CATS.map(([v, l]) => `<button type="button" class="cr-chip ${st.cat === v ? 'on' : ''}" data-action="rank-cat" data-v="${v}" aria-pressed="${st.cat === v}">${l}</button>`).join('');
  const parts = st.cat === 'part' ? `<div class="cr-parts" role="group" aria-label="부위">${PART_GROUPS.map(([k]) => `<button type="button" class="${st.part === k ? 'on' : ''}" data-action="rank-part" data-v="${k}" aria-pressed="${st.part === k}">${k}</button>`).join('')}</div>` : '';
  const rule = st.cat === 'part' ? RULES.part(st.part) : RULES[st.cat];
  const sameMonth = st.month === cur;

  const kingsPage = `<section class="cm-activity cr cr-kpage${rows && days.length ? fxOf() : ''}" aria-label="이달의 왕">
    <header class="cr-head"><b>${icon('trophy')} ${mo}월의 왕</b>
      <span class="cr-mon">
        <button type="button" data-action="rank-month" data-v="-1" aria-label="이전 달" ${st.month <= oldest ? 'disabled' : ''}>${icon('back')}</button>
        <em>${y !== Number(cur.slice(0, 4)) ? `${y}년 ` : ''}${mo}월</em>
        <button type="button" class="flip" data-action="rank-month" data-v="1" aria-label="다음 달" ${sameMonth ? 'disabled' : ''}>${icon('back')}</button>
      </span></header>
    ${st.err ? `<p class="cm-sec-empty">${esc(st.err)} <button type="button" class="link" data-action="rank-retry">다시 시도</button></p>` : ''}
    ${rows ? kings : '<div class="loading">불러오는 중…</div>'}
    <p class="cr-note">${sameMonth ? `${shortDate(today)}까지 기록 · 달이 끝날 때까지 바뀔 수 있어요` : `${mo}월 최종 결과`}</p>
  </section>`;
  const after = list.slice(3);
  const boardPage = `<section class="cm-activity cr cr-board" aria-label="크루 랭킹">
    <header class="cr-head"><b>${icon('trophy')} ${mo}월 랭킹</b>
      <button type="button" class="cr-info ${st.rule ? 'on' : ''}" data-action="rank-rule" aria-expanded="${st.rule}">${st.rule ? '기준 닫기' : '순위 기준'}</button></header>
    <div class="cr-chips" role="group" aria-label="랭킹 종류">${chips}</div>
    ${parts}
    ${st.rule ? `<p class="cr-rule">${rule}</p>` : ''}
    ${!rows ? '<div class="loading">불러오는 중…</div>' : `
      ${list.length ? `<div class="cr-pod">${pod}</div>` : '<p class="cm-sec-empty">이 달에는 아직 순위에 든 멤버가 없어요.</p>'}
      <ul class="cr-list">${after.map(row).join('')}${rest.map(m => outRow(m, why(m))).join('')}${hidden.map(m => outRow(m, `${icon('lock')} 기록 숨김 · 순위에서 빠짐`)).join('')}</ul>`}
  </section>`;
  return [kingsPage, boardPage];
}

/** 랭킹 버튼들 — 처리했으면 true(다시 그리기) */
export function rankAction(action, el) {
  switch (action) {
    case 'rank-cat': st.cat = el.dataset.v; return true;
    case 'rank-part': st.part = el.dataset.v; return true;
    case 'rank-month': st.month = prevMonth(st.month || todayKey().slice(0, 7), Number(el.dataset.v)); return true;
    case 'rank-retry': st.err = ''; st.rows.delete(st.month); return true;
    case 'rank-rule': st.rule = !st.rule; return true;
    default: return null;
  }
}
