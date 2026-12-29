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
// 흰 배경 그림(2026-12-29 사용자가 만든 그림, 8:5, 사람은 오른쪽)
export const bodyPartImage = id => `./assets/workout/body-parts/${id}.webp`;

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

/** 운동 시범 그림은 공통 라이브러리(assets/exercises · js/ui/exerciseImage.js)에서 가져온다.
 *  새 그림을 만들 때 쓰는 기본 프롬프트 (관리자 요청 파일과 tools/exercise-images.mjs 가 함께 쓴다) */
export function exerciseImagePrompt(ex) {
  const name = ex.en ? `${ex.en} (${ex.ko})` : ex.ko;
  // 기존 시범 그림(데드리프트·랫풀다운·바벨로우·풀업·친업)과 같은 화풍으로 맞춘다
  return `${name} 운동 시범 그림. 같은 인물이 시작 자세부터 끝 자세까지 2~4단계로 왼쪽에서 오른쪽으로 나란히 서서 동작을 보여 줌. `
    + '인물: 20대 한국인 남성, 짧은 검은 머리, 탄탄한 근육질, 몸에 붙는 검정 반팔 티셔츠·검정 반바지·흰 운동화. '
    + '반실사 3D 렌더 일러스트, 부드러운 스튜디오 조명, 순백 배경, 발밑 옅은 그림자. 장비는 실제 헬스장 기구 그대로(검정 원판·크롬 바). '
    + '정확한 자세, 전신이 잘리지 않게. 글자·숫자·로고·워터마크·화살표 없음. 가로 2:1.';
}

/**
 * 유산소 기록 항목 — 운동마다 실제로 잴 수 있는 값만 보여 준다.
 * min: 시간(분), km: 거리, kmh: 평균 속도, incline: 경사도(%)
 */
const CARDIO_FIELDS = {
  treadmill: ['min', 'km', 'kmh', 'incline'],
  'stair-climber': ['min'],
  'jump-rope': ['min'],
  'battle-rope': ['min'],
  'assault-bike': ['min', 'km'],
};
export const cardioFields = exId => CARDIO_FIELDS[exId] || ['min', 'km'];
