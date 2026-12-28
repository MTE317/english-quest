import { el, render } from '../dom.js?v=step9-debug-cleanup-1';

// Future formats are opaque; broken saves cannot guarantee that learning history
// can be carried. Do not inspect them or offer an action that cannot succeed.
export function blockedSaveMessage(session) {
  if (session.readOnly) return 'このセーブは、より新しいバージョンのゲームで作成されています。上書きせず、対応するバージョンで開いてください。';
  if (session.loadStatus === 'broken') return 'セーブを読み込めませんでした。学習記録を保護するため、元のデータは上書きせず、新規開始も停止しています。';
  return null;
}

export function showBlockedSave(view, session, { management = false } = {}) {
  const message = blockedSaveMessage(session);
  if (!message) return false;
  render(view, el('p', {class:'panel error',role:'alert'}, message),
    management ? el('button',{class:'btn',onclick:()=>location.reload()},'読み込み直す')
      : el('a',{class:'btn',href:'save.html'},'セーブ管理へ'));
  return true;
}
