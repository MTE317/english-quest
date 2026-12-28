import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {rollOrdinaryBattleGear} from '../js/drop-refresh.js';
import {AFFIX_DESIGN_V4,isAffixV4Gear} from '../js/affix-design-v4.js';
import {seededRng} from './helpers.js';
import {starStonePlan,starStoneId} from '../js/workshop-materials.js';
import * as workshop from '../js/workshop.js';
import {changeJobAndRecommend} from '../js/growth.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../js/arena-jobs.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
test('公開工房に制作・再鍛造・昇格・移植・調合の取引APIを含まない',()=>{
  assert.deepEqual(Object.keys(workshop).sort(),[
    'bulkDismantleTargets','bulkDismantleText','bulkDismantleYield','dismantle',
    'dismantleMany','dismantleRewardLines','enhance','enhanceQuote',
  ]);
});
test('★1〜12の強化10段階・固定付与・実支払いと還元を維持し、廃止素材は分解で復活しない',()=>{
  for(let star=1;star<=12;star++){
    const g=fresh();g.gold=1e9;
    const [gear]=rollOrdinaryBattleGear(data,g,star,seededRng(star),r=>r.category==='weapon'?1:0,
      {affixDesignVersion:AFFIX_DESIGN_V4,introEquipmentTrial:true,cloakAccessoryTrial:true},1);
    assert.ok(isAffixV4Gear(gear));
    assert.ok(Object.keys(gear.affixes).length);
    g.storage.gear.push(gear);
    const id=starStoneId(star);
    g.storage.materials[id]=1000;
    const effects=structuredClone(gear.affixes);
    for(let level=0;level<10;level++){
      const q=workshop.enhanceQuote(data,g,gear), plan=starStonePlan(g,q.stone);
      assert.equal(q.odds,1);assert.equal(q.mana,null);assert.equal(q.stone.star,star);
      const before=g.gold,stock=g.storage.materials[id];
      workshop.enhance(data,g,gear,()=>{throw Error('強化は抽選不要');},{expectedStonePayment:plan.payment});
      assert.equal(gear.enh,level+1);assert.equal(g.gold,before-q.price);
      assert.equal(g.storage.materials[id],stock-q.stone.count);
      assert.deepEqual(gear.affixes,effects);
    }
    assert.equal(workshop.enhanceQuote(data,g,gear),null);
    const clean=workshop.bulkDismantleYield(data,[gear]);
    gear.enhancePaidFragments={1:100};gear.craftPaidMaterials={[id]:100};
    assert.deepEqual(workshop.bulkDismantleYield(data,[gear]),clean);
    assert.deepEqual(clean.fragments,{});
    assert.ok(!clean.craftRefund);
    assert.ok((clean.crystalRolls??[]).every(r=>r.id.startsWith('star_luck_')));
    const previous=g.storage.materials[id];
    workshop.dismantle(data,g,gear,()=>.999999);
    assert.equal(g.storage.materials[id],previous+clean.stones[id]);
    assert.ok(Object.keys(g.storage.materials).every(key=>data.materials.has(key)));
  }
});
test('現行Aの転職は解放前を拒否、解放後は初回から無料で全装備UIDを保存',()=>{
  const g=fresh(); g.gold=0;g.storage.materials={};
  const target=JOB_ARENA_TIERS[0].jobs[0];
  const before=structuredClone(g);
  assert.throws(()=>changeJobAndRecommend(data,g,0,target),/まだ選べない/);
  assert.deepEqual(g,before);
  g.cleared[JOB_ARENA_TIERS[0].gateSiteId]=1;
  grantArenaJobs(data,g,JOB_ARENA_TIERS[0].id);
  const uids=()=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid).sort((a,b)=>a-b);
  const expected=uids();
  assert.equal(changeJobAndRecommend(data,g,0,target),0);
  assert.equal(g.party[0].job,target);assert.deepEqual(uids(),expected);
  assert.equal(g.gold,0);assert.deepEqual(g.storage.materials,{});
});
