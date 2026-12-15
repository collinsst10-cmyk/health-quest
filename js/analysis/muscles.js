// 세트를 근육별 "보조포함 세트(fractional sets)"로 나눈다 — 주동근 1세트, 보조근 0.5세트 (Pelland 외 2024).
// 종목의 주동근·보조근 이름(exerciseDb의 primary/secondary)으로 판단하고, 이름이 없으면 종목의 부위(part)로 대신한다.

export const MUSCLES = {
  chest: { ko: '가슴', group: '가슴' },
  back: { ko: '등', group: '등' },
  frontDelt: { ko: '전면 어깨', group: '어깨' },
  sideDelt: { ko: '측면 어깨', group: '어깨' },
  rearDelt: { ko: '후면 어깨', group: '어깨' },
  quads: { ko: '대퇴사두', group: '하체' },
  hams: { ko: '햄스트링', group: '하체' },
  glutes: { ko: '둔근', group: '하체' },
  calves: { ko: '종아리', group: '하체' },
  biceps: { ko: '이두', group: '팔' },
  triceps: { ko: '삼두', group: '팔' },
  forearms: { ko: '전완', group: '팔' },
  abs: { ko: '복근', group: '복근' },
};

const RULES = [
  [/전면·측면/, ['frontDelt', 'sideDelt']],
  [/대흉/, ['chest']],
  [/광배|대원|능형|승모|기립/, ['back']],
  [/전면 삼각|전면 어깨/, ['frontDelt']],
  [/측면/, ['sideDelt']],
  [/후면/, ['rearDelt']],
  [/^삼각근$|^어깨$/, ['sideDelt']],
  [/대퇴사두/, ['quads']],
  [/햄스트링/, ['hams']],
  [/둔근|이상근/, ['glutes']],
  [/종아리|비복|가자미/, ['calves']],
  [/이두|상완근/, ['biceps']],
  [/삼두/, ['triceps']],
  [/전완|완요골/, ['forearms']],
  [/복직|복사|복횡|코어|^복근$/, ['abs']],
];

const PART_FALLBACK = {
  가슴: ['chest'], 등: ['back'], 어깨: ['sideDelt'], 하체: ['quads'],
  이두: ['biceps'], 삼두: ['triceps'], 전완: ['forearms'], 복근: ['abs'],
};

export function musclesOfName(name) {
  for (const [re, ms] of RULES) if (re.test(String(name).trim())) return ms;
  return [];
}

/** 종목 한 세트가 근육마다 몇 세트로 세어지는가: { chest: 1, triceps: 0.5, ... } */
export function setWeights(ex, part) {
  const out = {};
  const prim = (ex?.primary || []).flatMap(musclesOfName);
  const sec = (ex?.secondary || []).flatMap(musclesOfName);
  if (!prim.length) (PART_FALLBACK[ex?.part || part] || []).forEach(m => prim.push(m));
  sec.forEach(m => { out[m] = 0.5; });
  prim.forEach(m => { out[m] = 1; });
  return out;
}

/** 근비대 세트로 세는 기록 방식 (유산소·버티기·스트레칭은 뺀다) */
export const HYPERTROPHY_TRACKS = new Set(['wr', 'bw', 'assist', 'reps']);
