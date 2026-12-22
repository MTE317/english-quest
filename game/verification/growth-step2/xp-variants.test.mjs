import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {battleRewards,makeEnemy} from '../../js/battle.js';
import {xpToNext,gainXp} from '../../js/character.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {fixedBattleRewards} from '../../js/monster-rewards.js';
import {xpVariantData,xpVariantRewardData} from './xp-variants.mjs';

import {ORIGINAL_XP_EXPR} from '../growth-step25/reference.mjs';

// STEP2 tested the old curve and fixed per-monster rewards, including saved prefixes.
// Isolate that fixture from later level-based awards and per-level overrides.
const data=await loadLiveData();
data.balance.player={...data.balance.player,xp_to_next:ORIGINAL_XP_EXPR,xp_to_next_overrides:undefined};
data.balance.rewards={...data.balance.rewards,level_based_xp:null,dungeon_xp_multipliers:{}};
const newRun={};
pinEnemyStatPreview(data,newRun);
const live=encounterStatsForRun(data,newRun);
const node=(star)=>live.worldRoutes.nodes.find(n=>!n.pending&&n.rank===star);
const ID=(n)=>n.sections.find(s=>s.formation)?.formation.patterns[0].enemies[0];
const lv1=()=>createNewGame(live,defaultPartySpecs(live)).party[0];

test('A/D are identical curves, B/C adjust actual next-level threshold only after Lv9, E grows without a cliff',()=>{
  for(let lv=1;lv<=98;lv++){
    const base=xpToNext(live,lv);
    assert.equal(xpToNext(xpVariantData(live,'A'),lv),base);
    assert.equal(xpToNext(xpVariantData(live,'D'),lv),base);
    assert.equal(xpToNext(xpVariantData(live,'B'),lv),lv<10?base:Math.round(base*.75));
    assert.equal(xpToNext(xpVariantData(live,'C'),lv),lv<10?base:Math.round(base*.5));
    assert.equal(xpToNext(xpVariantData(live,'E'),lv),lv<=10?base:xpToNext(live,10)+150*(lv-10));
  }
});

test('gainXp consumes the same curve for actual HP/MP/level changes; balance stays unchanged',()=>{
  const a={...lv1(),lv:10,xp:0}, b=structuredClone(a), c=structuredClone(a);
  assert.equal(gainXp(live,a,889),0);
  assert.equal(gainXp(xpVariantData(live,'B'),b,889),0);
  assert.equal(gainXp(xpVariantData(live,'B'),b,1),1);
  assert.equal(gainXp(xpVariantData(live,'C'),c,889),1);
  assert.equal(c.xp,296);
  assert.equal(b.lv,11);
  assert(b.hp>a.hp);
  assert.equal(xpToNext(live,10),1186);
});

test('ordinary duplicate and named elites: apply 125% once per fixed record, preserve native AP and overlevel',()=>{
  const n=node(2), id=ID(n), dungeonId=n.id;
  const bonusElite={id:'raging',rewardMul:1.8};
  const ordinary=makeEnemy(live,id,{dungeonId});
  const elites={...ordinary,eliteId:bonusElite.id};
  const enemies=[ordinary,structuredClone(ordinary),elites];
  const opts={variant:'D',dungeonId,star:n.rank,enemies};
  const before=fixedBattleRewards(live,enemies,dungeonId);
  const scoped=xpVariantRewardData(live,opts);
  const boosted=fixedBattleRewards(scoped,enemies,dungeonId);
  for(const [i,reward] of before.entries()){
    assert.equal(boosted[i].exp,Math.round(reward.exp*1.25));
    assert.equal(boosted[i].ap,reward.ap);
  }
  const battle={enemies,allies:[{statuses:{}}]};
  const game={party:[{...lv1(),lv:ordinary.lv+2,equip:{},loadout:null}]};
  const apXP=battleRewards(scoped,game,battle,{dungeonId});
  assert.equal(apXP.xp[0],Math.round(boosted[0].exp*.75*(2+bonusElite.rewardMul)));
  assert.equal(apXP.ap[0],battleRewards(live,game,battle,{dungeonId}).ap[0]);
  game.party[0].lv=ordinary.lv+5;
  assert.equal(battleRewards(scoped,game,battle,{dungeonId}).xp[0],0);
  assert.deepEqual(fixedBattleRewards(live,enemies,dungeonId),before);
});

test('D applies only to qualifying live ★2+ random encounters, never to boss/bounty escorts or study sessions',()=>{
  const a=node(1), dungeonId=a.id, enemies=[makeEnemy(live,ID(a),{dungeonId})];
  assert.equal(xpVariantRewardData(live,{variant:'D',dungeonId,enemies}),live);
  const b=node(2), options={variant:'D',dungeonId:b.id};
  const e=makeEnemy(live,ID(b),{dungeonId:b.id});
  assert.notEqual(xpVariantRewardData(live,{...options,enemies:[e]}),live);
  assert.equal(xpVariantRewardData(live,{...options,enemies:[e],star:1}),live);
  assert.equal(xpVariantRewardData(live,{...options,enemies:[e],practice:true}),live);
  assert.equal(xpVariantRewardData(live,{...options,enemies:[e],encounterKind:'bounty'}),live);
  assert.equal(xpVariantRewardData(live,{...options,enemies:[e,{...e,boss:true}]}),live);
  assert.equal(xpVariantRewardData(live,{...options,enemies:[e,{...e,bounty:true}]}),live);
  for(const variant of ['A','B','C','E'])assert.equal(xpVariantRewardData(live,{...options,variant,enemies:[e]}),live);
});
