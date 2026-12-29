import assert from 'node:assert/strict';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {pathToFileURL} from 'node:url';
if(!process.env.BEFORE_EVALUATOR)throw Error('BEFORE_EVALUATOR=absolute_pathを指定');
const {makeAutoEvaluator:before}=await import(pathToFileURL(process.env.BEFORE_EVALUATOR));
import {makeAutoEvaluator as after} from '../js/recommendation-evaluator.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true}),c=data.fixedEquipmentCatalog;
const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
let tested=0, combinations=0;
const choices=c.atStar(3);
const stonesAll=magicStoneCatalog.listItems().filter(s=>s.rank==='low');
const pick=(kind,q)=>makeFixedEquipmentGear(c,game,choices.filter(kind)[q%choices.filter(kind).length].id,q%4);
for(const skill of data.skills.values()){
 if(!data.jobsById.has(skill.job))continue;
 const m=structuredClone(game.party[0]);m.lv=22;m.mp=20;m.job=skill.job;m.visitedJobs=[skill.job];m.learned=[skill.id];
 const passive=[...data.skills.values()].filter(s=>s.job===skill.job&&s.kind==='passive').slice(0,3).map(s=>s.id);
 m.loadout={actions:skill.kind==='passive'||skill.isFinal?[]:[skill.id],passives:[...new Set([...passive,...skill.kind==='passive'?[skill.id]:[]])],ultimate:skill.isFinal?[skill.id]:[]};
 m.learned=[...new Set([...m.learned,...passive])];
 const A=before(data,game,m,{targetStar:3}),B=after(data,game,m,{targetStar:3});
 for(let i=0;i<6;i++){
   const member={...m,equip:{...m.equip,weapon:i<3?m.equip.weapon:pick(x=>x.category==='weapon'&&x.fixed.hands===1,(tested%21)),offhand:null,accessory1:pick(x=>x.category==='accessory',i),accessory2:null}};
   const kind=c.get(member.equip.weapon.id).subtype,grp=magicStoneCatalog.weaponGroup(kind);
   const defs=stonesAll.filter(s=>s.group==='all'||s.group===grp);
   const stoneRows=[[],[defs[(tested+i)%defs.length]],[defs[(tested+i)%defs.length],defs[(tested+i+5)%defs.length]]].map(arr=>arr.map((item,i)=>({uid:'ms:'+(i+1),itemId:item.itemId,slotIndex:i,ownerMemberId:m.id})));
   for(const stones of stoneRows){assert.equal(A(member,stones),B(member,stones),skill.id+' i='+i);combinations++;}
 }
 tested++;
}
console.log({tested,combinations});
