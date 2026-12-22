// 분석 판정 기준과 근거 — 숫자 기준은 모두 여기 한곳에 두고, 결론 문구마다 어떤 연구에 기대는지 id로 붙인다.
// 기준값은 연구의 평균적인 결과이지 개인의 정답이 아니다. 결론 문구도 "~할 가능성", "~를 권함"으로 쓴다.

export const SOURCES = {
  pelland2024: {
    short: 'Pelland 외 2024 (메타회귀 67편)',
    title: 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gain',
    url: 'https://sportrxiv.org/index.php/server/preprint/view/460',
    note: '보조근 세트는 0.5세트로 세는 방식이 가장 잘 맞음. 볼륨↑ → 근비대·근력↑(수확체감, 근력이 더 빨리 둔화). 볼륨을 맞추면 빈도는 근비대에 거의 무관, 근력에는 +.',
  },
  remmert2025: {
    short: 'Remmert 외 2025 (세션당 세트 메타회귀)',
    title: 'Per-session volume dose-response (FAU, SportRxiv preprint)',
    url: 'https://sportrxiv.org/index.php/server/preprint/view/537',
    note: '근비대 효과는 한 세션 한 부위 약 11 보조포함세트 이후 거의 늘지 않음. 근력은 세션당 약 2세트(고강도)에서 둔화.',
  },
  schoenfeld2017vol: {
    short: 'Schoenfeld 외 2017 (주간 세트 용량-반응)',
    title: 'Dose-response relationship between weekly resistance training volume and increases in muscle mass',
    url: 'https://researchgate.net/profile/Brad-Schoenfeld/publication/305455324_Dose-response_relationship_between_weekly_resistance_training_volume_and_increases_in_muscle_mass_A_systematic_review_and_meta-analysis/links/59dc0269458515e9ab4527d6/Dose-response-relationship-between-weekly-resistance-training-volume-and-increases-in-muscle-mass-A-systematic-review-and-meta-analysis.pdf',
    note: '주 10세트 이상이 그 미만보다 근비대 효과가 큼.',
  },
  bazvalle2022: {
    short: 'Baz-Valle 외 2022 (숙련자 12–20 vs 20+ 세트)',
    title: 'A Systematic Review of the Effects of Different Resistance Training Volumes on Muscle Hypertrophy',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877',
    note: '숙련자 기준 주 12–20세트 권장, 20세트 초과의 추가 이득은 부위별로 불확실.',
  },
  schoenfeld2016freq: {
    short: 'Schoenfeld 외 2016/2019 (빈도 메타분석)',
    title: 'Effects of Resistance Training Frequency on Measures of Muscle Hypertrophy',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27102172/',
    note: '부위당 주 2회 이상이 1회보다 유리하다는 초기 결과, 볼륨을 맞추면 차이가 작아짐(2019 갱신).',
  },
  robinson2024: {
    short: 'Robinson 외 2024 (실패 근접도 메타회귀 55편)',
    title: 'Exploring the Dose–Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy',
    url: 'https://www.fau.edu/newsdesk/articles/muscle-growth-strength-study',
    note: '실패에 가까울수록 근비대↑, 근력은 근접도와 뚜렷한 관계 없음.',
  },
  refalo2023: {
    short: 'Refalo 외 2023 (실패 vs 비실패 메타분석)',
    title: 'Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9935748',
    note: '볼륨이 같으면 완전 실패와 실패 직전(비실패)의 근비대 차이는 작음 — 매 세트 실패는 필수 아님.',
  },
  halperin2022: {
    short: 'Halperin 외 2022 (RIR 예측 정확도)',
    title: 'Accuracy in predicting repetitions to task failure in resistance exercise',
    url: 'https://sportrxiv.org/index.php/server/preprint/view/67',
    note: '사람들은 남은 반복을 평균 약 1회 적게 말함(실제로 더 할 수 있었음), 개인차 ±1.5회.',
  },
  schoenfeld2017load: {
    short: 'Schoenfeld 외 2017 (저중량 vs 고중량)',
    title: 'Strength and hypertrophy adaptations between low- vs. high-load resistance training',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28834797/',
    note: '근비대는 넓은 반복 범위에서 비슷(실패 근처까지 할 때), 1RM 근력은 고중량이 유리.',
  },
  singer2024: {
    short: 'Singer 외 2024 (휴식 시간 베이지안 메타분석)',
    title: 'Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy',
    url: 'https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full',
    note: '60초 초과 휴식이 근비대에 약간 유리, 90초를 넘으면 추가 이득은 뚜렷하지 않음.',
  },
  schoenfeld2016rest: {
    short: 'Schoenfeld 외 2016 (휴식 3분 vs 1분)',
    title: 'Longer Interset Rest Periods Enhance Muscle Strength and Hypertrophy in Resistance-Trained Men',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26605807/',
    note: '숙련자 복합 운동에서 3분 휴식이 1분보다 근력·일부 근비대에 유리.',
  },
  plotkin2022: {
    short: 'Plotkin 외 2022 (무게 vs 반복 늘리기)',
    title: 'Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903',
    note: '무게를 올리든 반복을 늘리든 근비대는 비슷, 1RM은 무게 올리기가 약간 유리.',
  },
  epley: {
    short: '1RM 추정식 정확도 (Reynolds 2006 · DiStasio 2014)',
    title: 'Prediction of one repetition maximum strength from multiple repetition maximum testing',
    url: 'https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf',
    note: '추정 1RM은 실패 근처의 낮은 반복(대략 10회 이하)에서 정확하고, 반복이 많을수록 오차가 커짐.',
  },
  steele2022: {
    short: 'Steele 외 2022 (14,690명 장기 근력 추이)',
    title: 'Long-Term Time-Course of Strength Adaptation to Minimal Dose Resistance Training',
    url: 'https://pure.solent.ac.uk/en/publications/long-term-time-course-of-strength-adaptation-to-minimal-dose-resi/',
    note: '근력은 첫해 30–50% 늘고 1–2년 사이 증가 속도가 크게 줄어듦(점근적).',
  },
  bell2023: {
    short: 'Bell 외 2023 (디로드 델파이 합의)',
    title: 'Integrating Deloading into Strength and Physique Sports Training Programmes: An International Delphi Consensus Approach',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/',
    note: '디로드 = 훈련 스트레스를 줄이는 기간. 주로 세트·반복·일수를 줄이고, 볼륨을 줄이면 강도는 유지 가능. 보통 4–6주마다, 약 1주.',
  },
  impellizzeri2020: {
    short: 'Impellizzeri 외 2020 (ACWR 비판)',
    title: 'Training Load and Its Role in Injury Prevention, Part 2: Conceptual and Methodologic Pitfalls',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7534938',
    note: '급성:만성 부하 비율(ACWR)은 부상 예측 근거가 약함 — 이 앱은 부상 위험 점수를 만들지 않는다.',
  },
  spiering2021: {
    short: 'Spiering 외 2021 (유지에 필요한 최소량)',
    title: 'Maintaining physical performance: the minimal dose of exercise needed to preserve endurance and strength over time',
    url: 'https://pubmed.ncbi.nlm.nih.gov/33629972',
    note: '젊은 성인은 주 1회, 운동당 1세트라도 무게(강도)를 유지하면 최대 32주까지 근력·근육량 유지.',
  },
  encarnacao2022: {
    short: 'Encarnação 외 2022 (디트레이닝 리뷰)',
    title: 'Effects of Detraining on Muscle Strength and Hypertrophy Induced by Resistance Training: A Systematic Review',
    url: 'https://www.mdpi.com/2813-0413/1/1/1',
    note: '3주 정도 쉬면 변화가 거의 없고, 근력은 수개월 동안 상당 부분 남음. 근육량은 근력보다 빨리 줄 수 있음.',
  },
  iraki2019: {
    short: 'Iraki 외 2019 (오프시즌 영양 리뷰)',
    title: 'Nutrition Recommendations for Bodybuilders in the Off-Season: A Narrative Review',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6680710',
    note: '증량기 체중 증가 주 0.25–0.5%(초·중급), 숙련자는 약 0.25%. 단백질 1.6–2.2 g/kg/일.',
  },
  helms2014: {
    short: 'Helms 외 2014 (감량기 권고)',
    title: 'Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4033492/',
    note: '감량은 주 0.5–1% 체중 감소가 근육 보존에 유리.',
  },
  schumann2022: {
    short: 'Schumann 외 2022 (근력+유산소 병행 메타분석)',
    title: 'Compatibility of Concurrent Aerobic and Strength Training for Skeletal Muscle Size and Function: An Updated Systematic Review and Meta-Analysis',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8891239/',
    note: '유산소를 병행해도 근비대·최대 근력은 줄지 않음. 폭발적 근력은 같은 세션에 붙여 하면 약간 손해.',
  },
  who2020: {
    short: 'WHO 신체활동 지침 2020',
    title: 'WHO guidelines on physical activity and sedentary behaviour',
    url: 'https://www.ncbi.nlm.nih.gov/books/NBK566048/',
    note: '성인: 중강도 유산소 주 150–300분(또는 고강도 75–150분), 모든 주요 근육 근력 운동 주 2일 이상.',
  },
  kassiano2022: {
    short: 'Kassiano 외 2022 (운동 종목 바꾸기)',
    title: 'Does Varying Resistance Exercises Promote Superior Muscle Hypertrophy and Strength Gains? A Systematic Review',
    url: 'https://pubmed.ncbi.nlm.nih.gov/35438660/',
    note: '계획된 적당한 종목 변화는 부위별 고른 성장에 도움, 너무 잦은 무작위 교체는 오히려 손해일 수 있음.',
  },
};

/** 판정 기준 (주간 = 최근 7일, 세트 = 웜업 뺀 본 세트, 보조근은 0.5세트) */
export const T = {
  weeklySets: { mev: 4, efficient: 10, standard: 20 }, // <4 최소 미만, 4–10 효율 구간, 10–20 표준, >20 고볼륨(수확체감)
  sessionSetsCap: 11, // 한 세션 한 부위 (보조포함) — 넘으면 나눠 하기 권함
  strengthHeavyRepsMax: 6, // 근력용 "무거운 세트" = 6회 이하 또는 추정 1RM의 80% 이상
  strengthHeavyPct: 0.8,
  e1rmMaxReps: 10, // 추세 계산에 쓰는 세트 (반복 10 이하만)
  trendMinExposures: 4,
  trendMinSpanDays: 14,
  trendWindowDays: 56,
  trendFlatPctPerWeek: 0.5, // ±0.5%/주 안이면 유지(정체 후보)
  plateauWeeks: 4, // 이 기간 동안 PR 없고 4회 이상 했으면 정체
  fatigueDropPct: 0.05, // 최근 최고 대비 5% 넘게 떨어진 회차가 연속 2번
  restCompoundMin: 90, // 복합 운동 휴식 (초) — 이보다 짧으면 알림
  restIsolationMin: 60,
  restLongMax: 300,
  spikeRatio: 1.5, // 이번 주 세트 / 지난 4주 평균
  bulkRate: [0.25, 0.5], // %/주
  cutRate: [0.5, 1.0],
  breakInfoDays: 10,
  breakReturnDays: 21,
  randomVarietyShare: 0.5,
};
