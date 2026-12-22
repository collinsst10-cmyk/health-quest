// 가벼운 SVG 차트 — 실제 데이터가 없으면 그리지 않고 빈 상태를 보여준다.
import { esc } from '../utils/dom.js';
import { addDays, weekStart, parseKey, DOW } from '../utils/date.js';
import { PART_COLORS } from './format.js';

// 휴대폰에서는 그림이 화면 너비로 줄어 글씨가 5~6px로 보였다 → 좁은 화면은 그림 폭을 줄여 글씨가 제 크기로 보이게
const narrow = () => !!globalThis.matchMedia?.('(max-width: 959px)').matches;

const emptyBox = msg => `<div class="chart-empty">${esc(msg)}</div>`;

/** 막대 그래프. items: [{label, value, title, key}] — key가 있으면 선택 가능 */
export function barChart(items, { height = 150, fmt = v => v, selected = null, action = null, empty = '기록이 없습니다', color = 'var(--primary)' } = {}) {
  if (!items.length || items.every(i => !i.value)) return emptyBox(empty);
  const small = narrow();
  const W = small ? 360 : 600, H = height, top = 18, bottom = 22;
  const max = Math.max(...items.map(i => i.value)) || 1;
  const bw = W / items.length;
  const every = Math.ceil(items.length / (small ? 7 : 12));
  return `<svg class="chart bar-chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="막대 그래프">
    ${items.map((it, i) => {
      const h = Math.max(it.value ? 3 : 0, (it.value / max) * (H - top - bottom));
      const bwid = Math.min(bw * 0.64, 48);
      const x = i * bw + (bw - bwid) / 2, y = H - bottom - h;
      const sel = selected != null && it.key === selected;
      const attrs = action && it.key != null ? `data-action="${action}" data-v="${esc(it.key)}" tabindex="0" role="button"` : '';
      return `<g class="bar-g ${sel ? 'sel' : ''}" ${attrs}>
        <rect x="${i * bw}" y="0" width="${bw}" height="${H}" class="hit"/>
        <rect x="${x}" y="${y}" width="${bwid}" height="${h}" rx="${Math.min(6, bw * 0.2)}" style="fill:${sel ? 'var(--accent-ink)' : color}" class="bar-r"><title>${esc(it.title || `${it.label}: ${fmt(it.value)}`)}</title></rect>
        ${sel ? `<text x="${i * bw + bw / 2}" y="${Math.max(11, y - 5)}" class="bar-val">${esc(fmt(it.value))}</text>` : ''}
        ${i % every === 0 ? `<text x="${i * bw + bw / 2}" y="${H - 6}" class="axis-l">${esc(it.label)}</text>` : ''}
      </g>`;
    }).join('')}
  </svg>`;
}

/** 선 그래프. points: [{x: dateKey, y, label}] */
export function lineChart(points, { height = 170, fmt = v => v, empty = '기록이 2회 이상 쌓이면 그래프가 그려집니다', action = null, selected = null } = {}) {
  if (points.length < 2) return emptyBox(empty);
  const W = narrow() ? 360 : 560, H = height, padL = 40, padR = 14, top = 16, bottom = 24;
  const ys = points.map(p => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (max - min < 1e-9) { min -= 1; max += 1; }
  const span = max - min; min -= span * 0.12; max += span * 0.12;
  const t0 = parseKey(points[0].x).getTime(), t1 = parseKey(points[points.length - 1].x).getTime();
  const X = p => padL + ((parseKey(p.x).getTime() - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
  const Y = v => top + (1 - (v - min) / (max - min)) * (H - top - bottom);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${path}L${X(points[points.length - 1]).toFixed(1)},${H - bottom}L${X(points[0]).toFixed(1)},${H - bottom}Z`;
  const grid = [0, 0.5, 1].map(f => min + (max - min) * f);
  const lbl = k => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const sel = points.find(p => p.key != null && p.key === selected);
  return `<svg class="chart line-chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="선 그래프">
    <defs><linearGradient id="lc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--primary)" stop-opacity=".22"/><stop offset="1" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>
    ${grid.map(v => `<line x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" class="grid-l"/><text x="${padL - 6}" y="${Y(v) + 4}" class="axis-l end">${esc(fmt(v))}</text>`).join('')}
    <path d="${area}" fill="url(#lc-fill)"/>
    <path d="${path}" class="line-p"/>
    ${points.map(p => `<circle cx="${X(p)}" cy="${Y(p.y)}" r="${p === sel ? 6 : p.pr ? 5 : 3.5}" class="dot ${p.pr ? 'pr' : ''} ${p === sel ? 'sel' : ''}" ${action && p.key != null ? `data-action="${action}" data-v="${esc(p.key)}" tabindex="0" role="button"` : ''}><title>${esc(`${p.x} · ${fmt(p.y)}${p.label ? ` · ${p.label}` : ''}`)}</title></circle>`).join('')}
    <text x="${padL}" y="${H - 6}" class="axis-l">${lbl(points[0].x)}</text>
    <text x="${W - padR}" y="${H - 6}" class="axis-l end">${lbl(points[points.length - 1].x)}</text>
  </svg>`;
}

/** 스파크라인 */
export function sparkline(values, { w = 96, h = 30 } = {}) {
  if (values.length < 2) return '<span class="spark-empty">—</span>';
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts.join(' ')}"/><circle cx="${last[0]}" cy="${last[1]}" r="2.6"/></svg>`;
}

/** 캘린더 히트맵 (주 단위 열, 월~일 행) */
export function heatmap(dayMap, from, to, { action = null, selected = null } = {}) {
  const start = weekStart(from);
  const cols = [];
  for (let w = start; w <= to; w = addDays(w, 7)) cols.push(w);
  const max = Math.max(1, ...[...dayMap.values()].map(d => d.sets));
  const cell = 13, gap = 3;
  const W = cols.length * (cell + gap) + 18, H = 7 * (cell + gap) + 16;
  return `<svg class="chart heatmap" viewBox="0 0 ${W} ${H}" role="group" aria-label="운동 캘린더 히트맵">
    ${[0, 2, 4, 6].map(r => `<text x="0" y="${r * (cell + gap) + cell - 2}" class="axis-l small">${DOW[(r + 1) % 7]}</text>`).join('')}
    ${cols.map((w, c) => Array.from({ length: 7 }, (_, r) => {
      const d = addDays(w, r);
      if (d < from || d > to) return '';
      const v = dayMap.get(d);
      const lv = v ? Math.min(4, Math.ceil((v.sets / max) * 4)) : 0;
      const act = action && v ? `data-action="${action}" data-v="${d}" role="button" tabindex="0"` : '';
      return `<rect x="${18 + c * (cell + gap)}" y="${r * (cell + gap)}" width="${cell}" height="${cell}" rx="3.5" class="hm l${lv} ${d === selected ? 'sel' : ''}" ${act}><title>${d}${v ? ` · ${v.sets}세트` : ''}</title></rect>`;
    }).join('')).join('')}
    ${cols.map((w, c) => { const d = parseKey(w); return d.getDate() <= 7 ? `<text x="${18 + c * (cell + gap)}" y="${H - 2}" class="axis-l small">${d.getMonth() + 1}월</text>` : ''; }).join('')}
  </svg>`;
}

/** 인체 근육 부위 히트맵 (앞·뒤). values: {부위: 세트 수} */
export function bodyMap(values, { action = null, selected = null } = {}) {
  const max = Math.max(1, ...Object.values(values));
  const f = p => {
    const v = values[p] || 0;
    const a = v ? 0.25 + 0.75 * (v / max) : 0;
    return `class="mus ${p === selected ? "sel" : ""}" style="--a:${a.toFixed(2)};--c:${PART_COLORS[p]}" ${action ? `data-action="${action}" data-v="${p}" role="button" tabindex="0"` : ""}><title>${p} ${v}세트</title></path>`;
  };
  const silhouette = `<path class="sil" d="M50 6a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM34 30h32l12 8 6 40-7 2-6-34-3 20 2 30-4 72h-10l-3-60h-2l-3 60H38l-4-72 2-30-3-20-6 34-7-2 6-40z"/>`;
  const front = `<g transform="translate(0 0)">${silhouette}
    <path d="M30 36q-6 2-7 12l9 1 4-11z M70 36q6 2 7 12l-9 1-4-11z" ${f('어깨')}
    <path d="M37 38h12v16q-8 2-13-3z M63 38H51v16q8 2 13-3z" ${f('가슴')}
    <path d="M23 50l8 1-2 18-7-2z M77 50l-8 1 2 18 7-2z" ${f('이두')}
    <path d="M40 57h20l-1 32H41z" ${f('복근')}
    <path d="M38 92h11l-2 40h-8z M62 92H51l2 40h8z" ${f('하체')}
  </g>`;
  const back = `<g transform="translate(110 0)">${silhouette}
    <path d="M30 36q-6 2-7 12l9 1 4-11z M70 36q6 2 7 12l-9 1-4-11z" ${f('어깨')}
    <path d="M37 37h26l-2 26q-11 6-22 0z" ${f('등')}
    <path d="M23 50l8 1-2 18-7-2z M77 50l-8 1 2 18 7-2z" ${f('삼두')}
    <path d="M38 78h24l1 14H37z" ${f('하체')}
    <path d="M38 94h11l-2 38h-8z M62 94H51l2 38h8z" ${f('하체')}
  </g>`;
  return `<svg class="bodymap" viewBox="0 0 210 168" role="img" aria-label="부위별 운동량">
    ${front}${back}
    <text x="50" y="164" class="axis-l mid">앞</text><text x="160" y="164" class="axis-l mid">뒤</text>
  </svg>`;
}
