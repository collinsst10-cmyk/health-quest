// COMMUNITY(크루) — 앱 회원 모두의 운동 기록, 공유 피드, 공동 목표 (Supabase).
// 앱을 쓰는 사람은 모두 지인이라 친구 맺기 없이 서로의 기록을 본다(사용자 결정, 2026-12-05). 「숨김」으로 둔 사람은 빠진다.
// 서버가 설정되지 않았거나 로그아웃 상태여도 이 기기에서 동작하는 기능(텍스트 공유·루틴 코드)은 그대로 쓸 수 있다.
// 화면의 버튼 표시는 편의일 뿐이고, 누가 무엇을 보고 쓸 수 있는지는 서버 RLS 정책이 결정한다.
import { confirmLogout } from './login.js';
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { openSheet, promptSheet, confirmSheet, choose, closeSheet } from '../ui/sheet.js';
import { doneSessions, sessionSummary, e1rm } from '../workout/calc.js';
import { routines as R, getState, updateSettings } from '../workout/state.js';
import { shareText } from '../ui/share.js';
import { shareSummary } from './training.js';
import { sessionRow, prLabel } from './shared.js';
import { dur, vol as volU, w as wU, dist, secText, partTag, inKg } from '../ui/format.js';

// 크루 화면의 무게는 기록 설정(kg/lb)과 상관없이 항상 kg — 멤버끼리 바로 비교되게
const vol = kg => inKg(() => volU(kg));
const w = kg => inKg(() => wU(kg));
import { addDays, todayKey, parseKey, shortDate, DOW, last7 } from '../utils/date.js';
import { weekDays } from '../social/payload.js';
import { openShare, SCOPES } from './shareSheet.js';
import * as S from '../social/social.js';
import { calendarPages, calendarAction, resetCalendar, fitCalendar } from './crewCalendar.js';
import { rankSection, rankPages, rankAction, resetRank, watchKings } from './crewRank.js';
import { pokeButton, openPoke, crewPushRow, toggleCrewPush } from './poke.js';
import { meetPages, meetAction, meetTopBar, meetBadge, loadMeetups, resetMeetups } from './meetup.js';
import { chatView, chatAction, leaveChat } from './chat.js';

const { social, notify, errText } = S;
// 회원끼리만 쓰는 앱이라 「친구 공개」와 「전체 공개」는 같다 → 공개 / 숨김 두 가지로 보여 준다
const SCOPE_LABEL = { public: '공개', friends: '공개', private: '숨김' };
const PRIVACY_LABEL = SCOPE_LABEL;
const VIS_ICON = { public: 'community', friends: 'community', private: 'lock' };

const blank = () => ({
  uid: null,
  tab: 'cal', // 크루 탭은 달력 · 채팅 · 모임 · 멤버 (2026-12-15 피드·함께 목표는 뺌, 2026-12-16 「모임」, 2026-12-19 카톡 단톡방 같은 「채팅」 추가)
  feed: { items: null, loading: false, more: true, err: '' },
  crew: { members: null, checkins: [], summary: true, loading: false, err: '', p: null },
  goals: { data: null, checkins: [], loading: false, err: '' },
  detail: { id: null, profile: null, posts: null, records: [], loading: false, err: '' },
  auth: { mode: 'in', busy: false, err: '', msg: '' },
  invite: { code: null, busy: false },
  open: new Set(),
});
let ui = blank();

// ---------- 공용 조각 ----------
const ava = (p, cls = '') => `<span class="ava ${cls}">${p?.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc((p?.nickname || '?').slice(0, 1))}</span>`;
const userLink = p => `<a href="#/community?user=${encodeURIComponent(p.id)}" class="u-link">${ava(p)}<b>${esc(p.nickname)}</b></a>`;

function ago(iso) {
  const t = new Date(iso), s = (Date.now() - t) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  return t.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

function bestText(x) {
  const b = x.best;
  if (!b) return '';
  if (x.track === 'wr') return `${w(b.kg)} × ${b.reps}`;
  if (x.track === 'bw') return `${b.kg ? `+${w(b.kg)} × ` : ''}${b.reps}회`;
  if (x.track === 'cardio') return [b.sec ? dur(b.sec) : '', b.km ? dist(b.km) : ''].filter(Boolean).join(' · ');
  return b.sec ? secText(b.sec) : '';
}
const prVal = (k, v) => (k === 'e1rm' || k === 'kg' ? w(v) : k === 'reps' ? `${v}회` : k === 'sec' ? secText(v) : k === 'km' ? dist(v) : v);

const thisWeek = () => last7(todayKey()); // 「이번 주」가 아니라 최근 7일(오늘 포함) — 사용자 결정

// ---------- 데이터 불러오기 ----------
function guard(slot, fn) {
  if (slot.loading) return slot.p;
  slot.loading = true; slot.err = '';
  slot.p = fn().catch(e => { slot.err = errText(e); }).finally(() => { slot.loading = false; notify(); });
  return slot.p;
}
const CREW_SINCE = () => addDays(todayKey(), -27); // 최근 4주(28일, 오늘 포함)
function loadCrew(force = false) {
  const c = ui.crew;
  if (c.members && !force) return Promise.resolve();
  return guard(c, async () => {
    const r = await S.loadCrew(CREW_SINCE());
    Object.assign(c, { members: r.members, checkins: r.checkins, summary: r.crew });
  });
}
function loadFeed(reset = true) {
  const f = ui.feed;
  return guard(f, async () => {
    const offset = reset ? 0 : (f.items?.length || 0);
    const rows = await S.loadFeed({ scope: 'all', offset });
    f.items = reset ? rows : [...(f.items || []), ...rows];
    f.more = rows.length === S.PAGE;
  });
}
function loadGoals() {
  const g = ui.goals;
  return guard(g, async () => {
    loadCrew();
    const data = await S.loadGoals();
    const ids = [...new Set(data.goals.flatMap(x => x.goal_members.map(m => m.user_id)))];
    g.checkins = await S.loadCheckins(ids, thisWeek()[0]);
    g.data = data;
  });
}
function loadDetail(id) {
  const d = ui.detail;
  if (d.id !== id) Object.assign(d, { id, profile: null, posts: null, records: [], err: '' });
  return guard(d, async () => {
    d.profile = await S.getProfile(id);
    if (!d.profile) throw new Error('사용자를 찾을 수 없습니다');
    [d.records, d.posts] = await Promise.all([S.loadMemberRecords(id, addDays(todayKey(), -83)), S.loadFeed({ scope: 'user', userId: id })]);
  });
}
function refreshTab() {
  if (ui.tab === 'feed') { loadFeed(); loadCrew(true); }
  if (ui.tab === 'members') { resetRank(); loadCrew(true); }
  if (ui.tab === 'cal') { resetCalendar(); loadCrew(true); resetMeetups(); }
  if (ui.tab === 'meet') { resetMeetups(); loadCrew(true); }
  if (ui.tab === 'goals') loadGoals();
  if (ui.tab === 'chat') S.loadChat(true);
}

// ---------- 서버 미설정 · 로그아웃 ----------
function localTools(st) {
  const last = doneSessions(st.sessions).pop();
  return `<section class="panel">
    <h2 class="block-title">이 기기에서 바로 쓰기</h2>
    <div class="btn-row wrap">
      ${last ? `<button type="button" class="btn ghost" data-action="share-last">${icon('share')} 최근 운동 공유</button>` : ''}
      <button type="button" class="btn ghost" data-action="import">${icon('download')} 루틴 코드 가져오기</button>
      <a href="#/routine" class="btn ghost">${icon('routine')} 내 루틴</a>
    </div>
    <p class="muted sm">루틴 메뉴의 ⋯ → 공유 코드로 친구에게 루틴을 보낼 수 있습니다. 로그인 없이 메신저로 주고받는 방식입니다.</p>
  </section>`;
}

function offView(st) {
  return `<section class="panel soon">
      <h2 class="block-title">친구 · 피드 · 공동 목표 <span class="tag">서버 미연결</span></h2>
      <p class="muted">이 사이트에 커뮤니티 서버가 아직 연결되지 않아 계정·친구·피드 기능을 사용할 수 없습니다. 운동 기록은 이 기기에만 저장되며 외부로 전송되지 않습니다.</p>
      <p class="muted sm">사이트 관리자: <code>docs/COMMUNITY_SETUP.md</code> 의 순서대로 Supabase 프로젝트를 만들고 <code>js/config.js</code> 에 주소와 공개 키를 넣으면 켜집니다.</p>
    </section>
    ${localTools(st)}`;
}

function authView(st) {
  return `<section class="panel auth-panel">
      <h2 class="block-title">로그인이 필요합니다</h2>
      <p class="muted sm">친구·피드·공동 목표는 로그인한 뒤 쓸 수 있습니다.</p>
      <button type="button" class="btn primary wide" data-action="reload">로그인 화면으로</button>
    </section>
    ${localTools(st)}`;
}

// ---------- 피드 ----------
function postCard(p) {
  const me = social.user.id;
  const mine = p.user_id === me;
  const author = p.author || { id: p.user_id, nickname: '(알 수 없음)' };
  const liked = (p.post_likes || []).some(l => l.user_id === me);
  const cs = p.post_comments || [];
  const open = ui.open.has(p.id);
  const shown = open ? cs : cs.slice(-2);
  return `<article class="post ${p.visibility === 'private' ? 'is-hidden' : ''}" data-post="${p.id}">
    <header class="post-head">${userLink(author)}
      <span class="post-meta">${esc(ago(p.created_at))}${mine ? '' : ` · <span title="${SCOPE_LABEL[p.visibility]}">${icon(VIS_ICON[p.visibility])}</span>`}</span>
      ${mine ? `<button type="button" class="cm-vis v-${p.visibility}" data-action="post-vis" data-id="${p.id}" aria-label="공개 범위: ${SCOPE_LABEL[p.visibility]} (바꾸기)">${icon(VIS_ICON[p.visibility])}${SCOPE_LABEL[p.visibility]}</button>` : ''}
      ${mine ? `<button type="button" class="icon-btn sm" data-action="post-menu" data-id="${p.id}" aria-label="게시물 메뉴">${icon('dots')}</button>` : ''}
    </header>
    ${mine && p.visibility === 'private' ? '<p class="cm-hidden-note">숨긴 게시물이에요. 나만 볼 수 있어요.</p>' : ''}
    <h3 class="post-title">${esc(p.title)} <small>${esc(shortDate(p.workout_date))} (${DOW[parseKey(p.workout_date).getDay()]})</small></h3>
    <div class="post-stats">
      <span><small>시간</small><b>${dur(p.duration_sec)}</b></span>
      <span><small>종목</small><b>${p.exercise_count}</b></span>
      <span><small>세트</small><b>${p.set_count}</b></span>
      ${+p.volume_kg ? `<span><small>볼륨</small><b>${vol(+p.volume_kg)}</b></span>` : ''}
      ${+p.cardio_km ? `<span><small>거리</small><b>${dist(+p.cardio_km)}</b></span>` : ''}
    </div>
    ${p.parts?.length ? `<div class="chips wrap">${p.parts.map(partTag).join('')}</div>` : ''}
    ${p.prs?.length ? `<ul class="post-prs">${p.prs.map(e => `<li><span class="pr-badge sm">PR</span>${esc(e.name)} ${prLabel(e.kind)} <b>${prVal(e.kind, e.value)}</b></li>`).join('')}</ul>` : ''}
    ${(p.exercises || []).length ? `<details class="post-ex-wrap"><summary>운동 ${p.exercises.length}개 보기</summary><ul class="post-ex">${p.exercises.map(x => `<li><span>${esc(x.name)}</span><small>${x.sets}세트${bestText(x) ? ` · ${esc(bestText(x))}` : ''}</small></li>`).join('')}</ul></details>` : ''}
    ${p.photo ? `<img class="post-photo" src="${esc(p.photo)}" alt="운동 사진" loading="lazy">` : ''}
    ${p.note ? `<p class="post-note">${esc(p.note)}</p>` : ''}
    <div class="post-actions">
      <button type="button" class="pa ${liked ? 'on' : ''}" data-action="like" data-id="${p.id}" aria-pressed="${liked}">${icon('heart')} ${(p.post_likes || []).length || ''}<span class="sr">좋아요</span></button>
      <button type="button" class="pa" data-action="comments" data-id="${p.id}">${icon('comment')} ${cs.length || ''}<span class="sr">댓글</span></button>
      ${p.routine_code && !mine ? `<button type="button" class="pa push" data-action="import-post" data-id="${p.id}">${icon('download')} 루틴 가져오기</button>` : ''}
    </div>
    ${cs.length || open ? `<div class="comments">
      ${cs.length > shown.length ? `<button type="button" class="link sm" data-action="comments" data-id="${p.id}">댓글 ${cs.length}개 모두 보기</button>` : ''}
      ${shown.map(c => `<div class="cmt"><b>${esc(c.author?.nickname || '')}</b> <span>${esc(c.body)}</span> <small>${esc(ago(c.created_at))}</small>
        ${c.user_id === me || mine ? `<button type="button" class="icon-btn xs" data-action="del-comment" data-id="${c.id}" data-post="${p.id}" aria-label="댓글 삭제">${icon('x')}</button>` : ''}</div>`).join('')}
      ${open ? `<form class="cmt-form" data-form="comment" data-id="${p.id}"><input id="cmt-${p.id}" name="body" class="input sm" maxlength="300" placeholder="댓글 달기" required><button class="btn primary sm">등록</button></form>` : ''}
    </div>` : ''}
  </article>`;
}

/** 피드 맨 위: 최근 운동을 바로 공유 */
function shareCard() {
  const last = doneSessions(getState().sessions).pop();
  if (!last) return '';
  const posted = social.posted.has(last.id);
  const sm = sessionRowStats(last);
  return `<section class="cm-share ${posted ? 'done' : ''}">
    <div class="cm-share-txt"><small>${posted ? '공유한 최근 운동' : '최근 운동 공유하기'}</small><b>${esc(last.name || '운동')}</b>
      <span>${esc(shortDate(last.date))} (${DOW[parseKey(last.date).getDay()]}) · ${sm}</span></div>
    ${posted ? `<span class="cm-share-ok">${icon('check')} 공유함</span>` : `<button type="button" class="cm-share-go" data-action="share-last">${icon('share')} 공유</button>`}
  </section>`;
}
function sessionRowStats(s) {
  const sm = sessionSummary(s);
  return [sm.durationSec ? dur(sm.durationSec) : '', `${sm.exercises}종목`, `${sm.sets}세트`, sm.volume ? vol(sm.volume) : ''].filter(Boolean).join(' · ');
}

function feedTab() {
  const f = ui.feed;
  if (!f.items && !f.loading && !f.err) loadFeed();
  return `${crewActivity()}
    ${shareCard()}
    <h3 class="cm-sec-title">${icon('share')} 공유한 글</h3>
    ${f.err ? `<div class="empty">${esc(f.err)} <button type="button" class="link" data-action="refresh">다시 시도</button></div>` : ''}
    ${f.items?.length ? `<div class="feed">${f.items.map(postCard).join('')}</div>` : ''}
    ${f.items && !f.items.length ? '<p class="cm-sec-empty">아직 공유한 글이 없어요. 운동을 마치고 <b>공유</b>를 누르면 사진·메모와 함께 여기에 올라가요.</p>' : ''}
    ${f.loading ? '<div class="loading">불러오는 중…</div>' : f.items?.length && f.more ? `<button type="button" class="btn ghost wide" data-action="more">더 보기</button>` : ''}`;
}

/** 공유 현황: 멤버들이 최근 7일 동안 한 운동 (「숨김」 멤버 제외, 최신순) — 피드 첫 화면에서 바로 보이게 */
function crewActivity(max = 0) {
  const c = ui.crew;
  if (!c.members && !c.loading && !c.err) loadCrew();
  const [ws] = thisWeek();
  const byId = new Map((c.members || []).map(m => [m.id, m]));
  const rows = (c.checkins || []).filter(x => x.workout_date >= ws && byId.has(x.user_id) && !isHidden(byId.get(x.user_id)))
    .sort((a, b) => b.workout_date.localeCompare(a.workout_date));
  const people = new Set(rows.map(x => x.user_id)).size;
  const open = !max && ui.open.has('activity');
  const list = open ? rows : rows.slice(0, max || 5);
  const tagged = new Set(); // 「운동 중」은 그 사람의 가장 최근 줄에만
  const row = x => {
    const m = byId.get(x.user_id), sm = x.summary || {};
    const liveNow = S.liveOf(m.id) && !tagged.has(m.id) && tagged.add(m.id);
    const stats = [sm.duration_sec ? dur(sm.duration_sec) : '', sm.set_count ? `${sm.set_count}세트` : '', +sm.volume_kg ? vol(+sm.volume_kg) : ''].filter(Boolean).join(' · ');
    return `<li><a class="cm-act" href="#/community?user=${encodeURIComponent(m.id)}">${ava(m)}
      <span class="cm-act-main"><b>${esc(m.nickname)}${m.id === social.user.id ? ' <i class="cm-me">나</i>' : ''}${liveNow ? ' <i class="cm-live-tag"><i class="cm-live-dot"></i>운동 중</i>' : ''}</b>
        <small>${esc(sm.title || '운동')}${stats ? ` · ${esc(stats)}` : ''}</small></span>
      <span class="cm-act-date">${esc(shortDate(x.workout_date))}<small>${DOW[parseKey(x.workout_date).getDay()]}</small></span></a></li>`;
  };
  return `<section class="cm-activity" aria-labelledby="cm-act-title">
    <div class="cm-act-head"><h3 id="cm-act-title">${icon('community')} 크루 운동 현황</h3><span>최근 7일 · ${people}명 ${rows.length}회</span></div>
    ${c.err ? `<p class="cm-sec-empty">${esc(c.err)} <button type="button" class="link" data-action="refresh">다시 시도</button></p>`
      : !c.members ? '<div class="loading">불러오는 중…</div>'
      : rows.length ? `<ul class="cm-acts">${list.map(row).join('')}</ul>${!max && rows.length > 5 ? `<button type="button" class="cm-act-more" data-action="toggle-activity">${open ? '접기' : `${rows.length - 5}개 더 보기`}</button>` : ''}`
      : '<p class="cm-sec-empty">최근 7일 동안 운동한 멤버가 없어요.</p>'}
    <button type="button" class="cm-act-all" data-action="tab" data-v="members">멤버별 기록·랭킹 보기 ${icon('chevron')}</button>
  </section>`;
}

/** 크루 공용 달력 (멤버 목록을 먼저 불러온 뒤 그 달 기록을 불러온다) */
function crewCalendar() {
  const c = ui.crew;
  if (!c.members && !c.loading && !c.err) loadCrew();
  if (c.err) return `<div class="empty">${esc(c.err)} <button type="button" class="link" data-action="refresh">다시 시도</button></div>`;
  if (!c.members) return '<div class="loading">불러오는 중…</div>';
  return calendarPages({ members: c.members, ava, hidden: isHidden });
}

// ---------- 멤버 ----------
const volOf = rows => rows.reduce((n, c) => n + (+c.summary?.volume_kg || 0), 0);
const isHidden = p => p.share_workouts === 'private' && p.id !== social.user.id;

/**
 * 크루 멤버 목록 (2026-12-15 사용자 요청: 크루 탭은 달력 다음 멤버 목록) — 최근 7일 운동한 날이 많은 순.
 * 누르면 그 멤버 화면(기록·콕 찌르기)으로 간다. 숨김 멤버는 기록 없이 이름만.
 */
function memberList(c) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(thisWeek()[0], i)); // 최근 7일(오늘 포함)
  const me = social.user.id;
  const rows = c.members.map(m => {
    const mine = (c.checkins || []).filter(x => x.user_id === m.id);
    const on = new Set(mine.map(x => x.workout_date));
    const hide = isHidden(m);
    return { m, hide, week: hide ? 0 : days.filter(d => on.has(d)).length, last: hide ? null : [...on].sort().pop() || null, dots: days.map(d => !hide && on.has(d)) };
  }).sort((a, b) => (b.m.id === me) - (a.m.id === me) || b.week - a.week || String(b.last || '').localeCompare(String(a.last || '')));
  const today = todayKey();
  const lastTxt = d => (!d ? '최근 4주 기록 없음' : d === today ? '오늘 운동' : d === addDays(today, -1) ? '어제 운동' : `마지막 ${shortDate(d)}`);
  return `<section class="cm-activity cm-mlist" aria-label="크루 멤버">
    <h2 class="cm-sec-title">${icon('community')} 크루 멤버 <small>${c.members.length}명</small></h2>
    ${crewPushRow(getState().settings)}
    <ul>${rows.map(({ m, hide, week, last, dots }) => `<li class="${m.id === me ? '' : 'pk'}"><a href="#/community?user=${encodeURIComponent(m.id)}">${ava(m, m.id === me ? 'mine' : '')}
      <span class="cm-ml-main"><b>${esc(m.nickname)}${m.id === me ? ' <i class="cm-me">나</i>' : ''}</b><small>${hide ? '기록 숨김' : `최근 7일 ${week}일 · ${lastTxt(last)}`}</small></span>
      <span class="cm-ml-dots" aria-hidden="true">${dots.map(x => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>${icon('chevron', 'cc-go')}</a>${m.id === me ? '' : pokeButton(m, true)}</li>`).join('')}</ul>
    <button type="button" class="cm-link-btn cm-applink" data-action="invite">${icon('link')} 앱 링크 보내기</button>
  </section>`;
}

function weeksGrid(rows) {
  const today = todayKey();
  const start = addDays(today, -27); // 오늘이 맨 아래 줄 오른쪽 끝
  const days = new Set(rows.map(c => c.workout_date));
  return `<div class="wk-grid" role="img" aria-label="최근 4주 운동한 날">
    ${Array.from({ length: 7 }, (_, i) => `<span class="wk-h">${DOW[parseKey(addDays(start, i)).getDay()]}</span>`).join('')}
    ${Array.from({ length: 28 }, (_, i) => { const d = addDays(start, i); return `<span class="wk ${days.has(d) ? 'on' : ''} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}" title="${d}"></span>`; }).join('')}
  </div>`;
}

/** 종목별 최고 기록 (무게×횟수 종목, 추정 1RM이 높은 순) */
function bestLifts(rows) {
  const best = new Map();
  for (const c of rows) for (const x of c.summary?.exercises || []) {
    if (x.track !== 'wr' || !x.best?.kg) continue;
    const e = e1rm(+x.best.kg, +x.best.reps);
    const cur = best.get(x.name);
    if (!cur || e > cur.e) best.set(x.name, { x, e, date: c.workout_date });
  }
  return [...best.values()].sort((a, b) => b.e - a.e).slice(0, 6);
}

function recordRow(c) {
  const sm = c.summary || {};
  const ex = sm.exercises || [];
  const stats = [sm.duration_sec ? dur(sm.duration_sec) : '', ex.length ? `${ex.length}종목` : '', sm.set_count ? `${sm.set_count}세트` : '', +sm.volume_kg ? vol(+sm.volume_kg) : ''].filter(Boolean).join(' · ');
  const head = `<span class="cm-rec-date">${esc(shortDate(c.workout_date))}<small>${DOW[parseKey(c.workout_date).getDay()]}</small></span>
    <span class="cm-rec-main"><b>${esc(sm.title || '운동')}</b><small>${stats || '운동함'}</small></span>`;
  if (!ex.length) return `<li class="cm-rec"><div class="cm-rec-row">${head}</div></li>`;
  return `<li class="cm-rec"><details><summary class="cm-rec-row">${head}${icon('chevron', 'cm-rec-go')}</summary>
    <ul class="post-ex">${ex.map(x => `<li><span>${esc(x.name)}</span><small>${x.sets}세트${bestText(x) ? ` · ${esc(bestText(x))}` : ''}</small></li>`).join('')}</ul></details></li>`;
}

const REC_N = 6; // 멤버 화면 「최근 운동」 쪽에 바로 보이는 줄 수 (한 화면에 들어오게), 나머지는 「전체 보기」 시트

/** 멤버 화면을 쪽으로 (2026-12-19 사용자 요청: 스크롤 대신 한 화면씩) — ① 프로필·4주 ② 최고 기록 ③ 최근 운동 ④ 공유한 글(있을 때) */
function detailPages() {
  const d = ui.detail;
  if (d.err) return { pages: [`<div class="empty-card">${esc(d.err)}</div>`], names: ['멤버'] };
  if (!d.profile) return { pages: ['<div class="loading">불러오는 중…</div>'], names: ['멤버'] };
  const p = d.profile, me = p.id === social.user.id;
  const [ws, we] = thisWeek();
  const four = d.records.filter(c => c.workout_date >= CREW_SINCE());
  const week = d.records.filter(c => c.workout_date >= ws && c.workout_date <= we);
  const hasSummary = d.records.some(c => c.summary && Object.keys(c.summary).length);
  const lifts = bestLifts(d.records);
  const head = `<section class="cm-hero cm-person">
      <div class="cm-hero-top">${ava(p, 'lg')}<div class="cm-hero-name"><small>${me ? 'ME' : 'CREW'}</small><b>${esc(p.nickname)}</b></div>${me ? '' : pokeButton(p)}</div>
      ${isHidden(p) ? '' : `<div class="cm-hero-stats cm-hero-3">
        <div><b>${new Set(week.map(c => c.workout_date)).size}<i>일</i></b><small>최근 7일</small></div>
        <div><b>${new Set(four.map(c => c.workout_date)).size}<i>일</i></b><small>최근 4주</small></div>
        <div><b>${hasSummary ? esc(vol(volOf(four))) : '–'}</b><small>4주 총 무게</small></div>
      </div>`}
    </section>`;
  if (isHidden(p)) return { pages: [`${head}<div class="empty-card">${icon('lock')} 운동 기록을 숨김으로 둔 멤버예요</div>`], names: ['멤버'] };
  const pages = [`${head}<section class="panel cm-weeks"><h2 class="block-title">최근 4주 운동한 날</h2>${weeksGrid(four)}</section>`], names = ['프로필'];
  if (lifts.length) {
    pages.push(`<section class="panel cm-best"><h2 class="block-title">${icon('trophy')} 최고 기록 <span class="muted sm">최근 12주 · 추정 1RM 순</span></h2>
      <ul class="cm-lifts">${lifts.map((l, i) => `<li><i class="cm-lift-rk">${i + 1}</i><span>${esc(l.x.name)}</span><b>${esc(bestText(l.x))}</b><small>${esc(shortDate(l.date))}</small></li>`).join('')}</ul></section>`);
    names.push('최고 기록');
  }
  pages.push(`<section class="panel cm-recent"><h2 class="block-title">최근 운동 <span class="muted sm">최근 12주 ${d.records.length}회</span></h2>
      ${d.loading && !d.records.length ? '<div class="loading">불러오는 중…</div>' : d.records.length ? `<ul class="cm-recs">${d.records.slice(0, REC_N).map(recordRow).join('')}</ul>
      ${d.records.length > REC_N ? `<button type="button" class="cm-act-more" data-action="recs-all">전체 ${Math.min(30, d.records.length)}개 보기</button>` : ''}` : '<div class="empty">최근 12주 동안 기록이 없어요</div>'}
    </section>`);
  names.push('최근 운동');
  if (d.posts?.length) { pages.push(`<section class="panel"><h2 class="block-title">공유한 글</h2><div class="feed">${d.posts.map(postCard).join('')}</div></section>`); names.push('공유한 글'); }
  return { pages, names };
}

// ---------- 공동 목표 ----------
function goalCard(g, profiles) {
  const me = social.user.id;
  const [ws, we] = thisWeek();
  const members = g.goal_members.map(m => m.user_id);
  const rows = members.map(id => ({ id, p: profiles.get(id) || { id, nickname: '(알 수 없음)' }, n: weekDays(ui.goals.checkins, id, ws, we) }))
    .sort((a, b) => b.n - a.n);
  const doneCount = rows.filter(x => x.n >= g.weekly_target).length;
  const all = rows.length && doneCount === rows.length;
  const owner = g.owner === me;
  return `<article class="panel goal ${all ? 'achieved' : ''}">
    <header class="goal-head"><div><h3>${esc(g.title)}</h3><span class="muted sm">주 ${g.weekly_target}회 · ${esc(shortDate(ws))}–${esc(shortDate(we))} · 만든 사람 ${esc((profiles.get(g.owner) || {}).nickname || '')}</span></div>
      ${all ? `<span class="goal-badge">${icon('trophy')} 모두 달성</span>` : `<span class="tag">${doneCount}/${rows.length}명 달성</span>`}
      <button type="button" class="icon-btn sm" data-action="goal-menu" data-id="${g.id}" aria-label="목표 메뉴">${icon('dots')}</button></header>
    <ul class="goal-rows">${rows.map(x => `<li class="${x.n >= g.weekly_target ? 'ok' : ''}">${ava(x.p)}<span class="gr-name">${esc(x.p.nickname)}${x.id === me ? ' <small>(나)</small>' : ''}</span>
      <span class="gr-bar"><i style="--w:${Math.min(100, (x.n / g.weekly_target) * 100)}%"></i></span>
      <b>${x.n}/${g.weekly_target}${x.n >= g.weekly_target ? icon('check', 'gr-ok') : ''}</b>
      ${owner && x.id !== me ? `<button type="button" class="icon-btn xs" data-action="goal-kick" data-id="${g.id}" data-u="${x.id}" aria-label="${esc(x.p.nickname)} 내보내기">${icon('x')}</button>` : '<span></span>'}</li>`).join('')}</ul>
    <p class="muted sm">완료한 운동이 있는 날을 셉니다 (하루 여러 번은 1일). 운동 기록을 비공개로 둔 참여자도 이 목표 안에서는 날짜가 집계됩니다.</p>
  </article>`;
}

function goalsTab() {
  const g = ui.goals;
  if (!g.data && !g.loading && !g.err) loadGoals();
  if (!ui.crew.members && !ui.crew.loading) loadCrew();
  return `<button type="button" class="cm-invite" data-action="goal-new">${icon('plus')} 새 함께 목표 만들기</button>
    ${g.err ? `<div class="empty">${esc(g.err)}</div>` : ''}
    ${g.data ? (g.data.goals.length ? g.data.goals.map(x => goalCard(x, g.data.profiles)).join('')
      : '<div class="empty-card">멤버와 함께할 주간 운동 횟수 목표를 만들어 보세요. 참여자별 최근 7일 달성 현황이 표시됩니다.</div>') : '<div class="loading">불러오는 중…</div>'}`;
}

// ---------- 화면 ----------
function meBar() {
  const m = social.me;
  const [ws, we] = thisWeek();
  const mine = doneSessions(getState().sessions).filter(x => x.date >= ws && x.date <= we);
  const days = new Set(mine.map(x => x.date));
  const weekVol = mine.reduce((n, x) => n + (sessionSummary(x).volume || 0), 0);
  const shareW = getState().settings.shareWorkouts;
  return `<section class="cm-hero">
    <div class="cm-hero-top">${ava(m || { nickname: '?' }, 'lg')}
      <div class="cm-hero-name"><small>CREW</small><b>${esc(m?.nickname || '…')}</b></div>
      <button type="button" class="cm-ibtn" data-action="refresh" aria-label="새로고침">${icon('refresh')}</button>
      <button type="button" class="cm-ibtn" data-action="account" aria-label="계정 메뉴">${icon('settings')}</button>
    </div>
    <div class="cm-hero-stats">
      <div><b>${days.size}<i>일</i></b><small>최근 7일 운동</small></div>
      <div><b>${weekVol ? esc(vol(weekVol)) : '0'}</b><small>최근 7일 총 무게</small></div>
      ${weekDots(ws, we, days)}
    </div>
    <button type="button" class="cm-privacy v-${shareW}" data-action="privacy">${icon(VIS_ICON[shareW] || 'community')}
      <span>내 운동 기록 <b>${shareW === 'private' ? '숨김' : '멤버에게 공개'}</b></span><em>바꾸기 ${icon('chevron')}</em></button>
    ${social.syncing ? '<p class="cm-sync">기록 맞추는 중…</p>' : ''}
  </section>`;
}

// ---------- 지금 운동 중 ----------
const mins = since => Math.max(0, Math.floor((Date.now() - since) / 60000));
const liveTime = v => (v.online ? `${mins(v.since)}분째` : '자리 비움');
function liveStrip() {
  const list = S.liveList();
  if (!list.length) return '';
  return `<section class="cm-live" aria-label="지금 운동 중인 멤버">
    <div class="cm-live-head"><i class="cm-live-dot"></i><b>지금 운동 중</b><span>${list.length}명</span></div>
    <ul class="cm-live-list">${list.map(x => `<li><a href="#/community?user=${encodeURIComponent(x.id)}" class="${x.online ? '' : 'away'}">
      <span class="cm-live-ava">${ava(x.profile)}<i class="cm-live-dot"></i></span>
      <b>${esc(x.profile.nickname)}${x.id === social.user.id ? ' <i class="cm-me">나</i>' : ''}</b>
      <small>${x.parts.length ? x.parts.map(esc).join('·') : '운동'}</small><small class="cm-live-time">${liveTime(x)}</small></a></li>`).join('')}</ul>
  </section>`;
}

/** 최근 7일 점 (오늘이 맨 오른쪽, 운동한 날 빨강) */
function weekDots(ws, we, days) {
  const today = todayKey();
  const n = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(d => days.has(d)).length;
  return `<div class="cm-dots" role="img" aria-label="최근 7일 중 ${n}일 운동">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    return `<span class="${days.has(d) ? 'on' : ''} ${d === today ? 'today' : ''}"><i></i><small>${DOW[parseKey(d).getDay()]}</small></span>`;
  }).join('')}</div>`;
}

function recoveryForm() {
  return `<section class="panel"><h2 class="block-title">새 비밀번호 설정</h2>
    <form data-form="newpw" class="auth-form"><label class="field">새 비밀번호<input id="np" name="password" type="password" class="input" minlength="6" required autocomplete="new-password"></label>
    <button class="btn primary">변경</button></form></section>`;
}

export function render(root, st, params) {
  const head = '';
  if (social.status === 'off') { root.innerHTML = `${head}<div class="community wp cm">${offView(st)}</div>`; return; }
  if (social.status === 'loading') { root.innerHTML = `${head}<div class="community wp cm"><div class="loading">커뮤니티 서버에 연결 중…</div></div>`; return; }
  if (social.status === 'error') {
    root.innerHTML = `${head}<div class="community wp cm"><div class="empty-card">${esc(social.error)}<div class="btn-row center"><button type="button" class="btn ghost sm" data-action="reload">다시 시도</button></div></div>${localTools(st)}</div>`;
    return;
  }
  if (social.status === 'out') { ui = { ...blank(), auth: ui.auth }; root.innerHTML = `${head}<div class="community wp cm">${authView(st)}</div>`; return; }
  if (ui.uid !== social.user.id) ui = { ...blank(), uid: social.user.id, tab: ui.tab };
  const inv = S.takeInviteResult();
  if (inv?.error) toast(inv.error, 'warn');
  else if (inv && inv !== 'self' && inv !== 'saved') { ui.tab = 'members'; ui.crew.members = null; }
  const user = params?.get('user');
  if (user) {
    if (ui.detail.id !== user && !ui.detail.loading) loadDetail(user);
    const dp = detailPages();
    const back = `<a href="#/community?tab=members" class="back-link cm-back">${icon('back')} 멤버</a>`;
    fpsFrame(root, `user-${user}`, { top: back, pages: dp.pages, names: dp.names, label: '멤버 화면', cls: 'cm-det' });
    return;
  }
  loadMeetups(); // 「모임」 옆 숫자(내가 아직 안 고른 투표)와 달력 📅 표시에 쓴다
  const nMeet = meetBadge();
  const nChat = S.chatUnread();
  const badge = v => (v === 'meet' && nMeet ? ` <span class="badge" aria-label="안 고른 투표 ${nMeet}개">${nMeet}</span>`
    : v === 'chat' && nChat && ui.tab !== 'chat' ? ` <span class="badge" aria-label="안 읽은 메시지 ${nChat}개">${nChat > 99 ? '99+' : nChat}</span>` : '');
  const tabs = `<div class="wp-seg cm-tabs" role="tablist">${[['cal', '달력'], ['chat', '채팅'], ['meet', '모임'], ['members', '멤버']].map(([v, l]) => `<button type="button" role="tab" aria-selected="${ui.tab === v}" class="${ui.tab === v ? 'on' : ''}" data-action="tab" data-v="${v}">${l}${badge(v)}</button>`).join('')}</div>`;
  if (ui.tab === 'chat') { chatView(root, { tabs, ava }); return; }
  leaveChat();
  // 크루 탭은 모두 한 화면씩 넘긴다 (2026-12-15 달력, 2026-12-16 모임, 2026-12-19 멤버·멤버 화면 — 사용자 규칙: 스크롤 지양)
  //  - 달력: ① 달력+꾸준왕(칸이 남는 높이를 채움) ② 나 + 지금 운동 중 + 최근 7일 크루 운동
  //  - 모임: 모임 하나가 한 화면
  //  - 멤버: ① 멤버 목록·알림 스위치 ② 이달의 왕 ③ 랭킹
  // 날짜를 누르면 쪽을 넘기지 않고 그 자리에서 시트로 각자 시작 시각·운동량을 보여 준다 (2026-12-15 사용자 요청)
  const c = ui.crew;
  if (!c.members && !c.loading && !c.err) loadCrew();
  const crewErr = c.err ? `<div class="empty">${esc(c.err)} <button type="button" class="link" data-action="refresh">다시 시도</button></div>` : '';
  let pages, names, top = '', label = '크루 달력';
  if (ui.tab === 'meet') {
    const mp = meetPages({ members: c.members, ava });
    pages = mp.map(x => x.html); names = mp.map(x => x.name); top = meetTopBar(); label = '모임';
  } else if (ui.tab === 'members') {
    label = '멤버';
    if (crewErr || !c.members) { pages = [crewErr || '<div class="loading">불러오는 중…</div>']; names = ['멤버']; }
    else {
      pages = [`${social.recovery ? recoveryForm() : ''}${memberList(c)}${c.summary ? '' : '<p class="muted sm">총 무게·운동 이름은 서버 설정을 마치면 보여요.</p>'}`, ...rankPages({ members: c.members, ava })];
      names = ['멤버', '이달의 왕', '랭킹'];
    }
  } else {
    const cc = crewCalendar();
    const live = S.liveList().length;
    pages = [typeof cc === 'string' ? cc : cc.grid, `${social.recovery ? recoveryForm() : ''}${meBar()}${liveStrip()}${crewActivity(live ? 2 : 4)}`];
    names = ['달력', '나·크루 현황'];
  }
  fpsFrame(root, ui.tab, { top: `${tabs}${top}`, pages, names, label, cls: ui.tab === 'meet' ? 'mt-fps' : ui.tab === 'members' ? 'cm-mfps' : '' });
  if (ui.tab === 'members') watchKings(root);
}

/**
 * 한 화면씩 넘기는 틀 (크루 탭·멤버 화면 공용): 위 고정 줄(top) + 쪽들 + 오른쪽 점
 * 같은 화면을 다시 그릴 때는 보던 쪽 위치를 지킨다.
 */
function fpsFrame(root, key, { top, pages, names, label, cls = '' }) {
  const same = [...root.querySelectorAll('.cm-fps')].find(x => x.dataset.tab === key);
  const keep = same?.querySelector('.cc-pages')?.scrollTop || 0;
  root.innerHTML = `<div class="community wp cm cm-fps ${cls}" data-tab="${esc(key)}">
      ${top}
      <div class="cc-pages">${pages.map((h, i) => `<div class="cc-page cc-page-${i + 1}">${h}</div>`).join('')}</div>
      ${names.length > 1 ? `<nav class="st-dots cc-dots" aria-label="${esc(label)} 쪽">${names.map((l, i) => `<button type="button" data-action="cc-page" data-v="${i}" aria-label="${i + 1}쪽: ${esc(l)}" ${i ? '' : 'aria-current="true"'}><i></i></button>`).join('')}</nav>` : ''}
    </div>`;
  const box = root.querySelector('.cc-pages');
  if (!box) return;
  if (key === 'cal' && getComputedStyle(box).overflowY === 'auto') fitCalendar(box.firstElementChild, box.clientHeight);
  box.scrollTop = keep;
  const sync = () => {
    const y = box.scrollTop + box.clientHeight / 3;
    let cur = 0;
    [...box.children].forEach((p, i) => { if (p.offsetTop - box.offsetTop <= y) cur = i; });
    root.querySelectorAll('.cc-dots button').forEach((b, i) => { if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  box.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  sync();
}

/** 크루 달력 쪽 이동 (쪽 상자만 움직인다) */
function ccPage(n) {
  const box = document.querySelector('.cc-pages');
  const el = box?.children[n];
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (box.scrollHeight > box.clientHeight + 4) box.scrollTo({ top: el.offsetTop - box.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
  else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

export function onEnter(params) {
  const invite = params.get('invite');
  if (invite) {
    S.handleInvite(invite).then(r => {
      if (r === 'saved') { if (social.status === 'out') toast('로그인하면 초대한 친구와 연결됩니다'); }
      else if (r === 'self') toast('내 초대 링크입니다');
      else if (r) { ui.tab = 'members'; ui.crew.members = null; }
    }).catch(e => toast(errText(e), 'warn')).finally(() => { history.replaceState(null, '', '#/community'); notify(); });
  }
  const t = params.get('tab');
  if (t) ui.tab = t === 'friends' || t === 'members' ? 'members' : t === 'meet' || t === 'chat' ? t : 'cal'; // 예전 피드·함께 목표 링크는 달력으로
  // 다른 화면에서 공유·수정했을 수 있으므로 들어올 때마다 새로 불러온다
  if (social.status === 'in' && !params.get('user')) { ui.feed.items = null; ui.crew.members = null; ui.goals.data = null; resetCalendar(); resetRank(); resetMeetups(); }
  if (params.get('user')) ui.detail.id = null;
}

// ---------- 이벤트 ----------
function findPost(id) {
  return ui.feed.items?.find(p => p.id === id) || ui.detail.posts?.find(p => p.id === id);
}
const fail = e => { toast(errText(e), 'warn'); notify(); };

export function onAction(action, el, root, st) {
  const id = el.dataset.id;
  if (action === 'cc-page') { ccPage(+el.dataset.v); return false; }
  if (action.startsWith('cal-')) return calendarAction(action, el);
  if (action.startsWith('mt-')) return meetAction(action, el);
  if (action.startsWith('ch-')) return chatAction(action, el);
  if (/^rank-(cat|part|month|retry|rule)$/.test(action)) return rankAction(action, el);
  switch (action) {
    case 'recs-all': {
      const d = ui.detail;
      openSheet({ title: `${d.profile?.nickname || ''} 최근 운동`, render: () => `<ul class="cm-recs cm-recs-sheet">${d.records.slice(0, 30).map(recordRow).join('')}</ul>` });
      return false;
    }
    case 'toggle-activity': ui.open.has('activity') ? ui.open.delete('activity') : ui.open.add('activity'); notify(); return false;
    case 'share-last': openShare(doneSessions(st.sessions).pop(), shareSummary); return false;
    case 'import':
      promptSheet('루틴 코드 가져오기', { placeholder: '받은 메시지나 ZTR1. 코드를 붙여 넣으세요', multiline: true, ok: '가져오기', maxlength: 20000 }).then(v => {
        if (v == null) return;
        const r = R.fromCode(v);
        toast(r ? `「${r.name}」 루틴을 가져왔습니다` : '올바른 루틴 코드가 아닙니다', r ? '' : 'warn');
      });
      return false;
    case 'reload': location.reload(); return false;
    case 'tab': ui.tab = ['members', 'meet', 'chat'].includes(el.dataset.v) ? el.dataset.v : 'cal'; history.replaceState(null, '', `#/community?tab=${ui.tab}`); return true;
    case 'more': loadFeed(false); return true;
    case 'poke': { // 멤버 목록 줄의 「콕」 또는 멤버 화면의 「콕」
      const p = ui.detail.profile?.id === id ? ui.detail.profile : ui.crew.members?.find(m => m.id === id);
      if (p) openPoke(p);
      return false;
    }
    case 'refresh': S.syncAll().catch(() => {}); refreshTab(); return true;
    case 'account':
      // 「이 기기에서 바로 쓰기」(최근 운동 공유·루틴 코드)는 화면 맨 아래 접힌 칸에서 이 메뉴로 옮겼다 (2026-12-19, 한 화면씩 넘기기)
      choose('계정', [
        { label: '프로필·공개 범위 수정', icon: 'edit', value: 'profile', hint: 'MY PAGE' },
        ...(doneSessions(st.sessions).length ? [{ label: '최근 운동 공유', icon: 'share', value: 'share-last' }] : []),
        { label: '루틴 코드 가져오기', icon: 'download', value: 'import' },
        { label: '로그아웃', icon: 'logout', value: 'logout' },
        { sep: true },
        { label: '서버에 올린 내 공유 데이터 삭제', icon: 'trash', value: 'wipe', danger: true },
      ]).then(async v => {
        if (v === 'profile') location.hash = '#/mypage';
        if (v === 'share-last' || v === 'import') onAction(v, el, root, st);
        if (v === 'logout') confirmLogout().catch(fail);
        if (v === 'wipe' && await confirmSheet('공유 데이터 삭제', '피드에 올린 내 게시물·댓글·좋아요와 멤버에게 보이는 운동 기록 요약을 모두 지웁니다. 내 운동 기록 자체는 계정에 그대로 남습니다. 지운 내용은 되돌릴 수 없습니다.', { ok: '공유 데이터 삭제', danger: true })) {
          try { await S.wipeMyServerData(); toast('공유 데이터를 삭제했습니다'); } catch (e) { fail(e); }
        }
      });
      return false;
    case 'like': {
      const p = findPost(id);
      if (!p) return false;
      const me = social.user.id;
      const on = !p.post_likes.some(l => l.user_id === me);
      p.post_likes = on ? [...p.post_likes, { user_id: me }] : p.post_likes.filter(l => l.user_id !== me);
      S.setLike(id, on).catch(e => { p.post_likes = on ? p.post_likes.filter(l => l.user_id !== me) : [...p.post_likes, { user_id: me }]; fail(e); });
      return true;
    }
    case 'comments':
      if (ui.open.has(id)) ui.open.delete(id); else ui.open.add(id);
      setTimeout(() => document.getElementById(`cmt-${id}`)?.focus(), 0);
      return true;
    case 'del-comment': {
      const p = findPost(el.dataset.post);
      confirmSheet('댓글 삭제', '이 댓글을 삭제할까요?', { ok: '삭제', danger: true }).then(ok => {
        if (!ok) return;
        S.deleteComment(id).then(() => { if (p) p.post_comments = p.post_comments.filter(c => c.id !== id); notify(); }).catch(fail);
      });
      return false;
    }
    case 'import-post': {
      const p = findPost(id);
      const r = p?.routine_code && R.fromCode(p.routine_code);
      toast(r ? `「${r.name}」 루틴을 내 루틴에 추가했습니다` : '루틴을 가져올 수 없습니다', r ? '' : 'warn');
      return false;
    }
    case 'post-vis': {
      const p = findPost(id);
      if (!p) return false;
      choose('이 게시물 공개 범위', SCOPES.map(([v, l]) => ({ label: l, value: v, icon: VIS_ICON[v], active: p.visibility === v,
        hint: v === 'private' ? '멤버에게 안 보이고 나만 봐요' : '앱 멤버 모두가 볼 수 있어요' })))
        .then(async v => {
          if (!v || v === p.visibility) return;
          try { await S.updatePost(id, { visibility: v }); p.visibility = v; toast(v === 'private' ? '게시물을 숨겼어요' : `${SCOPE_LABEL[v]}로 바꿨어요`); notify(); } catch (e) { fail(e); }
        });
      return false;
    }
    case 'privacy': {
      const cur = getState().settings.shareWorkouts;
      choose('내 운동 기록 공개', [
        { value: 'friends', label: '멤버에게 공개', icon: 'community', active: cur !== 'private', hint: '앱 멤버가 내 운동 기록(날짜·운동·무게)을 볼 수 있어요' },
        { value: 'private', label: '숨김', icon: 'lock', active: cur === 'private', hint: '멤버 목록에 기록이 안 보이고, 새 글은 나만 보기로' },
      ]).then(async v => {
        if (v === 'friends' && cur === 'public') return;
        if (!v || v === cur) return;
        updateSettings({ shareWorkouts: v });
        if (v === 'private' && await confirmSheet('이미 공유한 글도 숨길까요?', '지금까지 피드에 올린 내 게시물을 모두 숨김(나만 보기)으로 바꿉니다. 나중에 게시물마다 다시 공개할 수 있어요.', { ok: '모두 숨기기' })) {
          try {
            await S.setAllMyPostsVisibility('private');
            [...(ui.feed.items || []), ...(ui.detail.posts || [])].forEach(p => { if (p.user_id === social.user.id) p.visibility = 'private'; });
            toast('내 게시물을 모두 숨겼어요');
          } catch (e) { fail(e); }
        } else toast(v === 'private' ? '운동 기록을 숨겼어요' : '운동 기록을 멤버에게 공개했어요');
        notify();
      });
      return false;
    }
    case 'post-menu': {
      const p = findPost(id);
      if (!p) return false;
      choose('내 게시물', [
        ...SCOPES.map(([v, l]) => ({ label: l, value: `vis:${v}`, icon: VIS_ICON[v], active: p.visibility === v })),
        { label: '메모 수정', icon: 'note', value: 'note' },
        { sep: true },
        { label: '게시물 삭제', icon: 'trash', value: 'delete', danger: true },
      ]).then(async v => {
        if (!v) return;
        try {
          if (v.startsWith('vis:')) { const vis = v.slice(4); await S.updatePost(id, { visibility: vis }); p.visibility = vis; toast(`${SCOPE_LABEL[vis]}로 바꿨습니다`); }
          if (v === 'note') {
            const n = await promptSheet('메모 수정', { value: p.note || '', multiline: true, maxlength: 500 });
            if (n != null) { await S.updatePost(id, { note: n.trim() || null }); p.note = n.trim() || null; }
          }
          if (v === 'delete' && await confirmSheet('게시물 삭제', '피드에서 이 게시물과 좋아요·댓글을 삭제합니다. 운동 기록은 그대로 남습니다.', { ok: '삭제', danger: true })) {
            await S.deletePost(id, p.session_id);
            if (ui.feed.items) ui.feed.items = ui.feed.items.filter(x => x.id !== id);
            if (ui.detail.posts) ui.detail.posts = ui.detail.posts.filter(x => x.id !== id);
            toast('게시물을 삭제했습니다');
          }
          notify();
        } catch (e) { fail(e); }
      });
      return false;
    }
    case 'invite':
      shareText(`용원헬스에서 같이 운동 기록해요! 아래 링크로 들어와 로그인하면 서로의 운동 기록을 볼 수 있어요.\n${location.origin}${location.pathname}`, '용원헬스').catch(fail);
      return false;
    case 'goal-new': openGoalSheet(); return false;
    case 'goal-menu': {
      const g = ui.goals.data?.goals.find(x => x.id === id);
      if (!g) return false;
      const owner = g.owner === social.user.id;
      choose(g.title, owner
        ? [{ label: '멤버 추가', icon: 'userplus', value: 'add' }, { sep: true }, { label: '목표 삭제', icon: 'trash', value: 'delete', danger: true }]
        : [{ label: '목표에서 나가기', icon: 'logout', value: 'leave', danger: true }]).then(async v => {
        try {
          if (v === 'add') {
            const inGoal = new Set(g.goal_members.map(m => m.user_id));
            await loadCrew();
            const cand = (ui.crew.members || []).filter(m => !inGoal.has(m.id));
            if (!cand.length) { toast('추가할 수 있는 멤버가 없습니다'); return; }
            const u = await choose('멤버 추가', cand.map(m => ({ label: m.nickname, value: m.id })));
            if (u) { await S.addGoalMembers(g.id, [u]); toast('참여자를 추가했습니다'); loadGoals(); }
          }
          if (v === 'delete' && await confirmSheet('목표 삭제', `「${g.title}」 목표를 모든 참여자에게서 삭제합니다.`, { ok: '삭제', danger: true })) { await S.deleteGoal(g.id); loadGoals(); }
          if (v === 'leave' && await confirmSheet('목표에서 나가기', `「${g.title}」 목표에서 나갑니다.`, { ok: '나가기', danger: true })) { await S.leaveGoal(g.id); loadGoals(); }
        } catch (e) { fail(e); }
      });
      return false;
    }
    case 'goal-kick':
      confirmSheet('참여자 내보내기', '이 참여자를 목표에서 내보낼까요?', { ok: '내보내기', danger: true }).then(ok => {
        if (ok) S.leaveGoal(id, el.dataset.u).then(loadGoals).catch(fail);
      });
      return false;
    default: return false;
  }
}

function openGoalSheet() {
  const f = { title: '', target: 3, picked: new Set(), busy: false, err: '' };
  const friends = (ui.crew.members || []).filter(m => m.id !== social.user.id);
  openSheet({
    title: '새 공동 목표',
    render: () => `<form class="goal-form">
      <label class="field">목표 이름<input id="g-title" class="input" maxlength="30" required placeholder="예: 12월 주 3회 운동" value="${esc(f.title)}"></label>
      <div class="field">주간 운동 횟수<div class="stepper"><button type="button" class="icon-btn" data-action="t" data-v="-1" aria-label="줄이기">${icon('minus')}</button><b>${f.target}<small>회</small></b><button type="button" class="icon-btn" data-action="t" data-v="1" aria-label="늘리기">${icon('plus')}</button></div></div>
      <div class="field">함께할 멤버
        ${friends.length ? `<div class="pick-list">${friends.map(x => `<label class="check-line"><input type="checkbox" data-u="${x.id}" ${f.picked.has(x.id) ? 'checked' : ''}> ${ava(x)} ${esc(x.nickname)}</label>`).join('')}</div>`
          : '<span class="muted sm">혼자 시작하고 나중에 멤버를 추가할 수도 있어요</span>'}</div>
      ${f.err ? `<p class="danger-text sm">${esc(f.err)}</p>` : ''}
      <div class="btn-row"><button type="button" class="btn ghost" data-sheet-close>취소</button><button class="btn primary" ${f.busy ? 'disabled' : ''}>${f.busy ? '만드는 중…' : '만들기'}</button></div>
    </form>`,
    onInput: el => {
      if (el.id === 'g-title') f.title = el.value;
      if (el.dataset.u) { if (el.checked) f.picked.add(el.dataset.u); else f.picked.delete(el.dataset.u); }
      return false;
    },
    onAction: (a, el) => {
      if (a === 't') { f.target = Math.min(7, Math.max(1, f.target + +el.dataset.v)); return true; }
      if (a === 'submit' && !f.busy) {
        if (!f.title.trim()) { f.err = '목표 이름을 입력하세요'; return true; }
        f.busy = true; f.err = '';
        S.createGoal(f.title, f.target, [...f.picked]).then(() => { closeSheet(true); toast('공동 목표를 만들었습니다'); ui.tab = 'goals'; loadGoals(); })
          .catch(e => { f.busy = false; f.err = errText(e); notify(); });
        return true;
      }
      return false;
    },
  });
}

/** 멤버 탭 「크루 알림 받기」 스위치 */
export function onChange(kind, el) {
  if (kind === 'crew-push') return toggleCrewPush(el);
  return false;
}

export function onSubmit(form, root, st) {
  const kind = form.dataset.form;
  const val = n => form.elements[n]?.value?.trim() || '';
  if (kind === 'newpw') {
    S.updatePassword(form.elements.password.value).then(() => toast('비밀번호를 변경했습니다')).catch(fail);
    return false;
  }
  if (kind === 'comment') {
    const id = form.dataset.id, body = val('body');
    if (!body) return false;
    const p = findPost(id);
    form.querySelector('button').disabled = true;
    S.addComment(id, body).then(c => { if (p) p.post_comments = [...(p.post_comments || []), c]; form.reset(); notify(); }).catch(fail)
      .finally(() => { const b = form.querySelector('button'); if (b) b.disabled = false; });
    return false;
  }
  return false;
}
