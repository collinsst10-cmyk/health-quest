// 크루 채팅 계산(화면·서버와 무관한 순수 함수) — 카톡 단톡방처럼 보이게 말풍선을 묶고 안 읽은 사람 수를 센다.
// 이 파일은 화면(window)에 손대지 않는다 — 테스트가 그대로 불러온다.
import { DOW } from './date.js';

export const CHAT_MAX = 500;      // 한 번에 보낼 수 있는 글자 수 (서버 send_crew_chat과 같다)
export const CHAT_PAGE = 50;      // 한 번에 불러오는 메시지 수

const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minKey = d => `${dayKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** 「오후 3:05」 */
export function timeLabel(iso) {
  const d = new Date(iso), h = d.getHours();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(d.getMinutes())}`;
}
/** 「2026년 12월 19일 토요일」 */
export function dateLabel(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`;
}

/** 메시지 목록 합치기: id로 중복을 없애고 오래된 순. 같은 id면 새로 온 쪽(지움 표시 등)을 쓴다 */
export function mergeMessages(list = [], rows = []) {
  const m = new Map(list.map(x => [x.id, x]));
  rows.forEach(r => { if (r && r.id != null) m.set(r.id, { ...m.get(r.id), ...r }); });
  return [...m.values()].sort((a, b) => a.id - b.id);
}

/** 이 메시지를 아직 안 읽은 사람 수 (보낸 사람 빼고). reads: Map(user_id → last_read) */
export function unreadCount(msg, memberIds, reads) {
  let n = 0;
  memberIds.forEach(id => { if (id !== msg.user_id && (reads.get(id) || 0) < msg.id) n++; });
  return n;
}

/** 내가 안 읽은 메시지 수 (내가 보낸 건 빼고) */
export function myUnread(list, me, lastRead) {
  return list.filter(x => x.user_id !== me && x.id > (lastRead || 0) && !x.deleted).length;
}

/**
 * 화면에 그릴 줄 목록: 날짜 구분선 + 말풍선.
 * 같은 사람이 같은 분에 이어 보낸 메시지는 한 묶음 — 이름·사진은 묶음 첫 줄에만, 시각은 마지막 줄에만 (카톡과 같다).
 */
export function chatRows(list, me, memberIds = [], reads = new Map()) {
  const out = [];
  let prevDay = '', prev = null;
  list.forEach((m, i) => {
    const d = new Date(m.created_at), day = dayKey(d);
    if (day !== prevDay) { out.push({ type: 'date', key: `d${day}`, label: dateLabel(m.created_at) }); prevDay = day; prev = null; }
    const next = list[i + 1];
    const same = (a, b) => a && b && a.user_id === b.user_id && minKey(new Date(a.created_at)) === minKey(new Date(b.created_at));
    out.push({
      type: 'msg', key: `m${m.id}`, ...m,
      mine: m.user_id === me,
      first: !same(prev, m),
      last: !same(m, next),
      unread: m.pending ? 0 : unreadCount(m, memberIds, reads),
    });
    prev = m;
  });
  return out;
}

/** 보낼 글 다듬기: 앞뒤 빈칸 빼고, 빈 줄은 두 줄까지. 비었으면 '' */
export function cleanBody(s) {
  return String(s || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, CHAT_MAX);
}
