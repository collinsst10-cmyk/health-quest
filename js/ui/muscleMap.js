import { esc } from '../utils/dom.js';

import { PARTS } from '../data/exerciseDb.js';

const silhouette = 'M59 13 Q59 2 72 2 Q85 2 85 13 L83 28 79 34 81 41 96 46 Q115 48 118 64 L123 88 130 116 138 143 138 152 133 156 126 153 119 127 111 109 106 87 103 80 98 105 100 122 103 145 102 166 97 192 99 206 95 229 99 241 87 243 81 239 83 223 81 205 77 179 73 154 71 154 67 179 63 205 61 223 63 239 57 243 45 241 49 229 45 206 47 192 42 166 41 145 44 122 46 105 41 80 38 87 33 109 25 127 18 153 11 156 6 152 6 143 14 116 21 88 26 64 Q29 48 48 46 L63 41 65 34 61 28Z';
const front = {
  가슴: 'M43 55 Q52 48 69 55 L69 76 Q53 83 44 73Z',
  어깨: 'M29 57 Q34 48 45 49 L41 71 30 80 26 73Z',
  이두: 'M27 77 Q32 84 38 78 L35 96 Q31 107 24 106 L22 99Z',
  전완: 'M22 110 Q27 112 32 105 L24 125 18 143 11 142 15 125Z',
  복근: 'M47 80 Q58 85 69 81 L69 118 62 130 51 115 48 98Z',
  하체: 'M49 123 Q53 131 67 137 L67 151 61 182 53 192 49 180 45 161 44 143Z M50 192 59 194 59 209 55 227 51 230 49 212Z',
};
const back = {
  등: 'M63 43 70 48 70 79 64 91 67 112 59 119 50 111 48 92 42 77 49 58Z',
  어깨: 'M28 58 Q34 48 45 50 L44 63 37 74 27 79 26 70Z',
  삼두: 'M27 79 38 78 35 95 29 109 22 106 23 94Z',
  전완: front.전완,
  하체: 'M48 115 66 123 70 137 66 151 58 153 49 145 44 135Z M47 148 57 156 65 153 61 180 54 191 49 177Z M51 192 Q61 186 60 202 L55 224 50 226 48 207Z',
};
const defaultSide = new Set(['등', '삼두']);

export function muscleArt({ rear = false, selected = [], counts = {}, interactive = false, secondary = [] } = {}) {
  const groups = rear ? back : front;
  const maximum = Math.max(1, ...Object.values(counts));
  return `<svg class="muscle-art" viewBox="0 0 144 246" ${interactive ? 'role="group" aria-label="근육 지도"' : 'aria-hidden="true"'} xmlns="http://www.w3.org/2000/svg">
    <path class="muscle-base" d="${silhouette}"/>
    <path class="muscle-line" d="M72 48V131 M65 36Q72 41 79 36 M51 188 59 190 M85 190 93 188 ${rear ? 'M52 73 62 82 M82 82 92 73' : 'M52 91H69 M75 91H92 M55 102H69 M75 102H89'}"/>
    ${Object.entries(groups).map(([part, path]) => {
      const count = counts[part] || 0;
      const active = selected.includes(part) || selected.includes('전신');
      return `<g class="muscle-zone${active ? ' selected' : ''}${secondary.includes(part) ? ' secondary' : ''}${count ? ' heated' : ''}" style="--intensity:${count ? .28 + .72 * count / maximum : 0}"
        ${interactive ? `data-action="muscle-part" data-v="${part}" role="button" tabindex="0" aria-pressed="${active}" aria-label="${part}${count ? ` ${count}세트` : ''}"` : ''}>
        <title>${part}${count ? ` · ${count}세트` : ''}</title><path d="${path}"/><path d="${path}" transform="translate(144 0) scale(-1 1)"/></g>`;
    }).join('')}
  </svg>`;
}

export function muscleTile(part) {
  return muscleArt({ rear: defaultSide.has(part), selected: [part] });
}

export function musclePicker({ rear, parts, counts, cardMode = false }) {
  return `<div class="muscle-picker">
    <div class="map-tabs">
      <button type="button" data-action="muscle-side" data-v="front" aria-pressed="${!rear}">전면</button>
      <button type="button" data-action="muscle-side" data-v="rear" aria-pressed="${rear}">후면</button>
    </div>
    <div class="map-figure">${muscleArt({ rear, selected: parts, counts, interactive: true })}</div>
    <div class="map-parts ${cardMode ? 'map-cards' : ''}">
      ${PARTS.map(part => `<button type="button" data-action="muscle-part" data-v="${esc(part)}" aria-pressed="${parts.includes(part)}">${cardMode ? muscleTile(part) : ''}<span>${part}${counts?.[part] ? ` <b>${counts[part]}</b>` : ''}</span></button>`).join('')}
    </div>
  </div>`;
}

export function activateMuscleKey(event) {
  const target = event.target.closest?.('g[data-action="muscle-part"]');
  if (!target || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
