import { toast } from './components.js';

/** 공유 시트가 있으면 사용하고, 없으면 클립보드에 복사한다 */
export async function shareText(text, title = 'Z-TRAINING') {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return true; }
  } catch (e) {
    if (e?.name === 'AbortError') return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('클립보드에 복사했습니다');
    return true;
  } catch {
    toast('공유할 수 없는 환경입니다', 'warn');
    return false;
  }
}
