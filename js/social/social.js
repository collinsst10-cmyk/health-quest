// 커뮤니티 서버(Supabase) 연동 — 로그인, 친구, 피드, 공동 목표, 체크인 동기화.
// 운동 기록 원본은 계속 이 기기(localStorage)에 있고, 서버에는 공유한 요약과 운동한 날짜만 올라간다.
// 모든 접근 권한은 서버의 RLS 정책(supabase/schema.sql)이 검증하며, 여기의 확인은 화면 표시용일 뿐이다.
import { replaceCatalog } from '../data/catalog.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { getState, subscribe, updateProfile, records, routines as R } from '../workout/state.js';
import { addDays, todayKey } from '../utils/date.js';
import { mergeMessages, myUnread, CHAT_PAGE } from '../utils/chat.js';
import { checkinsFrom, diffCheckins, postFromSession, postStats, statsChanged, liveFromActive, mergeLive, LIVE_GRACE_MS } from './payload.js';
import { startAccountSync, stopAccountSync, flushBeforeLogout, forgetDevice } from '../sync/sync.js';
import { openSheet, choose } from '../ui/sheet.js';
import { toast } from '../ui/components.js';

const TOMB_KEY = 'zt.social.tomb.v1';      // 이 기기에서 삭제한 세션 id (서버 정리 대기)
const INVITE_KEY = 'zt.social.invite.v1';  // 로그인 전에 받은 초대 코드
const SYNC_DAYS = 180;

export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/** status: off(미설정) · loading · error(연결 실패) · out(로그아웃) · in(로그인) */
export const social = { status: configured ? 'loading' : 'off', user: null, me: null, error: '', incoming: 0, posted: new Set(), recovery: false, syncing: false, admin: false };

let sb = null;
const listeners = new Set();
export const onSocial = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const notify = () => listeners.forEach(fn => fn());

const uid = () => social.user?.id;
const redirectUrl = () => `${location.origin}${location.pathname}`;

// ---------- 오류 메시지 ----------
export function errText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않습니다';
  if (/Email not confirmed/i.test(m)) return '이메일 인증을 먼저 완료하세요. 받은 메일의 링크를 눌러 주세요';
  if (/already registered|already been registered/i.test(m)) return '이미 가입된 이메일입니다';
  if (/Password should be|weak password/i.test(m)) return '비밀번호는 6자 이상이어야 합니다';
  if (/rate limit|too many|over_email_send_rate_limit|For security purposes/i.test(m)) return '요청이 너무 잦습니다. 잠시 후 다시 시도하세요';
  if (/invalid invite/i.test(m)) return '유효하지 않은 초대 링크입니다';
  if (/duplicate key|23505/i.test(m)) return '이미 요청했거나 친구입니다';
  if (/row-level security|permission denied|42501/i.test(m)) return '권한이 없는 요청입니다';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return '서버에 연결할 수 없습니다. 네트워크를 확인하세요';
  if (/Unable to validate email|invalid format/i.test(m)) return '이메일 형식이 올바르지 않습니다';
  if (/provider is not enabled|Unsupported provider/i.test(m)) return '이 로그인 방법은 아직 준비 중입니다. 다른 방법으로 로그인하세요';
  if (/Token has expired|otp.*(invalid|expired)|invalid.*otp/i.test(m)) return '코드가 맞지 않거나 시간이 지났습니다. 새 코드를 받아 주세요';
  if (/Signups not allowed/i.test(m)) return '지금은 새로 가입할 수 없습니다';
  if (/manual linking is disabled|manual_linking_disabled/i.test(m)) return '계정 연결이 아직 준비되지 않았습니다. 관리자에게 알려 주세요';
  if (/already linked to another user|identity_already_exists|already exists/i.test(m)) return '그 계정은 이미 다른 회원으로 가입돼 있어요. 관리자에게 두 계정 합치기를 요청하세요';
  return m || '알 수 없는 오류가 발생했습니다';
}
const must = ({ data, error }) => { if (error) throw error; return data; };

// ---------- 시작 ----------
export async function initSocial() {
  watchSessions();
  if (!configured) return;
  await connect();
  window.addEventListener('online', () => { retryNow(); if (sb) refreshCatalog().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retryNow(); });
}

let connecting = false;
async function connect() {
  if (connecting) return;
  connecting = true;
  clearTimeout(retryTimer);
  try {
    if (!sb) {
      const { createClient } = await import('../vendor/supabase.js');
      // 관리자 구글 로그인에서 돌아온 주소(?admin=1)의 인증 코드는 관리자 클라이언트(js/social/adminAuth.js)가 처리한다
      sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: !adminReturn(), autoRefreshToken: true } });
      // 콜백 안에서 다른 Supabase 호출을 기다리면 교착될 수 있어 다음 틱으로 넘긴다.
      // INITIAL_SESSION은 아래 getSession이 처리하므로 건너뛴다 — 인터넷이 약해 로그인 갱신에 실패하면 이 신호가 「로그아웃」처럼 와서
      // 로그인한 회원에게 로그인 화면이 떴다.
      sb.auth.onAuthStateChange((event, session) => { if (event !== 'INITIAL_SESSION') setTimeout(() => onAuth(event, session), 0); });
    }
    const urlErr = new URLSearchParams(location.search).get('error_description');
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    cleanAuthUrl();
    afterLinkReturn(data.session?.user, urlErr);
    await onAuth('INITIAL', data.session);
    await refreshCatalog().catch(() => {});
  } catch (e) {
    // 기다리는 사이 자동 갱신이 먼저 성공했으면 그대로 둔다
    if (social.status !== 'in') { social.status = 'error'; social.error = errText(e); retryLater(); }
    cleanAuthUrl();
    notify();
  } finally { connecting = false; }
}

// ---------- 연결 실패 뒤 다시 시도 ----------
// 예전에는 켤 때 한 번 실패하면(지하 헬스장 등) 앱을 껐다 켤 때까지 크루·동기화가 멈춰 있었다.
let retryTimer = 0, retryN = 0, setupFailed = false;
function retryLater() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(retryNow, [5, 15, 30, 60, 120][Math.min(retryN++, 4)] * 1000); // 라이브러리가 실패를 60초쯤 기억하므로 너무 자주 묻지 않는다
}
function retryNow() {
  if (social.status !== 'error' && !setupFailed) return;
  if (document.hidden || navigator.onLine === false) return; // 돌아오거나 다시 연결되면 그때 한다
  setupFailed = false;
  connect();
}

// 이메일 인증 링크로 돌아왔을 때 주소의 ?code= 를 지운다 (해시 라우팅은 그대로)
const adminReturn = () => new URLSearchParams(location.search).get('admin') === '1';
function cleanAuthUrl() {
  if (adminReturn()) return;
  const u = new URL(location.href);
  let dirty = false;
  ['code', 'error', 'error_code', 'error_description'].forEach(k => { if (u.searchParams.has(k)) { u.searchParams.delete(k); dirty = true; } });
  if (dirty) history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`);
}

let lastUid = null;
async function onAuth(event, session) {
  if (event === 'PASSWORD_RECOVERY') social.recovery = true;
  const user = session?.user || null;
  if (social.user?.id !== user?.id) social.admin = false;
  social.user = user;
  social.status = user ? 'in' : 'out';
  if (!user) { social.me = null; social.incoming = 0; social.posted = new Set(); lastUid = null; stopAccountSync(); stopPresence(); stopChat(); notify(); return; }
  if (lastUid === user.id && event !== 'USER_UPDATED') { notify(); return; }
  lastUid = user.id;
  notify();
  try {
    // 구글·카카오로 처음 만든 계정이면 "이미 가입하셨나요?"부터 묻는다 (중복 계정 막기)
    if (!await confirmNewAccount(user)) return;
    if (uid() !== user.id) return;
    // 내 운동 기록부터 계정과 맞춘다 (다른 계정에 연결돼 있던 기기면 비우고 새로고침)
    if (!await startAccountSync(sb, user)) return;
    if (uid() !== user.id) return;
    const role = await sb.from('gym_roles').select('role').eq('user_id', user.id).maybeSingle();
    if (uid() !== user.id) return;
    social.admin = role.data?.role === 'admin';
    notify();
    await loadMe();
    await pushProfile(true);
    startPresence();
    startChat();
    await acceptPendingInvite();
    await refreshIncoming();
    await syncAll();
    retryN = 0;
  } catch (e) {
    console.warn('[social]', e);
    if (uid() === user.id) { lastUid = null; setupFailed = true; retryLater(); } // 준비가 끝까지 안 됐으면 조금 뒤 처음부터 다시
  }
  notify();
}

async function refreshCatalog() {
  const rows = must(await sb.from('gym_catalog').select('id, data').order('id').limit(1000));
  replaceCatalog(rows);
  notify();
}

export async function saveCatalog(rows) {
  if (!social.admin) throw Error('관리자 권한이 필요합니다');
  must(await sb.from('gym_catalog').upsert(rows.map(row => ({ ...row, updated_at: new Date().toISOString() }))));
  await refreshCatalog();
}

// ---------- 인증 ----------
/** 구글·카카오: 그 회사 로그인 화면으로 갔다가 이 주소로 돌아온다. 처음이면 자동으로 가입된다 */
export async function signInWith(provider) {
  const queryParams = provider === 'google' ? { prompt: 'select_account' } : undefined;
  must(await sb.auth.signInWithOAuth({ provider, options: { redirectTo: redirectUrl(), queryParams } }));
}

// ---------- 구글·카카오 한 계정으로 연결 ----------
// 카카오는 이메일을 주지 않아 Supabase가 같은 사람인지 모른다. 그래서 직접 연결하게 한다.
const PNAME = { google: '구글', kakao: '카카오' };
const NEW_OK = 'yg.acct.ok.';         // 이 계정은 "처음이에요"라고 답함 (기기 기록을 지워도 남게 zt. 밖에 둔다)
const LINKING = 'yg.acct.linking';    // 연결하러 떠난 로그인 방법
const BACK_HINT = 'yg.acct.back';     // 새 계정을 지우고 원래 계정으로 돌아갈 때의 안내
export const providersOf = u => (u?.app_metadata?.providers?.length ? u.app_metadata.providers : [u?.app_metadata?.provider]).filter(Boolean);

/** 로그인된 계정에 다른 로그인 방법(구글·카카오)을 붙인다. 그 회사 화면으로 갔다가 돌아온다 */
export async function linkProvider(provider) {
  const queryParams = provider === 'google' ? { prompt: 'select_account' } : undefined;
  sessionStorage.setItem(LINKING, provider);
  try { must(await sb.auth.linkIdentity({ provider, options: { redirectTo: redirectUrl(), queryParams } })); }
  catch (e) { sessionStorage.removeItem(LINKING); throw e; }
}

const notice = (title, msg) => openSheet({ title, render: () => `<p class="sheet-msg">${msg}</p><div class="btn-row"><button type="button" class="btn primary" data-action="ok">확인</button></div>`, onAction: () => 'close' });

// 연결하고 돌아왔거나, 새 계정을 지우고 돌아왔을 때 결과를 알려 준다
function afterLinkReturn(user, urlErr) {
  const linking = sessionStorage.getItem(LINKING);
  const back = sessionStorage.getItem(BACK_HINT);
  sessionStorage.removeItem(LINKING); sessionStorage.removeItem(BACK_HINT);
  if (back) notice('원래 계정으로 로그인하세요', `${back}로 로그인한 뒤 <b>MY › ${back === '구글' ? '카카오' : '구글'} 연결</b>을 누르면, 다음부터 둘 다 같은 계정으로 들어와요.`);
  if (!linking) return;
  if (user && providersOf(user).includes(linking)) setTimeout(() => toast(`${PNAME[linking]} 연결 완료 · 이제 둘 다 같은 계정이에요`), 300);
  else if (urlErr) setTimeout(() => toast(errText(urlErr), 'warn'), 300);
}

/** 구글·카카오로 방금 처음 만든 계정이면 이미 가입했는지 묻는다. false면 이 계정을 지우고 나갔다 */
async function confirmNewAccount(user) {
  const list = providersOf(user);
  const made = Date.parse(user.created_at);
  const seen = Date.parse(user.last_sign_in_at || user.created_at);
  const fresh = Date.now() - made < 30 * 60e3 && seen - made < 60e3 && list.length === 1 && PNAME[list[0]];
  if (!fresh) return true;
  try { if (localStorage.getItem(NEW_OK + user.id)) return true; } catch { /* 무시 */ }
  const other = list[0] === 'kakao' ? '구글' : '카카오';
  const pick = await choose('용원헬스에 처음 가입하시나요?', [
    { value: 'new', label: '네, 처음이에요', hint: `${PNAME[list[0]]} 계정으로 시작합니다` },
    { value: 'old', label: `이미 ${other}로 가입했어요`, hint: '이 계정은 만들지 않고 원래 계정으로 돌아갑니다' },
  ]);
  if (pick !== 'old') { try { localStorage.setItem(NEW_OK + user.id, '1'); } catch { /* 무시 */ } return true; }
  try { must(await sb.rpc('delete_new_empty_account')); } catch (e) { console.warn('[social] 새 계정 지우기 실패', e); }
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* 무시 */ }
  sessionStorage.setItem(BACK_HINT, other);
  // 이 기기의 기록은 그대로 둔다 (원래 계정으로 로그인하면 합쳐진다)
  location.replace(`${location.pathname}#/home`);
  location.reload();
  return false;
}

/** 이메일로 로그인 코드(와 링크) 보내기. 처음이면 자동으로 가입된다 */
export async function sendEmailCode(email) {
  must(await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectUrl(), shouldCreateUser: true } }));
}
export async function verifyEmailCode(email, token) {
  must(await sb.auth.verifyOtp({ email: email.trim(), token: token.replace(/\s/g, ''), type: 'email' }));
}
/** 로그아웃 전에 남은 기록을 올려 보고, 못 올린 항목 수를 돌려준다 */
export const pendingBeforeLogout = () => flushBeforeLogout();
/** 로그아웃: 계정에서 나가고 이 기기의 기록을 지운 뒤 처음 화면으로 */
export async function logout() {
  try { await sb?.auth.signOut({ scope: 'local' }); } catch { /* 오프라인이어도 이 기기에서는 나간다 */ }
  await forgetDevice();
  location.replace(`${location.pathname}#/home`);
  location.reload();
}
export async function signUp(email, password, nickname) {
  const data = must(await sb.auth.signUp({ email, password, options: { data: { nickname: (nickname || '').trim().slice(0, 20) }, emailRedirectTo: redirectUrl() } }));
  return { needsConfirm: !data.session };
}
export async function signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); }
export const signOut = logout;
export async function resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() })); }
export async function updatePassword(password) { must(await sb.auth.updateUser({ password })); social.recovery = false; notify(); }

// ---------- 프로필 ----------
async function loadMe() {
  social.me = must(await sb.from('profiles').select('id,nickname,avatar,share_workouts,share_body').eq('id', uid()).single());
}

/** 이 기기의 닉네임·사진·공개 범위를 서버 프로필에 반영. 첫 로그인 때 이 기기 닉네임이 기본값이면 서버 닉네임을 가져온다. */
export async function pushProfile(first = false) {
  if (social.status !== 'in' || !social.me) return;
  const { profile, settings } = getState();
  const isDefault = !profile.nickname || profile.nickname === '나';
  if (first && isDefault && social.me.nickname) { updateProfile({ nickname: social.me.nickname }); }
  const patch = {
    nickname: ((isDefault ? social.me.nickname : profile.nickname) || '').slice(0, 20) || '운동러',
    avatar: profile.photo && profile.photo.length <= 60000 ? profile.photo : null,
    share_workouts: settings.shareWorkouts,
    share_body: settings.shareBody,
  };
  const changed = Object.keys(patch).some(k => social.me[k] !== patch[k]);
  if (!changed) return;
  social.me = must(await sb.from('profiles').update(patch).eq('id', uid()).select('id,nickname,avatar,share_workouts,share_body').single());
}

// ---------- 기록 동기화 (체크인 날짜 + 이미 공유한 게시물 통계) ----------
const readTomb = () => { try { return JSON.parse(localStorage.getItem(TOMB_KEY)) || []; } catch { return []; } };
const writeTomb = ids => { try { localStorage.setItem(TOMB_KEY, JSON.stringify(ids.slice(-500))); } catch { /* 저장 공간 부족 */ } };

let prevSessions = null;
let syncTimer = 0;
function watchSessions() {
  prevSessions = getState().sessions;
  subscribe(ev => {
    const cur = getState().sessions;
    if (cur !== prevSessions) {
      // 이 기기에서 지운 세션만 서버에서도 지운다 (다른 기기에서 올린 기록은 건드리지 않음)
      const now = new Set(cur.map(s => s.id));
      const removed = prevSessions.filter(s => s.status === 'done' && !now.has(s.id)).map(s => s.id);
      if (removed.length && configured) writeTomb([...new Set([...readTomb(), ...removed])]);
      prevSessions = cur;
      scheduleSync();
    }
    if (ev.changed === 'profile' || ev.changed === 'settings') { clearTimeout(profileTimer); profileTimer = setTimeout(() => pushProfile().catch(e => console.warn('[social]', e)), 800); }
    // 공개 ↔ 숨김을 바꾸면 크루에 올린 운동 요약도 비우거나 다시 채운다
    const hideNow = getState().settings.shareWorkouts === 'private';
    if (hideNow !== prevHide) { prevHide = hideNow; scheduleSync(); }
    trackLive();
  });
}
let profileTimer = 0;
let prevHide = null;
function scheduleSync() {
  if (social.status !== 'in') return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncAll().catch(e => console.warn('[social]', e)), 1500);
}

export async function syncAll() {
  if (social.status !== 'in' || social.syncing) return;
  social.syncing = true;
  try {
    const me = uid();
    const tomb = readTomb();
    const { sessions } = getState();
    const local = new Map(sessions.filter(s => s.status === 'done').map(s => [s.id, s]));
    // 체크인
    const since = addDays(todayKey(), -SYNC_DAYS);
    // 크루(회원 모두 공개)용 운동 요약 칸이 서버에 있으면 요약도 함께 맞춘다. 「숨김」이면 요약은 비워 올린다.
    const crew = await hasCrewSummary();
    const remote = must(await sb.from('workout_checkins').select(crew ? 'session_id,workout_date,summary' : 'session_id,workout_date').eq('user_id', me).gte('workout_date', since));
    const hide = getState().settings.shareWorkouts === 'private';
    const mineNow = checkinsFrom(sessions, since, crew).map(x => (crew && hide ? { ...x, summary: {} } : x));
    const { add, remove } = diffCheckins(mineNow, remote.filter(r => local.has(r.session_id) || tomb.includes(r.session_id)));
    const del = [...new Set([...remove, ...tomb])];
    if (del.length) must(await sb.from('workout_checkins').delete().eq('user_id', me).in('session_id', del));
    if (add.length && crew) must(await sb.from('workout_checkins').upsert(add.map(x => ({ ...x, user_id: me })), { onConflict: 'user_id,session_id' }));
    else if (add.length) {
      const changed = add.filter(x => remote.some(r => r.session_id === x.session_id)).map(x => x.session_id);
      if (changed.length) must(await sb.from('workout_checkins').delete().eq('user_id', me).in('session_id', changed));
      must(await sb.from('workout_checkins').insert(add.map(x => ({ ...x, user_id: me }))));
    }
    // 게시물
    const mine = must(await sb.from('workout_posts').select('id,session_id,title,workout_date,duration_sec,exercise_count,set_count,volume_kg,cardio_km,parts,exercises,prs').eq('user_id', me));
    const ev = records().events;
    const gone = mine.filter(p => tomb.includes(p.session_id)).map(p => p.id);
    if (gone.length) must(await sb.from('workout_posts').delete().in('id', gone));
    for (const p of mine) {
      const s = local.get(p.session_id);
      if (!s) continue;
      const stats = postStats(s, ev);
      if (statsChanged(p, stats)) must(await sb.from('workout_posts').update(stats).eq('id', p.id));
    }
    social.posted = new Set(mine.filter(p => !gone.includes(p.id)).map(p => p.session_id));
    if (tomb.length) writeTomb(readTomb().filter(id => !tomb.includes(id)));
  } finally {
    social.syncing = false;
  }
  notify();
}

// ---------- 피드 ----------
const POST_SEL = 'id,user_id,session_id,title,workout_date,duration_sec,exercise_count,set_count,volume_kg,cardio_km,parts,exercises,prs,routine_code,note,photo,visibility,created_at,'
  + 'author:profiles!workout_posts_user_id_fkey(id,nickname,avatar),post_likes(user_id),post_comments(id,user_id,body,created_at,author:profiles!post_comments_user_id_fkey(id,nickname,avatar))';
export const PAGE = 15;

/** scope: friends(친구+나) · public(전체 공개) · user(특정 사용자) */
export async function loadFeed({ scope = 'friends', userId = null, friendIds = [], offset = 0 } = {}) {
  let q = sb.from('workout_posts').select(POST_SEL).order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
  if (scope === 'friends') q = q.in('user_id', [uid(), ...friendIds]);
  if (scope === 'public') q = q.eq('visibility', 'public');
  if (scope === 'user') q = q.eq('user_id', userId);
  const rows = must(await q);
  rows.forEach(p => p.post_comments?.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  return rows;
}

export function routineCodeFor(session) {
  if (session.routineId && getState().routines.some(r => r.id === session.routineId)) return R.toCode(session.routineId);
  return R.codeFromSession(session);
}

export async function sharePost(session, opts) {
  const row = { ...postFromSession(session, { prEvents: records().events, ...opts }), user_id: uid() };
  const data = must(await sb.from('workout_posts').upsert(row, { onConflict: 'user_id,session_id' }).select('id').single());
  social.posted.add(session.id);
  notify();
  return data.id;
}
/** 내가 올린 게시물 전체의 공개 범위를 한 번에 바꾼다 (예: 모두 숨기기) */
// 휴식 끝 푸시 알림: 이 기기 등록·예약 (supabase/rest_push.sql)
export async function savePushSub(endpoint, p256dh, auth) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('save_push_sub', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth }));
}
export async function setRestPush(endpoint, fireAt, label = null) {
  if (!sb || !uid()) throw Error('login');
  return !!must(await sb.rpc('set_rest_push', { p_endpoint: endpoint, p_fire_at: fireAt, p_label: label }));
}
// 크루 알림: 크루 멤버 잠금 화면으로 — kind 'poke'(콕 찌르기) · 'cheer'(박수) (supabase/poke.sql). 답: { ok, reason, left, limit, devices }
export async function crewPushStatus(userId, kind = 'poke') {
  if (!sb || !uid()) throw Error('login');
  return must(await sb.rpc('crew_push_status', { p_to: userId, p_kind: kind }));
}
export async function sendCrewPush(userId, kind = 'poke', message = null) {
  if (!sb || !uid()) throw Error('login');
  return must(await sb.rpc('send_crew_push', { p_to: userId, p_kind: kind, p_message: message }));
}
/** 내가 크루 알림(콕·박수) 받기를 껐는지 */
export async function myCrewPushOff() {
  if (!sb || !uid()) throw Error('login');
  return !!must(await sb.rpc('my_crew_push_off'));
}
export async function setCrewPushOff(off) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('set_crew_push_off', { p_off: !!off }));
}
// 크루 모임(만나는 날 정하기, supabase/meetup.sql) — 최근 60일 안에 만든 모임과 투표
export async function loadMeetups() {
  if (!sb || !uid()) throw Error('login');
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  return must(await sb.from('crew_meetups').select('id,host,title,slots,fixed,created_at,crew_meetup_votes(user_id,slot)')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(50));
}
export async function createMeetup(title, slots) {
  if (!sb || !uid()) throw Error('login');
  return must(await sb.rpc('create_meetup', { p_title: title, p_slots: slots }));
}
export async function voteMeetup(id, slot, on) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('vote_meetup', { p_id: id, p_slot: slot, p_on: !!on }));
}
export async function fixMeetup(id, slot) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('fix_meetup', { p_id: id, p_slot: slot }));
}
export async function cancelMeetup(id) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('cancel_meetup', { p_id: id }));
}
// ---------- 크루 채팅 (supabase/crew_chat.sql) — 카톡 단톡방처럼 크루 모두가 한 방 ----------
// 메시지와 「어디까지 읽었나」를 Supabase Realtime으로 받아 바로 보여 준다.
// 연결이 끊겼다 돌아오면(아이폰 앱이 뒤로 갔다 오면) 마지막 메시지 다음부터 다시 받아 빈틈을 메운다.
export const chat = { list: null, reads: new Map(), members: [], more: true, loading: false, err: '', pushOff: null, live: false };
let chatCh = null, chatPoll = 0;
const chatTop = () => chat.list?.filter(x => !x.pending).pop()?.id || 0;
/** 크루 탭 「채팅」 옆 숫자 · 아래 메뉴 크루 점: 내가 안 읽은 메시지 수 */
export const chatUnread = () => (chat.list && uid() ? myUnread(chat.list, uid(), chat.reads.get(uid())) : 0);

async function loadChatReads() {
  const rows = must(await sb.from('crew_chat_reads').select('user_id,last_read'));
  chat.reads = new Map(rows.map(r => [r.user_id, Number(r.last_read) || 0]));
}
/** 처음 불러오기: 최근 메시지 + 크루 명단 + 읽음 */
export async function loadChat(force = false) {
  if (!sb || !uid() || chat.loading || (chat.list && !force)) return;
  chat.loading = true; chat.err = '';
  try {
    const [rows, members] = await Promise.all([
      sb.from('crew_chat').select('id,user_id,body,deleted,created_at').order('id', { ascending: false }).limit(CHAT_PAGE).then(must),
      sb.from('profiles').select(PROFILE_SEL).limit(500).then(must),
      loadChatReads(),
    ]);
    chat.members = members;
    chat.list = mergeMessages(force ? (chat.list || []).filter(x => x.pending) : [], rows.map(r => ({ ...r, id: Number(r.id) })));
    chat.more = rows.length === CHAT_PAGE;
  } catch (e) {
    chat.err = /crew_chat|42P01|PGRST20/.test(`${e?.code} ${e?.message}`) ? 'soon' : errText(e);
    if (!chat.list) chat.list = [];
  } finally { chat.loading = false; notify(); }
}
/** 위로 올리면: 더 오래된 메시지 */
export async function loadOlderChat() {
  if (!sb || !chat.list?.length || !chat.more || chat.loading) return;
  chat.loading = true;
  try {
    const first = chat.list.find(x => !x.pending)?.id || 0;
    const rows = must(await sb.from('crew_chat').select('id,user_id,body,deleted,created_at').lt('id', first).order('id', { ascending: false }).limit(CHAT_PAGE));
    chat.list = mergeMessages(chat.list, rows.map(r => ({ ...r, id: Number(r.id) })));
    chat.more = rows.length === CHAT_PAGE;
  } catch (e) { toast(errText(e), 'warn'); } finally { chat.loading = false; notify(); }
}
/** 놓친 메시지 채우기 (다시 연결됐을 때·앱으로 돌아왔을 때) — 그 사이 지워진 메시지도 맞춘다 */
export async function catchUpChat() {
  if (!sb || !uid() || !chat.list) return;
  if (chat.err) { loadChat(true); return; } // 처음 불러오기가 실패했으면 최근 대화부터 다시
  try {
    const first = chat.list.find(x => !x.pending)?.id || 0;
    for (let i = 0; i < 5; i++) {
      const rows = must(await sb.from('crew_chat').select('id,user_id,body,deleted,created_at').gt('id', chatTop()).order('id').limit(CATCH_UP));
      if (!chat.list) return;
      if (rows.length) chat.list = mergeMessages(chat.list, rows.map(r => ({ ...r, id: Number(r.id) })));
      if (rows.length < CATCH_UP) break;
    }
    const gone = must(await sb.from('crew_chat').select('id').gte('id', first).eq('deleted', true).order('id', { ascending: false }).limit(200));
    await loadChatReads();
    if (!chat.list) return;
    const have = new Set(chat.list.map(x => x.id));
    chat.list = mergeMessages(chat.list, gone.map(r => ({ id: Number(r.id), deleted: true, body: '-' })).filter(r => have.has(r.id)));
    notify();
  } catch (e) { console.warn('[chat]', e); }
}
const CATCH_UP = 200;
export async function sendChat(body) {
  if (!sb || !uid()) throw Error('login');
  const id = Number(must(await sb.rpc('send_crew_chat', { p_body: body })));
  chat.reads.set(uid(), Math.max(chat.reads.get(uid()) || 0, id));
  return id;
}
let readBusy = false;
/** 여기까지 읽음 (화면에 채팅이 보일 때) */
export async function markChatRead() {
  const top = chat.list?.filter(x => !x.pending).pop()?.id || 0;
  const me = uid();
  if (!sb || !me || !top || readBusy || (chat.reads.get(me) || 0) >= top) return;
  readBusy = true;
  const before = chat.reads.get(me) || 0;
  chat.reads.set(me, top);
  try { must(await sb.rpc('read_crew_chat', { p_last: top })); }
  catch (e) { console.warn('[chat] read', e); if (chat.reads.get(me) === top) chat.reads.set(me, before); } // 서버에 못 남겼으면 다음에 다시
  finally { readBusy = false; }
}
export async function deleteChat(id) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('delete_crew_chat', { p_id: id }));
  chat.list = mergeMessages(chat.list || [], [{ id, deleted: true, body: '-' }]);
  notify();
}
export async function loadChatPushOff() {
  if (!sb || !uid()) return;
  try { chat.pushOff = !!must(await sb.rpc('my_chat_push_off')); } catch { chat.pushOff = null; }
  notify();
}
export async function setChatPushOff(off) {
  if (!sb || !uid()) throw Error('login');
  must(await sb.rpc('set_chat_push_off', { p_off: !!off }));
  chat.pushOff = !!off;
  notify();
}
let chatNotifyT = 0;
const chatNotify = () => { clearTimeout(chatNotifyT); chatNotifyT = setTimeout(notify, 60); }; // 한꺼번에 온 변화는 한 번만 다시 그린다
function startChat() {
  if (chatCh || !sb || social.status !== 'in') return;
  loadChat();
  chatCh = sb.channel('crew-chat')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_chat' }, ({ new: r }) => {
      if (!r?.id || !chat.list) return;
      // 아직 안 불러온 옛 메시지가 바뀐 것(삭제)은 넣지 않는다 — 넣으면 그 사이 대화가 빈 채로 이어져 보인다
      if (Number(r.id) < (chat.list.find(x => !x.pending)?.id || 0)) return;
      chat.list = mergeMessages(chat.list, [{ ...r, id: Number(r.id) }]);
      chatNotify();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_chat_reads' }, ({ new: r }) => {
      if (!r?.user_id) return;
      chat.reads.set(r.user_id, Math.max(chat.reads.get(r.user_id) || 0, Number(r.last_read) || 0));
      chatNotify();
    })
    .subscribe(status => {
      const was = chat.live;
      chat.live = status === 'SUBSCRIBED';
      if (chat.live && !was) catchUpChat();
    });
  // 실시간 연결이 안 될 때를 대비해 20초마다 한 번 확인 (연결돼 있으면 건너뜀)
  clearInterval(chatPoll);
  chatPoll = setInterval(() => { if (!chat.live && !document.hidden) catchUpChat(); }, 20000);
  document.addEventListener('visibilitychange', onChatVisible);
}
function onChatVisible() { if (!document.hidden) catchUpChat(); }
function stopChat() {
  const ch = chatCh;
  chatCh = null; chat.live = false;
  clearInterval(chatPoll);
  document.removeEventListener('visibilitychange', onChatVisible);
  if (ch) sb?.removeChannel(ch).catch(() => {});
  Object.assign(chat, { list: null, reads: new Map(), members: [], more: true, loading: false, err: '', pushOff: null });
}

export async function setAllMyPostsVisibility(visibility) { must(await sb.from('workout_posts').update({ visibility }).eq('user_id', uid())); }
export async function updatePost(id, patch) { must(await sb.from('workout_posts').update(patch).eq('id', id).eq('user_id', uid())); }
export async function deletePost(id, sessionId) {
  must(await sb.from('workout_posts').delete().eq('id', id).eq('user_id', uid()));
  if (sessionId) social.posted.delete(sessionId);
}
export async function setLike(postId, on) {
  if (on) must(await sb.from('post_likes').insert({ post_id: postId, user_id: uid() }));
  else must(await sb.from('post_likes').delete().eq('post_id', postId).eq('user_id', uid()));
}
export async function addComment(postId, body) {
  return must(await sb.from('post_comments').insert({ post_id: postId, user_id: uid(), body: body.trim().slice(0, 300) }).select('id,user_id,body,created_at,author:profiles!post_comments_user_id_fkey(id,nickname,avatar)').single());
}
export async function deleteComment(id) { must(await sb.from('post_comments').delete().eq('id', id)); }

// ---------- 친구 ----------
const PROFILE_SEL = 'id,nickname,avatar,share_workouts';

/** 내 친구 관계 전체 + 상대 프로필 */
export async function loadFriendships() {
  const me = uid();
  const rows = must(await sb.from('friendships').select('id,requester,addressee,status,created_at').order('created_at', { ascending: false }));
  const ids = [...new Set(rows.map(r => (r.requester === me ? r.addressee : r.requester)))];
  const profiles = ids.length ? must(await sb.from('profiles').select(PROFILE_SEL).in('id', ids)) : [];
  const byId = new Map(profiles.map(p => [p.id, p]));
  const list = rows.map(r => {
    const other = r.requester === me ? r.addressee : r.requester;
    return { id: r.id, status: r.status, incoming: r.addressee === me && r.status === 'pending', outgoing: r.requester === me && r.status === 'pending', user: byId.get(other) || { id: other, nickname: '(알 수 없음)' } };
  });
  social.incoming = list.filter(x => x.incoming).length;
  return list;
}
async function refreshIncoming() {
  const { count } = await sb.from('friendships').select('id', { count: 'exact', head: true }).eq('addressee', uid()).eq('status', 'pending');
  social.incoming = count || 0;
}

export async function searchUsers(q) {
  const term = q.trim().replace(/[%_\\,()*]/g, '');
  if (!term) return [];
  return must(await sb.from('profiles').select(PROFILE_SEL).ilike('nickname', `%${term}%`).neq('id', uid()).order('nickname').limit(20));
}
export async function getProfile(id) { return must(await sb.from('profiles').select(PROFILE_SEL).eq('id', id).maybeSingle()); }

export async function requestFriend(userId) {
  must(await sb.from('friendships').insert({ requester: uid(), addressee: userId }));
}
export async function acceptFriend(id) { must(await sb.from('friendships').update({ status: 'accepted' }).eq('id', id)); social.incoming = Math.max(0, social.incoming - 1); }
export async function removeFriendship(id) { must(await sb.from('friendships').delete().eq('id', id)); }

export async function myInviteCode() {
  const row = must(await sb.from('invites').select('code').eq('user_id', uid()).maybeSingle());
  if (row) return row.code;
  return must(await sb.from('invites').insert({ user_id: uid() }).select('code').single()).code;
}
export async function regenInviteCode() {
  must(await sb.from('invites').delete().eq('user_id', uid()));
  return must(await sb.from('invites').insert({ user_id: uid() }).select('code').single()).code;
}
export const inviteUrl = code => `${redirectUrl()}#/community?invite=${encodeURIComponent(code)}`;

/** 초대 링크로 들어왔을 때: 로그인 상태면 바로 수락, 아니면 로그인 후 수락하도록 보관 */
export async function handleInvite(code) {
  if (!code) return null;
  if (social.status !== 'in') { try { localStorage.setItem(INVITE_KEY, code); } catch { /* 무시 */ } return 'saved'; }
  const inviter = must(await sb.rpc('accept_invite', { code }));
  return inviter === uid() ? 'self' : inviter;
}
let inviteResult = null;
export const takeInviteResult = () => { const r = inviteResult; inviteResult = null; return r; };
async function acceptPendingInvite() {
  const code = localStorage.getItem(INVITE_KEY);
  if (!code) return;
  localStorage.removeItem(INVITE_KEY);
  try { inviteResult = await handleInvite(code); } catch (e) { inviteResult = { error: errText(e) }; }
}
export const pendingInvite = () => localStorage.getItem(INVITE_KEY);

/** 사용자들의 운동한 날짜 (서버가 공개 범위·공동 목표 참여 여부로 걸러서 돌려준다) */
export async function loadCheckins(userIds, since) {
  if (!userIds.length) return [];
  return must(await sb.from('workout_checkins').select('user_id,workout_date').in('user_id', userIds).gte('workout_date', since));
}

/** 서버에 크루용 운동 요약 칸(supabase/crew_open.sql)이 있는지 — 없으면 날짜만 쓰는 예전 방식으로 동작 */
let crewSummary = null;
export async function hasCrewSummary() {
  if (crewSummary !== null) return crewSummary;
  const { error } = await sb.from('workout_checkins').select('summary').limit(1);
  // 칸이 없다는 답(42703)일 때만 「없음」으로 기억한다. 오프라인 등 잠깐의 실패는 오류로 넘겨(화면에 「다시 시도」) 다음에 다시 묻는다
  // (예전에는 한 번 실패하면 앱을 다시 켤 때까지 크루 요약·랭킹이 비어 보이고, 요약 없는 기록을 올렸다)
  if (error && !(error.code === '42703' || /summary/i.test(error.message || ''))) throw error;
  crewSummary = !error;
  social.crewOpen = crewSummary;
  return crewSummary;
}

/** 크루: 앱 회원 모두와, 최근 운동(날짜+요약). 「숨김」인 회원의 기록은 서버가 돌려주지 않는다 */
export async function loadCrew(since) {
  const members = must(await sb.from('profiles').select(PROFILE_SEL).order('nickname').limit(500));
  const crew = await hasCrewSummary();
  const ids = members.map(m => m.id);
  const rows = [];
  for (let i = 0; i < ids.length; i += 100) {
    rows.push(...must(await sb.from('workout_checkins').select(crew ? 'user_id,session_id,workout_date,summary' : 'user_id,session_id,workout_date')
      .in('user_id', ids.slice(i, i + 100)).gte('workout_date', since).order('workout_date', { ascending: false }).limit(5000)));
  }
  return { members, checkins: rows, crew };
}

/** 한 사람의 운동 기록 (최근 since 이후) */
export async function loadMemberRecords(userId, since) {
  const crew = await hasCrewSummary();
  return must(await sb.from('workout_checkins').select(crew ? 'user_id,session_id,workout_date,summary' : 'user_id,session_id,workout_date')
    .eq('user_id', userId).gte('workout_date', since).order('workout_date', { ascending: false }));
}

/** 크루 달력: 여러 사람의 from~to 기간 운동 (「숨김」 회원의 기록은 서버가 돌려주지 않는다) */
export async function loadCrewRange(userIds, from, to) {
  const crew = await hasCrewSummary();
  const rows = [];
  for (let i = 0; i < userIds.length; i += 100) {
    rows.push(...must(await sb.from('workout_checkins').select(crew ? 'user_id,session_id,workout_date,summary' : 'user_id,session_id,workout_date')
      .in('user_id', userIds.slice(i, i + 100)).gte('workout_date', from).lte('workout_date', to).order('workout_date').limit(5000)));
  }
  return rows;
}

// ---------- 공동 목표 ----------
export async function loadGoals() {
  const goals = must(await sb.from('group_goals').select('id,owner,title,weekly_target,created_at,goal_members(user_id)').order('created_at', { ascending: false }));
  const ids = [...new Set(goals.flatMap(g => g.goal_members.map(m => m.user_id)))];
  const profiles = ids.length ? must(await sb.from('profiles').select(PROFILE_SEL).in('id', ids)) : [];
  return { goals, profiles: new Map(profiles.map(p => [p.id, p])) };
}
export async function createGoal(title, weeklyTarget, memberIds) {
  const g = must(await sb.from('group_goals').insert({ owner: uid(), title: title.trim().slice(0, 30), weekly_target: weeklyTarget }).select('id').single());
  if (memberIds.length) must(await sb.from('goal_members').insert(memberIds.map(user_id => ({ goal_id: g.id, user_id }))));
  return g.id;
}
export async function addGoalMembers(goalId, ids) { if (ids.length) must(await sb.from('goal_members').insert(ids.map(user_id => ({ goal_id: goalId, user_id })))); }
export async function leaveGoal(goalId, userId = uid()) { must(await sb.from('goal_members').delete().eq('goal_id', goalId).eq('user_id', userId)); }
export async function deleteGoal(goalId) { must(await sb.from('group_goals').delete().eq('id', goalId).eq('owner', uid())); }

// ---------- 내 공유 데이터 삭제 ----------
export async function wipeMyServerData() {
  const me = uid();
  for (const t of ['post_comments', 'post_likes', 'workout_posts', 'workout_checkins']) must(await sb.from(t).delete().eq('user_id', me));
  social.posted = new Set();
  notify();
}

// ---------- 지금 운동 중 (Supabase Realtime Presence) ----------
// 서버 표(DB)를 쓰지 않고, 앱을 켜 둔 회원끼리 「운동 중」 상태만 실시간으로 주고받는다.
// 보내는 것은 회원 id와 운동 시작 시각·부위뿐이고, 「숨김」이면 아예 참여하지 않는다.
// 이름·사진은 서버 프로필(RLS 적용)에서 읽고, 서버가 「숨김」으로 아는 사람은 화면에서 뺀다.
export const live = { members: new Map(), profiles: new Map() };
const liveListeners = new Set();
export const onLive = fn => { liveListeners.add(fn); return () => liveListeners.delete(fn); };
const notifyLive = () => liveListeners.forEach(fn => fn());

let liveCh = null, liveSent = '', liveJoined = false, pruneTimer = 0;
const hidingWorkouts = () => getState().settings.shareWorkouts === 'private';

function startPresence() {
  if (liveCh || !sb || social.status !== 'in') return;
  const me = uid();
  liveCh = sb.channel('gym-live', { config: { presence: { key: me } } });
  liveCh.on('presence', { event: 'sync' }, () => refreshLive())
    .subscribe(status => {
      liveJoined = status === 'SUBSCRIBED';
      if (liveJoined) { liveSent = ''; trackLive(); }
    });
}
function stopPresence() {
  const ch = liveCh;
  liveCh = null; liveJoined = false; liveSent = '';
  clearTimeout(pruneTimer);
  if (ch) sb?.removeChannel(ch).catch(() => {});
  live.members = new Map();
  notifyLive();
}

/** 내 상태를 채널에 알린다. 「숨김」이면 채널에서 빠진다 (바뀐 게 있을 때만 보냄) */
function trackLive() {
  if (!liveCh || !liveJoined) return;
  const hide = hidingWorkouts();
  const l = liveFromActive(getState().active, hide);
  const key = hide ? 'hide' : JSON.stringify(l);
  if (key === liveSent) return;
  liveSent = key;
  (hide ? liveCh.untrack() : liveCh.track({ live: l })).catch(() => { liveSent = ''; });
}

function refreshLive() {
  if (!liveCh) return;
  live.members = mergeLive(live.members, liveCh.presenceState());
  clearTimeout(pruneTimer);
  // 연결이 끊긴 사람은 유예 시간이 지나면 목록에서 뺀다
  const offs = [...live.members.values()].filter(v => !v.online).map(v => v.at + LIVE_GRACE_MS - Date.now());
  if (offs.length) pruneTimer = setTimeout(refreshLive, Math.max(1000, Math.min(...offs) + 500));
  const missing = [...live.members.keys()].filter(id => !live.profiles.has(id));
  if (missing.length) loadLiveProfiles(missing);
  notifyLive();
}
async function loadLiveProfiles(ids) {
  try {
    const rows = must(await sb.from('profiles').select(PROFILE_SEL).in('id', ids));
    rows.forEach(p => live.profiles.set(p.id, p));
    notifyLive();
  } catch (e) { console.warn('[social] live', e); }
}

/** 화면용: 지금 운동 중인 회원 (서버에서 「숨김」인 사람 제외, 오래 운동한 순) */
export function liveList() {
  return [...live.members].map(([id, v]) => ({ id, ...v, profile: live.profiles.get(id) }))
    .filter(x => x.profile && (x.profile.share_workouts !== 'private' || x.id === uid()))
    .sort((a, b) => (b.online - a.online) || a.since - b.since);
}
export const liveOf = id => { const v = live.members.get(id); return v && live.profiles.get(id)?.share_workouts !== 'private' ? v : null; };
