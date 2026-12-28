import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp} from '../../js/character.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,attackProfile,skillMp} from '../../js/battle.js';
import {equipSkill} from '../../js/growth.js';
const d=await loadLiveData();
function scene(id,v,mode='normal',opts={}){
 const specs=defaultPartySpecs(d); if(mode==='magic')specs[0].job='black_mage';
 const g=createNewGame(d,specs),m=g.party[0];m.lv=10;
 for(const ally of g.party){ally.learned=[];ally.skillLevels={};ally.loadout={actions:[],passives:[],ultimate:[]};}
 const gearId=opts.weapon??m.equip.weapon.id;
 m.equip.weapon=makeGear(g,gearId,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:v?{[id]:v}:{},affixOrigins:v?{[id]:'common'}:{}});
 if(opts.element)m.equip.weapon.affixes['ELEMENT:'+opts.element]=8;
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 const e=Object.assign(makeEnemy(d,'slime',{lv:10,dungeonId:'map1_grassland'}),{hp:999999,maxHp:999999,def:100,res:100,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],types:[opts.type??'beast'],statuses:opts.status?{[opts.status]:{turns:2,n:1}}:{}});
 const b=createBattle(d,g,{enemies:[e],seed:opts.seed??3});b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
 return {g,m,e,b};
}
function normalOrSkill(id,v,mode='normal',opts={}){
 const {g,m,e,b}=scene(id,v,mode,opts);if(opts.weak)e.weak=[opts.weak];
 const skillId=mode==='magic'?'V2-black_mage-A01':mode==='weapon'?'V2-warrior-A01':null;
 if(skillId){m.learned.push(skillId);m.skillLevels[skillId]=1;equipSkill(d,m,skillId);}
 const before=e.hp;
 setPending(b,skillId?{type:'skill',skillId,target:0}:{type:'attack',target:0},{wordId:'fixture'});
 const outcome=resolvePending(d,g,b,true);assert.equal(outcome.blocked,undefined,JSON.stringify(outcome));
 return before-e.hp;
}
function paired(id,v,mode,opts){
 const before=normalOrSkill(id,0,mode,opts),after=normalOrSkill(id,v,mode,opts);
 console.log(JSON.stringify({id,proof:'action-pair',mode,opts,before,after,changed:after>before}));
}
for(const key of Object.keys(design.targets).filter(k=>k.startsWith('TYPE_BONUS:')))paired(key,25,'normal',{type:key.split(':')[1]});
for(const key of ['WEAK_DMG','NORMAL_DMG','WEAPON_SKILL_DMG','MAGIC_DMG','FIRST_HIT','DEF_PIERCE','RES_PIERCE'])paired(key,25,
 key==='WEAPON_SKILL_DMG'?'weapon':['MAGIC_DMG','RES_PIERCE'].includes(key)?'magic':'normal',key==='WEAK_DMG'?{weak:'slash'}:{});
for(const [group,ids] of Object.entries(design.statusGroups))paired('VS_STATUS:'+group,25,'normal',{status:ids[0]});
for(const key of Object.keys(design.targets).filter(k=>k.startsWith('ELEMENT:'))){
 const {m,e,b}=scene(key,8);const p=attackProfile(d,m,b.allies[0],e,null);
 console.log(JSON.stringify({id:key,proof:'attack-profile',elementShare:p.elementShares?.get(key.slice(8)),total:[...p.elementShares.values()].reduce((a,b)=>a+b,0)}));
}
function take(id,v,type,magic=false){
 const {g,m,e,b}=scene(id,0);
 const slot='body',def=dropId(m,slot);m.equip[slot]=makeGear(g,def,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:v?{[id]:v}:{},affixOrigins:v?{[id]:'common'}:{}});
 for(const ally of g.party.slice(1))ally.hp=0;
 // Isolate enemy direct attack, not an authored monster's tactic.
 Object.assign(e,{types:[type],str:150,mag:150,actionCount:1,sureHit:true,
  skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:magic?'fire':'slash',magic}]}});
 b.queue=[{side:'enemy',i:0}, {side:'ally',i:0}];b.turn=null;m.hp=maxHp(d,m);const before=m.hp;
 nextTurn(d,g,b);
 return before-m.hp;
}
function dropId(member,slot){return member.equip[slot]?.id??[...d.equipment.values()].find(e=>e.slot===slot&&e.star===1&&!e.unique).id;}
for(const key of Object.keys(design.targets).filter(k=>k.startsWith('TYPE_RES:'))){
 let type=key.split(':')[1];const before=take(key,0,type),after=take(key,20,type);
 console.log(JSON.stringify({id:key,proof:'enemy-action-pair',before,after,changed:after<before}));
}

for(const key of Object.keys(design.targets).filter(k=>k.startsWith('ELEM_DMG:'))){
 const el=key.split(':')[1];
 const kind=el==='pierce'?'spear':el==='blunt'?'hammer':'sword';
 const weapon=[...d.equipment.values()].find(e=>e.slot==='weapon'&&e.kind===kind&&e.star===1&&!e.unique)?.id;
 paired(key,50,'normal',{weapon,...(!['slash','pierce','blunt'].includes(el)?{element:el}:{})});
}
