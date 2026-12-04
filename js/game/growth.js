// 용원헬스 게임 레이어 — 신체 성장(부위별 레벨)과 플레이어 레벨.
// 저장된 운동 기록(완료 세션)만으로 계산하는 순수 함수 모음. 레벨·EXP는 저장하지 않고 매번 다시 계산하므로
// 기록을 고치거나 지우면 레벨도 그대로 따라 바뀌고, 숫자를 직접 조작할 수 없다.

import { doneSessions, doneSets, computeRecords } from '../workout/calc.js';
import { addDays, weekStart, daysBetween } from '../utils/date.js';

// ---------- 부위 ----------
// x, y: 해부도 그림(assets/game/anatomy-*.webp)에서 근육 점의 위치(%). label: 그림 속 이름표의 위치(%, 왼쪽·위·너비·높이)
export const MUSCLES = [
  { id: 'chest', ko: '가슴', side: 'front', x: 44.7, y: 22.4, label: [10.5, 16.5, 16.4, 4.2] },
  { id: 'frontDelt', ko: '전면 어깨', side: 'front', x: 65.6, y: 17.9, label: [75.9, 10.5, 20.5, 4] },
  { id: 'sideDelt', ko: '측면 어깨', side: 'front', x: 69, y: 21.7, label: [77, 18.2, 20.2, 4] },
  { id: 'biceps', ko: '이두', side: 'front', x: 33.1, y: 29.4, label: [6.5, 27.4, 15, 4] },
  { id: 'forearm', ko: '전완', side: 'front', x: 27.6, y: 40, label: [5.1, 37.8, 14.8, 4] },
  { id: 'abs', ko: '복근', side: 'front', x: 52.8, y: 37.3, label: [75.9, 32.6, 15.8, 4] },
  { id: 'quads', ko: '대퇴사두', side: 'front', x: 40.1, y: 59.5, label: [7.7, 58.5, 19.8, 4.1] },
  { id: 'calves', ko: '종아리', side: 'both', x: 63.5, y: 78.5, label: [75.5, 74.1, 17.1, 4], back: { x: 53.5, y: 80.5, label: [66.9, 78.7, 18, 3.8] } },
  { id: 'traps', ko: '승모', side: 'back', x: 46, y: 15.6, label: [67.4, 9, 15, 3.8] },
  { id: 'rearDelt', ko: '후면 어깨', side: 'back', x: 57.8, y: 20.6, label: [69.6, 17.4, 20.6, 3.8] },
  { id: 'triceps', ko: '삼두', side: 'back', x: 60, y: 28.8, label: [72, 25.9, 14.4, 3.8] },
  { id: 'lats', ko: '광배', side: 'back', x: 47.4, y: 32.5, label: [70.2, 34.7, 14.8, 3.9] },
  { id: 'erectors', ko: '척추기립근', side: 'back', x: 43, y: 40.2, label: [70.4, 42.8, 22.5, 3.9] },
  { id: 'glutes', ko: '둔근', side: 'back', x: 49.2, y: 51.2, label: [71.1, 53, 14.8, 3.8] },
  { id: 'hamstrings', ko: '햄스트링', side: 'back', x: 52, y: 63.3, label: [67.3, 64.1, 19.3, 3.8] },
];
export const MUSCLE_BY_ID = Object.fromEntries(MUSCLES.map(m => [m.id, m]));
// 목록 순서는 그림 위에서 아래로 (종아리는 양쪽 그림에 모두 나온다)
export const musclesOn = side => MUSCLES.filter(m => m.side === side || m.side === 'both')
  .map(m => (side === 'back' && m.back ? { ...m, ...m.back } : m))
  .sort((a, b) => (side === 'back' ? a.y - b.y : 0));

/** 홈 화면의 큰 묶음 — 묶음 레벨은 속한 부위 레벨의 평균(내림) */
export const GROUPS = [
  { id: 'chest', ko: '가슴', muscles: ['chest'], focus: 'chest' },
  { id: 'back', ko: '등', muscles: ['lats', 'traps', 'erectors'], focus: 'lats' },
  { id: 'shoulder', ko: '어깨', muscles: ['frontDelt', 'sideDelt', 'rearDelt'], focus: 'frontDelt' },
  { id: 'arm', ko: '팔', muscles: ['biceps', 'triceps', 'forearm'], focus: 'biceps' },
  { id: 'core', ko: '복근', muscles: ['abs'], focus: 'abs' },
  { id: 'legs', ko: '하체', muscles: ['quads', 'hamstrings', 'glutes', 'calves'], focus: 'quads' },
];

// 종목 데이터의 근육 이름 → 부위 id
const NAME_RULES = [
  [/대흉/, ['chest']],
  [/전면·측면/, ['frontDelt', 'sideDelt']],
  [/전면 삼각/, ['frontDelt']],
  [/측면 삼각/, ['sideDelt']],
  [/후면 삼각/, ['rearDelt']],
  [/^삼각근$|^어깨$/, ['frontDelt', 'sideDelt']],
  [/이두|상완근/, ['biceps']],
  [/삼두/, ['triceps']],
  [/전완|완요골/, ['forearm']],
  [/복직|복사|복횡|코어/, ['abs']],
  [/대퇴사두/, ['quads']],
  [/햄스트링|대퇴이두/, ['hamstrings']],
  [/둔근/, ['glutes']],
  [/비복|가자미|종아리/, ['calves']],
  [/광배|능형|대원/, ['lats']],
  [/승모/, ['traps']],
  [/척추기립/, ['erectors']],
  [/^하체$/, ['quads', 'hamstrings', 'glutes', 'calves']],
  [/^전신$/, ['chest', 'lats', 'quads', 'glutes', 'abs', 'frontDelt']],
];
// 종목 정보를 찾지 못한 기록(삭제된 사용자 종목 등)은 기록에 남은 부위로 대신한다
const PART_FALLBACK = {
  가슴: ['chest'], 등: ['lats'], 어깨: ['frontDelt', 'sideDelt'], 하체: ['quads', 'glutes'],
  이두: ['biceps'], 삼두: ['triceps'], 전완: ['forearm'], 복근: ['abs'], 전신: ['chest', 'lats', 'quads', 'abs'],
};

export function musclesFromNames(names) {
  const out = new Set();
  for (const raw of names || []) {
    const name = String(raw).trim();
    for (const [re, ids] of NAME_RULES) if (re.test(name)) ids.forEach(id => out.add(id));
  }
  return [...out];
}

/** 종목 → { primary: [부위], secondary: [부위] } (주동근에 이미 있으면 보조근에서 뺀다) */
export function exerciseTargets(ex, fallbackPart) {
  let primary = ex ? musclesFromNames(ex.primary) : [];
  if (!primary.length) primary = PART_FALLBACK[ex?.part || fallbackPart] || [];
  const secondary = ex ? musclesFromNames(ex.secondary).filter(id => !primary.includes(id)) : [];
  return { primary, secondary };
}

// ---------- 수치 (조정은 여기서만) ----------
export const XP = {
  primarySet: 10, // 주동근: 완료 세트 1개당
  secondarySet: 4, // 보조근
  warmupRate: 0.3, // 웜업 세트는 30%만 인정
  stretchSet: 2, // 스트레칭 세트
  cardioPer10Min: 8, // 유산소: 10분당 (세트 하나에 최대 60분까지)
  muscleDayCap: 240, // 한 부위가 하루에 얻는 EXP 상한 (같은 세트 반복 입력으로 부풀리기 방지)
  playerPerSet: 10, // 플레이어: 완료 세트 1개당
  playerSetDayCap: 40, // 플레이어 세트 EXP는 하루 40세트까지
  playerPerDay: 50, // 운동한 날 보너스 (하루 1회)
  playerPerPr: 30, // 개인 기록 갱신 1회당
};

/** 부위 레벨 n → n+1에 필요한 EXP */
export const muscleNeed = lv => 60 + lv * 20;
/** 플레이어 레벨 n → n+1에 필요한 EXP */
export const playerNeed = lv => 400 + lv * 50;

export function levelFrom(xp, need) {
  let lv = 1, rest = Math.max(0, Math.floor(xp));
  while (rest >= need(lv)) { rest -= need(lv); lv++; }
  return { lv, cur: rest, need: need(lv), p: rest / need(lv), xp: Math.max(0, Math.floor(xp)) };
}

// ---------- 캐릭터 단계 ----------
export const STAGES = [
  { lv: 1, title: '입문자', img: 'char-1' },
  { lv: 5, title: '견습생', img: 'char-2' },
  { lv: 10, title: '수련자', img: 'char-3' },
  { lv: 16, title: '단련자', img: 'char-4' },
  { lv: 23, title: '강자', img: 'char-5' },
  { lv: 31, title: '괴물', img: 'char-6' },
  { lv: 40, title: '전설', img: 'char-7' },
];
export const TIRED_AFTER_DAYS = 3;

export function stageFor(lv) {
  let i = 0;
  STAGES.forEach((s, k) => { if (lv >= s.lv) i = k; });
  return { ...STAGES[i], index: i, next: STAGES[i + 1] || null };
}

// ---------- 계산 ----------
/** 세트 하나가 주동근에 주는 기본 EXP */
function setUnit(we, s) {
  if (we.track === 'cardio') return Math.min(+s.sec || 0, 3600) / 600 * XP.cardioPer10Min || (+s.km > 0 ? XP.cardioPer10Min : 0);
  if (we.track === 'stretch') return XP.stretchSet;
  return s.kind === 'W' ? XP.primarySet * XP.warmupRate : XP.primarySet;
}

/**
 * 하루 단위 부위별 EXP 기록.
 * @param sessions 저장된 세션 목록
 * @param exLookup exId → 종목 정보(primary/secondary 근육 이름). 없으면 기록의 부위로 대신한다
 * @returns {days: [{date, muscles: {id: xp}, sets, sessions, exercises: {id: {exId: xp}}}]}
 */
export function dailyLog(sessions, exLookup = () => null) {
  const map = new Map();
  for (const s of doneSessions(sessions)) {
    const day = map.get(s.date) || { date: s.date, raw: {}, sets: 0, sessions: 0, by: {} };
    day.sessions++;
    for (const we of s.exercises || []) {
      const sets = doneSets(we);
      if (!sets.length) continue;
      const { primary, secondary } = exerciseTargets(exLookup(we.exId), we.part);
      day.sets += sets.filter(x => x.kind !== 'W').length;
      for (const set of sets) {
        const base = setUnit(we, set);
        const give = (id, xp) => {
          if (!(xp > 0)) return;
          day.raw[id] = (day.raw[id] || 0) + xp;
          const by = (day.by[id] ||= {});
          by[we.exId] = (by[we.exId] || 0) + xp;
        };
        primary.forEach(id => give(id, base));
        secondary.forEach(id => give(id, base * XP.secondarySet / XP.primarySet));
      }
    }
    map.set(s.date, day);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).map(d => {
    // 하루 상한을 넘으면 그 부위의 종목별 몫도 같은 비율로 줄인다
    const muscles = {}, exercises = {};
    for (const [id, xp] of Object.entries(d.raw)) {
      const rate = xp > XP.muscleDayCap ? XP.muscleDayCap / xp : 1;
      muscles[id] = xp * rate;
      exercises[id] = Object.fromEntries(Object.entries(d.by[id]).map(([ex, v]) => [ex, v * rate]));
    }
    return { date: d.date, muscles, exercises, sets: d.sets, sessions: d.sessions };
  });
}

const dayPlayerXp = (day, prs = 0) =>
  Math.min(day.sets, XP.playerSetDayCap) * XP.playerPerSet + (day.sessions ? XP.playerPerDay : 0) + prs * XP.playerPerPr;

/**
 * 게임 화면에 필요한 모든 값.
 * @param today 오늘 날짜 키 (테스트에서 고정하기 위해 받는다)
 */
export function computeGrowth(sessions, exLookup, today) {
  const days = dailyLog(sessions, exLookup);
  const prByDate = {};
  computeRecords(sessions).events.forEach(e => { prByDate[e.date] = (prByDate[e.date] || 0) + 1; });

  const muscleXp = Object.fromEntries(MUSCLES.map(m => [m.id, 0]));
  const byExercise = Object.fromEntries(MUSCLES.map(m => [m.id, {}]));
  const lastTrained = {};
  let playerXp = 0, totalSets = 0, totalSessions = 0, weekXp = 0;
  const thisWeek = weekStart(today);
  for (const d of days) {
    for (const [id, xp] of Object.entries(d.muscles)) {
      muscleXp[id] += xp;
      lastTrained[id] = d.date;
      for (const [ex, v] of Object.entries(d.exercises[id])) byExercise[id][ex] = (byExercise[id][ex] || 0) + v;
    }
    const px = dayPlayerXp(d, prByDate[d.date] || 0);
    playerXp += px;
    if (d.date >= thisWeek && d.date <= today) weekXp += px;
    totalSets += d.sets;
    totalSessions += d.sessions;
  }

  const player = levelFrom(playerXp, playerNeed);
  const muscles = Object.fromEntries(MUSCLES.map(m => [m.id, {
    ...levelFrom(muscleXp[m.id], muscleNeed),
    last: lastTrained[m.id] || null,
    top: Object.entries(byExercise[m.id]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([exId, xp]) => ({ exId, xp: Math.round(xp) })),
  }]));
  const groups = Object.fromEntries(GROUPS.map(g => [g.id, Math.floor(g.muscles.reduce((s, id) => s + muscles[id].lv, 0) / g.muscles.length)]));
  const lastDay = days.at(-1)?.date || null;
  const restDays = lastDay ? daysBetween(lastDay, today) : null;
  return {
    player, stage: stageFor(player.lv), muscles, groups,
    totalSets, totalSessions, weekXp: Math.round(weekXp),
    lastDay, restDays, tired: restDays != null && restDays >= TIRED_AFTER_DAYS,
    days,
  };
}

/** 부위 레벨의 주간 추이: 최근 weeks주, 각 주 마지막 날(오늘 이전)의 레벨 */
export function muscleTrend(days, muscleId, today, weeks = 4) {
  const out = [];
  const start = weekStart(today);
  for (let i = weeks - 1; i >= 0; i--) {
    const end = i === 0 ? today : addDays(addDays(start, -7 * i), 6);
    const xp = days.reduce((s, d) => s + (d.date <= end ? d.muscles[muscleId] || 0 : 0), 0);
    out.push({ x: end, y: levelFrom(xp, muscleNeed).lv, xp: Math.round(xp), week: weeks - i });
  }
  return out;
}
