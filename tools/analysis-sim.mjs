// 분석 엔진 시험용 가상 기록 — 실제 사람 기록이 아니다. 「전체 백업 (JSON)」과 같은 모양으로 만든다.
// node tools/analysis-sim.mjs <scenario> <today YYYY-MM-DD>   (scenario: novice | plateau | break)
import { addDays, dateKey, parseKey } from '../js/utils/date.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';

const EX = Object.fromEntries(BUILTIN_EXERCISES.map(e => [e.id, e]));
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const noise = (a = 0.03) => 1 + (rnd() * 2 - 1) * a;
const step = kg => Math.round(kg / 2.5) * 2.5;
let idn = 0;
const uid = () => `sim${++idn}`;

/** plan: [{ exId, sets, reps, kg(week) → kg, rest(sec), rir }] */
function session(day, name, plan, { restMul = 1, startHour = 19, logRir = true, failLast = false } = {}) {
  const start = parseKey(day); start.setHours(startHour, 0, 0, 0);
  let t = +start + 5 * 60 * 1000;
  const exercises = plan.map(p => {
    const ex = EX[p.exId];
    const sets = [];
    for (let i = 0; i < p.sets; i++) {
      const reps = Math.max(1, Math.round(p.reps - (p.drop || 0) * i + (rnd() < 0.2 ? -1 : 0)));
      t += reps * 3000 + (i ? p.rest * 1000 * restMul * noise(0.15) : 60000);
      const last = i === p.sets - 1;
      sets.push({ id: uid(), kind: failLast && last ? 'F' : 'N', kg: p.kg, reps, sec: null, km: null, rpe: null, rir: logRir && last && !failLast ? p.rir : null, done: true, doneAt: Math.round(t) });
    }
    t += 90000;
    return { id: uid(), exId: ex.id, name: ex.ko, part: ex.part, type: ex.type, track: ex.track, rest: p.rest, note: '', sets };
  });
  return { id: uid(), name, date: day, startedAt: +start, endedAt: Math.round(t), durationSec: Math.round((t - start) / 1000), pausedMs: 0, note: '', exercises, status: 'done', source: 'routine' };
}

function build(scenario, today) {
  const sessions = [], body = [];
  const weeks = scenario === 'novice' ? 16 : scenario === 'plateau' ? 12 : 12;
  const start = addDays(today, -weeks * 7 + 1);
  let bw = 72;
  for (let d = 0; d < weeks * 7; d++) {
    const day = addDays(start, d);
    const w = Math.floor(d / 7);
    const dow = parseKey(day).getDay();
    if (scenario === 'break' && d >= weeks * 7 - 25) continue;
    if (dow === 1 || dow === 4) bw *= scenario === 'novice' ? 1.0015 : 1.0002;
    if ((dow === 1 || dow === 4) && rnd() < 0.8) body.push({ id: uid(), date: day, weight: Math.round(bw * noise(0.006) * 10) / 10 });
    if (scenario === 'novice') {
      // 주 3회 상·하·상, 선형 진행
      const g = 1 + w * 0.02;
      if (dow === 1 || dow === 5) sessions.push(session(day, '상체', [
        { exId: 'bench-press', sets: 3, reps: 8, kg: step(60 * g * noise(0.01)), rest: 150, rir: 2 },
        { exId: 'lat-pulldown', sets: 3, reps: 10, kg: step(50 * g), rest: 90, rir: 2 },
        { exId: 'db-shoulder-press', sets: 3, reps: 10, kg: step(16 * g), rest: 90, rir: 2 },
        { exId: 'barbell-curl', sets: 2, reps: 12, kg: step(25 * g), rest: 60, rir: 1 },
      ]));
      if (dow === 3 && rnd() < 0.9) sessions.push(session(day, '하체', [
        { exId: 'squat', sets: 3, reps: 6, kg: step(80 * (1 + w * 0.025)), rest: 180, rir: 2 },
        { exId: 'romanian-deadlift', sets: 3, reps: 8, kg: step(70 * g), rest: 120, rir: 2 },
        { exId: 'leg-extension', sets: 2, reps: 12, kg: step(40 * g), rest: 60, rir: 1 },
      ]));
    } else {
      // 주 4회 분할, 6주 후 벤치 정체, 마지막 2주 전반적 하락 + 짧은 휴식 + 가슴 몰아치기
      const g = w < 6 ? 1 + w * 0.012 : 1 + 6 * 0.012;
      const tired = scenario === 'plateau' && w >= weeks - 2 ? 0.92 : 1;
      if (dow === 1) sessions.push(session(day, '가슴', [
        { exId: 'bench-press', sets: 5, reps: 8, kg: step(90 * g), rest: 70, rir: scenario === 'plateau' && w >= weeks - 2 ? 0 : 2, drop: tired < 1 ? 1 : 0.4 },
        { exId: 'incline-db-press', sets: 4, reps: 10, kg: step(30 * g), rest: 60, rir: 1 },
        { exId: 'cable-fly', sets: 4, reps: 12, kg: 15, rest: 45, rir: 1 },
        { exId: 'pec-deck', sets: 4, reps: 12, kg: 50, rest: 45, rir: 0 },
      ], { failLast: false }));
      if (dow === 2) sessions.push(session(day, '등', [
        { exId: 'deadlift', sets: 3, reps: 5, kg: step(140 * g * tired), rest: 120, rir: 2 },
        { exId: 'lat-pulldown', sets: 4, reps: 10, kg: step(65 * g), rest: 70, rir: 2 },
        { exId: 'seated-row', sets: 3, reps: 10, kg: step(60 * g), rest: 60, rir: 2 },
      ]));
      if (dow === 4) sessions.push(session(day, '하체', [
        { exId: 'squat', sets: 4, reps: 6, kg: step(120 * g * tired), rest: 120, rir: 2 },
        { exId: 'leg-press', sets: 3, reps: 12, kg: step(200 * g), rest: 90, rir: 2 },
      ]));
      if (dow === 6) sessions.push(session(day, '어깨·팔', [
        { exId: 'overhead-press', sets: 3, reps: 8, kg: step(50 * g * tired), rest: 90, rir: 2 },
        { exId: 'lateral-raise', sets: 3, reps: 15, kg: 8, rest: 45, rir: 1 },
        { exId: 'barbell-curl', sets: 3, reps: 10, kg: 35, rest: 45, rir: 1 },
      ]));
    }
  }
  // 정체 시나리오: 벤치 e1RM이 6주 이후 제자리 (위 g 고정), 마지막 2주 벤치 무게도 실패 증가
  return {
    app: 'yongwon-gym', version: 2, exportedAt: new Date().toISOString(), sim: scenario,
    sessions, routines: [], custom: [], favs: [], body, restDays: [],
    settings: { weeklyGoal: scenario === 'novice' ? 3 : 4 },
    profile: { nickname: '가상', goal: scenario === 'novice' ? '벤치프레스 100kg' : scenario === 'plateau' ? '벤치프레스 120kg' : '', createdAt: start },
    legacyEntries: [],
  };
}

const [, , scenario = 'novice', today = dateKey(new Date())] = process.argv;
process.stdout.write(JSON.stringify(build(scenario, today), null, 1));
