// 관리자모드 전용 로그인 — 회원(커뮤니티) 로그인과 세션을 따로 보관한다.
// 관리자 계정은 Supabase 대시보드에서 사이트 운영자가 직접 만들고(아이디@ADMIN_DOMAIN), gym_roles 테이블에 admin 으로 등록한다.
// 여기서의 확인은 화면 표시용이며, 실제 쓰기 권한은 서버의 RLS 정책(supabase/gym_catalog.sql)이 검증한다.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { replaceCatalog } from '../data/catalog.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
/** 이메일이 아닌 아이디는 이 도메인을 붙여 로그인한다 (.invalid 는 실제로 메일이 갈 수 없는 예약 도메인) */
export const ADMIN_DOMAIN = 'admin.yongwon-gym.invalid';
export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/** status: off(서버 미설정) · loading · out(로그아웃) · in(관리자 로그인) · error */
export const admin = { status: configured ? 'idle' : 'off', id: '', error: '', busy: false };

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
  if (/Failed to fetch|NetworkError|network/i.test(m)) return '서버에 연결할 수 없습니다. 네트워크를 확인하세요';
  return m || '로그인하지 못했습니다';
}

async function client() {
  if (!sb) {
    const { createClient } = await import(CDN);
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storageKey: 'yongwon-gym-admin-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }
  return sb;
}

async function isAdmin(userId) {
  const row = must(await sb.from('gym_roles').select('role').eq('user_id', userId).maybeSingle());
  return row?.role === 'admin';
}

/** 저장된 관리자 세션 복원 (관리자 화면에 처음 들어올 때 한 번) */
export function initAdmin() {
  if (!configured) return Promise.resolve();
  started ||= (async () => {
    admin.status = 'loading';
    notify();
    try {
      await client();
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (user && await isAdmin(user.id)) { admin.status = 'in'; admin.id = adminId(user.email); }
      else { if (user) await sb.auth.signOut(); admin.status = 'out'; }
    } catch (e) { admin.status = 'error'; admin.error = errText(e); }
    notify();
  })();
  return started;
}

export async function adminSignIn(id, password) {
  const email = adminEmail(id);
  if (!email || !password) throw Error('아이디와 비밀번호를 입력하세요');
  await client();
  const { user } = must(await sb.auth.signInWithPassword({ email, password })).session || {};
  if (!user || !await isAdmin(user.id)) {
    await sb.auth.signOut();
    throw Error('관리자 권한이 없는 계정입니다');
  }
  admin.status = 'in';
  admin.id = adminId(user.email);
  admin.error = '';
  notify();
}

export async function adminSignOut() {
  if (sb) await sb.auth.signOut().catch(() => {});
  admin.status = 'out';
  admin.id = '';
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
