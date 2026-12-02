// 6개 메뉴 정의 — 메뉴 추가/순서 변경은 여기서만 한다.
import * as home from './views/home.js';
import * as training from './views/training.js';
import * as scouter from './views/scouter.js';
import * as quest from './views/quest.js';
import * as community from './views/community.js';
import * as mypage from './views/mypage.js';

export const ROUTES = [
  { id: 'home', en: 'HOME', ko: '홈', icon: 'home', view: home },
  { id: 'training', en: 'TRAINING', ko: '수련', icon: 'training', view: training },
  { id: 'scouter', en: 'SCOUTER', ko: '스카우터', icon: 'scouter', view: scouter },
  { id: 'quest', en: 'QUEST', ko: '퀘스트', icon: 'quest', view: quest },
  { id: 'community', en: 'COMMUNITY', ko: '커뮤니티', icon: 'community', view: community },
  { id: 'mypage', en: 'MY PAGE', ko: '마이', icon: 'mypage', view: mypage },
];

export function currentRoute() {
  const id = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return ROUTES.find(r => r.id === id) || ROUTES[0];
}
