import { BUILTIN_EXERCISES, EQUIPMENT, MOVEMENTS, PARTS, TRACKS, TYPES } from './exerciseDb.js';

const CACHE_KEY = 'zt.catalog.v1';
let overrides = new Map();

function url(value) {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch { return ''; }
}

export function catalogExercise(id, data) {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id) || id.startsWith('custom-')) throw Error('종목 ID 형식을 확인하세요');
  const ko = String(data.ko || '').trim().slice(0, 60);
  const { part, type, equip, track } = data;
  if (!ko || !PARTS.includes(part) || !Object.hasOwn(TYPES, type) || !EQUIPMENT.includes(equip) || !Object.hasOwn(TRACKS, track)) {
    throw Error('운동명, 부위, 유형, 장비, 기록 방식을 확인하세요');
  }
  const list = value => Array.isArray(value) ? value.filter(x => typeof x === 'string').map(x => x.trim().slice(0, 250)).filter(Boolean).slice(0, 20) : [];
  const media = {};
  for (const key of ['cover', 'start', 'end', 'motion', 'video']) {
    if (!data.media?.[key]) continue;
    media[key] = url(data.media[key]);
    if (!media[key]) throw Error('시각자료에 HTTPS 주소를 입력하세요');
  }
  const source = String(data.source || '').trim().slice(0, 300);
  if (Object.keys(media).length && !source) throw Error('자료 출처와 이용권한을 입력하세요');
  return {
    id, ko, en: String(data.en || '').trim().slice(0, 80), part, type, equip, track,
    movement: Object.hasOwn(MOVEMENTS, data.movement) ? data.movement : null,
    primary: list(data.primary), secondary: list(data.secondary), steps: list(data.steps), media, source,
    caution: String(data.caution || '').trim().slice(0, 500),
    rest: Math.max(0, Math.min(900, Math.round(Number(data.rest) || 0))),
    inactive: data.inactive === true,
  };
}

export function replaceCatalog(rows, cache = true) {
  const next = new Map();
  for (const row of rows) {
    try { next.set(row.id, catalogExercise(row.id, row.data)); } catch { /* keep built-in fallback for malformed entries */ }
  }
  overrides = next;
  if (cache) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(rows)); } catch { /* storage can be disabled */ }
  }
}

export function restoreCatalog() {
  try { replaceCatalog(JSON.parse(localStorage.getItem(CACHE_KEY)) || [], false); } catch { /* use built-in catalog */ }
}

export function catalogList() {
  return [...new Map([...BUILTIN_EXERCISES.map(ex => [ex.id, ex]), ...overrides]).values()];
}

export function catalogById(id) {
  return overrides.get(id) || BUILTIN_EXERCISES.find(ex => ex.id === id);
}
