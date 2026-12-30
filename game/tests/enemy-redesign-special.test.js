import test from 'node:test';
import assert from 'node:assert/strict';
import {
 applySpecialPlacement,initEnemySpecial,specialBeforeHit,specialOnHpLoss,settleEnemySpecials,
 specialActionChoice,performEnemySpecial,specialRoundStart,specialCanQueue,specialRewardEnemies,
 specialDamageAffinity,classifyEnemyDamage,settleEnemyAbsorption,accumulateEnemyReflection,flushEnemyReflection,
 ensureSpecialAttackPath,specialStealable,cancelEnemySpecialPending,specialBeforeEnemyTurn,specialSkillAvailable,
 specialSkillVariant,specialSkillPerformed,specialCoverFor,endSpecialCover,
} from '../js/enemy-redesign-special.js';
import fs from 'node:fs';
const e=(monsterId,patch={})=>({monsterId,name:monsterId,maxHp:1000,hp:1000,mp:40,maxMp:40,star:9,lv:90,
 str:100,mag:200,def:40,res:50,spd:60,actionCount:3,buffs:{},debuffs:{},statuses:{},...patch});
const battle=(...enemies)=>({round:1,queue:enemies.map((_,i)=>({side:'enemy',i})),enemies});
const advance=(b)=>{b.round++;specialRoundStart(b);};
const doSpecial=(b,i)=>{const s=specialActionChoice(b,i);assert.ok(s);b.enemies[i].mp-=s.mp;assert.equal(performEnemySpecial(b,i,s),true);return s;};
const placement=(id,p,patch)=>{const unit=e(id,patch);assert.equal(applySpecialPlacement(unit,p),true);return unit;};

test('all 33 authored placements have mechanics assignments; scope excludes unrelated enemy',()=>{
 const rows=fs.readFileSync(new URL('../../docs/design/enemy-redesign-20261230/special.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
 assert.equal(rows.length,33);
 for(const row of rows){
   // First five columns have no quotes or delimiters in the source.
   const [id,,,,monsters]=row.split(',');
   const main=monsters.split('／')[0];
   const enemy=e(main);
   assert.equal(applySpecialPlacement(enemy,id),true,id);
   assert.equal(applySpecialPlacement(e('not_'+main),id),false,id);
 }
});

test('HP shared transition does not restore HP or interrupt remaining same-round slots',()=>{
 const unit=placement('map5_foundry_bastion','E050');
 const b=battle(unit);initEnemySpecial(b);
 unit.hp=401;settleEnemySpecials(b);assert.notEqual(unit.redesignSpecial.phase,2);
 unit.hp=400;unit.redesignCharge={round:2};unit.statuses.poison={turns:3};
 settleEnemySpecials(b);assert.equal(unit.redesignSpecial.phase,2);assert.equal(unit.hp,400);
 assert.equal(unit.maxHp,1000);assert.equal(unit.redesignCharge,undefined);assert.deepEqual(unit.statuses.poison,{turns:3});
 assert.equal(b.queue.length,1);
 unit.hp=600;settleEnemySpecials(b);assert.equal(unit.redesignSpecial.phase,2);
});
test('gauge changes before kill effects, blocks remaining logical action and saves exact HP/MP',()=>{
 const unit=placement('map17_arcelion','E132',{maxHp:73833,hp:73833});
 const b=battle(unit);initEnemySpecial(b);assert.equal(unit.maxHp,44299);assert.equal(unit.hp,44299);
 unit.hp=0;unit.mp=12;unit.redesignCharge={round:2};unit.statuses.poison={turns:2};
 assert.deepEqual(specialOnHpLoss(b,0,{actionId:4}),{transition:true});assert.equal(unit.hp,29534);assert.equal(unit.mp,12);
 assert.equal(unit.redesignCharge,undefined);assert.equal(b.queue.length,0);
 assert.equal(specialBeforeHit(b,0,4),false);assert.equal(specialBeforeHit(b,0,5),true);
 const resume=JSON.parse(JSON.stringify(b));assert.equal(specialBeforeHit(resume,0,4),false);
 resume.enemies[0].hp=0;assert.deepEqual(specialOnHpLoss(resume,0,{actionId:5}),{});assert.equal(resume.enemies[0].hp,0);
});
test('split conserves HP/MP/DoT, stable indices, original defeat only when both children die',()=>{
 const u=placement('map10_glichet','E087'),b=battle(u);initEnemySpecial(b);
 u.hp=399;u.mp=11;u.statuses.poison={turns:2,fixedDamage:7};u.buffs.str=[.3,2];
 settleEnemySpecials(b);assert.equal(b.enemies.length,3);assert.equal(u.redesignRetired,true);
 const [a,c]=b.enemies.slice(1);assert.deepEqual([a.hp,c.hp],[200,199]);assert.deepEqual([a.mp,c.mp],[6,5]);
 assert.equal(a.statuses.poison.fixedDamage+c.statuses.poison.fixedDamage,7);
 assert.deepEqual(a.buffs,{});assert.equal(specialCanQueue(a,1),false);assert.equal(specialCanQueue(a,2),true);
 assert.equal(specialStealable(a),false);assert.equal(b.queue.length,0);
 a.hp=0;assert.equal(specialRewardEnemies(b,{mode:'defeats',won:false})[0].hp,1000);
 c.hp=0;assert.equal(specialRewardEnemies(b,{mode:'defeats',won:true}).length,1);
 assert.equal(specialRewardEnemies(b,{mode:'defeats',won:true})[0].hp,0);
 assert.equal(specialRewardEnemies(b,{mode:'basic'}).length,1);settleEnemySpecials(b);assert.equal(b.enemies.length,3);
});
test('split attempt consumed at 1 HP, or initial >=6, or petrifaction suppresses effect',()=>{
 for(const hp of [1,200]){
   const u=placement('map7_molzea','E073'),b=battle(u,...Array.from({length:hp===1?0:5},(_,i)=>e('m'+i)));
   initEnemySpecial(b);u.hp=hp;settleEnemySpecials(b);assert.equal(u.redesignSpecial.splitAttempted,true);
   const count=b.enemies.length;u.hp=300;b.enemies.slice(1).forEach(x=>x.hp=0);settleEnemySpecials(b);assert.equal(b.enemies.length,count);
 }
});
test('summoning uses one slot, no recursive reward, original death removes summon',()=>{
 const u=placement('map5_core_lumegis','E059'),b=battle(u);initEnemySpecial(b);u.hp=600;advance(b);
 u.statuses.silence={turns:1};assert.equal(specialActionChoice(b,0),null);delete u.statuses.silence;
 doSpecial(b,0);const add=b.enemies[1];assert.equal(add.hp,100);assert.equal(specialCanQueue(add,3),false);assert.equal(specialStealable(add),false);
 assert.equal(specialActionChoice(b,0),null);
 advance(b);assert.equal(specialSkillVariant(b,0,{basic:true,targets:1,power:.875}).targets,3);
 specialSkillPerformed(b,0,{basic:true,targets:3});assert.equal(specialSkillVariant(b,0,{basic:true,targets:1,power:.875}).targets,1);
 u.hp=0;settleEnemySpecials(b);assert.equal(add.hp,0);assert.equal(specialRewardEnemies(b).length,1);
});
test('predation reserves one immutable target, interrupt consumes plan, no target replacement',()=>{
 const u=placement('map11_gloria','E095'),friend=e('map11_verdi'),other=e('map11_granne'),b=battle(u,friend,other);
 initEnemySpecial(b);advance(b);doSpecial(b,0);assert.equal(u.redesignSpecialPending.target,1);
 friend.hp=0;settleEnemySpecials(b);assert.equal(u.redesignSpecialPending.target,1);advance(b);doSpecial(b,0);assert.equal(specialActionChoice(b,0),null);
 assert.equal(other.hp,1000);assert.equal(specialRewardEnemies(b).length,3);
});
test('predation successful original victim gives no defeat nor duplicate basic rewards',()=>{
 const u=placement('map11_gloria','E095'),friend=e('map11_verdi'),b=battle(u,friend);
 initEnemySpecial(b);advance(b);doSpecial(b,0);advance(b);doSpecial(b,0);
 assert.equal(friend.redesignRetirementReason,'predation');assert.equal(specialRewardEnemies(b).find(x=>x.monsterId==='map11_verdi').redesignCaptured,true);
 assert.equal(specialRewardEnemies(b,{mode:'basic'}).length,2);assert.equal(specialAttackPower(u),1.3);
});
const specialAttackPower=u=>specialSkillVariant({enemies:[u]},0,{basic:true,power:1,targets:1}).power;
test('fusion merges current HP/MP, preserves source identity, cannot fuse twice',()=>{
 const u=placement('map13_procros','E106'),v=e('map13_retrocros'),b=battle(u,v);
 initEnemySpecial(b);u.hp=500;v.hp=600;u.mp=9;v.mp=7;advance(b);doSpecial(b,0);advance(b);doSpecial(b,0);
 const merged=b.enemies[2];assert.deepEqual([merged.hp,merged.maxHp,merged.mp,merged.maxMp],[1100,2000,16,80]);
 assert.deepEqual(merged.redesignSpecialOriginals,[0,1]);assert.equal(merged.actionCount,3);
 assert.equal(merged.redesignDerived,'fusion');assert.equal(specialActionChoice(b,2),null);assert.equal(specialCanQueue(merged,3),false);
 merged.hp=0;assert.deepEqual(specialRewardEnemies(b).map(e=>[e.monsterId,e.hp]),[['map13_procros',0],['map13_retrocros',0]]);
});
test('F04 revive once and no additional action or repeated same-action damage',()=>{
 const u=placement('map19_galvis','E138',{redesignPassives:[{id:'F04'}]}),b=battle(u);
 initEnemySpecial(b);u.hp=0;assert.deepEqual(specialOnHpLoss(b,0,{actionId:3}),{revived:true});
 assert.equal(u.hp,200);assert.equal(b.queue.length,0);assert.equal(specialBeforeHit(b,0,3),false);
 u.hp=0;assert.deepEqual(specialOnHpLoss(b,0,{actionId:4}),{});assert.equal(u.hp,0);
});
test('reflection replaces resistance, aggregates per action, partial packet remains; safety release persists',()=>{
 const u=placement('map4_den_ryuzan','E047',{redesignPassives:[{id:'G02'}],immune:['thunder']}),b=battle(u);initEnemySpecial(b);
 assert.equal(specialDamageAffinity(u,'thunder',true,0),1);
 const packet=classifyEnemyDamage(u,[{element:'thunder',magic:true,damage:60},{element:'water',magic:true,damage:20}]);
 assert.deepEqual([packet.damage,packet.reflected,packet.absorbed],[20,60,0]);
 accumulateEnemyReflection(b,2,60,7);accumulateEnemyReflection(b,2,40,7);
 let events=[];flushEnemyReflection(b,7,(...x)=>events.push(x));flushEnemyReflection(b,7,(...x)=>events.push(x));
 assert.deepEqual(events,[[2,100]]);
 assert.equal(ensureSpecialAttackPath(b,()=>false),true);assert.equal(specialDamageAffinity(u,'thunder',true,0),0);
});
test('absorption cap is 5% each round, cannot absorb and reflect same component',()=>{
 const u=placement('map4_bounty_kaized','E048',{redesignPassives:[{id:'G01'}]}),b=battle(u);initEnemySpecial(b);
 u.hp=700;assert.equal(classifyEnemyDamage(u,[{element:'fire',magic:false,damage:400}]).absorbed,400);
 assert.equal(settleEnemyAbsorption(b,0,400),50);assert.equal(settleEnemyAbsorption(b,0,400),0);
 advance(b);assert.equal(settleEnemyAbsorption(b,0,80),20);
 u.hp=399;settleEnemySpecials(b);assert.equal(classifyEnemyDamage(u,[{element:'fire',magic:false,damage:400}]).damage,400);
});
test('ordinary class stance uses normal cost and expires before next owner action',()=>{
 const u=e('map9_grit',{skillProfile:{version:2,skills:[{kind:'reflect',reflection:'physical'}]}});
 assert.ok(applySpecialPlacement(u));const b=battle(u);initEnemySpecial(b);
 performEnemySpecial(b,0,{kind:'reflect',reflection:'physical'});
 assert.equal(specialDamageAffinity(u,'none',false,0),1);
 assert.equal(classifyEnemyDamage(u,[{element:'none',magic:false,damage:10}]).reflected,10);
 advance(b);assert.equal(specialDamageAffinity(u,'none',false,0),1);specialBeforeEnemyTurn(b,0);
 assert.equal(specialDamageAffinity(u,'none',false,0),0);
});
test('G04 only R2, blocked never retries; R2 expiry deterministic across save',()=>{
 for(const blocked of [true,false]){
   const u=placement('map19_balzark','E140',{redesignPassives:[{id:'G04'}],statuses:blocked?{bind:{turns:1}}:{}});
   const b=battle(u);initEnemySpecial(b);advance(b);
   assert.equal(!!u.redesignReflect,!blocked);delete u.statuses.bind;
   const restored=JSON.parse(JSON.stringify(b));advance(restored);assert.equal(restored.enemies[0].redesignReflect,undefined);
 }
});

test('K126 horn counts one dark damaging logical action, breaks only after the second action settles',()=>{
 const u=placement('map16_regna','E126',{redesignPassives:[{id:'K126'}],
   immune:['thunder'],resist:['thunder'],weak:['dark'],strongWeak:['thunder']});
 const b=battle(u);initEnemySpecial(b);
 specialOnHpLoss(b,0,{elements:['dark'],actionId:1});
 specialOnHpLoss(b,0,{elements:['dark'],actionId:1});
 settleEnemySpecials(b,{actionId:1});
 assert.equal(u.redesignSpecial.hornHits,1);
 assert.equal(specialDamageAffinity(u,'thunder',true,0),1);
 specialOnHpLoss(b,0,{elements:['dark'],actionId:2});
 assert.equal(u.redesignSpecial.hornHits,2);
 assert.ok(u.redesignReflect,'same action still reflects');
 settleEnemySpecials(b,{actionId:2});
 assert.equal(u.redesignReflect,undefined);
 assert.equal(u.redesignSpecial.reflectionBrokenRound,b.round);
 for(const key of ['immune','resist','weak','strongWeak'])assert.ok(!u[key].includes('thunder'));
 assert.equal(specialSkillAvailable(b,0,{basic:false,name:'連鎖雷'}),false);
 advance(b);assert.equal(specialSkillAvailable(b,0,{basic:false,name:'連鎖雷'}),true);
});
