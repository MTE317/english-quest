import { loadSettings } from './storage.js?v=step9-debug-cleanup-1';
import { prepareBattleVictorySound, playBattleVictorySound, stopBattleVictorySound } from './battle-sound.js?v=victory-overlay-1';

const regionalTracks = Object.fromEntries(Array.from({ length: 20 }, (_, i) => {
  const key = 'battle-map' + String(i + 1).padStart(2, '0');
  return [key, 'regions/' + key];
}));
const tracks = {
  town: 'town-square', tavern: 'guild-tavern', facility: 'town-facility', dungeon: 'dungeon-depths',
  battle: 'english-quest-battle',
  ...regionalTracks,
};
const revision = 'music-suite-1';
const regionalRevision = 'regional-battle-1';
const isRegionalBattle = scene => Object.hasOwn(regionalTracks, scene);
const isBattle = scene => scene === 'battle' || isRegionalBattle(scene);
const positionKey = `englishQuest.musicPositions.${revision}`;
const isScene = (scene) => Object.hasOwn(tracks, scene);
let positions = readPositions();
let player;
let current;
let destination = 'town';
let speechPlaying = false;
let pendingPosition = null;

function readPositions() {
  try {
    const saved = JSON.parse(globalThis.sessionStorage?.getItem(positionKey) || '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([scene, value]) =>
      isScene(scene) && Number.isFinite(value) && value >= 0));
  } catch {
    // 保存が制限される環境でも、このページ内では続きから再生する。
    return {};
  }
}

function rememberPosition() {
  if (!player || !isScene(current)) return;
  const position = pendingPosition ?? player.currentTime;
  if (!Number.isFinite(position) || position < 0) return;
  positions[current] = position;
  try { globalThis.sessionStorage?.setItem(positionKey, JSON.stringify(positions)); } catch {}
}

function restorePosition() {
  if (pendingPosition == null || !Number.isFinite(player?.duration) || player.duration <= 0) return;
  try {
    player.currentTime = pendingPosition % player.duration;
    pendingPosition = null;
  } catch {
    // メタデータ受信前のシークを拒むブラウザでは、再生可能になってから再試行する。
  }
}

function play() {
  if (!isScene(destination) || !player || loadSettings().music === 'off') return;
  restorePosition();
  if (!player.paused) return;
  try { player.play()?.catch(() => {}); } catch {}
}

function createPlayer() {
  if (player) return true;
  try { player = new Audio(); } catch { return false; }
  // 長い曲を全曲先読みせず、その場面の1曲だけを読み込む。
  player.preload = 'metadata';
  player.addEventListener('loadedmetadata', restorePosition);
  player.addEventListener('canplay', restorePosition);
  // 地域音源を取得できなくても、既存の共通曲で戦闘を続けられる。
  player.addEventListener('error', () => {
    if (player.error && destination === current && isRegionalBattle(current)) {
      destination = 'battle';
      select(destination);
    }
  });
  // 自動再生が制限される場合は、ページでの操作時に再試行する。
  globalThis.document?.addEventListener('click', play, { capture: true });
  globalThis.window?.addEventListener('pagehide', () => {
    rememberPosition();
    player.pause();
  });
  globalThis.window?.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    // 戻る操作では、別ページで進んだ同じ曲の再生位置を受け取る。
    positions = { ...positions, ...readPositions() };
    if (isScene(current)) pendingPosition = positions[current] ?? 0;
    select(destination);
  });
  return true;
}

function select(scene) {
  if (!isScene(scene)) return;
  if (loadSettings().music === 'off') {
    rememberPosition();
    player?.pause();
    return;
  }
  if (!createPlayer()) return;
  if (current !== scene) {
    rememberPosition();
    player.pause();
    current = scene;
    pendingPosition = positions[scene] ?? 0;
    player.loop = true;
    player.volume = isBattle(scene) ? 0.3 : 0.23;
    player.src = new URL(`../audio/${tracks[scene]}.mp3?v=${isRegionalBattle(scene) ? regionalRevision : revision}`, import.meta.url).href;
  }
  player.muted = speechPlaying && !isBattle(current);
  play();
}

export function setSceneMusic(scene) {
  if (!isScene(scene)) return;
  destination = scene;
  stopBattleVictorySound();
  select(scene);
}

// クリア画面ではユーザー操作やページ復帰によってBGMが再開しないようにする。
export function stopSceneMusic() {
  destination = null;
  rememberPosition();
  player?.pause();
  stopBattleVictorySound();
}

// 出発時の転移石や難度ではなく、現在戦っている地点の所属地域を正本から求める。
export function battleMusicScene(data, run) {
  if (run?.challenge || run?.training || !run?.dungeonId) return 'battle';
  const routes = data?.worldRoutes;
  if (routes?.layout !== 'map1') return 'battle';
  const node = routes.nodes?.find(node => node.id === run.dungeonId);
  if (!node) return 'battle';
  // 現行マップのMAP1はregion省略が正規の形式。旧地図は共通曲のまま。
  const region = node.region ?? 1;
  if (!Number.isInteger(region) || region < 1 || region > 20) return 'battle';
  return 'battle-map' + String(region).padStart(2, '0');
}

export function startBattleMusic(data, run, { fresh = false } = {}) {
  const scene = battleMusicScene(data, run);
  // 新規戦闘で場面を切り替えるときはイントロから。同じ曲の連戦・逃走再戦や
  // 戦闘途中のセーブ再開は位置を維持する。
  if (fresh && destination !== scene) {
    positions[scene] = 0;
    if (current === scene) pendingPosition = 0;
  }
  setSceneMusic(scene);
  prepareBattleVictorySound();
}

export function finishBattleMusic(result, data, run, { finalVictory = false } = {}) {
  if (result === 'win' && finalVictory) {
    // ダンジョン踏破・闘技場制覇の確定時のみ、BGMを止めてSEを一度鳴らす。
    stopSceneMusic();
    prepareBattleVictorySound();
    void playBattleVictorySound();
    return;
  }
  if (result === 'win' || result === 'fled') {
    // 途中勝利・逃走ではソースを切り替えない。精算前のセーブ再開にも対応。
    if (!isBattle(destination)) destination = battleMusicScene(data, run);
    select(destination);
    stopBattleVictorySound();
    return;
  }
  setSceneMusic(result === 'lose' ? 'town' : 'dungeon');
}

export function setSpeechPlaying(playing) {
  speechPlaying = Boolean(playing);
  // 英語音声と戦闘BGMは重ねて流す。その他の場面では従来のミュートを維持する。
  if (player) player.muted = speechPlaying && !isBattle(current);
}

