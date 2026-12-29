// Matched actual authored stun proc to cover low-rank probability breakpoint.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp} from '../../js/character.js';
import {changeJob,learnSkill,equipSkill,upgradeSkill} from '../../js/growth.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../../js/battle.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true}),id='V2-machinist-P02',attack='V2-machinist-A05';
function run(rank,seed){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
 g.unlockedJobs=d.jobs.map(x=>x.id);m.equip={};m.loadout={actions:[],passives:[],ultimate:[]};
 m.lv=35;m.ap=100000;changeJob(d,g,0,'machinist');learnSkill(d,m,attack);equipSkill(d,m,attack);
 if(rank){learnSkill(d,m,id);for(let i=1;i<rank;i++)upgradeSkill(d,m,id);equipSkill(d,m,id);}
 m.equip.weapon=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,'weapon_hammer_1h_s1',0);
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 const b=createBattle(d,g,{enemies:[{...makeEnemy(d,'goblin',{lv:1}),hp:1e7,maxHp:1e7,evasion:0,statusAffinity:{stun:'〇'},boss:false}],seed});
 b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};setPending(b,{type:'skill',skillId:attack,target:0},{answerIndex:0});
 assert.ok(!resolvePending(d,g,b,true).blocked);
 return !!b.enemies[0].statuses.stun;
}
const seeds=Array.from({length:128},(_,i)=>41+i*710713),base=seeds.map(seed=>run(0,seed));
for(let level=1;level<=5;level++){
 const on=seeds.map(seed=>run(level,seed));
 assert.ok(on.some((x,i)=>x&&!base[i]));
 console.log(JSON.stringify({id,level,baseline:base.filter(Boolean).length,withPassive:on.filter(Boolean).length,proof:'matched actual authored stun chance (128 independent seeds)',conditions:{base,with:on,seeds}}));
}
