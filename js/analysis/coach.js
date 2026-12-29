// 만능 트레이너 — 분석 엔진(insights.js) 위에서 「그래서 오늘 뭘 하면 되나」를 정한다.
// 화면·저장소와 무관한 순수 함수. 같은 기록이면 늘 같은 답을 준다(인터넷·AI 없이 동작).
//
//  verdict  오늘 할지 쉴지, 어떤 날인지 + 트레이너의 말
//  plan     오늘 운동: 종목·세트·무게·횟수와 이유 (이중 진행: 횟수를 채우면 무게를 올린다)
//  grades   종합 평가 6칸 · targets 종목별 다음 목표 · roadmap 앞으로 4주 · qa 자주 묻는 질문
//  fixes    개선 과제: 무엇을 왜 어떻게 고칠지 + 2주 전과 비교한 정도 · wins 그사이 나아진 것
//  reviewSession  방금 끝낸 운동을 지난번·목표와 견준 한마디
//
// 연구 기준값은 evidence.js 를 쓴다. 여기 있는 COACH 값은 현장에서 흔히 쓰는 운영 규칙이라 근거 논문을 붙이지 않는다.

import { pickQuote } from '../data/coachQuotes.js';
import { tipOf, formTip, goalWhy, PART } from '../data/coachTips.js';
import { analyze, flatten, exposures, muscleLoad, restReport, effortReport, median, josa } from './insights.js';
import { MUSCLES, HYPERTROPHY_TRACKS } from './muscles.js';
import { T } from './evidence.js';
import { sessionDay, doneSessions, repsForWeight } from '../workout/calc.js';
import { addDays, daysBetween, parseKey } from '../utils/date.js';

/** 화면과 인사말에 쓰는 트레이너 이름 (사용자가 정함) */
export const TRAINER = '이상용';

export const GOALS = {
  muscle: { ko: '근육 키우기', target: 10 },
  strength: { ko: '힘 키우기', target: 8 },
  lean: { ko: '살 빼기', target: 8 },
  health: { ko: '건강·체력', target: 6 },
};
export const MODES = { normal: '평소대로', short: '30분만', tired: '오늘 피곤해요' };
export const PAINS = { shoulder: '어깨', back: '허리', knee: '무릎', elbow: '팔꿈치·손목' };

const COACH = {
  restDays: 2, // 같은 큰 근육은 하루 이상 비우고 다시
  streakRest: 4, // 이만큼 연속으로 했으면 하루 쉬기 권함
  resetPct: 0.1, // 정체 때 낮추는 폭
  returnPct: 0.15, // 3주 넘게 쉰 뒤 첫 운동에서 낮추는 폭
  hardWeeks: 6, // 이만큼 쉬지 않고 이어 왔으면 회복 주를 계획에 넣는다 (Bell 2023: 보통 4–6주마다)
  bigJump: 0.1, // 한 칸 올리는 게 10%를 넘으면 횟수를 더 채운 뒤 올린다
  recentDays: 84, // 「평소 하는 종목」으로 보는 기간
  maxItems: 5, // 한 화면에 들어오는 만큼
};
const LB = 0.45359237;
const BIG = ['chest', 'back', 'quads', 'hams', 'sideDelt'];
const ko = m => MUSCLES[m].ko;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = v => Math.round(v * 10) / 10;

// ---------- 하루 구성 ----------
// 칸: [근육, 'c' 복합 | 'i' 고립 | 'x' 아무거나]
const DAYS = {
  full: { name: '전신', big: ['quads', 'chest', 'back'], slots: [['quads', 'c'], ['chest', 'c'], ['back', 'c'], ['hams', 'x'], ['sideDelt', 'i'], ['biceps', 'x']] },
  push: { name: '가슴·어깨·삼두', big: ['chest', 'sideDelt'], slots: [['chest', 'c'], ['chest', 'c'], ['frontDelt', 'c'], ['sideDelt', 'i'], ['triceps', 'x']] },
  pull: { name: '등·이두', big: ['back'], slots: [['back', 'c'], ['back', 'c'], ['back', 'x'], ['rearDelt', 'x'], ['biceps', 'x']] },
  legs: { name: '하체', big: ['quads', 'hams'], slots: [['quads', 'c'], ['hams', 'c'], ['quads', 'i'], ['hams', 'i'], ['calves', 'x']] },
  chest: { name: '가슴·삼두', big: ['chest'], slots: [['chest', 'c'], ['chest', 'c'], ['chest', 'i'], ['triceps', 'x'], ['triceps', 'x']] },
  shoulder: { name: '어깨·복근', big: ['sideDelt'], slots: [['frontDelt', 'c'], ['sideDelt', 'i'], ['rearDelt', 'x'], ['sideDelt', 'i'], ['abs', 'x']] },
};
const SPLITS = { full: ['full', 'legs', 'push', 'pull'], ppl: ['push', 'pull', 'legs'], four: ['chest', 'pull', 'legs', 'shoulder'] };

// 그 근육을 한 기록이 없을 때 처음 권하는 종목 (자세가 안정적인 것부터)
const DEFAULTS = {
  chest: ['chest-press-machine', 'incline-db-press', 'bench-press', 'cable-fly', 'pec-deck'],
  back: ['lat-pulldown', 'seated-row', 'machine-row', 'straight-arm-pulldown'],
  frontDelt: ['db-shoulder-press', 'shoulder-press-machine'],
  sideDelt: ['lateral-raise', 'cable-lateral-raise', 'machine-lateral-raise'],
  rearDelt: ['reverse-pec-deck', 'face-pull'],
  quads: ['leg-press', 'hack-squat', 'squat', 'leg-extension'],
  hams: ['romanian-deadlift', 'seated-leg-curl', 'leg-curl'],
  calves: ['calf-raise', 'seated-calf-raise'],
  biceps: ['db-curl', 'cable-curl', 'preacher-curl'],
  triceps: ['triceps-pushdown', 'rope-pushdown', 'overhead-cable-ext'],
  abs: ['cable-crunch', 'crunch', 'crunch-machine'],
};

// ---------- 아픈 곳: 그 관절에 부담이 큰 종목은 뺀다 ----------
const PAIN_RULES = {
  shoulder: (id, w) => ['chest', 'frontDelt', 'sideDelt', 'rearDelt'].some(m => w[m] === 1) || /dip|overhead|pull-up|chin-up|pulldown|pullover|push-up|snatch|jm-press|close-grip-bench/.test(id),
  back: (id, w) => /deadlift|good-morning|barbell-row|pendlay|t-bar|rack-pull|back-extension|swing|clean|thruster|overhead-press|push-press|viking-press|meadows|superman|ab-wheel|russian/.test(id) || /^(squat|front-squat|smith-squat|goblet-squat)$/.test(id),
  knee: (id, w) => w.quads === 1 || /lunge|squat|step-up|jump/.test(id),
  elbow: (id, w) => ['biceps', 'triceps', 'forearms'].some(m => w[m] === 1) || /pull-up|chin-up|dip|hang/.test(id),
};
export const painBlocks = (id, weights, pain = []) => pain.some(p => PAIN_RULES[p]?.(id, weights));

// ---------- 무게 한 칸 ----------
/** 이 종목에서 한 번에 올리는 무게(kg) — 기록 화면의 −/+ 와 같은 기준 */
export function stepKg(ex, settings = {}) {
  const u = settings.exUnit?.[ex?.id] || settings.unit || 'kg';
  if (u !== (settings.unit || 'kg')) return u === 'lb' ? 5 * LB : 2.5;
  const v = +settings.equipmentSteps?.[ex?.equip] || +settings.weightStep || 2.5;
  return u === 'lb' ? v * LB : v;
}

/** 목표 횟수 범위: 힘이 목표면 바벨 복합 운동은 3–6회, 나머지는 평소 하던 범위를 존중한다 */
export function repRange(goal, x, exps) {
  if (goal === 'strength' && x.compound && ['바벨', '스미스 머신'].includes(x.ex?.equip)) return [3, 6];
  const recent = exps.slice(-4).flatMap(e => mainSets(e).map(s => +s.reps));
  const med = median(recent);
  if (med == null) return x.compound ? (goal === 'health' ? [8, 12] : [6, 10]) : [10, 15];
  if (med <= 5) return [3, 6];
  if (med <= 8) return [6, 10];
  if (med <= 12) return [8, 12];
  return [12, 20];
}

/** 그날의 본 세트 중 무거운 쪽(최고 무게의 90% 이상)만 — 올려 가며 한 준비 세트에 속지 않게 */
function mainSets(e) {
  const sets = e.setsRaw.filter(s => s.kind !== 'D' && +s.reps > 0);
  const top = Math.max(0, ...sets.map(s => +s.kg || 0));
  return top > 0 ? sets.filter(s => (+s.kg || 0) >= top * 0.9) : sets;
}

/**
 * 종목 하나의 다음 처방. x = { exId, name, ex, track, compound }
 * mode: normal | tired | deload | return | ease | comeback
 * 돌려주는 값 kind: up(무게↑) · rep(횟수↑) · hold(그대로) · down(무게↓) · reset(정체 돌파) · deload · back · new
 */
export function prescribe(x, exps, { goal = 'muscle', mode = 'normal', trend = null, settings = {}, w = kg => `${r1(kg)}kg` } = {}) {
  const [lo, hi0] = repRange(goal, x, exps);
  const rest = x.compound ? (lo <= 3 ? 180 : 150) : 75;
  const last = exps[exps.length - 1];
  const base = { exId: x.exId, name: x.name, track: x.track, lo, hi: hi0, rest, compound: x.compound };
  if (!last) {
    return { ...base, kind: 'new', sets: goal === 'health' ? 2 : 3, kg: null, reps: hi0,
      why: x.track === 'wr' ? `${hi0}회를 하고도 2~3회 남는 무게로 시작해요.` : `${hi0}회를 목표로, 힘들면 나눠서 해요.` };
  }
  const main = mainSets(last);
  const reps = main.map(s => +s.reps);
  const minR = Math.min(...reps), kg = Math.max(0, ...main.map(s => +s.kg || 0));
  const usual = Math.round(median(exps.slice(-3).map(e => e.setsRaw.filter(s => s.kind !== 'D').length)));
  const sets = clamp(usual || 3, 2, 5);
  const maxR = Math.max(...reps), n = minR === maxR ? `${minR}회` : `${minR}~${maxR}회`;
  const did = x.track === 'wr' ? `${w(kg)} ${n}` : n;

  if (mode === 'deload') return { ...base, kind: 'deload', sets: Math.max(1, Math.ceil(sets / 2)), kg: kg || null, reps: minR, why: '회복 주예요. 무게는 그대로, 세트는 절반만 해요.' };
  if (mode === 'tired') return { ...base, kind: 'hold', sets: Math.max(2, sets - 1), kg: kg || null, reps: minR, why: `피곤한 날엔 지난번(${did})만큼만. 세트는 하나 줄였어요.` };

  if (x.track === 'wr' && kg > 0) {
    const step = stepKg(x.ex, settings);
    const down = pct => Math.max(step, kg - Math.max(1, Math.round(kg * pct / step)) * step);
    if (mode === 'return') return { ...base, kind: 'back', sets: Math.max(2, Math.ceil(sets / 2)), kg: down(COACH.returnPct), reps: clamp(minR, lo, hi0), why: `쉬기 전 ${w(kg)}에서 낮췄어요. 힘은 금방 돌아와요.` };
    if (mode === 'ease') return { ...base, kind: 'hold', sets: Math.max(2, sets - 1), kg, reps: minR, why: `며칠 쉬었으니 지난번(${did})을 그대로 해 보는 게 목표예요.` };
    // 한 칸이 너무 크면(가벼운 덤벨 등) 횟수를 더 채운 뒤 올린다
    const hi = step / kg > COACH.bigJump ? hi0 + (hi0 >= 12 ? 3 : 2) : hi0;
    const recentTop = Math.max(...exps.slice(-8).map(e => e.topKg));
    const prev = exps[exps.length - 2];
    if (mode === 'comeback' && kg < recentTop * 0.97 && minR >= lo) return { ...base, hi, kind: 'up', sets, kg: Math.min(recentTop, kg + step), reps: clamp(minR, lo, hi), why: `쉬기 전 무게(${w(recentTop)})로 한 칸씩 돌아가는 중이에요.` };
    if (minR >= hi) return { ...base, hi, kind: 'up', sets, kg: kg + step, reps: lo, why: `지난번 ${did}를 모든 세트에서 채웠어요. 무게를 올릴 때예요.` };
    if (last.rir != null && last.rir >= 3 && minR >= lo) return { ...base, hi, kind: 'up', sets, kg: kg + step, reps: clamp(minR, lo, hi), why: `지난번에 ${r1(last.rir)}회쯤 여유가 남았어요. 한 칸 올려도 돼요.` };
    if (trend?.status === 'plateau' && mode === 'normal' && kg >= recentTop * 0.95) {
      const k = down(COACH.resetPct);
      const can = repsForWeight(last.e1rm, k) - 1; // 낮춘 무게로 실제 할 수 있는 만큼까지만
      const n = last.e1rm > 0 ? clamp(can, lo, hi) : hi;
      if (k < kg) return { ...base, hi, kind: 'reset', sets, kg: k, reps: n, why: `${T.plateauWeeks}주 넘게 제자리예요. 조금 낮춰 ${n}회를 채우고 다시 올라가요.` };
    }
    if (prev && reps[0] < lo && prev.topKg === kg && +mainSets(prev)[0]?.reps < lo) return { ...base, hi, kind: 'down', sets, kg: down(0.05), reps: lo, why: `${w(kg)}로 두 번 연속 ${lo}회를 못 채웠어요. 한 칸 낮춰 횟수부터 채워요.` };
    const next = clamp(minR + 1, lo, hi);
    return { ...base, hi, kind: next > minR ? 'rep' : 'hold', sets, kg, reps: next, why: next > minR ? `지난번 ${did}. 모든 세트 ${next}회가 목표예요.` : `지난번 ${did}. 그대로 한 번 더 확실하게 해요.` };
  }

  // 맨몸·보조·횟수 운동
  if (mode === 'return' || mode === 'ease') return { ...base, kind: 'back', sets: Math.max(2, sets - 1), kg: kg || null, reps: Math.max(1, Math.round(minR * 0.8)), why: '쉬었다 온 날이라 조금 여유 있게 해요.' };
  if (x.track === 'assist' && kg > 0 && minR >= hi0) return { ...base, kind: 'up', sets, kg: Math.max(0, kg - stepKg(x.ex, settings)), reps: lo, why: `보조 ${w(kg)}로 ${minR}회를 채웠어요. 보조를 한 칸 줄여요.` };
  if (x.track === 'bw' && minR >= Math.max(15, hi0)) return { ...base, kind: 'up', sets, kg: kg + 2.5, reps: clamp(Math.round(minR * 0.7), 6, 12), why: `${minR}회를 거뜬히 했어요. 이제 무게를 조금 달아 봐요.` };
  return { ...base, kind: 'rep', sets, kg: kg || null, reps: minR + 1, why: `지난번 ${n}. 오늘은 세트마다 1회만 더 해요.` };
}

// ---------- 상태 읽기 ----------
/** 근육별 마지막으로 제대로(주동근 2세트 이상) 한 날 */
function lastHit(rows) {
  const out = {};
  rows.forEach(r => {
    const n = {};
    r.exercises.forEach(x => Object.entries(x.weights).forEach(([m, v]) => { if (v === 1) n[m] = (n[m] || 0) + x.sets.length; }));
    Object.entries(n).forEach(([m, v]) => { if (v >= 2) out[m] = r.day; });
  });
  return out;
}

/** 평소 나누는 방식: 한 번에 큰 부위를 몇 개 하는가 */
export function splitStyle(rows, weeklyGoal = 3) {
  const recent = rows.slice(-8);
  if (recent.length < 3) return weeklyGoal >= 4 ? 'ppl' : 'full';
  const counts = recent.map(r => {
    const g = {};
    r.exercises.forEach(x => Object.entries(x.weights).forEach(([m, v]) => { if (v === 1) { const k = MUSCLES[m].group; g[k] = (g[k] || 0) + x.sets.length; } }));
    return ['가슴', '등', '어깨', '하체'].filter(k => g[k] >= 2).length;
  });
  const med = median(counts);
  if (med >= 3) return 'full';
  return med <= 1 && weeklyGoal >= 4 ? 'four' : 'ppl';
}

/** 오늘(또는 어제)까지 연속 운동일 */
function runOfDays(days, today) {
  let d = days.has(today) ? today : addDays(today, -1), n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

/** 회복 주 없이 이어 온 주 수: 최근부터 거슬러, 세트가 평소(중앙값)의 60% 이상인 7일이 몇 번 이어지는가 */
export function hardWeeks(rows, today) {
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const to = addDays(today, -7 * i), from = addDays(to, -6);
    return rows.filter(r => r.day >= from && r.day <= to).reduce((n, r) => n + r.exercises.reduce((k, x) => k + (HYPERTROPHY_TRACKS.has(x.track) ? x.sets.length : 0), 0), 0);
  });
  const med = median(weeks.filter(n => n > 0));
  if (!med) return 0;
  let n = 0;
  // 이번 7일은 아직 진행 중이라 적어도 끊긴 것으로 보지 않는다
  for (let i = weeks[0] >= med * 0.6 ? 0 : 1; i < weeks.length && weeks[i] >= med * 0.6; i++) n++;
  return n;
}

/** 이미 회복 주를 보냈는가: 최근 7일 2회 이상 하면서 세트는 그 전 3주 평균의 65% 아래 */
function deloadDone(rows, today) {
  const sets = (from, to) => rows.filter(r => r.day >= from && r.day <= to).reduce((n, r) => n + r.exercises.reduce((k, x) => k + x.sets.length, 0), 0);
  const count = rows.filter(r => r.day >= addDays(today, -6)).length;
  const before = sets(addDays(today, -27), addDays(today, -7)) / 3;
  return count >= 2 && before > 0 && sets(addDays(today, -6), today) < before * 0.65;
}

/** 최근 3주 안에 10일 이상 쉬었다가 돌아온 상태인가 */
function comingBack(rows, today) {
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i].day < addDays(today, -21)) return false;
    if (daysBetween(rows[i - 1].day, rows[i].day) >= T.breakInfoDays) return true;
  }
  return false;
}

// ---------- 오늘 운동 짜기 ----------
function pickExercise(m, type, used, ctx) {
  const ok = (id, ex, weights) => ex && !ex.inactive && !used.has(id) && !painBlocks(id, weights, ctx.pain);
  const fits = c => type === 'x' || (type === 'c') === c;
  // 평소 하는 종목 중 칸에 맞는 것 → 같은 근육의 다른 평소 종목 → 처음 권하는 종목
  const own = [...ctx.known.values()].filter(k => k.weights[m] === 1 && ok(k.exId, k.ex, k.weights)).sort((a, b) => b.score - a.score);
  const mine = own.find(k => fits(k.compound)) || own[0];
  if (mine) return mine;
  for (const id of DEFAULTS[m] || []) {
    const ex = ctx.exLookup(id);
    if (!ex) continue;
    const x = ctx.describe(ex);
    if (x.weights[m] === 1 && fits(x.compound) && ok(id, ex, x.weights)) return x;
  }
  return null;
}

const itemSec = it => it.sets * (40 + it.rest) + 60;
export const planMinutes = items => Math.max(5, Math.round(items.reduce((n, it) => n + itemSec(it), 0) / 300) * 5);

function buildPlan(ctx, day, routine) {
  const { mode, vol, goalInfo } = ctx;
  const used = new Set();
  let xs;
  const skipped = [];
  if (routine) {
    xs = routine.items.map(it => { const ex = ctx.exLookup(it.exId); return ex && !ex.inactive ? { ...ctx.describe(ex), planned: it } : null; }).filter(Boolean)
      .filter(x => { const bad = painBlocks(x.exId, x.weights, ctx.pain); if (bad) skipped.push(x.name); return !bad; });
  } else {
    const singles = new Set();
    xs = day.slots.map(([m, type]) => {
      // 어제 한 작은 근육은 오늘 빼고 쉬게 한다
      const gap = ctx.rested(m);
      if (gap != null && gap < COACH.restDays && !day.big.includes(m)) return null;
      const x = pickExercise(m, type, used, ctx) || (type !== 'x' ? pickExercise(m, 'x', used, ctx) : null);
      // 권하는 새 종목이 이미 고른 종목과 같은 근육의 한 관절 운동이면 겹치므로 뺀다
      if (x && !ctx.known.has(x.exId) && !x.compound && singles.has(m)) return null;
      if (x) { used.add(x.exId); if (!x.compound) singles.add(m); }
      return x && { ...x, slot: m };
    }).filter(Boolean).slice(0, COACH.maxItems);
    // 하던 운동이 있으면 새 종목은 한 번에 하나만, 회복·복귀·피곤한 날에는 넣지 않는다 (그래도 너무 적으면 채운다)
    if (ctx.known.size) {
      let room = ['normal', 'comeback'].includes(mode) ? 1 : 0;
      const atLeast = room ? 3 : 1;
      const old = xs.filter(x => ctx.known.has(x.exId)).length;
      room = Math.max(room, atLeast - old);
      xs = xs.filter(x => ctx.known.has(x.exId) || room-- > 0);
    }
  }
  let items = xs.map(x => {
    if (!HYPERTROPHY_TRACKS.has(x.track)) {
      const it = x.planned || {};
      return { exId: x.exId, name: x.name, track: x.track, kind: 'hold', sets: it.sets || 1, kg: null, reps: it.reps ?? null, rest: it.rest ?? 60, compound: false, why: '루틴에 있는 대로 해요.' };
    }
    const p = prescribe(x, ctx.expsOf(x.exId), { goal: ctx.goal, mode, trend: ctx.trendOf(x.exId), settings: ctx.settings, w: kg => ctx.w(kg, x.exId) });
    if (x.planned && p.kind === 'new') { p.sets = x.planned.sets || p.sets; if (x.planned.kg != null) p.kg = x.planned.kg; if (x.planned.reps) p.reps = x.planned.reps; p.why = '루틴에 적어 둔 값이에요. 가벼우면 다음부터 올려요.'; }
    return { ...p, slot: x.slot, main: Object.keys(x.weights).filter(m => x.weights[m] === 1) };
  });
  // 부족한 부위는 그 부위 첫 종목에 한 세트 더 (평소대로 하는 날만)
  if (mode === 'normal' && !routine) {
    const seen = new Set();
    items.forEach(it => {
      if (seen.has(it.slot)) return;
      seen.add(it.slot);
      const v = vol.find(q => q.muscle === it.slot);
      if (v && v.avg4w > 0 && v.avg4w < goalInfo.target * 0.7 && it.kind !== 'new' && it.sets < 5) { it.sets++; it.extra = `${josa(ko(it.slot), '이', '가')} 부족해서 1세트 더.`; }
    });
  }
  // 한 부위가 한 번에 11세트를 넘지 않게
  const cap = {};
  items.forEach(it => { if (!it.slot) return; const left = T.sessionSetsCap - (cap[it.slot] || 0); if (it.sets > left) it.sets = Math.max(0, left); cap[it.slot] = (cap[it.slot] || 0) + it.sets; });
  items = items.filter(it => it.sets > 0);
  if (mode === 'tired') items = items.slice(0, 4);
  if (ctx.short) {
    items = items.map(it => ({ ...it, sets: Math.min(3, it.sets), extra: it.sets > 3 ? '' : it.extra, rest: it.compound ? T.restCompoundMin : T.restIsolationMin }));
    while (items.length > 2 && items.reduce((n, it) => n + itemSec(it), 0) > 30 * 60) items.pop();
  }
  return { name: routine ? routine.name : day.name, fromRoutine: !!routine, items, skipped, minutes: planMinutes(items), sets: items.reduce((n, it) => n + it.sets, 0) };
}

// ---------- 전체 ----------
/**
 * st = 앱 상태, today = 'YYYY-MM-DD'
 * o: { exLookup, w(kg, exId) → 글자, mode: normal|short|tired }
 * 목표·아픈 곳은 st.settings.coach = { goal, pain: [] }
 */
export function coach(st, { today, exLookup = () => null, w = kg => `${r1(kg)}kg`, mode: ask = 'normal' } = {}) {
  const pref = st.settings?.coach || {};
  const goal = GOALS[pref.goal] ? pref.goal : 'muscle';
  const pain = (pref.pain || []).filter(p => PAINS[p]);
  const weeklyGoal = st.settings?.weeklyGoal || 3;
  const report = analyze(st, { today, exLookup });
  const rows = flatten(st.sessions, exLookup);
  const days = new Set(rows.map(r => r.day));
  const since = rows.length ? daysBetween(rows[rows.length - 1].day, today) : null;
  const doneToday = days.has(today);
  const vol = report.stats.volume || [];
  const trends = new Map((report.stats.lifts || []).map(l => [l.exId, l.trend]));
  const cache = new Map();
  const expsOf = id => { if (!cache.has(id)) cache.set(id, exposures(rows, id)); return cache.get(id); };

  // 평소 하는 종목 (최근 12주, 자주·최근일수록 앞)
  const known = new Map();
  rows.filter(r => r.day >= addDays(today, -COACH.recentDays)).forEach(r => r.exercises.forEach(x => {
    if (!x.ex || !HYPERTROPHY_TRACKS.has(x.track)) return;
    const k = known.get(x.exId) || { exId: x.exId, name: x.name, ex: x.ex, track: x.track, compound: x.compound, weights: x.weights, score: 0 };
    k.score += 0.5 ** (daysBetween(r.day, today) / 28);
    known.set(x.exId, k);
  }));
  const describe = ex => {
    if (known.has(ex.id)) return known.get(ex.id);
    // flatten 과 같은 규칙으로 근육·복합 여부를 읽는다
    const one = flatten([{ id: 'x', status: 'done', date: today, startedAt: 1, exercises: [{ exId: ex.id, name: ex.ko, part: ex.part, track: ex.track, sets: [{ done: true, kind: 'N', kg: 1, reps: 1, sec: 1 }] }] }], exLookup)[0].exercises[0];
    return { exId: ex.id, name: ex.ko, ex, track: ex.track, compound: one.compound, weights: one.weights, score: 0 };
  };

  // 오늘의 상태
  const back = comingBack(rows, today);
  const tiredLifts = report.findings.some(f => f.id === 'fatigue');
  const deload = tiredLifts && !back && !deloadDone(rows, today);
  const mode = since != null && since >= T.breakReturnDays ? 'return' : since != null && since >= T.breakInfoDays ? 'ease'
    : deload ? 'deload' : ask === 'tired' ? 'tired' : back ? 'comeback' : 'normal';
  const ctx = { goal, goalInfo: GOALS[goal], pain, mode, short: ask === 'short', vol, known, exLookup, describe, expsOf, trendOf: id => trends.get(id) || null, settings: st.settings || {}, w };

  // 언제 할 운동인가: 오늘 이미 했으면 다음 날 것을 짠다
  const planDay = doneToday ? addDays(today, 1) : today;
  const hit = lastHit(rows);
  const week = muscleLoad(rows, addDays(planDay, -6), planDay).sets;
  const target = m => (BIG.includes(m) && m !== 'sideDelt' ? ctx.goalInfo.target : ctx.goalInfo.target * 0.8);
  const rested = m => (hit[m] ? daysBetween(hit[m], planDay) : null);
  const style = splitStyle(rows, weeklyGoal);
  const options = SPLITS[style].map((id, i) => {
    const d = DAYS[id];
    let score = d.big.reduce((n, m) => {
      const need = clamp((target(m) - (week[m] || 0)) / target(m), 0, 1);
      const gap = rested(m);
      const fresh = gap == null || gap >= COACH.restDays;
      return n + (need + Math.min(gap ?? 7, 7) / 7) * (fresh ? 1 : 0.2);
    }, 0) / d.big.length;
    const blocked = d.big.every(m => !pickExercise(m, 'x', new Set(), ctx));
    // 전신을 하는 사람은 큰 부위가 모두 회복됐을 때만 전신, 아니면 회복된 쪽만 한다
    if (id === 'full') { if (d.big.every(m => rested(m) == null || rested(m) >= COACH.restDays)) score += 1; else score = 0; }
    return { id, day: d, score: blocked ? score * 0.05 : score, i };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
  const day = options[0].day;
  const dow = parseKey(planDay).getDay();
  const routine = (st.routines || []).find(r => r.days?.includes(dow) && r.items?.some(it => exLookup(it.exId)));
  ctx.rested = rested;
  const plan = buildPlan(ctx, day, routine);
  plan.day = planDay;
  if (goal === 'lean' || goal === 'health') plan.cardio = ctx.short || mode === 'return' ? null : { min: 20, why: '마무리로 대화가 될 만큼의 속도로 걷기나 사이클 20분' };

  const run = runOfDays(days, today);
  const restDay = (st.restDays || []).includes(today);
  const hard = hardWeeks(rows, today);
  const state = { mode, ask, goal, pain, style, since, doneToday, run, restDay, hard, back, deload, ready: report.ready, sessions: rows.length };
  const out = { state, report, plan, name: st.profile?.nickname && st.profile.nickname !== '나' ? st.profile.nickname : '' };
  out.verdict = verdict(out, { day, routine, rested, week, target, today });
  out.grades = grades(report, { goalInfo: ctx.goalInfo, deload, run });
  out.summary = summary(out.grades, report);
  out.targets = liftTargets(report, ctx, today);
  // 마지막으로 한 종목마다 다음번 목표 (분석 쪽에서 되짚기 옆에 보인다)
  const nextMode = ['deload', 'return', 'ease'].includes(mode) ? mode : 'normal';
  out.nextOf = Object.fromEntries((rows.at(-1)?.exercises || []).filter(x => known.has(x.exId) && x.track === 'wr' && expsOf(x.exId).length)
    .map(x => [x.exId, prescribe(known.get(x.exId), expsOf(x.exId), { goal, mode: nextMode, trend: trends.get(x.exId) || null, settings: ctx.settings, w: kg => w(kg, x.exId) })]));
  out.roadmap = roadmap(report, { hard, deload, mode, goalInfo: ctx.goalInfo, weeklyGoal, today });
  Object.assign(out, improve(report, { rows, today, ctx, deload, onBreak: ['return', 'ease'].includes(mode), weeklyGoal }));
  out.qa = questions(report, { st, ctx, hard, deload, today, goal });
  return out;
}

// ---------- 트레이너의 말 ----------
// 말풍선 말투: 테토남, 강하게 키우는 트레이너. 짧은 「-습니다」로 끊고, 못한 건 못했다고 말하고, 바로 다음 할 일을 시킨다. (사용자가 정함)
// 다그치는 대상은 기록이지 사람이 아니다. 쉬어야 할 때(회복 주·휴식일·복귀)는 쉬라고 강하게 시키고, 통증 이야기는 진지하게 한다.
/** 같은 날(seed)에는 같은 말, 날이 바뀌면 다른 말 */
const vary = (seed, list) => list[[...String(seed)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

function verdict(o, { day, routine, rested, week, target, today }) {
  const { state: s, plan } = o;
  const hi = o.name ? `${o.name}님, ` : '';
  const say = [];
  if (!s.sessions) {
    return { kind: 'first', title: `${hi}${TRAINER}입니다. 강하게 키우겠습니다.`, say: ['첫날은 온몸을 가볍게 돌립니다. 자세부터 제대로 잡습니다.', '2~3회 더 할 수 있을 때 멈춥니다. 다음 무게는 제가 정합니다. 빠지지만 마세요.'] };
  }
  if (s.doneToday) {
    const next = s.run >= COACH.streakRest ? `${s.run}일 연속입니다. 내일은 쉬고, 그다음은 ` : '다음은 ';
    return { kind: 'done', title: `${hi}${vary(today, ['끝까지 했습니다. 좋습니다.', '오늘 몫, 해냈습니다.', '잘했습니다. 만족하긴 이릅니다.'])}`, say: [`${next}${plan.name}입니다.`, vary(today, ['단백질 챙기고 푹 자세요. 거기까지 해야 운동입니다.', '먹고 자는 것도 훈련입니다. 대충 하지 마세요.'])] };
  }
  if (s.mode === 'return' || s.mode === 'ease') {
    return { kind: 'return', title: `${hi}${vary(today, ['너무 오래 비웠습니다.', '이제 핑계는 끝입니다.'])}`, say: [`${s.since}일 만입니다. ${s.mode === 'return' ? '오늘은 무게와 세트를 낮춰 몸만 깨웁니다.' : '힘은 거의 그대로입니다. 지난번 무게까지만 갑니다.'}`, '첫날 무리하면 또 쉽니다. 아쉬울 때 끊고, 다음에 또 나오세요.'] };
  }
  if (s.deload) {
    return { kind: 'deload', title: `${hi}이번 주는 줄입니다.`, say: ['여러 종목이 함께 떨어졌습니다. 몸이 지쳤습니다. 이대로 밀면 더 떨어집니다.', '무게는 그대로, 세트만 절반. 더 하지 마세요. 다음 주에 다시 밀어붙입니다.'] };
  }
  if (s.restDay || s.run >= COACH.streakRest) {
    return { kind: 'rest', title: `${hi}${vary(today, ['오늘은 쉬세요. 이것도 훈련입니다.', '오늘은 쉽니다. 대신 내일 봅시다.'])}`, say: [s.restDay ? '쉬기로 정한 날입니다. 정한 건 지킵니다.' : `${s.run}일 연속입니다. 쉬어야 큽니다.`, `몸이 근질거리면 걷고, 내일은 ${plan.name}입니다. 그래도 하겠다면 계획은 짜 뒀습니다.`] };
  }
  const main = day.big[0];
  if (routine) {
    say.push(`오늘은 「${routine.name}」 루틴 날입니다. 무게와 횟수는 지난 기록대로 맞춰 놨습니다.`);
    const sore = BIG.filter(m => rested(m) != null && rested(m) < COACH.restDays && plan.items.some(it => it.main?.includes(m)));
    if (sore.length) say.push(`${josa(sore.map(ko).join('·'), '은', '는')} 어제도 했습니다. 자세 무너지면 바로 멈추세요.`);
  } else {
    const gap = rested(main), done = r1(week[main] || 0);
    const inPlan = plan.items.some(it => it.main?.includes(main)); // 아픈 곳 때문에 빠졌으면 말하지 않는다
    if (inPlan) say.push(gap == null ? `요즘 ${ko(main)} 기록이 없습니다. 이러면 안 됩니다. 오늘 합니다.`
      : `${josa(ko(main), '은', '는')} ${done ? `${gap}일 쉬었고 최근 7일 ${done}세트입니다` : `${gap}일째 쉬고 있습니다`}. ${done < target(main) ? vary(today, ['이걸로는 안 큽니다. 목표 N세트, 채웁니다.', '부족합니다. 목표는 N세트입니다.', '목표 N세트. 오늘 밀어붙입니다.']).replace('N', Math.round(target(main))) : '충분히 쉬었습니다. 움직입시다.'}`);
    const yesterday = BIG.filter(m => !day.big.includes(m) && rested(m) === 1).map(ko);
    if (yesterday.length) say.push(`${josa(yesterday.join('·'), '은', '는')} 어제 했습니다. 오늘은 쉬게 둡니다.`);
  }
  const ups = plan.items.filter(it => it.kind === 'up');
  const resets = plan.items.filter(it => it.kind === 'reset');
  if (s.mode === 'tired') say.push('피곤해도 나왔습니다. 그게 강한 겁니다. 양은 줄였으니 이것만은 끝냅니다.');
  else if (ups.length) say.push(`${ups[0].name}${ups.length > 1 ? ` 외 ${ups.length - 1}개` : ''}, 오늘 무게 올립니다. ${vary(today, ['들 수 있습니다. 겁먹지 마세요.', '기어 한 단 올립니다.'])}`);
  else if (resets.length) say.push(`${josa(resets[0].name, '은', '는')} 제자리입니다. 조금 낮춰서 이번엔 뚫습니다.`);
  else if (s.back) say.push('돌아온 지 얼마 안 됐습니다. 순서대로 다시 올립니다. 빠지지만 마세요.');
  if (s.pain.length) say.push(`${s.pain.map(p => PAINS[p]).join('·')}에 부담되는 종목은 뺐습니다. 통증이 계속되면 꼭 병원에서 확인하세요.`);
  const what = routine ? `「${routine.name}」` : plan.name;
  return { kind: 'train', title: `${hi}${vary(today, [`오늘은 ${what}입니다.`, `${what}, 제대로 합니다.`, `시동 겁니다. 오늘은 ${what}.`])}`, say: say.slice(0, 4) };
}

// ---------- 종합 평가 ----------
const GRADE = { great: '잘하고 있어요', ok: '괜찮아요', care: '챙겨야 해요', none: '기록이 더 필요해요' };
export const gradeLabel = l => GRADE[l];

function grades(r, { goalInfo, deload }) {
  const c = r.stats.consistency;
  const G = (id, label, level, value, line) => ({ id, label, level, value, line });
  const out = [];
  if (!r.ready) {
    out.push(G('steady', '꾸준함', 'none', `${c.trainingDays}일`, `세 번 기록하면 평가를 시작해요. 지금 ${c.trainingDays}일 했어요.`));
    return out;
  }
  out.push(G('steady', '꾸준함', c.metRate >= 0.75 ? 'great' : c.metRate >= 0.5 ? 'ok' : 'care', `주 ${c.avg}일`,
    c.metRate >= 0.75 ? `목표 주 ${c.goal}일을 잘 지키고 있어요.` : `최근 ${c.weeks}주 중 ${Math.round(c.metRate * c.weeks)}주만 주 ${c.goal}일을 채웠어요.`));

  const vol = r.stats.volume, by = m => vol.find(v => v.muscle === m)?.avg4w || 0;
  const short = BIG.filter(m => by(m) < goalInfo.target * (m === 'sideDelt' ? 0.8 : 1) * 0.8).sort((a, b) => by(a) - by(b));
  const okN = BIG.length - short.length;
  out.push(G('volume', '운동량', okN >= 4 ? 'great' : okN >= 2 ? 'ok' : 'care', `${okN}/${BIG.length} 부위`,
    short.length ? `${short.slice(0, 2).map(m => `${ko(m)} 주 ${by(m)}세트`).join(', ')}. 목표는 주 ${goalInfo.target}세트쯤이에요.` : `큰 부위 모두 목표(주 ${goalInfo.target}세트쯤)에 와 있어요.`));

  const push = by('chest') + by('frontDelt'), pull = by('back') + by('rearDelt'), legs = by('quads') + by('hams');
  const ratio = pull ? push / pull : push ? 9 : 1;
  const legLow = legs < (by('chest') + by('back')) * 0.5;
  out.push(G('balance', '균형', legLow || ratio > 2 || ratio < 0.5 ? 'care' : ratio > 1.5 || ratio < 0.67 ? 'ok' : 'great', legLow ? `하체 주 ${r1(legs)}세트` : `밀기 ${Math.round(push)} : 당기기 ${Math.round(pull)}`,
    legLow ? '하체가 가슴·등의 절반도 안 돼요. 하체 날을 하루 더 만들어요.' : ratio > 1.5 ? '미는 운동이 많아요. 등 운동을 늘리면 어깨가 편해져요.' : ratio < 0.67 ? '당기는 운동이 많아요. 가슴·어깨를 조금 늘려요.' : '상체 앞뒤와 하체가 고르게 가고 있어요.'));

  const tracked = r.stats.lifts.filter(l => l.trend.status !== 'sparse');
  const up = tracked.filter(l => l.trend.status === 'rising'), stuck = tracked.filter(l => l.trend.status === 'plateau');
  const best = [...up].sort((a, b) => b.trend.pctWeek - a.trend.pctWeek)[0];
  out.push(G('growth', '성장', !tracked.length ? 'none' : up.length / tracked.length >= 0.5 ? 'great' : up.length ? 'ok' : 'care', tracked.length ? `${up.length}/${tracked.length} 종목 상승` : '—',
    !tracked.length ? '같은 종목을 2주 동안 네 번 이상 하면 성장 속도를 재요.' : best ? `${josa(best.name, '이', '가')} 가장 빠르게 늘고 있어요(주 +${best.trend.pctWeek}%).` : stuck.length ? `${josa(stuck[0].name, '이', '가')} 멈춰 있어요. 오늘 계획에서 방법을 바꿔 볼게요.` : '큰 변화 없이 유지 중이에요.'));

  const rest = r.stats.rest;
  const quick = rest.nCompound >= 8 && rest.compound < T.restCompoundMin;
  out.push(G('recovery', '회복', deload ? 'care' : quick || r.findings.some(f => ['rpe-creep', 'spike', 'dip'].includes(f.id)) ? 'ok' : 'great', deload ? '피로 쌓임' : rest.compound ? `휴식 ${rest.compound}초` : '이상 없음',
    deload ? '여러 종목이 함께 떨어졌어요. 이번 주는 세트를 절반만 해요.' : quick ? '큰 운동 사이 휴식이 짧아요. 2분은 쉬어야 다음 세트가 살아요.' : '피로가 쌓인 신호는 보이지 않아요.'));

  const e = r.stats.effort;
  const none = e.logged < 8;
  out.push(G('effort', '강도', none ? 'none' : e.farShare > 0.5 ? 'care' : e.failShare > 0.5 ? 'ok' : 'great', none ? '—' : `여유 ${e.meanRir}회`,
    none ? '마지막 세트에 「몇 회 더 할 수 있었는지(RIR)」를 적어 주면 강도까지 봐 드려요.' : e.farShare > 0.5 ? '너무 일찍 멈추는 편이에요. 1~3회 남을 때까지 해요.' : e.failShare > 0.5 ? '매번 끝까지 가고 있어요. 큰 운동은 1~2회 남겨요.' : '적당히 힘들게, 딱 좋게 하고 있어요.'));
  return out;
}

/** 강점 하나와 가장 먼저 고칠 것 하나 */
function summary(list, r) {
  if (!r.ready) return { good: null, fix: null };
  const order = ['steady', 'recovery', 'volume', 'growth', 'balance', 'effort']; // 결과에 영향이 큰 순서
  const pick = lv => order.map(id => list.find(g => g.id === id)).find(g => g?.level === lv) || null;
  const good = list.find(g => g.id === 'growth' && g.level === 'great') || pick('great');
  return { good, fix: pick('care') || pick('ok') };
}

// ---------- 개선 지도 ----------
/**
 * 최근 2주(now)를 그 앞 2주(before)와 견줘 고칠 것 최대 2개와 나아진 것을 고른다.
 * 항목: { id, label, title, why, how, now, before, target, unit, pct(목표까지 0~100), dir(up|down|same|null) }
 */
function improve(r, { rows, today, ctx, deload, onBreak, weeklyGoal }) {
  if (!r.ready) return { fixes: [], wins: [] };
  // 쉬는 중이면 쉬기 전 마지막 운동일을 기준으로 본다 (빈 기간을 나빠졌다고 읽지 않게)
  const end = onBreak ? rows[rows.length - 1].day : today;
  const cut = addDays(end, -14), start = addDays(end, -27);
  const hasBefore = rows.some(x => x.day <= cut && x.day >= start);
  const span = (a, b) => rows.filter(x => x.day >= a && x.day <= b);
  const all = [];
  /** more: 클수록 좋은 값인가 · tol: 이만큼은 같은 것으로 본다 */
  const add = (id, label, now, before, target, unit, tol, text, { more = true, bad = null, weight = 1 } = {}) => {
    const b = hasBefore ? before : null;
    const diff = b == null ? 0 : more ? now - b : b - now;
    all.push({ id, label, now, before: b, target, unit, weight, ...text, dir: b == null ? null : diff > tol ? 'up' : diff < -tol ? 'down' : 'same',
      pct: clamp(Math.round((more ? now / target : target / Math.max(now, 0.01)) * 100), 0, 100), need: bad ?? (more ? now < target * 0.8 : now > target * 1.2) });
  };

  const days = (a, b) => r1(new Set(span(a, b).map(x => x.day)).size / 2);
  add('days', '운동한 날', days(addDays(cut, 1), end), days(start, cut), weeklyGoal, '일/주', 0.4,
    { title: '헬스장 오는 날 늘리기', why: `목표는 주 ${weeklyGoal}일이에요.`, how: '못 가는 날엔 20분짜리라도 해요. 「30분만」을 누르면 제가 줄여 둘게요.' }, { weight: 3 });

  const nowLoad = muscleLoad(rows, addDays(cut, 1), end), oldLoad = muscleLoad(rows, start, cut);
  BIG.forEach(m => {
    const target = Math.round(ctx.goalInfo.target * (m === 'sideDelt' ? 0.8 : 1));
    const now = r1((nowLoad.sets[m] || 0) / 2), before = r1((oldLoad.sets[m] || 0) / 2);
    const own = [...ctx.known.values()].filter(k => k.weights[m] === 1).sort((a, b) => b.score - a.score)[0];
    const more = Math.max(1, Math.min(4, Math.ceil(target - now)));
    add(`vol-${m}`, `${ko(m)} 운동량`, now, before, target, '세트/주', 0.9,
      { title: `${ko(m)} 세트 늘리기`, why: `${ko(m)} 목표는 주 ${target}세트예요.`, how: own ? `${own.name}부터 일주일에 ${more}세트 더 해요.` : `${ko(m)} 운동을 하나 골라 일주일에 ${more}세트부터 시작해요.`, m: ko(m), more, own: own?.name || '' }, { weight: 2 + (1 - Math.min(1, now / target)) * 2 });
  });

  const rn = restReport(rows, addDays(cut, 1), end), ro = restReport(rows, start, cut);
  if (rn.nCompound >= 6) add('rest', '큰 운동 휴식', rn.compound, ro.nCompound >= 6 ? ro.compound : null, 120, '초', 8,
    { title: '세트 사이 더 쉬기', why: '덜 쉬면 다음 세트 횟수가 뚝 떨어져요.', how: '스쿼트, 벤치 같은 큰 운동은 휴식 타이머를 2분으로 맞춰요.' }, { weight: 2.5, bad: rn.compound < T.restCompoundMin });

  const en = effortReport(rows, addDays(cut, 1), end), eo = effortReport(rows, start, cut);
  if (en.logged >= 6) add('effort', '남긴 횟수', en.meanRir, eo.logged >= 6 ? eo.meanRir : null, 3, '회', 0.4,
    { title: '조금 더 힘들게 하기', why: '너무 여유 있게 끝나면 근육이 안 놀라요.', how: '마지막 세트는 1~3회만 남을 때까지 해요.' }, { more: false, weight: 3, bad: en.farShare > 0.5 });

  const tracked = (r.stats.lifts || []).filter(l => l.trend.status !== 'sparse' && ctx.known.has(l.exId));
  tracked.forEach(l => {
    const exps = ctx.expsOf(l.exId), top = f => Math.max(0, ...exps.filter(f).map(e => e.e1rm));
    const now = r1(top(e => e.day > cut && e.day <= end)), before = r1(top(e => e.day >= start && e.day <= cut));
    if (!now || !before) return;
    const k = ctx.known.get(l.exId);
    const stuck = l.trend.status === 'plateau' && !deload;
    const p = stuck ? prescribe(k, exps, { goal: ctx.goal, trend: l.trend, settings: ctx.settings, w: kg => ctx.w(kg, l.exId) }) : null;
    const target = r1(Math.max(now, ...exps.map(e => e.e1rm)) * 1.025);
    add(`lift-${l.exId}`, l.name, now, before, target, 'kg', before * (stuck ? 0.03 : 0.01),
      { exId: l.exId, title: `${l.name} 정체 뚫기`, why: `${T.plateauWeeks}주 넘게 기록이 그대로예요.`, how: p?.kg ? `다음번엔 ${ctx.w(p.kg, l.exId)}로 ${p.reps}회를 채워요.` : '횟수를 1~2회 바꿔서 해 봐요.' }, { bad: stuck, weight: 2.8 + (k.compound ? 0.3 : 0) });
  });

  const byWeight = (a, b) => b.weight - a.weight;
  const need = all.filter(x => x.need).sort(byWeight);
  // 같은 종류(부위 운동량·종목)만 줄줄이 나오지 않게 종류마다 하나씩 먼저 고르고, 남으면 채운다
  const kind = x => x.id.split('-')[0];
  const first = need.filter((x, i) => need.findIndex(y => kind(y) === kind(x)) === i);
  const fixes = [...first, ...need.filter(x => !first.includes(x))].slice(0, 2).sort(byWeight); // 한꺼번에 많이 시키지 않는다
  const gain = x => (x.before ? Math.abs(x.now - x.before) / x.before : 1);
  const wins = all.filter(x => x.dir === 'up' && !(x.id === 'rest' && x.now > T.restLongMax)).sort((a, b) => gain(b) - gain(a)).slice(0, 3);
  return { fixes: onBreak ? [] : fixes, wins };
}

// ---------- 종목별 다음 목표 ----------
function liftTargets(r, ctx, today) {
  return (r.stats.lifts || []).filter(l => ctx.known.has(l.exId) && l.trend.last !== undefined)
    .map(l => ({ l, k: ctx.known.get(l.exId) }))
    .filter(({ k }) => k.track === 'wr' && ctx.expsOf(k.exId).length >= 2)
    .sort((a, b) => (b.k.compound - a.k.compound) || b.k.score - a.k.score).slice(0, 4)
    .map(({ l, k }) => {
      const exps = ctx.expsOf(k.exId);
      const p = prescribe(k, exps, { goal: ctx.goal, mode: ['deload', 'return', 'ease'].includes(ctx.mode) ? ctx.mode : 'normal', trend: l.trend, settings: ctx.settings, w: kg => ctx.w(kg, k.exId) });
      const best = Math.max(0, ...exps.map(e => e.e1rm));
      const gap = best >= 100 ? 10 : 5;
      const mile = best > 0 ? (Math.floor(best / gap + 1e-6) + 1) * gap : null;
      const perWeek = l.trend.status === 'rising' && l.trend.fit ? l.trend.fit.slope * 7 : 0;
      const weeks = mile && perWeek > 0 ? Math.ceil((mile - best) / perWeek) : null;
      return { exId: k.exId, name: k.name, status: l.trend.status, best: r1(best), next: p, mile, weeks: weeks && weeks <= 12 ? weeks : null, points: exps.slice(-8).map(e => e.e1rm).filter(v => v > 0) };
    });
}

// ---------- 앞으로 4주 ----------
function roadmap(r, { hard, deload, mode, goalInfo, weeklyGoal, today }) {
  const W = (i, tag, title, line) => ({ from: addDays(today, 7 * i), to: addDays(today, 7 * i + 6), tag, title, line });
  if (!r.ready) {
    return [
      W(0, '적응', '자세와 무게 찾기', `주 ${Math.min(weeklyGoal, 3)}일, 2~3회 여유 있게 끝내기`),
      W(1, '적응', '같은 종목 반복', '지난주와 같은 종목을 해야 늘었는지 보여요'),
      W(2, '쌓기', '횟수 1회씩 늘리기', '모든 세트에서 목표 횟수를 채우면 무게 올리기'),
      W(3, '쌓기', '첫 성장 확인', '여기서부터 종목별 성장 속도를 알려 드려요'),
    ];
  }
  const by = m => r.stats.volume.find(v => v.muscle === m)?.avg4w || 0;
  const low = BIG.filter(m => by(m) < goalInfo.target * 0.8).sort((a, b) => by(a) - by(b)).slice(0, 2);
  const add = n => low.map(m => `${ko(m)} 주 ${Math.min(goalInfo.target, Math.round(by(m) + n))}세트`).join(', ');
  const build = [
    ['쌓기', low.length ? '부족한 부위 채우기' : '횟수 먼저 늘리기', low.length ? `${add(2)}까지 늘리기` : '무게는 그대로, 세트마다 1회 더'],
    ['쌓기', low.length ? '한 번 더 채우기' : '무게 한 칸 올리기', low.length ? `${add(4)}까지, 나머지는 유지` : '목표 횟수를 다 채운 종목부터 올리기'],
    ['올리기', '무게 올리는 주', '횟수를 채운 종목은 전부 한 칸씩 올리기'],
  ];
  const rest = ['회복', '회복 주', '무게는 그대로, 세트는 절반. 다음 달을 위한 준비예요'];
  const seq = [];
  if (deload) seq.push(rest, ...build);
  else if (mode === 'return' || mode === 'ease') seq.push(['복귀', '몸 깨우기', '평소보다 가볍게, 세트도 적게'], ['복귀', '원래 무게로', '한 칸씩 돌아가기'], ...build.slice(0, 2));
  else {
    // 오래 쉬지 않고 이어 왔을수록 회복 주를 앞당긴다 (이번 주부터 넣지는 않는다)
    const at = clamp(COACH.hardWeeks - hard, 1, 3);
    build.forEach((b, i) => { if (i === at) seq.push(rest); seq.push(b); });
    if (at >= build.length) seq.push(rest);
  }
  return seq.slice(0, 4).map((x, i) => W(i, ...x));
}

// ---------- 자주 묻는 질문 ----------
function questions(r, { st, ctx, hard, deload, goal }) {
  const out = [];
  const Q = (id, q, a, sources = []) => out.push({ id, q, a, sources });
  const stuck = (r.stats.lifts || []).find(l => l.trend.status === 'plateau');
  if (stuck) {
    const k = ctx.known.get(stuck.exId);
    const p = k && prescribe(k, ctx.expsOf(stuck.exId), { goal, trend: stuck.trend, settings: ctx.settings, w: kg => ctx.w(kg, stuck.exId) });
    Q('stuck', `${stuck.name}, 왜 안 늘죠?`, [
      `마지막으로 기록을 깬 뒤 ${stuck.trend.sincePr}번 했는데 그대로예요.`,
      p?.kg ? `다음번엔 ${ctx.w(p.kg, stuck.exId)}로 ${p.reps}회를 해 보세요. ${p.why}` : '횟수 범위를 바꿔 보세요.',
      '무게를 올리든 횟수를 늘리든 근육은 비슷하게 자라요. 막혔을 땐 다른 길로 가면 돼요.'], ['plotkin2022']);
  }
  const rest = r.stats.rest;
  Q('rest', '세트 사이에 얼마나 쉬어요?', [
    rest?.nCompound >= 8 ? `지금은 큰 운동 사이에 ${rest.compound}초쯤 쉬고 있어요.${rest.compound < T.restCompoundMin ? ' 조금 짧아요.' : ' 잘하고 있어요.'}` : '',
    '스쿼트·벤치·로우처럼 큰 운동은 2~3분, 팔·어깨 옆처럼 작은 운동은 1분~1분 30초면 충분해요.'].filter(Boolean), ['singer2024', 'schoenfeld2016rest']);
  const vol = r.stats.volume || [];
  const low = vol.filter(v => BIG.includes(v.muscle)).sort((a, b) => a.avg4w - b.avg4w)[0];
  Q('sets', '부위마다 몇 세트 해야 해요?', [
    `「${GOALS[goal].ko}」가 목표면 큰 부위는 일주일에 ${GOALS[goal].target}세트쯤이 좋아요. 하루에 몰지 말고 이틀에 나누면 더 좋아요.`,
    low && r.ready ? `지금은 ${josa(low.ko, '이', '가')} 주 ${low.avg4w}세트로 가장 적어요. 여기부터 늘려요.` : ''].filter(Boolean), ['pelland2024', 'schoenfeld2017vol']);
  Q('hard', '얼마나 힘들게 해야 해요?', ['세트를 끝냈을 때 1~3회 더 할 수 있는 정도가 좋아요.', '매 세트 끝까지 갈 필요는 없어요. 끝까지 가는 건 작은 운동의 마지막 세트에서만 해요.'], ['robinson2024', 'refalo2023']);
  const wt = [...(st.body || [])].filter(b => b.weight > 0).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.weight;
  Q('protein', '단백질은 얼마나 먹어요?', [
    wt ? `체중 ${r1(wt)}kg이면 하루 ${Math.round(wt * 1.6)}~${Math.round(wt * 2.2)}g이에요.` : '체중 1kg당 하루 1.6~2.2g이에요. 몸 기록에 체중을 적으면 바로 계산해 드려요.',
    '한 번에 몰아 먹기보다 끼니마다 나눠 드세요. 신장 질환이 있으면 먼저 의사와 상의하세요.'], ['iraki2019']);
  Q('cardio', '유산소는 언제 해요?', [
    '유산소를 같이 해도 근육과 최대 근력은 잘 줄지 않아요. 순서도 크게 상관없지만, 무거운 운동을 하는 날은 힘이 있을 때 근력부터 하는 걸 권해요.',
    '건강을 위해서는 일주일에 150분, 숨이 조금 찰 정도가 기준이에요.'], ['schumann2022', 'who2020']);
  Q('deload', '언제 쉬어 가야 해요?', [
    deload ? '지금이에요. 여러 종목이 함께 떨어지고 있어요.' : hard >= COACH.hardWeeks ? `${hard}주째 쉬지 않고 이어 왔어요. 다음 주쯤 회복 주를 넣어요.` : hard ? `지금 ${hard}주째 이어 가는 중이에요. 보통 4~6주마다 한 주 쉬어 가요.` : '보통 4~6주마다 한 주 쉬어 가요.',
    '완전히 쉬는 게 아니라 무게는 그대로, 세트만 절반으로 줄여요.'], ['bell2023']);
  return out;
}

// ---------- 한 운동을 종목별로 되짚기 ----------
/** tip: 고칠 점이 있을 때만. level: pr(최고 기록) | up | same | down | first | done(무게·횟수로 견줄 수 없는 종목) */
// 내려갔는가: 추정 1RM 5% 이상, 추정할 수 없는 많은 횟수면 무게와 볼륨이 함께 10% 넘게 줄었을 때
const fell = (cur, prev) => (cur.e1rm > 0 && prev.e1rm > 0 ? cur.e1rm < prev.e1rm * 0.95 : cur.topKg < prev.topKg * 0.9 && cur.volume < prev.volume * 0.9);

function reviewExercise(x, cur, prevs, w) {
  const out = { exId: x.exId, name: x.name, part: x.part, sets: x.sets.length, compound: x.compound, track: x.track, level: 'done', now: '', before: '', tip: '' };
  if (!cur) return out;
  const main = mainSets(cur), prev = prevs.at(-1);
  const show = e => { const s = mainSets(e)[0]; return !s ? '' : +s.kg > 0 ? `${w(+s.kg, x.exId)}×${s.reps}` : `${s.reps}회`; };
  out.now = show(cur);
  if (x.track !== 'wr' || !main.length) return out;
  const reps = main.map(s => +s.reps || 0), many = Math.min(...reps), few = Math.max(...reps);
  if (cur.topKg > 0 && x.compound && few > 0 && few <= 3) out.heavy = few;
  if (cur.topKg > 0 && many >= 20) out.light = many;
  if (cur.rir != null && cur.rir <= 0.4 && main.length >= 3) out.grind = true;
  if (!prev) return { ...out, level: 'first' };
  if (prev.topKg > 0 && cur.topKg >= prev.topKg * 1.1 && cur.topKg - prev.topKg >= 5) out.jump = true;
  out.before = show(prev);
  const best = Math.max(0, ...prevs.map(e => e.e1rm));
  out.level = prevs.length >= 2 && best > 0 && cur.e1rm > best * 1.001 ? 'pr'
    : cur.e1rm > prev.e1rm * 1.005 || (cur.topKg >= prev.topKg && cur.volume > prev.volume * 1.03) ? 'up'
      : fell(cur, prev) ? 'down' : 'same';
  // 고칠 점은 가장 중요한 것 하나만
  const even = main.length >= 3 && main.every(s => +s.kg === +main[0].kg);
  const a = +main[0].reps, z = +main.at(-1).reps;
  if (even && a >= 5 && z <= a * 0.7) out.drop = { from: a, to: z, rest: x.compound ? '2~3분' : '1분 30초' };
  else if (cur.rir != null && cur.rir >= 4) out.spare = r1(cur.rir);
  if (out.drop) out.tip = `뒤로 갈수록 ${a}회 → ${z}회. ${x.compound ? '2~3분' : '1분 30초'}은 쉬어요.`;
  else if (out.spare) out.tip = `${r1(cur.rir)}회나 남겼어요. 다음엔 무게를 올려요.`;
  return out;
}

// ---------- 운동을 끝낸 뒤 TIP ----------
/**
 * 완료 화면의 TIP 두 칸: 피드백 · 다음 목표. { id, k: 이름, of: 종목, v: 크게 쓸 값, sub: 이유 } (사용자 요청: 단순하게, 「고칠 점」이라고 하지 않기)
 * r = reviewSession() 결과 · c = coach() 결과(방금 끝낸 운동일 때만, 아니면 null). 말 목록은 js/data/coachTips.js, n번째 운동마다 다른 말
 * 피드백은 하나만. 급한 것이 있으면 그것: 지침 → 여러 날 연속 → 오래 쉬고 옴 → 여러 종목이 내려감 → 멈춘 기록 → 세트가 뚝 떨어짐 → 힘이 남음 → 내려간 기록 → 첫 기록
 * 없으면 넷을 번갈아: 종목 자세 · 오늘 보인 것(신기록, 순서, 시간 …) · 최근 2주에 모자란 것 · 회복과 관리(부위, 계절, 주말)
 */
const goalKind = p => (p.track === 'assist' && p.kind === 'up' ? 'assist' : p.track !== 'wr' && p.track && ['up', 'rep'].includes(p.kind) ? `bw${p.kind}` : p.kind);
/** 급하지 않지만 오늘 기록에서 보인 것들 */
function noticed(items, d, say) {
  const out = [], on = (key, kind, v = () => ({})) => { const x = items.find(key); if (x) out.push(say(kind, v(x), x.name)); };
  on(x => x.jump, 'jump', x => ({ from: x.before, to: x.now }));
  on(x => x.level === 'pr' && !x.jump, 'pr');
  on(x => x.grind, 'grind');
  on(x => x.heavy, 'heavy', x => ({ a: x.heavy }));
  on(x => x.light, 'light', x => ({ a: x.light }));
  // 작은 운동을 두 가지 넘게 하고 나서야 한 큰 운동
  const wr = items.filter(x => x.track === 'wr'), big = wr.findIndex(x => x.compound);
  if (big >= 2) out.push(say('order', {}, wr[big].name));
  on(x => x.level === 'same', 'same');
  const sets = items.reduce((k, x) => k + (x.sets || 0), 0), pairs = items.filter(x => ['pr', 'up', 'same', 'down'].includes(x.level));
  if (pairs.length >= 2 && pairs.every(x => x.level === 'pr' || x.level === 'up')) out.push(say('up'));
  if (items.length >= 3 && items.every(x => x.sets === 1)) out.push(say('few'));
  if (sets >= 25) out.push(say('many', { a: sets }));
  if (d.min >= 90 && d.min < 300) out.push(say('long', { a: d.min }));
  if (d.min >= 5 && d.min <= 25) out.push(say('short', { a: d.min }));
  if (d.end >= 22 || d.end < 3) out.push(say('late'));
  if (d.start >= 4 && d.start < 8) out.push(say('early'));
  return out;
}
export function feedback(r, c, { n = 0, amount = p => `${p.kg}kg × ${p.reps}회` } = {}) {
  const items = r?.items || [], out = [], s = c?.state || {}, d = r?.when || {};
  // 네 번을 한 묶음으로: turn 은 묶음 안의 차례, lap 은 몇 번째 묶음인지. 묶음마다 차례를 하나씩 밀어 같은 요일에 같은 종류만 나오지 않게 한다
  const lap = Math.floor(n / 4), turn = (n + lap) % 4, of = list => list[lap % list.length];
  const planned = new Set(r?.downs.filter(d => d.ordered).map(d => d.exId));
  const stuck = items.find(x => c?.fixes?.some(f => f.exId === x.exId));
  const drop = items.find(x => x.drop), spare = items.find(x => x.spare), fell = items.filter(x => x.level === 'down' && !planned.has(x.exId)), down = fell[0];
  const say = (kind, v, of = '', k = n) => ({ of, tip: tipOf(kind, k, v) });
  const seen = s.deload ? say('deload') : s.run >= COACH.streakRest ? say('run', { a: s.run })
    : d.gap >= 14 ? say('comeback', { a: d.gap }) : fell.length >= 3 && fell.length * 2 >= items.length ? say('slump', { a: fell.length }) : stuck ? say('stuck', {}, stuck.name)
    : drop ? say('drop', { a: drop.drop.from, b: drop.drop.to, rest: drop.drop.rest }, drop.name) : spare ? say('spare', { a: spare.spare }, spare.name)
      : down ? say('down', { from: down.before, to: down.now }, down.name)
        : items.length && items.every(x => x.level === 'first') ? say('first') : null;
  const lacks = (c?.fixes || []).filter(x => !x.exId), lack = lacks.length ? of(lacks) : null;
  const known = items.filter(x => formTip(x.name, 0)), ex = known.length ? of(known) : null;
  const form = ex && { of: ex.name, tip: formTip(ex.name, lap + Math.floor(lap / known.length)) };
  const week = lack && say(lack.id, { m: lack.m, a: lack.more }, lack.own, lap);
  const spot = noticed(items, d, (kind, v, name) => say(kind, v, name, lap)), today = spot.length ? of(spot) : null;
  const cares = ['good', ...(PART[items[0]?.part] ? [`part-${items[0].part}`] : []), ...([12, 1, 2].includes(d.month) ? ['cold'] : [7, 8].includes(d.month) ? ['hot'] : []), ...([0, 6].includes(d.dow) ? ['weekend'] : [])];
  const care = say(of(cares), {}, '', Math.floor(lap / cares.length));
  const order = [[form, today, week], [today, week, form], [week, form, today], [care]][turn];
  const f = seen || order.find(Boolean) || care;
  out.push({ id: 'fix', k: '피드백', of: f.of || '', v: f.tip[0], sub: f.tip[1] });
  const nx = c?.nextOf || {}, pick = lv => items.find(x => x.level === lv && nx[x.exId]);
  const it = (stuck && nx[stuck.exId] && stuck) || pick('down') || pick('pr') || pick('up') || pick('same') || pick('first');
  if (it) out.push({ id: 'goal', k: '다음 목표', of: it.name, v: amount(nx[it.exId]), sub: goalWhy(goalKind(nx[it.exId]), n, { r: nx[it.exId].reps, s: nx[it.exId].sets }, it.name.length > 10 ? 13 : 99) });
  return out;
}

// ---------- 운동을 끝낸 뒤 한마디 ----------
/** 완료 화면의 한마디 [크게 쓸 말, 이어지는 말, 따끔한 말이면 'stern']. 지난번 기록과만 견준다. 말 목록은 js/data/coachQuotes.js */
function quoteOf(n, { ups, downs, same, known, planned, items, part, day }) {
  const kind = downs.length && downs.length >= ups.length ? (planned ? 'plan' : 'down') : items.some(x => x.level === 'pr') ? 'pr' : ups.length ? 'up' : same.length ? 'same' : known ? 'done' : 'first';
  return pickQuote(kind, n, { part, dow: new Date(`${day}T00:00`).getDay() });
}

/** session 을 그 전 기록과 견준다 */
export function reviewSession(st, session, { exLookup = () => null, w = kg => `${r1(kg)}kg` } = {}) {
  const order = doneSessions(st.sessions);
  const at = order.findIndex(s => s.id === session.id);
  const before = flatten(at < 0 ? order.filter(s => sessionDay(s) < sessionDay(session)) : order.slice(0, at), exLookup);
  const now = flatten([session], exLookup)[0];
  if (!now) return null;
  const ups = [], downs = [], same = [], items = [];
  now.exercises.forEach(x => {
    items.push(reviewExercise(x, exposures([now], x.exId)[0], exposures(before, x.exId), w));
    if (x.track !== 'wr') return;
    const cur = exposures([now], x.exId)[0], prev = exposures(before, x.exId).at(-1);
    if (!prev || !cur || !(prev.volume > 0)) return;
    const rise = cur.e1rm > prev.e1rm * 1.005 || (cur.topKg >= prev.topKg && cur.volume > prev.volume * 1.03);
    const drop = fell(cur, prev);
    const a = mainSets(prev)[0], b = mainSets(cur)[0];
    (rise ? ups : drop ? downs : same).push({ name: x.name, exId: x.exId, from: `${w(+a.kg, x.exId)}×${a.reps}`, to: `${w(+b.kg, x.exId)}×${b.reps}`, sets: cur.sets - prev.sets, ordered: +x.we.coach?.kg > 0 && +b.kg >= +x.we.coach.kg && +b.reps >= +x.we.coach.reps });
  });
  const lines = [];
  if (ups.length) { const u = ups[0]; lines.push(`${josa(u.name, '이', '가')} 지난번보다 늘었습니다${u.from !== u.to ? ` (${u.from} → ${u.to})` : u.sets > 0 ? ` (${u.sets}세트 더)` : ''}.${ups.length > 1 ? ` 다른 ${ups.length - 1}개도 올랐습니다.` : ''}`); }
  if (!ups.length && same.length) lines.push(`${josa(same[0].name, '은', '는')} 지난번 그대로입니다. 여기서 만족하면 안 됩니다. 다음엔 1회 더 합니다.`);
  if (downs.length && downs.every(d => d.ordered)) lines.push('무게를 낮췄지만 계획대로 채웠습니다. 여기서부터 다시 올립니다.');
  else if (downs.length) lines.push(downs.length >= 2 ? `${downs.length}개 종목이 내려갔습니다. 이래 가지고는 안 됩니다. 오늘 푹 자고, 다음엔 더 들고 오세요.` : `${josa(downs[0].name, '은', '는')} 내려갔습니다. 이래 가지고는 안 됩니다. 다음엔 더 들고 오세요.`);
  const planned = downs.length > 0 && downs.every(d => d.ordered);
  const known = now.exercises.some(x => exposures(before, x.exId).length);
  if (!lines.length) lines.push(known ? '끝까지 했습니다. 다음엔 더 올립니다.' : '첫 기록 잡았습니다. 다음엔 이걸 넘습니다. 제가 지켜봅니다.');
  const at0 = +session.startedAt, at1 = +session.endedAt, last = before.at(-1)?.day, day = sessionDay(session);
  const when = { gap: last ? daysBetween(last, day) : 0, month: +day.slice(5, 7), dow: new Date(`${day}T00:00`).getDay(),
    ...(at0 && at1 > at0 && !session.manual ? { start: new Date(at0).getHours(), end: new Date(at1).getHours(), min: Math.round((at1 - at0 - (+session.pausedMs || 0)) / 60000) } : {}) };
  return { ups, downs, same, items, lines, when, quote: quoteOf(before.length, { ups, downs, same, known, planned, items, part: now.exercises[0].part, day: sessionDay(session) }) };
}
