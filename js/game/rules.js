// Z-TRAINING 게임 엔진 — 기록(entries)만으로 모든 성장 수치를 계산하는 순수 함수 모음.
// 저장되는 것은 사용자의 입력값뿐이고, EXP·레벨·전투력·퀘스트·업적은 항상 여기서 다시 계산된다.
// → 점수를 직접 조작하거나 같은 기록을 반복 입력해 부풀릴 수 없다.

import { addDays, weekStart, monthKey, dateKey } from '../utils/date.js';
import {
  DAILY_XP_CAP, WATER_XP_CUPS, PER_DAY_LIMIT, LEVEL_TITLES, POWER_TIERS,
  DAILY_QUESTS, WEEKLY_QUESTS, MONTHLY_QUESTS, DRAGON_BALLS, ACHIEVEMENTS,
} from './definitions.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sum = (arr, f = x => x) => arr.reduce((s, x) => s + f(x), 0);
const byDateTime = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));

// ---------- 레벨 ----------
export const xpForLevel = lv => 100 + (lv - 1) * 50;

export function levelInfo(totalXp) {
  let lv = 1, rest = Math.max(0, totalXp);
  while (rest >= xpForLevel(lv)) { rest -= xpForLevel(lv); lv++; }
  return { lv, cur: rest, need: xpForLevel(lv) };
}

export const levelTitle = lv => LEVEL_TITLES.filter(t => lv >= t.lv).pop().name;

export function powerTier(bp) {
  const i = POWER_TIERS.findLastIndex(t => bp >= t.min);
  const tier = POWER_TIERS[i], next = POWER_TIERS[i + 1] || null;
  const progress = next ? (bp - tier.min) / (next.min - tier.min) : 1;
  return { ...tier, index: i, next, progress: clamp(progress, 0, 1) };
}

// ---------- 세트 / 운동량 ----------
/** 비정상 값(음수, 비현실적 중량/횟수)은 계산에서 제외 */
export const validSets = e => (e.type === 'workout' && Array.isArray(e.data?.sets))
  ? e.data.sets.filter(s => +s.reps > 0 && +s.reps <= 100 && (+s.kg || 0) >= 0 && (+s.kg || 0) <= 500).slice(0, 30)
  : [];

/** Epley 추정 1RM (12회 초과는 정확도가 떨어져 12회로 제한) */
export const e1rm = (kg, reps) => (kg > 0 && reps > 0 ? kg * (1 + Math.min(reps, 12) / 30) : 0);
export const entryVolume = e => sum(validSets(e), s => (+s.kg || 0) * +s.reps);
export const entryReps = e => sum(validSets(e), s => +s.reps);
export const workoutMinutes = e => Math.min(+e.data?.minutes || validSets(e).length * 3, 240);

const workoutSignature = e => `${e.data?.name || e.data?.kind || ''}|${+e.data?.minutes || 0}|${validSets(e).map(s => `${+s.kg || 0}x${+s.reps}`).join(',')}`;

/** 같은 날 동일한 운동 기록(종목·시간·세트가 모두 같음)은 1회만 인정 */
export function dedupeWorkouts(list) {
  const seen = new Set();
  return list.filter(e => {
    if (e.type !== 'workout') return true;
    const sig = `${e.date}|${workoutSignature(e)}`;
    if (seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
}

// ---------- EXP ----------
const INTENSITY = { 가볍게: 0.7, 보통: 1, 힘들게: 1.3 };

/** 한도 적용 전 기록 1건의 기본 EXP */
export function rawEntryXp(e) {
  const d = e.data || {};
  switch (e.type) {
    case 'workout': {
      const m = Math.min(workoutMinutes(e), 90);
      return Math.round(15 + m * 0.5 * (INTENSITY[d.intensity] || 1) + Math.min(validSets(e).length, 20) * 2);
    }
    case 'meal': return 5;
    case 'water': return 2 * Math.min(+d.cups || 0, WATER_XP_CUPS);
    case 'sleep': return +d.hours >= 7 ? 15 : 8;
    case 'weight': return 5;
    case 'mood': return 3;
    default: return 0;
  }
}

/** 하루치 기록의 EXP: 중복 운동 제외, 종류별 인정 횟수 적용. perEntry: id → 실제 인정 EXP */
export function dayEntryXp(dayEntries) {
  const perEntry = new Map();
  let total = 0;
  const sorted = [...dayEntries].sort(byDateTime);
  const unique = new Set(dedupeWorkouts(sorted));

  const workouts = sorted.filter(e => e.type === 'workout');
  workouts.filter(e => !unique.has(e)).forEach(e => perEntry.set(e.id, 0));
  workouts.filter(e => unique.has(e))
    .map(e => [e, rawEntryXp(e)])
    .sort((a, b) => b[1] - a[1])
    .forEach(([e, x], i) => { const v = i < PER_DAY_LIMIT.workout ? x : 0; perEntry.set(e.id, v); total += v; });

  const used = {};
  let cups = 0;
  for (const e of sorted) {
    if (e.type === 'workout') continue;
    let v;
    if (e.type === 'water') {
      const c = clamp(+e.data?.cups || 0, 0, WATER_XP_CUPS - cups);
      cups += c;
      v = 2 * c;
    } else {
      const n = used[e.type] || 0;
      used[e.type] = n + 1;
      v = n < (PER_DAY_LIMIT[e.type] ?? 1) ? rawEntryXp(e) : 0;
    }
    perEntry.set(e.id, v);
    total += v;
  }
  return { total, perEntry };
}

export function summarizeDay(dayEntries) {
  const w = dayEntries.filter(e => e.type === 'workout');
  return {
    workouts: w.length,
    sets: sum(w, e => validSets(e).length),
    minutes: sum(w, workoutMinutes),
    volume: sum(w, entryVolume),
    reps: sum(w, entryReps),
    sleep: Math.max(0, ...dayEntries.filter(e => e.type === 'sleep').map(e => +e.data.hours || 0)),
    water: sum(dayEntries.filter(e => e.type === 'water'), e => +e.data.cups || 0),
    hasEntry: dayEntries.length > 0,
  };
}

// ---------- 개인 기록(PR) ----------
/** 종목별 최고 추정 1RM(맨몸 운동은 최대 반복수)을 갱신한 순간들. 첫 기록은 PR로 치지 않는다. */
export function findPRs(list) {
  const best = {};
  const prs = [];
  for (const e of [...list].sort(byDateTime)) {
    if (e.type !== 'workout' || !e.data?.name) continue;
    const sets = validSets(e);
    if (!sets.length) continue;
    const top = Math.max(...sets.map(s => e1rm(+s.kg || 0, +s.reps)));
    const key = top > 0 ? `${e.data.name}|kg` : `${e.data.name}|bw`;
    const value = top > 0 ? top : Math.max(...sets.map(s => +s.reps));
    const prev = best[key];
    if (prev != null && value > prev + 0.01) prs.push({ date: e.date, name: e.data.name, value, prev, unit: top > 0 ? 'kg' : '회' });
    if (prev == null || value > prev) best[key] = value;
  }
  return prs;
}

// ---------- 전투력 / 능력치 ----------
const bestByExercise = list => {
  const m = {};
  for (const e of list) for (const s of validSets(e)) {
    const v = e1rm(+s.kg || 0, +s.reps);
    const n = e.data.name;
    if (n && v > (m[n] || 0)) m[n] = v;
  }
  return m;
};

/** asOf 기준 최근 구간 지표. 성장률 = 최근 28일 vs 그 이전 28일의 종목별 최고 1RM 변화 평균 */
export function windowMetrics(list, asOf) {
  const w = list.filter(e => e.type === 'workout' && e.date <= asOf);
  const from28 = addDays(asOf, -27), from56 = addDays(asOf, -55), from90 = addDays(asOf, -89);
  const r28 = w.filter(e => e.date >= from28);
  const p28 = w.filter(e => e.date >= from56 && e.date < from28);
  const b28 = bestByExercise(r28), bPrev = bestByExercise(p28), b90 = bestByExercise(w.filter(e => e.date >= from90));

  const ratios = Object.keys(b28).filter(n => bPrev[n]).map(n => b28[n] / bPrev[n] - 1);
  const growthByExercise = Object.keys(b28).filter(n => bPrev[n])
    .map(n => ({ name: n, now: b28[n], prev: bPrev[n], change: b28[n] / bPrev[n] - 1 }))
    .sort((a, b) => b.change - a.change);
  const sets28 = sum(r28, e => validSets(e).length);
  const reps28 = sum(r28, entryReps);

  return {
    strength: sum(Object.values(b90).sort((a, b) => b - a).slice(0, 3)),
    topLifts: Object.entries(b90).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, v]) => ({ name, e1rm: v })),
    growth: ratios.length ? clamp(sum(ratios) / ratios.length, -0.3, 0.5) : 0,
    growthByExercise,
    volume28: sum(r28, entryVolume),
    sets28, reps28,
    avgReps: sets28 ? reps28 / sets28 : 0,
    activeDays28: new Set(r28.map(e => e.date)).size,
    minutes28: sum(r28, workoutMinutes),
    allVolume: sum(w, entryVolume),
  };
}

/**
 * 전투력 산정식
 *  기본 1,000 + 레벨×200 + 근력(상위 3종목 1RM 합×6) + √(28일 볼륨)×12
 *  + 수련일(28일 중 최대 20일)×150 + 성장률×4,000 + 수련 시간(28일, 최대 1,500분)
 * 볼륨은 제곱근, 수련일·시간은 상한이 있어 반복 입력으로 부풀리기 어렵고,
 * 성장률 항목 덕분에 중량이 낮아도 스스로 발전하면 전투력이 오른다.
 */
export function battlePower(m, level) {
  const parts = {
    base: 1000,
    level: level * 200,
    strength: Math.round(m.strength * 6),
    volume: Math.round(Math.sqrt(m.volume28) * 12),
    consistency: Math.min(m.activeDays28, 20) * 150,
    growth: Math.round(Math.max(0, m.growth) * 4000),
    stamina: Math.round(Math.min(m.minutes28, 1500)),
  };
  return { total: sum(Object.values(parts)), parts };
}

/** 스카우터 능력치 (0~100). 절대 수치와 개인 성장률을 함께 반영 */
export function scouterStats(m, { streak = 0, goodSleep14 = 0, restDays14 = 0 } = {}) {
  const g = clamp(50 + m.growth * 250, 0, 100);
  const r = v => Math.round(clamp(v, 0, 100));
  return [
    { id: 'str', label: '근력', value: r(Math.min(100, m.strength / 4) * 0.6 + g * 0.4) },
    { id: 'end', label: '근지구력', value: r(Math.min(100, m.reps28 / 15) * 0.6 + Math.min(100, m.avgReps * 6) * 0.4) },
    { id: 'con', label: '지속력', value: r(Math.min(1, m.activeDays28 / 16) * 70 + Math.min(1, streak / 14) * 30) },
    { id: 'vol', label: '누적 수련량', value: r(100 * Math.log10(1 + m.allVolume) / 6) },
    { id: 'grw', label: '성장률', value: r(g) },
    { id: 'rec', label: '회복', value: r(Math.min(1, goodSleep14 / 10) * 70 + Math.min(1, restDays14 / 4) * 30) },
  ];
}

// ---------- 전체 게임 상태 ----------
const newPeriod = () => ({ workDays: 0, restDays: 0, recoverDays: 0, sets: 0, prs: 0, activeDays: 0, done: new Set(), allClear: false });

function evalPeriod(quests, acc, date, log, scope) {
  let xp = 0;
  for (const q of quests) {
    if (acc.done.has(q.id) || q.check(acc).p < 1) continue;
    acc.done.add(q.id);
    xp += q.xp;
    log.push({ date, id: q.id, name: q.name, xp: q.xp, scope });
  }
  return xp;
}

/**
 * 모든 기록에서 게임 상태 전체를 계산한다.
 * 첫 기록일부터 오늘까지 하루씩 진행하며 EXP·스트릭·퀘스트·업적·드래곤볼 달성일을 결정한다.
 */
export function computeGame(entries, today) {
  const list = dedupeWorkouts(entries.filter(e => e.date && e.date <= today).sort(byDateTime));
  const byDay = new Map();
  for (const e of list) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); }

  const prs = findPRs(list);
  const prByDay = new Map();
  for (const p of prs) prByDay.set(p.date, (prByDay.get(p.date) || 0) + 1);

  const entryXp = new Map();
  for (const e of entries) entryXp.set(e.id, 0);

  const c = { workouts: 0, sets: 0, volume: 0, prs: 0, maxStreak: 0, recoverDays: 0, weeklyAllClear: 0, level: 1, dragonBalls: 0 };
  const unlockedAch = new Map(), unlockedDb = new Map();
  const questLog = [];
  const days = [];
  let streak = 0, totalXp = 0, wk = null, wkAcc = null, mo = null, moAcc = null;

  const first = list.length ? list[0].date : today;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const de = byDay.get(d) || [];
    if (weekStart(d) !== wk) { wk = weekStart(d); wkAcc = newPeriod(); }
    if (monthKey(d) !== mo) { mo = monthKey(d); moAcc = newPeriod(); }

    const s = summarizeDay(de);
    s.prs = prByDay.get(d) || 0;
    const ex = dayEntryXp(de);
    ex.perEntry.forEach((v, id) => entryXp.set(id, v));

    const daily = DAILY_QUESTS.map(q => ({ ...q, ...q.check(s), done: q.check(s).p >= 1 }));
    daily.filter(q => q.done).forEach(q => questLog.push({ date: d, id: q.id, name: q.name, xp: q.xp, scope: 'daily' }));
    const dqXp = sum(daily.filter(q => q.done), q => q.xp);
    const rawXp = ex.total + dqXp;
    const dayXp = Math.min(DAILY_XP_CAP, rawXp);
    const recovered = daily.find(q => q.id === 'd-recover').done;

    for (const acc of [wkAcc, moAcc]) {
      acc.workDays += s.workouts > 0 ? 1 : 0;
      acc.restDays += s.workouts === 0 && recovered ? 1 : 0;
      acc.recoverDays += recovered ? 1 : 0;
      acc.sets += s.sets;
      acc.prs += s.prs;
      acc.activeDays += s.hasEntry ? 1 : 0;
    }
    // 주간·월간 보상은 일일 한도와 별도로 지급 (달성한 날짜에 1회)
    let bonus = evalPeriod(WEEKLY_QUESTS, wkAcc, d, questLog, 'weekly') + evalPeriod(MONTHLY_QUESTS, moAcc, d, questLog, 'monthly');
    if (!wkAcc.allClear && wkAcc.done.size === WEEKLY_QUESTS.length) { wkAcc.allClear = true; c.weeklyAllClear++; }

    totalXp += dayXp + bonus;
    streak = s.hasEntry ? streak + 1 : 0;

    c.workouts += s.workouts > 0 ? 1 : 0;
    c.sets += s.sets;
    c.volume += s.volume;
    c.prs += s.prs;
    c.maxStreak = Math.max(c.maxStreak, streak);
    c.recoverDays += recovered ? 1 : 0;
    c.level = levelInfo(totalXp).lv;
    for (const b of DRAGON_BALLS) if (!unlockedDb.has(b.star) && b.check(c)) unlockedDb.set(b.star, d);
    c.dragonBalls = unlockedDb.size;
    for (const a of ACHIEVEMENTS) if (!unlockedAch.has(a.id) && a.check(c)) unlockedAch.set(a.id, d);

    days.push({ date: d, summary: s, daily, entryXp: ex.total, questXp: dqXp, bonusXp: bonus, rawXp, xp: dayXp + bonus, capped: rawXp > DAILY_XP_CAP, recovered, streak, totalXp, level: c.level });
  }

  const todayDay = days[days.length - 1];
  const curStreak = todayDay.summary.hasEntry ? todayDay.streak : (days[days.length - 2]?.streak || 0);
  const lvl = levelInfo(totalXp);
  const levelAt = date => (date < first ? 1 : (days.find(x => x.date === date)?.level ?? lvl.lv));

  const metrics = windowMetrics(list, today);
  const bp = battlePower(metrics, lvl.lv);
  const weekAgo = addDays(today, -7);
  const bpWeekAgo = battlePower(windowMetrics(list, weekAgo), levelAt(weekAgo)).total;

  const last14 = days.slice(-14);
  const stats = scouterStats(metrics, {
    streak: curStreak,
    goodSleep14: last14.filter(x => x.summary.sleep >= 7).length,
    restDays14: last14.filter(x => x.summary.workouts === 0 && x.recovered).length,
  });

  // 최근 6개월 성장 (월말 또는 오늘 기준 스냅샷)
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const ref = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1 - i, 1);
    const mk = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`;
    const endDate = i === 0 ? today : dateKey(new Date(ref.getFullYear(), ref.getMonth() + 1, 0));
    const md = days.filter(x => monthKey(x.date) === mk);
    months.push({
      month: mk,
      xp: sum(md, x => x.xp),
      workDays: md.filter(x => x.summary.workouts > 0).length,
      bp: endDate < first ? 0 : battlePower(windowMetrics(list, endDate), levelAt(endDate)).total,
    });
  }

  const achievements = ACHIEVEMENTS.map(a => ({ ...a, date: unlockedAch.get(a.id) || null }));
  const titles = [
    ...LEVEL_TITLES.filter(t => lvl.lv >= t.lv).map(t => ({ id: `lv${t.lv}`, name: t.name, source: `레벨 ${t.lv}` })),
    ...achievements.filter(a => a.title && a.date).map(a => ({ id: `ach-${a.id}`, name: a.title, source: a.name })),
  ];

  return {
    today,
    totalXp,
    level: lvl,
    levelTitle: levelTitle(lvl.lv),
    titles,
    bp,
    bpWeekAgo,
    tier: powerTier(bp.total),
    metrics,
    stats,
    streak: curStreak,
    maxStreak: c.maxStreak,
    counters: { ...c },
    days,
    todayDay,
    todayXp: { earned: todayDay.xp, raw: todayDay.rawXp, cap: DAILY_XP_CAP, capped: todayDay.capped },
    quests: {
      daily: todayDay.daily,
      weekly: WEEKLY_QUESTS.map(q => ({ ...q, ...q.check(wkAcc), done: wkAcc.done.has(q.id) })),
      monthly: MONTHLY_QUESTS.map(q => ({ ...q, ...q.check(moAcc), done: moAcc.done.has(q.id) })),
    },
    week: { start: weekStart(today), ...wkAcc, done: undefined },
    month: { key: monthKey(today), ...moAcc, done: undefined },
    questLog,
    prs,
    dragonBalls: DRAGON_BALLS.map(b => ({ ...b, date: unlockedDb.get(b.star) || null })),
    achievements,
    recentAchievements: achievements.filter(a => a.date).sort((a, b) => b.date.localeCompare(a.date)),
    months,
    entryXp,
  };
}

/** 기록 변경 전후 상태를 비교해 연출할 이벤트를 만든다 */
export function diffGame(prev, next) {
  if (!prev) return {};
  const had = new Set(prev.achievements.filter(a => a.date).map(a => a.id));
  const hadDb = new Set(prev.dragonBalls.filter(b => b.date).map(b => b.star));
  const hadQ = new Set([...prev.quests.daily, ...prev.quests.weekly, ...prev.quests.monthly].filter(q => q.done).map(q => q.id));
  return {
    levelUp: next.level.lv > prev.level.lv ? { from: prev.level.lv, to: next.level.lv, title: next.levelTitle, newTitle: next.levelTitle !== prev.levelTitle } : null,
    achievements: next.achievements.filter(a => a.date && !had.has(a.id)),
    dragonBalls: next.dragonBalls.filter(b => b.date && !hadDb.has(b.star)),
    quests: [...next.quests.daily, ...next.quests.weekly, ...next.quests.monthly].filter(q => q.done && !hadQ.has(q.id)),
    bpDelta: next.bp.total - prev.bp.total,
  };
}
