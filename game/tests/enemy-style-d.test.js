import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { decodeSprite, measureSprite } from '../verification/enemy-style-d/png.mjs';
import { battleEnemyArt, enemySpriteUrl, monsterSpriteUrl } from '../js/ui/enemy-sprite.js';
import { rareSpecies } from '../js/rare-species.js';
import { catalogMonsters } from '../js/monster-catalog.js';
import { CHAMPION_TIERS } from '../js/arena-champions.js';

const read = name => JSON.parse(readFileSync(new URL('../../data/'+name+'.json',import.meta.url),'utf8'));
const sizeByGrade = {normal:48, seasonal:48, rare:48, strong:64, midboss:64,
  regionalBoss:72, optionalBoss:72, boss:72, bounty:72};

test('全地域の画像区分・図鑑・再登場先の戦闘表示・PNGの画素を照合する', async t => {
  const data = await loadLiveData();
  const grades = new Map();
  const add = (id, grade) => {
    assert.ok(sizeByGrade[grade], id + ' 区分 ' + grade);
    assert.ok(!grades.has(id), id + ' 二重登録');
    grades.set(id, grade);
  };
  for (const [id,m] of Object.entries(read('world_enemy_redesign').enemies)) add(id,m.grade);
  const {oldRoad,strongEncounters} = read('world_star1_encounters');
  add(oldRoad.boss.id,'regionalBoss');
  for (const {enemy} of Object.values(strongEncounters)) add(enemy.id,'strong');
  const regions = new Set(data.worldRoutes.nodes.map(n=>n.region).filter(n=>n>=6));
  for (const region of regions) {
    for (const [id,m] of Object.entries(read('world_map'+region).enemies)) add(id,m.role);
  }
  for (const {id} of rareSpecies) add(id,'rare');
  // 闘技場は job-arena-v2-art / champion-style-d で個別検査する。
  const champions = new Set(CHAMPION_TIERS.map(tier=>tier.enemyId));
  assert.deepEqual(new Set(catalogMonsters(data).map(m=>m.id).filter(id=>!id.startsWith('job_trial_') && !champions.has(id) && !data.monsters.get(id)?.skillProfile?.strongExpansion)), new Set(grades.keys()));

  const prior = globalThis.document;
  t.after(()=>{ if (prior===undefined) delete globalThis.document; else globalThis.document = prior; });
  globalThis.document = {createElement:()=>({
    setAttribute(k,v){this[k]=v;}, addEventListener(){}, append(img){this.img=img;},
  })};
  const seen = new Set();
  for (const site of data.worldRoutes.nodes) {
    for (const {id} of site.habitat) {
      const monster=data.monsters.get(id);
      if(monster?.skillProfile?.strongExpansion){
        assert.ok(monster.icon,id);
        assert.equal(battleEnemyArt(site.id,{monsterId:id,icon:monster.icon}).textContent,monster.icon);
        continue;
      }
      const expected = sizeByGrade[grades.get(id)];
      const url = monsterSpriteUrl(id);
      assert.ok(expected && url, site.id + '/' + id);
      assert.equal(enemySpriteUrl(site.id,id),url,id);
      const {img} = battleEnemyArt(site.id,{monsterId:id});
      assert.deepEqual([img.src,img.width,img.height,img['data-art-size']],
        [url,expected,expected,expected], site.id + '/' + id);
      seen.add(id);
    }
  }
  const digests = new Map();
  for (const [id,grade] of grades) {
    if (grade!=='rare') assert.ok(seen.has(id),id + ' 未配置');
    const size = sizeByGrade[grade];
    const url = new URL(monsterSpriteUrl(id));
    assert.equal(url.pathname,new URL('../assets/enemies/'+id+'.png',import.meta.url).pathname,id);
    const pixels = decodeSprite(readFileSync(url),size,id);
    const {colors,pad,outline,area} = measureSprite(pixels,size,id);
    const digest = createHash('sha256').update(pixels).digest('hex');
    assert.ok(!digests.has(digest),id + ' と ' + digests.get(digest) + ' の画像が同一');
    digests.set(digest,id);
    assert.ok(area>=0.15 && area<=0.75, id + ' 占有率 ' + area);
    // 希少種は別制作の既存12枚。配置地域の通常・固定敵とパレットを分ける。
    if (grade==='rare') {
      assert.ok(pad>=1,id);
      continue;
    }
    assert.ok(pad>=2 && pad<=4, id + ' 余白 ' + pad);
    assert.ok(colors>=8 && colors<=(size===48?32:48),id + ' 色数 ' + colors);
    assert.ok(outline>=0.88,id + ' 暗い輪郭の割合 ' + outline);
  }
});
