import { esc } from '../utils/dom.js';

import { PARTS } from '../data/exerciseDb.js';

// 근육 지도: 몸의 왼쪽 절반만 그리고 좌우 반전해 붙인다.
// 근육을 하나씩 따로 그려 근육 사이 틈이 보이게 한다. viewBox 0 0 200 432, 몸 중심선 x=100.
const W = 200;
const shared = {
  neck: 'M88 54 Q91 66 87 78 L97 81 L97 58Z',
  hand: 'M26 240 L37 240 Q41 252 36 266 Q30 271 25 264 Q22 252 26 240Z',
  foot: 'M72 402 L86 402 Q90 414 93 425 L69 425 Q69 412 72 402Z',
  forearm: [
    'M38 176 Q30 188 28 206 Q27 222 27 236 L31 236 Q33 210 43 184Z',
    'M45 176 Q50 182 49 194 Q43 214 37 237 L33 237 Q35 210 41 190Z',
  ],
};
const front = {
  base: [shared.neck, shared.hand, shared.foot,
    'M87 66 L84 79 L66 81 Q76 74 87 66Z', // 승모근 윗부분
    'M62 122 Q58 150 63 176 Q67 194 74 203 L80 199 Q78 170 81 133 Q72 129 62 122Z', // 복사근
    'M64 204 L77 207 L74 219 L65 213Z', // 대퇴근막장근
    'M87 226 Q93 234 97 240 Q96 256 90 262 Q89 244 87 226Z', // 내전근
    'M73 305 Q79 300 86 305 Q86 315 79 318 Q73 315 73 305Z', // 무릎
  ],
  어깨: ['M65 82 Q48 79 41 94 Q37 108 41 126 L46 122 Q51 106 56 99 Q58 90 65 82Z'],
  가슴: ['M98 84 L69 85 Q61 92 59 106 Q65 120 80 126 Q92 128 98 124Z'],
  이두: ['M43 128 Q36 140 36 156 Q37 168 42 174 L50 172 Q55 156 53 140 Q51 128 47 124Z'],
  전완: shared.forearm,
  복근: [
    'M84 131 L98 129 L98 152 L83 154Z',
    'M83 157 L98 155 L98 177 L83 179Z',
    'M83 182 L98 180 L98 200 L84 203Z',
    'M84 206 L98 203 L98 230 Q90 224 86 215Z',
  ],
  하체: [
    'M66 214 Q58 242 60 270 Q63 292 70 304 L74 300 Q70 268 74 236Z', // 외측광근
    'M77 222 Q72 256 76 290 L83 299 Q88 262 86 229 Q83 218 77 222Z', // 대퇴직근
    'M88 264 Q94 274 92 292 Q89 302 85 302 Q87 282 88 264Z', // 내측광근
    'M68 320 Q62 342 66 366 Q70 386 74 396 L77 394 Q74 360 74 330Z', // 비복근 바깥
    'M77 322 Q79 360 80 397 L84 397 Q85 360 86 330 Q84 321 77 322Z', // 전경골근
    'M88 322 Q95 342 92 366 Q89 382 86 392 Q87 360 88 332Z', // 비복근 안쪽
  ],
};
const back = {
  base: [shared.neck, shared.hand, shared.foot,
    'M64 164 Q66 186 72 203 L64 207 Q60 188 62 168Z', // 옆구리
    'M64 202 L75 202 L66 214Z', // 중둔근
    'M70 309 L89 309 L87 316 L72 316Z', // 오금
    'M76 377 L84 377 L83 401 L77 401Z', // 아킬레스건
  ],
  등: [
    'M88 58 L98 61 L98 150 Q95 134 87 117 Q80 101 65 86 Q78 76 88 58Z', // 승모근
    'M63 95 Q71 99 79 111 Q75 122 67 124 Q61 116 60 105Z', // 극하근
    'M58 112 Q64 124 72 130 L66 136 Q58 130 56 120Z', // 대원근
    'M66 134 Q76 130 84 120 L92 150 Q90 172 86 194 Q78 200 72 200 Q66 180 64 160 Q62 146 66 134Z', // 광배근
    'M94 154 L98 154 L98 214 L84 212 Q90 196 94 154Z', // 척추기립근
  ],
  어깨: ['M62 84 Q46 80 41 96 Q38 110 42 126 L50 116 Q55 100 63 92Z'],
  삼두: ['M43 128 Q35 142 36 160 Q38 170 44 174 L52 172 Q56 156 54 140 L51 121Z'],
  전완: shared.forearm,
  하체: [
    'M66 210 Q80 201 97 213 L98 247 Q86 257 70 251 Q62 236 66 210Z', // 대둔근
    'M66 255 Q62 280 68 306 L76 306 Q76 278 78 257Z', // 대퇴이두
    'M80 257 Q90 259 95 253 Q96 282 88 306 L80 306 Q80 280 80 257Z', // 반건양근
    'M68 320 Q60 337 64 356 Q70 370 78 372 L79 330 Q76 321 68 320Z', // 비복근 바깥
    'M81 330 L82 372 Q92 368 94 350 Q94 328 86 320Z', // 비복근 안쪽
  ],
};
const mirror = d => `<path d="${d}"/><path d="${d}" transform="translate(${W} 0) scale(-1 1)"/>`;
const defaultSide = new Set(['등', '삼두']);

export function muscleArt({ rear = false, selected = [], counts = {}, interactive = false, secondary = [] } = {}) {
  const { base, ...groups } = rear ? back : front;
  const maximum = Math.max(1, ...Object.values(counts));
  return `<svg class="muscle-art" viewBox="0 0 ${W} 432" ${interactive ? 'role="group" aria-label="근육 지도"' : 'aria-hidden="true"'} xmlns="http://www.w3.org/2000/svg">
    <g class="muscle-base"><ellipse cx="100" cy="32" rx="16" ry="22"/>${base.map(mirror).join('')}</g>
    ${Object.entries(groups).map(([part, paths]) => {
      const count = counts[part] || 0;
      const active = selected.includes(part) || selected.includes('전신');
      return `<g class="muscle-zone${active ? ' selected' : ''}${secondary.includes(part) ? ' secondary' : ''}${count ? ' heated' : ''}" style="--intensity:${count ? .28 + .72 * count / maximum : 0}"
        ${interactive ? `data-action="muscle-part" data-v="${part}" role="button" tabindex="0" aria-pressed="${active}" aria-label="${part}${count ? ` ${count}세트` : ''}"` : ''}>
        <title>${part}${count ? ` · ${count}세트` : ''}</title>${paths.map(mirror).join('')}</g>`;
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
