// 게임 화면 공용 — 성장 계산 캐시, 캐릭터·근육 그림, 레벨업 연출
import { esc } from '../utils/dom.js';
import { todayKey } from '../utils/date.js';
import { exById } from '../workout/state.js';
import { computeGrowth, MUSCLE_BY_ID, stageFor } from '../game/growth.js';
import { celebrate, toast } from '../ui/components.js';

const ART = './assets/game/';
let cache = { sessions: null, custom: null, day: null, value: null };

/** 기록이 바뀌었거나 날짜가 바뀌었을 때만 다시 계산 */
export function growthOf(st) {
  const day = todayKey();
  if (cache.sessions !== st.sessions || cache.custom !== st.custom || cache.day !== day) {
    cache = { sessions: st.sessions, custom: st.custom, day, value: computeGrowth(st.sessions, exById, day) };
  }
  return cache.value;
}

export const charSrc = g => `${ART}${g.tired ? 'char-tired' : g.stage.img}.webp`;
export const stageSrc = stage => `${ART}${stage.img}.webp`;

export function charImg(g, cls = '') {
  return `<img class="char-img ${cls}" src="${charSrc(g)}" alt="${g.tired ? '지친 캐릭터' : `${esc(g.stage.title)} 단계 캐릭터`}" decoding="async">`;
}

/** 해부도에서 해당 근육 부분만 확대해 보여주는 타일 */
const IMG_RATIO = 1086 / 1448;
export function muscleCrop(id, { zoom = 3, side } = {}) {
  const m = MUSCLE_BY_ID[id];
  const rear = side ? side === 'back' : m.side === 'back';
  const pt = rear && m.back ? m.back : m;
  const fit = (f, s) => Math.min(100, Math.max(0, ((f * s - 0.5) / (s - 1)) * 100));
  const sy = zoom / IMG_RATIO;
  return `<span class="mcrop" aria-hidden="true" style="background-image:url(${ART}anatomy-${rear ? 'back' : 'front'}.webp);background-size:${zoom * 100}% auto;background-position:${fit(pt.x / 100, zoom).toFixed(1)}% ${fit(pt.y / 100, sy).toFixed(1)}%"></span>`;
}

// ---------- 레벨업 연출 ----------
// 마지막으로 본 레벨만 기기에 기억한다(레벨 자체는 저장하지 않고 매번 기록에서 계산).
const SEEN_KEY = 'yg.game.seen.v1';
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || null; } catch { return null; } };
const writeSeen = v => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } };

/** silent: 다른 기기에서 받아 온 기록처럼 지금 막 이룬 게 아니면 연출 없이 기준만 맞춘다 */
export function checkLevelUp(st, silent = false) {
  const g = growthOf(st);
  const now = { lv: g.player.lv, muscles: Object.fromEntries(Object.entries(g.muscles).map(([k, v]) => [k, v.lv])) };
  const seen = readSeen();
  if (JSON.stringify(seen) === JSON.stringify(now)) return;
  writeSeen(now);
  if (!seen || silent) return; // 처음 열었을 때는 지금 레벨을 기준으로 삼는다
  const upMuscles = Object.entries(now.muscles).filter(([k, lv]) => lv > (seen.muscles?.[k] || 1)).map(([k, lv]) => `${MUSCLE_BY_ID[k].ko} Lv.${lv}`);
  // 단계가 바뀔 때만 크게 축하하고, 레벨이 오른 것은 위쪽 알림으로 알린다 (운동 결과 화면을 가리지 않게)
  const from = stageFor(seen.lv), to = stageFor(now.lv);
  if (now.lv > seen.lv && to.index <= from.index) toast(`레벨 업! Lv.${seen.lv} → Lv.${now.lv}${upMuscles.length ? ` · ${upMuscles.slice(0, 2).join(' · ')}` : ''}`, 'gold');
  else if (now.lv > seen.lv) {
    celebrate({
      kind: 'levelup',
      kicker: 'EVOLUTION',
      title: `Lv.${seen.lv} → Lv.${now.lv}`,
      sub: `「${to.title}」 단계로 성장했다!`,
      visual: `<img class="burst-char" src="${stageSrc(to)}" alt="">`,
    });
  } else if (upMuscles.length) {
    toast(`근육 레벨 업! ${upMuscles.slice(0, 3).join(' · ')}`, 'gold');
  }
}
