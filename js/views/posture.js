// 체형교정 — 홈 「체형교정」 버튼으로 연다 (사용자 요청 2026-12-05: 간단한 화면).
// 자주 있는 자세 고민을 고르면 스스로 확인하는 법과 추천 스트레칭·운동(횟수·시간)을 보여 준다.
// 기록이나 계산 없이 정해진 안내문만 보여 준다. 통증이 있으면 전문가 상담을 권한다.
import { esc } from '../utils/dom.js';

const ISSUES = [
  {
    id: 'neck', name: '거북목', en: 'FORWARD HEAD',
    check: '벽에 등과 엉덩이를 붙이고 섰을 때 뒤통수가 벽에 닿지 않으면 의심해 보세요.',
    moves: [
      { name: '턱 당기기 (친 턱)', dose: '10회 × 3세트', how: '정면을 본 채 턱을 뒤로 밀어 이중턱을 만들고 5초 버텨요.' },
      { name: '목 옆 스트레칭', dose: '좌우 30초 × 2', how: '한 손으로 반대쪽 머리를 잡고 귀를 어깨 쪽으로 천천히 당겨요.' },
      { name: '페이스 풀', dose: '15회 × 3세트', how: '케이블·밴드를 얼굴 쪽으로 당기며 팔꿈치를 높게, 어깨를 뒤로 모아요.' },
      { name: '밴드 풀 어파트', dose: '15회 × 3세트', how: '팔을 앞으로 뻗고 밴드를 가슴 앞에서 양옆으로 벌려요.' },
    ],
    tip: '휴대폰·모니터를 눈높이로 올리는 것만으로도 목 부담이 크게 줄어요.',
  },
  {
    id: 'shoulder', name: '라운드숄더', en: 'ROUNDED SHOULDERS',
    check: '편하게 섰을 때 손등이 앞을 보거나, 누웠을 때 어깨가 바닥에서 뜨면 의심해 보세요.',
    moves: [
      { name: '문틀 가슴 스트레칭', dose: '30초 × 3', how: '문틀에 팔을 90도로 대고 몸을 앞으로 기울여 가슴을 늘려요.' },
      { name: '시티드 로우', dose: '12회 × 3세트', how: '가슴을 펴고 견갑골을 먼저 모은 뒤 손잡이를 배꼽 쪽으로 당겨요.' },
      { name: 'Y·T·W 레이즈', dose: '각 10회 × 2세트', how: '엎드리거나 상체를 숙여 가벼운 무게로 팔을 Y·T·W 모양으로 들어요.' },
      { name: '페이스 풀', dose: '15회 × 3세트', how: '당길 때 손이 귀 옆으로 오도록 어깨를 바깥으로 돌려요.' },
    ],
    tip: '가슴 운동을 한 날은 등 운동도 비슷한 세트 수로 맞춰 주세요.',
  },
  {
    id: 'back', name: '굽은 등', en: 'ROUNDED UPPER BACK',
    check: '옆에서 찍은 사진에서 등 윗부분이 둥글게 말려 있고 가슴이 꺼져 보이면 의심해 보세요.',
    moves: [
      { name: '폼롤러 흉추 펴기', dose: '10회 × 2', how: '폼롤러를 날개뼈 아래에 두고 머리를 받친 채 등을 뒤로 젖혀요.' },
      { name: '캣 카우', dose: '10회 × 2', how: '네 발 자세에서 등을 둥글게 말았다가 천천히 펴요.' },
      { name: '오픈북 회전', dose: '좌우 8회', how: '옆으로 누워 위쪽 팔을 책 펼치듯 뒤로 열며 가슴을 돌려요.' },
      { name: '슈퍼맨', dose: '12회 × 3세트', how: '엎드려 팔과 다리를 동시에 살짝 들고 2초 버텨요.' },
    ],
    tip: '오래 앉아 있었다면 1시간마다 일어나 가슴을 펴 주세요.',
  },
  {
    id: 'pelvis', name: '골반 전방경사', en: 'ANTERIOR PELVIC TILT',
    check: '옆에서 봤을 때 엉덩이가 뒤로 빠지고 허리가 과하게 휘어 아랫배가 나와 보이면 의심해 보세요.',
    moves: [
      { name: '런지 자세 고관절 스트레칭', dose: '좌우 30초 × 2', how: '한쪽 무릎을 꿇고 엉덩이에 힘을 준 채 골반을 앞으로 밀어요.' },
      { name: '글루트 브리지', dose: '15회 × 3세트', how: '누워서 엉덩이를 조이며 들어 올리고, 허리가 아니라 엉덩이로 버텨요.' },
      { name: '데드버그', dose: '좌우 10회 × 3세트', how: '누워서 허리를 바닥에 붙인 채 반대쪽 팔과 다리를 천천히 뻗어요.' },
      { name: '플랭크', dose: '30초 × 3', how: '엉덩이를 살짝 말아 허리가 처지지 않게 일직선을 유지해요.' },
    ],
    tip: '스쿼트·데드리프트 전에 고관절 스트레칭을 먼저 해 주면 좋아요.',
  },
];

const ui = { id: 'neck' };

export function onEnter(params) {
  const id = params.get('i');
  if (ISSUES.some(x => x.id === id)) ui.id = id;
}

export function render(root) {
  const cur = ISSUES.find(x => x.id === ui.id) || ISSUES[0];
  root.innerHTML = `<div class="wp pz" data-top-title="체형교정">
    <header class="pz-head">
      <p class="pz-kicker">POSTURE CARE</p>
      <h1>체형교정</h1>
      <p class="pz-lead">고민을 고르면 하루 10분 루틴을 알려 드려요.</p>
    </header>
    <div class="pz-chips" role="tablist" aria-label="자세 고민">
      ${ISSUES.map(x => `<button type="button" role="tab" class="pz-chip" data-action="pz-pick" data-v="${x.id}" aria-selected="${x === cur}">${esc(x.name)}</button>`).join('')}
    </div>
    <section class="pz-card" aria-labelledby="pz-title">
      <p class="pz-en">${esc(cur.en)}</p>
      <h2 id="pz-title">${esc(cur.name)}</h2>
      <p class="pz-check"><b>스스로 확인</b>${esc(cur.check)}</p>
    </section>
    <h3 class="pz-sub">추천 루틴 <small>${cur.moves.length}가지 · 약 10분</small></h3>
    <ol class="pz-moves">
      ${cur.moves.map((m, i) => `<li>
        <span class="pz-no">${i + 1}</span>
        <span class="pz-txt"><b>${esc(m.name)}</b><small>${esc(m.how)}</small></span>
        <em>${esc(m.dose)}</em>
      </li>`).join('')}
    </ol>
    <p class="pz-tip"><b>TIP</b>${esc(cur.tip)}</p>
    <p class="pz-note">일반적인 운동 안내예요. 통증·저림이 있거나 심해지면 운동을 멈추고 전문가와 상담하세요.</p>
  </div>`;
}

export function onAction(action, el) {
  if (action === 'pz-pick' && el?.dataset.v) { ui.id = el.dataset.v; return true; }
  return false;
}
