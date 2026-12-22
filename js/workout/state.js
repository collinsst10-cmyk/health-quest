// 운동 기록 앱 상태 — 저장소와 화면 사이의 단일 창구.
// 화면은 getState()로 읽고, 변경은 actions로만 한다. 모든 변경은 즉시 저장된다(자동 저장).

import { createWorkoutStore, KEYS, DEFAULT_SETTINGS, DEFAULT_PROFILE } from './store.js';
import { normalizeCustom } from '../data/exerciseDb.js';
import { catalogList, catalogById } from '../data/catalog.js';
import { computeRecords, doneSets, isFilled, lastPerformance, normalizeSessions } from './calc.js';
import { migrateLegacy } from './migrate.js';
import { nextInRound, roundStart, link, unlink } from './superset.js';
import { todayKey, dateKey } from '../utils/date.js';
import { uid } from '../utils/dom.js';

let store;
let S = null;
let recordsCache = { sessions: null, value: null };
const listeners = new Set();
let saveErrorHandler = () => {};

export const onSaveError = fn => { saveErrorHandler = fn; };

export function initState(storage = globalThis.localStorage, onWrite) {
  store = createWorkoutStore(storage, err => saveErrorHandler(err), onWrite);
  S = store.load();
  if (!S.meta.migratedV2) {
    const { sessions, custom, body } = migrateLegacy(store.loadLegacy(), uid);
    if (sessions.length) { S.sessions = [...S.sessions, ...sessions.filter(x => !S.sessions.some(y => y.id === x.id))]; store.save('sessions', S.sessions); }
    if (custom.length) { S.custom = [...S.custom, ...custom]; store.save('custom', S.custom); }
    if (body.length) { S.body = [...S.body, ...body]; store.save('body', S.body); }
    S.meta = { ...S.meta, migratedV2: true, migratedAt: Date.now(), migratedSessions: sessions.length };
    store.save('meta', S.meta);
  }
  // YONGWON GYM 헬창모드는 블랙·차콜 기반이다. 이전 기본값(라이트)을 쓰던 사용자는 한 번만 다크로 옮긴다(설정에서 다시 바꿀 수 있음).
  if (!S.meta.gymDesign) {
    if (S.settings.theme === 'light') { S.settings = { ...S.settings, theme: 'dark' }; store.save('settings', S.settings); }
    S.meta = { ...S.meta, gymDesign: true };
    store.save('meta', S.meta);
  }
  if (!S.profile.createdAt) { S.profile.createdAt = todayKey(); store.save('profile', S.profile); }
  S.custom = S.custom.map(normalizeCustom);
  repairSessions();
  // 다른 탭에서 바뀐 기록을 반영 (같은 운동이 두 탭에서 따로 진행되는 것 방지)
  globalThis.addEventListener?.('storage', e => {
    if (!e.key || !Object.values(KEYS).includes(e.key)) return;
    S = store.load();
    S.custom = S.custom.map(normalizeCustom);
    S.sessions = normalizeSessions(S.sessions);
    emit({ external: true });
  });
}

/**
 * 시작할 때 한 번: 기록 목록을 홈·기록 화면이 같은 기준으로 읽도록 정리하고(날짜 모양·중복 id),
 * 끝낸 운동이 「진행 중」 칸에 남아 있으면 기록으로 옮긴다 (이미 기록에 있으면 남은 사본만 치운다).
 */
function repairSessions() {
  let list = normalizeSessions(S.sessions);
  const a = S.active;
  if (a && typeof a === 'object' && a.id != null) {
    const saved = list.find(x => String(x.id) === String(a.id));
    if (saved?.status === 'done') {
      // 완료 저장은 됐는데 「진행 중」을 비우지 못한 경우 — 같은 운동이 두 번 보이지 않게 진행 중 사본만 치운다
      if (store.save('active', null)) S.active = null;
    } else if (a.status === 'done' && Array.isArray(a.exercises)) {
      const done = { ...a, exercises: a.exercises.map(we => ({ ...we, sets: doneSets(we) })).filter(we => we.sets.length) };
      delete done.rest; delete done.restReady; delete done.pausedAt;
      if (done.exercises.length) list = normalizeSessions([...list.filter(x => String(x.id) !== String(a.id)), done]);
      if (!done.exercises.length || store.save('sessions', list)) { if (store.save('active', null)) S.active = null; }
    }
  }
  if (list !== S.sessions) { S.sessions = list; store.save('sessions', list); }
}

export const getState = () => S;
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function emit(ev = {}) { listeners.forEach(fn => fn(ev)); }

function commit(name, value, ev) {
  if (name === 'sessions') value = normalizeSessions(value);
  const saved = store.save(name, value);
  if (!saved) return false;
  S[name] = value;
  if (ev !== false) emit(ev || { changed: name });
  return saved;
}

// ---------- 조회 ----------
export const allExercises = () => [...catalogList().filter(ex => !ex.inactive), ...S.custom];
export const exById = id => catalogById(id) || S.custom.find(x => x.id === id) || null;

export function records() {
  if (recordsCache.sessions !== S.sessions) recordsCache = { sessions: S.sessions, value: computeRecords(S.sessions) };
  return recordsCache.value;
}

export function recentExerciseIds(limit = 12) {
  const out = [];
  [...S.sessions].sort((a, b) => b.startedAt - a.startedAt).forEach(s => s.exercises.forEach(we => {
    if (!out.includes(we.exId)) out.push(we.exId);
  }));
  return out.slice(0, limit);
}

export const routineLastRun = id => Math.max(0, ...S.sessions.filter(s => s.status === 'done' && s.routineId === id).map(s => s.startedAt));

// ---------- 세션 구성 요소 ----------
export const newSet = (patch = {}) => ({ id: uid(), kind: 'N', kg: null, reps: null, sec: null, km: null, rpe: null, rir: null, done: false, ...patch });

/** 루틴 목표값을 기록 방식에 맞게 변환 (루틴의 reps 칸은 시간 운동이면 초, 유산소면 분) */
function targetValues(track, kg, reps) {
  if (track === 'reps') return { reps: reps ?? null };
  if (['wr', 'bw', 'assist'].includes(track)) return { kg: kg ?? null, reps: reps ?? null };
  if (track === 'cardio') return { sec: reps ? reps * 60 : null };
  return { sec: reps ?? null };
}

function workoutExercise(ex, { sets, kg = null, reps = null, rest } = {}, sessionId = null, before = Infinity) {
  const prev = lastPerformance(S.sessions, ex.id, sessionId, before);
  const n = Math.max(1, Math.min(20, sets || prev?.sets.length || (ex.track === 'cardio' || ex.track === 'stretch' ? 1 : 3)));
  return {
    id: uid(), exId: ex.id, name: ex.ko, part: ex.part, type: ex.type, track: ex.track,
    rest: rest ?? null,
    note: '',
    sets: Array.from({ length: n }, () => newSet(targetValues(ex.track, kg, reps))),
  };
}

function blankSession(patch = {}) {
  const now = Date.now();
  return {
    id: uid(), name: '자유 운동', date: dateKey(new Date(now)), startedAt: now, endedAt: null,
    durationSec: 0, pausedMs: 0, pausedAt: null, rest: null, note: '', exercises: [], status: 'active', source: 'free', ...patch,
  };
}

/** 진행 중 세션의 경과 시간(초) */
export function elapsedSec(s, now = Date.now()) {
  if (!s) return 0;
  const end = s.pausedAt || now;
  return Math.max(0, Math.floor((end - s.startedAt - (s.pausedMs || 0)) / 1000));
}

/** 휴식 남은 시간(초) */
export function restTiming(s, now = Date.now()) {
  const rest = s?.rest;
  if (!rest) return { left: 0, overtime: 0, ended: false, paused: false };
  const paused = rest.pausedLeft != null;
  const remaining = rest.pausedLeft ?? (rest.endsAt - now);
  return {
    left: Math.max(0, Math.ceil(remaining / 1000)),
    overtime: Math.max(0, Math.floor(-remaining / 1000)),
    ended: remaining <= 0,
    paused,
  };
}

export const restLeft = (s, now) => restTiming(s, now).left;

export function exerciseRest(we) {
  return we.rest ?? (we.track === 'cardio' || we.track === 'stretch' ? 0 : S.settings.restDefault);
}

// ---------- 대상 세션(진행 중 운동 / 기록 편집 초안) 변경 ----------
function target(t) { return t === 'draft' ? S.draft?.session : S.active; }
function mutate(t, fn, silent = false) {
  const current = target(t);
  if (!current) return null;
  const session = structuredClone(current);
  const result = fn(session);
  if (result?.ok === false) return result;
  const updated = t === 'draft' ? { ...S.draft, session } : session;
  return commit(t === 'draft' ? 'draft' : 'active', updated, silent ? false : undefined)
    ? result : { ok: false, reason: 'storage' };
}
const findWe = (s, weId) => s.exercises.find(x => x.id === weId);

export const sessionActions = {
  addExercises(t, exIds) {
    return mutate(t, s => exIds.map(exById).filter(ex => ex && !ex.inactive).forEach(ex => {
      const we = workoutExercise(ex, {}, s.id, s.startedAt);
      if (t === 'draft') we.sets.forEach(x => { x.done = true; });
      s.exercises.push(we);
    }));
  },
  removeExercise(t, weId) { return mutate(t, s => { s.exercises = s.exercises.filter(x => x.id !== weId); }); },
  replaceExercise(t, weId, exId) {
    return mutate(t, s => {
      const ex = exById(exId); const i = s.exercises.findIndex(x => x.id === weId);
      if (!ex || ex.inactive || i < 0) return;
      const old = s.exercises[i];
      const fresh = workoutExercise(ex, { sets: old.sets.length }, s.id);
      // 기록 방식이 같으면 입력값을 유지
      if (t === 'active' && old.sets.some(set => set.done)) {
        const pending = old.sets.filter(set => !set.done).length;
        old.sets = old.sets.filter(set => set.done);
        if (pending) s.exercises.splice(i + 1, 0, workoutExercise(ex, { sets: pending }, s.id));
      } else {
        if (fresh.track === old.track) fresh.sets = old.sets.map(set => ({ ...set }));
        fresh.note = old.note;
        s.exercises[i] = fresh;
      }
    });
  },
  moveExercise(t, from, to) {
    return mutate(t, s => {
      if (from === to || from < 0 || to < 0 || from >= s.exercises.length || to >= s.exercises.length) return;
      const [x] = s.exercises.splice(from, 1);
      s.exercises.splice(to, 0, x);
    });
  },
  addSet(t, weId) {
    return mutate(t, s => {
      const we = findWe(s, weId); if (!we || we.sets.length >= 30) return;
      const last = we.sets[we.sets.length - 1];
      we.sets.push(newSet({ kind: last?.kind === 'W' ? 'N' : (last?.kind || 'N'), kg: last?.kg ?? null, reps: last?.reps ?? null, sec: last?.sec ?? null, km: last?.km ?? null, kmh: last?.kmh ?? null, incline: last?.incline ?? null, done: t === 'draft' }));
    });
  },
  duplicateSet(t, weId, setId) {
    return mutate(t, s => {
      const we = findWe(s, weId); const i = we?.sets.findIndex(x => x.id === setId);
      if (i == null || i < 0 || we.sets.length >= 30) return;
      we.sets.splice(i + 1, 0, { ...we.sets[i], id: uid(), done: t === 'draft' ? we.sets[i].done : false });
    });
  },
  deleteSet(t, weId, setId) {
    return mutate(t, s => { const we = findWe(s, weId); if (we) we.sets = we.sets.filter(x => x.id !== setId); });
  },
  /** 입력 중 변경 — 화면을 다시 그리지 않는다 */
  updateSet(t, weId, setId, patch, silent = true) {
    return mutate(t, s => {
      const set = findWe(s, weId)?.sets.find(x => x.id === setId);
      if (set) Object.assign(set, patch);
    }, silent);
  },
  /** 세트 완료 토글. 값이 비어 있으면 placeholder(이전 기록/목표)로 채운다. 완료 시 '휴식 시작' 버튼을 준비한다. */
  toggleDone(t, weId, setId, fill = {}) {
    return mutate(t, s => {
      const we = findWe(s, weId); const set = we?.sets.find(x => x.id === setId);
      if (!set) return { ok: false };
      if (!set.done) {
        for (const [k, v] of Object.entries(fill)) if ((set[k] == null || set[k] === '') && v != null) set[k] = v;
        if (we.track === 'wr' && set.kg == null && set.reps > 0) set.kg = 0;
        if (!isFilled(set, we.track)) return { ok: false, reason: 'empty' };
        set.done = true;
        set.doneAt = Date.now();
        // 슈퍼세트: 묶음 안 다음 운동이 남아 있으면 쉬지 않고 넘어가고, 한 바퀴를 다 돌면 휴식한다
        const chain = nextInRound(s, we);
        const after = chain || roundStart(s, we);
        if (t === 'active') {
          const seconds = chain ? 0 : set.rest ?? exerciseRest(we);
          const hasNext = s.exercises.some(ex => ex.sets.some(item => !item.done));
          // MY의 '세트 완료 시 휴식 자동 시작'이 켜져 있으면 바로 휴식 타이머를 시작한다 (종료 시각 기준으로 계산)
          // 꺼져 있으면 '휴식 시작' 버튼을 띄워 사용자가 누르면 시작한다
          s.rest = null;
          s.restReady = null;
          if (seconds > 0 && S.settings.autoRest !== false) {
            const startedAt = Date.now();
            s.rest = { startedAt, endsAt: startedAt + seconds * 1000, total: seconds, weId, setId, pausedLeft: s.pausedAt ? seconds * 1000 : null };
          } else if (seconds > 0 && hasNext) s.restReady = { seconds, weId, setId, at: Date.now() };
        }
        return { ok: true, done: true, chain: chain?.id || null, next: after?.id || null };
      }
      set.done = false;
      if (s.rest?.setId === set.id) s.rest = null;
      if (s.restReady?.setId === set.id) s.restReady = null;
      return { ok: true, done: false };
    });
  },
  /** 웜업 세트 넣기: 아직 안 한 웜업은 지우고, 첫 본 세트 앞에 plan([{kg, reps}])대로 넣는다. targetKg: 비어 있는 본 세트 무게 */
  addWarmups(t, weId, plan, targetKg = null) {
    return mutate(t, s => {
      const we = findWe(s, weId); if (!we || !plan.length) return { ok: false };
      // 무게를 비워 둔 본 세트는 기준 무게로 채운다
      if (targetKg > 0) we.sets.forEach(x => { if (x.kind !== 'W' && !x.done && x.kg == null) x.kg = targetKg; });
      we.sets = we.sets.filter(x => !(x.kind === 'W' && !x.done));
      const at = we.sets.findIndex(x => x.kind !== 'W');
      const add = plan.slice(0, Math.max(0, 30 - we.sets.length)).map(x => newSet({ kind: 'W', kg: x.kg, reps: x.reps, done: t === 'draft' }));
      we.sets.splice(at < 0 ? we.sets.length : at, 0, ...add);
      return { ok: true, n: add.length };
    });
  },
  /** 두 운동을 슈퍼세트로 묶기 / 묶음에서 빼기 */
  linkSuperset(t, weId, otherId) { return mutate(t, s => (link(s, weId, otherId, uid()) ? undefined : { ok: false })); },
  unlinkSuperset(t, weId) { return mutate(t, s => { unlink(s, weId); }); },
  setExerciseField(t, weId, patch, silent = true) {
    return mutate(t, s => { const we = findWe(s, weId); if (we) Object.assign(we, patch); }, silent);
  },
  setSessionField(t, patch, silent = true) { return mutate(t, s => Object.assign(s, patch), silent); },
};

// ---------- 진행 중 운동 ----------
export const workout = {
  /** 이미 진행 중인 운동이 있으면 새로 만들지 않는다 (중복 세션 방지) */
  start({ routineId = null, fromSessionId = null, exIds = [], plan = null, name } = {}) {
    S.active = store.load().active || S.active; // 다른 탭에서 시작된 운동 확인
    if (S.active) return { ok: false, reason: 'active' };
    let s;
    if (routineId) {
      const r = S.routines.find(x => x.id === routineId);
      if (!r) return { ok: false, reason: 'missing' };
      s = blankSession({ name: r.name, routineId: r.id, color: r.color, source: 'routine' });
      s.exercises = r.items.map(it => {
        const ex = exById(it.exId);
        return ex && !ex.inactive ? workoutExercise(ex, it, s.id) : null;
      }).filter(Boolean);
    } else if (fromSessionId) {
      const src = S.sessions.find(x => x.id === fromSessionId);
      if (!src) return { ok: false, reason: 'missing' };
      s = blankSession({ name: src.name, routineId: src.routineId || null, color: src.color, source: 'repeat' });
      s.exercises = src.exercises.map(we => ({
        ...we, id: uid(), note: '',
        sets: we.sets.map(x => newSet({ kind: x.kind, kg: x.kg, reps: x.reps, sec: x.sec, km: x.km, kmh: x.kmh ?? null, incline: x.incline ?? null })),
      }));
    } else if (plan?.length) {
      // 트레이너가 짠 오늘 운동: 종목마다 세트·무게·횟수 목표를 채워 두고, 목표(coach)는 끝난 뒤 한마디에 쓴다
      s = blankSession({ name: name || '트레이너 운동', source: 'coach' });
      s.exercises = plan.map(it => {
        const ex = exById(it.exId);
        if (!ex || ex.inactive) return null;
        return { ...workoutExercise(ex, it, s.id), ...(it.coach ? { coach: it.coach } : {}) };
      }).filter(Boolean);
      if (!s.exercises.length) return { ok: false, reason: 'missing' };
    } else {
      s = blankSession({ name: name || '자유 운동' });
      s.exercises = exIds.map(exById).filter(ex => ex && !ex.inactive).map(ex => workoutExercise(ex, {}, s.id));
    }
    if (!commit('active', s, { started: true })) return { ok: false, reason: 'storage' };
    return { ok: true, session: s };
  },
  pause() {
    return mutate('active', s => {
      if (s.pausedAt) return;
      s.pausedAt = Date.now();
      if (s.rest) s.rest.pausedLeft = s.rest.endsAt - s.pausedAt;
    });
  },
  resume() {
    return mutate('active', s => {
      if (!s.pausedAt) return;
      s.pausedMs = (s.pausedMs || 0) + (Date.now() - s.pausedAt);
      s.pausedAt = null;
      if (s.rest?.pausedLeft != null) { s.rest.endsAt = Date.now() + s.rest.pausedLeft; s.rest.pausedLeft = null; }
    });
  },
  adjustRest(delta) {
    return mutate('active', s => {
      if (!s.rest) return;
      const now = Date.now();
      const remaining = s.rest.pausedLeft ?? (s.rest.endsAt - now);
      if (remaining <= 0 && delta <= 0) return;
      const adjusted = Math.max(0, Math.max(0, remaining) + delta * 1000);
      if (s.rest.pausedLeft != null) s.rest.pausedLeft = adjusted;
      else s.rest.endsAt = now + adjusted;
      s.rest.total = remaining <= 0 ? delta : Math.max(1, s.rest.total + delta);
      if (adjusted > 0) s.rest.alerted = false;
    });
  },
  /** 휴식 시작. sec를 주지 않으면 방금 끝낸 세트의 휴식 시간으로 시작한다 */
  startRest(sec) {
    return mutate('active', s => {
      const ready = s.restReady;
      sec = sec || ready?.seconds || S.settings.restDefault;
      const startedAt = Date.now();
      s.rest = { startedAt, endsAt: startedAt + sec * 1000, total: sec, weId: ready?.weId ?? null, setId: ready?.setId ?? null, pausedLeft: s.pausedAt ? sec * 1000 : null };
      s.restReady = null;
    });
  },
  /** 휴식 시간을 sec로 다시 맞춘다 (지금부터 sec, 어느 세트의 휴식인지는 그대로) */
  setRest(sec) {
    return mutate('active', s => {
      if (!s.rest || !(sec > 0)) return;
      const now = Date.now();
      s.rest.startedAt = now;
      s.rest.total = sec;
      if (s.rest.pausedLeft != null) s.rest.pausedLeft = sec * 1000;
      s.rest.endsAt = now + sec * 1000;
      s.rest.alerted = false;
    });
  },
  dismissRestReady() { return mutate('active', s => { s.restReady = null; }); },
  markRestAlerted() { return mutate('active', s => { if (s.rest) s.rest.alerted = true; }, true); },
  skipRest(silent = false) { return mutate('active', s => { s.rest = null; }, silent); },
  /** 완료: 미완료 세트는 기록에서 제외, 완료 세트가 없는 종목도 제외 */
  finish() {
    const s = S.active;
    if (!s) return { ok: false, reason: 'none' };
    const now = Date.now();
    const durationSec = elapsedSec(s, now);
    const exercises = s.exercises.map(we => ({ ...we, sets: doneSets(we) })).filter(we => we.sets.length);
    if (!exercises.length) return { ok: false, reason: 'empty' };
    const done = { ...s, exercises, durationSec, endedAt: now, pausedAt: null, rest: null, status: 'done' };
    delete done.rest; delete done.restReady; delete done.pausedAt;
    if (!commit('sessions', upsert(S.sessions, done), false)) return { ok: false, reason: 'storage' };
    if (!commit('active', null, { finished: done.id })) return { ok: false, reason: 'storage' };
    return { ok: true, session: done };
  },
  discard() { commit('active', null, { discarded: true }); },
  /**
   * 실수로 끝낸 운동 이어하기 (2026-12-15 사용자 요청): 끝낸 지 12시간 안의 기록을 다시 진행 중으로.
   * 끝낸 뒤 흐른 시간은 운동 시간에 넣지 않는다(멈춘 시간으로 처리). 진행 중인 운동이 있으면 하지 않는다.
   */
  reopen(sessionId) {
    if (S.active) return { ok: false, reason: 'active' };
    const s = S.sessions.find(x => x.id === sessionId);
    if (!canReopen(s)) return { ok: false, reason: 'old' };
    const now = Date.now();
    const gap = Math.max(0, now - s.endedAt);
    const active = { ...s, status: 'active', pausedAt: null, pausedMs: (s.pausedMs || 0) + gap, rest: null };
    delete active.endedAt;
    if (!commit('active', active, false)) return { ok: false, reason: 'storage' };
    if (!commit('sessions', S.sessions.filter(x => x.id !== s.id), { reopened: s.id })) return { ok: false, reason: 'storage' };
    return { ok: true, session: active };
  },
};

/** 끝낸 지 12시간 안이고 진행 중인 운동이 없으면 이어할 수 있다 */
export const REOPEN_MS = 12 * 3600 * 1000;
export function canReopen(s, now = Date.now()) {
  return !!s && s.status === 'done' && s.source !== 'manual' && +s.endedAt > 0 && now - s.endedAt < REOPEN_MS && !S.active;
}

const upsert = (list, item) => (list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item]);

// ---------- 지난 기록 편집 (초안) ----------
export const drafts = {
  /** 과거 날짜에 새 기록 추가 */
  createForDate(date) {
    const [y, m, d] = date.split('-').map(Number);
    const startedAt = new Date(y, m - 1, d, 18, 0).getTime();
    commit('draft', { mode: 'new', session: blankSession({ date, startedAt, name: '운동', status: 'done', source: 'manual', durationSec: 3600 }) });
  },
  edit(sessionId) {
    const src = S.sessions.find(x => x.id === sessionId);
    if (!src) return false;
    commit('draft', { mode: 'edit', session: structuredClone(src) });
    return true;
  },
  save() {
    const d = S.draft;
    if (!d) return { ok: false };
    const s = d.session;
    const exercises = s.exercises.map(we => ({ ...we, sets: doneSets(we) })).filter(we => we.sets.length);
    if (!exercises.length) return { ok: false, reason: 'empty' };
    const saved = { ...s, exercises, status: 'done', endedAt: s.startedAt + (s.durationSec || 0) * 1000 };
    delete saved.rest; delete saved.restReady; delete saved.pausedAt;
    if (!commit('sessions', upsert(S.sessions, saved), false)) return { ok: false, reason: 'storage' };
    commit('draft', null, { saved: saved.id });
    return { ok: true, session: saved };
  },
  cancel() { commit('draft', null); },
};

// ---------- 기록 관리 ----------
export const sessions = {
  remove(id) { commit('sessions', S.sessions.filter(x => x.id !== id)); },
  /** 여러 건 한 번에 (선택 삭제) */
  removeMany(ids) { const set = new Set(ids); return commit('sessions', S.sessions.filter(x => !set.has(x.id))); },
  /** 저장된 운동 기록 전체 (진행 중인 운동은 따로 보관돼 그대로 남는다) */
  removeAll() { return commit('sessions', []); },
  update(id, patch) { commit('sessions', S.sessions.map(x => (x.id === id ? { ...x, ...patch } : x))); },
};

export function toggleRestDay(date) {
  commit('restDays', S.restDays.includes(date) ? S.restDays.filter(x => x !== date) : [...S.restDays, date].sort());
}

// ---------- 루틴 ----------
export const ROUTINE_COLORS = ['#329F87', '#E7AE91', '#5B9BD5', '#9C89D9', '#E3A12F', '#D9707A'];

// ---------- 루틴 코드 ----------
function itemsFromSession(session) {
  return session.exercises.map(we => {
    const work = we.sets.filter(x => x.kind !== 'W');
    const top = work[work.length - 1] || we.sets[we.sets.length - 1] || {};
    const reps = we.track === 'cardio' ? (top.sec ? Math.round(top.sec / 60) : null) : we.track === 'hold' || we.track === 'stretch' ? (top.sec ?? null) : (top.reps ?? null);
    // 루틴 세트 수는 본 세트만 센다 (웜업은 루틴으로 시작한 뒤 「웜업 자동 추가」로 넣는다)
    return { id: uid(), exId: we.exId, sets: work.length || we.sets.length, kg: ['wr', 'bw', 'assist'].includes(we.track) ? (top.kg ?? null) : null, reps, rest: we.rest };
  });
}
function encodeRoutine(r) {
  const payload = { n: r.name, c: r.color, i: r.items.map(it => {
    const ex = exById(it.exId);
    return [it.exId, it.sets, it.kg, it.reps, it.rest, ex?.custom ? { ko: ex.ko, type: ex.type, part: ex.part, track: ex.track } : 0];
  }) };
  return `ZTR1.${btoa(unescape(encodeURIComponent(JSON.stringify(payload))))}`;
}

export const routines = {
  blank: () => ({ id: uid(), name: '', color: ROUTINE_COLORS[0], fav: false, days: [], items: [], createdAt: Date.now(), updatedAt: Date.now() }),
  item: (exId, patch = {}) => {
    const ex = exById(exId);
    const one = ex?.track === 'cardio' || ex?.track === 'stretch';
    return { id: uid(), exId, sets: one ? 1 : 3, kg: null, reps: one ? null : 10, rest: one ? 0 : null, ...patch };
  },
  save(r) {
    const clean = { ...r, name: (r.name || '').trim().slice(0, 30) || '새 루틴', updatedAt: Date.now() };
    commit('routines', upsert(S.routines, clean));
    return clean;
  },
  remove(id) { commit('routines', S.routines.filter(x => x.id !== id)); },
  duplicate(id) {
    const r = S.routines.find(x => x.id === id);
    if (!r) return null;
    const copy = { ...structuredClone(r), id: uid(), name: `${r.name} 복사본`.slice(0, 30), fav: false, days: [], createdAt: Date.now() };
    copy.items = copy.items.map(it => ({ ...it, id: uid() }));
    commit('routines', [...S.routines, copy]);
    return copy;
  },
  toggleFav(id) { commit('routines', S.routines.map(x => (x.id === id ? { ...x, fav: !x.fav } : x))); },
  fromSession(session, name) {
    const r = routines.blank();
    r.name = name || session.name;
    r.items = itemsFromSession(session);
    return routines.save(r);
  },
  /** 저장하지 않고 운동 기록을 루틴 공유 코드로 (피드에서 친구가 가져갈 수 있도록) */
  codeFromSession(session) {
    return encodeRoutine({ name: session.name, color: ROUTINE_COLORS[0], items: itemsFromSession(session) });
  },
  /** 공유 코드: 다른 사람이 가져갈 수 있도록 루틴을 문자열로 */
  toCode(id) {
    const r = S.routines.find(x => x.id === id);
    return r ? encodeRoutine(r) : '';
  },
  fromCode(code) {
    const m = String(code).trim().match(/ZTR1\.([A-Za-z0-9+/=]+)/);
    if (!m) return null;
    try {
      const p = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      const r = routines.blank();
      r.name = String(p.n || '가져온 루틴').slice(0, 30);
      r.color = ROUTINE_COLORS.includes(p.c) ? p.c : ROUTINE_COLORS[0];
      r.items = (p.i || []).map(([exId, sets, kg, reps, rest, custom]) => {
        let id = exId;
        if (!exById(exId) && custom) id = addCustomExercise(custom).id;
        if (!exById(id)) return null;
        return { id: uid(), exId: id, sets: +sets || 3, kg: kg ?? null, reps: reps ?? null, rest: rest == null ? null : +rest || 0 };
      }).filter(Boolean);
      return r.items.length ? routines.save(r) : null;
    } catch {
      return null;
    }
  },
};

// ---------- 종목 ----------
export function addCustomExercise(x) {
  const ex = normalizeCustom({ ...x, id: `custom-${uid()}` });
  commit('custom', [...S.custom, ex]);
  return ex;
}
export function deleteCustomExercise(id) { commit('custom', S.custom.filter(x => x.id !== id)); }
export function toggleFavExercise(id) { commit('favs', S.favs.includes(id) ? S.favs.filter(x => x !== id) : [...S.favs, id]); }

// ---------- 신체 변화 ----------
export const body = {
  add(m) {
    const clean = { id: uid(), date: m.date || todayKey() };
    ['weight', 'muscle', 'fatKg', 'fatPct', 'waist', 'chest', 'arm', 'thigh'].forEach(k => { if (+m[k] > 0) clean[k] = +m[k]; });
    if (Object.keys(clean).length <= 2) return null;
    commit('body', [...S.body, clean].sort((a, b) => a.date.localeCompare(b.date)));
    return clean;
  },
  remove(id) { commit('body', S.body.filter(x => x.id !== id)); },
};

// ---------- 설정 / 프로필 ----------
export function updateSettings(patch) { commit('settings', { ...S.settings, ...patch }); }
export function updateProfile(patch) { commit('profile', { ...S.profile, ...patch }); }

// ---------- 데이터 관리 ----------
export function exportAll() {
  const { sessions: ss, routines: rs, custom, favs, body: b, restDays, settings, profile } = S;
  return JSON.stringify({ app: 'yongwon-gym', version: 2, exportedAt: new Date().toISOString(), sessions: ss, routines: rs, custom, favs, body: b, restDays, settings, profile, legacyEntries: store.loadLegacy() }, null, 2);
}

export function importAll(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (!d || !['yongwon-gym', 'z-training'].includes(d.app) || !Array.isArray(d.sessions)) throw new Error('invalid');
  const merge = (cur, inc) => [...cur, ...(Array.isArray(inc) ? inc : []).filter(x => x && x.id && !cur.some(y => y.id === x.id))];
  const validSession = x => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Array.isArray(x.exercises) && x.status === 'done';
  const before = S.sessions.length;
  commit('custom', merge(S.custom, (d.custom || []).map(normalizeCustom)), false);
  commit('routines', merge(S.routines, d.routines), false);
  commit('body', merge(S.body, d.body), false);
  commit('favs', [...new Set([...S.favs, ...(d.favs || [])])], false);
  commit('restDays', [...new Set([...S.restDays, ...(d.restDays || [])])].sort(), false);
  commit('sessions', merge(S.sessions, d.sessions.filter(validSession)));
  return S.sessions.length - before;
}

export function exportCsv() {
  const head = ['date', 'session', 'exercise', 'part', 'type', 'set', 'set_type', 'weight_kg', 'reps', 'seconds', 'distance_km', 'rpe', 'rir', 'note'];
  const q = v => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [...S.sessions].filter(s => s.status === 'done').sort((a, b) => a.startedAt - b.startedAt)
    .flatMap(s => s.exercises.flatMap(we => we.sets.map((x, i) => [s.date, s.name, we.name, we.part, we.type, i + 1, x.kind, x.kg, x.reps, x.sec, x.km, x.rpe, x.rir, i === 0 ? we.note : ''])));
  return [head, ...rows].map(r => r.map(q).join(',')).join('\n');
}

// ---------- 계정 동기화 ----------
/** 서버(내 계정)에서 받은 묶음으로 교체. remote 표시로 이 기기의 새 변경과 구분한다 */
export function replaceFromServer(name, value) {
  return commit(name, name === 'custom' ? value.map(normalizeCustom) : value, { changed: name, remote: true });
}

/** 로그아웃: 이 기기에 남은 운동 기록을 모두 지운다 (이전 버전 기록은 이미 옮겼다는 표시만 남긴다) */
export function clearDevice() {
  Object.keys(KEYS).filter(k => k !== 'legacy').forEach(k => store.save(k, null));
  store.save('meta', { migratedV2: true, gymDesign: true });
}

export function resetAll() {
  ['sessions', 'routines', 'custom', 'favs', 'body', 'restDays'].forEach(k => commit(k, [], false));
  commit('active', null, false);
  commit('draft', null, false);
  commit('settings', { ...DEFAULT_SETTINGS }, false);
  commit('profile', { ...DEFAULT_PROFILE, nickname: S.profile.nickname, createdAt: S.profile.createdAt });
}
