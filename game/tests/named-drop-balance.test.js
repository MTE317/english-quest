import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadGameData } from '../js/gamedata.js';
import { NAMED_DROP_GENERATION } from '../js/drop-refresh-named.js';
import { NAMED_BALANCE, NAMED_BALANCE_GENERATION, BOUNTY_NAMED_RARITY_WEIGHTS } from '../js/named-drop-balance.js';
import { dropRefreshNamed, dropRefreshRole, dropRefreshPool, dropRefreshPreview, rollDropRefreshGearSet,
  rollExtraNamedGear, rollOrdinaryBattleGear } from '../js/drop-refresh.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { equipmentPerformance, gearEffects } from '../js/character.js';
import { canonicalEffectId } from '../js/affix-rulebook-v2.js';
import { definitionWeight } from '../js/equipment-weight.js';
import { weaponHandsForGeneration } from '../js/equipment-rulebook.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { startRun } from '../js/dungeon.js';
import { enchant, reroll } from '../js/workshop.js';
import { dropRefreshMonsterInfo, dropRefreshMonsterDropText } from '../js/ui/drop-refresh-catalog.js';
import { catalogEquipmentDetails } from '../js/ui/equipment-catalog-view.js';

const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>{
  try {return new Response(await readFile(new URL(url)));}
  catch {return new Response('',{status:404});}
};
let data;
try { data=await loadGameData(); } finally { globalThis.fetch=originalFetch; }
const ordinaryRole=role=>['normal','strong'].includes(role);
const entries=data.worldRoutes.nodes.flatMap(node=>node.habitat.flatMap(({id})=>{
  const monster=data.monsters.get(id);
  const enemy={monsterId:id,boss:monster.isBoss,bounty:monster.role==='bounty',rewardProfile:data.rewardProfiles[id]};
  const role=dropRefreshRole(data,enemy), extra=data.extraNamedDrops.get(id+':'+node.rank);
  const rows=ordinaryRole(role)?extra?[extra]:[]:dropRefreshNamed(data,id,node.rank);
  let lower=0;
  const total=rows.reduce((n,c)=>n+(c.weight??1),0);
  return rows.map(({def,weight=1})=>{
    const choice=(lower+weight/2)/total;lower+=weight;
    return {node,enemy,role,def,choice};
  });
}));
function generations(entry,version=NAMED_DROP_GENERATION){
  return {introEquipmentTrial:entry.node.rank>=2||['map1_grassland','map1_well'].includes(entry.node.id),
    cloakAccessoryTrial:true,namedGeneration:version,lineupGeneration:data.dropRefreshRoleIdentityVersion,
    mndGeneration:1,onHitGeneration:1};
}
function roll(entry,rarity,version=NAMED_DROP_GENERATION){
  const {enemy,node,role,choice}=entry;
  const draws=ordinaryRole(role)?[0,rarity]:[0,0,choice,rarity];
  const rng=()=>draws.shift()??.4;
  return ordinaryRole(role)?[rollExtraNamedGear(data,{},enemy,node.rank,rng,generations(entry,version))]
    :rollDropRefreshGearSet(data,{},enemy,node.rank,rng,undefined,true,true,generations(entry,version));
}
const positiveKeys=def=>Object.entries(def.intrinsicEffects??{}).filter(([,v])=>v>0).map(([k])=>k);
const byRole=role=>entries.filter(e=>e.role===role);
const uniqueEntries=[...new Map(entries.map(e=>[e.def.id,e])).values()];

test('全123地点・238銘柄・250候補が同じ★・同じ敵専用のまま、固定効果を実際に生成できる',()=>{
  assert.equal(data.worldRoutes.nodes.length,123);
  assert.equal(NAMED_DROP_GENERATION,3);
  assert.equal(NAMED_BALANCE.size,238);
  assert.equal(entries.length,250);
  assert.equal(uniqueEntries.length,238);
  assert.deepEqual(new Set(uniqueEntries.map(e=>e.def.id)),new Set(NAMED_BALANCE.keys()));
  const common=new Set(Array.from({length:12},(_,i)=>dropRefreshPool(data,i+1).flatMap(r=>r.defs.map(d=>d.id))).flat());
  for(const entry of entries){
    const row=NAMED_BALANCE.get(entry.def.id);
    assert.equal(row.star,entry.node.rank);
    assert.equal(row.role,entry.role);
    assert.ok(row.concept);
    assert.ok(!common.has(entry.def.id),entry.def.id);
    const preview=definitionForInstance(data,dropRefreshPreview(data,entry.def,generations(entry)));
    for(const [r,expected,n] of [[0,'rare',2],[.99999,'origin',6]]){
      const [gear]=roll(entry,r);
      const def=definitionForInstance(data,gear);
      assert.equal(gear.id,entry.def.id);
      assert.equal(def.star,entry.node.rank);
      assert.equal(gear.rarity,expected);
      assert.equal(gear.namedBalanceGeneration,NAMED_BALANCE_GENERATION);
      assert.equal(def.namedConcept,row.concept);
      assert.deepEqual(def.intrinsicEffects,preview.intrinsicEffects);
      assert.equal(Object.keys(gear.affixes).length,n);
      const fixed=new Set(Object.keys(def.intrinsicEffects).map(canonicalEffectId));
      assert.ok(Object.keys(gear.affixes).every(k=>!fixed.has(canonicalEffectId(k))));
      for(const [key,value] of Object.entries(def.intrinsicEffects)){
        const rule=data.affixV2.registry.get(canonicalEffectId(key));
        assert.ok(rule?.supported && Number.isFinite(value));
        if(rule.cap!=null&&value>0)assert.ok(value<=rule.cap,key);
      }
    }
  }
});

test('賞金首の固有枠のみエピック以上45%、通常・中ボス・ボス・追加共通枠の抽選は不変',()=>{
  assert.deepEqual(BOUNTY_NAMED_RARITY_WEIGHTS,[0,0,55,30,10,4,1]);
  const sample=Object.fromEntries(['normal','strong','midboss','boss','bounty'].map(r=>[r,byRole(r)[0]]));
  const counts=(role,gen)=>{
    const out={};for(let i=0;i<1000;i++){
      const [gear,bonus]=roll(sample[role],(i+.5)/1000,gen);
      out[gear.rarity]=(out[gear.rarity]??0)+1;
      if(bonus) {
        assert.equal(definitionForInstance(data,bonus).unique,false);
        assert.equal(bonus.namedBalanceGeneration,undefined);
      }
    }
    return out;
  };
  assert.deepEqual(counts('bounty',3),{rare:550,epic:300,legendary:100,artifact:40,origin:10});
  for(const role of ['normal','strong','midboss','boss','bounty']){
    const prior=counts(role,2);
    assert.deepEqual(prior,{rare:810,epic:110,legendary:50,artifact:25,origin:5});
    if(role!=='bounty')assert.deepEqual(counts(role,3),prior);
  }
  const draw=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
  for(let star=1;star<=12;star++){
    const entry=uniqueEntries.find(e=>e.node.rank===star);
    assert.deepEqual(rollOrdinaryBattleGear(data,{},star,draw(star),undefined,generations(entry,2)),
      rollOrdinaryBattleGear(data,{},star,draw(star),undefined,generations(entry,3)));
  }
});

test('既存個体・世代2の遠征・保存復元は従来の固定効果を維持する',()=>{
  let changed=0;
  for(const entry of uniqueEntries){
    const [old]=roll(entry,0,2), [current]=roll(entry,0,3);
    const legacy=definitionForInstance(data,old);
    const revised=definitionForInstance(data,current);
    assert.equal(old.namedBalanceGeneration,undefined);
    assert.equal(legacy.namedConcept,undefined);
    assert.deepEqual(legacy.intrinsicEffects,definitionForInstance(data,
      dropRefreshPreview(data,entry.def,generations(entry,2))).intrinsicEffects);
    assert.deepEqual(definitionForInstance(data,JSON.parse(JSON.stringify(old))).intrinsicEffects,legacy.intrinsicEffects);
    assert.deepEqual(definitionForInstance(data,JSON.parse(JSON.stringify(current))).intrinsicEffects,revised.intrinsicEffects);
    assert.equal(current.id,old.id);
    assert.equal(current.rarity,old.rarity);
    const member={equipmentRulesGeneration:1};
    assert.deepEqual(equipmentPerformance(data,member,current,undefined,{includeAptitude:false}).base,
      equipmentPerformance(data,member,old,undefined,{includeAptitude:false}).base);
    if(JSON.stringify(legacy.intrinsicEffects)!==JSON.stringify(revised.intrinsicEffects))changed++;
    if(revised.intrinsicEffects.ALL_STATUS_RES)assert.ok(gearEffects(current,revised,data).STATUS_RES>=revised.intrinsicEffects.ALL_STATUS_RES);
  }
  assert.ok(changed>=200,changed);
});

test('賞金首52銘柄は2効果以上、上位の特効偏りを低減し全238銘柄で共通装備との完全代替を避ける',()=>{
  const member={equipmentRulesGeneration:1};
  const high=uniqueEntries.filter(e=>e.node.rank>=8);
  const families=new Set(high.flatMap(e=>Object.keys(NAMED_BALANCE.get(e.def.id).fixed).map(k=>k.split(':')[0])));
  assert.ok(families.size>=19);
  const bounty=uniqueEntries.filter(e=>e.role==='bounty');
  assert.equal(bounty.length,52);
  const top=bounty.filter(e=>e.node.rank>=8);
  assert.equal(new Set(top.map(e=>NAMED_BALANCE.get(e.def.id).concept)).size,12);
  assert.ok(top.filter(e=>Object.keys(NAMED_BALANCE.get(e.def.id).fixed).some(k=>k.startsWith('TYPE_BONUS:'))).length<=3);
  const profile=(entry,def)=>{
    const gear=dropRefreshPreview(data,def,generations(entry));
    const d=definitionForInstance(data,gear);
    gear.rarity='rare';gear.dropRarityFill=data.balance.loot_refresh.rarityFirst.gapFill[2];
    const p=equipmentPerformance(data,member,gear,undefined,{includeAptitude:false});
    return {d,weight:definitionWeight(data,d),hands:d.introEquipmentDefinition?.hands??weaponHandsForGeneration(data,d),...p,
      fixed:Object.fromEntries(Object.entries(p.fixed).map(([k,v])=>[canonicalEffectId(k),v]))};
  };
  for(const entry of uniqueEntries){
    const named=profile(entry,entry.def);
    if(entry.role!=='normal')assert.ok(positiveKeys(named.d).length>=2,entry.def.id);
    const common=dropRefreshPool(data,entry.node.rank).flatMap(r=>r.defs)
      .filter(d=>d.slot===entry.def.slot&&(d.armorWeight??d.kind)===(entry.def.armorWeight??entry.def.kind))
      .map(d=>profile(entry,d)).filter(p=>p.hands===named.hands);
    assert.ok(common.length);
    const dominates=other=>other.weight<=named.weight&&(other.d.addedElement??null)===(named.d.addedElement??null)&&
      Object.entries(named.base).every(([k,v])=>(other.base[k]??0)>=v)&&
      [...new Set([...Object.keys(other.fixed),...Object.keys(named.fixed)])]
        .every(k=>(other.fixed[k]??0)>=(named.fixed[k]??0));
    assert.ok(!common.some(dominates),entry.def.id);
  }
});

test('新個体の固定効果・用途は工房再付与とセーブ・遠征世代の保持後も一致する',()=>{
  const entry=byRole('bounty').find(e=>e.node.rank>=8);
  const [gear]=roll(entry,.7), [legacy]=roll(entry,.7,2);
  const game=createNewGame(data,defaultPartySpecs(data));
  for(const item of [gear,legacy]){item.uid=game.nextUid++;game.storage.gear.push(item);}
  game.gold=1_000_000_000;game.storage.materials.enchant_powder=999;
  const fixed=definitionForInstance(data,gear).intrinsicEffects;
  const concept=definitionForInstance(data,gear).namedConcept;
  const oldFixed=definitionForInstance(data,legacy).intrinsicEffects;
  enchant(data,game,gear,null,()=>.42);
  reroll(data,game,gear,Object.keys(gear.affixes)[0],()=>.53);
  assert.deepEqual(definitionForInstance(data,gear).intrinsicEffects,fixed);
  assert.equal(definitionForInstance(data,gear).namedConcept,concept);
  assert.ok(Object.keys(gear.affixes).every(k=>!Object.hasOwn(fixed,canonicalEffectId(k))));
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:31415});
  const saved=new GameSession({storage});saved.load(data);
  assert.equal(saved.run.namedDropGeneration,3);
  for(const [item,expected] of [[gear,fixed],[legacy,oldFixed]]){
    const restored=saved.game.storage.gear.find(g=>g.uid===item.uid);
    assert.deepEqual(definitionForInstance(data,restored).intrinsicEffects,expected);
    assert.equal(restored.namedBalanceGeneration,item.namedBalanceGeneration);
  }
});

test('図鑑は賞金首固有枠だけの高レア率と入手済みの用途を表示する',()=>{
  const e=byRole('bounty')[0], game=createNewGame(data,defaultPartySpecs(data));
  const monster=data.monsters.get(e.enemy.monsterId);
  const info=dropRefreshMonsterInfo(data,game,monster,e.node.id);
  assert.equal(info.rewards[0].bountyEpicRate,.45);
  assert.match(dropRefreshMonsterDropText(data,info),/エピック以上45%/);
  const boss=byRole('boss')[0];
  assert.equal(dropRefreshMonsterInfo(data,game,data.monsters.get(boss.enemy.monsterId),boss.node.id).rewards[0].bountyEpicRate,undefined);
  const entry={def:e.def,monster,locations:[e.node],collected:false};
  assert.equal(catalogEquipmentDetails(data,game,entry),null);
  const details=catalogEquipmentDetails(data,game,{...entry,collected:true});
  assert.equal(details.variants[0].item.namedConcept,NAMED_BALANCE.get(e.def.id).concept);
  assert.equal(details.source,null);
});
