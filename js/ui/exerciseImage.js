// 공통 운동 그림 — 모든 화면(홈·운동 선택·기록·상세·루틴·추천·통계·공유·RPG)은 이 모듈로만 운동 그림을 가져온다.
// 그림과 메타데이터는 assets/exercises/ 라이브러리 하나에 있고(tools/exercise-images.mjs 가 관리),
// 종목 ID로 연결되므로 운동명이 바뀌거나 종목이 비활성화돼도 연결이 유지된다. 검수 완료(current) 버전만 서비스에 쓴다.
import LIBRARY from '../../assets/exercises/library.js';
import { esc } from '../utils/dom.js';

const BASE = './assets/exercises/';

export const imageLibrary = () => LIBRARY;
export const imageEntry = id => LIBRARY.images?.[id] || null;
export const versionPath = (entry, ver, file) => `${BASE}${entry.category}/${entry.slug}/v${ver.v}/${file}`;

/**
 * 종목 그림 주소. variant: thumbnail(목록용, 없으면 원본) · original · start · end
 * 검수 완료된 버전이 없으면 빈 문자열 — 호출하는 쪽은 기존 도해·근육 그림으로 대신한다.
 */
export function exerciseImageSrc(id, variant = 'thumbnail') {
  const entry = imageEntry(id);
  const ver = entry?.versions?.find(v => v.v === entry.current);
  if (!ver) return '';
  const file = ver.files[variant] || (variant === 'thumbnail' ? ver.files.original : '');
  return file ? versionPath(entry, ver, file) : '';
}

/** 공통 ExerciseImage 컴포넌트 (HTML 문자열). 그림이 없으면 빈 문자열 */
export function ExerciseImage(id, { variant = 'thumbnail', alt = '', className = '' } = {}) {
  const src = exerciseImageSrc(id, variant);
  return src ? `<img${className ? ` class="${esc(className)}"` : ''} loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(alt)}">` : '';
}
