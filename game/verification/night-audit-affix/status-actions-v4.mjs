// Current native-engine affix action audit. Isolated ready-to-act synthetic fixtures;
// not earned inventories or combat balance estimates. No gameplay data changes.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {affixV4Candidates,sampleAffixV4} from '../../js/affix-design-v4.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef,makeGear,maxHp,maxMp,canEquip} from '../../js/character.js';
import {changeJob} from '../../js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../../js/battle.js';
const data=await loadLiveData();
const defs=dropRefreshPool(data,1).flatMap(r=>r.defs);
const authored={poison:'V2-thief-A04',toxic:'V2-witch-A06',burn:'V2-black_mage-A07',bleed:'V2-warrior-A05',
 sleep:'V2-thief-A06',paralysis:'V2-black_mage-A06',freeze:'V2-black_mage-A08',stun:'V2-knight-A03',
 bind:'V2-thief-A05',fear:'V2-dark_knight-A03',silence:'V2-shrine_maiden-A08',seal:'V2-monk-A07',
 blind:'V2-witch-A03',confusion:'V2-jester-A05',charm:'V2-dancer-A03',taunt:'V2-knight-A06',
 curse:'V2-necromancer-A07',weaken:'V2-onmyoji-A10'};
function randomSeed(n){let x=(n+0x9e3779b9)|0; x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return (x^(x>>>15))>>>0;}
function fixture(id,skill,boosted){
 const game=createNewGame(data,defaultPartySpecs(data)),m=game.party[0];
 game.unlockedJobs=data.jobs.map(j=>j.id);game.gold=100000;
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 if(m.job!==skill.job)changeJob(data,game,0,skill.job);m.lv=35;
 for(const who of game.party){who.learned=[];who.skillLevels={};who.loadout={actions:[],passives:[],ultimate:[]};}
 m.learned=[skill.id];m.skillLevels[skill.id]=1;m.loadout.actions=[skill.id];
 const weapon=skill.effect?.weapons?.[0]??data.jobsById.get(skill.job).startWeapon;
 const weaponDef=[...data.equipment.values()].find(e=>e.slot==='weapon'&&e.kind===weapon&&e.star===1&&!e.unique);
 if(weaponDef)m.equip.weapon=makeGear(game,weaponDef.id,{rarity:'common'});
 const eligible=defs.filter(def=>affixV4Candidates(def).some(row=>row.id===id));
 const def=eligible.find(e=>e.slot==='weapon'&&e.kind===weapon)??eligible.find(e=>e.slot==='accessory')??eligible.find(e=>e.slot==='weapon');
 assert.ok(def,id);
 const slot=def.slot==='accessory'?'accessory1':'weapon';
 const value=sampleAffixV4(def,id,'origin',()=>.999);
 const opts={rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:boosted?{[id]:value}:{},affixOrigins:boosted?{[id]:'common'}:{}};
 const item=makeGear(game,def.id,opts);assert.ok(canEquip(data,m,slot,item).ok,JSON.stringify({id,slot,def:def.id,check:canEquip(data,m,slot,item)}));m.equip[slot]=item;
 if(skill.effect?.offhand_types?.length&&!m.equip.offhand){const d=[...data.equipment.values()].find(e=>e.slot==='shield'&&skill.effect.offhand_types.includes(e.kind)&&e.star===1);if(d)m.equip.offhand=makeGear(game,d.id);}
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 return {game,value,def:def.id,slot};
}
function shot(fx,skill,status,seed,affinity='〇',kind='skill',correct=true){
 const g=structuredClone(fx.game);
 const e=Object.assign(makeEnemy(data,'slime',{lv:10,dungeonId:'map1_grassland'}),{hp:999999,maxHp:999999,def:100,res:100,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],boss:false,statusAffinity:{[status]:affinity},statuses:{},statusHits:{},controlGuardUntil:0});
 const b=createBattle(data,g,{enemies:[e],seed});b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
 setPending(b,kind==='skill'?{type:'skill',skillId:skill.id,target:0,targets:[0]}:{type:'attack',target:0},{wordId:'fixture'});
 const result=resolvePending(data,g,b,correct);
 const state=b.enemies[0];return {blocked:result.blocked??null,landed:Boolean(state.statuses[status]),damage:999999-state.hp,mp:g.party[0].mp,turns:state.statuses[status]?.turns??null,potency:state.statuses[status]?.potency??null};
}
const samples=Number(process.argv[2]??256), mode=process.argv[3]??'all';
for(const [status,skillId] of Object.entries(authored)){
 const id='STATUS_RATE:'+status,skill=data.skills.get(skillId);
 if(mode==='proc')continue;
 const baseline=fixture(id,skill,false),changed=fixture(id,skill,true);
 const a={landed:0,blocked:0,changedOnly:0,baseOnly:0,damagePositive:0},b={landed:0,blocked:0,damagePositive:0};
 const pairExamples=[];
 for(let i=0;i<samples;i++){const seed=randomSeed(i+1103); const before=shot(baseline,skill,status,seed,'△'),after=shot(changed,skill,status,seed,'△'); a.landed+=before.landed;b.landed+=after.landed;a.blocked+=Boolean(before.blocked);b.blocked+=Boolean(after.blocked);a.damagePositive+=before.damage>0;b.damagePositive+=after.damage>0;a.changedOnly+=!before.landed&&after.landed;a.baseOnly+=before.landed&&!after.landed;if(before.landed!==after.landed&&pairExamples.length<3)pairExamples.push({seed,before,after});}
 console.log(JSON.stringify({id,skill:skill.id,proof:'authored-skill-v4-legal-value-pairs',affinity:'△ fixture',equipment:changed.def,slot:changed.slot,value:changed.value,samples,before:a,after:b,examples:pairExamples}));
}
if(mode!=='rate')for(const id of Object.keys(design.targets).filter(k=>k.startsWith('STATUS_ON_HIT:'))){
 const status=id.split(':')[1],skill=data.skills.get('V2-warrior-A01');const baseline=fixture(id,skill,false),changed=fixture(id,skill,true);
 const counts={base:0,correct:0,wrong:0,normal:0,immune:0,blocked:0};let examples=[];
 for(let i=0;i<samples;i++){const seed=randomSeed(i+1708);const base=shot(baseline,skill,status,seed),yes=shot(changed,skill,status,seed),wrong=shot(changed,skill,status,seed,'〇','skill',false),normal=shot(changed,skill,status,seed,'〇','attack'),immune=shot(changed,skill,status,seed,'×');
  counts.base+=base.landed;counts.correct+=yes.landed;counts.wrong+=wrong.landed;counts.normal+=normal.landed;counts.immune+=immune.landed;counts.blocked+=Boolean(base.blocked||yes.blocked||wrong.blocked||normal.blocked||immune.blocked);
  if(yes.landed&&examples.length<3)examples.push({seed,yes,base,wrong,normal,immune});
 }
 console.log(JSON.stringify({id,skill:skill.id,proof:'native-v4-extra-proc-pairs',equipment:changed.def,value:changed.value,samples,counts,examples}));
}
