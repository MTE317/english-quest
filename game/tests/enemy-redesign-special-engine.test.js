import {observedMonsterActions} from '../js/monster-knowledge.js';
import {catalogAction} from '../js/monster-catalog-details.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
import {readCombatFormula} from '../js/combat-formula.js';

const data=await loadPublicGameData(),initial=createNewGame(data,defaultPartySpecs(data));
const rows=fs.readFileSync(new URL('../../docs/design/enemy-redesign-20261230/special.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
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
function actorForNormal(f,enemy){
 const {live,game,b}=f;
 return game.party.findIndex((m,i)=>{
   const p=attackProfile(live,m,b.allies[i],enemy,null,false,()=>1,readCombatFormula(b));
   const r=enemy.redesignReflect;
   return !r || (r.magic===undefined||r.magic!==(p.kind==='mag'))&&p.elements.some(el=>!r.reflect?.includes(el)&&!r.absorb?.includes(el));
 });
}
function command(f,target=f.index){
 const {live,game,b}=f,actor=actorForNormal(f,b.enemies[target]);
 assert.ok(actor>=0,'legal normal actor');
 b.round=Math.max(b.round,1);b.pending=null;b.result=null;b.turn={side:'ally',i:actor};
 b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
 setPending(b,{type:'attack',target},{wordId:'test'});
 resolvePending(live,game,b,true);
}
function enemyOpportunity(f,index=f.index,round=f.b.round){
 const {live,game,b}=f;
 b.round=round;b.pending=null;b.turn=null;b.queue=[{side:'enemy',i:index},{side:'ally',i:0}];
 const events=[];
 nextTurn(live,game,b,{onEnemyAction:(_i,action)=>events.push(action)});
 return events;
}
for(const row of rows){
 const id=row.split(',')[0];
 test('special engine '+id,()=>{
   const f=setup(id),{b,index,game,live,site}=f;
   const e=b.enemies[index],s=e.redesignSpecial,originals=b.enemySpecialState.initialCount;
   assert.ok(s,id);assert.deepEqual(s.unresolvedProfile??[],[],id);
   // Mutate HP to the threshold without fabricating a replacement enemy or invoking
   // the mechanism directly; the subsequent normal command/enemy opportunity is real.
   if(s.kind==='shared'){
     e.hp=Math.floor(e.maxHp*s.threshold/100);
     const before=e.hp,mp=e.mp,originalMax=e.maxHp;
     e.redesignCharge={round:2,skill:e.skillProfile.skills[0],targets:[0]};
     command(f);assert.equal(s.phase,2,id);
     assert.equal(e.maxHp,originalMax);assert.ok(e.hp>0&&e.hp<=before);
     assert.equal(e.mp,mp);assert.equal(e.redesignCharge,undefined);
     assert.deepEqual(e.skillProfile,s.phase2Profile);
     // Round-trip preserves state and post-phase action execution.
     f.b=JSON.parse(JSON.stringify(b));
     assert.equal(f.b.enemies[index].redesignSpecial.phase,2);
     enemyOpportunity(f,index,3);
   }else if(s.kind==='gauge'){
     const front=e.maxHp,tail=s.nextHp,reward=battleRewards(live,game,b,{dungeonId:site});
     assert.ok(front>0&&tail>0);
     e.hp=1;e.buffs={};delete e.redesignCharge;
     for(let i=0;i<8&&s.phase!==2;i++)command(f);
     assert.equal(s.phase,2);assert.equal(e.hp,tail);assert.equal(e.maxHp,tail);
     assert.equal(specialRewardEnemies(b,{mode:'basic'}).length,originals);assert.deepEqual(battleRewards(live,game,b,{dungeonId:site}),reward);
     f.b=JSON.parse(JSON.stringify(b));enemyOpportunity(f,index,2);
   }else if(s.kind==='split'){
     e.hp=Math.floor(e.maxHp*s.threshold/100);const mp=e.mp;
     command(f);assert.equal(e.redesignRetired,true);
     const parts=b.enemies.filter(x=>x.redesignDerived==='split');
     assert.equal(parts.length,2);assert.equal(parts.reduce((n,p)=>n+p.mp,0),mp);
     assert.ok(parts.every(p=>p.hp>0&&p.redesignSpecialBornRound===b.round));
     f.b=JSON.parse(JSON.stringify(b));enemyOpportunity(f,originals,2);
     parts[0].hp=0;parts[1].hp=0;assert.equal(specialRewardEnemies(b,{won:true}).length,originals);
   }else if(s.kind==='summon'){
     e.hp=Math.floor(e.maxHp*s.threshold/100);
     if(s.alone&&originals!==1) {
       const alone=setup(id,{draw:.01});assert.equal(alone.b.enemySpecialState.initialCount,1);
       return executeSummon(alone);
     }
     executeSummon(f);
   }else if(s.kind==='predation'){
     if(s.foodIndex<0){
       const before=b.enemies.length;
       enemyOpportunity(f,index,1);assert.equal(b.enemies.length,before+1);
     }
     enemyOpportunity(f,index,2);assert.equal(e.redesignSpecialPending.kind,'predation');
     const food=e.redesignSpecialPending.target;
     const marked=observedMonsterActions(game,e).find(x=>x.name===e.redesignSpecialPending.label);
     assert.equal(catalogAction(live,marked).target,'敵側の味方1体');
     f.b=JSON.parse(JSON.stringify(b));enemyOpportunity(f,index,3);
     assert.equal(f.b.enemies[food].redesignRetirementReason,'predation');
     assert.equal(f.b.enemies[index].redesignSpecial.finished,true);
     assert.equal(specialRewardEnemies(f.b,{mode:'basic'}).length,originals);
   }else if(s.kind==='fusion'){
     enemyOpportunity(f,index,2);assert.equal(e.redesignSpecialPending.kind,'fusion');
     const p=b.enemies[e.redesignSpecialPending.target],hp=e.hp+p.hp,mp=e.mp+p.mp;
     const marked=observedMonsterActions(game,e).find(x=>x.name===e.redesignSpecialPending.label);
     assert.equal(catalogAction(live,marked).target,'敵側の味方1体');
     f.b=JSON.parse(JSON.stringify(b));enemyOpportunity(f,index,3);
     const merged=f.b.enemies.find(x=>x.redesignDerived==='fusion');
     assert.ok(merged,id);assert.equal(merged.hp,hp);assert.equal(merged.mp,mp);
     assert.equal(merged.redesignSpecialOriginals.length,2);
     enemyOpportunity(f,originals,4);
   }else assert.fail('unexpected type '+s.kind);
   assert.ok(f.b.enemies.every(x=>[x.hp,x.mp].every(Number.isFinite)),id);
 });
}
function executeSummon(f){
 const {b,index}=f,e=b.enemies[index],s=e.redesignSpecial,originals=b.enemySpecialState.initialCount;
 e.hp=Math.floor(e.maxHp*s.threshold/100);
 const mp=e.mp;enemyOpportunity(f,index,2);
 assert.equal(b.enemies.length,originals+1);assert.equal(e.mp,mp-3);
 const add=b.enemies[originals];assert.equal(add.redesignSummoner,index);assert.equal(add.redesignNoReward,true);
 const effect=add.redesignSummonEffect;
 if(['bless','shield','sleep'].includes(effect)){
   f.b=JSON.parse(JSON.stringify(b));enemyOpportunity(f,originals,3);
   assert.equal(f.b.enemies[originals].redesignRetired,true);
 }else if(s.adds.length===2){
   enemyOpportunity(f,index,3);assert.equal(b.enemies.length,originals+2);
 }
 assert.equal(specialRewardEnemies(f.b,{mode:'basic'}).length,originals);
}

for(const [id,tech] of [['E050','炉心暴走'],['E045','天蓋の星嵐'],['E047','原竜の天変'],['E061','零界の終焉']]){
 test('front charge not blocked by obsolete phase or output condition '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index],mp=e.mp;
   enemyOpportunity(f,f.index,2);
   assert.equal(e.redesignCharge?.skill.name,tech,id);
   assert.equal(e.mp,mp-4);
   e.hp=Math.floor(e.maxHp*e.redesignSpecial.threshold/100);
   command(f);assert.equal(e.redesignSpecial.phase,2);
   assert.equal(e.redesignCharge,undefined);
 });
}
for(const [id,tech,effect] of [['E119','電磁障壁','battery'],['E131','源樹の樹皮','root']]){
 test('shield second cast needs surviving summoned part '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index],skill=e.skillProfile.skills.find(s=>s.name===tech);
   e.hp=Math.floor(e.maxHp*.75);
   enemyOpportunity(f,f.index,2);
   assert.equal(e.skillUses?.[skill.id],1);assert.ok(e.buffs.barrier?.[0]>0);
   e.hp=Math.floor(e.maxHp*.6);delete e.buffs.barrier;
   enemyOpportunity(f,f.index,3);
   const add=f.b.enemies.find(a=>a.redesignSummonEffect===effect);assert.ok(add);
   // CD3: cast R2, earliest R6. After the part is killed the 2nd cast is impossible.
   const killed={...f,game:structuredClone(f.game),b:structuredClone(f.b)}; // Maps and live data remain shared; only combat snapshot changes.
   killed.b.enemies.find(a=>a.redesignSummonEffect===effect).hp=0;
   enemyOpportunity(killed,f.index,6);assert.equal(killed.b.enemies[f.index].skillUses?.[skill.id],1);
   enemyOpportunity(f,f.index,6);
   assert.equal(e.skillUses?.[skill.id],2);assert.equal(add.redesignRetirementReason,'expired');
   assert.ok(e.buffs.barrier?.[0]>0);
 });
}
test('sleep flower reserves third attempt and never uses ordinary direct attack',()=>{
 const f=setup('E070'),e=f.b.enemies[f.index],sk=e.skillProfile.skills.find(s=>s.name==='眠りの微風');
 e.skillUses={[sk.id]:2};
 for(let i=0;i<3;i++)enemyOpportunity(f,f.index,2);
 assert.equal(e.skillUses[sk.id],2);
 e.hp=Math.floor(e.maxHp*.7);enemyOpportunity(f,f.index,3);
 assert.equal(e.skillUses[sk.id],3);
 assert.equal(enemyOpportunity(f,f.index,3)[0],'風の扇');
 assert.equal(enemyOpportunity(f,f.index,4)[0],'風の扇');
 const flower=f.b.enemies.findIndex(a=>a.redesignSummonEffect==='sleep');assert.ok(flower>=0);
 const before=f.game.party.map(m=>m.hp);
 const events=enemyOpportunity(f,flower,4);
 assert.ok(events.length);assert.deepEqual(f.game.party.map(m=>m.hp),before);
 assert.equal(f.b.enemies[flower].redesignRetirementReason,'expired');
});
for(const [id,effect,k] of [['E090','bless','mag'],['E075','shield','barrier']]){
 test('single-use support applies its effect and retires '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index];
   e.hp=Math.floor(e.maxHp*e.redesignSpecial.threshold/100);
   enemyOpportunity(f,f.index,2);
   const j=f.b.enemies.findIndex(a=>a.redesignSummonEffect===effect);assert.ok(j>=0);
   enemyOpportunity(f,j,3);
   assert.ok(e.buffs[k]?.[0]>0,k);
   assert.equal(f.b.enemies[j].redesignRetirementReason,'expired');
 });
}
test('covering slab intercepts direct attack on next round then retires without duplicate reward',()=>{
 const f=setup('E114'),e=f.b.enemies[f.index];
 e.hp=Math.floor(e.maxHp*.6);enemyOpportunity(f,f.index,2);
 const slab=f.b.enemies.find(a=>a.redesignSummonEffect==='cover');assert.ok(slab);
 f.b.round=3;const before=e.hp;command(f);
 assert.equal(e.hp,before);
 assert.equal(slab.redesignRetirementReason,'expired');
 assert.equal(specialRewardEnemies(f.b,{mode:'basic'}).length,f.b.enemySpecialState.initialCount);
});
test('fusion failure consumes due slot and permits only one next-R pair charge',()=>{
 const f=setup('E106'),e=f.b.enemies[f.index];
 enemyOpportunity(f,f.index,2);const partner=e.redesignSpecialPending.target;assert.ok(partner>=0);
 f.b.enemies[partner].statuses.stun={turns:2};enemyOpportunity(f,f.index,3);
 assert.equal(e.redesignSpecial.finished,true);assert.ok(!f.b.enemies.some(x=>x.redesignDerived==='fusion'));
 assert.equal(e.redesignSpecialPending,undefined);
 assert.equal(e.redesignSpecial.finishedRound,3);
});
test('E144 two distinct parts appear across rounds; killing ring cancels reserved charge',()=>{
 const f=setup('E144'),e=f.b.enemies[f.index];e.hp=Math.floor(e.maxHp*.6);
 enemyOpportunity(f,f.index,2);const ring=f.b.enemies.find(x=>x.redesignSummonEffect==='ring');assert.ok(ring);
 enemyOpportunity(f,f.index,3);const eye=f.b.enemies.find(x=>x.redesignSummonEffect==='eye');assert.ok(eye);
 const charge=e.skillProfile.skills.find(s=>s.name==='天を裂く雷');
 // A saved pending charge started while both parts survived; then an actual
 // player command destroys the ring before resolution.
 e.redesignCharge={round:5,skill:charge,targets:[0,1,2,3,4,5]};
 ring.hp=1;ring.def=ring.res=0;f.b.round=4;
 const j=f.b.enemies.indexOf(ring);
 for(let i=0;i<8&&ring.hp>0;i++)command(f,j);
 assert.equal(ring.hp,0);assert.equal(e.redesignCharge,undefined);
 assert.ok(eye.hp>0);
});

test('E059 rod expands only first basic attack of eligible round, then single attacks',()=>{
 const f=setup('E059'),e=f.b.enemies[f.index];e.hp=Math.floor(e.maxHp*.65);
 enemyOpportunity(f,f.index,2);
 const rod=f.b.enemies.find(x=>x.redesignSummonEffect==='rod');assert.ok(rod);
 let hits=collectBattleHits(f.b,()=>enemyOpportunity(f,f.index,3));
 assert.equal(new Set(hits.filter(x=>x.target.side==='ally').map(x=>x.target.i)).size,3);
 hits=collectBattleHits(f.b,()=>enemyOpportunity(f,f.index,3));
 assert.equal(new Set(hits.filter(x=>x.target.side==='ally').map(x=>x.target.i)).size,1);
});
for(const [id,sequence] of [['E048',['打撃の重撃','炉喰いの頭突き']],['E084',['深潮の奔流','逆巻く潮']],['E096',['開花の奔流','水の花弁']],['E121',['紅蓮の咆哮','火竜の豪雨']]]){
 test('post-phase designated techniques alternate in actual action choices '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index];e.hp=Math.floor(e.maxHp*e.redesignSpecial.threshold/100);
   command(f);assert.equal(e.redesignSpecial.phase,2);
   assert.equal(enemyOpportunity(f,f.index,3)[0],sequence[0]);
   if(id==='E096') {
     assert.equal(enemyOpportunity(f,f.index,3)[0],'培養液');
     assert.equal(enemyOpportunity(f,f.index,4)[0],sequence[1]);
   } else assert.equal(enemyOpportunity(f,f.index,3)[0],sequence[1]);
 });
}
for(const id of ['E095','E142']){
 test('capture solo and both authentic escort choices, physical reward identity preserved '+id,()=>{
   const seen=new Set();
   for(const draws of [[.01,.1],[.9,.1],[.9,.99]]){const draw=()=>draws.shift()??.5;
     const f=setup(id,{draw}),e=f.b.enemies[f.index],count=f.b.enemySpecialState.initialCount;
     if(count===1)enemyOpportunity(f,f.index,1);
     enemyOpportunity(f,f.index,2);const j=e.redesignSpecialPending?.target;assert.ok(j>=0);
     const prey=f.b.enemies[j];seen.add(prey.monsterId+(prey.redesignDerived??''));
     if(prey.monsterId==='map20_grasel')assert.equal(prey.redesignIndividualExtraState?.graselMarked,true);
     if(prey.monsterId==='map20_nexa')assert.equal(prey.redesignIndividualExtraState?.nexaMarkedRound,2);
     enemyOpportunity(f,f.index,3);
     assert.equal(prey.redesignRetirementReason,'predation');
     assert.equal(specialRewardEnemies(f.b,{mode:'basic'}).length,count);
     if(prey.redesignDerived==='food')assert.ok(e.redesignSpecial.predationBoost?.count>0);
     else assert.equal(specialRewardEnemies(f.b,{mode:'defeats'}).find(x=>x.monsterId===prey.monsterId)?.redesignCaptured,true);
     if(prey.monsterId==='map11_granne'||prey.monsterId==='map20_grasel'){
       const rate=prey.monsterId==='map11_granne'?.12:.10;
       assert.equal(e.buffs.barrier?.[0],Math.floor(e.maxHp*rate));
       assert.equal(e.redesignSpecial.predationBoost,undefined);
     }else if(prey.monsterId==='map20_nexa'){
       assert.deepEqual(e.redesignSpecial.predationBoost,{count:1,targets:2});
     }else{
       assert.deepEqual(e.redesignSpecial.predationBoost,id==='E095'?{count:2,rate:.3}:{count:1,rate:.2});
     }
     const action=enemyOpportunity(f,f.index,3)[0];
     assert.ok(id==='E095'?['捕食の牙','蜜の水弾'].includes(action):action==='異星の牙',action);
   }
   assert.equal(seen.size,3,id+' all actual variants');
 });
}
test('E133 solo only summoning, escort remains unsummoned',()=>{
 for(const draw of [.01,.9]){
   const f=setup('E133',{draw}),e=f.b.enemies[f.index],count=f.b.enemySpecialState.initialCount;
   e.hp=Math.floor(e.maxHp*.65);
   enemyOpportunity(f,f.index,2);
   assert.equal(f.b.enemies.some(x=>x.redesignSummonEffect==='soldier'),count===1);
 }
});
test('E106 failure permits one surviving pair charge on following round, not two',()=>{
 const f=setup('E106'),e=f.b.enemies[f.index];
 enemyOpportunity(f,f.index,2);const partner=e.redesignSpecialPending.target;
 f.b.enemies[partner].statuses.stun={turns:2};enemyOpportunity(f,f.index,3);
 assert.equal(e.redesignSpecial.finishedRound,3);
 delete f.b.enemies[partner].statuses.stun;
 enemyOpportunity(f,f.index,4);
 assert.equal(e.redesignCharge?.skill.name,'未来穿ち');assert.equal(e.redesignSpecial.fallbackUsed,true);
 enemyOpportunity(f,partner,4);
 assert.equal(f.b.enemies[partner].redesignCharge,undefined);
});

test('E048 follow-up only becomes eligible after actual charge resolution',()=>{
 const f=setup('E048'),e=f.b.enemies[f.index],follow=e.skillProfile.skills.find(sk=>sk.name==='薙ぎ払い斬撃');
 assert.equal(specialSkillAvailable(f.b,f.index,follow),false);
 enemyOpportunity(f,f.index,2);
 assert.equal(e.redesignCharge?.skill.name,'炉喰いの大炎');
 f.b.round=3;f.b.turn=null;f.b.pending=null;f.b.queue=[];
 nextTurn(f.live,f.game,f.b);
 assert.equal(e.redesignSpecial.flameResolved,true);
 assert.equal(specialSkillAvailable(f.b,f.index,follow),true);
});
test('E097 absorption changes only after the HP-sharing action settles; front attacks stay on water',()=>{
 const f=setup('E097'),e=f.b.enemies[f.index];
 assert.deepEqual(e.redesignReflect.absorb,['water']);
 assert.equal(e.skillProfile.skills.find(s=>s.basic).element,'water');
 e.hp=Math.floor(e.maxHp*.5);command(f);
 assert.deepEqual(e.redesignReflect.absorb,['fire']);
 assert.equal(e.skillProfile.skills.find(s=>s.basic).element,'fire');
});
for(const [id,name] of [['E137','終焉の刻'],['E145','無涯の星蝕']]){
 test('first legal rear-gauge opportunity reserves one designated charge '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index];e.hp=1;e.buffs={};
   for(let i=0;i<8&&e.redesignSpecial.phase!==2;i++)command(f);
   assert.equal(e.redesignSpecial.phase,2);
   const mp=e.mp;enemyOpportunity(f,f.index,2);
   assert.equal(e.redesignCharge?.skill.name,name);
   assert.equal(e.mp,mp-e.redesignCharge.skill.mp);
 });
}
test('E050 post-phase finisher gives actual passive defense exposure then physical action consumes',()=>{
 const f=setup('E050'),e=f.b.enemies[f.index];
 e.hp=Math.floor(e.maxHp*.4);command(f);enemyOpportunity(f,f.index,3);
 assert.ok(e.redesignPassiveState?.effects?.K50);
 command(f);
 assert.equal(e.redesignPassiveState.effects.K50,undefined);
});
test('E061 direct primary element recorded on transition and first two magic basics consume memory',()=>{
 const f=setup('E061'),e=f.b.enemies[f.index];
 e.hp=Math.floor(e.maxHp*.5);command(f);
 assert.ok(e.redesignPassiveState?.memoElement);
 assert.equal(e.redesignPassiveState.memoShots,2);
 enemyOpportunity(f,f.index,3);assert.equal(e.redesignPassiveState.memoShots,1);
 enemyOpportunity(f,f.index,3);assert.equal(e.redesignPassiveState.memoShots,0);
});

for(const [id,capped,remaining] of [['E084','深潮の奔流','逆巻く潮'],['E096','開花の奔流','水の花弁']]){
 test('post-phase sequence skips permanently exhausted technique '+id,()=>{
   const f=setup(id),e=f.b.enemies[f.index];e.hp=Math.floor(e.maxHp*e.redesignSpecial.threshold/100);command(f);
   const key=e.skillProfile.skills.find(s=>s.name===capped).id;
   (e.skillUses??={})[key]=2;
   e.redesignSpecial.sequenceCursor=0;
   assert.equal(enemyOpportunity(f,f.index,3)[0],remaining);
   assert.equal(enemyOpportunity(f,f.index,6)[0],remaining);
 });
}
test('old phase-specific stance expires on phase change but unrelated stronger effects stay',()=>{
 const f=setup('E050'),e=f.b.enemies[f.index];e.hp=Math.floor(e.maxHp*.55);
 e.buffs.str=[.1,4];e.buffs.mag=[.4,4];
 assert.equal(enemyOpportunity(f,f.index,2)[0],'決戦の構え');
 assert.equal(e.buffs.str[0],.22);
 e.hp=Math.floor(e.maxHp*.4);command(f);
 assert.equal(e.redesignSpecial.phase,2);
 assert.equal(e.buffs.str?.[0],.1);
 assert.equal(e.buffs.mag?.[0],.4);
});
test('actual K126 dark attacks across two commands break the horn, not on first command',()=>{
 const f=setup('E126'),e=f.b.enemies[f.index];
 assert.ok(e.redesignReflect);
 function dark(){
   const actor=actorForNormal(f,e);
   f.b.allies[actor].imbue='dark';
   const profile=attackProfile(f.live,f.game.party[actor],f.b.allies[actor],e,null,false,()=>1,readCombatFormula(f.b));
   assert.ok(profile.elements.includes('dark'));
   command(f);
 }
 dark();assert.equal(e.redesignSpecial.hornHits,1);assert.ok(e.redesignReflect);
 dark();assert.equal(e.redesignSpecial.hornHits,2);assert.equal(e.redesignReflect,undefined);
 assert.ok(e.redesignPassiveSeen.includes('K126'));
});
