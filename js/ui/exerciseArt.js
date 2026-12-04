import { esc } from '../utils/dom.js';
import { muscleTile, muscleArt } from './muscleMap.js';
import { muscleGroups } from '../data/exerciseDb.js';
import { ExerciseImage, exerciseImageSrc } from './exerciseImage.js';

/**
 * 운동 목록용 작은 그림: 사진 → 동작 도해 → 주동근(진한 빨강)·보조근(어두운 빨강)을 칠한 근육 그림 순.
 * 같은 부위라도 주동근이 다르면 그림이 달라 운동끼리 구분된다.
 */
export function exerciseThumb(ex) {
  if (ex.media?.cover) return `<span class="ex-thumb photo"><img loading="lazy" decoding="async" src="${esc(ex.media.cover)}" alt=""></span>`;
  // 앱에 들어 있는 운동 시범 이미지 (관리자가 그림을 따로 넣지 않은 기본 종목)
  // 공통 운동 그림 라이브러리(assets/exercises)에 검수 완료된 그림이 있는 종목
  if (exerciseImageSrc(ex.id)) return `<span class="ex-thumb photo demo">${ExerciseImage(ex.id)}</span>`;
  const frames = poses[ex.id];
  if (frames) return `<span class="ex-thumb pose">${figure(frames.at(-1))}</span>`;
  const main = muscleGroups(ex.primary);
  const selected = main.length ? main : [ex.part];
  const secondary = muscleGroups(ex.secondary).filter(p => !selected.includes(p));
  const rear = ['등', '삼두'].includes(selected[0]);
  // 자극 부위가 크게 보이도록 상체/하체만 잘라 보여준다 (전신은 전체)
  const box = selected.includes('전신') ? '0 0 200 432' : selected[0] === '하체' ? '30 200 140 140' : selected[0] === '복근' ? '45 95 110 110' : '25 50 150 150';
  return `<span class="ex-thumb muscle">${muscleArt({ rear, selected, secondary }).replace(/viewBox="[^"]*"/, `viewBox="${box}"`)}</span>`;
}

const poses = {
  'bench-press': [
    [[38,64], 'M45 72 78 72 103 68 122 84 125 105 M103 68 112 85 112 105 M53 70 60 82 64 61', 'M34 80H106 M48 80V105 M94 80V105 M49 60H80 M51 52V68 M77 52V68'],
    [[38,64], 'M45 72 78 72 103 68 122 84 125 105 M103 68 112 85 112 105 M53 70 58 50 64 33', 'M34 80H106 M48 80V105 M94 80V105 M49 33H80 M51 25V41 M77 25V41'],
  ],
  'squat': [
    [[82,24], 'M79 36 76 56 73 71 77 88 78 106 91 106 M73 71 66 87 63 106 73 106 M78 41 90 49 86 38', 'M63 38H97 M64 30V46 M95 30V46'],
    [[96,41], 'M89 51 75 61 63 74 87 77 77 106 91 106 M63 74 73 85 65 106 75 106 M86 52 100 61 96 50', 'M67 50H107 M69 42V58 M105 42V58'],
  ],
  'push-up': [
    [[109,46], 'M98 54 75 59 51 70 24 86 19 103 M98 54 97 76 99 103 112 103', ''],
    [[113,82], 'M101 88 74 89 50 94 25 98 19 103 M101 88 87 93 100 103 112 103', ''],
  ],
  'lateral-raise': [
    [[73,26], 'M73 38V70 M73 45 55 57 53 78 M73 45 91 57 93 78 M73 70 61 90 59 106 68 106 M73 70 85 90 87 106 96 106', 'M47 78H58 M47 72V84 M58 72V84 M88 78H99 M88 72V84 M99 72V84'],
    [[73,26], 'M73 38V70 M73 45 51 44 31 42 M73 45 95 44 115 42 M73 70 61 90 59 106 68 106 M73 70 85 90 87 106 96 106', 'M25 42H36 M25 36V48 M36 36V48 M110 42H121 M110 36V48 M121 36V48'],
  ],
  'plank': [
    [[109,61], 'M98 71 75 76 51 84 24 93 18 105 M98 71 92 102 120 102', ''],
  ],
  'pull-up': [
    [[73,52], 'M73 64V87 M73 67 51 56 48 21 M73 67 95 56 98 21 M73 87 66 98 69 109 M73 87 80 98 83 109', 'M33 20H112'],
    [[73,16], 'M73 28V53 M73 33 49 41 48 21 M73 33 95 41 98 21 M73 53 66 71 69 91 M73 53 80 71 83 91', 'M33 20H112'],
  ],
};

function figure(frame) {
  const [[x, y], body, device] = frame;
  return `<svg viewBox="0 0 146 119" class="exercise-diagram" aria-hidden="true">
    <path class="exercise-floor" d="M10 110H136"/>
    <path class="exercise-equipment" d="${device}"/>
    <path class="exercise-person" d="${body}"/>
    <circle class="exercise-head" cx="${x}" cy="${y}" r="8"/>
  </svg>`;
}

export function exerciseArt(ex, detail = false) {
  // 관리자가 넣은 주소가 우선, 없으면 공통 라이브러리 그림(상세 화면은 원본, 시작·종료 자세가 있으면 함께)
  const pick = variant => exerciseImageSrc(ex.id, variant);
  const media = ex.media?.cover || !pick('original') ? (ex.media || {})
    : { ...ex.media, cover: pick(detail ? 'original' : 'thumbnail'), start: ex.media?.start || pick('start'), end: ex.media?.end || pick('end') };

  const frames = poses[ex.id];
  const image = (src, alt) => `<img loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(alt)}"><span class="media-fallback" hidden>${muscleTile(ex.part)}</span>`;
  const startEnd = detail && (media.start || media.end)
    ? [['시작 자세', media.start], ['종료 자세', media.end]].filter(([, src]) => src)
      .map(([label, src]) => `<figure>${image(src, label)}<figcaption>${label}</figcaption></figure>`).join('')
    : '';
  if (startEnd) return `<div class="exercise-poses">${startEnd}</div>`;
  if (media.cover || (detail && media.motion)) return `<div class="exercise-picture">${image(detail && media.motion ? media.motion : media.cover, ex.ko)}</div>`;
  if (!frames) return `<div class="exercise-picture muscle-picture">${muscleTile(ex.part)}</div>`;
  return `<div class="exercise-poses">${(detail ? frames : [frames.at(-1)]).map((frame, i) =>
    `<figure>${figure(frame)}${detail ? `<figcaption>${frames.length === 1 ? '유지 자세' : i === 0 ? '시작 자세' : '종료 자세'}</figcaption>` : ''}</figure>`).join('')}</div>`;
}

