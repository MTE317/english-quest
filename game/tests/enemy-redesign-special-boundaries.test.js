import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../js/encounter.js';
import {createBattle,nextTurn,setPending,resolvePending,battleRewards,attackProfile,collectBattleHits} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyBossRedesign,applyIndividualRedesign} from '../js/enemy-redesign-bosses.js';
import {applyIndividualExtra} from '../js/enemy-redesign-individual-extra.js';
import {applyOrdinaryProfile} from '../js/enemy-ordinary-v2.js';
import {assignBossPassives,assignOrdinaryPassives} from '../js/enemy-redesign-passives.js';
import {applySpecialPlacement,specialRewardEnemies,specialSkillAvailable} from '../js/enemy-redesign-special.js';
import {memberMods} from '../js/growth.js';

const data=await loadPublicGameData(),initial=createNewGame(data,defaultPartySpecs(data));
function setup(id,{draw=.9}={}){
 const p=bossPlacements[id],floor=p.floors[0],site=p.site,node=data.worldRoutes.nodes.find(n=>n.id===site);
 const run={...activeWorldEnemyCombatRules(data),dungeonId:site,floor,worldVersion:2};
 pinEnemyStatPreview(data,run);pinEnemyStatsForSite(data,run,node);pinEnemyActionCounts(data,run);
 const live=enemyActionDataForRun(encounterStatsForRun(data,run),run);
 const enemies=p.bounty?makeWorldBountyOffer(live,site,floorRow(live,site,floor),node.bounties.find(x=>x.id===p.actors[0]),'all',typeof draw==='function'?draw:()=>draw).enemies
   :makeEncounter(live,site,floor,()=>draw);
 applyEnemyTacticsForRun(run,enemies);
 for(const e of enemies)if(applyOrdinaryProfile(e,p.star)){assignOrdinaryPassives(e,p.star);applySpecialPlacement(e);}
 assert.equal(applyBossRedesign(run,enemies),id);
 for(const e of enemies)if(e.redesignBossPlacement===id){assignBossPassives(e,id);applySpecialPlacement(e,id);}
 for(const e of enemies)if(!e.redesignBossPlacement&&!e.skillProfile?.redesignOrdinary){
   applyIndividualRedesign(run,[e],p.star);applyIndividualExtra(e);
   if(e.redesignIndividual)applySpecialPlacement(e);
 }
 applyScopedBossBasicAttacks(run,enemies);
 // A controlled engine trigger fixture, deliberately not a difficulty trial.
 for(const e of enemies){e.str=e.mag=1;e.def=e.res=0;e.evasion=0;e.immune=[];e.sureHit=true;}
 const game=structuredClone(initial),b=createBattle(live,game,{enemies,seed:70342+Number(id.slice(1))});
 const index=enemies.findIndex(e=>e.redesignBossPlacement===id&&e.redesignSpecial);
 assert.ok(index>=0,id);
 return {live,site,game,b,index};
}

function enemyOpportunity(f,index=f.index,round=2){
 const {live,game,b}=f;
 b.round=round;b.pending=null;b.turn=null;
 b.queue=[{side:'enemy',i:index},{side:'enemy',i:index},{side:'ally',i:1}];
 const actions=[];
 nextTurn(live,game,b,{onEnemyAction:(_i,action)=>actions.push(action)});
 return actions;
}
const killPassive='test_special_kill_mp';
function withKillPassive(f,run){
 const member=f.game.party[0];
 f.live.skills.set(killPassive,{id:killPassive,job:member.job,skillRefreshVersion:f.live.skillRefresh.jobs.get(member.job),kind:'passive',effect:{mod:{kill_mp:7}}});
 member.learned.push(killPassive);member.loadout.passives.push(killPassive);
 member.mp=0;
 assert.equal(memberMods(f.live,member).kill_mp,7,'fixture passive is active');
 try{return run(member);}finally{f.live.skills.delete(killPassive);}
}
for(const status of ['poison','bleed'])for(const id of ['E132','E138']){
 test(id+' '+status+' lethal tick ends the current slot without false death or kill MP',()=>{
   const f=setup(id),e=f.b.enemies[f.index],s=e.redesignSpecial;
   e.hp=1;e.statuses[status]={turns:3,n:1,actor:0};
   const reward=battleRewards(f.live,f.game,f.b,{dungeonId:f.site});
   withKillPassive(f,member=>{
     const actions=enemyOpportunity(f);assert.deepEqual(actions,[]);
     assert.ok(e.hp>0);assert.ok(s.phase===2||s.revived);
     assert.equal(member.mp,0);
     assert.equal(f.b.log.some(x=>x===e.name+'を倒した！'),false);
     assert.deepEqual(battleRewards(f.live,f.game,f.b,{dungeonId:f.site}),reward);
     assert.equal(specialRewardEnemies(f.b,{mode:'defeats',won:false}).filter(x=>x.hp<=0).length,0);
     assert.equal(f.b.queue.some(x=>x.side==='enemy'&&x.i===f.index),false);
   });
 });
}
test('trap-breaking the first gauge does not allow a new-phase enemy action in that slot',()=>{
 const f=setup('E132'),e=f.b.enemies[f.index],tail=e.redesignSpecial.nextHp;
 e.hp=1;
 const skill=f.live.skills.get('V2-hunter-A07');
 assert.ok(skill);
 f.b.masterTraps=[{actor:0,target:f.index,skill,cm:1}];
 const actions=enemyOpportunity(f);
 assert.deepEqual(actions,[]);assert.equal(e.redesignSpecial.phase,2);assert.equal(e.hp,tail);
 assert.equal(f.b.masterTraps.length,0);assert.equal(f.b.queue.some(x=>x.side==='enemy'&&x.i===f.index),false);
});
test('petrified split opportunity is consumed rather than delayed until cure',()=>{
 const f=setup('E073'),e=f.b.enemies[f.index];
 e.hp=Math.floor(e.maxHp*.4);e.statuses.petrify={turns:2,n:1};
 // End a real ally action with the petrified target at its first threshold.
 f.b.round=1;f.b.turn={side:'ally',i:0};
 f.b.queue=[{side:'ally',i:1}];
 setPending(f.b,{type:'guard'},{wordId:'test'});resolvePending(f.live,f.game,f.b,true);
 assert.equal(e.redesignSpecial.splitAttempted,true);
 delete e.statuses.petrify;
 f.b.result=null;f.b.turn={side:'ally',i:0};
 setPending(f.b,{type:'guard'},{wordId:'test'});resolvePending(f.live,f.game,f.b,true);
 assert.equal(f.b.enemies.some(x=>x.redesignDerived==='split'),false);
});

test('a genuine final defeat still grants the ordinary kill MP once',()=>{
 const f=setup('E138'),e=f.b.enemies[f.index];
 e.redesignSpecial.revived=true;e.hp=1;e.statuses.poison={turns:3,n:1,actor:0};
 withKillPassive(f,member=>{
   enemyOpportunity(f);
   assert.equal(e.hp,0);assert.equal(member.mp,7);
   assert.equal(specialRewardEnemies(f.b,{mode:'defeats',won:false}).filter(x=>x.hp<=0).length,1);
 });
});
