import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, readJson } from './helpers.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const positionKey = 'englishQuest.musicPositions.music-suite-1';
const settingsKey = 'englishQuest.settings.v1';
let imports = 0;

class Events {
  listeners = new Map();
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  emit(type, detail = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener({
      type, target: { closest: () => null }, ...detail,
    });
  }
}

async function setup(t, { session = new MemoryStorage(), delayedMetadata = false } = {}) {
  const oldGlobals = Object.fromEntries(['Audio', 'document', 'window', 'localStorage', 'sessionStorage']
    .map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of Object.entries(oldGlobals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const players = [];
  class FakeAudio extends Events {
    currentTime = 0;
    duration = NaN;
    paused = true;
    sourceChanges = 0;
    playCalls = 0;
    rejectPlay = false;
    constructor() { super(); players.push(this); }
    set src(value) {
      this.source = value;
      this.error = null;
      this.sourceChanges++;
      this.currentTime = 0;
      this.duration = NaN;
      this.paused = true;
      if (!delayedMetadata) this.loadMetadata();
    }
    get src() { return this.source; }
    loadMetadata() {
      this.duration = this.src.includes('victory') ? 3.448 : this.src.includes('/regions/') ? 80 : 180;
      this.emit('loadedmetadata');
    }
    play() {
      this.playCalls++;
      if (this.rejectPlay) return Promise.reject(new Error('NotAllowedError'));
      this.paused = false;
      return Promise.resolve();
    }
    pause() { this.paused = true; }
    finish() { this.paused = true; this.currentTime = this.duration; this.emit('ended'); }
  }
  const document = new Events();
  const window = new Events();
  const settings = new MemoryStorage();
  for (const [key, value] of Object.entries({
    Audio: FakeAudio, document, window, localStorage: settings, sessionStorage: session,
  })) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const music = await import(`../js/battle-music.js?test=${++imports}`);
  return { music, players, document, window, settings, session };
}

test('長いBGMは町・施設・探索・戦闘を往復しても各曲の続きから再開する', async (t) => {
  const { music, players } = await setup(t);
  music.setSceneMusic('town');
  const player = players[0];
  assert.equal(player.preload, 'metadata');
  assert.match(player.src, /town-square\.mp3\?v=music-suite-1$/);
  player.currentTime = 37;
  music.setSceneMusic('facility');
  player.currentTime = 21;
  music.setSceneMusic('town');
  assert.equal(player.currentTime, 37);
  const changes = player.sourceChanges;
  music.setSceneMusic('town');
  assert.equal(player.sourceChanges, changes);
  assert.equal(player.currentTime, 37);
  music.setSceneMusic('dungeon');
  player.currentTime = 48;
  music.startBattleMusic();
  player.currentTime = 65;
  const battleChanges = player.sourceChanges;
  const battlePlayCalls = player.playCalls;
  music.finishBattleMusic('win');
  assert.match(player.src, /english-quest-battle/);
  assert.equal(player.loop, true);
  assert.equal(player.currentTime, 65);
  assert.equal(player.sourceChanges, battleChanges);
  assert.equal(player.playCalls, battlePlayCalls);
  assert.equal(player.paused, false);
  player.currentTime = 70;
  music.setSceneMusic('dungeon');
  assert.match(player.src, /dungeon-depths/);
  assert.equal(player.currentTime, 48);
  assert.equal(player.loop, true);
  music.startBattleMusic();
  assert.equal(player.currentTime, 70);
  assert.equal(players.length, 1, '音声要素を場面ごとに増やさない');
});

test('勝利後も同じ戦闘曲が流れ、次戦・町・施設への移動時だけ曲を切り替える', async (t) => {
  const { music, players } = await setup(t);
  music.setSceneMusic('facility');
  const player = players[0];
  player.currentTime = 25;
  music.startBattleMusic();
  player.currentTime = 14;
  music.finishBattleMusic('win');
  assert.match(player.src, /english-quest-battle/);
  assert.equal(player.currentTime, 14);
  assert.equal(player.loop, true);
  player.currentTime = 20;
  music.startBattleMusic();
  assert.equal(player.currentTime, 20);
  music.finishBattleMusic('win');
  music.setSceneMusic('town');
  assert.match(player.src, /town-square/);
  music.setSceneMusic('facility');
  assert.match(player.src, /town-facility/);
  assert.equal(player.currentTime, 25);
  music.startBattleMusic();
  music.finishBattleMusic('lose');
  assert.match(player.src, /town-square/);
  assert.equal(player.loop, true);
});

test('勝利セーブ再開時も現在地域の戦闘BGMを復元し、逃走・再挑戦でも維持する', async (t) => {
  const session = new MemoryStorage();
  session.setItem(positionKey, JSON.stringify({'battle-map06': 22}));
  const { music, players } = await setup(t, {session});
  const data = {worldRoutes:{layout:'map1',nodes:[{id:'a',region:6}]}};
  const run = {dungeonId:'a'};
  music.finishBattleMusic('win', data, run);
  const player = players[0];
  assert.match(player.src, /battle-map06/);
  assert.equal(player.currentTime, 22);
  assert.equal(player.loop, true);
  const changes = player.sourceChanges, plays = player.playCalls;
  player.currentTime = 26;
  music.finishBattleMusic('fled', data, run);
  assert.match(player.src, /battle-map06/);
  assert.equal(player.currentTime, 26);
  assert.equal(player.sourceChanges, changes);
  assert.equal(player.playCalls, plays);
  assert.equal(player.paused, false);
  music.startBattleMusic(data, run);
  assert.equal(player.currentTime, 26);
  assert.equal(player.sourceChanges, changes);
  music.setSceneMusic('dungeon');
  assert.match(player.src, /dungeon-depths/);
});

test('逃走結果の再開時も地域戦闘曲を復元し、敗北では町に切り替える', async (t) => {
  const session = new MemoryStorage();
  session.setItem(positionKey, JSON.stringify({'battle-map06': 34}));
  const { music, players } = await setup(t, {session});
  const data = {worldRoutes:{layout:'map1',nodes:[{id:'a',region:6}]}};
  const run = {dungeonId:'a'};
  music.finishBattleMusic('fled', data, run);
  const player = players[0];
  assert.match(player.src, /battle-map06/);
  assert.equal(player.currentTime, 34);
  assert.equal(player.loop, true);
  assert.equal(player.paused, false);
  music.finishBattleMusic('lose', data, run);
  assert.match(player.src, /town-square/);
});

test('踏破確定時はBGMを停止し、画面操作・復帰・音源エラーでも再開しない', async (t) => {
  const { music, players, document, window } = await setup(t);
  const data = {worldRoutes:{layout:'map1',nodes:[{id:'a',region:6},{id:'b',region:6}]}};
  music.startBattleMusic(data, {dungeonId:'a'});
  const player = players[0];
  player.currentTime = 25;
  music.finishBattleMusic('win', data, {dungeonId:'a'}, {finalVictory:true});
  const plays = player.playCalls, changes = player.sourceChanges;
  assert.equal(player.paused, true);
  document.emit('click');
  window.emit('pagehide');
  window.emit('pageshow', {persisted:true});
  player.error = {code:4};
  player.emit('error');
  assert.equal(player.paused, true);
  assert.equal(player.playCalls, plays);
  assert.equal(player.sourceChanges, changes);
  music.startBattleMusic(data, {dungeonId:'b'}, {fresh:true});
  assert.equal(player.paused, false);
  assert.equal(player.currentTime, 0, '次の地点はイントロから');
  player.currentTime = 7;
  music.finishBattleMusic('win');
  music.startBattleMusic(data, {dungeonId:'b'}, {fresh:true});
  assert.equal(player.currentTime, 7, '同一地点の連戦は継続');
});

test('新規入場は記憶された地域曲の位置を使わず、戦闘セーブ再開では保持する', async (t) => {
  const session = new MemoryStorage();
  session.setItem(positionKey, JSON.stringify({'battle-map06': 34}));
  const { music, players } = await setup(t, {session});
  const data = {worldRoutes:{layout:'map1',nodes:[{id:'a',region:6}]}};
  music.setSceneMusic('dungeon');
  music.startBattleMusic(data, {dungeonId:'a'}, {fresh:true});
  assert.equal(players[0].currentTime, 0);
  players[0].currentTime = 12;
  music.setSceneMusic('dungeon');
  music.startBattleMusic(data, {dungeonId:'a'});
  assert.equal(players[0].currentTime, 12);
});

test('BGMオフは勝利演出中でも停止し、再びオンにした場面の続きから復帰する', async (t) => {
  const { music, players, settings, document } = await setup(t);
  music.setSceneMusic('facility');
  const player = players[0];
  player.currentTime = 50;
  settings.setItem(settingsKey, JSON.stringify({ music: 'off' }));
  music.setSceneMusic('facility');
  assert.equal(player.paused, true);
  document.emit('click');
  assert.equal(player.paused, true);
  settings.setItem(settingsKey, JSON.stringify({ music: 'on' }));
  music.setSceneMusic('facility');
  assert.equal(player.currentTime, 50);
  assert.equal(player.paused, false);
  music.startBattleMusic();
  music.finishBattleMusic('win', undefined, undefined, {finalVictory:true});
  settings.setItem(settingsKey, JSON.stringify({ music: 'off' }));
  music.setSceneMusic('facility');
  assert.equal(player.paused, true);
  settings.setItem(settingsKey, JSON.stringify({ music: 'on' }));
  music.setSceneMusic('facility');
  assert.match(player.src, /town-facility/);
  assert.equal(player.currentTime, 50);
  assert.equal(player.paused, false);
});

test('英語読み上げ中は戦闘BGMのみ音量を維持し、他の場面ではミュートする', async (t) => {
  const { music, players } = await setup(t);
  music.setSpeechPlaying(true);
  music.setSceneMusic('town');
  const player = players[0];
  assert.equal(player.muted, true);
  music.setSceneMusic('tavern');
  assert.equal(player.muted, true);

  // 町から読み上げ中に戦闘へ入っても、戦闘BGMをミュートしない。
  music.startBattleMusic();
  assert.equal(player.muted, false);
  assert.equal(player.volume, 0.3);
  assert.equal(player.paused, false);

  // 戦闘中に読み上げが始まった場合もBGMの音量は変わらない。
  music.setSpeechPlaying(false);
  music.setSpeechPlaying(true);
  assert.equal(player.muted, false);
  assert.equal(player.volume, 0.3);

  // 勝利後も戦闘BGMの音量を維持し、探索へ移ったときにミュートする。
  music.finishBattleMusic('win');
  assert.equal(player.muted, false);
  assert.equal(player.volume, 0.3);
  music.setSceneMusic('dungeon');
  assert.equal(player.muted, true);
  music.setSpeechPlaying(false);
  assert.equal(player.muted, false);

  music.startBattleMusic();
  music.setSpeechPlaying(true);
  assert.equal(player.muted, false);
  music.finishBattleMusic('lose');
  assert.equal(player.muted, true);
  music.setSpeechPlaying(false);
  assert.equal(player.muted, false);
});

test('ページ移動の再生位置はメタデータを待って復元し、読み込み中の再移動でも失わない', async (t) => {
  const session = new MemoryStorage();
  session.setItem(positionKey, JSON.stringify({ town: 134, dungeon: 42 }));
  const { music, players, window } = await setup(t, { session, delayedMetadata: true });
  music.setSceneMusic('town');
  const player = players[0];
  assert.equal(player.currentTime, 0);
  music.setSceneMusic('dungeon');
  player.loadMetadata();
  assert.equal(player.currentTime, 42);
  music.setSceneMusic('town');
  player.loadMetadata();
  assert.equal(player.currentTime, 134);
  player.currentTime = 147;
  window.emit('pagehide');
  assert.equal(player.paused, true);
  assert.equal(JSON.parse(session.getItem(positionKey)).town, 147);
  const nextPage = await import(`../js/battle-music.js?test=${++imports}`);
  nextPage.setSceneMusic('town');
  const nextPlayer = players[1];
  nextPlayer.loadMetadata();
  assert.equal(nextPlayer.currentTime, 147);
});

test('ブラウザの戻る操作は更新された位置を使い、自動再生拒否後も操作で再試行できる', async (t) => {
  const { music, players, window, document, session } = await setup(t);
  music.setSceneMusic('facility');
  const player = players[0];
  player.currentTime = 12;
  window.emit('pagehide');
  session.setItem(positionKey, JSON.stringify({ facility: 88 }));
  player.rejectPlay = true;
  window.emit('pageshow', { persisted: true });
  await Promise.resolve();
  assert.equal(player.currentTime, 88);
  assert.equal(player.paused, true);
  player.rejectPlay = false;
  document.emit('click');
  assert.equal(player.currentTime, 88);
  assert.equal(player.paused, false);
});

test('保存データ破損・保存禁止・Audio非対応でもゲームの呼び出しを妨げない', async (t) => {
  const session = new MemoryStorage();
  session.setItem(positionKey, JSON.stringify({ town: -8, tavern: '31', dungeon: 181, victory: 2 }));
  const { music, players } = await setup(t, { session });
  music.setSceneMusic('unknown');
  music.setSceneMusic('__proto__');
  assert.equal(players.length, 0);
  music.setSceneMusic('town');
  assert.equal(players[0].currentTime, 0);
  music.setSceneMusic('dungeon');
  assert.equal(players[0].currentTime, 1, '長さ以上の位置は曲の範囲に収める');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  const noStorage = await import(`../js/battle-music.js?test=${++imports}`);
  assert.doesNotThrow(() => noStorage.setSceneMusic('town'));
  players[1].currentTime = 9;
  assert.doesNotThrow(() => noStorage.setSceneMusic('facility'));
  noStorage.setSceneMusic('town');
  assert.equal(players[1].currentTime, 9);
  delete globalThis.Audio;
  const noAudio = await import(`../js/battle-music.js?test=${++imports}`);
  assert.doesNotThrow(() => noAudio.startBattleMusic());
  assert.doesNotThrow(() => noAudio.finishBattleMusic('win'));
});


test('現行の全123地点と20地域の実ファイルが対応し、闘技場・未登録地点は共通曲', async (t) => {
  const data = await loadLiveData();
  const { music, players } = await setup(t);
  const base = new URL('../audio/regions/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('battle-region-manifest.json', base), 'utf8'));
  assert.equal(manifest.tracks.length, 20);
  const all = new Map();
  for (const item of manifest.tracks) {
    const suffix = String(item.region).padStart(2, '0');
    assert.equal(item.file, 'battle-map' + suffix + '.mp3');
    const file = readFileSync(new URL(item.file, base));
    assert.equal(file.length, item.bytes);
    assert.equal(createHash('sha256').update(file).digest('hex'), item.sha256);
    assert.ok(60 < item.duration_seconds && item.duration_seconds < 91);
    assert.ok(Math.abs(item.duration_seconds - item.source_duration_seconds + 0.064) < 0.025);
    assert.ok(item.master_true_peak_dbtp < -1);
    assert.ok(Math.abs(item.master_lufs + 18.5) <= 0.8);
    assert.equal(item.loop_crossfade_ms, 64);
    const master = readJson('world_map' + item.region + '.json');
    for (const node of master.nodes) {
      assert.ok(!all.has(node.id));
      all.set(node.id, suffix);
    }
  }
  assert.equal(all.size, 123);
  assert.equal(data.worldRoutes.nodes.length, all.size);
  for (const node of data.worldRoutes.nodes) {
    const suffix = all.get(node.id);
    assert.ok(suffix, node.id);
    const run = { dungeonId: node.id, worldStoneId: 'map_stone_origin' };
    assert.equal(music.battleMusicScene(data, run), 'battle-map' + suffix, node.id);
    music.startBattleMusic(data, run);
    assert.ok(players[0].src.endsWith('/regions/battle-map' + suffix + '.mp3?v=regional-battle-1'), node.id);
    assert.equal(players[0].volume, 0.3);
    assert.equal(players[0].loop, true);
  }
  music.startBattleMusic(data, { dungeonId: data.worldRoutes.nodes[0].id, challenge: { kind: 'arena' } });
  assert.match(players[0].src, /english-quest-battle\.mp3/);
  for (const run of [{}, { dungeonId: 'unknown' }, { dungeonId: data.worldRoutes.nodes[0].id, training: true }]) {
    music.startBattleMusic(data, run);
    assert.match(players[0].src, /english-quest-battle\.mp3/);
  }
  assert.equal(music.battleMusicScene({ worldRoutes: { layout: 'legacy', nodes: [{ id: 'old', region: 6 }] } }, { dungeonId: 'old' }), 'battle');
  assert.equal(players.length, 1);
});

test('地域をまたぐ遠征では現在地点の曲に替え、各地域の再生位置を別々に保持する', async (t) => {
  const { music, players, session, window } = await setup(t);
  const data = { worldRoutes: { layout: 'map1', nodes: [
    { id: 'grassland' }, { id: 'hill', region: 1 }, { id: 'glacier', region: 6 },
  ] } };
  const run = { dungeonId: 'grassland', worldStoneId: 'map_stone_origin' };
  music.startBattleMusic(data, run);
  const player = players[0];
  player.currentTime = 35;
  const sourceChanges = player.sourceChanges;
  // 同一地域の別地点は曲を読み直さない。
  run.dungeonId = 'hill';
  music.startBattleMusic(data, run);
  assert.equal(player.sourceChanges, sourceChanges);
  assert.equal(player.currentTime, 35);
  music.finishBattleMusic('win');
  assert.match(player.src, /battle-map01/);
  assert.equal(player.currentTime, 35);
  music.setSceneMusic('dungeon');
  assert.match(player.src, /dungeon-depths/);
  // 出発時の転移石はそのままでも、地域をまたいだ先の曲を選択する。
  run.dungeonId = 'glacier';
  music.startBattleMusic(data, run);
  assert.match(player.src, /battle-map06/);
  assert.equal(player.currentTime, 0);
  player.currentTime = 18;
  run.dungeonId = 'grassland';
  music.startBattleMusic(data, run);
  assert.match(player.src, /battle-map01/);
  assert.equal(player.currentTime, 35);
  run.dungeonId = 'glacier';
  music.startBattleMusic(data, run);
  assert.equal(player.currentTime, 18);
  window.emit('pagehide');
  const saved = JSON.parse(session.getItem(positionKey));
  assert.equal(saved['battle-map01'], 35);
  assert.equal(saved['battle-map06'], 18);
  const nextPage = await import(`../js/battle-music.js?test=${++imports}`);
  nextPage.startBattleMusic(data, run);
  assert.equal(players[1].currentTime, 18);
});

test('地域曲も読み上げ時の戦闘音量、BGMオフ、取得失敗時の共通曲を維持する', async (t) => {
  const { music, players, settings, document } = await setup(t);
  const data = { worldRoutes: { layout: 'map1', nodes: [{ id: 'a', region: 20 }] } };
  const run = { dungeonId: 'a' };
  music.setSpeechPlaying(true);
  music.startBattleMusic(data, run);
  const player = players[0];
  assert.equal(player.muted, false);
  assert.equal(player.volume, 0.3);
  player.currentTime = 19;
  settings.setItem(settingsKey, JSON.stringify({ music: 'off' }));
  music.startBattleMusic(data, run);
  assert.equal(player.paused, true);
  document.emit('click');
  assert.equal(player.paused, true);
  settings.setItem(settingsKey, JSON.stringify({ music: 'on' }));
  music.startBattleMusic(data, run);
  assert.equal(player.currentTime, 19);
  assert.equal(player.paused, false);
  player.error = { code: 4 };
  player.emit('error');
  assert.match(player.src, /english-quest-battle/);
  assert.equal(player.loop, true);
  assert.equal(player.muted, false);
  music.finishBattleMusic('lose');
  assert.match(player.src, /town-square/);
  assert.equal(player.muted, true);
});
