import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { rollBattleLoot } from '../js/loot.js';
import { rollOrdinaryBattleGear, rollDropRefreshGearSet, rollExtraNamedGear, rollRareGear, dropRefreshRole, dropRefreshPool } from '../js/drop-refresh.js';
import { gearDef, gearEffects, affixSum, makeGear } from '../js/character.js';
import { affixSlotCountV4, dungeonProfileV4, isAffixV4Gear } from '../js/affix-design-v4.js';
import { makeEnemy, createBattle, tryV4SkillProc } from '../js/battle.js';
import { promotionQuote, qualityCrystalBlockReason } from '../verification/legacy-adventure-v3/workshop.js';
const data=await loadLiveData({adventureStonesV3:false}),fresh=()=>createNewGame(data,defaultPartySpecs(data));
const rng=(seed=77)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const old={worldVersion:2,dropRarityGeneration:1,dropLineupGeneration:data.dropRefreshRoleIdentityVersion,
  namedDropGeneration:2,ordinaryRarityWeights:data.balance.loot_refresh.rarityFirst.ordinaryWeights,
  mndAffixGeneration:1,onHitAffixGeneration:1,individualWeaponRules:true,dungeonLootGeneration:1};
const snapshot={...old,affixDesignVersion:4};
const gen={affixDesignVersion:4,lineupGeneration:data.dropRefreshRoleIdentityVersion,namedGeneration:2,
  onHitGeneration:1,mndGeneration:1,ordinaryWeights:[0,0,0,0,0,0,100]};
function verify(gear,star){
  assert.equal(gearDef(data,gear).star,star);
  assert.ok(isAffixV4Gear(gear));
  assert.equal(gear.affixPositions,undefined);
  const ids=Object.keys(gear.affixes);
  assert.equal(ids.length,affixSlotCountV4(gear.rarity));
  assert.equal(new Set(ids.map(x=>x.split(':')[0])).size,ids.length);
}
test('実戦報酬を全123地点で生成し、新旧遠征を区別する',()=>{
  let n=0;
  for(const site of nodes){
    const game=fresh(),enemy=site.habitat.find(({id})=>dropRefreshRole(data,{monsterId:id})==='normal')??site.habitat[0];
    const enemies=[{monsterId:enemy.id}];
    for(let i=0;i<5;i++){
      const reward=rollBattleLoot(data,game,site.id,1,enemies,rng(i+site.rank*100),{ruleSnapshot:snapshot});
      for(const gear of reward.gear){verify(gear,site.rank);n++;}
    }
  }
  assert.ok(n>100,n);
  const game=fresh(),loot=rollBattleLoot(data,game,'map1_old_road',1,[{monsterId:'slime'}],()=>0,{ruleSnapshot:old});
  assert.ok(loot.gear.length);assert.ok(loot.gear.every(g=>!isAffixV4Gear(g)));
});
test('全★の実ドロップでオリジン6枠、固有・希少枠は探索効果から独立',()=>{
  const game=fresh(),rand=rng();
  for(let star=1;star<=12;star++){
    const site=nodes.find(n=>n.rank===star);
    for(const row of dropRefreshPool(data,star)){
      const items=rollOrdinaryBattleGear(data,game,star,rand,r=>r.category===row.category&&r.kind===row.kind?1:0,
        {...gen,dungeonProfileV4:dungeonProfileV4(site.id)},5);
      for(const gear of items){assert.equal(gear.rarity,'origin');verify(gear,star);}
    }
  }
  const p=dungeonProfileV4('map1_old_road'),effects={...gen,dungeonProfileV4:p,rarityBoost:true,focusId:'STATUS_ON_HIT:poison'};
  const boss={monsterId:'map1_old_road_knight',boss:true};
  const named=opts=>rollDropRefreshGearSet(data,fresh(),boss,1,()=>0,undefined,true,true,opts)[0];
  const extra=opts=>rollExtraNamedGear(data,fresh(),{monsterId:'nut_squirrel'},1,()=>0,opts);
  assert.deepEqual(named(gen),named(effects));assert.ok(extra(gen));assert.deepEqual(extra(gen),extra(effects));
  const rare=opts=>rollRareGear(data,fresh(),1,()=>0,()=>1,opts,[100,0,0,0,0,0,0]);
  assert.deepEqual(rare(gen),rare(effects));for(const item of rare(gen)){assert.equal(item.rarity,'epic');verify(item,1);}
});
test('新装備数値は加工で変更不可、グループ耐性・特効を展開して上限を適用',()=>{
  const game=fresh(),m=game.party[0],def=dropRefreshPool(data,1).find(r=>r.category==='weapon').defs[0];
  const g=makeGear(game,def.id,{rarity:'origin',effectSchema:2,affixContext:{designVersion:4},affixes:{STR:17,'STATUS_RES:dot':100,'VS_STATUS:dot':30,'TYPE_BONUS:beast':150,'TYPE_RES:beast':70}});
  m.equip={weapon:g};
  assert.equal(gearEffects(g,def,data,m).STR,17);
  assert.equal(affixSum(m,'STATUS_RES:poison',data),80);
  assert.equal(affixSum(m,'VS_STATUS:poison',data),30);
  assert.equal(affixSum(m,'TYPE_BONUS:beast',data),100);
  assert.equal(affixSum(m,'TYPE_RES:beast',data),40);
  assert.ok(qualityCrystalBlockReason(data,g,'STR'));
  assert.ok(promotionQuote(data,g).reason);
});
test('直接攻撃スキルの付与は1行動1回、耐性無効・誤答・追撃では発動しない',()=>{
  const game=fresh(),m=game.party[0],def=dropRefreshPool(data,1).find(r=>r.category==='weapon').defs[0];
  m.equip.weapon=makeGear(game,def.id,{effectSchema:2,affixContext:{designVersion:4},affixes:{'STATUS_ON_HIT:poison':80}});
  const enemy=makeEnemy(data,'slime',{lv:1,dungeonId:'map1_old_road'});
  const b=createBattle(data,game,{enemies:[enemy],seed:1});b.voluntaryActor=0;b.actionClock=1;b.round=1;
  const skill={kind:'attack',effect:{tgt:'single'}},hits=[{target:0,damage:1}];
  const apply=(s=skill,cm=1)=>tryV4SkillProc(data,game,b,0,s,cm,0,hits);
  enemy.statusAffinity={poison:'×'};assert.equal(apply(),false);assert.equal(enemy.statuses.poison,undefined);
  b.actionClock++;enemy.statusAffinity={poison:'〇'};assert.equal(apply(skill,.5),false);assert.equal(apply({kind:'heal'}),false);
  assert.equal(apply(),true);assert.ok(enemy.statuses.poison);assert.equal(enemy.statusHits.poison,1);
  assert.equal(apply(),false);assert.equal(enemy.statusHits.poison,1);
  b.actionClock++;b.voluntaryActor=1;assert.equal(apply(),false);
});
