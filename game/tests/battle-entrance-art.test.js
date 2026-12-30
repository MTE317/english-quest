import test from 'node:test';
import assert from 'node:assert/strict';
import { battleEnemyArt, prepareEntranceEnemyArt } from '../js/ui/enemy-sprite.js';

function cards(...images) {
  return { children: images.map(image => ({ querySelectorAll: selector => {
    assert.equal(selector, '.battle-enemy-sprite');
    return image == null ? [] : Array.isArray(image) ? image : [image];
  } })) };
}

test('入場中に今回の敵画像のデコードを待ち、成功した画像は保持する', async () => {
  let finish, completed = false;
  const image = { parentElement: { textContent: '' }, decode: () => new Promise(resolve => { finish = resolve; }) };
  const fallbacks = new Set();
  const preparation = prepareEntranceEnemyArt(cards(image, null), [{ icon: '🐺' }, { icon: '🐝' }], fallbacks, 1000)
    .then(() => { completed = true; });
  assert.equal(completed, false);
  finish();
  await preparation;
  assert.equal(completed, true);
  assert.equal(image.parentElement.textContent, '');
  assert.equal(fallbacks.size, 0);
});

test('デコードに失敗または時間切れした敵だけ絵文字に替え、遅延読み込みでも戻さない', async () => {
  let finish;
  const image = decode => ({ parentElement: { textContent: '' }, decode });
  const success = image(() => Promise.resolve());
  const broken = image(() => Promise.reject(new Error('broken image')));
  const slow = image(() => new Promise(resolve => { finish = resolve; }));
  const fallbacks = new Set();
  await prepareEntranceEnemyArt(cards(success, broken, slow, null),
    [{ icon: '🐺' }, { icon: '🦇' }, { icon: '🐝' }, { icon: '🐉' }], fallbacks, 10);
  assert.deepEqual([...fallbacks], [1, 2]);
  assert.equal(success.parentElement.textContent, '');
  assert.equal(broken.parentElement.textContent, '🦇');
  assert.equal(slow.parentElement.textContent, '🐝');
  finish();
  await Promise.resolve();
  assert.deepEqual([...fallbacks], [1, 2]);
  assert.equal(slow.parentElement.textContent, '🐝');
});

test('時間切れした敵の再描画は画像への再リクエストをせず絵文字のままにする', t => {
  const prior = globalThis.document;
  globalThis.document = { createElement: tag => ({
    tag, attrs: {}, children: [], setAttribute(k,v) { this.attrs[k] = v; },
    addEventListener() {}, append(node) { this.children.push(node); },
  }) };
  t.after(() => { if (prior === undefined) delete globalThis.document; else globalThis.document = prior; });
  const fallback = battleEnemyArt('region1_a', { monsterId: 'slime', icon: '🟢' }, { fallbackOnly: true });
  assert.equal(fallback.textContent, '🟢');
  assert.equal(fallback.children.length, 0);
  assert.equal(battleEnemyArt('region1_a', { monsterId: 'slime', icon: '🟢' }).children[0].tag, 'img');
});

test('合体後の2枚は片方だけ成功しても完了扱いにしない', async () => {
  const wrapper={textContent:''};
  const success={parentElement:wrapper,decode:()=>Promise.resolve()};
  const broken={parentElement:wrapper,decode:()=>Promise.reject(new Error('broken second image'))};
  const fallbacks=new Set();
  await prepareEntranceEnemyArt(cards([success,broken]),[{icon:'🐉'}],fallbacks,30);
  assert.deepEqual([...fallbacks],[0]);
  assert.equal(wrapper.textContent,'🐉');
});
