// 휴식 종료 알림음으로 쓰는 「내 노래」 — 휴대폰의 노래 파일에서 고른 구간(5~20초)만 잘라 기기 안(IndexedDB)에 저장한다.
// 서버에는 올리지 않는다. 재생은 Web Audio로 해서 듣고 있던 음악을 끊지 않고 함께 들린다.
// 아이폰 무음 모드에서는 웹 소리가 나지 않는다(브라우저 제한).
const DB = 'yongwon-gym-sound';
const STORE = 'kv';
const KEY = 'song';
const RATE = 22050; // 짧은 알림용이라 음질은 이 정도로 충분, 메모리·저장 공간을 아낀다
export const MAX_FILE_MB = 40;

let dbp = null;
function open() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  dbp ||= new Promise(resolve => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
async function idb(mode, fn) {
  const db = await open();
  if (!db) throw Error('no-db');
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

let saved;        // { name, blob, duration, start, len, clip: Float32Array, rate }
let clipBuffer;   // 재생용 AudioBuffer 캐시
let full = null;  // 설정 화면에서 구간을 바꿀 때 쓰는 전체 소리 (잠깐만 메모리에)

/** 저장된 노래 정보 (없으면 null) */
export async function loadSong() {
  if (saved !== undefined) return saved;
  try { saved = (await idb('readonly', st => st.get(KEY))) || null; } catch { saved = null; }
  return saved;
}

async function decodeFile(blob) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const Live = globalThis.AudioContext || globalThis.webkitAudioContext;
  const data = await blob.arrayBuffer();
  // 오프라인 컨텍스트로 낮은 샘플레이트에 풀어 메모리를 줄인다 (안 되면 일반 컨텍스트)
  const ctx = Ctx ? new Ctx(1, RATE, RATE) : new Live();
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject);
    p?.then?.(resolve, reject);
  });
}

function mono(buf, start, len) {
  const from = Math.max(0, Math.floor(start * buf.sampleRate));
  const to = Math.min(buf.length, from + Math.floor(len * buf.sampleRate));
  const step = buf.sampleRate / RATE;
  const n = Math.max(0, Math.floor((to - from) / step));
  const out = new Float32Array(n);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    const j = from + Math.floor(i * step);
    let v = 0; for (const ch of chans) v += ch[j];
    out[i] = v / chans.length;
  }
  return out;
}

let releaseTimer = null;
function keepFull() { clearTimeout(releaseTimer); releaseTimer = setTimeout(() => { full = null; }, 60000); }

async function store(rec) {
  keepFull();
  await idb('readwrite', st => st.put(rec, KEY));
  saved = rec; clipBuffer = null;
  return rec;
}

/** 새 노래 파일 저장. 처음 구간은 0초부터 len초 */
export async function saveSong(file, { start = 0, len = 10 } = {}) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw Error('too-big');
  full = await decodeFile(file);
  const s = Math.min(start, Math.max(0, full.duration - 1));
  return store({ name: file.name.replace(/\.[^.]+$/, ''), blob: file, duration: full.duration, start: s, len, clip: mono(full, s, len), rate: RATE });
}

/** 구간 바꾸기 (시작 초, 길이 초) */
export async function setRange(start, len) {
  const cur = await loadSong();
  if (!cur) return null;
  full ||= await decodeFile(cur.blob);
  const s = Math.min(Math.max(0, start), Math.max(0, full.duration - 1));
  return store({ ...cur, start: s, len, clip: mono(full, s, len) });
}

export async function removeSong() {
  stopSong();
  try { await idb('readwrite', st => st.delete(KEY)); } catch { /* 무시 */ }
  saved = null; clipBuffer = null; full = null;
}

let playing = null; // { src, gain, owner }

/**
 * 저장한 구간 재생. 앞뒤를 부드럽게 키우고 줄인다.
 * @returns {Promise<boolean>} 재생을 시작했으면 true (노래가 없거나 실패하면 false → 벨소리로 대신)
 */
export async function playSong(ctx, owner = 'rest') {
  const rec = await loadSong();
  if (!rec?.clip?.length || !ctx) return false;
  try {
    if (!clipBuffer || clipBuffer.sampleRate !== rec.rate) {
      clipBuffer = ctx.createBuffer(1, rec.clip.length, rec.rate);
      clipBuffer.getChannelData(0).set(rec.clip);
    }
    stopSong();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    const t = ctx.currentTime + 0.03, d = clipBuffer.duration;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.9, t + 0.25);
    gain.gain.setValueAtTime(0.9, t + Math.max(0.3, d - 1.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.buffer = clipBuffer;
    src.connect(gain).connect(ctx.destination);
    src.start(t);
    playing = { src, gain, owner };
    src.onended = () => { if (playing?.src === src) playing = null; };
    return true;
  } catch { return false; }
}

export const songPlaying = owner => !!playing && (!owner || playing.owner === owner);

/** 재생 중인 노래를 짧게 줄이며 멈춘다. owner를 주면 그 재생만 */
export function stopSong(owner) {
  if (!playing || (owner && playing.owner !== owner)) return;
  const { src, gain } = playing; playing = null;
  try {
    const t = src.context.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    src.stop(t + 0.3);
  } catch { /* 이미 끝남 */ }
}
