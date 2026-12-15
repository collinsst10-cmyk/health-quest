// 운동 기록 분석 — 쌓인 세션으로 근거 있는 지표를 계산하고, 그 지표를 결론 문구(findings)로 바꾼다.
// 화면·저장소와 무관한 순수 함수. 기준값과 출처는 evidence.js 에 있다.
//
// 쓰는 기록: 세션 날짜·시작/끝, 운동(exId·부위·기록 방식), 세트(유형 N/W/D/F·무게·반복·RPE·RIR·완료 시각 doneAt),
// 슈퍼세트 묶음(we.ss), 신체 기록(체중 등), 설정(주간 목표), 프로필(개인 목표 문구·경력).

import { doneSessions, sessionDay, workSets, e1rm, sum } from '../workout/calc.js';
import { addDays, daysBetween } from '../utils/date.js';
import { MUSCLES, setWeights, HYPERTROPHY_TRACKS } from './muscles.js';
import { T, SOURCES } from './evidence.js';
import { exerciseMovement } from '../data/exerciseDb.js';

// ---------- 작은 통계 도구 ----------
export const median = arr => {
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const mean = arr => (arr.length ? sum(arr) / arr.length : null);
const round = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

/** 이상값에 강한 기울기 (Theil–Sen): 모든 두 점 기울기의 중앙값 */
export function theilSen(points) {
  const slopes = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[j].x - points[i].x;
      if (dx !== 0) slopes.push((points[j].y - points[i].y) / dx);
    }
  }
  const slope = median(slopes);
  if (slope == null) return null;
  const intercept = median(points.map(p => p.y - slope * p.x));
  return { slope, intercept };
}

// ---------- 세트 해석 ----------
/** 세트의 남은 반복(RIR): 직접 적은 RIR → RPE(10−RPE) → 실패 세트(F)는 0 → 모름(null) */
export function setRir(s) {
  if (s.rir != null && Number.isFinite(+s.rir)) return +s.rir;
  if (s.rpe != null && Number.isFinite(+s.rpe)) return Math.max(0, 10 - +s.rpe);
  if (s.kind === 'F') return 0;
  return null;
}

/** 추정 1RM — 남은 반복을 알면 (반복 + RIR)로 실패까지 했을 때를 추정한다. 반복이 많으면(>10) 계산하지 않는다 */
export function setE1rm(s) {
  const kg = +s.kg, reps = +s.reps;
  if (!(kg > 0) || !(reps > 0) || reps > T.e1rmMaxReps) return 0;
  const rir = setRir(s);
  return e1rm(kg, reps + (rir != null ? Math.min(rir, 5) : 0));
}

const isCompound = (ex, we) => {
  if (ex) return exerciseMovement(ex) === 'compound';
  if (/curl|fly|raise|extension|pushdown|pec-deck|kickback|shrug|calf/.test(we.exId || '')) return false;
  return !['이두', '삼두', '전완', '복근'].includes(we.part);
};

// ---------- 기본 표: 세션 → 운동 → 본 세트 ----------
/**
 * 분석용으로 펼친 기록. exLookup(exId) 는 종목 정보(primary·secondary·movement)를 돌려준다(없으면 부위로 대신).
 */
export function flatten(sessions, exLookup = () => null) {
  return doneSessions(sessions).map(s => {
    const day = sessionDay(s);
    const exercises = (s.exercises || []).map(we => {
      const ex = exLookup(we.exId) || null;
      const sets = workSets(we);
      return {
        we, ex, sets, exId: we.exId, name: we.name || ex?.ko || we.exId, part: we.part, track: we.track,
        compound: isCompound(ex, we), weights: HYPERTROPHY_TRACKS.has(we.track) ? setWeights(ex, we.part) : {},
      };
    }).filter(x => x.sets.length);
    return { s, day, exercises };
  }).filter(x => x.day && x.exercises.length);
}

// ---------- 1. 근육별 볼륨·빈도 ----------
/** 기간 [from, to] 의 근육별 보조포함 세트, 근육별 운동한 날 수, 한 세션 최대 세트 */
export function muscleLoad(rows, from, to) {
  const sets = {}, days = {}, perSession = {};
  rows.filter(r => r.day >= from && r.day <= to).forEach(r => {
    const inSession = {};
    r.exercises.forEach(x => Object.entries(x.weights).forEach(([m, w]) => { inSession[m] = (inSession[m] || 0) + w * x.sets.length; }));
    Object.entries(inSession).forEach(([m, v]) => {
      sets[m] = (sets[m] || 0) + v;
      (days[m] ||= new Set()).add(r.day);
      perSession[m] = Math.max(perSession[m] || 0, v);
    });
  });
  return { sets, days: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, v.size])), perSession };
}

export function volumeZone(v) {
  if (v < T.weeklySets.mev) return 'low';
  if (v < T.weeklySets.efficient) return 'efficient';
  if (v <= T.weeklySets.standard) return 'standard';
  return 'high';
}

export function volumeReport(rows, today) {
  const week = muscleLoad(rows, addDays(today, -6), today);
  const month = muscleLoad(rows, addDays(today, -27), today);
  const prevMonth = muscleLoad(rows, addDays(today, -34), addDays(today, -7));
  return Object.keys(MUSCLES).map(m => {
    const avg = (month.sets[m] || 0) / 4;
    return {
      muscle: m, ko: MUSCLES[m].ko, group: MUSCLES[m].group,
      week: round(week.sets[m] || 0), avg4w: round(avg), zone: volumeZone(avg),
      freq4w: round((month.days[m] || 0) / 4), maxSession: round(month.perSession[m] || 0),
      prevAvg: round((prevMonth.sets[m] || 0) / 4),
    };
  });
}

// ---------- 2. 종목별 회차 기록과 추세 ----------
export function exposures(rows, exId) {
  const out = [];
  rows.forEach(r => r.exercises.filter(x => x.exId === exId).forEach(x => {
    const best = Math.max(0, ...x.sets.map(setE1rm));
    const rirs = x.sets.map(setRir).filter(v => v != null);
    out.push({
      day: r.day, e1rm: best, topKg: Math.max(0, ...x.sets.map(s => +s.kg || 0)),
      reps: Math.max(0, ...x.sets.map(s => +s.reps || 0)), sets: x.sets.length,
      volume: sum(x.sets, s => (+s.kg || 0) * (+s.reps || 0)), rir: rirs.length ? mean(rirs) : null,
      heavy: x.sets.filter(s => +s.reps > 0 && (+s.reps <= T.strengthHeavyRepsMax)).length,
      setsRaw: x.sets,
    });
  }));
  // 같은 날 두 번 했으면 합친다
  const byDay = new Map();
  out.forEach(e => {
    const p = byDay.get(e.day);
    if (!p) { byDay.set(e.day, e); return; }
    byDay.set(e.day, { ...p, e1rm: Math.max(p.e1rm, e.e1rm), topKg: Math.max(p.topKg, e.topKg), sets: p.sets + e.sets, volume: p.volume + e.volume, heavy: p.heavy + e.heavy, setsRaw: [...p.setsRaw, ...e.setsRaw] });
  });
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * 종목 하나의 추세 판정.
 * status: rising(상승) | flat(유지) | falling(하락) | plateau(정체: 4주+ 기록 갱신 없음) | fatigue(최근 2회 연속 5%+ 하락) | sparse(데이터 부족)
 */
export function exerciseTrend(exps, today) {
  const from = addDays(today, -T.trendWindowDays + 1);
  const win = exps.filter(e => e.day >= from && e.e1rm > 0);
  const base = { n: win.length, last: win[win.length - 1] || null };
  if (win.length < T.trendMinExposures || daysBetween(win[0].day, win[win.length - 1].day) < T.trendMinSpanDays) return { ...base, status: 'sparse' };
  const fit = theilSen(win.map(e => ({ x: daysBetween(from, e.day), y: e.e1rm })));
  const level = median(win.map(e => e.e1rm));
  const pctWeek = fit ? (fit.slope * 7) / level * 100 : 0;
  // 기록 갱신: 이전 모든 회차의 최고보다 1% 넘게 높았던 마지막 날
  let best = 0, lastPrDay = null;
  exps.filter(e => e.e1rm > 0).forEach(e => { if (e.e1rm > best * 1.01) { best = e.e1rm; lastPrDay = e.day; } else best = Math.max(best, e.e1rm); });
  const sincePr = exps.filter(e => e.e1rm > 0 && lastPrDay && e.day > lastPrDay).length;
  const recentBest = Math.max(...win.map(e => e.e1rm));
  const tail = win.slice(-2);
  const dropping = tail.length === 2 && tail.every(e => e.e1rm < recentBest * (1 - T.fatigueDropPct)) && tail[1].e1rm <= tail[0].e1rm * 1.01;
  let status = pctWeek > T.trendFlatPctPerWeek ? 'rising' : pctWeek < -T.trendFlatPctPerWeek ? 'falling' : 'flat';
  if (dropping) status = 'fatigue';
  else if (status !== 'rising' && lastPrDay && daysBetween(lastPrDay, today) >= T.plateauWeeks * 7 && sincePr >= 4) status = 'plateau';
  return { ...base, status, pctWeek: round(pctWeek), level: round(level), best: round(best), lastPrDay, sincePr, fit, from };
}

/** 같은 무게에서 RPE가 오르는가 (최근 3회 중 같은 무게, RIR 기록 있을 때) */
export function effortCreep(exps) {
  const last = exps.slice(-3).filter(e => e.rir != null);
  if (last.length < 2) return null;
  const a = last[0], b = last[last.length - 1];
  if (b.topKg !== a.topKg) return null;
  return round(a.rir - b.rir); // +면 같은 무게가 더 힘들어짐
}

// ---------- 3. 강도·노력 ----------
export function effortReport(rows, from, to) {
  const sets = rows.filter(r => r.day >= from && r.day <= to).flatMap(r => r.exercises.filter(x => HYPERTROPHY_TRACKS.has(x.track)).flatMap(x => x.sets.map(s => ({ s, x }))));
  const rirs = sets.map(({ s }) => setRir(s)).filter(v => v != null);
  const repBuckets = { '1–5': 0, '6–12': 0, '13–20': 0, '21+': 0 };
  sets.forEach(({ s, x }) => {
    if (x.track !== 'wr') return;
    const r = +s.reps;
    repBuckets[r <= 5 ? '1–5' : r <= 12 ? '6–12' : r <= 20 ? '13–20' : '21+']++;
  });
  return {
    sets: sets.length,
    logged: rirs.length,
    coverage: sets.length ? rirs.length / sets.length : 0,
    meanRir: round(mean(rirs)),
    farShare: rirs.length ? rirs.filter(v => v >= 4).length / rirs.length : null,
    failShare: sets.length ? sets.filter(({ s }) => s.kind === 'F' || setRir(s) === 0).length / sets.length : 0,
    dropShare: sets.length ? sets.filter(({ s }) => s.kind === 'D').length / sets.length : 0,
    repBuckets,
  };
}

// ---------- 4. 휴식 (세트 완료 시각 doneAt 간격) ----------
export function restReport(rows, from, to) {
  const out = { compound: [], isolation: [], repDrop: [] };
  rows.filter(r => r.day >= from && r.day <= to).forEach(r => r.exercises.forEach(x => {
    if (x.we.ss) return; // 슈퍼세트는 의도적으로 쉬지 않는다
    const sets = x.sets.filter(s => +s.doneAt > 0).sort((a, b) => a.doneAt - b.doneAt);
    for (let i = 1; i < sets.length; i++) {
      const gap = (sets[i].doneAt - sets[i - 1].doneAt) / 1000;
      const work = sets[i].sec > 0 ? +sets[i].sec : Math.min(60, (+sets[i].reps || 0) * 3);
      const rest = gap - work;
      if (rest >= 10 && rest <= 900) (x.compound ? out.compound : out.isolation).push(rest);
    }
    // 같은 무게로 3세트 이상 했을 때 첫 세트 대비 마지막 세트 반복 감소율
    if (x.track === 'wr') {
      const n = x.sets.filter(s => s.kind !== 'D');
      if (n.length >= 3 && n.every(s => +s.kg === +n[0].kg) && +n[0].reps > 0) out.repDrop.push(1 - (+n[n.length - 1].reps) / (+n[0].reps));
    }
  }));
  return {
    compound: round(median(out.compound), 0), isolation: round(median(out.isolation), 0),
    nCompound: out.compound.length, nIsolation: out.isolation.length,
    repDrop: round(median(out.repDrop), 2), nRepDrop: out.repDrop.length,
  };
}

// ---------- 5. 꾸준함·공백 ----------
export function consistencyReport(rows, today, weeklyGoal = 3, weeks = 8) {
  const days = new Set(rows.map(r => r.day));
  const sorted = [...days].sort();
  const ends = Array.from({ length: weeks }, (_, i) => addDays(today, -7 * i)).reverse();
  const perWeek = ends.map(to => { const from = addDays(to, -6); return [...days].filter(d => d >= from && d <= to).length; });
  // 첫 운동보다 앞선 주는 평균·달성률에서 뺀다 (쓰기 시작한 지 얼마 안 된 사람의 평균이 0으로 깎이지 않게)
  const active = Math.max(1, ends.filter(to => sorted[0] && to >= sorted[0]).length);
  const live = perWeek.slice(-active);
  let streak = 0;
  for (let i = perWeek.length - 1; i >= 0 && perWeek[i] >= weeklyGoal; i--) streak++;
  let longestGap = 0;
  for (let i = 1; i < sorted.length; i++) longestGap = Math.max(longestGap, daysBetween(sorted[i - 1], sorted[i]) - 1);
  return {
    perWeek, weeks: active, avg: round(mean(live)), goal: weeklyGoal, metRate: round(live.filter(n => n >= weeklyGoal).length / active, 2),
    streak, longestGap, daysSinceLast: sorted.length ? daysBetween(sorted[sorted.length - 1], today) : null,
    firstDay: sorted[0] || null, trainingDays: sorted.length,
  };
}

// ---------- 6. 신체 변화 ----------
export function bodyReport(body, today, days = 35) {
  const from = addDays(today, -days + 1);
  const pts = (body || []).filter(b => b.weight > 0 && b.date >= from && b.date <= today).map(b => ({ x: daysBetween(from, b.date), y: +b.weight }));
  if (pts.length < 3 || pts[pts.length - 1].x - pts[0].x < 14) return { n: pts.length, status: 'sparse' };
  const fit = theilSen(pts);
  const level = median(pts.map(p => p.y));
  const pctWeek = fit.slope * 7 / level * 100;
  return { n: pts.length, level: round(level), pctWeek: round(pctWeek, 2), kgWeek: round(fit.slope * 7, 2), status: 'ok' };
}

// ---------- 7. 종목 구성 ----------
export function varietyReport(rows, today, days = 56) {
  const from = addDays(today, -days + 1);
  const win = rows.filter(r => r.day >= from);
  const count = new Map();
  win.forEach(r => new Set(r.exercises.filter(x => HYPERTROPHY_TRACKS.has(x.track)).map(x => x.exId)).forEach(id => count.set(id, (count.get(id) || 0) + 1)));
  const all = [...count.values()];
  const perMuscle = {};
  win.forEach(r => r.exercises.forEach(x => Object.entries(x.weights).forEach(([m, w]) => { if (w === 1) (perMuscle[m] ||= new Set()).add(x.exId); })));
  const sets = win.flatMap(r => r.exercises.filter(x => HYPERTROPHY_TRACKS.has(x.track)));
  const compoundSets = sum(sets.filter(x => x.compound), x => x.sets.length);
  return {
    sessions: win.length, exercises: all.length,
    onceShare: all.length ? all.filter(n => n === 1).length / all.length : 0,
    perMuscle: Object.fromEntries(Object.entries(perMuscle).map(([m, s]) => [m, s.size])),
    compoundShare: sum(sets, x => x.sets.length) ? compoundSets / sum(sets, x => x.sets.length) : null,
  };
}

// ---------- 8. 개인 목표 (프로필 문구 "벤치프레스 100kg") ----------
export function parseGoal(text, names) {
  const m = /(\d+(?:\.\d+)?)\s*(kg|킬로)/i.exec(text || '');
  if (!m) return null;
  const hit = names.filter(n => text.replace(/\s/g, '').includes(n.name.replace(/\s/g, ''))).sort((a, b) => b.name.length - a.name.length)[0];
  return hit ? { exId: hit.exId, name: hit.name, target: +m[1] } : null;
}

export function goalProjection(goal, trend, today) {
  if (!goal || !trend || trend.status === 'sparse' || !trend.fit) return null;
  const cur = trend.best;
  if (cur >= goal.target) return { ...goal, reached: true, current: cur };
  const perDay = trend.fit.slope;
  if (!(perDay > 0)) return { ...goal, current: cur, eta: null };
  const daysLeft = Math.ceil((goal.target - cur) / perDay);
  return { ...goal, current: cur, eta: addDays(today, daysLeft), weeks: round(daysLeft / 7, 0), optimistic: true };
}

// ---------- 결론 만들기 ----------
const F = (id, area, level, title, body, sources = [], extra = {}) => ({ id, area, level, title, body, sources, ...extra });
const pct = v => `${Math.round(v * 100)}%`;
/** 받침에 맞는 조사: josa('가슴', '은', '는') → '가슴은' */
export function josa(word, withBatchim, without) {
  const ch = String(word).trim().slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  const has = code >= 0 && code <= 11171 ? code % 28 !== 0 : /[0-9lmnr]$/i.test(ch) && !/[2459]$/.test(ch);
  return `${word}${has ? withBatchim : without}`;
}
const names = (list, max = 3) => (list.length > max ? `${list.slice(0, max).join('·')} 외 ${list.length - max}개` : list.join('·'));
const MINOR = ['forearms', 'calves', 'abs'];

/**
 * 전체 분석. st = { sessions, body, settings, profile }. today = 'YYYY-MM-DD'.
 * 돌려주는 값: { ready, stats: {…지표}, findings: [{ id, area, level(good|info|warn), title, body, sources }], actions: [상위 3개] }
 */
export function analyze(st, { today, exLookup = () => null } = {}) {
  const rows = flatten(st.sessions, exLookup);
  const goal = st.settings?.weeklyGoal || 3;
  const findings = [];
  const cons = consistencyReport(rows, today, goal);
  if (rows.length < 3) {
    return {
      ready: false, rows: rows.length, stats: { consistency: cons },
      findings: [F('collecting', '준비', 'info', '기록을 모으는 중이에요', `완료한 운동이 ${rows.length}회예요. 3회부터 부위별 볼륨, 2주·4회부터 종목별 성장 추세, 4주부터 정체·피로 판정이 열립니다.`)],
      actions: [],
    };
  }

  // 쉬는 중이면 쉬기 전 마지막 운동일 기준으로 본다 (빈 기간이 "세트 부족"으로 잘못 읽히지 않게)
  const onBreak = cons.daysSinceLast != null && cons.daysSinceLast >= T.breakInfoDays;
  const asOf = onBreak ? rows[rows.length - 1].day : today;
  const pre = onBreak ? '쉬기 전 기준 — ' : '';

  // 1) 근육별 볼륨
  const vol = volumeReport(rows, asOf);
  const trained = vol.filter(v => v.avg4w > 0);
  const low = trained.filter(v => v.zone === 'low' && !MINOR.includes(v.muscle));
  const lowMinor = trained.filter(v => v.zone === 'low' && MINOR.includes(v.muscle));
  const high = vol.filter(v => v.zone === 'high');
  const untouched = vol.filter(v => v.avg4w === 0 && !['forearms', 'calves'].includes(v.muscle));
  if (low.length) findings.push(F('vol-low', '볼륨', 'warn', `${pre}${low.map(v => v.ko).join('·')} 주간 세트가 적어요`, `최근 4주 평균 ${low.map(v => `${v.ko} ${v.avg4w}세트`).join(', ')}. 근육이 자라는 데 필요한 최소량(주 약 ${T.weeklySets.mev}세트) 근처이거나 아래예요. 주 ${T.weeklySets.efficient}세트까지는 세트를 늘릴수록 효과가 가장 효율적으로 늘어나는 구간입니다.`, ['pelland2024', 'schoenfeld2017vol'], { weight: 3 }));
  if (lowMinor.length) findings.push(F('vol-low-minor', '볼륨', 'info', `${josa(lowMinor.map(v => v.ko).join('·'), '은', '는')} 다른 운동의 보조로만 조금 쓰여요`, `최근 4주 평균 ${lowMinor.map(v => `${v.ko} ${v.avg4w}세트`).join(', ')}. 키우고 싶은 부위라면 직접 운동을 주 4세트 이상 넣어 보세요.`, ['pelland2024'], { weight: 0 }));
  if (untouched.length && rows.length >= 6) findings.push(F('vol-none', '볼륨', 'info', `${pre}최근 4주 동안 ${josa(untouched.map(v => v.ko).join('·'), '은', '는')} 직접 운동한 기록이 없어요`, '보조근으로도 세트가 잡히지 않았어요. 목표에 필요한 부위라면 주 4세트부터 시작해 보세요.', ['pelland2024'], { weight: 1 }));
  const good = trained.filter(v => v.zone === 'standard');
  if (good.length) findings.push(F('vol-good', '볼륨', 'good', `${josa(good.map(v => v.ko).join('·'), '은', '는')} 권장 범위(주 10–20세트)예요`, '근비대 연구에서 대부분의 효과가 나오는 범위입니다. 지금처럼 유지하면서 무게나 반복을 조금씩 올리는 데 집중하세요.', ['schoenfeld2017vol', 'bazvalle2022'], { weight: 0 }));
  if (high.length) findings.push(F('vol-high', '볼륨', 'info', `${josa(high.map(v => v.ko).join('·'), '은', '는')} 주 20세트가 넘어요`, `세트당 추가 효과가 줄어드는 구간이에요(수확체감). 그 부위가 계속 자란다면 문제는 없고, 회복이 안 되거나 기록이 떨어지면 먼저 줄일 후보입니다.`, ['pelland2024', 'bazvalle2022'], { weight: 1 }));
  const crowded = vol.filter(v => v.maxSession > T.sessionSetsCap);
  if (crowded.length) findings.push(F('vol-session', '볼륨', 'info', `${josa(crowded.map(v => v.ko).join('·'), '을', '를')} 한 번에 몰아서 해요`, `한 세션에 ${crowded.map(v => `${v.ko} ${v.maxSession}세트`).join(', ')}. 한 세션 한 부위 약 ${T.sessionSetsCap}세트를 넘으면 추가 효과가 거의 늘지 않는다는 분석이 있어요. 같은 세트를 이틀에 나누면 같은 시간에 효과가 더 날 가능성이 큽니다.`, ['remmert2025', 'pelland2024'], { weight: 2 }));
  const oncePerWeek = trained.filter(v => v.freq4w > 0 && v.freq4w < 1.5 && v.avg4w >= 10);
  if (oncePerWeek.length) findings.push(F('freq-1x', '빈도', 'info', `${josa(oncePerWeek.map(v => v.ko).join('·'), '은', '는')} 주 1회에 몰려 있어요`, '총 세트가 같으면 빈도 자체의 근비대 효과는 작지만, 주 2회로 나누면 세션당 세트가 줄어 질 높은 세트를 하기 쉬워요. 근력(1RM)은 빈도가 늘수록 더 오르는 경향이 있습니다.', ['schoenfeld2016freq', 'pelland2024'], { weight: 1 }));

  // 2) 종목별 추세
  const exIds = [...new Set(rows.flatMap(r => r.exercises.filter(x => x.track === 'wr').map(x => x.exId)))];
  const lifts = exIds.map(id => {
    const exps = exposures(rows, id);
    const name = rows.flatMap(r => r.exercises).find(x => x.exId === id)?.name || id;
    return { exId: id, name, exps, trend: exerciseTrend(exps, asOf), creep: effortCreep(exps) };
  }).filter(l => l.exps.length);
  const tracked = lifts.filter(l => l.trend.status !== 'sparse');
  const rising = tracked.filter(l => l.trend.status === 'rising');
  const plateau = tracked.filter(l => l.trend.status === 'plateau' || (l.trend.status === 'flat' && l.trend.sincePr >= 4));
  const fatigue = tracked.filter(l => l.trend.status === 'fatigue' || l.trend.status === 'falling');
  const firstDay = cons.firstDay;
  const ageDays = firstDay ? daysBetween(firstDay, today) : 0;
  if (rising.length) findings.push(F('trend-up', '성장', 'good', `${pre}${rising.length}개 종목이 오르고 있어요`, rising.sort((a, b) => b.trend.pctWeek - a.trend.pctWeek).slice(0, 4).map(l => `${l.name} 추정 1RM ${l.trend.level}kg, 주 +${l.trend.pctWeek}%`).join(' · ') + `. 처음 1년은 근력이 빠르게 오르고 1–2년 사이 속도가 줄어드는 게 보통이에요.`, ['steele2022', 'epley'], { weight: 0 }));
  if (plateau.length) {
    const tips = plateau.slice(0, 3).map(l => {
      const ms = Object.entries(rows.flatMap(r => r.exercises).find(x => x.exId === l.exId)?.weights || {}).filter(([, w]) => w === 1).map(([m]) => m);
      const v = vol.filter(x => ms.includes(x.muscle));
      const lowVol = v.some(x => x.avg4w < T.weeklySets.efficient);
      const farRir = l.exps.slice(-4).every(e => e.rir != null && e.rir >= 3);
      const why = lowVol ? `주동근 주간 세트가 ${T.weeklySets.efficient}세트 미만 → 세트 1–2개 추가` : farRir ? '남은 반복(RIR)이 3 이상 → 마지막 세트를 실패 1–2회 전까지' : '같은 무게로 반복을 1–2회 늘리거나(반복 진행), 반복 범위를 바꿔 보기';
      return `${l.name}(마지막 갱신 ${l.trend.lastPrDay}, 그 뒤 ${l.trend.sincePr}회): ${why}`;
    });
    const tired = fatigue.length >= 2;
    findings.push(F('trend-plateau', '성장', 'warn', `${pre}${names(plateau.map(l => l.name))} 기록이 ${T.plateauWeeks}주 넘게 멈췄어요`, (tired ? '여러 종목이 함께 떨어지고 있어 먼저 디로드로 회복한 뒤 아래를 시도하세요. ' : '') + tips.join(' / ') + '. 무게를 올리든 반복을 늘리든 근비대 효과는 비슷하다는 연구가 있어 둘 다 진행 방법이 됩니다.', ['plotkin2022', 'pelland2024', 'robinson2024'], { weight: 3 }));
  }
  if (onBreak) { /* 쉬는 중에는 피로 판정을 하지 않는다 */ } else if (fatigue.length >= 2 || (fatigue.length === 1 && fatigue[0].creep >= 1)) {
    findings.push(F('fatigue', '회복', 'warn', `${names(fatigue.map(l => l.name))} 기록이 최근 떨어졌어요 — 회복 신호`, `최근 2회가 최근 최고보다 ${Math.round(T.fatigueDropPct * 100)}% 넘게 낮아요. 여러 종목이 함께 떨어지면 누적 피로일 가능성이 커요. 1주 정도 세트 수를 절반으로 줄이고 무게는 유지하는 디로드를 고려해 보세요.`, ['bell2023'], { weight: 4 }));
  } else if (fatigue.length === 1) {
    findings.push(F('dip', '회복', 'info', `${fatigue[0].name} 기록이 잠깐 내려갔어요`, '한 종목만 1–2회 떨어지는 건 컨디션·수면 영향일 수 있어 다음 1–2회를 지켜봅니다.', ['bell2023'], { weight: 1 }));
  }
  const creepers = lifts.filter(l => l.creep >= 1.5);
  if (creepers.length) findings.push(F('rpe-creep', '회복', 'info', `${creepers.map(l => l.name).join('·')}: 같은 무게가 더 힘들어졌어요`, '같은 무게에서 RPE가 1.5 이상 올랐어요. 피로가 쌓이는 초기 신호일 수 있어요.', ['bell2023', 'halperin2022'], { weight: 2 }));

  // 3) 노력·강도
  const eff = effortReport(rows, addDays(asOf, -27), asOf);
  if (eff.sets >= 20 && eff.coverage < 0.2) findings.push(F('rir-log', '강도', 'info', 'RPE·RIR을 거의 적지 않았어요', `최근 4주 본 세트 ${eff.sets}개 중 ${pct(eff.coverage)}만 강도가 적혀 있어요. 종목마다 마지막 세트 하나만 RIR을 적어도 정체·피로를 훨씬 정확히 가려낼 수 있어요. (실패 세트 F는 자동으로 RIR 0으로 봅니다.)`, ['robinson2024', 'halperin2022'], { weight: 1 }));
  if (eff.logged >= 15 && eff.farShare > 0.5) findings.push(F('rir-far', '강도', 'warn', '세트를 실패에서 멀리 끝내는 편이에요', `강도를 적은 세트의 ${pct(eff.farShare)}가 RIR 4 이상이에요(평균 RIR ${eff.meanRir}). 실패에 가까울수록 근비대가 커지는 경향이 있고, 사람들은 남은 반복을 실제보다 약 1회 적게 말하는 편이에요. 근비대가 목표라면 RIR 0–3을 권합니다.`, ['robinson2024', 'halperin2022'], { weight: 3 }));
  if (eff.sets >= 20 && eff.failShare > 0.5) findings.push(F('fail-much', '강도', 'info', '세트 절반 넘게 실패까지 해요', `최근 4주 본 세트의 ${pct(eff.failShare)}가 실패(F 또는 RIR 0). 볼륨이 같으면 실패 직전에 멈춰도 근비대 차이는 작고, 실패는 피로가 커요. 무거운 복합 운동은 RIR 1–2, 고립 운동 마지막 세트만 실패를 권합니다.`, ['refalo2023', 'robinson2024'], { weight: 2 }));
  const wrSets = sum(Object.values(eff.repBuckets));
  if (wrSets >= 20) {
    const heavyShare = eff.repBuckets['1–5'] / wrSets;
    findings.push(F('rep-range', '강도', 'info', `반복 범위: 1–5회 ${pct(heavyShare)}, 6–12회 ${pct(eff.repBuckets['6–12'] / wrSets)}, 13회 이상 ${pct((eff.repBuckets['13–20'] + eff.repBuckets['21+']) / wrSets)}`, '근비대는 실패 근처까지 하면 넓은 반복 범위에서 비슷하게 일어나요. 1RM 근력을 올리려면 6회 이하 무거운 세트가 주마다 조금은 있어야 유리합니다.', ['schoenfeld2017load', 'remmert2025'], { weight: 0 }));
  }

  // 4) 휴식
  const rest = restReport(rows, addDays(asOf, -27), asOf);
  if (rest.nCompound >= 8 && rest.compound < T.restCompoundMin) findings.push(F('rest-short-c', '휴식', 'warn', `복합 운동 휴식이 짧아요 (중앙값 ${rest.compound}초)`, `스쿼트·벤치 같은 복합 운동은 2–3분 쉬면 다음 세트 반복이 유지돼 근력·근비대에 유리하다는 결과가 있어요. ${rest.repDrop >= 0.1 ? `지금 같은 무게 세트의 반복이 첫 세트보다 평균 ${pct(rest.repDrop)} 줄어요.` : ''}`, ['schoenfeld2016rest', 'singer2024'], { weight: 2 }));
  if (rest.nIsolation >= 8 && rest.isolation < T.restIsolationMin) findings.push(F('rest-short-i', '휴식', 'info', `고립 운동 휴식이 1분 미만이에요 (중앙값 ${rest.isolation}초)`, '60초보다 길게 쉬면 근비대에 약간 유리하고, 90초를 넘으면 추가 이득은 뚜렷하지 않아요.', ['singer2024'], { weight: 1 }));
  if (rest.nCompound >= 8 && rest.compound >= T.restCompoundMin && rest.compound <= T.restLongMax) findings.push(F('rest-ok', '휴식', 'good', `휴식 시간이 적절해요 (복합 ${rest.compound}초${rest.isolation ? `, 고립 ${rest.isolation}초` : ''})`, '세트 완료 시각 사이 간격에서 세트 수행 시간을 빼 계산했어요.', ['singer2024', 'schoenfeld2016rest'], { weight: 0 }));

  // 5) 꾸준함·공백
  if (cons.daysSinceLast != null && cons.daysSinceLast >= T.breakReturnDays) findings.push(F('break-long', '꾸준함', 'warn', `${cons.daysSinceLast}일째 쉬고 있어요`, '3주 안팎의 휴식은 근력에 거의 영향이 없고, 근력은 몇 달 동안도 상당 부분 남아요. 복귀 첫 주는 평소 세트의 절반, 무게는 평소의 80–90%로 시작하면 근육통 없이 빨리 돌아옵니다.', ['encarnacao2022', 'spiering2021'], { weight: 4 }));
  else if (cons.daysSinceLast != null && cons.daysSinceLast >= T.breakInfoDays) findings.push(F('break', '꾸준함', 'info', `${cons.daysSinceLast}일 동안 운동 기록이 없어요`, '바쁠 때는 주 1회, 운동당 1세트라도 평소 무게로 하면 근력과 근육량을 유지할 수 있어요.', ['spiering2021'], { weight: 2 }));
  if (cons.streak >= 3) findings.push(F('streak', '꾸준함', 'good', `${cons.streak}주 연속 주간 목표(${goal}일) 달성`, `최근 ${cons.weeks}주 평균 주 ${cons.avg}일 운동했어요. 장기 결과를 가장 크게 좌우하는 건 꾸준함입니다.`, ['steele2022'], { weight: 0 }));
  else if (cons.metRate < 0.5 && rows.length >= 8 && cons.weeks >= 3) findings.push(F('goal-miss', '꾸준함', 'info', `최근 ${cons.weeks}주 중 ${Math.round(cons.metRate * cons.weeks)}주만 목표(${goal}일)를 채웠어요`, `평균 주 ${cons.avg}일. 목표를 지키기 어렵다면 목표 일수를 줄이고, 그 대신 한 번에 하는 부위 세트를 늘려 주간 볼륨을 맞추는 방법도 있어요(빈도보다 총 세트가 근비대에 더 중요).`, ['pelland2024', 'schoenfeld2016freq'], { weight: 1 }));
  const totalNow = sum(vol, v => v.week);
  const totalPrev = sum(vol, v => v.prevAvg);
  if (totalPrev > 10 && totalNow > totalPrev * T.spikeRatio) findings.push(F('spike', '회복', 'info', `이번 주 세트가 평소의 ${round(totalNow / totalPrev)}배예요`, '갑자기 늘린 주에는 근육통·수면을 살펴보세요. (부하 비율로 부상 위험을 점수 매기는 방식은 근거가 약해 쓰지 않아요.)', ['impellizzeri2020'], { weight: 1 }));

  // 6) 체중
  const bodyR = bodyReport(st.body, today);
  if (bodyR.status === 'ok') {
    const p = bodyR.pctWeek;
    const strengthUp = rising.length > fatigue.length + plateau.length;
    let title, body, level = 'info';
    if (p > T.bulkRate[1]) { title = `체중이 빠르게 늘고 있어요 (주 +${p}%)`; body = `증량기 권장 속도는 주 0.25–0.5%예요. 이보다 빠르면 늘어나는 양 중 지방 비율이 커질 가능성이 높아요.${strengthUp ? '' : ' 근력도 크게 오르지 않고 있어요.'}`; level = 'warn'; }
    else if (p >= T.bulkRate[0]) { title = `증량 속도가 권장 범위예요 (주 +${p}%)`; body = '주 0.25–0.5% 범위입니다.'; level = 'good'; }
    else if (p > -T.cutRate[0]) { title = `체중이 거의 그대로예요 (주 ${p > 0 ? '+' : ''}${p}%)`; body = strengthUp ? '체중은 그대로인데 근력이 오르고 있어 체성분이 좋아지는 중일 가능성이 있어요.' : '유지기라면 좋고, 증량이 목표라면 섭취를 조금 늘려 주 0.25–0.5%를 목표로 해 보세요.'; }
    else if (p >= -T.cutRate[1]) { title = `감량 속도가 권장 범위예요 (주 ${p}%)`; body = `주 0.5–1% 감량은 근육 보존에 유리한 속도예요.${strengthUp ? ' 감량 중에도 근력이 오르고 있어요.' : ''}`; level = 'good'; }
    else { title = `체중이 빠르게 줄고 있어요 (주 ${p}%)`; body = '주 1%보다 빠른 감량은 근육 손실 위험이 커요. 단백질(체중 1kg당 1.6–2.2g)과 운동 강도 유지를 챙기세요.'; level = 'warn'; }
    findings.push(F('body', '체중', level, title, body, ['iraki2019', 'helms2014'], { weight: level === 'warn' ? 3 : 0 }));
  } else if (rows.length >= 8 && (st.body || []).filter(b => b.weight > 0).length < 2) {
    findings.push(F('body-log', '체중', 'info', '체중 기록이 없어요', '주 2–3회 아침 체중만 적어도 증량·감량 속도와 상대 근력(1RM ÷ 체중)을 계산할 수 있어요.', ['iraki2019'], { weight: 0 }));
  }

  // 7) 종목 구성
  const variety = varietyReport(rows, asOf);
  if (variety.sessions >= 8 && variety.exercises >= 8 && variety.onceShare > T.randomVarietyShare) findings.push(F('variety-random', '종목', 'info', '종목을 자주 바꿔요', `최근 8주 종목의 ${pct(variety.onceShare)}가 한 번만 등장했어요. 너무 잦은 무작위 교체는 진행(무게·반복 올리기)을 확인하기 어렵게 해요. 부위마다 핵심 종목 1–2개는 고정하고 나머지만 바꾸길 권합니다.`, ['kassiano2022'], { weight: 1 }));
  const narrow = Object.entries(variety.perMuscle).filter(([m, n]) => n === 1 && vol.find(v => v.muscle === m)?.avg4w >= 6 && ['chest', 'back', 'quads', 'hams', 'sideDelt'].includes(m)).map(([m]) => MUSCLES[m].ko);
  if (narrow.length && ageDays >= 56) findings.push(F('variety-narrow', '종목', 'info', `${josa(narrow.join('·'), '은', '는')} 한 종목만 해요`, '같은 근육도 각도·자세에 따라 부위별로 자라는 정도가 달라요. 다른 각도의 종목을 하나 더하면 고르게 성장하는 데 도움이 됩니다.', ['kassiano2022'], { weight: 1 }));

  // 8) 개인 목표
  const goalP = parseGoal(st.profile?.goal, lifts.map(l => ({ exId: l.exId, name: l.name })));
  const goalLift = goalP && lifts.find(l => l.exId === goalP.exId);
  const proj = goalP && goalLift ? goalProjection(goalP, goalLift.trend, today) : null;
  if (proj?.reached) findings.push(F('goal', '목표', 'good', `목표 ${proj.name} ${proj.target}kg 달성 (추정 1RM ${proj.current}kg)`, '추정 1RM 기준이에요. 실제 1RM 시도는 컨디션 좋은 날 웜업을 충분히 한 뒤에 해 보세요.', ['epley'], { weight: 0 }));
  else if (proj?.eta) findings.push(F('goal', '목표', 'info', `목표 ${proj.name} ${proj.target}kg — 지금 속도면 약 ${proj.weeks}주 뒤 (${proj.eta})`, `현재 추정 1RM ${proj.current}kg. 근력 증가는 시간이 갈수록 느려지는 게 보통이라 실제로는 더 걸릴 수 있어요. 이 종목은 주 2회 이상, 6회 이하 무거운 세트를 포함하면 1RM이 더 잘 올라요.`, ['steele2022', 'pelland2024', 'schoenfeld2017load'], { weight: 1 }));
  else if (proj && !proj.eta) findings.push(F('goal', '목표', 'warn', `목표 ${proj.name} ${proj.target}kg — 최근 추세로는 다가가지 못하고 있어요`, `현재 추정 1RM ${proj.current}kg. 이 종목을 주 2회 이상, 6회 이하 무거운 세트를 1–2개씩 넣고 무게 올리기 방식으로 진행해 보세요.`, ['pelland2024', 'schoenfeld2017load', 'plotkin2022'], { weight: 3 }));

  const order = { warn: 0, info: 1, good: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level] || (b.weight || 0) - (a.weight || 0));
  const actions = findings.filter(f => f.level !== 'good' && (f.weight || 0) >= 2).slice(0, 3);
  return {
    ready: true,
    stats: { consistency: cons, volume: vol, lifts: lifts.map(({ exps, ...l }) => ({ ...l, exposures: exps.length })), effort: eff, rest, body: bodyR, variety, goal: proj, trainingAgeDays: ageDays },
    findings, actions,
  };
}

export { SOURCES };
