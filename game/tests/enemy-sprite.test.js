import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('初期地域の通常敵とボスに、48pxの実在するスプライトを用意する', () => {
  for (const [dungeonId, ids] of Object.entries({
    region1_a: ['slime','nut_squirrel','pollen_bug','snow_hare'],
    region1_b: ['slime','cave_rat','cave_bat','m01_001'],
    region1_c: ['slime','nut_squirrel','poison_cap','prank_pixie','mushroom_soldier','glowmoss_sprite'],
    region1_d: ['wolf_pup','goblin','m01_002','cave_rat'],
    region1_e: ['skeleton','fort_bandit','poison_spider','wandering_armor','fire_lizard','dark_crow','ice_ghost','bog_zombie'],
    region1_f: ['slime','nut_squirrel','prank_pixie','pollen_bug','snow_hare','mushroom_soldier','m01_006','marsh_frog','mud_slime','wisp_dragonfly'],
    region1_g: ['skeleton','fort_bandit','stone_statue','paper_golem','rock_troll','stone_giant'],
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
  assert.equal(enemySpriteUrl('blooming_hill','slime'),undefined);
  assert.equal(enemySpriteUrl('region1_b','goblin'),undefined);
  assert.equal(enemySpriteUrl('region1_e','skeleton'),enemySpriteUrl('region1_g','skeleton'));
  assert.equal(enemySpriteUrl('region1_d','stone_giant'),undefined);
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
  assert.equal(withArt.children[0].attrs.width,48);
  const midboss = battleEnemyArt('map1_well',{monsterId:'map1_well_keeper'});
  assert.equal(midboss.children[0].attrs.height,64);
  withArt.children[0].listeners.error();
  assert.equal(withArt.textContent,'🟢');
  assert.equal(battleEnemyArt('region1_a',{monsterId:'cave_bat',icon:'🦇'}).textContent,'🦇');
});

test('初期地域の通常敵とボスプールをすべてカバーする', () => {
  const config = JSON.parse(readFileSync(new URL('../../data/world_region1.json', import.meta.url), 'utf-8'));
  for (const node of config.nodes) {
    const id = node.id;
    for (const section of node.sections) {
      for (const monsterId of section.pool) {
        assert.ok(enemySpriteUrl(id, monsterId), id + ': ' + monsterId);
      }
    }
    if (node.bossId) assert.ok(enemySpriteUrl(id, node.bossId), id + ': ' + node.bossId);
  }
});

test('MAP1の全9地点で、四季・区間・ボスを含む全32種に画像がある', () => {
  const cfg = JSON.parse(readFileSync(new URL('../../data/world_map1.json', import.meta.url), 'utf8'));
  const checked = new Set();
  assert.equal(cfg.nodes.length, 9);
  for (const n of cfg.nodes) for (const id of new Set([...n.sections.flatMap(section => section.pool), n.bossId].filter(Boolean))) {
    const url = enemySpriteUrl(n.id, id);
    assert.ok(url, `${n.id}: ${id} に画像がない`);
    checked.add(id);
    const file = readFileSync(new URL(url));
    assert.equal(file.subarray(1,4).toString(), 'PNG');
    const size = id === n.bossId ? (n.bossKind === '中ボス' ? 64 : 72) : 48;
    assert.equal(file.readUInt32BE(16), size);
    assert.equal(file.readUInt32BE(20), size);
  }
  assert.equal(checked.size, 32);
  assert.equal(enemySpriteUrl('map1_valley','not_an_enemy'), undefined);
  assert.equal(enemySpriteUrl('region1_g','map1_well_keeper'), undefined);
});
