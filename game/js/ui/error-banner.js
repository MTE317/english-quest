// 予期しない例外や保存の失敗を、画面が止まったように見せずに知らせる。
// 戦闘は自動保存から再開できるので、再読み込みの手段を必ず出す。
import { STORAGE_ERROR_EVENT } from '../storage.js?v=step7-safe-learning-1';

let banner = null;
let installed = false;
let storageWarned = false;
// ブラウザが出す無害な警告。利用者に知らせる必要はない。
const IGNORED = /ResizeObserver loop|Script error\.?$/i;

function errorText(reason) {
  if (!reason) return '不明なエラー';
  if (typeof reason === 'string') return reason;
  return reason.message ?? String(reason);
}

/** 画面上部に案内を出す。同じ種類の案内は1つにまとめる。 */
export function showErrorBanner(message, { reload = true } = {}) {
  if (typeof document === 'undefined' || !document.body) return null;
  banner?.remove();
  banner = document.createElement('div');
  banner.className = 'error-banner';
  banner.setAttribute('role', 'alert');
  banner.style.cssText = 'position:fixed;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top));z-index:1001;'
    + 'padding:10px 12px;border-radius:10px;background:#5b1420;color:#fff;font-size:14px;line-height:1.5;'
    + 'box-shadow:0 4px 16px rgba(0,0,0,.4);display:flex;flex-wrap:wrap;gap:8px;align-items:center';
  const text = document.createElement('span');
  text.style.flex = '1 1 200px';
  text.textContent = message;
  banner.append(text);
  if (reload) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '再読み込み';
    button.style.cssText = 'min-height:40px;padding:4px 12px';
    button.addEventListener('click', () => location.reload());
    banner.append(button);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '閉じる';
  close.style.cssText = 'min-height:40px;padding:4px 12px';
  close.addEventListener('click', () => { banner?.remove(); banner = null; });
  banner.append(close);
  document.body.append(banner);
  return banner;
}

export function showUnexpectedError(reason) {
  const detail = errorText(reason);
  if (IGNORED.test(detail)) return null;
  return showErrorBanner(`エラーが発生しました（${detail}）。再読み込みすると、最後に自動保存したところから続けられます。`);
}

export function installErrorBanner(target = globalThis.window) {
  if (installed || !target?.addEventListener) return;
  installed = true;
  target.addEventListener('error', event => showUnexpectedError(event.error ?? event.message));
  target.addEventListener('unhandledrejection', event => showUnexpectedError(event.reason));
  target.addEventListener(STORAGE_ERROR_EVENT, event => {
    if (storageWarned) return;
    storageWarned = true;
    showErrorBanner(`ブラウザへの保存に失敗しました（${event.detail?.message ?? '容量不足の可能性'}）。`
      + 'プライベートブラウズを使っていないか、ブラウザの空き容量を確認してください。', { reload: false });
  });
}
