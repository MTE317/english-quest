import assert from 'node:assert/strict';
import { loadAuditData } from './audit-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs, changeJob, equipSkill, learnBlock, learnSkill, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, createBattle, finishBattle, makeEnemy, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { normalizeGame } from '../../js/game-state.js';
import { rngFor } from '../../../sim/balance.mjs';

const data=loadAuditData();
const jobs=['hero','demon_lord','sword_saint','sage','saint','overlord'];
const weapons=['sword','tome','katana','tome','staff','axe'];
const gear= (game,m,slot,kind,enh)=>{
 const d=[...data.equipment.values()].find(g=>g.slot===(slot.startsWith('accessory')?'accessory':slot)&&g.star===6&&!g.unique&&!g.crafted&&(!kind||g.kind===kind)&&canEquip(data,m,slot,g).ok);
 assert.ok(d,`${m.job}/${slot}/${kind}`);return makeGear(game,d.id,{enh});
};
function party(gauges){
 const game=createNewGame(data,defaultPartySpecs(data));game.gold=500000;game.facilities.temple=7;
 assert.ok(jobs.every(job=>!availableJobs(data,game).some(x=>x.id===job)));
 // QA fixture only; no natural Legendary unlock is asserted.
 game.unlockedJobs=[...jobs];
 for(const [i,job]of jobs.entries()){
  changeJob(data,game,i,job);const m=game.party[i];
  m.lv=39;m.ap=1500;
  const roster=[...data.skills.values()].filter(s=>s.job===job);
  const learn=s=>{
   for(const req of s.effect.prerequisites??[]){
    const parent=data.skills.get(req.id);learn(parent);
    while((m.skillLevels?.[parent.id]??1)<req.level)upgradeSkill(data,m,parent.id);
   }
   if(!m.learned.includes(s.id)){assert.equal(learnBlock(data,m,s),'',s.id);learnSkill(data,m,s.id);}
  };
  for(const s of roster.filter(s=>!s.isFinal))learn(s);
  const ultimate=roster.find(s=>s.isFinal);learn(ultimate);equipSkill(data,m,ultimate.id);
  m.equip.weapon=gear(game,m,'weapon',weapons[i],6);
  m.equip.offhand=null;
  for(const slot of ['body','head','arm','cloak','accessory1','accessory2']){
   m.equip[slot]=gear(game,m,slot,null,4);
  }
  for(const s of roster.filter(s=>['A01','A02','A03','A05','P01','P02','P03'].some(id=>s.id.endsWith('_'+id)))){
   equipSkill(data,m,s.id);
   while(!upgradeSkillBlock(data,m,s)&&(m.skillLevels?.[s.id]??1)<3)upgradeSkill(data,m,s.id);
  }
  m.ultimateGauge=gauges;
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 return normalizeGame(data,game);
}
const pressure=[
 ['map5_null_rheza','map5_null_eyris','map5_null_lyssa','map5_null_zenrak','map5_null_orthez'],
 ['map5_null_rheza','map5_null_eyris','map5_null_lyssa','map5_null_zenrak','map5_null_orthez','map5_null_lyssa','map5_null_rheza','map5_null_orthez'],
 ['map5_null_azravel'],
];
const route=[
 ['map4_ridge_olarn'],
 ['map5_null_rheza','map5_null_eyris'],
 ['map5_null_azravel'],
];
const routes={route,pressure};
const elem=(choices,e)=>choices.find(x=>e.weak?.includes(x))??choices.find(x=>!e.resist?.includes(x)&&!e.immune?.includes(x))??choices[0];
function pick(game,b,options,permit){
 const i=b.turn.i,m=game.party[i];
 const living=b.enemies.flatMap((e,t)=>e.hp>0&&!e.statuses?.petrify?[{e,t}]:[]).sort((a,z)=>a.e.hp-z.e.hp);
 if(!living.length)return {type:'attack',target:0};
 const {e,t}=living[0], own=m.job, a=options.ultimate;
 const hurt=game.party.flatMap((x,k)=>x.hp>0&&!b.allies[k].statuses?.petrify&&!b.allies[k].statuses?.curse
  ?[{k,ratio:x.hp/maxHp(data,x)}]:[]).sort((x,y)=>x.ratio-y.ratio);
 const heal=options.skills.filter(x=>!x.reason&&['heal','heal_all'].includes(x.skill.kind));
 const down=game.party.some((m,t)=>m.hp<=0&&!b.allies[t].statuses?.petrify);
 if(permit&&!a?.reason&&a
    &&(own==='saint'?(down||hurt.filter(x=>x.ratio<.55).length>=2):living.length>=2||e.hp>1200)){
  return {type:'skill',skillId:a.skill.id,target:t,element:elem(a.elements,e)};
 }
 if(hurt.filter(x=>x.ratio<.55).length>=2){
  const s=heal.find(x=>x.skill.kind==='heal_all');if(s)return {type:'skill',skillId:s.skill.id,target:hurt[0].k};
 }
 if(hurt[0]?.ratio<.55&&heal.length)return {type:'skill',skillId:heal[0].skill.id,target:hurt[0].k};
 if((m.mp/maxMp(data,m)>.34||living.length===1)&&e.hp>300){
  const preferred={hero:'A01',demon_lord:'A01',sword_saint:'A03',sage:'A01',saint:'A03',overlord:'A01'}[own];
  const s=options.skills.find(x=>x.skill.id===own+'_'+preferred&&!x.reason);
  if(s)return {type:'skill',skillId:s.skill.id,target:t,element:elem(s.elements,e)};
 }
 return {type:'attack',target:t};
}
function run(scenario,initialGauge,accuracy,seed,permit){
 let game=party(initialGauge);
 const rng=rngFor(seed^0x4a563acb),calls=Array(6).fill(0),ready=Array(6).fill(null),first=Array(6).fill(null);
 const report={scenario,initialGauge,accuracy,seed,permit,bouts:[],calls,ready,first};
 let prompts=0;
 for(const [wave,ids] of routes[scenario].entries()){
  const enemies=ids.map(id=>makeEnemy(data,id,{lv:39}));
  let b=createBattle(data,game,{enemies,seed:seed+wave*1019}),q=0,blocked=0;
  const carried=game.party.map(m=>m.ultimateGauge);
  while(nextTurn(data,game,b)){
   if(!prepareQuizAction(data,game,b))continue;
   if(q>=240)break;
   const i=b.turn.i,opts=actionOptions(data,game,b,i);
   if(opts.ultimate&&!opts.ultimate.reason&&ready[i]===null)ready[i]=prompts+1;
   const correct=rng()<accuracy,act=pick(game,b,opts,permit);
   prompts++;q++;
   setPending(b,act,{wordId:'audit'});
   // Verify a JSON round-trip on the first prompt of every encounter.
   if(q===1)b=JSON.parse(JSON.stringify(b));
   const resolution=resolvePending(data,game,b,correct);
   if(resolution.blocked){blocked++;continue;}
   if(act.skillId===opts.ultimate?.skill.id&&game.party[i].ultimateGauge===0){
    calls[i]++;first[i]??=prompts;
   }
  }
  const gauges=game.party.map(m=>m.ultimateGauge);
  const result=b.result??'timeout',survivors=game.party.filter(m=>m.hp>0).length;
  assert.equal(blocked,0,'fixed policy selected a blocked action');
  report.bouts.push({wave,result,q,survivors,carried,gauges});
  finishBattle(data,game,b);
  game=normalizeGame(data,JSON.parse(JSON.stringify(game)));
  assert.deepEqual(game.party.map(m=>m.ultimateGauge),gauges,'persist gauges between encounters');
  if(result!=='win')break;
 }
 return report;
}
const samples=[];
for(const scenario of Object.keys(routes))for(const initialGauge of [0,60,100])for(const accuracy of [.7,.95])for(const seed of [19,71,173,239])
 for(const permit of [false,true])samples.push(run(scenario,initialGauge,accuracy,seed,permit));
console.log(JSON.stringify({jobs,routes,samples},null,2));
