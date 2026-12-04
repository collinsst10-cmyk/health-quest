// 운동 종목 데이터베이스 — 기본 제공 종목. 사용자 지정 종목은 저장소(zt.exercises.custom.v1)에 따로 저장된다.
// track: 기록 방식 (입력 UI가 이 값에 따라 자동으로 바뀐다)
//   wr = 중량 × 횟수, bw = 추가 중량 + 횟수, hold = 시간(초), cardio = 시간 + 거리, stretch = 시간(초)

import { RAW_MORE } from './exerciseMore.js';

export const TYPES = {
  weight: { label: '웨이트', track: 'wr' },
  bodyweight: { label: '맨몸', track: 'bw' },
  cardio: { label: '유산소', track: 'cardio' },
  stretch: { label: '스트레칭', track: 'stretch' },
  other: { label: '기타', track: 'wr' },
};

export const PARTS = ['가슴', '등', '어깨', '하체', '이두', '삼두', '전완', '복근', '전신'];
export const EQUIPMENT = ['바벨', '덤벨', '머신', '케이블', '스미스 머신', '케틀벨', '맨몸', '밴드', '유산소 기구', '기타'];

export const MOVEMENTS = { compound: '복합관절', isolation: '단일관절', cardio: '유산소', mobility: '가동성 및 스트레칭' };

export const TRACKS = {
  wr: { label: '중량 · 횟수', fields: ['kg', 'reps'] },
  bw: { label: '추가 중량 · 횟수', fields: ['kg', 'reps'] },
  reps: { label: '횟수', fields: ['reps'] },
  assist: { label: '보조 중량 · 횟수', fields: ['kg', 'reps'] },
  hold: { label: '시간', fields: ['sec'] },
  cardio: { label: '시간 · 거리', fields: ['min', 'km'] },
  stretch: { label: '시간', fields: ['sec'] },
};

const MUSCLE_PATTERNS = {
  가슴: /대흉|가슴/, 등: /광배|승모|능형|기립|등/, 어깨: /삼각|회전근개|어깨/,
  이두: /이두|상완근/, 삼두: /삼두/, 전완: /전완|완요골/, 하체: /대퇴|햄스트링|둔근|종아리|내전근|하체/,
  복근: /코어|복직|복사/,
};

export function exerciseMovement(ex) {
  if (Object.hasOwn(MOVEMENTS, ex.movement)) return ex.movement;
  if (ex.type === 'cardio') return 'cardio';
  if (ex.type === 'stretch') return 'mobility';
  return /curl|fly|raise|extension|pushdown|pec-deck/.test(ex.id) ? 'isolation' : 'compound';
}

export function muscleGroups(muscles) {
  return PARTS.filter(part => MUSCLE_PATTERNS[part] && muscles.some(m => MUSCLE_PATTERNS[part].test(m)));
}

export function exerciseParts(ex) {
  return [...new Set([ex.part, ...muscleGroups([...ex.primary, ...ex.secondary])])];
}

// [id, 한글명, 영문명, 유형, 부위, 기구, 주동근, 보조근, 방법(문장 | 구분), 기본 휴식(초), track 재정의]
const RAW = [
  // 가슴
  ['bench-press', '벤치프레스', 'Bench Press', 'weight', '가슴', '바벨', '대흉근', '삼두근, 전면 삼각근', '벤치에 누워 견갑을 모으고 발로 바닥을 민다|바를 가슴 중앙으로 내렸다가 팔을 펴며 밀어 올린다', 150],
  ['incline-bench-press', '인클라인 벤치프레스', 'Incline Bench Press', 'weight', '가슴', '바벨', '대흉근 상부', '전면 삼각근, 삼두근', '벤치를 30~45도로 세운다|바를 쇄골 아래로 내렸다가 밀어 올린다', 120],
  ['db-bench-press', '덤벨 벤치프레스', 'Dumbbell Bench Press', 'weight', '가슴', '덤벨', '대흉근', '삼두근, 전면 삼각근', '덤벨을 가슴 옆에서 시작한다|팔꿈치를 45도로 유지하며 밀어 올린다', 120],
  ['incline-db-press', '인클라인 덤벨프레스', 'Incline Dumbbell Press', 'weight', '가슴', '덤벨', '대흉근 상부', '전면 삼각근, 삼두근', '벤치를 30~45도로 세운다|덤벨을 위쪽 가슴 방향으로 밀어 올린다', 120],
  ['chest-press-machine', '체스트 프레스 머신', 'Chest Press Machine', 'weight', '가슴', '머신', '대흉근', '삼두근', '손잡이가 가슴 중앙 높이에 오도록 시트를 맞춘다|가슴을 펴고 앞으로 민다', 90],
  ['cable-fly', '케이블 플라이', 'Cable Fly', 'weight', '가슴', '케이블', '대흉근', '전면 삼각근', '팔꿈치를 살짝 굽힌 채 고정한다|큰 원을 그리듯 손을 몸 앞에서 모은다', 75],
  ['pec-deck', '펙덱 플라이', 'Pec Deck Fly', 'weight', '가슴', '머신', '대흉근', '전면 삼각근', '등을 패드에 붙인다|팔을 모으며 가슴을 수축한다', 75],
  ['smith-bench-press', '스미스 벤치프레스', 'Smith Machine Bench Press', 'weight', '가슴', '스미스 머신', '대흉근', '삼두근', '바가 가슴 중앙에 오도록 벤치를 놓는다|가슴까지 내렸다가 밀어 올린다', 120],
  ['dips', '딥스', 'Dips', 'bodyweight', '가슴', '맨몸', '대흉근 하부', '삼두근, 전면 삼각근', '평행봉에서 몸을 살짝 앞으로 숙인다|어깨가 팔꿈치 높이까지 내려갔다가 밀어 올린다', 90],
  ['push-up', '푸시업', 'Push-up', 'bodyweight', '가슴', '맨몸', '대흉근', '삼두근, 코어', '손을 어깨너비보다 조금 넓게 짚는다|몸통을 일직선으로 유지하며 가슴을 바닥 가까이 내린다', 60],
  // 등
  ['deadlift', '데드리프트', 'Deadlift', 'weight', '등', '바벨', '척추기립근, 둔근', '햄스트링, 광배근, 승모근', '바를 발 중앙 위에 두고 허리를 중립으로 세운다|다리로 바닥을 밀며 엉덩이와 함께 일어선다', 180],
  ['lat-pulldown', '랫풀다운', 'Lat Pulldown', 'weight', '등', '머신', '광배근', '이두근, 능형근', '가슴을 들고 바를 넓게 잡는다|팔꿈치를 옆구리로 끌어내리며 바를 쇄골 쪽으로 당긴다', 90],
  ['barbell-row', '바벨 로우', 'Barbell Row', 'weight', '등', '바벨', '광배근, 능형근', '이두근, 후면 삼각근', '상체를 45도 정도 숙이고 허리를 고정한다|바를 배꼽 쪽으로 당긴다', 120],
  ['db-row', '원암 덤벨 로우', 'One-arm Dumbbell Row', 'weight', '등', '덤벨', '광배근', '이두근, 능형근', '벤치에 한 손과 무릎을 댄다|덤벨을 골반 쪽으로 당긴다', 90],
  ['seated-row', '시티드 케이블 로우', 'Seated Cable Row', 'weight', '등', '케이블', '능형근, 광배근', '이두근, 후면 삼각근', '허리를 세우고 앉는다|손잡이를 배 쪽으로 당기며 견갑을 모은다', 90],
  ['pull-up', '풀업', 'Pull-up', 'bodyweight', '등', '맨몸', '광배근', '이두근, 능형근', '바를 어깨너비보다 넓게 잡고 매달린다|턱이 바 위로 올라갈 때까지 당긴다', 120],
  ['chin-up', '친업', 'Chin-up', 'bodyweight', '등', '맨몸', '광배근, 이두근', '능형근', '손바닥이 나를 향하게 바를 잡는다|턱이 바 위로 올라갈 때까지 당긴다', 120],
  ['t-bar-row', '티바 로우', 'T-Bar Row', 'weight', '등', '머신', '광배근, 능형근', '이두근', '가슴을 패드에 대거나 상체를 숙인다|손잡이를 가슴 아래로 당긴다', 90],
  ['back-extension', '백 익스텐션', 'Back Extension', 'bodyweight', '등', '머신', '척추기립근', '둔근, 햄스트링', '골반을 패드에 걸친다|상체를 내렸다가 몸이 일직선이 될 때까지 올린다', 60],
  // 어깨
  ['overhead-press', '오버헤드 프레스', 'Overhead Press', 'weight', '어깨', '바벨', '전면·측면 삼각근', '삼두근, 상부 승모근', '바를 쇄골 위에 두고 선다|머리 위로 바를 밀어 올리고 팔을 완전히 편다', 120],
  ['db-shoulder-press', '덤벨 숄더프레스', 'Dumbbell Shoulder Press', 'weight', '어깨', '덤벨', '전면·측면 삼각근', '삼두근', '덤벨을 귀 높이에서 시작한다|머리 위로 밀어 올린다', 90],
  ['lateral-raise', '사이드 레터럴 레이즈', 'Lateral Raise', 'weight', '어깨', '덤벨', '측면 삼각근', '상부 승모근', '팔꿈치를 살짝 굽힌다|팔을 어깨 높이까지 옆으로 들어 올린다', 60],
  ['cable-lateral-raise', '케이블 레터럴 레이즈', 'Cable Lateral Raise', 'weight', '어깨', '케이블', '측면 삼각근', '', '케이블 반대편 손으로 손잡이를 잡는다|어깨 높이까지 옆으로 들어 올린다', 60],
  ['face-pull', '페이스풀', 'Face Pull', 'weight', '어깨', '케이블', '후면 삼각근', '능형근, 회전근개', '로프를 얼굴 높이에 맞춘다|로프를 얼굴 쪽으로 당기며 양손을 벌린다', 60],
  ['rear-delt-fly', '리어 델트 플라이', 'Rear Delt Fly', 'weight', '어깨', '덤벨', '후면 삼각근', '능형근', '상체를 숙이고 팔꿈치를 살짝 굽힌다|팔을 옆으로 벌려 들어 올린다', 60],
  ['shoulder-press-machine', '숄더 프레스 머신', 'Shoulder Press Machine', 'weight', '어깨', '머신', '전면 삼각근', '삼두근', '손잡이가 어깨 높이에 오도록 시트를 맞춘다|위로 밀어 올린다', 90],
  // 하체
  ['squat', '스쿼트', 'Back Squat', 'weight', '하체', '바벨', '대퇴사두근, 둔근', '햄스트링, 척추기립근', '바를 승모근 위에 얹고 발을 어깨너비로 선다|허리를 세운 채 허벅지가 수평이 될 때까지 앉았다 일어선다', 180],
  ['front-squat', '프론트 스쿼트', 'Front Squat', 'weight', '하체', '바벨', '대퇴사두근', '둔근, 코어', '바를 쇄골 앞에 얹고 팔꿈치를 높게 든다|상체를 세운 채 앉았다 일어선다', 150],
  ['leg-press', '레그프레스', 'Leg Press', 'weight', '하체', '머신', '대퇴사두근, 둔근', '햄스트링', '발판에 발을 어깨너비로 올린다|무릎이 90도 정도 될 때까지 내렸다가 민다', 120],
  ['romanian-deadlift', '루마니안 데드리프트', 'Romanian Deadlift', 'weight', '하체', '바벨', '햄스트링, 둔근', '척추기립근', '무릎을 살짝 굽히고 엉덩이를 뒤로 뺀다|바를 정강이 중간까지 내렸다가 엉덩이를 밀며 일어선다', 120],
  ['lunge', '런지', 'Lunge', 'weight', '하체', '덤벨', '대퇴사두근, 둔근', '햄스트링', '한 발을 앞으로 크게 내딛는다|뒷무릎이 바닥 가까이 갈 때까지 내려갔다 돌아온다', 90],
  ['bulgarian-split-squat', '불가리안 스플릿 스쿼트', 'Bulgarian Split Squat', 'weight', '하체', '덤벨', '대퇴사두근, 둔근', '햄스트링', '뒷발을 벤치에 올린다|앞다리로 앉았다 일어선다', 90],
  ['leg-extension', '레그 익스텐션', 'Leg Extension', 'weight', '하체', '머신', '대퇴사두근', '', '무릎 관절이 머신 축과 맞도록 앉는다|다리를 끝까지 편 뒤 천천히 내린다', 60],
  ['leg-curl', '레그 컬', 'Leg Curl', 'weight', '하체', '머신', '햄스트링', '비복근', '패드를 발목 위에 맞춘다|뒤꿈치를 엉덩이 쪽으로 당긴다', 60],
  ['hip-thrust', '힙 쓰러스트', 'Hip Thrust', 'weight', '하체', '바벨', '둔근', '햄스트링', '등 상부를 벤치에 기대고 바를 골반에 올린다|엉덩이를 밀어 올려 몸이 수평이 되게 한다', 90],
  ['calf-raise', '카프 레이즈', 'Calf Raise', 'weight', '하체', '머신', '비복근', '가자미근', '발 앞꿈치로 선다|뒤꿈치를 최대한 들어 올렸다가 내린다', 60],
  ['hack-squat', '핵 스쿼트', 'Hack Squat', 'weight', '하체', '머신', '대퇴사두근', '둔근', '등을 패드에 붙인다|무릎을 굽혀 내려갔다 밀어 올린다', 120],
  ['goblet-squat', '고블릿 스쿼트', 'Goblet Squat', 'weight', '하체', '케틀벨', '대퇴사두근, 둔근', '코어', '케틀벨을 가슴 앞에 든다|상체를 세운 채 깊이 앉았다 일어선다', 90],
  // 이두
  ['barbell-curl', '바벨 컬', 'Barbell Curl', 'weight', '이두', '바벨', '이두근', '전완근', '팔꿈치를 옆구리에 고정한다|바를 어깨 쪽으로 감아 올린다', 60],
  ['db-curl', '덤벨 컬', 'Dumbbell Curl', 'weight', '이두', '덤벨', '이두근', '전완근', '팔꿈치를 고정하고 선다|손바닥이 위를 보게 덤벨을 들어 올린다', 60],
  ['hammer-curl', '해머 컬', 'Hammer Curl', 'weight', '이두', '덤벨', '상완근, 이두근', '전완근', '손바닥이 서로 마주 보게 잡는다|팔꿈치를 고정하고 들어 올린다', 60],
  ['cable-curl', '케이블 컬', 'Cable Curl', 'weight', '이두', '케이블', '이두근', '전완근', '케이블을 가장 낮게 둔다|팔꿈치를 고정하고 당겨 올린다', 60],
  ['preacher-curl', '프리처 컬', 'Preacher Curl', 'weight', '이두', '머신', '이두근', '상완근', '팔 뒤쪽을 패드에 댄다|팔을 끝까지 폈다가 감아 올린다', 60],
  // 삼두
  ['triceps-pushdown', '트라이셉스 푸시다운', 'Triceps Pushdown', 'weight', '삼두', '케이블', '삼두근', '', '팔꿈치를 옆구리에 고정한다|손잡이를 아래로 밀어 팔을 편다', 60],
  ['overhead-triceps-ext', '오버헤드 트라이셉스 익스텐션', 'Overhead Triceps Extension', 'weight', '삼두', '덤벨', '삼두근 장두', '', '덤벨을 머리 위로 든다|팔꿈치를 고정하고 머리 뒤로 내렸다 편다', 60],
  ['skull-crusher', '라잉 트라이셉스 익스텐션', 'Skull Crusher', 'weight', '삼두', '바벨', '삼두근', '', '벤치에 누워 바를 이마 위로 든다|팔꿈치만 굽혀 이마 쪽으로 내렸다 편다', 75],
  ['close-grip-bench', '클로즈그립 벤치프레스', 'Close-grip Bench Press', 'weight', '삼두', '바벨', '삼두근', '대흉근', '바를 어깨너비로 좁게 잡는다|팔꿈치를 몸에 붙인 채 내렸다 밀어 올린다', 120],
  ['bench-dips', '벤치 딥스', 'Bench Dips', 'bodyweight', '삼두', '맨몸', '삼두근', '전면 삼각근', '벤치 끝을 손으로 짚는다|팔꿈치를 뒤로 굽혀 내려갔다 올라온다', 60],
  // 복근
  ['plank', '플랭크', 'Plank', 'bodyweight', '복근', '맨몸', '복직근, 복횡근', '둔근, 어깨', '팔꿈치를 어깨 아래에 둔다|머리부터 발끝까지 일직선을 유지한다', 60, 'hold'],
  ['hanging-leg-raise', '행잉 레그레이즈', 'Hanging Leg Raise', 'bodyweight', '복근', '맨몸', '복직근 하부', '장요근', '바에 매달린다|반동 없이 다리를 들어 올린다', 60],
  ['crunch', '크런치', 'Crunch', 'bodyweight', '복근', '맨몸', '복직근', '', '무릎을 세우고 눕는다|날개뼈가 뜰 만큼 상체를 말아 올린다', 45],
  ['cable-crunch', '케이블 크런치', 'Cable Crunch', 'weight', '복근', '케이블', '복직근', '', '로프를 머리 옆에 두고 무릎을 꿇는다|복부를 말아 팔꿈치를 무릎 쪽으로 내린다', 60],
  ['ab-wheel', '앱 롤아웃', 'Ab Wheel Rollout', 'bodyweight', '복근', '기타', '복직근', '광배근', '무릎을 꿇고 휠을 잡는다|허리가 꺾이지 않는 범위에서 앞으로 밀었다 돌아온다', 60],
  ['russian-twist', '러시안 트위스트', 'Russian Twist', 'bodyweight', '복근', '맨몸', '복사근', '복직근', '상체를 뒤로 기울여 앉는다|몸통을 좌우로 회전한다', 45],
  // 전신
  ['kettlebell-swing', '케틀벨 스윙', 'Kettlebell Swing', 'weight', '전신', '케틀벨', '둔근, 햄스트링', '코어, 어깨', '엉덩이를 뒤로 빼며 케틀벨을 다리 사이로 보낸다|엉덩이를 앞으로 밀어 가슴 높이까지 띄운다', 75],
  ['burpee', '버피', 'Burpee', 'bodyweight', '전신', '맨몸', '전신', '', '쪼그려 앉아 손을 짚고 다리를 뒤로 뻗는다|다리를 당겨 일어나며 점프한다', 60],
  ['clean-and-press', '클린 앤 프레스', 'Clean and Press', 'weight', '전신', '바벨', '둔근, 삼각근', '승모근, 대퇴사두근', '바를 바닥에서 어깨까지 당겨 받는다|머리 위로 밀어 올린다', 150],
  ['thruster', '스러스터', 'Thruster', 'weight', '전신', '덤벨', '대퇴사두근, 삼각근', '둔근, 삼두근', '덤벨을 어깨에 두고 스쿼트한다|일어서는 힘으로 머리 위로 밀어 올린다', 90],
  // 유산소
  ['treadmill', '러닝머신', 'Treadmill Run', 'cardio', '전신', '머신', '하체', '심폐', '가볍게 걷기로 시작한다|목표 속도로 달리고 마무리 걷기를 한다', 0],
  ['outdoor-run', '야외 러닝', 'Outdoor Run', 'cardio', '전신', '맨몸', '하체', '심폐', '가볍게 몸을 푼다|일정한 호흡으로 달린다', 0],
  ['cycle', '실내 사이클', 'Stationary Bike', 'cardio', '하체', '머신', '대퇴사두근', '심폐', '안장 높이를 무릎이 살짝 굽는 정도로 맞춘다|일정한 회전수로 페달을 밟는다', 0],
  ['rowing-machine', '로잉머신', 'Rowing Machine', 'cardio', '전신', '머신', '광배근, 하체', '심폐', '다리로 먼저 밀고 몸통을 젖힌다|팔로 손잡이를 배꼽 쪽으로 당긴다', 0],
  ['stair-climber', '스텝밀', 'Stair Climber', 'cardio', '하체', '머신', '둔근, 대퇴사두근', '심폐', '손잡이에 기대지 않고 선다|일정한 속도로 계단을 오른다', 0],
  ['jump-rope', '줄넘기', 'Jump Rope', 'cardio', '전신', '기타', '종아리', '심폐', '손목으로 줄을 돌린다|발 앞꿈치로 가볍게 뛴다', 0],
  ['walking', '걷기', 'Walking', 'cardio', '전신', '맨몸', '하체', '심폐', '바른 자세로 선다|일정한 속도로 걷는다', 0],
  // 스트레칭
  ['hamstring-stretch', '햄스트링 스트레칭', 'Hamstring Stretch', 'stretch', '하체', '맨몸', '햄스트링', '', '다리를 펴고 앉는다|허리를 편 채 상체를 앞으로 숙인다', 0],
  ['chest-stretch', '가슴 스트레칭', 'Chest Stretch', 'stretch', '가슴', '맨몸', '대흉근', '', '벽에 팔을 대고 선다|몸을 반대쪽으로 돌려 가슴을 늘인다', 0],
  ['shoulder-stretch', '어깨 스트레칭', 'Shoulder Stretch', 'stretch', '어깨', '맨몸', '삼각근', '', '한 팔을 가슴 앞으로 가로지른다|반대 팔로 당겨 고정한다', 0],
  ['hip-flexor-stretch', '고관절 스트레칭', 'Hip Flexor Stretch', 'stretch', '하체', '맨몸', '장요근', '대퇴사두근', '한쪽 무릎을 꿇고 런지 자세를 만든다|골반을 앞으로 밀어 고관절 앞쪽을 늘인다', 0],
  ['cat-cow', '캣카우', 'Cat-Cow', 'stretch', '등', '맨몸', '척추기립근', '복근', '네발 기기 자세를 만든다|등을 둥글게 말았다가 젖힌다', 0],
];

export const BUILTIN_EXERCISES = [...RAW, ...RAW_MORE].map(([id, ko, en, type, part, equip, primary, secondary, steps, rest, track]) => ({
  id, ko, en, type, part, equip,
  primary: primary ? primary.split(', ') : [],
  secondary: secondary ? secondary.split(', ') : [],
  steps: steps ? steps.split('|') : [],
  rest: rest ?? 0,
  track: track || TYPES[type].track,
}));

/** 사용자 지정 종목을 기본 형태로 정규화 */
export function normalizeCustom(x) {
  const type = TYPES[x.type] ? x.type : 'other';
  return {
    id: String(x.id), ko: String(x.ko || '사용자 운동').slice(0, 40), en: String(x.en || '').slice(0, 60),
    type, part: PARTS.includes(x.part) ? x.part : '전신', equip: EQUIPMENT.includes(x.equip) ? x.equip : '기타',
    primary: Array.isArray(x.primary) ? x.primary : [], secondary: Array.isArray(x.secondary) ? x.secondary : [],
    steps: Array.isArray(x.steps) ? x.steps : [], rest: +x.rest || 0,
    track: TRACKS[x.track] ? x.track : TYPES[type].track, custom: true,
  };
}

/** 검색: 한글명·영문명·부위·기구, 띄어쓰기 무시 */
const norm = s => String(s || '').toLowerCase().replace(/[\s\-·]/g, '');
export function matchExercise(ex, q) {
  if (!q) return true;
  const n = norm(q);
  return [ex.ko, ex.en, ex.part, ex.equip, ...ex.primary].some(v => norm(v).includes(n));
}
