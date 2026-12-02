// 앱 상태 — 저장소(store)와 게임 엔진(rules) 사이의 단일 창구.
// 화면은 getState()로 읽고, 변경은 actions를 통해서만 한다.

import { createLocalStore } from './data/store.js';
import { generateDemoEntries } from './data/demo.js';
import { isValidEntry } from './data/entryTypes.js';
import { computeGame, diffGame } from './game/rules.js';
import { todayKey, nowTime } from './utils/date.js';
import { uid } from './utils/dom.js';

const store = createLocalStore();
let entries = [];
let profile = null;
let game = null;
let gameDay = null;
const listeners = new Set();

function recompute() {
  gameDay = todayKey();
  game = computeGame(entries, gameDay);
}

export function initState() {
  entries = store.loadEntries().filter(isValidEntry);
  profile = store.loadProfile();
  const meta = store.loadMeta();
  if (!meta.seeded) {
    // 첫 방문이고 기존 기록이 없으면 시연 데이터로 시작 (MY PAGE에서 삭제 가능)
    if (entries.length === 0) {
      entries = generateDemoEntries(todayKey());
      store.saveEntries(entries);
    }
    store.saveMeta({ ...meta, seeded: true });
  }
  if (!profile.createdAt) {
    profile.createdAt = todayKey();
    store.saveProfile(profile);
  }
  recompute();
}

export function getState() {
  if (gameDay !== todayKey()) recompute(); // 자정이 지나면 다시 계산
  return { entries, profile, game, hasDemo: entries.some(e => e.demo) };
}

export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

function commitEntries(next) {
  const before = game;
  entries = next;
  store.saveEntries(entries);
  recompute();
  const events = diffGame(before, game);
  listeners.forEach(fn => fn(events));
  return events;
}

export const actions = {
  addEntry(type, data, date = todayKey(), time = nowTime()) {
    return commitEntries([...entries, { id: uid(), type, date, time, data, createdAt: Date.now() }]);
  },
  deleteEntry(id) {
    return commitEntries(entries.filter(e => e.id !== id));
  },
  importEntries(list) {
    const ids = new Set(entries.map(e => e.id));
    const fresh = list.filter(x => isValidEntry(x) && !ids.has(x.id));
    commitEntries([...entries, ...fresh]);
    return fresh.length;
  },
  loadDemo() {
    const real = entries.filter(e => !e.demo);
    return commitEntries([...real, ...generateDemoEntries(todayKey())]);
  },
  clearDemo() {
    return commitEntries(entries.filter(e => !e.demo));
  },
  resetAll() {
    return commitEntries([]);
  },
  updateProfile(patch) {
    profile = { ...profile, ...patch };
    store.saveProfile(profile);
    listeners.forEach(fn => fn({}));
  },
  exportData() {
    return JSON.stringify(entries, null, 2);
  },
};
