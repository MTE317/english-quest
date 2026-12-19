import test from "node:test";
import assert from "node:assert/strict";
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readRankJobRulesJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['onmyoji','strategist'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=4;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={onmyoji:'fan',strategist:'fan',white_mage:'staff'}[job];
 if(kind){
  const d=[...data.equipment.values()].find(x=>x.slot==='weapon'&&x.kind===kind&&x.star===star&&!x.unique&&!x.crafted&&canEquip(data,{...m,lv:Math.max(lv,(star-1)*10)},'weapon',{id:x.id}).ok);
  m.equip.weapon=makeGear(g,d.id);m.equip.weapon.enh=enh;
 }
 for(const a of g.party){a.lv=lv;a.hp=maxHp(data,a);a.mp=maxMp(data,a);}
 const enemies=Array.from({length:n},()=>Object.assign(makeEnemy(data,'goblin',{lv:lv}),{skillProfile:null,hp:1e6,maxHp:1e6,def:star===3?100:50,res:star===3?100:50,weak:[],resist:[],types:['beast'],strongWeak:[],immune:[],evasion:0,tactics:null,status:null,magicRate:0},enemy));
 const b=createBattle(data,g,{enemies,seed:1}); b.combatRulesGeneration=generation;b.round=1;
 return {g,m,b,a:b.allies[0],enemies,weapon:m.equip.weapon?.id};
}
function teach(c,id,l=1){
 const s=data.skills.get(id);c.m.learned.push(id);(c.m.skillLevels??={})[id]=l;equipSkill(data,c.m,id);
}
function act(c,id,t=0,seed=7,extra={},i=0,correct=true){
 c.b.turn={side:'ally',i,bleedProcessed:true};c.b.queue=extra.queue??[{side:'ally',i:1}];c.b.rng=seed>>>0;
 setPending(c.b,id?{type:'skill',skillId:id,target:t,...extra}:{type:'attack',target:t},{wordId:'probe'});
 return resolvePending(data,c.g,c.b,correct);
}
function option(c,id){
 return actionOptions(data,c.g,c.b,0).skills.find(x=>x.skill.id===id);
}
test('current onmyoji cure has equivalent menu, target, and reloading preflight',()=>{
 const c=gameFor('onmyoji'); const id='onmyoji_A08';teach(c,id);
 assert.ok(option(c,id).reason);
 c.b.allies[1].statuses.poison={turns:3};
 assert.equal(option(c,id).reason,'');assert.equal(option(c,id).allyTargetReasons[1],'');
 const mp=c.m.mp;assert.ok(act(c,id,2).blocked);assert.equal(c.m.mp,mp);assert.equal(c.b.turn.i,0);
 c.b=JSON.parse(JSON.stringify(c.b));assert.equal(act(c,id,1).blocked,undefined);
 assert.equal(c.b.allies[1].statuses.poison,undefined);assert.ok(c.m.mp<mp);
});
test('full external barrier cannot consume a seal, but replacing own barrier is legal',()=>{
 const c=gameFor('onmyoji'); const id='onmyoji_A03';teach(c,id);c.a.seals=1;
 const shield=Math.floor(maxHp(data,c.g.party[1])*.5);
 c.b.allies[1].masterEffects.other={shield,remaining:2};
 assert.equal(option(c,id).allyTargetReasons[1],'防護が上限に達している');
 const mp=c.m.mp;assert.ok(act(c,id,1).blocked);assert.equal(c.m.mp,mp);assert.equal(c.a.seals,1);
 delete c.b.allies[1].masterEffects.other;c.b.allies[1].masterEffects[id]={shield,remaining:1};
 assert.equal(act(c,id,1).blocked,undefined);assert.equal(c.a.seals,0);
});
test('only queue moves with a possible advance are offered; foe mark validates living target',()=>{
 const c=gameFor('strategist');
 for(const id of ['A03','A07','A08'])teach(c,'strategist_'+id);
 const queue=[{side:'ally',i:4,spd:90},{side:'enemy',i:0,spd:85},{side:'ally',i:2,spd:80},{side:'ally',i:3,spd:20}];
 c.b.queue=structuredClone(queue);
 assert.ok(option(c,'strategist_A03').allyTargetReasons[3]);
 assert.equal(option(c,'strategist_A03').allyTargetReasons[2],'');
 const mp=c.m.mp;assert.ok(act(c,'strategist_A03',3,7,{queue:structuredClone(queue)}).blocked);assert.equal(c.m.mp,mp);
 assert.equal(act(c,'strategist_A03',2,7,{queue:structuredClone(queue)}).blocked,undefined);assert.equal(c.b.queue[0].i,2);
 assert.ok(act(c,'strategist_A07',4,7,{queue:structuredClone(queue)}).blocked);
 assert.equal(act(c,'strategist_A07',3,7,{queue:structuredClone(queue)}).blocked,undefined);assert.equal(c.b.queue[0].i,3);
 assert.ok(act(c,'strategist_A08',1).blocked);
 assert.equal(act(c,'strategist_A08',0).blocked,undefined);
 assert.ok(c.b.allies.every(a=>a.analysisMarks[0].rate===.05));
});
test('generation 0 retains old cure no-op and rank-1 flank numbers',()=>{
 const c=gameFor('onmyoji',12,2,1,null,{},0,0),id='onmyoji_A08';teach(c,id);
 assert.equal(option(c,id).reason,'');
 const mp=c.m.mp;assert.equal(act(c,id,1).blocked,undefined);assert.ok(c.m.mp<mp);
 const d=gameFor('strategist',12,2,1,null,{},0,0);teach(d,'strategist_A04');act(d,'strategist_A04',1,7,{secondaryTarget:0});
 assert.equal(d.b.allies[1].strategistOrder.rate,.10);
});
