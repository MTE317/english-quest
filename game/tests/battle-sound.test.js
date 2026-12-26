import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryStorage } from './helpers.js';

test('回避音は音源を先読み・再利用し、効果音設定OFFなら鳴らさない', async (t) => {
  const original = new Map(['AudioContext', 'fetch', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const localStorage = new MemoryStorage();
  const asset = readFileSync(new URL('../audio/battle-evade.wav', import.meta.url));
  assert.equal(asset.toString('ascii', 0, 4), 'RIFF');
  assert.equal(asset.toString('ascii', 8, 12), 'WAVE');
  assert.ok(asset.length < 100000);
  let fetches = 0, decodes = 0, starts = 0;
  const buffer = {};
  class AudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    async decodeAudioData(bytes) { decodes++; assert.equal(bytes.byteLength, asset.length); return buffer; }
    createBufferSource() {
      return { connect() {}, start() { assert.equal(this.buffer, buffer); starts++; } };
    }
  }
  const fetch = async url => {
    fetches++;
    assert.match(url.toString(), /battle-evade\.wav$/);
    return { ok: true, arrayBuffer: async () => Uint8Array.from(asset).buffer };
  };
  for (const [key, value] of Object.entries({ AudioContext, fetch, localStorage }))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { unlockBattleSound, playBattleEvadeSound } = await import('../js/battle-sound.js?evade-test');
  localStorage.setItem('englishQuest.settings.v1', '{"effects":"off"}');
  unlockBattleSound();
  await playBattleEvadeSound();
  assert.equal(fetches, 0);
  assert.equal(starts, 0);
  localStorage.setItem('englishQuest.settings.v1', '{"effects":"on"}');
  unlockBattleSound();
  await playBattleEvadeSound();
  await playBattleEvadeSound();
  assert.equal(fetches, 1);
  assert.equal(decodes, 1);
  assert.equal(starts, 2);
  localStorage.setItem('englishQuest.settings.v1', '{"effects":"off"}');
  await playBattleEvadeSound();
  assert.equal(starts, 2);
});

test('勝利SEは戦闘時だけ先読みし、BGM設定から独立して毎勝利に一度だけ重ねる', async t => {
  const original = new Map(['AudioContext', 'fetch', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const localStorage = new MemoryStorage();
  const requests = [], sources = [], gains = [];
  const assets = new Map(['battle-evade.wav','english-quest-victory.mp3'].map(name => [name,
    readFileSync(new URL('../audio/' + name, import.meta.url))]));
  let delayed = false, resolveVictory;
  const decoded = [];
  class AudioContext {
    state = 'running';
    destination = {};
    async decodeAudioData(bytes) { decoded.push(bytes.byteLength); return { length: bytes.byteLength }; }
    createBufferSource() {
      const source = { starts:0, stops:0, connect(node) { this.output=node; },
        start() { this.starts++; }, stop() { this.stops++; this.onended?.(); }, disconnect() {} };
      sources.push(source);
      return source;
    }
    createGain() {
      const gain = {gain:{value:1}, connect() {}, disconnect() {}};
      gains.push(gain);
      return gain;
    }
  }
  const fetch = async url => {
    const name = new URL(url).pathname.split('/').at(-1);
    requests.push(name);
    if (name === 'english-quest-victory.mp3' && delayed)
      await new Promise(resolve => { resolveVictory=resolve; });
    return {ok:true,arrayBuffer:async()=>Uint8Array.from(assets.get(name)).buffer};
  };
  for (const [key,value] of Object.entries({AudioContext,fetch,localStorage}))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const sound = await import('../js/battle-sound.js?victory-test');
  localStorage.setItem('englishQuest.settings.v1', JSON.stringify({music:'off',effects:'on'}));
  sound.unlockBattleSound();
  assert.deepEqual(requests, ['battle-evade.wav']);
  delayed = true;
  sound.prepareBattleVictorySound();
  assert.deepEqual(requests, ['battle-evade.wav','english-quest-victory.mp3']);
  // 勝利画面を離れたあとで音源が届いても遅れて鳴らさない。
  const pending = sound.playBattleVictorySound();
  sound.stopBattleVictorySound();
  resolveVictory();
  await pending;
  assert.equal(sources.length, 0);
  await sound.playBattleVictorySound();
  assert.equal(sources.length, 1);
  assert.equal(sources[0].starts, 1);
  assert.equal(sources[0].buffer.length, assets.get('english-quest-victory.mp3').length);
  assert.equal(gains[0].gain.value, 0.15);
  await sound.playBattleVictorySound();
  assert.equal(sources[0].stops, 1);
  assert.equal(sources[1].starts, 1);
  sources[1].onended();
  sound.stopBattleVictorySound();
  assert.equal(sources[1].stops, 0);
  assert.equal(requests.filter(name=>name.includes('victory')).length, 1);
  assert.equal(decoded.filter(length=>length===assets.get('english-quest-victory.mp3').length).length, 1);
  localStorage.setItem('englishQuest.settings.v1', JSON.stringify({music:'on',effects:'off'}));
  await sound.playBattleVictorySound();
  assert.equal(sources.length, 2);
});
