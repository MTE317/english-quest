import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown } from '../js/dungeon.js';
import { rollBattleLoot } from '../js/loot.js';
import { gearDef } from '../js/character.js';
import { sellPrice } from '../js/town.js';
import { dropRefreshPool, selectDropRefreshCommon, rollDropRefreshGearSet, rollExtraNamedGear, rollRareGear, dropRefreshRole } from '../js/drop-refresh.js';
import { rollAffixV2, commonAffixV2Candidates } from '../js/affix-rulebook-v2.js';
import { dropIncenseWeight } from '../js/drop-refresh-incense.js';
import { ALCHEMY_TIERS } from '../js/alchemy-v2.js';
import { dropRefreshSiteInfo } from '../js/ui/drop-refresh-catalog.js';
import { dungeonLootProfile, dungeonLootProfileForRun, dungeonLootCategoryWeight, dungeonThemeMatches, dungeonThemePool, validateDungeonLootProfiles } from '../js/dungeon-loot-profile.js';
import { MemoryStorage, seededRng } from './helpers.js';

const data=await loadLiveData({adventureV4:false});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const category=def=>['head','body','arm'].includes(def.slot)?'armor':def.slot;
const sites=data.worldRoutes.nodes.filter(n=>!n.pending);
const snapshot={worldVersion:2,dropRarityGeneration:1,dropLineupGeneration:data.dropRefreshRoleIdentityVersion,
  namedDropGeneration:2,ordinaryRarityWeights:data.balance.loot_refresh.rarityFirst.ordinaryWeights,
  mndAffixGeneration:1,onHitAffixGeneration:1,individualWeaponRules:true,dungeonLootGeneration:1};
const noTheme={...snapshot,dungeonLootGeneration:0};
const setItems=(d,items)=>items.map(item=>gearDef(d,item));
const makeEnemy=n=> {
  const row=n.habitat.find(({id})=>dropRefreshRole(data,{monsterId:id})==='normal')??n.habitat[0];
  return {monsterId:row.id};
};

test('全20MAP・123地点が設定済み、★1〜12の全5部位を狙える。UIの比率は実抽選と一致する',()=>{
  validateDungeonLootProfiles(data);
  assert.equal(sites.length,123);
  assert.equal(new Set(sites.map(n=>n.region)).size,20);
  const cov=new Map();
  for (const node of sites) {
    const profile=dungeonLootProfile(data,node.id);
    assert.ok(profile,node.id);
    const star=data.dungeons.get(node.id).rank;
    const covered=cov.get(star)??new Set(); if(profile.category)covered.add(profile.category);cov.set(star,covered);
    const info=dropRefreshSiteInfo(data,node.id);
    assert.ok(info.tendency.primary&&info.tendency.secondary,node.id);
    const pool=dropRefreshPool(data,star);
    const expected=new Map();
    for (const row of pool) expected.set(row.category,(expected.get(row.category)??0)+row.weight*dungeonLootCategoryWeight(profile,row.category));
    const sum=[...expected.values()].reduce((a,b)=>a+b,0);
    const bins=new Map();
    // Equal-spaced first-stage rolls remove stochastic error; a second roll selects the brand.
    for(let i=0;i<1000;i++){
      let j=0;
      const def=selectDropRefreshCommon(data,star,()=>j++===0?(i+.5)/1000:.1,
        row=>dungeonLootCategoryWeight(profile,row.category));
      const k=category(def);bins.set(k,(bins.get(k)??0)+1);
      assert.equal(def.star,star);
      assert.ok(!def.unique);
      assert.ok(!(star===1&&['gun','whip','scythe'].includes(def.kind))&&!(star===2&&def.kind==='whip'));
    }
    for (const [i,[key,val]] of [...expected].entries()) {
      assert.ok(Math.abs(info.categories[i].rate-val/sum)<1e-10,node.id);
      assert.ok(Math.abs(bins.get(key)/1000-val/sum)<.002,node.id+':'+key);
    }
  }
  for(let star=1;star<=12;star++)assert.equal(cov.get(star).size,5,'★'+star);
  const bad={...data,balance:structuredClone(data.balance)};
  delete bad.balance.loot_refresh.dungeonProfiles.sites[sites[0].id];
  assert.throws(()=>validateDungeonLootProfiles(bad),/設定がありません/);
});

test('15%の最初の1枠、主80%・副20%、合法候補なし時のフォールバック',()=>{
  const p=dungeonLootProfile(data,'map4_scorching_ascent');
  assert.deepEqual([p.primary,p.secondary,p.affixChance,p.primaryShare],['element:fire','status:burn',.15,.8]);
  const a={id:'ELEM_DMG:fire'},b={id:'STATUS_RES:burn'},c={id:'STR'};
  const roll=(...v)=>()=>v.shift();
  assert.equal(dungeonThemePool([a,b,c],p,roll(.15)),null);
  assert.deepEqual(dungeonThemePool([a,b,c],p,roll(.149,.799)),[a]);
  assert.deepEqual(dungeonThemePool([a,b,c],p,roll(.149,.8)),[b]);
  assert.deepEqual(dungeonThemePool([a,c],p,roll(.149)),[a]);
  assert.deepEqual(dungeonThemePool([b,c],p,roll(.149)),[b]);
  assert.equal(dungeonThemePool([c],p,()=>{throw Error('不要な乱数');}),null);
  assert.equal(dungeonThemeMatches('element:slash','ELEMENT:slash'),false);
  assert.ok(!data.affixV2.registry.has('ELEMENT:slash'));
  assert.ok(!data.affixV2.registry.has('ELEMENT:none'));
});

test('実付与は全地点で合法・同系統重複なし、共通プールと全レアリティ枠数を維持',()=>{
  const game=fresh();
  for(const node of sites){
    const p=dungeonLootProfile(data,node.id);
    const star=data.dungeons.get(node.id).rank;
    const rng=seededRng(222+Number(node.key));
    // Check actual generated battle rewards, including boss rush and named paths.
    for(let i=0;i<10;i++){
      const items=rollBattleLoot(data,game,node.id,1,[makeEnemy(node)],rng,{ruleSnapshot:snapshot}).gear;
      for(const gear of items){
        assert.equal(gearDef(data,gear).star,star,node.id);
        const n=['common','uncommon','rare','epic','legendary','artifact','origin'].indexOf(gear.rarity);
        assert.equal(Object.keys(gear.affixes).length,n,node.id);
        assert.equal(new Set(Object.keys(gear.affixes).map(id=>id.split(':')[0])).size,n,node.id);
      }
    }
    // All eligible ordinary slot kinds can enter the real affix engine with a theme.
    for(const row of dropRefreshPool(data,star)){
      const def=row.defs[0];
      const pool=commonAffixV2Candidates(data,def);
      if(!pool.length)continue;
      const out=rollAffixV2(data,def,'common',()=>0,{craftSlots:1,source:'drop',dropTheme:p,captureQuality:true});
      const id=Object.keys(out.affixes)[0];
      assert.ok(pool.some(x=>x.id===id),def.id);
      if(pool.some(x=>dungeonThemeMatches(p.primary,x.id)))assert.ok(dungeonThemeMatches(p.primary,id),node.id+':'+def.id);
      else if(pool.some(x=>dungeonThemeMatches(p.secondary,x.id)))assert.ok(dungeonThemeMatches(p.secondary,id),node.id+':'+def.id);
    }
  }
});

test('探索香と地点倍率の積を再正規化、固有品・工房・旧遠征はテーマなし',()=>{
  const p=dungeonLootProfile(data,'map1_old_road');
  const run={...snapshot,dropIncense:{star:1,category:'weapon',kind:'sword',multiplier:10}};
  const weight=r=>dungeonLootCategoryWeight(p,r.category)*dropIncenseWeight(run,1,r.category,r.kind,r.kind.split(':')[0]);
  const pool=dropRefreshPool(data,1),sword=pool.find(r=>r.category==='weapon'&&r.kind==='sword');
  assert.equal(weight(sword),15);
  assert.equal(weight(pool.find(r=>r.category==='weapon'&&r.kind!=='sword')),1.5);
  assert.equal(weight(pool.find(r=>r.category==='armor')),1);
  const boss={monsterId:'map1_old_road_knight',boss:true},opts={...snapshot,lineupGeneration:3,namedGeneration:2};
  const get=profile=>rollDropRefreshGearSet(data,fresh(),boss,1,()=>0,undefined,true,true,{...opts,dungeonProfile:profile});
  assert.deepEqual(get(p)[0],get(null)[0]);
  const extra=profile=>rollExtraNamedGear(data,fresh(),{monsterId:'nut_squirrel'},1,()=>0,{...opts,dungeonProfile:profile});
  assert.ok(extra(null));assert.deepEqual(extra(p),extra(null));
  const rare=rollRareGear(data,fresh(),1,()=>0,()=>1,{...opts,dungeonProfile:p},[100,0,0,0,0,0,0]);
  assert.equal(rare.length,3);
  assert.ok(rare.every(x=>x.rarity==='epic'&&Object.keys(x.affixes).length===3));
  const def=dropRefreshPool(data,1).find(r=>r.category==='weapon').defs[0];
  const draw=profile=>rollAffixV2(data,def,'common',seededRng(77),{source:'workshop',craftSlots:2,dropTheme:profile});
  assert.deepEqual(draw(p),draw(null));
  assert.equal(dungeonLootProfileForRun(data,'map1_old_road',{worldVersion:2}),null);
  assert.equal(dungeonLootProfileForRun(data,'map1_old_road',fresh()),null);
  assert.equal(dungeonLootProfileForRun(data,'map1_old_road',undefined),null);
  const old=data.balance.loot_refresh.dungeonProfiles;
  const drawOld=()=>rollBattleLoot(data,fresh(),'map1_old_road',1,[{monsterId:'slime'}],seededRng(987),{ruleSnapshot:noTheme});
  const before=drawOld();
  delete data.balance.loot_refresh.dungeonProfiles;
  try{assert.deepEqual(drawOld(),before);}finally{data.balance.loot_refresh.dungeonProfiles=old;}
});

test('新遠征で世代を保存し、再開・発見後の新遠征でその地点の傾向を使用',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(fresh());
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:198});
  const reopened=new GameSession({storage});
  assert.equal(reopened.run.dungeonLootGeneration,1);
  assert.equal(dungeonLootProfileForRun(data,reopened.run.dungeonId,reopened.run).category,null);
  while(reopened.run.state==='ready'){
    startNextBattle(data,reopened);
    if(reopened.run.state==='bounty_choice')chooseWorldBounty(data,reopened,'skip',reopened.run.bountyEncounter.instanceId);
    reopened.run.battle.enemies.forEach(e=>{e.hp=0;});reopened.run.battle.result='win';
    afterBattle(data,reopened);flushPendingLoot(data,reopened);
  }
  returnToTown(data,reopened);
  startRun(data,reopened,{dungeonId:'map1_well',stoneId:'00',seed:198});
  assert.equal(reopened.run.dungeonId,'map1_well');
  assert.equal(reopened.run.dungeonLootGeneration,1);
  assert.equal(dungeonLootProfileForRun(data,reopened.run.dungeonId,reopened.run).category,'armor');
});

test('実戦報酬の標本：炎・武器優遇は出現率だけを上げて枠数、レアリティ、装備数を維持',()=>{
  const id='map4_scorching_ascent',n=sites.find(x=>x.id===id),enemy=makeEnemy(n);
  const run=pin=>{
    const game=fresh(),rng=seededRng(5577),counts={total:0,weapon:0,sword:0,theme:0,rare:0,slots:0,gold:0,sale:0};
    for(let i=0;i<2000;i++){
      const loot=rollBattleLoot(data,game,id,1,[enemy],rng,{ruleSnapshot:pin});
      counts.gold+=loot.gold;
      for(const gear of loot.gear){
        if(gearDef(data,gear).unique)continue;
        counts.total++;
        counts.weapon+=gearDef(data,gear).slot==='weapon';
        counts.sword+=gearDef(data,gear).slot==='weapon'&&gearDef(data,gear).kind==='sword';
        counts.sale+=sellPrice(data,gear);
        counts.theme+=Object.keys(gear.affixes).some(k=>dungeonThemeMatches('element:fire',k)||dungeonThemeMatches('status:burn',k));
        counts.rare+=['rare','epic','legendary','artifact','origin'].includes(gear.rarity);
        counts.slots+=Object.keys(gear.affixes).length;
      }
    }return counts;
  };
  const before=run(noTheme),after=run(snapshot);
  const p=dungeonLootProfile(data,id),star=data.dungeons.get(id).rank;
  const {minStar,maxStar}=ALCHEMY_TIERS.find(t=>t.minStar<=star&&star<=t.maxStar);
  const incense={minStar,maxStar,category:'weapon',kind:'sword',multiplier:10};
  const combined=run({...snapshot,dropIncense:incense});
  const choices=dropRefreshPool(data,star).map(r=>({...r,weight:r.weight*dungeonLootCategoryWeight(p,r.category)*dropIncenseWeight({dropIncense:incense},star,r.category,r.kind)}));
  const expectedSword=choices.find(r=>r.category==='weapon'&&r.kind==='sword').weight/choices.reduce((sum,r)=>sum+r.weight,0);
  const rate=(row,key)=>row[key]/row.total;
  assert.ok(Math.abs(rate(before,'weapon')-.4)<.025);
  assert.ok(Math.abs(rate(after,'weapon')-.5)<.025);
  assert.ok(rate(after,'theme')>rate(before,'theme')+.06);
  for(const k of ['rare','slots'])assert.ok(Math.abs(rate(after,k)-rate(before,k))<.06,k);
  assert.ok(Math.abs(after.total-before.total)<200);
  assert.ok(Math.abs(after.gold-before.gold)/before.gold<.03);
  assert.ok(Math.abs(rate(combined,'sword')-expectedSword)<.025);
  assert.ok(rate(combined,'sword')>rate(after,'sword')*3);
  for(const arm of [after,combined]){
    assert.ok(Math.abs(arm.sale-before.sale)/before.sale<.10);
    assert.ok(Math.abs(arm.gold-before.gold)/before.gold<.03);
  }
  console.log('サイト報酬抽選標本（各2000戦）',JSON.stringify({before,after,combined,expectedSword}));
});
