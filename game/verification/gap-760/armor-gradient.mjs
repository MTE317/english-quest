// Controlled scratch probe, not a gameplay module. Reproduce with GAP_ARGS='{"salt":88491}'.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles,spec} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {battleMaxHp,collectBattleHits,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {gearDef,canEquip,maxHp,maxMp,computeStats} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const live=await loadLiveData(),data=liveStats(live),rules=activeWorldEnemyCombatRules(live);

import {defaultPartySpecs} from '../../js/game-state.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const arg=JSON.parse(process.env.GAP_ARGS??'{"salt":88491}');
const stars=arg.stars??[1,2,3,4,5,6,7], rates=arg.rates??[65,80,95], arms=arg.arms??['base'], pols=arg.pols??['normal','standard'], forms=arg.forms??4, repeat=arg.repeat??1, salt=arg.salt??7601;
const cache=new Map();
function fixtureFor(star,gearStar, rarity=0, enh=0) {
 const k=[star,gearStar,rarity,enh].join(':');if(cache.has(k))return cache.get(k);
 const p=profiles.find(p=>p.star===star&&p.stage===1),lv=Math.max(1,(star-1)*10+1);
 const g=fixture(data,{...p,lv,offset:gearStar-star,rarities:[[rarity,100]],enh:[enh],useful:0},{supplies:'starter-budget'}).game;
 assert.deepEqual(g.party.map(m=>m.job),spec.jobs);
 for(const m of g.party)for(const [slot,item] of Object.entries(m.equip))if(item) assert(canEquip(data,m,slot,item).ok);
 cache.set(k,g);return g;
}
function setup(star,gearStar,part='all',rarity=0,enh=0) {
 const alt=fixtureFor(star,gearStar,rarity,enh),g=structuredClone(fixtureFor(star,part==='all'?gearStar:Math.max(1,star-2),rarity,enh));
 const use=part==='armor'?['body','head','arm','offhand']:part==='weapon'?['weapon']:[];
 for(const [i,m] of g.party.entries()){
  for(const slot of use)m.equip[slot]=structuredClone(alt.party[i].equip[slot]);
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  assert(equipmentWeight(data,m).ok);
  for(const [slot,it] of Object.entries(m.equip))if(it)assert(canEquip(data,m,slot,it).ok);
 }
 return g;
}
function enemySet(node,f,role,arm){
 const foes=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
 if(arm.startsWith('speed')&&role==='normal'){const fast=foes.reduce((a,b)=>a.spd>=b.spd?a:b);fast.spd=Math.round(fast.spd*Number(arm.slice(5)));}
 if(arm==='power1.25'){for(const e of foes){e.str=Math.round(e.str*1.25);e.mag=Math.round(e.mag*1.25);}}
 return foes;
}
function attackProbe(g,node,f,seed,k,enemyIndex,guard,isolate){
 const b=createBattle(data,g,{enemies:enemySet(node,f,"unused",k),seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
 b.round=2;
 const enemy=b.enemies[enemyIndex];
 function queue(side,i){return {side,i,action:0};}
 if(guard){
  b.queue=g.party.map((_,i)=>queue('ally',i));
  for(let i=0;i<6;i++){
   if(!nextTurn(data,g,b)||!prepareQuizAction(data,g,b))throw Error('guard probe: no clean turn');
   setPending(b,{type:'redesignGuard'},{wordId:'eq760-probe'});
   if(resolvePending(data,g,b,true)?.blocked)throw Error('guard probe: blocked');
  }
 }
 b.queue=[queue('enemy',enemyIndex),...g.party.map((_,i)=>queue('ally',i))];
 const actual=enemy.skillProfile.skills.find(skill=>skill.id===isolate.id);
 const selected={...actual,when:{},priority:99};
 if(selected.kind==='charge'){
  enemy.redesignCharge={round:b.round,targets:g.party.map((_,i)=>i),skill:selected};
  b.queue=[];
 }else enemy.skillProfile={...enemy.skillProfile,skills:[selected]};
 const hp=g.party.map((_,i)=>battleMaxHp(data,g,b,i));let action=null;
 const hits=collectBattleHits(b,()=>nextTurn(data,g,b,{onEnemyAction:(i,n)=>{if(i===enemyIndex)action=n;}}));
 const results=new Map();
 for(const h of hits){
  if(h.source?.side!=='enemy'||h.source.i!==enemyIndex||!h.source.direct||h.target.side!=='ally')continue;
  const slot=h.target.i;
  const previous=results.get(slot)??{slot,magic:h.source.magic,damage:0};
  previous.damage+=h.damage;
  results.set(slot,previous);
 }
 return [...results.values()].map(h=>({...h,hp:hp[h.slot],damagePct:100*h.damage/hp[h.slot],ko:g.party[h.slot].hp===0}));
}

const addArmor=(g,rank,now,flat)=>{
 const per=flat*Math.max(0,rank-Math.max(1,now-2));
 for(const m of g.party)for(const slot of ['body','head','arm','offhand']){
  const gear=m.equip[slot];if(!gear)continue;
  const old=computeStats(data,m);
  gear.affixes={...gear.affixes,DEF:(gear.affixes.DEF??0)+per,RES:(gear.affixes.RES??0)+per};
  const next=computeStats(data,m);
  if(per>0)assert(next.def>old.def&&next.res>old.res,'probe points must reach native stats');
 }
 return g;
};
const agg={};
for(const star of [3,5]){
 const base=setup(star,star-2,'armor'), upgrade=setup(star,star-1,'armor'), same=setup(star,star,'armor');
 for(const field of ['def','res']){
  let detail=base.party.map((m,i)=>{
   let a=computeStats(data,m),b=computeStats(data,upgrade.party[i]),c=computeStats(data,same.party[i]);
   const x=(a[field]+100)*a.hp,y=(b[field]+100)*b.hp,z=(c[field]+100)*c.hp;
   return [m.job,a[field],b[field],c[field],+(y/x).toFixed(3),+(z/x).toFixed(3),+((x/.75)/b.hp-100-b[field]).toFixed(1)];
  });
  console.log(JSON.stringify({bracket:{star,field,detail}}));
 }
 for(const node of data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star)){
  const cases=formations(data,node,1,salt);
  for(const [role,fs] of Object.entries(cases))if(['normal','boss'].includes(role))for(const [j,f] of fs.entries()){
   const seed=seedFor('armor-gradient-holdout',salt,star,node.id,role,j);
   for(const [slot,e] of enemySet(node,f,role,'base').entries()){
    const options=[false,true].map(magic=>(e.skillProfile?.skills??[]).filter(s=>['attack','charge'].includes(s.kind)&&Boolean(s.magic)===magic).sort((a,z)=>z.weight-a.weight||z.power-a.power)[0]).filter(Boolean);
    for(const option of options)for(const gap of [0,1,2])for(const flat of [0,12,24]){
     const g=addArmor(setup(star,star-gap,'armor'),star-gap,star,flat);
     const hits=attackProbe(g,node,f,seed,'base',slot,false,option);
     const key=[star,role,gap,flat,option.magic?'magic':'physical'].join(':');
     const bucket=agg[key]??={n:0,ko:0,dam:[]};
     for(const k of hits){bucket.n++;bucket.ko+=+k.ko;bucket.dam.push(k.damagePct);}
    }
   }
  }
 }
}
const out=Object.fromEntries(Object.entries(agg).map(([k,b])=>{const a=b.dam.sort((a,z)=>a-z);return [k,[b.n,b.ko,+a[Math.round(.5*(a.length-1))]?.toFixed(1),+a[Math.round(.9*(a.length-1))]?.toFixed(1),+a.at(-1)?.toFixed(1)]];}));
console.log(JSON.stringify({candidate:'agg',out}));
