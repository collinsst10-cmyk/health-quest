// 크루 → 모임: 헬스장에서 같이 운동할 날 정하기 (2026-12-16 사용자 요청, 방법은 Claude가 정함)
// ① 누군가 후보 날짜·시간(1~4개)을 올린다 → 크루 모두에게 알림
// ② 각자 되는 후보에 「돼요」 → 올린 사람이 가장 많은 후보로 「이 날로」 확정 → 다시 알림
// ③ 확정된 모임은 「갈게요」로 참석. 크루 달력의 그날 칸에 📅 가 뜬다.
// 화면은 모임 하나가 한 화면(한 번 넘기면 다음 모임) — 스크롤 없이 한눈에 (사용자 규칙)
// 서버: supabase/meetup.sql (create_meetup·vote_meetup·fix_meetup·cancel_meetup)
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { openSheet, renderSheet, closeSheet, choose, confirmSheet } from '../ui/sheet.js';
import { todayKey, addDays, parseKey, DOW } from '../utils/date.js';
import * as S from '../social/social.js';
import { MEET_TITLES, MEET_TIMES, MEET_DAYS, slotStats, goingIds, needsMyVote, sortMeetups, whenParts, timeLabel, dday, buildSlots, meetDays } from '../utils/meetup.js';

export const meet = { list: null, loading: false, err: '', busy: new Set() };

export function resetMeetups() { meet.list = null; meet.err = ''; }

export function loadMeetups(force = false) {
  if (meet.loading || (meet.list && !force)) return;
  if (typeof S.loadMeetups !== 'function') { meet.list = []; return; }
  meet.loading = true; meet.err = '';
  S.loadMeetups()
    .then(rows => { meet.list = rows || []; })
    .catch(e => { meet.err = /crew_meetups|42P01|PGRST20/.test(`${e?.code} ${e?.message}`) ? 'soon' : S.errText(e); if (!meet.list) meet.list = []; })
    .finally(() => { meet.loading = false; S.notify(); });
}

const me = () => S.social.user?.id;
/** 크루 탭 「모임」 옆 숫자: 내가 아직 안 고른 투표 */
export const meetBadge = () => (meet.list ? sortMeetups(meet.list, me()).filter(m => needsMyVote(m, me())).length : 0);
/** 크루 달력용: 날짜 → 확정 모임 */
export const meetCalendar = () => meetDays(meet.list ? sortMeetups(meet.list, me(), 0) : []);

const avaRow = (ids, byId, ava, max = 4) => {
  const ps = ids.map(id => byId.get(id)).filter(Boolean);
  return `<span class="mt-avas">${ps.slice(0, max).map(p => ava(p)).join('')}${ps.length > max ? `<i>+${ps.length - max}</i>` : ''}</span>`;
};

function head(m, byId, ava, label) {
  const host = byId.get(m.host) || { nickname: '크루' };
  return `<header class="mt-head">${ava(host)}
    <span class="mt-head-txt"><small>${esc(host.nickname)}님 · ${label}</small><b>${esc(m.title)}</b></span>
    ${m.host === me() ? `<button type="button" class="mt-more" data-action="mt-menu" data-id="${esc(m.id)}" aria-label="모임 메뉴">⋯</button>` : ''}</header>`;
}

/** 투표 중인 모임 한 장 */
function openCard(m, byId, ava, members) {
  const rows = slotStats(m);
  const mine = me();
  const host = m.host === mine;
  const voted = new Set((m.crew_meetup_votes || []).map(v => v.user_id));
  const wait = members.filter(p => !voted.has(p.id));
  const busy = meet.busy.has(m.id);
  return `<section class="mt-card open" aria-label="모임 투표: ${esc(m.title)}">
    ${head(m, byId, ava, '날짜 투표 중')}
    <p class="mt-ask">${host ? '가장 많이 고른 날을 <b>「이 날로」</b> 정해 주세요' : '되는 날을 <b>모두</b> 눌러 주세요'}</p>
    <ul class="mt-slots">${rows.map(r => {
      const w = whenParts(r.at), on = r.ids.has(mine);
      return `<li class="${on ? 'on' : ''} ${r.best ? 'best' : ''}">
        <button type="button" class="mt-slot" data-action="mt-vote" data-id="${esc(m.id)}" data-v="${r.i}" aria-pressed="${on}" ${busy ? 'disabled' : ''}
          aria-label="${esc(`${w.date} ${w.dow}요일 ${w.time}, ${r.n}명 돼요${on ? ', 나도 돼요' : ''}`)}">
          <span class="mt-date ${w.sun ? 'sun' : w.sat ? 'sat' : ''}"><b>${w.date}</b><small>${w.dow}</small></span>
          <span class="mt-slot-main"><b>${w.time}</b><span>${r.best ? '<i class="mt-best">가장 많아요</i>' : ''}${avaRow([...r.ids], byId, ava)}</span></span>
          <span class="mt-n"><b>${r.n}</b>명</span>
          <span class="mt-check" aria-hidden="true">${on ? '✓' : ''}</span>
        </button>
        ${host ? `<button type="button" class="mt-fix" data-action="mt-fix" data-id="${esc(m.id)}" data-v="${r.i}" ${r.n ? '' : 'disabled'}>이 날로</button>` : ''}
      </li>`;
    }).join('')}</ul>
    <p class="mt-wait">${wait.length ? `아직 안 고른 멤버 <b>${wait.length}명</b> · ${wait.slice(0, 5).map(p => esc(p.nickname)).join(', ')}${wait.length > 5 ? ' …' : ''}` : '🙌 크루 모두 골랐어요'}</p>
  </section>`;
}

/** 확정된 모임 한 장 */
function fixedCard(m, byId, ava) {
  const at = m.slots[m.fixed], w = whenParts(at), d = new Date(at);
  const going = goingIds(m), on = going.includes(me());
  const busy = meet.busy.has(m.id);
  const dd = dday(at);
  return `<section class="mt-card fixed" aria-label="확정된 모임: ${esc(m.title)}">
    ${head(m, byId, ava, '날짜 확정')}
    <div class="mt-big ${dd === '오늘' ? 'today' : ''}">
      <em>${dd}</em>
      <b>${d.getMonth() + 1}월 ${d.getDate()}일 ${w.dow}요일</b>
      <span>${w.time} · YONGWON GYM</span>
    </div>
    <div class="mt-going">
      <small>🙋 갈게요 <b>${going.length}명</b></small>
      ${going.length ? `<ul>${going.slice(0, 8).map(id => byId.get(id)).filter(Boolean).map(p => `<li>${ava(p, p.id === me() ? 'mine' : '')}<span>${esc(p.nickname)}</span></li>`).join('')}${going.length > 8 ? `<li class="mt-plus"><b>+${going.length - 8}</b></li>` : ''}</ul>` : '<p>아직 아무도 없어요. 먼저 「갈게요」를 눌러 보세요</p>'}
    </div>
    <button type="button" class="mt-go ${on ? 'on' : ''}" data-action="mt-vote" data-id="${esc(m.id)}" data-v="${m.fixed}" aria-pressed="${on}" ${busy ? 'disabled' : ''}>
      ${on ? '✓ 갈게요 <small>못 가게 되면 다시 누르기</small>' : '🙋 갈게요'}</button>
  </section>`;
}

function emptyCard() {
  return `<section class="mt-card mt-empty" aria-label="크루 모임">
    <div class="mt-empty-ico" aria-hidden="true">📅</div>
    <h2>크루와 만날 날 정하기</h2>
    <ol class="mt-steps">
      <li><b>1</b><span>되는 날짜·시간을 <em>후보</em>로 올려요</span></li>
      <li><b>2</b><span>크루에게 알림이 가고, 각자 <em>돼요</em>를 눌러요</span></li>
      <li><b>3</b><span>가장 많은 날로 <em>확정</em>하면 달력에 📅</span></li>
    </ol>
    <button type="button" class="mt-new big" data-action="mt-new">📅 만날 날 물어보기</button>
  </section>`;
}

/**
 * 모임 탭의 쪽들 — 모임 하나가 한 화면. 답: [{ html, name }]
 * members: 크루 멤버(이미 불러온 것), ava: 동그란 프로필
 */
export function meetPages({ members, ava }) {
  loadMeetups();
  if (meet.err === 'soon') return [{ name: '모임', html: '<section class="mt-card mt-empty"><div class="mt-empty-ico" aria-hidden="true">📅</div><h2>모임 기능을 준비 중이에요</h2><p class="mt-wait">서버 설정이 끝나면 열려요.</p></section>' }];
  if (meet.err && !meet.list?.length) return [{ name: '모임', html: `<section class="mt-card mt-empty"><p class="mt-wait">${esc(meet.err)}</p><button type="button" class="mt-new" data-action="mt-retry">다시 시도</button></section>` }];
  if (!meet.list || !members) return [{ name: '모임', html: '<div class="loading">불러오는 중…</div>' }];
  const byId = new Map(members.map(p => [p.id, p]));
  const list = sortMeetups(meet.list, me());
  if (!list.length) return [{ name: '새 모임', html: emptyCard() }];
  return list.map(m => ({ name: m.title, html: m.fixed == null ? openCard(m, byId, ava, members) : fixedCard(m, byId, ava) }));
}

/** 모임이 있을 때 쪽 위에 붙는 한 줄 */
export const meetTopBar = () => (meet.list && sortMeetups(meet.list, me()).length && meet.err !== 'soon'
  ? '<div class="mt-bar"><button type="button" class="mt-new" data-action="mt-new">＋ 만날 날 물어보기</button></div>' : '');

// ---------- 버튼 ----------
const findM = id => meet.list?.find(m => m.id === id);
const fail = e => toast(String(S.errText(e)).replace(/^meetup:\s*/, ''), 'warn');

function vote(m, slot) {
  const mine = me();
  const votes = m.crew_meetup_votes || (m.crew_meetup_votes = []);
  const on = !votes.some(v => v.user_id === mine && v.slot === slot);
  // 화면은 바로 바꾸고, 서버가 거절하면 되돌린다
  m.crew_meetup_votes = on ? [...votes, { user_id: mine, slot }] : votes.filter(v => !(v.user_id === mine && v.slot === slot));
  meet.busy.add(m.id);
  S.voteMeetup(m.id, slot, on)
    .then(() => { if (m.fixed != null) toast(on ? '🙋 갈게요! 그날 봐요' : '참석을 취소했어요'); })
    .catch(e => { m.crew_meetup_votes = votes; fail(e); })
    .finally(() => { meet.busy.delete(m.id); S.notify(); });
}

/** 모임 탭 버튼 처리 — 다시 그려야 하면 true */
export function meetAction(action, el) {
  const m = findM(el.dataset.id);
  switch (action) {
    case 'mt-new': openCreate(); return false;
    case 'mt-retry': resetMeetups(); loadMeetups(); return true;
    case 'mt-vote': if (m && !meet.busy.has(m.id)) vote(m, +el.dataset.v); return true;
    case 'mt-fix': {
      if (!m) return false;
      const w = whenParts(m.slots[+el.dataset.v]);
      confirmSheet('이 날로 정할까요?', `${w.date}(${w.dow}) ${w.time}로 확정하고 크루 모두에게 알려요. 이 날 「돼요」를 누른 사람은 그대로 「갈게요」가 돼요.`, { ok: '확정하고 알리기' }).then(ok => {
        if (!ok) return;
        S.fixMeetup(m.id, +el.dataset.v).then(() => { m.fixed = +el.dataset.v; toast('📅 날짜를 정했어요. 크루에게 알렸어요'); }).catch(fail).finally(() => S.notify());
      });
      return false;
    }
    case 'mt-menu': {
      if (!m) return false;
      choose(m.title, [
        ...(m.fixed != null && m.slots.length > 1 ? [{ label: '다시 날짜 투표로', icon: 'refresh', value: 'reopen', hint: '확정을 풀고 후보 투표로 돌아가요' }] : []),
        { label: '모임 취소', icon: 'trash', value: 'cancel', danger: true },
      ]).then(async v => {
        try {
          if (v === 'reopen') { await S.fixMeetup(m.id, null); m.fixed = null; toast('다시 투표 중이에요'); }
          if (v === 'cancel' && await confirmSheet('모임 취소', `「${m.title}」 모임을 지울까요? 크루 화면에서 사라져요.`, { ok: '모임 취소', danger: true })) {
            await S.cancelMeetup(m.id); meet.list = meet.list.filter(x => x.id !== m.id); toast('모임을 취소했어요');
          }
        } catch (e) { fail(e); }
        S.notify();
      });
      return false;
    }
    default: return false;
  }
}

// ---------- 만들기 시트 ----------
function openCreate() {
  const today = todayKey();
  const days = Array.from({ length: MEET_DAYS }, (_, i) => addDays(today, i));
  const f = { title: 0, custom: '', dates: new Set(), times: new Set(['19:00']), own: '', sending: false };
  const titleText = () => (f.title < 0 ? f.custom.trim() : MEET_TITLES[f.title]) || MEET_TITLES[0];
  const allTimes = () => [...f.times, ...(f.own ? [f.own] : [])];
  const plan = () => buildSlots([...f.dates], allTimes());
  openSheet({
    title: '만날 날 물어보기',
    render: () => {
      const p = plan();
      return `<div class="mt-form">
        <div class="mt-f-row"><span class="mt-f-label">무엇을</span>
          <div class="pk-chips mt-chips" role="group" aria-label="모임 이름">${MEET_TITLES.map((t, i) => `<button type="button" class="${f.title === i ? 'on' : ''}" aria-pressed="${f.title === i}" data-action="f-title" data-v="${i}">${esc(t)}</button>`).join('')}
            <button type="button" class="${f.title < 0 ? 'on' : ''}" aria-pressed="${f.title < 0}" data-action="f-title" data-v="-1">✏️ 직접</button></div>
          ${f.title < 0 ? `<input id="mt-custom" class="input mt-input" maxlength="30" placeholder="예: 어깨 같이 털어요" value="${esc(f.custom)}" autofocus>` : ''}</div>
        <div class="mt-f-row"><span class="mt-f-label">날짜 <small>여러 개 골라도 돼요</small></span>
          <div class="mt-days" role="group" aria-label="날짜 고르기">${days.map(d => {
            const dt = parseKey(d), dw = dt.getDay();
            return `<button type="button" class="${f.dates.has(d) ? 'on' : ''} ${dw === 0 ? 'sun' : dw === 6 ? 'sat' : ''}" aria-pressed="${f.dates.has(d)}" data-action="f-date" data-v="${d}"
              aria-label="${dt.getMonth() + 1}월 ${dt.getDate()}일 ${DOW[dw]}요일"><small>${d === today ? '오늘' : DOW[dw]}</small><b>${dt.getDate()}</b></button>`;
          }).join('')}</div></div>
        <div class="mt-f-row"><span class="mt-f-label">시간</span>
          <div class="pk-chips mt-chips mt-times" role="group" aria-label="시간 고르기">${MEET_TIMES.map(t => `<button type="button" class="${f.times.has(t) ? 'on' : ''}" aria-pressed="${f.times.has(t)}" data-action="f-time" data-v="${t}">${timeLabel(t)}</button>`).join('')}
            <label class="mt-own ${f.own ? 'on' : ''}">직접 <input id="mt-own" type="time" step="600" value="${esc(f.own)}" aria-label="시간 직접 고르기"></label></div></div>
        <p class="mt-plan ${p.err && f.dates.size ? 'warn' : ''}">${p.err && f.dates.size ? esc(p.err)
          : p.slots.length ? `후보 <b>${p.slots.length}개</b> · ${p.slots.map(s => { const w = whenParts(s); return `${w.date}(${w.dow}) ${esc(w.time)}`; }).join(', ')}${p.slots.length === 1 ? ' <i>→ 바로 확정</i>' : ''}`
          : '날짜를 고르면 후보가 여기에 보여요'}</p>
        <button type="button" class="btn primary mt-send" data-action="f-send" ${p.err || f.sending ? 'disabled' : ''}>${f.sending ? '올리는 중…' : p.slots.length === 1 ? '📅 이 날 만나요 · 크루에게 알리기' : '📅 크루에게 물어보기'}</button>
        <p class="mt-note">크루 모두에게 알림이 가요 (크루 알림을 켠 멤버)</p>
      </div>`;
    },
    onInput: (el, _root, changed) => {
      if (el.id === 'mt-custom') { f.custom = el.value; return false; }
      // 아이폰 시간 휠은 돌리는 동안 input이 계속 온다 → 다 고른 뒤(change)에만 다시 그린다
      if (el.id === 'mt-own') { f.own = el.value; return !!changed; }
      return false;
    },
    onAction: (a, el) => {
      const v = el.dataset.v;
      if (a === 'f-title') { f.title = +v; return true; }
      if (a === 'f-date') { if (f.dates.has(v)) f.dates.delete(v); else f.dates.add(v); return true; }
      if (a === 'f-time') { if (f.times.has(v)) f.times.delete(v); else f.times.add(v); return true; }
      if (a !== 'f-send' || f.sending) return false;
      const p = plan();
      if (p.err) { toast(p.err, 'warn'); return false; }
      if (f.title < 0 && !f.custom.trim()) { toast('모임 이름을 써 주세요', 'warn'); return false; }
      f.sending = true;
      S.createMeetup(titleText(), p.slots).then(() => {
        closeSheet(true);
        toast(p.slots.length === 1 ? '📅 모임을 올렸어요. 크루에게 알렸어요' : '📅 크루에게 물어봤어요');
        resetMeetups(); loadMeetups();
      }).catch(e => { f.sending = false; fail(e); renderSheet(); });
      return true;
    },
  });
}
