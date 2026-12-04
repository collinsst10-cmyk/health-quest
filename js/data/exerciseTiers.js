// 추천 운동 등급 (S·A·B·C) — 근육을 키우는 데(근비대) 얼마나 효율적인가.
// 2024~2025년 공개된 근거 기반 운동 순위(Jeff Nippard "Ranked by Science" 부위별 영상과 이를 정리한 기사,
// Built With Science 복근 순위)를 모아 앱에 있는 종목에 맞춰 정했다. 출처끼리 다른 종목은 많이 겹치는 쪽으로 정하고 이유에 적었다.
// 기준: ① 근육이 늘어난 자세에서도 힘이 걸리는가 ② 자세가 안정적이라 목표 근육에 집중하기 쉬운가 ③ 무게·횟수를 늘려 가기 쉬운가
// 유산소·전신은 근비대 대신 따로 적은 기준으로 정했다. 스트레칭은 등급을 매기지 않는다.

import { TIERS_MORE } from './exerciseMore.js';

export const TIER_INFO = {
  S: { label: 'S급', desc: '먼저 고르면 좋은 운동' },
  A: { label: 'A급', desc: '아주 좋은 선택' },
  B: { label: 'B급', desc: '괜찮지만 더 나은 대안이 있음' },
  C: { label: 'C급', desc: '보조로 가끔' },
};
export const TIER_ORDER = ['S', 'A', 'B', 'C'];

/** 종목 id → [등급, 짧은 이유] */
export const TIERS = {
  // 가슴
  'chest-press-machine': ['S', '안정적이라 가슴에만 집중, 무게 올리기 쉬움'],
  'cable-fly': ['S', '팔을 벌린 늘어난 자세에서도 끝까지 긴장 유지'],
  'bench-press': ['A', '무게를 꾸준히 늘리기 좋은 기본 운동 (출처에 따라 A~B)'],
  'incline-bench-press': ['A', '윗가슴까지 고르게, 무게 늘리기 쉬움'],
  'incline-db-press': ['A', '덤벨이라 가동 범위가 넓고 윗가슴 자극'],
  'db-bench-press': ['A', '바벨보다 깊게 내려가 가슴이 잘 늘어남'],
  'smith-bench-press': ['A', '궤도가 고정돼 안전하게 한계까지'],
  'pec-deck': ['A', '플라이 동작을 안정적으로'],
  dips: ['A', '아랫가슴·삼두에 강하게, 어깨가 불편하면 피하기'],
  'push-up': ['C', '무게를 늘리기 어려워 근육 키우기엔 한계'],
  // 등
  'lat-pulldown': ['S', '광배근을 늘어난 자세까지 안정적으로'],
  'seated-row': ['S', '등 가운데·광배를 고르게, 무게 조절 쉬움'],
  't-bar-row': ['A', '가슴을 대고 하면 허리 부담 없이 등에 집중'],
  'pull-up': ['A', '광배근에 아주 좋지만 횟수·무게 조절이 어려움'],
  'chin-up': ['A', '광배와 이두를 함께, 풀업보다 쉬움'],
  'db-row': ['A', '한 팔씩 깊게 당겨 광배가 잘 늘어남'],
  'barbell-row': ['B', '좋은 운동이지만 허리가 먼저 지치기 쉬움'],
  'back-extension': ['B', '척추기립근·엉덩이 보조 운동'],
  deadlift: ['C', '힘은 세지지만 등 근육 키우기엔 피로 대비 효율이 낮음'],
  // 어깨
  'cable-lateral-raise': ['S', '측면 어깨에 처음부터 끝까지 고른 긴장'],
  'shoulder-press-machine': ['A', '안정적으로 앞·옆 어깨를 무겁게'],
  'db-shoulder-press': ['A', '가동 범위가 넓은 기본 프레스'],
  'overhead-press': ['A', '무게를 늘리기 좋은 기본 운동, 허리 젖히지 않기'],
  'lateral-raise': ['B', '아래쪽에서 힘이 거의 안 걸려 케이블보다 아쉬움'],
  'rear-delt-fly': ['B', '후면 어깨용, 머신·케이블이면 더 좋음'],
  'face-pull': ['B', '후면 어깨·어깨 건강 보조'],
  // 하체
  'hack-squat': ['S', '등을 기대 안정적으로 허벅지 앞을 깊게'],
  squat: ['S', '허벅지·엉덩이 전체를 무겁게, 기본 중의 기본'],
  'bulgarian-split-squat': ['S', '한 다리씩 깊게, 엉덩이·허벅지 앞 모두'],
  'leg-press': ['A', '허리 부담 적게 무게를 많이'],
  'leg-extension': ['A', '엉덩이가 고정돼 허벅지 앞만 집중'],
  'front-squat': ['A', '허벅지 앞 위주, 상체를 세워서'],
  'romanian-deadlift': ['A', '햄스트링을 늘어난 자세까지 무겁게'],
  'leg-curl': ['A', '햄스트링 고립, 앉아서 하는 기구면 더 좋음'],
  'hip-thrust': ['A', '엉덩이를 무겁게, 다만 늘어난 자세 자극은 적음'],
  lunge: ['B', '허벅지보다 엉덩이 운동에 가까움'],
  'goblet-squat': ['B', '자세 익히기 좋지만 무게 한계가 빠름'],
  'calf-raise': ['B', '종아리는 맨 아래에서 잠깐 멈추며 깊게'],
  // 팔 (이두·삼두)
  'cable-curl': ['S', '몸 뒤에서 당기면(베이지안 컬) 늘어난 자세에서도 긴장'],
  'preacher-curl': ['S', '반동 없이 이두를 늘어난 자세까지'],
  'db-curl': ['A', '인클라인 벤치에 앉아 하면 더 좋음'],
  'hammer-curl': ['A', '상완근·전완까지 함께'],
  'barbell-curl': ['B', '무겁게 가능하지만 반동이 들어가기 쉬움'],
  'overhead-triceps-ext': ['S', '머리 위로 팔을 올려 삼두 긴 갈래를 늘린 채로'],
  'triceps-pushdown': ['A', '안정적인 삼두 기본, 줄보다 바가 무게 늘리기 쉬움'],
  'skull-crusher': ['A', '삼두를 무겁게, 팔꿈치가 아프면 가볍게'],
  'close-grip-bench': ['A', '삼두를 무겁게, 가슴도 함께'],
  'bench-dips': ['B', '맨몸이라 쉽지만 어깨 앞이 불편할 수 있음'],
  // 복근
  'cable-crunch': ['S', '무게를 늘려 갈 수 있는 복근 운동'],
  'hanging-leg-raise': ['A', '골반을 말아 올리면 아랫배까지, 다리만 들면 효과 적음'],
  'ab-wheel': ['A', '복근이 늘어난 자세에서 강하게'],
  crunch: ['B', '쉽지만 무게를 늘리기 어려움'],
  plank: ['C', '버티는 힘은 늘지만 복근을 키우진 못함'],
  'russian-twist': ['C', '복근 자극이 적고 허리를 비틀어 부담'],
  // 전신 — 힘·체력 기준 (근비대용으로는 부위 운동이 더 낫다)
  'kettlebell-swing': ['A', '엉덩이·햄스트링 힘과 체력을 함께'],
  'clean-and-press': ['B', '전신 힘·폭발력, 자세를 먼저 익히기'],
  thruster: ['B', '하체와 어깨를 한 번에, 짧고 강하게'],
  burpee: ['C', '체력용, 근육 키우는 효과는 적음'],
  // 유산소 — 근력 운동과 같이 할 때 기준 (하체 근력 방해가 적고, 관절 부담이 적고, 강도 조절이 쉬운가)
  cycle: ['S', '다리 근력 운동을 가장 덜 방해하고 관절 충격이 거의 없음'],
  'rowing-machine': ['A', '전신을 쓰고 관절 충격이 적음'],
  'stair-climber': ['A', '짧은 시간에 심박을 높이고 엉덩이까지'],
  treadmill: ['A', '경사를 올려 걸으면 관절 부담 적게'],
  walking: ['B', '회복일·초보자에게 부담 없이'],
  'outdoor-run': ['B', '심폐에 좋지만 다리 근력 운동과 겹치면 회복이 늦음'],
  'jump-rope': ['C', '짧게 강하게는 좋지만 발목·종아리 충격'],
};

Object.assign(TIERS, TIERS_MORE); // 2차 확장 종목 (exerciseMore.js)

export const tierOf = id => TIERS[id] || null;

/** 추천 근거 — 화면 맨 아래 「추천 근거」에 보인다 */
export const TIER_BASIS = {
  default: '근육을 키우는 효율로 매겼어요: 근육이 늘어난 자세에서도 힘이 걸리는지, 자세가 안정적인지, 무게를 늘려 가기 쉬운지.',
  cardio: '근력 운동과 함께 할 때 기준이에요: 다리 근력 운동을 덜 방해하고, 관절 부담이 적고, 강도를 조절하기 쉬운지.',
  'full-body': '전신 운동은 힘·체력 기준이에요. 근육을 키우려면 부위별 운동이 더 효율적이에요.',
};

/** 부위별 출처 (기사 제목은 원문 그대로) */
export const TIER_SOURCES = {
  chest: [['Jeff Nippard, The Best And Worst Chest Exercises (Ranked By Science) 정리 · BarBend', 'https://barbend.com/news/jeff-nippard-ranks-chest-exercises-for-hypertrophy/']],
  back: [['Jeff Nippard, The Best And Worst Back Exercises (Ranked By Science) 정리 · BarBend', 'https://barbend.com/news/jeff-nippard-ranks-best-and-worst-back-exercises/']],
  shoulders: [['Jeff Nippard 어깨 운동 순위 정리 · BarBend', 'https://barbend.com/news/best-worst-shoulder-exercises-tier-list/']],
  legs: [['Jeff Nippard 허벅지 앞 운동 순위 정리 · BarBend', 'https://barbend.com/news/best-quad-exercises-ranking-best-to-worst-jeff-nippard/'], ['부위별 최고 운동 정리 · BoxRox', 'https://www.boxrox.com/best-exercises-for-every-muscle-jeff-nippard/']],
  arms: [['Jeff Nippard 이두 운동 순위 정리 · BarBend', 'https://barbend.com/jeff-nippard-ranks-best-and-worst-biceps-exercises'], ['Jeff Nippard 삼두 운동 순위 정리 · BarBend', 'https://barbend.com/news/jeff-nippard-ranks-best-and-worst-triceps-exercises/']],
  abs: [['Built With Science 복근 운동 순위', 'https://builtwithscience.com/fitness-tips/best-ab-exercises/'], ['운동과학자의 복근 운동 순위 · T3', 'https://www.t3.com/active/an-exercise-scientist-ranks-every-ab-exercise-and-the-worst-one-may-surprise-you']],
  cardio: [['근력·유산소 병행 메타분석: 달리기는 방해, 사이클은 방해 적음 (Wilson 외 2012)', 'https://pubmed.ncbi.nlm.nih.gov/22002517/'],
    ['후속 메타분석: 종류와 관계없이 방해가 크지 않음 (Schumann 외 2021, Sports Medicine)', 'https://link.springer.com/article/10.1007/s40279-021-01587-7']],
  'full-body': [['부위별 최고 운동 정리 · BoxRox', 'https://www.boxrox.com/best-exercises-for-every-muscle-jeff-nippard/']],
};
