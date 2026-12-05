// 슈퍼세트 — 같은 묶음(we.ss)의 운동을 번갈아 한다 (순수 함수).
// 묶음 안에서는 한 세트를 마치면 쉬지 않고 다음 운동으로, 묶음의 마지막 운동까지 한 바퀴 돌면 휴식한다.

const pending = we => (we.sets || []).some(s => !s.done);

/** 이 운동이 속한 묶음의 운동들 (세션 순서). 묶음이 없거나 혼자면 빈 배열 */
export function groupOf(session, we) {
  if (!we?.ss) return [];
  const g = session.exercises.filter(x => x.ss === we.ss);
  return g.length > 1 ? g : [];
}

/** 방금 세트를 마친 운동 다음에 쉬지 않고 이어갈 묶음 안 운동. 없으면 null (한 바퀴 끝 → 휴식) */
export function nextInRound(session, we) {
  const g = groupOf(session, we);
  const i = g.findIndex(x => x.id === we.id);
  return i < 0 ? null : g.slice(i + 1).find(pending) || null;
}

/** 휴식 뒤에 할 운동: 묶음의 첫 남은 운동 (없으면 null) */
export function roundStart(session, we) {
  return groupOf(session, we).find(pending) || null;
}

/** 묶음 이름 A·B·C… (세션에서 묶음이 처음 나오는 순서) */
export function groupLetter(session, we) {
  if (!groupOf(session, we).length) return '';
  const ids = [];
  session.exercises.forEach(x => { if (x.ss && groupOf(session, x).length && !ids.includes(x.ss)) ids.push(x.ss); });
  return String.fromCharCode(65 + ids.indexOf(we.ss));
}

/** a와 b를 한 묶음으로 (둘 중 하나가 이미 묶음이면 그 묶음에 합친다). 묶음 운동은 붙어 있게 옮긴다. session을 직접 바꾼다 */
export function link(session, aId, bId, newId) {
  const a = session.exercises.find(x => x.id === aId);
  const b = session.exercises.find(x => x.id === bId);
  if (!a || !b || a === b) return false;
  const gid = a.ss || b.ss || newId;
  const merge = [a.ss, b.ss].filter(Boolean);
  session.exercises.forEach(x => { if (x === a || x === b || (x.ss && merge.includes(x.ss))) x.ss = gid; });
  // 묶음 운동을 첫 운동 자리에 순서대로 모은다 (방금 묶은 b는 a 바로 뒤)
  const members = session.exercises.filter(x => x.ss === gid && x !== b);
  members.splice(members.indexOf(a) + 1, 0, b);
  const at = session.exercises.findIndex(x => x.ss === gid);
  const rest = session.exercises.filter(x => x.ss !== gid);
  const before = session.exercises.slice(0, at).filter(x => x.ss !== gid).length;
  session.exercises = [...rest.slice(0, before), ...members, ...rest.slice(before)];
  return true;
}

/** 이 운동을 묶음에서 뺀다. 남은 운동이 하나면 그 묶음도 푼다 */
export function unlink(session, weId) {
  const we = session.exercises.find(x => x.id === weId);
  if (!we?.ss) return false;
  const gid = we.ss;
  delete we.ss;
  const left = session.exercises.filter(x => x.ss === gid);
  if (left.length < 2) left.forEach(x => { delete x.ss; });
  return true;
}
