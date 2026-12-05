import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('草原・井戸・小道・旧道・墓地の通常敵に、48pxの実在するスプライトを用意する', () => {
  for (const [dungeonId, ids] of Object.entries({
    region1_a: ['slime','nut_squirrel','pollen_bug','snow_hare'],
    region1_b: ['slime','cave_rat','cave_bat','m01_001'],
    region1_c: ['slime','nut_squirrel','poison_cap','prank_pixie','mushroom_soldier','glowmoss_sprite'],
    region1_d: ['wolf_pup','goblin','m01_002','cave_rat'],
    region1_e: ['skeleton','fort_bandit','poison_spider','wandering_armor','fire_lizard','dark_crow','ice_ghost','bog_zombie'],
  })) for (const id of ids) {
    const url = enemySpriteUrl(dungeonId,id);
    assert.ok(url);
    const file = readFileSync(new URL(url));
    assert.equal(file.subarray(1,4).toString(),'PNG');
    assert.equal(file.readUInt32BE(16),48);
    assert.equal(file.readUInt32BE(20),48);
  }
  assert.equal(enemySpriteUrl('region1_a','cave_bat'),undefined);
  assert.equal(enemySpriteUrl('world_a','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','nut_squirrel'),undefined);
  assert.equal(enemySpriteUrl('region1_f','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','goblin'),undefined);
  assert.equal(enemySpriteUrl('region1_g','skeleton'),undefined);
  assert.equal(enemySpriteUrl('region1_b','cave_rat'),enemySpriteUrl('region1_d','cave_rat'));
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
  assert.equal(battleEnemyArt('region1_a',{monsterId:'cave_bat',icon:'🦇'}).textContent,'🦇');
});

test('草原・井戸・小道・旧道・墓地の通常敵プールをすべてカバーする', () => {
  const config = JSON.parse(readFileSync(new URL('../../data/world_region1.json', import.meta.url), 'utf-8'));
  for (const id of ['region1_a', 'region1_b', 'region1_c', 'region1_d', 'region1_e']) {
    const node = config.nodes.find(n => n.id === id);
    assert.ok(node);
    for (const section of node.sections) {
      for (const monsterId of section.pool) {
        assert.ok(enemySpriteUrl(id, monsterId), id + ': ' + monsterId);
      }
    }
  }
});
