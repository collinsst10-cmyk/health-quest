// 계정 동기화 — 로그인한 회원의 운동 기록을 서버(supabase/user_data.sql 의 user_items)에 보관하고 기기끼리 맞춘다.
//  · 기록은 먼저 이 기기(localStorage)에 저장되므로 오프라인에서도 그대로 기록된다.
//  · 바뀐 항목은 "올릴 목록"(pending)에 남겨 두었다가 연결되면 올린다. 앱을 다시 열어도 목록은 유지된다.
//  · 다른 기기에서 바뀐 항목은 마지막으로 받은 시각 이후 것만 내려받는다. 같은 항목은 나중에 저장한 쪽이 이긴다.
//  · 이 기기를 처음 계정에 연결하면 계정의 기록을 모두 받고, 이 기기에만 있던 기록은 계정으로 옮긴다.
import { getState, subscribe, replaceFromServer, clearDevice } from '../workout/state.js';
import { DEFAULT_SETTINGS, DEFAULT_PROFILE } from '../workout/store.js';
import { flushNow } from '../workout/backup.js';
import { KINDS, snapshot, diffSnap, rowFor, applyRows, localOnly } from './items.js';

const META_KEY = 'zt.sync.v1';
const NAMES = Object.keys(KINDS);
const PAGE = 1000;
const BATCH = 200;
const OVERLAP_MS = 10_000; // 서버 시각이 거의 같은 행을 놓치지 않도록 조금 겹쳐 받는다 (다시 받아도 결과는 같음)
const SEP = '\u0001';

/** state: idle(로그인 전) · syncing · ok · offline · error */
export const account = { state: 'idle', error: '', pending: 0, lastSync: 0, claimed: 0 };
const listeners = new Set();
export const onAccount = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => { account.pending = Object.keys(meta.pending).length; listeners.forEach(fn => fn()); };

const blankMeta = () => ({ uid: null, since: null, pending: {} });
function readMeta() {
  try { const m = JSON.parse(localStorage.getItem(META_KEY)); return m && typeof m === 'object' ? { ...blankMeta(), ...m, pending: m.pending || {} } : blankMeta(); }
  catch { return blankMeta(); }
}
let meta = readMeta();
const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* 저장 공간 부족 */ } };

/** 이 기기가 연결된 계정 id (한 번도 로그인한 적 없으면 null) — 오프라인에서도 앱을 열 수 있는지 판단할 때 쓴다 */
export const boundUid = () => meta.uid;

let sb = null;
let uid = null;
const key = (kind, id) => `${kind}${SEP}${id}`;
const split = k => { const i = k.indexOf(SEP); return [k.slice(0, i), k.slice(i + 1)]; };
const must = ({ data, error }) => { if (error) throw error; return data; };

// ---------- 이 기기의 변경 감지 ----------
let refs = {};
let snaps = {};
let applying = false;
let seq = Date.now();

export function initAccountSync() {
  const S = getState();
  NAMES.forEach(n => { refs[n] = S[n]; snaps[n] = snapshot(n, S[n]); });
  subscribe(onLocalChange);
  // 다른 탭이 올린 결과를 반영
  globalThis.addEventListener?.('storage', e => { if (e.key === META_KEY) { meta = readMeta(); notify(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  globalThis.addEventListener?.('online', () => syncNow());
}

function onLocalChange() {
  const S = getState();
  let dirty = false;
  NAMES.forEach(n => {
    if (S[n] === refs[n]) return;
    const cur = snapshot(n, S[n]);
    const { up, del } = diffSnap(snaps[n], cur);
    if (!applying) [...up, ...del].forEach(id => { meta.pending[key(n, id)] = ++seq; dirty = true; });
    refs[n] = S[n];
    snaps[n] = cur;
  });
  if (dirty) { saveMeta(); notify(); schedulePush(); }
}

let pushTimer = 0;
function schedulePush() {
  if (!sb || !uid) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => run(push), 1200);
}

// ---------- 올리기 · 내려받기 ----------
async function push() {
  const entries = Object.entries(meta.pending);
  if (!entries.length) return;
  const S = getState();
  for (let i = 0; i < entries.length; i += BATCH) {
    const chunk = entries.slice(i, i + BATCH);
    const rows = chunk.map(([k]) => { const [kind, id] = split(k); return { user_id: uid, ...rowFor(kind, id, S[kind]) }; })
      .filter(r => KINDS[r.kind]);
    if (rows.length) must(await sb.from('user_items').upsert(rows, { onConflict: 'user_id,kind,item_id' }));
    // 올리는 사이에 또 바뀐 항목은 목록에 남겨 다음에 다시 올린다
    chunk.forEach(([k, s]) => { if (meta.pending[k] === s) delete meta.pending[k]; });
    saveMeta();
  }
}

async function fetchRows(since) {
  const rows = [];
  for (let off = 0; ; off += PAGE) {
    let q = sb.from('user_items').select('kind,item_id,data,deleted,updated_at').eq('user_id', uid)
      .order('updated_at').order('kind').order('item_id').range(off, off + PAGE - 1);
    if (since) q = q.gte('updated_at', new Date(Date.parse(since) - OVERLAP_MS).toISOString());
    const page = must(await q);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

function applyServer(rows) {
  if (!rows.length) return;
  const S = getState();
  applying = true;
  try {
    NAMES.forEach(n => {
      const defaults = n === 'settings' ? DEFAULT_SETTINGS : n === 'profile' ? DEFAULT_PROFILE : {};
      const next = applyRows(n, S[n], rows, { skip: id => key(n, id) in meta.pending, defaults });
      if (next !== S[n]) replaceFromServer(n, next);
    });
  } finally { applying = false; }
  const last = rows.reduce((m, r) => (Date.parse(r.updated_at) > Date.parse(m) ? r.updated_at : m), meta.since || rows[0].updated_at);
  meta.since = last;
  saveMeta();
}

async function pull() { applyServer(await fetchRows(meta.since)); }

/** 이 기기를 처음 계정에 연결: 계정 기록을 모두 받고, 이 기기에만 있던 기록을 계정으로 옮긴다 */
async function claim() {
  const rows = await fetchRows(null);
  applyServer(rows);
  const S = getState();
  const onServer = new Set(rows.map(r => key(r.kind, r.item_id)));
  let moved = 0;
  NAMES.forEach(n => {
    const ids = localOnly(n, S[n], new Set([...onServer].filter(k => k.startsWith(n + SEP)).map(k => split(k)[1])));
    ids.forEach(id => { meta.pending[key(n, id)] = ++seq; });
    if (n === 'sessions') moved = ids.length;
  });
  meta.uid = uid;
  saveMeta();
  await push();
  account.claimed = moved;
}

// 한 번에 하나씩 차례로 — 앱으로 돌아올 때·저장할 때 여러 번 불려도 겹치지 않는다
let queue = Promise.resolve();
const run = job => (queue = queue.then(() => runOne(job)));
let retryTimer = 0, retryN = 0;
async function runOne(job) {
  if (!sb || !uid) return;
  account.state = 'syncing'; notify();
  clearTimeout(retryTimer);
  try {
    await job();
    account.state = 'ok'; account.error = ''; account.lastSync = Date.now(); retryN = 0;
  } catch (e) {
    account.state = navigator.onLine === false || /fetch|network/i.test(String(e?.message)) ? 'offline' : 'error';
    account.error = String(e?.message || e || '');
    console.warn('[sync]', e);
    // 신호가 약해 실패하면 「다시 연결됨」 신호가 안 올 수 있어, 간격을 늘려 가며 스스로 다시 해 본다 (30초 · 1분 · 2분 … 최대 10분)
    retryTimer = setTimeout(() => { if (!document.hidden) syncNow(); }, Math.min(600, 30 * 2 ** retryN++) * 1000);
  }
  notify();
}

/** 지금 맞추기: 올릴 것을 올리고 새로 바뀐 것을 받는다 */
export const syncNow = () => run(async () => { if (meta.uid !== uid) return claim(); await push(); await pull(); }); // 처음 연결이 중간에 끊겼으면 그것부터

/**
 * 로그인 직후 호출. 다른 계정에 연결돼 있던 기기면 그 기록을 비우고 다시 시작한다.
 * @returns {Promise<boolean>} 새로고침이 필요해 멈췄으면 false
 */
export async function startAccountSync(client, user) {
  sb = client; uid = user.id;
  if (meta.uid && meta.uid !== uid) {
    sb = null; uid = null;
    await forgetDevice();
    location.reload();
    return false;
  }
  await syncNow();
  return true;
}

export function stopAccountSync() {
  sb = null; uid = null;
  clearTimeout(pushTimer); clearTimeout(retryTimer);
  account.state = 'idle';
  notify();
}

/** 로그아웃 전: 남은 변경을 올려 보고, 그래도 못 올린 항목 수를 돌려준다 */
export async function flushBeforeLogout() {
  await run(push);
  return Object.keys(meta.pending).length;
}

/** 이 기기의 기록·동기화 정보·IndexedDB 사본을 모두 지운다 (로그아웃·계정 전환) */
export async function forgetDevice() {
  clearDevice();
  meta = blankMeta();
  try { Object.keys(localStorage).filter(k => (k.startsWith('zt.') || k.startsWith('yg.game.')) && k !== 'zt.meta.v1').forEach(k => localStorage.removeItem(k)); } catch { /* 무시 */ }
  await flushNow();
}
