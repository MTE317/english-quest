import test from 'node:test';
import assert from 'node:assert/strict';
import { CRAFT_MATERIAL_ROWS, CRAFT_DROP_ROWS, CRAFT_RARE_ROWS } from '../js/crafting-loot-v1-data.js';
import { rollCraftEnemyMaterials, rollCraftRareBonus, installCraftingLootV1, craftRareRewardInfo } from '../js/crafting-loot-v1.js';
import { loadPublicGameData, loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { rollBattleLoot } from '../js/loot.js';
import { fixedSiteForNode } from '../js/fixed-equipment-acquisition.js';
import { FIXED_EQUIPMENT_SCHEMA } from '../js/fixed-equipment.js';
import { makeRare, RARE_RATE } from '../js/rare-species.js';
import { rareRewards } from '../js/rare-rewards.js';
import { LOOT_SEARCH_KEY } from '../js/loot-search.js';
import { MAGIC_STONE_RECIPES } from '../js/magic-stone-recipe-data.js';
import { magicUniqueSource } from '../js/magic-stone-economy.js';

const unpack=loot=>Object.fromEntries(loot.materials.map(({id,count})=>[id,count]));
const constant=n=>()=>n;
const sequence=values=>()=>{assert.ok(values.length,'unexpected draw');return values.shift();};

test('all 869 enemy-star rows: independent common/rare slots, exact search cap, shared magic only once',()=>{
  assert.equal(CRAFT_DROP_ROWS.length,869);
  for(const [id,star,common,rare,cp,rp,shared] of CRAFT_DROP_ROWS){
    const enemy={id,hp:0};
    assert.notEqual(common,rare);
    if(shared)assert.equal(magicUniqueSource(id).id,rare);
    for(const lootSearch of [false,true]){
      const rate=lootSearch?Math.min(.9,rp*2):rp;
      for(const [c,r,expected] of [[cp-1e-8,rate-1e-8,{[common]:1,[rare]:1}],[cp,rate,{}],
        [cp-1e-8,rate,{[common]:1}],[cp,rate-1e-8,{[rare]:1}]]){
        let cv=shared?[c]:[c,r],mv=shared?[r]:[];
        assert.deepEqual(rollCraftEnemyMaterials(star,[enemy],sequence(cv),sequence(mv),{lootSearch}),expected);
        assert.equal(cv.length+mv.length,0);
      }
    }
    assert.deepEqual(rollCraftEnemyMaterials(star,[enemy,enemy],constant(0),constant(0)),{[common]:2,[rare]:2});
    assert.deepEqual(rollCraftEnemyMaterials(star,[{id,hp:1},{id,hp:0,fled:true}],sequence([]),sequence([])),{});
    assert.deepEqual(rollCraftEnemyMaterials(star,[{id,hp:1,statuses:{petrify:true}}],constant(0),constant(0)),{[common]:1,[rare]:1});
  }
  assert.throws(()=>rollCraftEnemyMaterials(1,[{id:'unknown'}],constant(0),constant(0)));
});

test('all 56 rare habitats: exact award counts, independent hits/misses, all destinations accessible',()=>{
  assert.equal(RARE_RATE,.08);
  const counts={};
  for(const [site,star,species,type,payload] of CRAFT_RARE_ROWS){
    counts[type]=(counts[type]??0)+1;
    assert.equal(makeRare(site).monsterId,species);
    const info=craftRareRewardInfo(site,star,species);
    assert.equal(info.type,type);
    assert.equal(craftRareRewardInfo(site,star,'unknown'),null);
    if(type==='equipment')assert.deepEqual(info,{type,commonTrials:4,commonChance:.8,rareTrials:2,rareChance:.6});
    else if(type==='gold')assert.deepEqual(info,{type,gold:payload});
    else if(type==='ap')assert.deepEqual(info,{type,ap:payload});
    else assert.deepEqual(info,{type,materialId:payload[0],trials:payload[1],chance:payload[2]});
    const miss=rollCraftRareBonus(site,star,species,constant(.9999));
    const hit=rollCraftRareBonus(site,star,species,constant(0));
    assert.deepEqual(rollCraftRareBonus(site,star,null,sequence([])),{gold:0,materials:{}});
    assert.throws(()=>rollCraftRareBonus(site,star,'wrong',constant(0)));
    if(type==='gold'){
      assert.deepEqual(hit,{gold:payload,materials:{}});
      assert.deepEqual(miss,hit);
    }else{
      assert.deepEqual(miss,{gold:0,materials:{}});
      assert.equal(hit.gold,0);
      if(type==='equipment'){
        const [common,pool]=payload;
        assert.deepEqual(hit.materials,{[common]:4,[pool[0]]:2});
        for(let i=0;i<pool.length;i++){
          const queue=[.8,.8,.8,.8,.599999,(i+.5)/pool.length,.6];
          assert.deepEqual(rollCraftRareBonus(site,star,species,sequence(queue)).materials,{[pool[i]]:1});
          assert.equal(queue.length,0);
        }
      }else if(type==='magic'){
        const [core,trials,p]=payload;
        assert.deepEqual(hit.materials,{[core]:trials});
        assert.deepEqual(rollCraftRareBonus(site,star,species,sequence(Array(trials).fill(p))).materials,{});
      }else assert.equal(rareRewards(star).ap,payload);
    }
  }
  assert.deepEqual(counts,{gold:8,ap:18,magic:21,equipment:9});
});

test('seeded sample: frequencies and joint success reflect independent probabilities',()=>{
  const row=CRAFT_DROP_ROWS.find(x=>x[6]&&x[4]>0&&x[5]<.45);
  const [id,star,common,rare,cp,rp]=row;
  const random=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(const search of [false,true]){
    const c=random(12),m=random(39);let commons=0,rares=0,both=0;
    for(let n=0;n<50000;n++){
      const x=rollCraftEnemyMaterials(star,[{id,hp:0}],c,m,{lootSearch:search});
      commons+=x[common]??0;rares+=x[rare]??0;both+=Number(!!x[common]&&!!x[rare]);
    }
    const r=search?Math.min(.9,2*rp):rp;
    assert.ok(Math.abs(commons/50000-cp)<.012);
    assert.ok(Math.abs(rares/50000-r)<.012);
    assert.ok(Math.abs(both/50000-cp*r)<.012);
  }
});

test('live loaders isolate staged registry; actual reward dispatcher honors old/new snapshots at all 56 habitats',async()=>{
  const live=await loadPublicGameData();
  const staged=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true});
  assert.equal(live.materials.size,449);
  assert.equal(staged.materials.size,916);
  assert.equal(live.craftingLootV1,undefined);
  assert.equal(staged.craftingLootV1,true);
  assert.deepEqual([...live.materials],[...staged.materials].filter(([id])=>live.materials.has(id)));
  assert.equal(MAGIC_STONE_RECIPES.length,738);
  for(const {itemId} of MAGIC_STONE_RECIPES)assert.deepEqual(live.magicStoneRecipesV1.get(itemId),staged.magicStoneRecipesV1.get(itemId));
  assert.equal(CRAFT_MATERIAL_ROWS.length,467);
  for(const [id] of CRAFT_MATERIAL_ROWS)assert.ok(staged.materials.has(id)&&!live.materials.has(id));
  assert.throws(()=>installCraftingLootV1(staged));
  const settle=(data,site,star,enemies,{craft=true,search=false,num=0}={})=>{
    const game={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,party:[],storage:{gear:[],materials:{}},nextUid:1};
    const ruleSnapshot={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,fixedEquipmentDropSite:fixedSiteForNode(star,site),
      affixDesignVersion:4,adventureSiteV4:site,adventureEffectsV4:search?[{key:LOOT_SEARCH_KEY}]:[],
      ...(craft?{craftingLootV1:true}:{})};
    const loot=rollBattleLoot(data,game,site,1,enemies,constant(num),{ruleSnapshot,equipmentRng:constant(num),magicRng:constant(num)});
    if(craft){assert.equal(game.nextUid,1);assert.deepEqual(loot.gear,[]);}
    return loot;
  };
  for(const [site,star,species,type,payload] of CRAFT_RARE_ROWS){
    const [id,,common,rare]=CRAFT_DROP_ROWS.find(x=>x[1]===star);
    const ordinary={monsterId:id,hp:0,statuses:{}};
    const special={...makeRare(site),hp:0};
    const base=settle(staged,site,star,[ordinary]);
    const withRare=settle(staged,site,star,[ordinary,special]);
    const fled=settle(staged,site,star,[ordinary,{...special,fled:true}]);
    assert.deepEqual(fled,base);
    assert.equal(unpack(base)[common],1);
    assert.equal(unpack(base)[rare],1);
    const extra=rollCraftRareBonus(site,star,species,constant(0));
    assert.equal(withRare.gold,base.gold+extra.gold);
    for(const [mid,n] of Object.entries(extra.materials))assert.equal(unpack(withRare)[mid],(unpack(base)[mid]??0)+n);
    if(type==='magic'){
      // Three old imprint hits when magic RNG is always zero, plus the approved new cores.
      const oldImprints=x=>Object.entries(unpack(x)).filter(([mid])=>mid.startsWith('ms_imprint_')).reduce((s,[,n])=>s+n,0);
      assert.equal(oldImprints(withRare)-oldImprints(base),3);
    }
    const legacy=settle(live,site,star,[ordinary,special],{craft:false});
    const resumed=settle(staged,site,star,[ordinary,special],{craft:false});
    assert.deepEqual(resumed,legacy);
    assert.ok(legacy.gear.length>0);
    assert.throws(()=>settle(live,site,star,[ordinary]));
  }
  // Exercise the real adventure-effect lookup rather than only the pure kernel.
  for(const shared of [false,true]){
    const [id,star,common,rare,cp,rp]=CRAFT_DROP_ROWS.find(x=>x[6]===shared&&x[5]<.45);
    const site=staged.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending).id;
    const enemy={monsterId:id,hp:0,statuses:{}};
    const draw=(rp+Math.min(.9,rp*2))/2;
    const base=unpack(settle(staged,site,star,[enemy],{num:draw}));
    const search=unpack(settle(staged,site,star,[enemy],{num:draw,search:true}));
    assert.equal(base[rare],undefined);
    assert.equal(search[rare],1);
    assert.equal(base[common],search[common]);
    assert.equal(search[common],draw<cp?1:undefined);
  }
  // The special rare award itself never gets a search multiplier.
  for(const [site,star,species,type,payload] of CRAFT_RARE_ROWS.filter(x=>['gold','equipment','magic'].includes(x[3]))){
    const special={...makeRare(site),hp:0};
    const loot=settle(staged,site,star,[special],{num:.55});
    assert.deepEqual(settle(staged,site,star,[special],{num:.55,search:true}),loot);
  }
});
