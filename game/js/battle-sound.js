import { loadSettings } from './storage.js?v=step9-debug-cleanup-1';

let context;
let resume;
let evadeBuffer;
let victoryPrepared = false;
let victoryBuffer;
let victorySource;
let victoryRequest = 0;
const buffers = new Map();

function makeHitBuffer(audio, kind) {
  const weak = kind === 'weak';
  const resist = kind === 'resist';
  const duration = weak ? 0.25 : 0.16;
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.round(rate * duration), rate);
  const samples = buffer.getChannelData(0);
  const lowCut = 1 - Math.exp(-2 * Math.PI * 420 / rate);
  let seed = 19;
  let high = 0;
  let low = 0;
  let phase = 0;

  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2 ** 31 - 1;
    // 高い音を落としながら、空を切る音と命中直後のざらつきを重ねる。
    const cutoff = (resist ? 500 : 1100) + (resist ? 1250 : 5200) * Math.exp(-t / 0.042);
    high += (noise - high) * (1 - Math.exp(-2 * Math.PI * cutoff / rate));
    low += (high - low) * lowCut;
    phase += 2 * Math.PI * (75 + (resist ? 70 : 145) * Math.exp(-t / 0.025)) / rate;
    const sweep = Math.min(1, t / 0.006) * Math.exp(-t / 0.05);
    const impactTime = Math.max(0, t - 0.014);
    const impact = Math.min(1, impactTime / 0.002) * Math.exp(-impactTime / 0.023);
    const fade = Math.min(1, (duration - t) / 0.022);
    const ring = weak && t > 0.022
      ? (Math.sin(2 * Math.PI * 1120 * t) + 0.35 * Math.sin(2 * Math.PI * 1780 * t)) * 0.12 * Math.exp(-(t - 0.022) / 0.075)
      : 0;
    samples[i] = ((high - low) * (0.24 * sweep + 0.41 * impact) +
      Math.sin(phase) * (resist ? 0.31 : 0.23) * impact + ring) * fade;
  }
  return buffer;
}

function makeButtonBuffer(audio) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.round(rate * 0.068), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const note = t < 0.025 ? 740 : 990;
    const elapsed = t < 0.025 ? t : t - 0.025;
    const phase = 2 * Math.PI * note * elapsed;
    const envelope = Math.min(1, elapsed / 0.004, (samples.length - i) / (rate * 0.008)) * Math.exp(-t / 0.045);
    samples[i] = (Math.sin(phase) + 0.26 * Math.sin(2 * phase)) * 0.12 * envelope;
  }
  return buffer;
}

function makeRecoveryBuffer(audio) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.round(rate * 0.48), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    for (const [n, frequency] of [523.25, 659.25, 783.99].entries()) {
      const elapsed = t - n * 0.09;
      if (elapsed < 0) continue;
      const envelope = Math.min(1, elapsed / 0.012) * Math.exp(-elapsed / 0.085)
        * Math.min(1, (samples.length - i) / (rate * 0.03));
      samples[i] += Math.sin(2 * Math.PI * frequency * elapsed) * envelope * 0.09;
    }
  }
  return buffer;
}

// 最初の操作で短い回避音を読み込み、以降は既存のAudioContextで再生する。
function preloadEvadeSound() {
  evadeBuffer ??= fetch(new URL('../audio/battle-evade.wav', import.meta.url))
    .then(response => {
      if (!response.ok) throw new Error('回避音を読み込めませんでした');
      return response.arrayBuffer();
    })
    .then(bytes => context.decodeAudioData(bytes))
    .catch(() => null);
  return evadeBuffer;
}

// 勝利演出は戦闘BGMと独立した1回限りの効果音。既存の短い音源を再利用する。
function preloadVictorySound() {
  victoryBuffer ??= fetch(new URL('../audio/english-quest-victory.mp3?v=music-suite-1', import.meta.url))
    .then(response => {
      if (!response.ok) throw new Error('勝利音を読み込めませんでした');
      return response.arrayBuffer();
    })
    .then(bytes => context.decodeAudioData(bytes))
    .catch(() => null);
  return victoryBuffer;
}

export function prepareBattleVictorySound() {
  victoryPrepared = true;
  try {
    if (context && loadSettings().effects !== 'off') preloadVictorySound();
  } catch {}
}

export function stopBattleVictorySound() {
  victoryRequest++;
  if (!victorySource) return;
  const source = victorySource;
  victorySource = null;
  try { source.stop(); } catch {}
}

export async function playBattleVictorySound() {
  stopBattleVictorySound();
  if (loadSettings().effects === 'off') return;
  const request = victoryRequest;
  try {
    if (context?.state !== 'running') await resume;
    if (context?.state !== 'running' || request !== victoryRequest) return;
    const buffer = await preloadVictorySound();
    if (!buffer || context.state !== 'running' || request !== victoryRequest || loadSettings().effects === 'off') return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = 0.15;
    source.connect(gain);
    gain.connect(context.destination);
    victorySource = source;
    source.onended = () => {
      if (victorySource === source) victorySource = null;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  } catch {
    // 音源の取得失敗や自動再生制限でゲーム進行を止めない。
  }
}

export function playBattleEvadeSound() {
  return playEffect('evade');
}

export function playBattleRecoverySound() {
  return playEffect('recovery');
}

// スマホでも、タップやキーでボタンを押したときに音を有効にする。
export function unlockBattleSound() {
  try {
    if (loadSettings().effects === 'off') return;
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    preloadEvadeSound();
    if (victoryPrepared) preloadVictorySound();
    if (context.state !== 'running' && !resume) {
      resume = context.resume().catch(() => {}).finally(() => { resume = null; });
    }
  } catch {
    // 音声を利用できない環境でも戦闘は続ける。
  }
}

async function playEffect(kind, delay = 0) {
  try {
    if (loadSettings().effects === 'off') return;
    if (context?.state !== 'running') await resume;
    if (context?.state !== 'running') return;
    if (kind === 'evade') {
      const buffer = await preloadEvadeSound();
      if (!buffer || context.state !== 'running' || loadSettings().effects === 'off') return;
      buffers.set(kind, buffer);
    }
    if (!buffers.has(kind)) buffers.set(kind, kind === 'recovery' ? makeRecoveryBuffer(context) : kind === 'button' ? makeButtonBuffer(context) : makeHitBuffer(context, kind));
    const source = context.createBufferSource();
    source.buffer = buffers.get(kind);
    source.connect(context.destination);
    source.start(context.currentTime + delay);
  } catch {
    // ブラウザが音声の再生を制限している場合はそのまま進める。
  }
}

export function playBattleHitSound(kind = 'normal', delay = 0) {
  return playEffect(kind, delay);
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    const control = event.target.closest?.('button:not(:disabled), summary, a.btn, a.town-card, a.back, .town-actions a');
    if (!control || event.defaultPrevented || loadSettings().effects === 'off') return;
    unlockBattleSound();
    playEffect('button');

    // 同じゲーム内のリンクでは短い決定音が切れる前に移動する。
    if (!context || control.tagName !== 'A' || control.target || control.download ||
        event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        control.origin !== location.origin || control.pathname === location.pathname) return;
    event.preventDefault();
    setTimeout(() => location.assign(control.href), 75);
  });
}


// 遷移・戻る操作で遅れて勝利SEが鳴らないようにする。
globalThis.window?.addEventListener?.('pagehide', stopBattleVictorySound);
