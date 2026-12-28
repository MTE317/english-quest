// Supplemental current engine action probes. Synthetic legal gear affix values and
// isolated skill/target conditions (not natural earned parties or difficulty).
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {affixV4Candidates,sampleAffixV4} from '../../js/affix-design-v4.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip} from '../../js/character.js';
import {createBattle,makeEnemy,setPending,resolvePending,nextTurn,skillMp,battleStats} from '../../js/battle.js';
import {changeJob} from '../../js/growth.js';
const d=await loadLiveData(), defs=dropRefreshPool(d,1).flatMap(r=>r.defs);
const probes={
 CRIT_DMG:{kind:'attack',metric:'damage'},HIT:{kind:'attack',metric:'hit',evasion:.75},EXTRA_HIT:{kind:'attack',metric:'damage'},
 LIFESTEAL:{kind:'attack',metric:'hpDelta',wounded:true},MP_ON_HIT:{kind:'attack',metric:'mpDelta',depleted:true},
 MP_SAVE:{skill:'V2-black_mage-A07',metric:'mpCost',direction:-1},
 HEAL_POWER:{skill:'V2-white_mage-A01',metric:'targetHeal',healing:true},
 HEAL_RECEIVED:{skill:'V2-white_mage-A01',metric:'targetHeal',healing:true,target:true},
 PARTY_BUFF_POWER:{skill:'V2-bard-A02',metric:'strBuff'},
 SHIELD_POWER:{skill:'V2-summoner-A05',metric:'shield'},
 DOT_POWER:{skill:'V2-thief-A04',metric:'dotTick',dot:true},
 PHYS_CUT:{kind:'incoming',metric:'taken',direction:-1},MAGIC_CUT:{kind:'incoming',metric:'taken',direction:-1,magic:true},
 COUNTER:{kind:'incoming',metric:'damage'},
};
const want=new Set(process.argv.slice(3));const samples=Number(process.argv[2]??128);
function seedFor(n){let x=(n+0x9e3779b9)|0;x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return (x^(x>>>15))>>>0;}
function fixture(id,p,boost){
 const sk=p.skill?d.skills.get(p.skill):null,job=sk?.job??'warrior';
 const g=createNewGame(d,defaultPartySpecs(d));const m=g.party[0];g.unlockedJobs=d.jobs.map(j=>j.id);g.gold=100000;
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 if(m.job!==job)changeJob(d,g,0,job);
 for(const a of g.party){a.lv=35;a.learned=[];a.skillLevels={};a.loadout={actions:[],passives:[],ultimate:[]};}
 const don=p.target?g.party[1]:m;const slotWeapon=p.target?d.jobsById.get(don.job).startWeapon:d.jobsById.get(job).startWeapon;
 const eligible=defs.filter(e=>affixV4Candidates(e).some(r=>r.id===id));
 const slotmap={accessory:'accessory1',shield:'offhand',weapon:'weapon',body:'body',head:'head',arm:'arm',cloak:'cloak'};
 if(!p.target){const def=[...d.equipment.values()].find(e=>e.slot==='weapon'&&e.kind===slotWeapon&&e.star===1&&!e.unique);if(def)m.equip.weapon=makeGear(g,def.id,{rarity:'common'});}
 const def=eligible.find(x=>x.slot==='weapon'&&x.kind===slotWeapon)??eligible.find(e=>e.slot==='accessory')??eligible[0];
 assert.ok(def,id);const val=sampleAffixV4(def,id,'origin',()=>.999);
 const gear=makeGear(g,def.id,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:boost?{[id]:val}:{},affixOrigins:boost?{[id]:'common'}:{}});
 const slot=slotmap[def.slot];assert.ok(canEquip(d,don,slot,gear).ok,id+' '+def.id);don.equip[slot]=gear;
 if(sk){m.learned=[sk.id];m.skillLevels[sk.id]=1;m.loadout.actions=[sk.id];}
 for(const a of g.party){a.hp=maxHp(d,a);a.mp=maxMp(d,a);}
 if(p.wounded)m.hp=1;if(p.depleted)m.mp=0;
 if(p.healing){g.party[1].lv=80;g.party[1].hp=1;} // prevent full-HP clipping in both arms
 if(p.kind==='incoming')for(const a of g.party.slice(1))a.hp=0;
 return {g,val,def:def.id,slot,sk};
}
function shot(id,p,fx,seed){
 const g=structuredClone(fx.g),m=g.party[0],startHp=m.hp,startMp=m.mp,targetHp=g.party[1].hp;
 const e=Object.assign(makeEnemy(d,'slime',{lv:10,dungeonId:'map1_grassland'}),{hp:999999,maxHp:999999,def:100,res:100,evasion:p.evasion??0,weak:[],resist:[],immune:[],strongWeak:[],types:['beast'],boss:false,statuses:{},statusAffinity:{poison:'〇'},statusHits:{},controlGuardUntil:0});
 const b=createBattle(d,g,{enemies:[e],seed});b.round=1;
 let blocked=null,paidQuote=null,dotTick=null,potency=null;
 if(p.kind==='incoming'){
   Object.assign(e,{str:150,mag:150,actionCount:1,sureHit:true,skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:p.magic?'fire':'slash',magic:Boolean(p.magic)}]}});
   b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];b.turn=null;
   nextTurn(d,g,b);
 }else{
   b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
   if(fx.sk)paidQuote=skillMp(d,m,fx.sk,{battle:b,actor:0});
   const target=p.healing?1:0;
   setPending(b,fx.sk?{type:'skill',skillId:fx.sk.id,target,targets:[target]}:{type:'attack',target:0},{wordId:'fixture'});
   const r=resolvePending(d,g,b,true);blocked=r.blocked??null;
   if(p.dot&&b.enemies[0].statuses.poison){potency=b.enemies[0].statuses.poison.potency;const before=b.enemies[0].hp;
    b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];b.turn=null;
    Object.assign(e,{str:1,mag:1,skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:'slash',magic:false}]}});
    nextTurn(d,g,b);dotTick=before-b.enemies[0].hp;
   }
 }
 const states=b.allies[1].masterEffects??{}, effect=states[fx.sk?.id]??{};
 return {blocked,hit:Number(999999-b.enemies[0].hp>0),damage:999999-b.enemies[0].hp,hpDelta:m.hp-startHp,taken:startHp-m.hp,mpDelta:m.mp-startMp,mpCost:startMp-m.mp,paidQuote,
 targetHeal:g.party[1].hp-targetHp,strBuff:effect.values?.str??0,shield:effect.shield??0,dotTick,potency};
}
for(const [id,p] of Object.entries(probes)){
 if(want.size&&!want.has(id))continue;
 const base=fixture(id,p,false),change=fixture(id,p,true);let improved=0,worse=0,same=0,missing=0,blocked=0,baseSum=0,newSum=0,examples=[];
 for(let i=0;i<samples;i++){const seed=seedFor(i+3501),a=shot(id,p,base,seed),b=shot(id,p,change,seed);
  if(a.blocked||b.blocked){blocked++;if(examples.length<3)examples.push({seed,a,b});continue;}
  if(a[p.metric]==null||b[p.metric]==null){missing++;continue;}
  const x=a[p.metric],y=b[p.metric];baseSum+=x;newSum+=y;
  const delta=(y-x)*(p.direction??1);if(delta>0)improved++;else if(delta<0)worse++;else same++;
  if(delta&&examples.length<4)examples.push({seed,a,b});
 }
 console.log(JSON.stringify({id,metric:p.metric,skill:p.skill??null,legalFixture:change.def,value:change.val,slot:change.slot,samples,improved,worse,same,missing,blocked,baseSum,newSum,examples}));
}
