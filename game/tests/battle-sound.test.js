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
