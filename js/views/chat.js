// 크루 → 채팅: 카톡 단톡방처럼 크루 모두가 한 방에서 이야기한다 (2026-12-19 사용자 요청)
// 내 말풍선은 오른쪽(노랑), 다른 사람은 왼쪽(사진·이름). 같은 사람이 같은 분에 이어 보내면 한 묶음.
// 말풍선 옆 숫자 = 아직 안 읽은 사람 수. 위로 올리면 예전 대화를 더 불러온다.
// 화면 틀(탭·목록·입력칸)은 한 번만 만들고 그 뒤엔 목록만 바꾼다 — 쓰던 글·키보드가 그대로 남게.
// 서버: supabase/crew_chat.sql
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { choose, confirmSheet } from '../ui/sheet.js';
import * as S from '../social/social.js';
import { chatRows, timeLabel, cleanBody, CHAT_MAX, QUICK_PHRASES, isWorkoutCard, workoutCardText } from '../utils/chat.js';
import { doneSessions, sessionSummary } from '../workout/calc.js';
import { getState, records } from '../workout/state.js';
import { todayKey } from '../utils/date.js';

let pendingN = 0;
const PENDING_BASE = 9e15; // 보내는 중인 메시지는 맨 아래에 오도록 큰 임시 번호
let wrapEl = null, lastTop = 0, firstId = 0, newBelow = false;

const me = () => S.social.user?.id;
const errMsg = e => S.errText(e).replace(/^chat:\s*/, '');

function bubbleText(m) {
  if (m.deleted) return '<span class="ch-del">삭제된 메시지입니다</span>';
  if (isWorkoutCard(m.body)) {
    const [head, ...rest] = m.body.split('\n');
    return `<span class="ch-card-head">${esc(head)}</span>${rest.map((l, i) => `<span class="ch-card-l${i === 0 ? ' parts' : l.startsWith('🏆') ? ' pr' : ''}">${esc(l)}</span>`).join('')}`;
  }
  return esc(m.body);
}

function listHtml(ava) {
  const c = S.chat;
  if (c.err === 'soon') return '<div class="ch-empty"><b>💬 채팅 준비 중이에요</b><span>곧 크루와 여기서 이야기할 수 있어요.</span></div>';
  if (!c.list) return '<div class="ch-empty"><span>대화를 불러오는 중…</span></div>';
  const byId = new Map(c.members.map(p => [p.id, p]));
  const ids = c.members.map(p => p.id);
  const rows = chatRows(c.list, me(), ids, c.reads);
  if (!rows.length) return `${c.err ? `<p class="ch-err">${esc(c.err)}</p>` : ''}<div class="ch-empty"><b>👋 첫 메시지를 보내 보세요</b><span>크루 ${ids.length}명 모두가 함께 보는 방이에요.</span></div>`;
  const head = c.more ? `<div class="ch-more">${c.loading ? '예전 대화 불러오는 중…' : '<button type="button" data-action="ch-older">예전 대화 더 보기</button>'}</div>` : '<div class="ch-start">크루 채팅방의 첫 대화예요</div>';
  return head + rows.map(r => {
    if (r.type === 'date') return `<div class="ch-date"><span>${esc(r.label)}</span></div>`;
    const p = byId.get(r.user_id) || { nickname: '(나간 멤버)' };
    const meta = r.failed
      ? `<button type="button" class="ch-retry" data-action="ch-retry" data-id="${r.id}">⚠ 다시 보내기</button>`
      : r.pending ? '<span class="ch-sending" aria-label="보내는 중"></span>'
        : `${r.unread ? `<i class="ch-unread" aria-label="안 읽은 사람 ${r.unread}명">${r.unread}</i>` : ''}${r.last ? `<time>${timeLabel(r.created_at)}</time>` : ''}`;
    return `<div class="ch-msg ${r.mine ? 'me' : 'you'} ${r.first ? 'first' : ''} ${r.last ? 'last' : ''}">
      ${r.mine ? '' : r.first ? `<a class="ch-ava ${live(r.user_id) ? 'live' : ''}" href="#/community?user=${encodeURIComponent(r.user_id)}" aria-label="${esc(p.nickname)} 보기">${ava(p)}</a>` : '<span class="ch-ava"></span>'}
      <div class="ch-col">
        ${!r.mine && r.first ? `<b class="ch-name">${esc(p.nickname)}${live(r.user_id) ? ' <i class="ch-gym">🏋️ 운동 중</i>' : ''}</b>` : ''}
        <div class="ch-line"><div class="ch-bubble ${r.deleted ? 'del' : ''} ${!r.deleted && isWorkoutCard(r.body) ? 'card' : ''}" data-id="${r.id}" role="button" tabindex="0" aria-label="${r.deleted ? '삭제된 메시지' : `${esc(r.body)} (길게 누르면 복사·삭제)`}">${bubbleText(r)}</div><span class="ch-meta">${meta}</span></div>
      </div>
    </div>`;
  }).join('');
}

const live = id => !!S.liveOf?.(id);
function topHtml() {
  const c = S.chat, n = c.members.length;
  const off = c.pushOff;
  const gym = c.members.filter(p => live(p.id)).length;
  return `<div class="ch-title"><b>💬 크루 단톡방</b>${n ? `<small>${n}명</small>` : ''}${gym ? `<em class="ch-gym-n">🏋️ 지금 ${gym}명 운동 중</em>` : ''}</div>
    ${off == null ? '' : `<button type="button" class="ch-bell ${off ? 'off' : ''}" data-action="ch-bell" aria-pressed="${!off}" aria-label="채팅 알림 ${off ? '꺼짐' : '켜짐'}">${off ? '🔕 알림 끔' : '🔔 알림 켬'}</button>`}`;
}

const atBottom = box => box.scrollHeight - box.scrollTop - box.clientHeight < 80;

function paintList(ava, { force = false } = {}) {
  const box = wrapEl?.querySelector('.ch-list');
  if (!box) return;
  const bottom = atBottom(box);
  const oldH = box.scrollHeight, oldTop = box.scrollTop;
  const list = S.chat.list || [];
  const real = list.filter(x => !x.pending);
  const nf = real[0]?.id || 0, top = list[list.length - 1]?.id || 0;
  const grewOld = firstId && nf && nf < firstId;
  const grewNew = top !== lastTop;
  const newMine = grewNew && list[list.length - 1]?.user_id === me();
  box.innerHTML = listHtml(ava);
  if (force || newMine || (bottom && !grewOld)) { box.scrollTop = box.scrollHeight; newBelow = false; }
  else if (grewOld) box.scrollTop = oldTop + (box.scrollHeight - oldH);
  else { box.scrollTop = oldTop; if (grewNew && lastTop) newBelow = true; }
  firstId = nf; lastTop = top;
  wrapEl.querySelector('.ch-new').hidden = !newBelow;
  if (atBottom(box)) seen();
}

/** 화면에 보이고 맨 아래에 있으면: 읽음 표시 + 잠금 화면의 채팅 알림 지우기 */
function seen() {
  if (document.hidden || !wrapEl?.isConnected) return;
  newBelow = false;
  const nb = wrapEl.querySelector('.ch-new');
  if (nb) nb.hidden = true;
  const before = S.chatUnread();
  S.markChatRead().then(() => { if (before) S.notify(); });
  navigator.serviceWorker?.getRegistration?.().then(r => r?.getNotifications?.({ tag: 'zt-chat' })).then(ns => ns?.forEach(n => n.close())).catch(() => {});
}

// ---------- 입력 중(키보드): 카톡처럼 채팅방이 키보드 위 화면을 꽉 채운다 ----------
// 아이폰 홈 화면 앱은 키보드가 올라와도 창 높이(innerHeight)가 그대로이거나 같이 줄어 「키보드가 떴는지」를 높이로 알 수 없다.
// 그래서 입력칸에 커서가 있는 동안을 「입력 중」으로 보고, 채팅방을 보이는 영역(visualViewport)에 딱 맞춰 고정한다.
// 입력 중엔 아래 메뉴·위 탭을 숨기고, 입력칸은 키보드 바로 위, 남는 높이는 모두 대화 목록이 쓴다.
let typing = false, blurT = 0;
function fitKeyboard() {
  if (!wrapEl?.isConnected) { document.body.classList.remove('ch-typing'); return; }
  const vv = window.visualViewport;
  const box = wrapEl.querySelector('.ch-list');
  const stick = box && atBottom(box);
  document.body.classList.toggle('ch-typing', typing);
  wrapEl.classList.toggle('kb', typing);
  if (typing) {
    const h = vv ? vv.height : window.innerHeight, top = vv ? vv.offsetTop : 0;
    wrapEl.style.top = `${Math.max(0, top)}px`;
    wrapEl.style.height = `${h}px`;
  } else { wrapEl.style.top = ''; wrapEl.style.height = ''; }
  if (stick && box) box.scrollTop = box.scrollHeight;
}
let kbBound = false;
function bindKeyboard() {
  if (kbBound) return;
  kbBound = true;
  window.visualViewport?.addEventListener('resize', fitKeyboard);
  window.visualViewport?.addEventListener('scroll', fitKeyboard);
  window.addEventListener('resize', fitKeyboard);
}
// 휴대폰(손가락으로 누르는 화면, 959px 이하)에서만 — 컴퓨터는 메뉴를 숨길 까닭이 없다
const phone = () => matchMedia('(pointer: coarse) and (max-width: 959px)').matches;
function setTyping(on) {
  clearTimeout(blurT);
  if (!phone()) { if (typing) { typing = false; fitKeyboard(); } return; }
  if (on) { typing = true; fitKeyboard(); setTimeout(fitKeyboard, 120); setTimeout(fitKeyboard, 400); return; }
  // 보내기 버튼을 누르는 순간 잠깐 포커스가 빠져도 화면이 튀지 않게 조금 기다린다
  blurT = setTimeout(() => { typing = document.activeElement?.id === 'ch-input'; fitKeyboard(); }, 150);
}

function grow(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  const btn = wrapEl?.querySelector('.ch-send');
  if (btn) btn.disabled = !cleanBody(ta.value);
}

function send() {
  const ta = wrapEl?.querySelector('#ch-input');
  if (!ta) return;
  const body = cleanBody(ta.value);
  if (!body) return;
  ta.value = '';
  grow(ta);
  sendText(body);
}
function sendText(body) {
  body = cleanBody(body);
  if (!body) return;
  const tmp = { id: PENDING_BASE + (++pendingN), user_id: me(), body, deleted: false, created_at: new Date().toISOString(), pending: true };
  S.chat.list = [...(S.chat.list || []), tmp];
  S.notify();
  deliver(tmp);
}
function deliver(tmp) {
  S.sendChat(tmp.body).then(id => {
    const c = S.chat;
    const rest = (c.list || []).filter(x => x.id !== tmp.id);
    if (!rest.some(x => x.id === id)) rest.push({ id, user_id: tmp.user_id, body: tmp.body, deleted: false, created_at: new Date().toISOString() });
    c.list = rest.sort((a, b) => a.id - b.id);
    S.notify();
  }).catch(e => {
    toast(errMsg(e), 'warn');
    S.chat.list = (S.chat.list || []).map(x => (x.id === tmp.id ? { ...x, failed: true } : x));
    S.notify();
  });
}

/** 크루 탭이 「채팅」일 때 그리기. tabs: 위 탭 줄 HTML, ava: 프로필 사진 함수 */
export function chatView(root, { tabs, ava }) {
  if (!S.chat.list && !S.chat.loading) S.loadChat();
  if (S.chat.pushOff == null && !S.chat.loading && S.chat.list) S.loadChatPushOff();
  const same = root.querySelector('.ch-wrap');
  if (same && same === wrapEl) {
    same.querySelector('.cm-tabs').outerHTML = tabs;
    same.querySelector('.ch-top').innerHTML = topHtml();
    paintList(ava);
    return;
  }
  root.innerHTML = `<div class="community wp cm ch-wrap" data-tab="chat">
    ${tabs}
    <div class="ch-top">${topHtml()}</div>
    <div class="ch-list" role="log" aria-label="크루 채팅" aria-live="polite"></div>
    <button type="button" class="ch-new" data-action="ch-down" hidden>새 메시지 ↓</button>
    <form class="ch-form" action="#" autocomplete="off">
      <button type="button" class="ch-plus" data-action="ch-plus" aria-label="운동 인증·자주 쓰는 말">+</button>
      <textarea id="ch-input" rows="1" maxlength="${CHAT_MAX}" placeholder="메시지 입력" aria-label="메시지 입력" enterkeyhint="send"></textarea>
      <button type="button" class="ch-send" data-action="ch-send" disabled aria-label="보내기">↑</button>
    </form>
  </div>`;
  wrapEl = root.querySelector('.ch-wrap');
  lastTop = 0; firstId = 0; newBelow = false;
  const ta = wrapEl.querySelector('#ch-input');
  ta.addEventListener('input', () => grow(ta));
  ta.addEventListener('keydown', e => {
    // 컴퓨터: Enter 보내기, Shift+Enter 줄바꿈 · 휴대폰은 보내기 버튼(카톡과 같다)
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) { e.preventDefault(); send(); }
  });
  ta.addEventListener('focus', () => setTyping(true));
  ta.addEventListener('blur', () => setTyping(false));
  // 보내기 버튼을 눌러도 키보드가 내려가지 않게 (포커스를 입력칸에 그대로 둔다)
  const sendBtn = wrapEl.querySelector('.ch-send');
  sendBtn.addEventListener('pointerdown', e => e.preventDefault());
  sendBtn.addEventListener('mousedown', e => e.preventDefault());
  // 말풍선을 길게 누르면(컴퓨터는 오른쪽 클릭) 복사·삭제 (카톡과 같다). 그냥 누르면 아무 일 없음
  const list = wrapEl.querySelector('.ch-list');
  let lp = 0, lpAt = null;
  const lpClear = () => { clearTimeout(lp); lp = 0; lpAt = null; };
  list.addEventListener('pointerdown', e => {
    const b = e.target.closest('.ch-bubble[data-id]');
    if (!b) return;
    lpAt = { x: e.clientX, y: e.clientY };
    lp = setTimeout(() => { lp = 0; navigator.vibrate?.(15); msgMenu(b.dataset.id); }, 480);
  });
  list.addEventListener('pointermove', e => { if (lpAt && Math.hypot(e.clientX - lpAt.x, e.clientY - lpAt.y) > 10) lpClear(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => list.addEventListener(t, lpClear));
  list.addEventListener('scroll', lpClear, { passive: true });
  list.addEventListener('contextmenu', e => { const b = e.target.closest('.ch-bubble[data-id]'); if (b) { e.preventDefault(); if (!lp && e.pointerType !== 'touch') msgMenu(b.dataset.id); } });
  list.addEventListener('keydown', e => { const b = e.target.closest('.ch-bubble[data-id]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); msgMenu(b.dataset.id); } });
  // 대화 목록을 누르면 키보드를 내린다 (카톡과 같다)
  wrapEl.querySelector('.ch-list').addEventListener('touchstart', e => { if (typing && !e.target.closest('button, a')) ta.blur(); }, { passive: true });
  const box = wrapEl.querySelector('.ch-list');
  box.addEventListener('scroll', () => {
    if (box.scrollTop < 60 && S.chat.more && !S.chat.loading && S.chat.list?.length) S.loadOlderChat();
    if (atBottom(box) && newBelow) seen();
  }, { passive: true });
  bindKeyboard();
  paintList(ava, { force: true });
}

function msgMenu(id) {
  const m = S.chat.list?.find(x => String(x.id) === String(id));
  if (!m || m.deleted || m.pending) return;
  const opts = [{ label: '복사', icon: 'copy', value: 'copy' }];
  if (m.user_id === me() && !m.failed) opts.push({ label: '삭제', icon: 'trash', value: 'del', danger: true });
  choose('메시지', opts).then(async v => {
    if (v === 'copy') {
      try { await navigator.clipboard.writeText(m.body); toast('복사했어요'); } catch { toast('복사하지 못했어요', 'warn'); }
    }
    if (v === 'del' && await confirmSheet('메시지 삭제', '크루 모두에게 「삭제된 메시지입니다」로 보여요.', { ok: '삭제', danger: true })) {
      S.deleteChat(m.id).catch(e => toast(errMsg(e), 'warn'));
    }
  });
}

/** 최근(오늘 우선) 끝낸 운동 → 운동 인증 카드 글. 없으면 null */
export function lastWorkoutCard(st = getState()) {
  const s = doneSessions(st.sessions).pop();
  if (!s) return null;
  const sm = sessionSummary(s);
  let prs = [];
  try { prs = records().events.filter(e => e.sessionId === s.id).map(e => `${e.name} 신기록`); } catch { /* 기록 없음 */ }
  return { today: s.date === todayKey(), date: s.date, text: workoutCardText({ date: s.date, parts: sm.parts, durationSec: sm.durationSec, exercises: sm.exercises, sets: sm.sets, volume: sm.volume, prs: [...new Set(prs)] }) };
}

/** 「+」: 운동 인증 · 자주 쓰는 말 — 고르면 바로 보낸다 */
function plusMenu() {
  const card = lastWorkoutCard();
  const opts = [];
  if (card) opts.push({ label: card.today ? '🏋️ 오늘 운동 인증하기' : `🏋️ 최근 운동 인증하기 (${card.date.slice(5).replace('-', '/')})`, value: 'card', hint: '부위·세트·볼륨을 카드로' });
  else opts.push({ label: '🏋️ 운동 인증하기', value: 'none', hint: '운동을 끝내면 카드로 보낼 수 있어요' });
  opts.push({ sep: true });
  QUICK_PHRASES.forEach(p => opts.push({ label: p, value: `q:${p}` }));
  choose('보내기', opts).then(v => {
    if (!v || v === 'none') { if (v === 'none') toast('오늘 끝낸 운동이 아직 없어요'); return; }
    sendText(v === 'card' ? card.text : v.slice(2));
  });
}

export function chatAction(action, el) {
  switch (action) {
    case 'ch-send': send(); wrapEl?.querySelector('#ch-input')?.focus(); return false;
    case 'ch-plus': plusMenu(); return false;
    case 'ch-older': S.loadOlderChat(); return false;
    case 'ch-down': {
      const box = wrapEl?.querySelector('.ch-list');
      if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
      seen();
      return false;
    }
    case 'ch-bell': {
      const off = !S.chat.pushOff;
      S.setChatPushOff(off).then(() => toast(off ? '채팅 알림을 껐어요' : '채팅 알림을 켰어요')).catch(e => toast(errMsg(e), 'warn'));
      return false;
    }
    case 'ch-retry': {
      const m = S.chat.list?.find(x => String(x.id) === el.dataset.id);
      if (!m) return false;
      choose('보내지 못한 메시지', [{ label: '다시 보내기', icon: 'share', value: 'again' }, { label: '지우기', icon: 'trash', value: 'drop', danger: true }]).then(v => {
        if (v === 'again') { S.chat.list = S.chat.list.map(x => (x.id === m.id ? { ...x, failed: false } : x)); S.notify(); deliver({ ...m, failed: false }); }
        if (v === 'drop') { S.chat.list = S.chat.list.filter(x => x.id !== m.id); S.notify(); }
      });
      return false;
    }
  }
  return false;
}

/** 다른 탭으로 가면 틀을 버린다 */
export function leaveChat() { wrapEl = null; typing = false; document.body.classList.remove('ch-typing'); }
