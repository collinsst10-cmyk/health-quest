// 관리자모드 전용 로그인 — 회원(커뮤니티) 로그인과 세션을 따로 보관한다.
// 관리자 계정은 Supabase 대시보드에서 사이트 운영자가 직접 만들고(아이디@ADMIN_DOMAIN), gym_roles 테이블에 admin 으로 등록한다.
// 여기서의 확인은 화면 표시용이며, 실제 쓰기 권한은 서버의 RLS 정책(supabase/gym_catalog.sql)이 검증한다.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { replaceCatalog } from '../data/catalog.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
/** 이메일이 아닌 아이디는 이 도메인을 붙여 로그인한다 (.invalid 는 실제로 메일이 갈 수 없는 예약 도메인) */
export const ADMIN_DOMAIN = 'admin.yongwon-gym.invalid';
export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/** 구글 로그인 후 돌아온 주소인지 (?admin=1). 회원 로그인 클라이언트는 이 주소의 인증 코드를 건드리지 않는다. */
export const isAdminReturn = () => new URLSearchParams(location.search).get('admin') === '1';

/** status: off(서버 미설정) · loading · out(로그아웃) · in(관리자 로그인) · error */
export const admin = { status: configured ? 'idle' : 'off', id: '', email: '', provider: '', error: '', busy: false };

let sb = null;
let started = null;
const listeners = new Set();
export const onAdmin = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach(fn => fn());
const must = ({ data, error }) => { if (error) throw error; return data; };

/** 아이디 → 로그인 이메일. 이메일을 그대로 넣어도 된다. */
export function adminEmail(id) {
  const v = String(id || '').trim().toLowerCase();
  if (!v) return '';
  return v.includes('@') ? v : `${v}@${ADMIN_DOMAIN}`;
}
/** 로그인 이메일 → 화면에 보일 아이디 */
export const adminId = email => String(email || '').replace(`@${ADMIN_DOMAIN}`, '');

function errText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return '아이디 또는 비밀번호가 맞지 않습니다';
  if (/Email not confirmed/i.test(m)) return '계정 확인이 끝나지 않았습니다. 대시보드에서 계정을 확인 처리하세요';
  if (/rate limit|too many|For security purposes/i.test(m)) return '시도가 너무 잦습니다. 잠시 후 다시 시도하세요';
  if (/duplicate key|23505/i.test(m)) return '이미 등록된 계정입니다';
  if (/provider is not enabled|Unsupported provider/i.test(m)) return '구글 로그인이 아직 설정되지 않았습니다';
  if (/row-level security|permission denied|42501/i.test(m)) return '권한이 없는 요청입니다';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return '서버에 연결할 수 없습니다. 네트워크를 확인하세요';
  return m || '로그인하지 못했습니다';
}

async function client() {
  if (!sb) {
    const { createClient } = await import(CDN);
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storageKey: 'yongwon-gym-admin-auth', flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: isAdminReturn() },
    });
  }
  return sb;
}

/** 서버 판별 함수: gym_roles 의 admin 이거나 로그인 이메일이 접속 허용 계정에 있을 때 true */
async function isAdmin() {
  return must(await sb.rpc('is_gym_admin')) === true;
}

/** 구글 로그인에서 돌아온 주소(?admin=1&code=…)를 관리자 화면 주소로 정리 */
function cleanReturnUrl() {
  if (!isAdminReturn()) return '';
  const u = new URL(location.href);
  const error = u.searchParams.get('error_description') || u.searchParams.get('error') || '';
  ['admin', 'code', 'error', 'error_code', 'error_description', 'state'].forEach(k => u.searchParams.delete(k));
  history.replaceState(null, '', `${u.pathname}${u.search}#/admin`);
  return error;
}

function setUser(user) {
  admin.status = 'in';
  admin.id = adminId(user.email);
  admin.email = String(user.email || '').toLowerCase();
  admin.provider = user.app_metadata?.provider || 'email';
  admin.error = '';
}

/** 저장된 관리자 세션 복원 (관리자 화면에 처음 들어올 때 한 번) */
export function initAdmin() {
  if (!configured) return Promise.resolve();
  started ||= (async () => {
    admin.status = 'loading';
    notify();
    try {
      const returning = isAdminReturn();
      await client();
      const { data, error } = await sb.auth.getSession();
      const returnError = cleanReturnUrl();
      if (error) throw error;
      if (returnError) throw Error(returnError);
      const user = data.session?.user;
      if (user && await isAdmin()) { setUser(user); }
      else {
        if (user) await sb.auth.signOut();
        admin.status = 'out';
        if (user && returning) admin.error = `등록되지 않은 계정입니다 (${user.email})`;
      }
    } catch (e) { admin.status = 'out'; admin.error = errText(e); }
    notify();
  })();
  return started;
}

export async function adminSignIn(id, password) {
  const email = adminEmail(id);
  if (!email || !password) throw Error('아이디와 비밀번호를 입력하세요');
  await client();
  const { user } = must(await sb.auth.signInWithPassword({ email, password })).session || {};
  if (!user || !await isAdmin()) {
    await sb.auth.signOut();
    throw Error('관리자 권한이 없는 계정입니다');
  }
  setUser(user);
  notify();
}

/** 구글 계정으로 로그인: 구글 화면으로 이동했다가 ?admin=1 주소로 돌아온다 */
export async function adminGoogle() {
  await client();
  must(await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}${location.pathname}?admin=1`, queryParams: { prompt: 'select_account' } },
  }));
}

// ---------- 접속 허용 계정 (관리자만 조회·추가·삭제, 서버 RLS가 검증) ----------
export async function listAdminEmails() {
  return must(await sb.from('gym_admin_emails').select('email, added_at').order('added_at'));
}
export async function addAdminEmail(email) {
  const v = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw Error('이메일 주소를 확인하세요');
  must(await sb.from('gym_admin_emails').insert({ email: v }));
}
export async function removeAdminEmail(email) {
  must(await sb.from('gym_admin_emails').delete().eq('email', email));
}
export const myAdminEmail = async () => (await sb?.auth.getUser())?.data.user?.email || '';

export async function adminSignOut() {
  if (sb) await sb.auth.signOut().catch(() => {});
  admin.status = 'out';
  admin.id = ''; admin.email = ''; admin.provider = '';
  notify();
}

/** 관리자 비밀번호 변경 (로그인한 관리자 본인) */
export async function adminChangePassword(password) {
  if (String(password || '').length < 8) throw Error('비밀번호는 8자 이상으로 정하세요');
  must(await sb.auth.updateUser({ password }));
}

/** 운동 도감 저장: 관리자 세션으로 서버에 쓰고, 저장된 목록으로 도감을 갱신한다 */
export async function saveCatalogAsAdmin(rows) {
  if (admin.status !== 'in') throw Error('관리자 로그인이 필요합니다');
  must(await sb.from('gym_catalog').upsert(rows.map(row => ({ ...row, updated_at: new Date().toISOString() }))));
  replaceCatalog(must(await sb.from('gym_catalog').select('id, data').order('id').limit(1000)));
}

export { errText as adminErrText };
