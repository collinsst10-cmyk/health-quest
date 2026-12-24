// 메뉴 정의 — 메뉴 추가/순서 변경은 여기서만 한다.
// 모바일 하단 메뉴는 5개(홈·운동·나의 현황·기록·크루). MY는 오른쪽 위 프로필 버튼으로 연다. 신체 성장·운동 분석은 홈 2쪽과 PC 옆 메뉴에서 연다.
// 기존 SCOUTER / QUEST(게임) 화면은 js/views/scouter.js, quest.js 에 보존되어 있으며 메뉴에서만 비활성화했다.
import * as home from './views/home.js';
import * as training from './views/training.js';
import * as routine from './views/routine.js';
import * as history from './views/history.js';
import * as analytics from './views/analytics.js';
import * as community from './views/community.js';
import * as admin from './views/admin.js';
import * as mypage from './views/mypage.js';
import * as growth from './views/growth.js';
import * as status from './views/status.js';
import * as posture from './views/posture.js';
import * as report from './views/report.js';
import * as coachView from './views/coach.js';
import { TRAINER } from './analysis/coach.js';
import * as bodyLog from './views/body.js';
import * as updates from './views/updates.js';

export const ROUTES = [
  { id: 'home', en: 'HOME', ko: '홈', tab: '홈', icon: 'home', view: home, mobile: true },
  { id: 'training', en: 'TRAIN', ko: '운동', tab: '운동', icon: 'training', view: training, mobile: true },
  { id: 'coach', en: 'COACH', ko: `${TRAINER} 트레이너`, tab: TRAINER, icon: 'trainer', view: coachView, mobile: true },
  { id: 'status', en: 'STATUS', ko: '나의 현황', tab: '현황', icon: 'pulse', view: status, mobile: true },
  { id: 'routine', en: 'ROUTINE', ko: '루틴', icon: 'routine', view: routine, hidden: true },
  { id: 'growth', en: 'GROWTH', ko: '신체 성장', icon: 'body', view: growth },
  { id: 'history', en: 'LOG', ko: '운동일지', tab: '기록', icon: 'history', view: history, mobile: true },
  { id: 'analytics', en: 'STATS', ko: '운동분석', icon: 'analytics', view: analytics },
  { id: 'community', en: 'CREW', ko: '크루', tab: '크루', icon: 'community', view: community, mobile: true },
  { id: 'mypage', en: 'MY', ko: '마이페이지', tab: 'MY', icon: 'mypage', view: mypage },
  { id: 'report', en: 'REPORT', ko: '분석 리포트', icon: 'analytics', view: report, hidden: true },
  { id: 'body', en: 'BODY', ko: '몸 기록', icon: 'body', view: bodyLog, hidden: true },
  { id: 'updates', en: 'NEWS', ko: '업데이트 소식', icon: 'mypage', view: updates, hidden: true },
  { id: 'posture', en: 'POSTURE', ko: '체형교정', icon: 'body', view: posture, hidden: true },
  { id: 'admin', en: 'ADMIN', ko: '관리자', icon: 'settings', view: admin, hidden: true },
];

export function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const id = path.split('/')[0];
  return { route: ROUTES.find(r => r.id === id) || ROUTES[0], params: new URLSearchParams(query) };
}
