import test from 'node:test';
import assert from 'node:assert/strict';
import { entranceCssArtUrls, prepareEntranceCssArt } from '../js/ui/battle-entrance-visuals.js';

const root = backgrounds => ({ querySelectorAll(selector) {
  assert.equal(selector, '.battle-stage, .battle-ally-icon .pixel-portrait, .battle-command-icon');
  return backgrounds.map(backgroundImage => ({ backgroundImage }));
} });
const readStyle = node => node;

test('入場画面の背景・肖像・コマンドの表示中URLだけを重複なく抽出する', () => {
  const backgrounds = root([
    'linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6)), url("https://example.test/scene.webp?v=1")',
    'url("https://example.test/portrait.png")', 'url("https://example.test/portrait.png")',
    "url('https://example.test/commands.png')", 'none',
  ]);
  assert.deepEqual(entranceCssArtUrls(backgrounds, readStyle), [
    'https://example.test/scene.webp?v=1', 'https://example.test/portrait.png', 'https://example.test/commands.png',
  ]);
});

test('CSS画像を並行デコードし、失敗・時間切れでも期限内の準備を破棄しない', async () => {
  const seen = [];
  let complete;
  const backgrounds = root(['url("slow")', 'url("broken")', 'url("fast")', 'url("fast")']);
  const createImage = () => ({ decode() {
    seen.push(this.src);
    if (this.src === 'slow') return new Promise(resolve => { complete = resolve; });
    if (this.src === 'broken') return Promise.reject(Error('missing'));
    return Promise.resolve();
  } });
  await prepareEntranceCssArt(backgrounds, 15, {readStyle, createImage});
  assert.deepEqual(seen, ['slow', 'broken', 'fast']);
  complete();
});

test('すべてのCSS画像が成功した時点で待機を完了する', async () => {
  let decoded = false;
  await prepareEntranceCssArt(root(['url("ready")']), 1000, {readStyle, createImage: () => ({
    decode: () => Promise.resolve().then(() => { decoded = true; }),
  })});
  assert.equal(decoded, true);
});
