// 운동 부위 선택 — 부위 카드 8종과 부위별 종목 묶음, 기구 유형, 운동 이미지, 유산소 기록 항목.
// 종목 자체는 exerciseDb(기본 제공)·catalog(관리자)·사용자 지정 종목을 그대로 쓰고, 여기서는 묶는 기준만 정한다.

/** 부위 카드. part: 종목의 부위 값, cardio: 유산소 종목 묶음 */
export const BODY_PARTS = [
  { id: 'chest', ko: '가슴', en: 'CHEST', parts: ['가슴'] },
  { id: 'back', ko: '등', en: 'BACK', parts: ['등'] },
  { id: 'shoulders', ko: '어깨', en: 'SHOULDERS', parts: ['어깨'] },
  { id: 'legs', ko: '하체', en: 'LEGS', parts: ['하체'] },
  { id: 'arms', ko: '팔', en: 'ARMS', parts: ['이두', '삼두', '전완'] },
  { id: 'abs', ko: '복근', en: 'ABS', parts: ['복근'] },
  { id: 'cardio', ko: '유산소', en: 'CARDIO', cardio: true },
  { id: 'full-body', ko: '전신', en: 'FULL BODY', parts: ['전신'] },
];

export const bodyPartById = id => BODY_PARTS.find(p => p.id === id) || null;
export const bodyPartImage = id => `./assets/workout/body-parts/${id}.jpg`;

/** 이 종목이 부위 카드에 속하는가. 유산소 종목은 유산소 카드에만 둔다 */
export function inBodyPart(ex, bp) {
  if (!bp) return false;
  if (bp.cardio) return ex.type === 'cardio';
  return ex.type !== 'cardio' && bp.parts.includes(ex.part);
}

/** 종목이 속한 부위 카드 (기록 화면 상단 표시용) */
export const bodyPartOf = ex => BODY_PARTS.find(bp => inBodyPart(ex, bp)) || null;

/** 기구 유형: 프리웨이트 / 머신 / 맨몸 / 기타 */
export const EQUIP_KINDS = { free: '프리웨이트', machine: '머신', body: '맨몸', other: '기타' };
export function equipKind(ex) {
  if (['바벨', '덤벨', '케틀벨'].includes(ex.equip)) return 'free';
  if (['머신', '케이블', '스미스 머신', '유산소 기구'].includes(ex.equip)) return 'machine';
  if (ex.equip === '맨몸') return 'body';
  return 'other';
}

/** 제공된 운동 시범 이미지 (없는 종목은 기존 공통 썸네일을 쓴다) */
export const EXERCISE_IMAGES = {
  'bench-press': 'bench-press.jpg',
  'incline-db-press': 'incline-dumbbell-press.jpg',
  'lat-pulldown': 'lat-pulldown.webp',
  'barbell-row': 'barbell-row.webp',
  squat: 'squat.jpg',
  deadlift: 'deadlift.webp',
  'pull-up': 'pull-up.webp',
  'chin-up': 'chin-up.webp',
};
export const exerciseImage = id => (EXERCISE_IMAGES[id] ? `./assets/workout/exercises/${EXERCISE_IMAGES[id]}` : '');

/**
 * 유산소 기록 항목 — 운동마다 실제로 잴 수 있는 값만 보여 준다.
 * min: 시간(분), km: 거리, kmh: 평균 속도, incline: 경사도(%)
 */
const CARDIO_FIELDS = {
  treadmill: ['min', 'km', 'kmh', 'incline'],
  'stair-climber': ['min'],
  'jump-rope': ['min'],
};
export const cardioFields = exId => CARDIO_FIELDS[exId] || ['min', 'km'];
