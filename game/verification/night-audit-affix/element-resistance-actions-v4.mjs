// Current native action fixtures for previously profile/reader-only coverage.
// Legal V4 specimen rolls, synthetic enemy actions and affinity conditions.
// Does not modify live data or represent a natural campaign.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {affixV4Candidates,sampleAffixV4} from '../../js/affix-design-v4.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,canEquip,maxHp,maxMp} from '../../js/character.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,attackProfile} from '../../js/battle.js';
const d=await loadLiveData(),defs=dropRefreshPool(d,1).flatMap(x=>x.defs);
const samples=Number(process.argv[2]??128), requested=process.argv[3]??'all';
const slots={weapon:'weapon',shield:'offhand',accessory:'accessory1',head:'head',body:'body',arm:'arm',cloak:'cloak'};
function seedFor(i){let x=(i+0x9e3779b9)|0;x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return (x^(x>>>15))>>>0;}
function fixture(id,boost,weaponKind=null){
 const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
 for(const a of g.party){a.lv=35;a.learned=[];a.skillLevels={};a.loadout={actions:[],passives:[],ultimate:[]};}
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 const weapon=[...d.equipment.values()].find(e=>e.slot==='weapon'&&e.kind==='sword'&&e.star===1&&!e.unique);m.equip.weapon=makeGear(g,weapon.id,{rarity:'common'});
 const eligible=defs.filter(x=>affixV4Candidates(x).some(r=>r.id===id));
 const def=weaponKind?eligible.find(e=>e.slot==='weapon'&&e.kind===weaponKind):eligible.find(e=>e.slot==='accessory')??eligible.find(e=>e.slot==='head')??eligible[0];
 assert.ok(def,id);const val=sampleAffixV4(def,id,'origin',()=>.999);
 const gear=makeGear(g,def.id,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:boost?{[id]:val}:{},affixOrigins:boost?{[id]:'common'}:{}});
 const slot=slots[def.slot];assert.ok(canEquip(d,m,slot,gear).ok,id+' '+def.id);m.equip[slot]=gear;
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 for(const a of g.party.slice(1))a.hp=0;
 return {g,def:def.id,val,slot};
}
function enemy(affinity={}){
 return Object.assign(makeEnemy(d,'slime',{lv:10,dungeonId:'map1_grassland'}),{hp:999999,maxHp:999999,def:100,res:100,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],types:['beast'],boss:false,statuses:{},statusAffinity:{},statusHits:{},controlGuardUntil:0,...affinity});
}
function incoming(fx,el,status,seed){
 const g=structuredClone(fx.g),m=g.party[0];g.party[1].hp=maxHp(d,g.party[1]);m.hp=Math.floor(m.hp*.9);const before=m.hp,e=enemy(),magic=!['slash','pierce','blunt'].includes(el);
 Object.assign(e,{str:100,mag:100,actionCount:1,sureHit:true,skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,selector:'lowestHpRatio',weight:1,mp:0,power:1,element:el,magic,ailments:status?[{id:status,rate:.75,turns:3}]:[]}]}});
 const b=createBattle(d,g,{enemies:[e],seed});b.round=1;b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];b.turn=null;
 nextTurn(d,g,b);assert.equal(b.enemyActionClock,1,'fixture must observe immediately after a single enemy action');
 return {damage:before-m.hp,status:Boolean(b.allies[0].statuses[status]),alive:m.hp>0};
}
function outgoing(fx,el,kind,seed){
 const g=structuredClone(fx.g),m=g.party[0],e=enemy(kind==='weak'?{strongWeak:[el]}:kind==='immune'?{immune:[el]}:{});
 const b=createBattle(d,g,{enemies:[e],seed});b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
 const share=attackProfile(d,m,b.allies[0],e,null).elementShares.get(el)??0;
 setPending(b,{type:'attack',target:0},{wordId:'fixture'});const r=resolvePending(d,g,b,true);
 return {damage:999999-b.enemies[0].hp,share,blocked:r.blocked??null};
}
if(requested!=='status')for(const id of Object.keys(design.targets).filter(k=>k.startsWith('ELEM_RES:'))){
 const el=id.split(':')[1],a=fixture(id,false),b=fixture(id,true);let same=0,improve=0,worse=0,baseDamage=0,newDamage=0,unrelatedMismatch=0,dead=0;
 const other=el==='slash'?'pierce':'slash';
 for(let i=0;i<samples;i++){const seed=seedFor(i+5481),x=incoming(a,el,null,seed),y=incoming(b,el,null,seed);baseDamage+=x.damage;newDamage+=y.damage;if(y.damage<x.damage)improve++;else if(y.damage>x.damage)worse++;else same++;dead+=!x.alive||!y.alive;
 unrelatedMismatch+=incoming(a,other,null,seed).damage!==incoming(b,other,null,seed).damage;}
 console.log(JSON.stringify({id,proof:'incoming-element-damage',equipment:b.def,value:b.val,samples,baseDamage,newDamage,improve,worse,same,unrelatedMismatch,dead}));
}
if(requested!=='status')for(const id of Object.keys(design.targets).filter(k=>k.startsWith('ELEMENT:')))for(const weapon of ['sword','greatsword']){
 const el=id.split(':')[1],a=fixture(id,false,weapon),b=fixture(id,true,weapon),counts={};
 for(const kind of ['weak','neutral','immune']){let baseDamage=0,newDamage=0,improved=0,worse=0,share=null,blocked=0;
 for(let i=0;i<samples;i++){const seed=seedFor(i+1181),x=outgoing(a,el,kind,seed),y=outgoing(b,el,kind,seed);baseDamage+=x.damage;newDamage+=y.damage;improved+=y.damage>x.damage;worse+=y.damage<x.damage;share=y.share;blocked+=Boolean(x.blocked||y.blocked);}
 counts[kind]={baseDamage,newDamage,improved,worse,share,blocked};}
 console.log(JSON.stringify({id,proof:'outgoing-element-action',weapon,equipment:b.def,value:b.val,samples,counts}));
}
if(requested!=='element')for(const [group,statuses] of Object.entries(design.statusGroups)){
 const id='STATUS_RES:'+group, a=fixture(id,false),b=fixture(id,true),allA=fixture('ALL_STATUS_RES',false),allB=fixture('ALL_STATUS_RES',true);
 for(const st of statuses){
 let before=0,after=0,baseOnly=0,boostOnly=0,globalBefore=0,globalAfter=0,wrongBefore=0,wrongAfter=0,dead=0;
 const other=Object.entries(design.statusGroups).find(([g])=>g!==group)[1][0];
 for(let i=0;i<samples;i++){const seed=seedFor(i+8811),x=incoming(a,'slash',st,seed),y=incoming(b,'slash',st,seed);before+=x.status;after+=y.status;baseOnly+=x.status&&!y.status;boostOnly+=!x.status&&y.status;dead+=!x.alive||!y.alive;globalBefore+=incoming(allA,'slash',st,seed).status;globalAfter+=incoming(allB,'slash',st,seed).status;wrongBefore+=incoming(a,'slash',other,seed).status;wrongAfter+=incoming(b,'slash',other,seed).status;}
 console.log(JSON.stringify({id,status:st,proof:'incoming-status-action',equipment:b.def,value:b.val,globalValue:allB.val,samples,before,after,baseOnly,boostOnly,globalBefore,globalAfter,unrelatedStatus:other,wrongBefore,wrongAfter,dead}));
 }
}
