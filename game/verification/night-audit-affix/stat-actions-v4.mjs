// Current native stat-affix action endpoints. Legal V4 equipment rolls with
// synthetic skill access and fixtures; not earned inventory or win-rate proof.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {affixV4Candidates,sampleAffixV4} from '../../js/affix-design-v4.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,computeStats} from '../../js/character.js';
import {createBattle,makeEnemy,setPending,resolvePending,nextTurn,battleStats,fleeRate} from '../../js/battle.js';
import {changeJob} from '../../js/growth.js';
const d=await loadLiveData(),defs=dropRefreshPool(d,1).flatMap(r=>r.defs);
const probes={HP:{kind:'incoming',metric:'remainingHp'},MP:{skill:'V2-warrior-A01',metric:'remainingMp'},STR:{metric:'damage',weapon:'sword'},DEX:{metric:'damage',weapon:'dagger'},MAG:{skill:'V2-black_mage-A07',metric:'damage'},MND:{skill:'V2-white_mage-A01',metric:'heal'},DEF:{kind:'incoming',metric:'taken',dir:-1},RES:{kind:'incoming',metric:'taken',dir:-1,magic:true},SPD:{kind:'speed',metric:'beforeEnemy'},LUK:{kind:'flee',metric:'fled'},CRT:{metric:'damage'},EVA:{kind:'incoming',metric:'hit',dir:-1,evasion:true}};
const slotmap={weapon:'weapon',shield:'offhand',accessory:'accessory1',head:'head',body:'body',arm:'arm',cloak:'cloak'};
function seedFor(i){let x=(i+0x9e3779b9)|0;x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return (x^(x>>>15))>>>0;}
function fixture(id,p,boost){
 const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0],sk=p.skill?d.skills.get(p.skill):null,job=sk?.job??'warrior';
 g.unlockedJobs=d.jobs.map(j=>j.id);g.gold=100000;
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 if(m.job!==job)changeJob(d,g,0,job);
 for(const a of g.party){a.lv=25;a.learned=[];a.skillLevels={};a.loadout={actions:[],passives:[],ultimate:[]};}
 const weaponKind=p.weapon??d.jobsById.get(job).startWeapon;
 const baseWeapon=[...d.equipment.values()].find(e=>e.slot==='weapon'&&e.kind===weaponKind&&e.star===1&&!e.unique);if(baseWeapon)m.equip.weapon=makeGear(g,baseWeapon.id,{rarity:'common'});
 const eligible=defs.filter(e=>affixV4Candidates(e).some(r=>r.id===id));
 const def=eligible.find(e=>e.slot==='weapon'&&e.kind===weaponKind)??eligible.find(e=>e.slot==='accessory')??eligible[0];
 assert.ok(def,id);const v=sampleAffixV4(def,id,'origin',()=>.999),slot=slotmap[def.slot];
 const gear=makeGear(g,def.id,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:boost?{[id]:v}:{},affixOrigins:boost?{[id]:'common'}:{}});
 assert.ok(canEquip(d,m,slot,gear).ok,id+' '+def.id);m.equip[slot]=gear;
 if(sk){m.learned=[sk.id];m.skillLevels[sk.id]=1;m.loadout.actions=[sk.id];}
 for(const a of g.party){a.hp=maxHp(d,a);a.mp=maxMp(d,a);}
 if(p.metric==='heal'){g.party[1].lv=80;g.party[1].hp=1;}
 if(p.kind==='flee'||p.kind==='speed')for(const a of g.party.slice(1))a.hp=0;
 if(p.kind==='incoming'){for(const a of g.party.slice(2))a.hp=0;m.hp=Math.floor(m.hp*.9);}
 return {g,v,def:def.id,slot,sk};
}
function shot(id,p,fx,seed,enemySpeed){
 const g=structuredClone(fx.g),m=g.party[0],beforeHp=m.hp,beforeMp=m.mp,allyHp=g.party[1].hp;
 const e=Object.assign(makeEnemy(d,'slime',{lv:m.lv,dungeonId:'map1_grassland'}),{lv:m.lv,hp:999999,maxHp:999999,def:100,res:100,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],boss:false,statuses:{},statusAffinity:{}});
 Object.assign(e,{str:100,mag:100,spd:enemySpeed,actionCount:1,sureHit:!p.evasion,skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,selector:'lowestHpRatio',weight:1,mp:0,power:1,element:p.magic?'fire':'slash',magic:Boolean(p.magic)}]}});
 const b=createBattle(d,g,{enemies:[e],seed,canFlee:true});
 const stats=battleStats(d,g,b,0),statKey={HP:'hp',MP:'mp',STR:'str',DEX:'dex',MAG:'mag',MND:'mnd',DEF:'def',RES:'res',SPD:'spd',LUK:'luk',CRT:'crit',EVA:'evasion'}[id];
 let blocked=null,rate=null;
 if(p.kind==='speed'){
  nextTurn(d,g,b);
 }else if(p.kind==='incoming'){
  b.round=1;b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];b.turn=null;nextTurn(d,g,b);assert.equal(b.enemyActionClock,1);
 }else{
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
  if(p.kind==='flee')rate=fleeRate(d,g,b,0);
  const command=p.kind==='flee'?{type:'flee'}:fx.sk?{type:'skill',skillId:fx.sk.id,target:p.metric==='heal'?1:0}:{type:'attack',target:0};
  setPending(b,command,{wordId:'fixture'});const r=resolvePending(d,g,b,true);blocked=r.blocked??null;
 }
 return {stat:stats[statKey],blocked,remainingHp:m.hp,remainingMp:m.mp,taken:beforeHp-m.hp,damage:999999-b.enemies[0].hp,heal:g.party[1].hp-allyHp,hit:Number(m.hp<beforeHp),beforeEnemy:Number((b.enemyActionClock??0)===0&&b.turn?.side==='ally'),fled:Number(b.result==='fled'),rate};
}
const samples=Number(process.argv[2]??128);let want=new Set(process.argv.slice(3));
for(const [id,p] of Object.entries(probes)){
 if(want.size&&!want.has(id))continue;
 const a=fixture(id,p,false),b=fixture(id,p,true), enemySpeed=computeStats(d,a.g.party[0]).spd;
 let baseSum=0,newSum=0,boostOnly=0,baseOnly=0,same=0,blocked=0,statBefore=null,statAfter=null,rateBefore=null,rateAfter=null;
 const examples=[];
 for(let n=0;n<samples;n++){const seed=seedFor(n+9201),x=shot(id,p,a,seed,enemySpeed),y=shot(id,p,b,seed,enemySpeed);
  blocked+=Boolean(x.blocked||y.blocked);statBefore=x.stat;statAfter=y.stat;rateBefore=x.rate;rateAfter=y.rate;
  baseSum+=x[p.metric];newSum+=y[p.metric];const delta=(y[p.metric]-x[p.metric])*(p.dir??1);
  if(delta>0)boostOnly++;else if(delta<0)baseOnly++;else same++;
  if(delta&&examples.length<3)examples.push({seed,x,y});
 }
 console.log(JSON.stringify({id,proof:'native-stat-action',metric:p.metric,skill:p.skill??null,def:b.def,slot:b.slot,value:b.v,samples,statBefore,statAfter,baseSum,newSum,boostOnly,baseOnly,same,blocked,rateBefore,rateAfter,examples}));
}
