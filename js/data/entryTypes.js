// 기록 종류 정의 — 입력 필드와 표시 문구만 담당한다.
// 경험치 계산은 js/game/rules.js 에서 일괄 처리한다 (입력값을 저장하고 점수는 항상 다시 계산).

export const INTENSITIES = ['가볍게', '보통', '힘들게'];

const setsText = sets => (sets || []).filter(s => +s.reps > 0)
  .map(s => (+s.kg > 0 ? `${+s.kg}×${+s.reps}` : `${+s.reps}회`)).join(' · ');

export const ENTRY_TYPES = {
  workout: {
    label: '운동', icon: '🏋️',
    title: d => d.name || d.kind || '운동',
    sub: d => [d.part, setsText(d.sets), d.minutes && `${d.minutes}분`, d.intensity, d.note].filter(Boolean).join(' · '),
  },
  meal: {
    label: '식단', icon: '🍱',
    fields: [
      { k: 'meal', label: '끼니', type: 'select', options: ['아침', '점심', '저녁', '간식'] },
      { k: 'menu', label: '메뉴', type: 'text', placeholder: '예: 닭가슴살 샐러드', required: true },
      { k: 'kcal', label: '칼로리(선택)', type: 'number', min: 0 },
      { k: 'protein', label: '단백질 g(선택)', type: 'number', min: 0 },
    ],
    title: d => `${d.meal} · ${d.menu}`,
    sub: d => [d.kcal && `${d.kcal} kcal`, d.protein && `단백질 ${d.protein}g`].filter(Boolean).join(' · '),
  },
  water: {
    label: '물', icon: '💧',
    fields: [{ k: 'cups', label: '컵 수 (1컵 = 250ml)', type: 'number', min: 1, required: true, value: 1 }],
    title: d => `물 ${d.cups}컵`,
    sub: d => `${d.cups * 250}ml`,
  },
  sleep: {
    label: '수면', icon: '😴',
    fields: [
      { k: 'hours', label: '수면 시간(시간)', type: 'number', min: 0, step: 0.5, required: true },
      { k: 'quality', label: '수면 질', type: 'select', options: ['보통', '좋음', '나쁨'] },
    ],
    title: d => `수면 ${d.hours}시간`,
    sub: d => (d.quality ? `수면 질: ${d.quality}` : ''),
  },
  weight: {
    label: '체중', icon: '⚖️',
    fields: [
      { k: 'kg', label: '체중(kg)', type: 'number', min: 0, step: 0.1, required: true },
      { k: 'fat', label: '체지방률 %(선택)', type: 'number', min: 0, step: 0.1 },
    ],
    title: d => `체중 ${d.kg}kg`,
    sub: d => (d.fat ? `체지방 ${d.fat}%` : ''),
  },
  mood: {
    label: '컨디션', icon: '🙂',
    fields: [
      { k: 'level', label: '컨디션', type: 'select', options: ['😄 최고', '🙂 좋음', '😐 보통', '😩 피곤', '🤒 아픔'] },
      { k: 'note', label: '한 줄 메모', type: 'text', wide: true },
    ],
    title: d => d.level,
    sub: d => d.note || '',
  },
};

export const isValidEntry = x => !!(x && ENTRY_TYPES[x.type] && typeof x.date === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.data && typeof x.data === 'object');
