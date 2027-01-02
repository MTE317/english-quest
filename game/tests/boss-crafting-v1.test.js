import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {BOSS_GEAR,LEGEND_DROPS} from '../js/boss-crafting-v1-data.js';
import {rollBossLegendDrops} from '../js/boss-crafting-v1.js';
import {visibleEquipmentRecipes,unlockedEquipmentRoutes,defaultEquipmentChoice,quoteEquipmentCraft,executeEquipmentCraft} from '../js/crafting-recipes-v1.js';
import {fixedEquipmentPerformance,makeFixedEquipmentGear} from '../js/fixed-equipment.js?v=fixed-equipment-v1';
import {magicMaterialPresentation} from '../js/ui/magic-material-disclosure.js';
import {bossAttackBonus,bossIncomingCut,bossHealingBonus,bossMpSave,snapshotBossTarget} from '../js/boss-equipment-effects.js';
const dp=loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true});
const gp=data=>createNewGame(data,defaultPartySpecs(data));
test('42 boss models and recipes; acquisition-only main key, no leakage from supports or progress; quality 0 and ordinary reward pools unchanged',async()=>{
  const data=await dp,game=gp(data);
  assert.equal(data.fixedEquipmentCatalog.size,1499);
  assert.equal(data.materials.size,943);
  assert.equal(data.fixedEquipmentCatalog.models.filter(r=>r.bossUnique).length,42);
  assert.equal(data.fixedEquipmentCatalog.models.filter(r=>!r.bossUnique).length,1457);
  game.magicStoneRecipeProgress={star:12,pendingFrom:null};
  assert.equal(visibleEquipmentRecipes(data,game).some(r=>r.model.bossUnique),false);
  let minted=0;
  for(const r of BOSS_GEAR){
    game.storage.materials={};game.discoveredMaterials={};game.gold=100000000;
    const route=r.routes[0],option=route.options[0];
    for(const ing of option.ingredients)if(ing.id!==option.unlockMaterialId)game.storage.materials[ing.id]=ing.qty;
    assert.deepEqual(unlockedEquipmentRoutes(data,game,r.id),[]);
    game.discoveredMaterials[option.unlockMaterialId]=true;
    assert.equal(unlockedEquipmentRoutes(data,game,r.id).length,1);
    game.storage.materials[option.unlockMaterialId]=option.ingredients.find(i=>i.id===option.unlockMaterialId).qty;
    const choice=defaultEquipmentChoice(data,game,r.id),quote=quoteEquipmentCraft(data,game,choice);
    assert.equal(quote.affordable,true);
    executeEquipmentCraft(data,game,choice,quote.token);
    const gear=game.storage.gear.find(g=>g.id===r.id);
    assert.ok(gear);assert.equal(gear.quality,0);
    assert.deepEqual(fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear).base,Object.fromEntries(Object.entries(r.base).map(([k,v])=>[k==='scythe_spell'?'scytheSpell':k,v])));
    assert.throws(()=>makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,r.id,1));
    assert.ok(!data.fixedEquipmentCatalog.atStar(r.star).some(g=>g.id===r.id));minted++;
  }
  assert.equal(minted,42);
  const earlier=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true});
  assert.equal(earlier.fixedEquipmentCatalog.size,1457);
  assert.equal(earlier.materials.size,916);
  assert.deepEqual(unlockedEquipmentRoutes(earlier,gp(earlier),BOSS_GEAR[0].id),[]);
});
test('27 legend sources: only fixed source/floor/star, boundary, defeat, acquisition-only disclosure and unsellable',async()=>{
  const data=await dp,game=gp(data);
  for(const r of LEGEND_DROPS){
    const [site]=r.sites,[star]=r.source_stars,enemy={monsterId:r.source_enemy_id,hp:0};
    const roll=(site2,star2,floor,enemies,rng)=>rollBossLegendDrops(data,site2,star2,floor,enemies,rng);
    assert.equal(roll(site,star,r.fixed_floor,[enemy],()=>r.drop_rate-1e-8)[r.id],1);
    assert.equal(roll(site,star,r.fixed_floor,[enemy],()=>r.drop_rate)[r.id],undefined);
    const unexpected=()=>{throw Error('unexpected random draw');};
    assert.deepEqual(roll(site,star,r.fixed_floor+1,[enemy],unexpected),{});
    assert.deepEqual(roll(site,star,r.fixed_floor,[{...enemy,fled:true},{...enemy,hp:1}],unexpected),{});
    assert.equal(roll(site,star,r.fixed_floor,[{...enemy,hp:1,statuses:{petrify:true}}],()=>0)[r.id],1);
    assert.equal(data.materials.get(r.id).sellable,false);
    const unknown=magicMaterialPresentation(data,game,r.id);
    assert.equal(unknown.label,'？？？（未発見素材）');assert.deepEqual(unknown.regions,[]);
    game.discoveredMaterials[r.id]=true;
    assert.equal(magicMaterialPresentation(data,game,r.id).label,r.name);
  }
});
test('all conditional modifier families calculate in existing additive category and preserve strict threshold',()=>{
  const target=snapshotBossTarget({hp:49,maxHp:100,types:['beast'],statuses:{bleed:{}},buffs:{def:[.2,2]},debuffs:{atk:1}});
  const effects=BOSS_GEAR.map(r=>r.specialEffect);
  const atk=bossAttackBonus(effects,{target,normal:true,weapon:true,magic:true,single:true,guardCharge:true});
  assert.ok(atk.damage>.5&&atk.crit>0&&atk.pierce>0&&atk.resIgnore>0);
  assert.equal(bossAttackBonus(effects.filter(e=>e.kind==='target_low_hp_normal_damage_add_pct'),{target:{...target,hp:50},normal:true}).damage,0);
  assert.ok(bossIncomingCut(effects,{magic:true,elements:['none'],single:true,guarding:true,critical:true,covering:true,hp:50,maxHp:100})>.5);
  assert.equal(bossMpSave(effects,['fire']),.12);
  assert.equal(bossMpSave(effects,['dark']),0);
  assert.equal(bossHealingBonus(effects,49,100),.2);
  assert.equal(bossHealingBonus(effects,0,100),0);
  assert.equal(bossHealingBonus(effects,50,100),0);
});
import {rollBattleLoot} from '../js/loot.js';
import {fixedSiteForNode} from '../js/fixed-equipment-acquisition.js';
import {FIXED_EQUIPMENT_SCHEMA} from '../js/fixed-equipment.js';
import {LOOT_SEARCH_KEY} from '../js/loot-search.js';
import {createBattle,makeEnemy,resolvePending} from '../js/battle.js';
test('actual reward dispatcher: independent legend slot and opt-in expedition marker; loot search does not amplify',async()=>{
  const data=await dp;
  for(const row of LEGEND_DROPS){
    const site=row.sites[0],star=row.source_stars[0],enemy={monsterId:row.source_enemy_id,hp:0,statuses:{}};
    const settle=(boss,search,n)=>{
      const game={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,party:[],storage:{gear:[],materials:{}},nextUid:1};
      const ruleSnapshot={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,fixedEquipmentDropSite:fixedSiteForNode(star,site),
        affixDesignVersion:4,adventureSiteV4:site,adventureEffectsV4:search?[{key:LOOT_SEARCH_KEY}]:[],
        craftingLootV1:true,...(boss?{bossCraftingV1:true}:{})};
      const loot=rollBattleLoot(data,game,site,row.fixed_floor,[enemy],()=>n,{ruleSnapshot,equipmentRng:()=>n,magicRng:()=>n});
      assert.deepEqual(loot.gear,[]);
      return Object.fromEntries(loot.materials.map(m=>[m.id,m.count]));
    };
    assert.equal(settle(true,false,0)[row.id],1);
    assert.equal(settle(false,false,0)[row.id],undefined);
    assert.equal(settle(true,true,row.drop_rate)[row.id],undefined);
  }
});
test('battle action smoke: actual weapon instances exercise normal attack pipeline',async()=>{
  const data=await dp;
  for(const row of BOSS_GEAR.filter(r=>r.category==='weapon')){
    const game=gp(data),m=game.party[0];
    m.equip.weapon=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,row.id,0);
    m.equip.offhand=null;
    const first=[...data.monsters.keys()][0],enemy=makeEnemy(data,first,{lv:1});
    const b=createBattle(data,game,{enemies:[enemy],seed:1234,fixedPhoenixUsed:{}});
    b.turn={side:'ally',i:0};b.pending={actor:0,action:{type:'attack',target:0},question:{}};
    assert.doesNotThrow(()=>resolvePending(data,game,b,true));
  }
});
