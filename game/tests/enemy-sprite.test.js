import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('草原の敵3種だけに、48pxの実在するスプライトを用意する', () => {
  for (const id of ['slime','nut_squirrel','pollen_bug']) {
    const url = enemySpriteUrl('region1_a',id);
    assert.ok(url);
    const file = readFileSync(new URL(url));
    assert.equal(file.subarray(1,4).toString(),'PNG');
    assert.equal(file.readUInt32BE(16),48);
    assert.equal(file.readUInt32BE(20),48);
  }
  assert.equal(enemySpriteUrl('region1_a','snow_hare'),undefined);
  assert.equal(enemySpriteUrl('world_a','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','slime'),undefined);
});

test('画像のない敵または画像取得が失敗した場合は元の絵文字を表示する', t => {
  const createElement = tag => ({
    tag, attrs: {}, listeners: {}, children: [],
    setAttribute(k,v) { this.attrs[k]=v; },
    addEventListener(k,v) { this.listeners[k]=v; },
    append(node) { this.children.push(node); },
  });
  const prior = globalThis.document;
  globalThis.document = { createElement };
  t.after(() => {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  });
  const withArt = battleEnemyArt('region1_a',{monsterId:'slime',icon:'🟢'});
  assert.equal(withArt.attrs['aria-hidden'],'true');
  assert.equal(withArt.children[0].attrs.alt,'');
  withArt.children[0].listeners.error();
  assert.equal(withArt.textContent,'🟢');
  assert.equal(battleEnemyArt('region1_a',{monsterId:'snow_hare',icon:'🐇'}).textContent,'🐇');
});
