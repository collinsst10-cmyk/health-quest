// 메뉴 정의 — 메뉴 추가/순서 변경은 여기서만 한다.
// 기존 SCOUTER / QUEST(게임) 화면은 js/views/scouter.js, quest.js 에 보존되어 있으며 메뉴에서만 비활성화했다.
import * as home from './views/home.js';
import * as training from './views/training.js';
import * as routine from './views/routine.js';
import * as history from './views/history.js';
import * as analytics from './views/analytics.js';
import * as community from './views/community.js';
import * as admin from './views/admin.js';
import * as mypage from './views/mypage.js';

export const ROUTES = [
  { id: 'home', en: 'HOME', ko: '홈', icon: 'home', view: home, mobile: true },
  { id: 'training', en: 'TRAIN', ko: '운동', icon: 'training', view: training, mobile: true },
  { id: 'routine', en: 'ROUTINE', ko: '루틴', icon: 'routine', view: routine, hidden: true },
  { id: 'history', en: 'LOG', ko: '운동일지', icon: 'history', view: history, mobile: true },
  { id: 'analytics', en: 'GROWTH', ko: '운동분석', icon: 'analytics', view: analytics, mobile: true },
  { id: 'community', en: 'COMMUNITY', ko: '커뮤니티', icon: 'community', view: community, hidden: true },
  { id: 'mypage', en: 'MY', ko: '마이페이지', icon: 'mypage', view: mypage, mobile: true },
  { id: 'admin', en: 'ADMIN', ko: '관리자', icon: 'settings', view: admin, hidden: true },
];

export function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const id = path.split('/')[0];
  return { route: ROUTES.find(r => r.id === id) || ROUTES[0], params: new URLSearchParams(query) };
}
