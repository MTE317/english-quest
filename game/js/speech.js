// 英語の読み上げ（Web Speech API）。使えないブラウザでは何もしない。
import { setSpeechPlaying } from './battle-music.js?v=skill-growth-2';

let activeSpeech;

export function canSpeak() {
  return typeof window !== 'undefined' && Boolean(window.speechSynthesis) &&
    typeof window.SpeechSynthesisUtterance === 'function';
}

function englishVoices(synthesis) {
  // 通信が必要な音声より、端末の英語音声を優先する。
  return synthesis.getVoices().filter(v => /^en(?:[-_]|$)/i.test(v.lang ?? ''))
    .sort((a, b) => Number(b.localService) - Number(a.localService)
      || Number(/^en[-_]US$/i.test(b.lang)) - Number(/^en[-_]US$/i.test(a.lang)));
}

export function stopSpeech() {
  if (!activeSpeech) return;
  activeSpeech.finish();
  window.speechSynthesis.cancel();
}

export function speak(text, { onError, onStart } = {}) {
  if (!text) return;
  if (!canSpeak()) { onError?.('unavailable'); return; }
  stopSpeech();
  const synthesis = window.speechSynthesis;
  let retryTimer;
  let waitingForVoice = false;
  let attempts = 0;
  const failedVoices = new Set();
  const request = { finish };
  activeSpeech = request;
  function finish(error) {
    if (activeSpeech !== request) return;
    clearTimeout(retryTimer);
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
    try {
      if (synthesis.paused) synthesis.resume();
      synthesis.speak(u);
    } catch { finish('synthesis-failed'); }
  }
  synthesis.addEventListener?.('voiceschanged', voicesChanged);
  try { start(); } catch { finish('synthesis-failed'); }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', stopSpeech);

