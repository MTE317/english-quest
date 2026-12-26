// 英語の読み上げ（Web Speech API）。使えないブラウザでは何もしない。
import { setSpeechPlaying } from './battle-music.js?v=step9-debug-cleanup-1';

let activeSpeech;
let warmup;
let unlocked = false;
export function canSpeak() {
  return typeof window !== 'undefined' && Boolean(window.speechSynthesis) &&
    typeof window.SpeechSynthesisUtterance === 'function';
}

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

// 出題・回答は学習記録のロック取得後に実行されるため、最初の speak が
// ユーザー操作から外れる場合がある。通常のクリック中に無音の短い発話で
// Web Speech API を準備しておく（BGM/効果音の有無には依存しない）。
function unlockSpeech(event) {
  if (!event.isTrusted || unlocked || warmup || activeSpeech || !canSpeak()) return;
  const synthesis = window.speechSynthesis;
  try {
    preferPlaybackSession();
    if (synthesis.paused) synthesis.resume();
    const u = new window.SpeechSynthesisUtterance('ready');
    u.lang = 'en-US';
    u.volume = 0;
    u.rate = 2;
    const voice = englishVoices(synthesis)[0];
    if (voice) u.voice = voice;
    let timer;
    const request = { finish };
    warmup = request; // 終了までは GC されないよう発話オブジェクトを保持する。
    request.utterance = u;
    function finish(success = false) {
      if (warmup !== request) return;
      clearTimeout(timer);
      warmup = null;
      if (success) unlocked = true;
    }
    u.addEventListener('start', () => { if (warmup === request) unlocked = true; }, { once: true });
    u.addEventListener('end', () => finish(true), { once: true });
    u.addEventListener('error', () => finish(), { once: true });
    timer = setTimeout(() => finish(), 2000);
    synthesis.speak(u);
  } catch {
    warmup?.finish();
    // 準備できなくても戦闘を止めない。次の操作で再試行できる。
  }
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
    let started = false;
    const current = () => activeSpeech === request && request.utterance === u;
    u.addEventListener('start', () => {
      if (!current()) return;
      started = true;
      unlocked = true;
      setSpeechPlaying(true);
      onStart?.();
    }, { once: true });
    u.addEventListener('end', () => { if (current()) finish(); }, { once: true });
    u.addEventListener('error', event => {
      if (!current()) return;
      const error = event.error ?? 'synthesis-failed';
      if (error === 'not-allowed') unlocked = false;
      if (attempts < 2 && ['voice-unavailable', 'language-unavailable', 'synthesis-unavailable', 'synthesis-failed', 'network'].includes(error)) {
        if (voice) failedVoices.add(voice.voiceURI ?? voice.name);
        // 初回の要求からエラーまでの間に一覧が入った場合も見逃さない。
        const available = englishVoices(synthesis);
        if (available.some(v => !failedVoices.has(v.voiceURI ?? v.name))) return start();
        if (!available.length) {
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
    watchdog = setTimeout(() => { if (current()) finish(started ? undefined : 'synthesis-failed'); }, 4000 + text.length * 180);
    try {
      preferPlaybackSession();
      if (synthesis.paused) synthesis.resume();
      synthesis.speak(u);
    } catch { finish('synthesis-failed'); }
  }
  synthesis.addEventListener?.('voiceschanged', voicesChanged);
  try { start(); } catch { finish('synthesis-failed'); }
}

if (typeof window !== 'undefined') {
  // 一覧が非同期で読み込まれるブラウザに対して、ページ初期化時から取得を始める。
  try { if (canSpeak()) window.speechSynthesis.getVoices(); } catch {}
  window.addEventListener('click', unlockSpeech, { capture: true });
  window.addEventListener('pagehide', () => {
    const wasWarming = Boolean(warmup);
    warmup?.finish();
    unlocked = false;
    if (activeSpeech) stopSpeech();
    else if (wasWarming) window.speechSynthesis?.cancel();
  });
}
