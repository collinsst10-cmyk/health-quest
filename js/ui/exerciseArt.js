import { esc } from '../utils/dom.js';
import { muscleTile } from './muscleMap.js';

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
  const media = ex.media || {};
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

