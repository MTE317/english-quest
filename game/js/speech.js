// 英語の読み上げ（Web Speech API）。使えないブラウザでは何もしない。
import { setSpeechPlaying } from './battle-music.js?v=total-test-1';

let activeSpeech;
let hintShown = false;
const HINT_KEY = 'englishQuest.speechHintShown';

export function canSpeak() {
  return typeof window !== 'undefined' && Boolean(window.speechSynthesis) &&
    typeof window.SpeechSynthesisUtterance === 'function';
}

/** iPhone・iPad（iPadOSはMacとして名乗るため触れる画面で判定）。 */
export function isAppleMobile(nav = globalThis.navigator) {
  if (!nav) return false;
  return /iP(?:hone|ad|od)/.test(nav.userAgent ?? '') ||
    (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
}

/** iPhone・iPadはマナーモード中、BGMが鳴っても読み上げだけが消音される。 */
export const SILENT_MODE_HINT = 'iPhone・iPadがマナーモード（消音）だと、BGMは鳴っても英語の読み上げは鳴りません。消音を解除してください。';

// Appleの端末にある効果音・歌声などの特殊な声。発音学習には使わない。
const NOVELTY_VOICES = /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|junior|ralph|fred|kathy)\b/i;
// 端末に標準で入っている自然な英語音声。見つかればこの順で使う。
const PREFERRED_VOICES = ['samantha', 'alex', 'ava', 'allison', 'susan', 'zoe', 'tom', 'nathan', 'evan', 'joelle', 'nicky', 'karen', 'daniel', 'moira', 'tessa', 'serena', 'arthur', 'martha',
  'google us english', 'microsoft aria', 'microsoft jenny', 'microsoft guy', 'microsoft zira', 'microsoft david'];

function preferredRank(voice) {
  const name = (voice.name ?? '').toLowerCase();
  const index = PREFERRED_VOICES.findIndex(prefix => name.startsWith(prefix));
  return index < 0 ? PREFERRED_VOICES.length : index;
}

export function englishVoices(synthesis) {
  // 特殊な声を除き、既定の声・自然な声・端末内の声・米国英語の順に試す。
  return synthesis.getVoices()
    .filter(v => /^en(?:[-_]|$)/i.test(v.lang ?? '') && !NOVELTY_VOICES.test(v.name ?? ''))
    .map((voice, index) => ({ voice, index }))
    .sort((a, b) => Number(Boolean(b.voice.default)) - Number(Boolean(a.voice.default))
      || preferredRank(a.voice) - preferredRank(b.voice)
      || Number(Boolean(b.voice.localService)) - Number(Boolean(a.voice.localService))
      || Number(/^en[-_]US$/i.test(b.voice.lang)) - Number(/^en[-_]US$/i.test(a.voice.lang))
      || a.index - b.index)
    .map(({ voice }) => voice);
}

/** Safari 17以降：読み上げを再生用の音声として扱う（端末の消音設定より優先される場合がある）。 */
function preferPlaybackSession() {
  try {
    const session = globalThis.navigator?.audioSession;
    if (session && (session.type === 'auto' || !session.type)) session.type = 'playback';
  } catch {
    // 対応していないブラウザでは何もしない。
  }
}

function readHintShown() {
  try { return globalThis.sessionStorage?.getItem(HINT_KEY) === '1'; } catch { return false; }
}

/** iPhone・iPadでは、最初の読み上げ時に消音の案内を1回だけ出す（同じタブでは繰り返さない）。 */
function showSilentModeHint() {
  if (hintShown || !isAppleMobile() || typeof document === 'undefined' || !document.body) return;
  hintShown = true;
  if (readHintShown()) return;
  try { globalThis.sessionStorage?.setItem(HINT_KEY, '1'); } catch {}
  const toast = document.createElement('div');
  toast.className = 'speech-hint';
  toast.setAttribute('role', 'status');
  toast.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:1000;'
    + 'padding:10px 12px;border-radius:10px;background:rgba(12,21,38,.94);color:#fff;font-size:14px;line-height:1.5;'
    + 'box-shadow:0 4px 16px rgba(0,0,0,.35);display:flex;gap:10px;align-items:flex-start';
  const text = document.createElement('span');
  text.textContent = `🔇 ${SILENT_MODE_HINT}`;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '閉じる';
  close.setAttribute('aria-label', '案内を閉じる');
  close.style.cssText = 'flex:none;min-height:36px;padding:4px 10px';
  const remove = () => toast.remove();
  close.addEventListener('click', remove);
  toast.append(text, close);
  document.body.append(toast);
  setTimeout(remove, 9000);
}

export function stopSpeech() {
  if (!activeSpeech) return;
  activeSpeech.finish();
  window.speechSynthesis.cancel();
}

export function speak(text, { onError, onStart } = {}) {
  if (!text) return;
  if (!canSpeak()) { onError?.('unavailable'); return; }
  const synthesis = window.speechSynthesis;
  if (activeSpeech) {
    // 読み上げ中だけ止める。止めた直後の発話はSafariでイベントが届かないことがある。
    const busy = synthesis.speaking !== false || synthesis.pending === true;
    activeSpeech.finish();
    if (busy) synthesis.cancel();
  }
  let retryTimer;
  let watchdog;
  let waitingForVoice = false;
  let attempts = 0;
  const failedVoices = new Set();
  const request = { finish };
  activeSpeech = request;
  function finish(error) {
    if (activeSpeech !== request) return;
    clearTimeout(retryTimer);
    clearTimeout(watchdog);
    synthesis.removeEventListener?.('voiceschanged', voicesChanged);
    activeSpeech = null;
    setSpeechPlaying(false);
    if (error) onError?.(error);
  }
  function voicesChanged() {
    if (activeSpeech !== request || !waitingForVoice || !englishVoices(synthesis).length) return;
    waitingForVoice = false;
    clearTimeout(retryTimer);
    start();
  }
  function start() {
    if (activeSpeech !== request) return;
    const u = new window.SpeechSynthesisUtterance(text);
    const voices = englishVoices(synthesis);
    const voice = voices.find(v => !failedVoices.has(v.voiceURI ?? v.name));
    u.lang = 'en-US';
    u.volume = 1;
    if (voice) u.voice = voice;
    request.utterance = u;
    attempts++;
    const current = () => activeSpeech === request && request.utterance === u;
    u.addEventListener('start', () => {
      if (!current()) return;
      setSpeechPlaying(true);
      onStart?.();
    }, { once: true });
    u.addEventListener('end', () => { if (current()) finish(); }, { once: true });
    u.addEventListener('error', event => {
      if (!current()) return;
      const error = event.error ?? 'synthesis-failed';
      if (attempts < 2 && ['voice-unavailable', 'language-unavailable', 'synthesis-unavailable', 'synthesis-failed', 'network'].includes(error)) {
        if (voice) failedVoices.add(voice.voiceURI ?? voice.name);
        if (voices.some(v => !failedVoices.has(v.voiceURI ?? v.name))) return start();
        if (!voices.length) {
          // 起動直後は英語音声一覧がまだ空の場合がある。新しい一覧が来たら1回だけ再試行。
          waitingForVoice = true;
          retryTimer = setTimeout(() => finish(error), 1500);
          return;
        }
      }
      finish(error);
    }, { once: true });
    // 終了イベントが来ない場合（Safariの既知の不具合）でも、BGMの消音や次の再生を止めたままにしない。
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { if (current()) finish(); }, 4000 + text.length * 180);
    try {
      preferPlaybackSession();
      if (synthesis.paused) synthesis.resume();
      synthesis.speak(u);
    } catch { finish('synthesis-failed'); }
  }
  synthesis.addEventListener?.('voiceschanged', voicesChanged);
  try { start(); } catch { finish('synthesis-failed'); }
  showSilentModeHint();
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', stopSpeech);
