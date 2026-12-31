import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {FIXED_DROP_SITES, siteDropGroups, siteDropLabel} from '../js/fixed-drop-sites.js';
import {fixedDropDistribution} from '../js/fixed-equipment-drops.js';
import {fixedSiteForNode, fixedVictoryEquipmentDescriptors} from '../js/fixed-equipment-acquisition.js';

const data = await loadPublicGameData();
const catalog = data.fixedEquipmentCatalog;
const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
const weapons = {
  blade:['sword','greatsword','katana','dagger'], assault:['axe','hammer','fist'],
  reach:['spear','scythe','whip'], ranged:['bow','gun'], focus:['staff','tome','instrument','fan'],
};
const groups = [...Object.keys(weapons), 'armor','shield','cloak','accessory'];

test('全123地点は均衡1・武器全般12・単独43・複合67。各★に9分類と武器全般を配置', () => {
  assert.equal(nodes.length,123);
  assert.deepEqual(Object.keys(FIXED_DROP_SITES).sort(), nodes.map(n=>n.id).sort());
  const sites = Object.values(FIXED_DROP_SITES);
  assert.deepEqual(siteDropGroups('map1_grassland'),[]);
  assert.equal(sites.filter(g=>!g.length).length,1);
  assert.equal(sites.filter(g=>g.length===1 && g[0]!=='weapon').length,43);
  assert.equal(sites.filter(g=>g.length===2).length,67);
  for (const g of sites) {
    assert.equal(g.length,new Set(g).size);
    if (g.includes('weapon')) assert.deepEqual(g,['weapon']);
  }
  for (let star=1; star<=12; star++) {
    const tier = nodes.filter(n=>n.rank===star).flatMap(n=>siteDropGroups(n.id));
    assert.equal(tier.filter(key=>key==='weapon').length,1);
    assert.deepEqual(new Set(tier), new Set([...groups,'weapon']));
  }
  assert.equal(siteDropLabel('map1_well'),'強襲系・防具');
  assert.throws(()=>siteDropGroups('missing'),/未設定/);
});

// Independently add up each share in percentage points, down to individual models.
function expected(pool, targets) {
  const weights = new Map(pool.map(m=>[m.id,0]));
  function share(key, points) {
    const parts = new Map();
    for (const row of pool) {
      if (weapons[key] ? row.category!=='weapon' || !weapons[key].includes(row.subtype) : row.category!==key) continue;
      const part = key==='armor' ? row.subtype+row.slot : key==='accessory' ? 'all' : row.subtype;
      if (!parts.has(part)) parts.set(part,[]);
      parts.get(part).push(row.id);
    }
    assert.ok(parts.size,key);
    for (const ids of parts.values())
      for (const id of ids) weights.set(id,weights.get(id)+points/parts.size/ids.length);
  }
  if (targets.length===1) {
    const [key] = targets;
    share('weapon',weapons[key] ? 30 : key==='weapon' ? 60 : 20);
    share('armor',key==='armor' ? 60 : 20);
    const gear = ['shield','cloak','accessory'].includes(key) ? 30 : 20;
    share('shield',gear*5/38);
    share('cloak',gear*12/38);
    share('accessory',gear*21/38);
    if (!['weapon','armor'].includes(key)) share(key,30);
  } else {
    const base = targets.length ? .8 : 1;
    for (const [key,points] of Object.entries({weapon:32,armor:30,shield:5,cloak:12,accessory:21}))
      share(key,points*base);
    for (const key of targets) share(key,10);
  }
  return weights;
}

test('全地点の同★・越境先の全モデルで確率を照合し、実際の勝利精算にも同じ配分を使う', () => {
  for (const {id:siteId,rank:star} of nodes) {
    const site = fixedSiteForNode(star,siteId);
    const run = {fixedEquipmentSchema:catalog.schema, fixedEquipmentDropSite:site};
    for (let tier=Math.max(1,star-1);tier<=Math.min(12,star+2);tier++) {
      const weights = expected(catalog.atStar(tier),site.groups);
      const rows = fixedDropDistribution(catalog,star,tier,{siteId});
      assert.equal(rows.length,weights.size);
      let sum = 0;
      for (const {id,probability} of rows) {
        assert.ok(probability>0 && Math.abs(probability*100-weights.get(id))<1e-9,siteId+' '+id);
        sum+=probability;
      }
      assert.ok(Math.abs(sum-1)<1e-10);
      let draw = .4123;
      const picked = rows.find(r=>(draw-=r.probability)<0);
      const offset=tier-star;
      const starDraw=star===1?(offset===2?.005:offset===1?.06:.5)
        :offset===2?.025:offset===1?.1:offset===0?.3:.7;
      const rolls = [0,starDraw,.4123,...(tier<=star ? [.9999] : [])];
      assert.deepEqual(fixedVictoryEquipmentDescriptors(catalog,run,siteId,star,'normal',()=>rolls.shift()),
        [{id:picked.id,quality:tier<=star ? 3 : 0}]);
      assert.equal(rolls.length,0);
    }
  }
});

test('新規遠征の絞り込み・旧地点倍率を拒否し、旧遠征だけは通常戦の追加25%を維持',()=>{
  for (const option of [{focus:{mode:'category',category:'weapon'}},{siteCategory:'weapon'}])
    assert.throws(()=>fixedDropDistribution(catalog,1,1,{siteId:'map1_well',...option}),/抽選世代/);
  const run = {fixedEquipmentSchema:catalog.schema};
  const count = (site,r) => fixedVictoryEquipmentDescriptors(catalog,{...run,fixedEquipmentDropSite:site},
    'map1_grassland',1,'normal',()=>r).length;
  const old = {star:1,siteId:'map1_grassland',revision:3,category:null};
  assert.equal(count(old,.5),1);
  assert.equal(count(old,.75),2);
  const previous={...fixedSiteForNode(1,'map1_grassland'),revision:4};
  assert.equal(count(previous,.5),2);
  const rev5={...fixedSiteForNode(1,'map1_grassland'),revision:5};
  assert.equal(count(rev5,.499999),1);
  assert.equal(count(rev5,.5),0);
  const rev6={...fixedSiteForNode(1,'map1_grassland'),revision:6};
  assert.equal(count(rev6,.299999),1);
  assert.equal(count(rev6,.3),0);
  const rev7={...fixedSiteForNode(1,'map1_grassland'),revision:7};
  assert.equal(count(rev7,.199999),1);
  assert.equal(count(rev7,.2),0);
  assert.equal(count(fixedSiteForNode(1,'map1_grassland'),.499999),1);
  assert.equal(count(fixedSiteForNode(1,'map1_grassland'),.5),0);
});
