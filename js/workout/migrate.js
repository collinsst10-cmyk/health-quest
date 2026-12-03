// 기존 Health Quest / Z-TRAINING 1단계 기록(hq.entries.v1)을 새 운동 세션 구조로 옮긴다.
// 원본 기록은 삭제하지 않고 그대로 둔다(게임 시스템 재활성화 대비). 시연(demo) 기록은 옮기지 않는다.

import { BUILTIN_EXERCISES } from '../data/exerciseDb.js';

const LEGACY_PART = { 가슴: '가슴', 등: '등', 하체: '하체', 어깨: '어깨', 팔: '이두', 코어: '복근', 유산소: '전신' };

export function migrateLegacy(entries, uid) {
  const real = entries.filter(e => e && !e.demo && typeof e.date === 'string');
  const custom = [];
  const findEx = (name, legacyPart) => {
    const hit = BUILTIN_EXERCISES.find(x => x.ko === name || x.ko.replace(/\s/g, '') === String(name).replace(/\s/g, ''));
    if (hit) return hit;
    let c = custom.find(x => x.ko === name);
    if (!c) {
      const cardio = legacyPart === '유산소';
      c = {
        id: `custom-${uid()}`, ko: String(name).slice(0, 40), en: '', type: cardio ? 'cardio' : 'weight',
        part: LEGACY_PART[legacyPart] || '전신', equip: '기타', primary: [], secondary: [], steps: [], rest: 0,
        track: cardio ? 'cardio' : 'wr', custom: true,
      };
      custom.push(c);
    }
    return c;
  };

  const byDate = new Map();
  real.filter(e => e.type === 'workout').forEach(e => {
    (byDate.get(e.date) || byDate.set(e.date, []).get(e.date)).push(e);
  });

  const sessions = [...byDate.entries()].map(([date, list]) => {
    list.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const [h, m] = (list[0].time || '18:00').split(':').map(Number);
    const [y, mo, d] = date.split('-').map(Number);
    const startedAt = new Date(y, mo - 1, d, h || 0, m || 0).getTime();
    const minutes = list.reduce((s, e) => s + (+e.data.minutes || (e.data.sets?.length || 0) * 3), 0);
    const exercises = list.map(e => {
      const ex = findEx(e.data.name || e.data.kind || '운동', e.data.part);
      const sets = (e.data.sets || []).filter(s => +s.reps > 0).map(s => ({
        id: uid(), kind: 'N', kg: ex.track === 'wr' ? (+s.kg || 0) : (+s.kg || null), reps: +s.reps, sec: null, km: null, rpe: null, rir: null, done: true,
      }));
      if (ex.track === 'cardio' && !sets.length && +e.data.minutes) {
        sets.push({ id: uid(), kind: 'N', kg: null, reps: null, sec: +e.data.minutes * 60, km: null, rpe: null, rir: null, done: true });
      }
      return {
        id: uid(), exId: ex.id, name: ex.ko, part: ex.part, type: ex.type, track: ex.track,
        rest: ex.rest || 90, note: e.data.note || '', sets,
      };
    }).filter(we => we.sets.length);
    return {
      id: `legacy-${date}`, name: '운동', date, startedAt, endedAt: startedAt + minutes * 60000,
      durationSec: minutes * 60, pausedMs: 0, note: '', exercises, status: 'done', source: 'legacy',
    };
  }).filter(s => s.exercises.length);

  const body = real.filter(e => e.type === 'weight' && +e.data?.kg > 0).map(e => ({
    id: `legacy-${e.id}`, date: e.date, weight: +e.data.kg, fatPct: +e.data.fat || null,
  }));

  return { sessions, custom, body };
}
