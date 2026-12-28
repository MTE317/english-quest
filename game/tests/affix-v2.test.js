import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { affixSum, gearEffects, makeGear } from '../js/character.js';
import { rollSet, rerollBlockReason } from '../js/enchantment-roll.js';
import { affixV2Material, commonAffixV2Candidates, commonAffixV2Preview, effectFamily } from '../js/affix-rulebook-v2.js';
import { enchant, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { essenceConversionTarget, convertMaterials } from '../js/essences.js';
import { rollGearDrop } from '../js/loot.js';
import { startRun } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, readJson } from './helpers.js';

const zero=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
const stage=()=>{const data=structuredClone(zero);data.equipmentRules.activeAffixGeneration=2;return data;};
const town=data=>createNewGame(data,defaultPartySpecs(data));
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const epsilon=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,`${a} vs ${b}`);

test('new data installs 57 families, but generation zero rolls old shapes and retains legacy regions',()=>{
  assert.equal(zero.equipmentRules.activeAffixGeneration,0);
  assert.equal(zero.affixV2.families.length,57);
  assert.equal(zero.affixV2.registry.size,201);
  assert.equal(loadData({adventureV4:false,worldLayout:'region1'}).affixV2.registry.size,201);
  const old=rollSet(zero,zero.equipment.get('sword_t1'),'common',rngFor(1));
  assert.deepEqual(Object.keys(old),['affixes','origins']);
});

test('weights divide by all original family targets; slots, weapon preferences and exclusions are independent',()=>{
  const d=stage(), def=d.equipment.get('bow_t1'), all=commonAffixV2Candidates(d,def);
  const beast=all.find(r=>r.id==='TYPE_BONUS:beast');
  assert.ok(beast);
  const kind=all.filter(row=>row.family==='TYPE_BONUS');
  epsilon(sum(kind,row=>row.weight),d.affixV2.slotWeights.TYPE_BONUS.weapon*d.affixV2.families.find(f=>f.id==='TYPE_BONUS').weight);
  const removed=commonAffixV2Candidates(d,def,[beast.id]);
  epsilon(sum(removed.filter(row=>row.family==='TYPE_BONUS'),row=>row.weight),sum(kind,row=>row.weight)-beast.weight);
  assert.ok(all.find(r=>r.id==='DEX').weight>all.find(r=>r.id==='STR').weight);
  assert.ok(!commonAffixV2Candidates(d,d.equipment.get('shield_t1')).some(r=>r.family==='ELEMENT'));
  for(const key of ['HIT','RES_PIERCE','NORMAL_DMG','MAGIC_DMG','SHIELD_POWER','HEAL_RECEIVED'])
    assert.ok(all.some(row=>row.id===key),key);
});

test('15 essence families and 330 special material maps use valid leaves, a relative weight and one priority slot',()=>{
  const data=stage(), def=data.equipment.get('sword_t1');
  assert.equal(Object.keys(data.affixV2.essencePreferences).length,15);
  assert.equal(Object.keys(data.affixV2.materialTable.materials).length,330);
  const a=data.essenceDefs.get('essence_fire_1');
  assert.equal(affixV2Material(data,def,a).weight,4);
  assert.equal(affixV2Material(data,{...def,star:12},a).weight,1.5);
  const baseline=commonAffixV2Preview(data,def);
  const weighted=commonAffixV2Preview(data,def,a);
  epsilon(sum(weighted,row=>row.probability),1);
  const get=(rows,id)=>rows.find(row=>row.id===id).probability;
  epsilon((get(weighted,'ELEMENT:fire')/get(weighted,'STR'))/(get(baseline,'ELEMENT:fire')/get(baseline,'STR')),4);
  // Force the first eligible slot, then deliberately draw low index from the ordinary full pool.
  const material=data.materials.get('pollen_bug_rare');
  const guide=affixV2Material(data,def,material);
  assert.ok(guide.priority && guide.preferred.length);
  const random=[.99,0,0];const rolled=rollSet(data,def,'origin',()=>random.length?random.shift():0,{material});
  assert.ok(guide.preferred.includes(Object.keys(rolled.affixes)[0]));
  assert.ok(!guide.preferred.includes(Object.keys(rolled.affixes)[1]));
  assert.ok(Object.keys(rolled.affixes).length===7);
});

test('configured ranges, same family exclusion and fixed wins in sampled common and unique rolls',()=>{
  const d=stage(), base=d.equipment.get('sword_t1');
  for(const def of [base,d.equipment.get('shield_t1'),d.equipment.get('heavy_body_t1')]){
    assert.ok(def);
    for(let seed=1;seed<=100;seed++){
      const rolled=rollSet(d,def,'origin',rngFor(seed));
      const ids=Object.keys(rolled.affixes);
      assert.ok(ids.length>=5&&ids.length<=7);
      assert.equal(new Set(ids.map(effectFamily)).size,ids.length);
      assert.ok(ids.every(id=>d.affixV2.registry.get(id).supported));
    }
  }
  const def={...base,unique:true,uniquePool:{STR:8,DEX:8,'STATUS_ON_HIT:poison':12,'STATUS_ON_HIT:burn':12},
    intrinsicEffects:{'ELEM_RES:fire':-20},addedElement:'fire'};
  for(let seed=1;seed<=100;seed++){
    const rolled=rollSet(d,def,'unique',rngFor(seed));
    const keys=Object.keys(rolled.affixes), unique=keys.filter(id=>rolled.origins[id]==='unique'), common=keys.filter(id=>rolled.origins[id]==='common');
    assert.ok(unique.length>=2&&unique.length<=4);
    assert.ok(common.length<=2);
    assert.ok(!keys.includes('ELEMENT:fire')&&!keys.includes('ELEM_RES:fire'));
    assert.equal(new Set(common.map(effectFamily)).size,common.length);
  }
  assert.throws(()=>rollSet(d,{...def,uniquePool:{...def.uniquePool, 'STATUS_ON_HIT:poison':undefined}},'unique',rngFor(1)),/未実装/);
  assert.throws(()=>rollSet(d,{...def,uniquePool:null},'unique',rngFor(1)),/未実装/);
});

test('generation pins older expedition drops; normal new roll stores compact raw values and provenance',()=>{
  const data=stage(), game=town(zero), storage=new MemoryStorage(), session=new GameSession({storage});session.startNew(game);
  startRun(zero,session,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:14});
  normalizeGame(data,session.game,session.run);
  assert.equal(session.run.affixRulesGeneration,undefined);
  const id='map1_grassland';
  const old=rollGearDrop(data,session.game,id,1,rngFor(22),{affixGeneration:session.run.affixRulesGeneration??0});
  assert.equal(old.effectSchema,undefined);
  const modern=rollGearDrop(data,town(data),id,1,rngFor(22));
  assert.equal(modern.effectSchema,2);
  assert.equal(modern.affixContext.source,'drop');
  assert.equal(modern.affixContext.workshopMultiplier,1);
  assert.ok(!Object.hasOwn(modern,'effectRolls'),'raw values are stored once');
});

test('affixes retain raw values across enhancement levels and still receive eligible two-handed bonuses',()=>{
  const data=stage(), game=town(data), member=game.party[0];
  member.equipmentRulesGeneration=0;
  const def={...data.equipment.get('staff_t1'),intrinsicEffects:{'ELEM_RES:fire':-20}};
  data.equipment.set(def.id,def);
  const gear=makeGear(game,def.id,{enh:10,rarity:'rare',affixes:{STR:10,BOUNTY_CHANCE:5,'ELEMENT:water':1},
    affixOrigins:{STR:'common',BOUNTY_CHANCE:'common','ELEMENT:water':'common'},effectSchema:2,affixGeneration:2,affixContext:{source:'drop',workshopMultiplier:1}});
  member.equip.weapon=gear;
  const before=structuredClone(gear);
  assert.equal(affixSum(member,'STR',data),15);
  assert.equal(gearEffects({...gear,enh:0},def,data,member).STR,15);
  assert.equal(gearEffects(gear,def,data,member).BOUNTY_CHANCE,5);
  assert.equal(gearEffects(gear,def,data,member)['ELEMENT:water'],1);
  assert.equal(gearEffects(gear,def,data,member)['ELEM_RES:fire'],-20);
  assert.deepEqual(gear,before);
  member.equipmentRulesGeneration=1;
  epsilon(affixSum(member,'STR',data),10);
  assert.equal(gearEffects({...gear,effectSchema:undefined},def,data,member).STR,10);
  game.facilities.workshop=11;game.gold=999999;game.storage.materials.enchant_powder=100;
  assert.match(rerollBlockReason(data,def,gear,'BOUNTY_CHANCE'),/できません/);
  const lowRankGame = structuredClone(game);
  lowRankGame.facilities.workshop=1; lowRankGame.rank='E'; game.rank='S';
  const lowRankGear = lowRankGame.party[0].equip.weapon;
  reroll(data,lowRankGame,lowRankGear,'STR',()=>0);
  reroll(data,game,gear,'STR',()=>0);
  assert.deepEqual(gear, lowRankGear);
  assert.notEqual(gear.affixes.STR,10);
  assert.equal(gear.affixValueContext.STR.workshopMultiplier,1);
  assert.equal(gear.affixOrigins.STR,'common');
  assert.equal(gear.affixes.BOUNTY_CHANCE,5);
  assert.equal(gear.uid,before.uid);
});

test('seven conversion overlays are explicit and neither balances nor lower-tier conversions are migrated automatically',()=>{
  const data=stage(), game=town(zero);
  const values=readJson('affix_rules_v2.json').conversions;
  assert.equal(Object.keys(values).length,7);
  game.storage.materials={wind_spirit_mat:6,essence_wind_1:3};
  normalizeGame(data,game);
  assert.deepEqual(game.storage.materials,{wind_spirit_mat:6,essence_wind_1:3});
  assert.equal(essenceConversionTarget(zero,'wind_spirit_mat'),'essence_wind_1');
  assert.equal(essenceConversionTarget(data,'wind_spirit_mat'),'essence_spirit_1');
  convertMaterials(data,game,{essenceId:'essence_spirit_1',count:1});
  assert.deepEqual(game.storage.materials,{wind_spirit_mat:1,essence_wind_1:3,essence_spirit_1:1});
});

test('full reforge switches only the selected instance and charges powder/gold and special material once',()=>{
  const data=stage(),game=town(data);
  const gear=makeGear(game,'sword_t1',{rarity:'rare',affixes:{STR:8}});
  const untouched=makeGear(game,'sword_t1',{rarity:'rare',affixes:{STR:8}});
  game.storage.gear.push(gear,untouched);
  game.storage.materials={essence_fire_1:2,enchant_powder:100};
  game.gold=999999;
  const copy=structuredClone(untouched);
  enchant(data,game,gear,'essence_fire_1',rngFor(123));
  assert.equal(gear.effectSchema,2);
  assert.equal(gear.affixGeneration,2);
  assert.equal(gear.affixContext.source,'workshop');
  assert.equal(game.storage.materials.essence_fire_1,1);
  assert.ok(game.storage.materials.enchant_powder<100);
  assert.ok(game.gold<999999);
  assert.deepEqual(untouched,copy);
  const snapshot=structuredClone(game);
  assert.throws(()=>enchant(data,game,gear,'wind_spirit_mat',rngFor(123)),/候補/);
  assert.deepEqual(game,snapshot);
});
