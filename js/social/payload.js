// 서버로 보내는 데이터 만들기 (순수 함수). 세트 원본·신체 정보는 보내지 않고 공유용 요약만 만든다.
import { sessionSummary, doneSessions, doneSets } from '../workout/calc.js';

const round = (n, d = 1) => Math.round((n || 0) * 10 ** d) / 10 ** d;

/** 종목별 대표 세트 문구 (단위는 저장 단위 kg/km/초 그대로, 표시는 화면에서) */
function bestOf(we) {
  const sets = doneSets(we).filter(s => s.kind !== 'W').map(s => ({ kg: +s.kg || 0, reps: +s.reps || 0, sec: +s.sec || 0, km: +s.km || 0 }));
  if (!sets.length) return null;
  if (we.track === 'wr') {
    const top = sets.reduce((a, b) => ((b.kg || 0) > (a.kg || 0) || ((b.kg || 0) === (a.kg || 0) && (b.reps || 0) > (a.reps || 0)) ? b : a));
    return { kg: top.kg ?? 0, reps: top.reps ?? 0 };
  }
  if (we.track === 'bw') return { reps: Math.max(...sets.map(s => s.reps || 0)), kg: Math.max(...sets.map(s => s.kg || 0)) || undefined };
  if (we.track === 'cardio') return { sec: sets.reduce((n, s) => n + (s.sec || 0), 0), km: round(sets.reduce((n, s) => n + (s.km || 0), 0), 2) };
  return { sec: Math.max(...sets.map(s => s.sec || 0)) };
}

/** 완료한 운동 세션 → 피드 게시물 요약 */
export function postFromSession(session, { prEvents = [], visibility = 'friends', note = null, routineCode = null, photo = null } = {}) {
  const sm = sessionSummary(session);
  const exercises = session.exercises
    .map(we => ({ name: we.name, track: we.track, sets: doneSets(we).length, best: bestOf(we) }))
    .filter(x => x.sets > 0);
  return {
    session_id: session.id,
    title: String(session.name || '운동').slice(0, 40),
    workout_date: session.date,
    duration_sec: Math.min(86400, Math.max(0, Math.round(sm.durationSec || 0))),
    exercise_count: exercises.length,
    set_count: sm.sets,
    volume_kg: round(sm.volume, 1),
    cardio_km: round(sm.cardioKm, 2),
    parts: sm.parts,
    exercises,
    prs: prEvents.filter(e => e.sessionId === session.id).map(e => ({ name: e.name, kind: e.kind, value: e.value })),
    routine_code: routineCode || null,
    note: note ? String(note).slice(0, 500) : null,
    photo: photo || null,
    visibility,
  };
}

/** 게시물의 통계 부분만 (기록을 수정했을 때 이미 올린 게시물을 다시 계산하기 위해) */
export function postStats(session, prEvents) {
  const { session_id, title, workout_date, duration_sec, exercise_count, set_count, volume_kg, cardio_km, parts, exercises, prs } = postFromSession(session, { prEvents });
  return { session_id, title, workout_date, duration_sec, exercise_count, set_count, volume_kg, cardio_km, parts, exercises, prs };
}

/** 체크인(운동한 날짜) 목록: 완료한 세션의 id와 날짜만 */
export function checkinsFrom(sessions, since) {
  return doneSessions(sessions).filter(s => !since || s.date >= since).map(s => ({ session_id: s.id, workout_date: s.date }));
}

/** 서버 체크인과 로컬 체크인 비교 → 추가·삭제할 것 */
export function diffCheckins(local, remote) {
  const l = new Map(local.map(x => [x.session_id, x.workout_date]));
  const r = new Map(remote.map(x => [x.session_id, x.workout_date]));
  const add = local.filter(x => r.get(x.session_id) !== x.workout_date);
  const remove = remote.filter(x => l.get(x.session_id) !== x.workout_date).map(x => x.session_id);
  return { add, remove };
}

/** 이번 주(월~일) 운동한 날 수 */
export function weekDays(checkins, userId, from, to) {
  return new Set(checkins.filter(c => c.user_id === userId && c.workout_date >= from && c.workout_date <= to).map(c => c.workout_date)).size;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 서버 게시물과 현재 기록이 다른지 */
export function statsChanged(row, stats) {
  return Object.keys(stats).some(k => {
    const a = row[k], b = stats[k];
    if (typeof b === 'number') return Math.abs(Number(a) - b) > 1e-6;
    return !same(a, b);
  });
}
