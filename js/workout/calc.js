// 운동 기록 계산 — 저장된 세션(WorkoutSession)만으로 모든 통계·PR을 계산하는 순수 함수 모음.
// 통계와 PR은 저장하지 않고 항상 다시 계산하므로, 기록을 수정·삭제하면 자동으로 재계산된다.

import { addDays, weekStart, dateKey, parseKey } from '../utils/date.js';

export const sum = (arr, f = x => x) => arr.reduce((s, x) => s + (f(x) || 0), 0);
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

/** Epley 추정 1RM (12회 초과는 정확도가 떨어져 12회로 제한) */
export const e1rm = (kg, reps) => (kg > 0 && reps > 0 ? kg * (1 + Math.min(reps, 12) / 30) : 0);

/** 세트가 해당 기록 방식에 맞게 값이 채워졌는가 */
export function isFilled(s, track) {
  const kg = num(s.kg), reps = num(s.reps), sec = num(s.sec), km = num(s.km);
  switch (track) {
    case 'wr': return reps > 0 && reps <= 200 && kg != null && kg >= 0 && kg <= 1000;
    case 'reps': return reps > 0 && reps <= 500;
    case 'assist': return reps > 0 && reps <= 500 && kg != null && kg >= 0 && kg <= 500;
    case 'bw': return reps > 0 && reps <= 500 && (kg == null || (kg >= 0 && kg <= 500));
    case 'hold':
    case 'stretch': return sec > 0 && sec <= 7200;
    case 'cardio': return (sec > 0 && sec <= 86400) || (km > 0 && km <= 500);
    default: return false;
  }
}

/** 완료 처리되고 값이 유효한 세트만 — 운동량 집계의 기준 */
export const doneSets = we => (we.sets || []).filter(s => s.done && isFilled(s, we.track));

/** 완료한 본 세트 — 웜업(W)은 빼고 센다. 볼륨·세트 수·PR·크루 랭킹의 기준 */
export const workSets = we => doneSets(we).filter(s => s.kind !== 'W');

/** 세션 요약 (웜업 세트 제외). 서로 다른 유형의 운동량은 합산하지 않고 단위별로 따로 집계한다. */
export function sessionSummary(session) {
  const exs = (session.exercises || []).map(we => ({ we, sets: workSets(we) })).filter(x => x.sets.length);
  const partSets = {};
  exs.forEach(({ we, sets }) => { partSets[we.part] = (partSets[we.part] || 0) + sets.length; });
  const wr = exs.filter(x => x.we.track === 'wr');
  const repsTracks = exs.filter(x => ['wr', 'bw', 'assist', 'reps'].includes(x.we.track));
  const timed = exs.filter(x => x.we.track === 'cardio');
  return {
    exercises: exs.length,
    sets: sum(exs, x => x.sets.length),
    volume: sum(wr, x => sum(x.sets, s => +s.kg * +s.reps)),
    reps: sum(repsTracks, x => sum(x.sets, s => +s.reps)),
    cardioSec: sum(timed, x => sum(x.sets, s => +s.sec)),
    cardioKm: sum(timed, x => sum(x.sets, s => +s.km)),
    durationSec: Math.max(0, Math.round(+session.durationSec || 0)),
    parts: Object.keys(partSets).sort((a, b) => partSets[b] - partSets[a]),
    partSets,
    mainType: dominantType(exs),
  };
}

function dominantType(exs) {
  const c = {};
  exs.forEach(({ we, sets }) => { c[we.type] = (c[we.type] || 0) + sets.length; });
  return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null;
}

/** 완료된 세션만, 시작 시각 순 */
export const doneSessions = sessions => (sessions || []).filter(s => s && s.status === 'done').sort((a, b) => (+a.startedAt || 0) - (+b.startedAt || 0));

/**
 * 세션이 속한 날짜 키(YYYY-MM-DD, 기기 시각 기준). 저장된 date를 쓰되, 다른 모양(시각이 붙은 글자, 빈 값)이면
 * 시작 시각으로 다시 계산한다 — 날짜 모양이 어긋난 기록 하나 때문에 기간 통계에서 빠지지 않게.
 */
export function sessionDay(s) {
  const d = typeof s?.date === 'string' ? s.date.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const t = +s?.startedAt;
  if (Number.isFinite(t) && t > 0) return dateKey(new Date(t));
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(d);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

/**
 * 저장된 세션 목록 정리: id 없는 값은 버리고, 같은 id가 두 번 있으면 하나만(완료된 쪽, 같으면 나중 것) 남기고,
 * 날짜(date)가 YYYY-MM-DD 모양이 아니면 sessionDay로 고친다. 고칠 것이 없으면 받은 배열을 그대로 돌려준다.
 * 홈(오늘 운동 완료·최근 7일)과 기록(달력·일지)이 같은 날짜로 세게 하는 단일 기준.
 */
export function normalizeSessions(list) {
  if (!Array.isArray(list)) return [];
  let changed = false;
  const byId = new Map();
  for (const s of list) {
    if (!s || typeof s !== 'object' || s.id == null || s.id === '') { changed = true; continue; }
    let x = s;
    const day = sessionDay(s);
    if (day && s.date !== day) { x = { ...s, date: day }; changed = true; }
    const prev = byId.get(String(x.id));
    if (prev) {
      changed = true;
      const keepPrev = prev.status === 'done' && x.status !== 'done';
      if (!keepPrev) byId.set(String(x.id), x);
      continue;
    }
    byId.set(String(x.id), x);
  }
  return changed ? [...byId.values()] : list;
}

/** 종목별 최고 기록과 PR 달성 이력. 웜업 세트는 제외, 첫 기록은 기준값일 뿐 PR로 세지 않는다. */
export function computeRecords(sessions) {
  const best = new Map();
  const events = [];
  for (const s of doneSessions(sessions)) {
    for (const we of s.exercises) {
      const sets = workSets(we);
      if (!sets.length) continue;
      const cand = {};
      if (we.track === 'wr') {
        cand.e1rm = Math.max(...sets.map(x => e1rm(+x.kg, +x.reps)));
        cand.kg = Math.max(...sets.map(x => +x.kg));
        cand.volume = sum(sets, x => +x.kg * +x.reps);
      } else if (['bw', 'assist', 'reps'].includes(we.track)) {
        cand.reps = Math.max(...sets.map(x => +x.reps));
      } else if (we.track === 'hold' || we.track === 'stretch') {
        cand.sec = Math.max(...sets.map(x => +x.sec || 0));
      } else if (we.track === 'cardio') {
        cand.km = Math.max(...sets.map(x => +x.km || 0));
        cand.sec = Math.max(...sets.map(x => +x.sec || 0));
      }
      const cur = best.get(we.exId) || { exId: we.exId, name: we.name, track: we.track, first: s.date };
      for (const [k, v] of Object.entries(cand)) {
        if (!(v > 0)) continue;
        const prev = cur[k] || 0;
        if (v > prev + 1e-9) {
          if (prev > 0 && k !== 'volume' && !(we.track === 'stretch')) {
            events.push({ sessionId: s.id, date: s.date, exId: we.exId, name: we.name, kind: k, value: v, prev });
          }
          cur[k] = v;
          cur[`${k}Date`] = s.date;
        }
      }
      cur.name = we.name;
      best.set(we.exId, cur);
    }
  }
  return { best, events };
}

/** 특정 종목의 가장 최근 완료 기록 (현재 세션 제외, before가 있으면 그 시각 이전 기록만) */
export function lastPerformance(sessions, exId, excludeId = null, before = Infinity) {
  const list = doneSessions(sessions);
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (s.id === excludeId || s.startedAt >= before) continue;
    const we = s.exercises.find(x => x.exId === exId && doneSets(x).length);
    if (we) return { session: s, sets: doneSets(we) };
  }
  return null;
}

/** 종목별 세션 단위 추이 */
export function exerciseSeries(sessions, exId) {
  return doneSessions(sessions).flatMap(s => {
    const wes = s.exercises.filter(x => x.exId === exId);
    const sets = wes.flatMap(workSets);
    if (!sets.length) return [];
    return [{
      date: s.date, sessionId: s.id,
      e1rm: Math.max(0, ...sets.map(x => e1rm(+x.kg, +x.reps))),
      kg: Math.max(0, ...sets.map(x => +x.kg || 0)),
      reps: Math.max(0, ...sets.map(x => +x.reps || 0)),
      volume: sum(sets, x => (+x.kg || 0) * (+x.reps || 0)),
      sec: Math.max(0, ...sets.map(x => +x.sec || 0)),
      km: sum(sets, x => +x.km || 0),
      sets: sets.length,
    }];
  });
}

// ---------- 최고 기록 탭: 횟수별 최고 무게(RM 표) · 신기록 이력 · 무게 추천 ----------
export const RM_REPS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
/** 추정 1RM에서 r회에 들 수 있는 무게 (e1rm 공식의 역, 12회 초과는 12회로) */
export const weightForReps = (oneRm, r) => (oneRm > 0 && r > 0 ? oneRm / (1 + Math.min(r, 12) / 30) : 0);
/** 무게로 할 수 있는 대략의 횟수 */
export const repsForWeight = (oneRm, kg) => (oneRm > 0 && kg > 0 ? Math.max(1, Math.round(30 * (oneRm / kg - 1))) : 0);

/**
 * 횟수별 실제 최고: r회 이상 한 세트 중 가장 무거운 무게와 그 날짜 (무게 운동만, 웜업 제외)
 * @returns {{ reps: number, kg: number, date: string, est: number }[]} est = 지금 추정 1RM으로 본 r회 무게
 */
export function repMaxTable(sessions, exId, reps = RM_REPS) {
  const rows = reps.map(r => ({ reps: r, kg: 0, date: '', est: 0 }));
  let best = 0;
  for (const s of doneSessions(sessions)) {
    for (const we of s.exercises) {
      if (we.exId !== exId || we.track !== 'wr') continue;
      for (const x of workSets(we)) {
        const kg = +x.kg, n = +x.reps;
        if (!(kg > 0 && n > 0)) continue;
        best = Math.max(best, e1rm(kg, n));
        for (const row of rows) if (n >= row.reps && kg > row.kg + 1e-9) { row.kg = kg; row.date = s.date; }
      }
    }
  }
  for (const row of rows) row.est = weightForReps(best, row.reps);
  return { oneRm: best, rows };
}

// 1회 최고는 「최고 중량」과 같아 따로 세지 않는다
const PR_REPS = [3, 5, 8, 10];
/**
 * 신기록 이력 (최근 것부터). 세션마다 깬 기록 이름표: e1rm · kg(최고 중량) · rm(r회 최고) · volume
 * 첫 기록은 기준일 뿐 신기록으로 세지 않고 first: true 로 남긴다.
 */
export function prHistory(sessions, exId) {
  const out = [];
  const best = { e1rm: 0, kg: 0, volume: 0, rm: {} };
  let seen = false;
  for (const s of doneSessions(sessions)) {
    const sets = s.exercises.filter(we => we.exId === exId && we.track === 'wr').flatMap(workSets).filter(x => +x.kg > 0 && +x.reps > 0);
    if (!sets.length) continue;
    const top = [...sets].sort((a, b) => e1rm(+b.kg, +b.reps) - e1rm(+a.kg, +a.reps))[0];
    const cand = {
      e1rm: e1rm(+top.kg, +top.reps),
      kg: Math.max(...sets.map(x => +x.kg)),
      volume: sum(sets, x => +x.kg * +x.reps),
    };
    const tags = [];
    if (seen) {
      if (cand.e1rm > best.e1rm + 1e-9) tags.push({ kind: 'e1rm', value: cand.e1rm });
      if (cand.kg > best.kg + 1e-9) tags.push({ kind: 'kg', value: cand.kg });
      if (cand.volume > best.volume + 1e-9) tags.push({ kind: 'volume', value: cand.volume });
    }
    for (const r of PR_REPS) {
      const kg = Math.max(0, ...sets.filter(x => +x.reps >= r).map(x => +x.kg));
      if (kg > 0 && seen && kg > (best.rm[r] || 0) + 1e-9) tags.push({ kind: 'rm', reps: r, value: kg });
      if (kg > (best.rm[r] || 0)) best.rm[r] = kg;
    }
    best.e1rm = Math.max(best.e1rm, cand.e1rm);
    best.kg = Math.max(best.kg, cand.kg);
    best.volume = Math.max(best.volume, cand.volume);
    if (!seen || tags.length) out.push({ date: s.date, sessionId: s.id, name: s.name || '', top: { kg: +top.kg, reps: +top.reps }, tags, first: !seen });
    seen = true;
  }
  return out.reverse();
}

/** 기간 [from, to] (날짜 키, 포함) 통계 */
export function periodStats(sessions, from, to, weeklyGoal = 3) {
  const list = doneSessions(sessions).filter(s => { const d = sessionDay(s); return d && (!from || d >= from) && (!to || d <= to); });
  const sums = list.map(sessionSummary);
  const totalSec = sum(sums, x => x.durationSec);
  const days = new Set(list.map(sessionDay));
  const partSets = {};
  const partDays = {};
  list.forEach((s, i) => Object.entries(sums[i].partSets).forEach(([p, n]) => {
    partSets[p] = (partSets[p] || 0) + n;
    (partDays[p] ||= new Set()).add(sessionDay(s));
  }));
  // 주간 목표 달성률: 기간 안의 각 주(월~일)에서 운동한 날 수 / 목표
  let goalRate = null;
  if (from && to && weeklyGoal > 0) {
    const weeks = [];
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) weeks.push(w);
    const rates = weeks.map(w => {
      const n = [...days].filter(d => d >= w && d <= addDays(w, 6)).length;
      return Math.min(1, n / weeklyGoal);
    });
    goalRate = rates.length ? sum(rates) / rates.length : null;
  }
  return {
    sessions: list.length,
    days: days.size,
    totalSec,
    avgSec: list.length ? totalSec / list.length : 0,
    sets: sum(sums, x => x.sets),
    volume: sum(sums, x => x.volume),
    cardioKm: sum(sums, x => x.cardioKm),
    partSets,
    partDays: Object.fromEntries(Object.entries(partDays).map(([k, v]) => [k, v.size])),
    goalRate,
    list,
  };
}

/** 최근 7일(오늘 포함) 합계와 날짜별 값 — 홈 2쪽 「최근 7일 운동 현황」 */
export function recentWeek(sessions, today, weeklyGoal = 3) {
  const from = addDays(today, -6);
  const week = periodStats(sessions, from, today, weeklyGoal);
  const days = Array.from({ length: 7 }, (_, i) => ({ key: addDays(from, i), count: 0, volume: 0, sec: 0 }));
  week.list.forEach(s => {
    const d = days.find(x => x.key === sessionDay(s));
    if (!d) return;
    const sm = sessionSummary(s);
    d.count++; d.volume += sm.volume; d.sec += sm.durationSec;
  });
  return { week, days };
}

/** 부위별 마지막 운동 날짜 */
export function lastTrainedByPart(sessions) {
  const out = {};
  doneSessions(sessions).forEach(s => sessionSummary(s).parts.forEach(p => { out[p] = sessionDay(s); }));
  return out;
}

/** 날짜별 합계 (캘린더·히트맵용) */
export function byDate(sessions) {
  const map = new Map();
  doneSessions(sessions).forEach(s => {
    const sm = sessionSummary(s);
    const day = sessionDay(s);
    if (!day) return;
    const d = map.get(day) || { date: day, sessions: [], sets: 0, volume: 0, sec: 0, types: new Set() };
    d.sessions.push(s);
    d.sets += sm.sets; d.volume += sm.volume; d.sec += sm.durationSec;
    if (sm.mainType) d.types.add(sm.mainType);
    map.set(day, d);
  });
  return map;
}

/** 기간을 같은 길이의 구간으로 나눈다 (막대 그래프용). unit: day | week | month */
export function buckets(from, to, unit) {
  const out = [];
  if (unit === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ from: d, to: d });
  } else if (unit === 'week') {
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) out.push({ from: w, to: addDays(w, 6) });
  } else {
    const start = parseKey(from); start.setDate(1);
    for (let d = start; dateKey(d) <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      out.push({ from: dateKey(d), to: dateKey(end) });
    }
  }
  return out;
}

/** 변화율 (이전 값이 0이면 null) */
export const change = (cur, prev) => (prev > 0 ? (cur - prev) / prev : null);

/** 루틴 예상 시간(분): 세트당 작업 40초 + 휴식 */
export function estimateMinutes(items, restDefault = 90) {
  const sec = sum(items, it => (+it.sets || 0) * (40 + (it.rest ?? restDefault)));
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}
