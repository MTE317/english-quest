import assert from 'node:assert/strict';
import { gearDef, maxHp, maxMp } from '../../js/character.js';
import { strongestRole } from '../difficulty-step5/replay.mjs';

const slots=(g)=>g.party.flatMap((m,member)=>Object.entries(m.equip??{}).filter(([,i])=>i).map(([slot,i])=>({member,slot,item:i})));
const vitals=(data,g)=>g.party.map(m=>[m.hp,m.mp,maxHp(data,m),maxMp(data,m)]);
const inventory=(data,g)=>slots(g).map(({member,slot,item})=>({
 member,slot,id:item.id,uid:item.uid,star:gearDef(data,item).star,rarity:item.rarity,enh:item.enh??0,
}));
const itemCosts=(event)=>Object.fromEntries(Object.entries(event.items??{}).filter(([,n])=>n<0).map(([id,n])=>[id,-n]));
const itemGains=(event)=>Object.fromEntries(Object.entries(event.items??{}).filter(([,n])=>n>0));
export function createAcceptance(data,initial) {
 const initialGear=new Set(slots(initial).map(x=>x.item.uid));
 const arrival={}, fights=[], gearUpdates=[], clears=[]; let staged=null, highStar=0,lastGearBySlot=new Map();
 const clearsSeen=new Set();
 return {
  town(g,a) {
   const current=inventory(data,g);
   const next=new Map(current.map(x=>[x.member+'/'+x.slot,x]));
   for(const x of current){
    const prior=lastGearBySlot.get(x.member+'/'+x.slot);
    if(initialGear.has(x.uid)&&lastGearBySlot.size===0)continue;
    if(prior?.uid===x.uid&&prior.enh===x.enh)continue;
    gearUpdates.push({...x,battle:a.battles,trip:a.trips,visitedMaxStar:highStar,
      type:prior?.uid===x.uid?'enhance':'equip',former:prior??null,starter:initialGear.has(x.uid)});
   }
   lastGearBySlot=next;
  },
  entry(a,node,g,r,b) {
   const star=node.rank;
   assert(star>=1&&star<=7,'verification is for public ★1–7 only');
   const before=vitals(data,g);
   const levels=g.party.map(m=>m.lv);
   const row={battle:a.battles+1,trip:a.trips,star,site:node.id,floor:r.floor,season:r.worldSeason,
    role:strongestRole(data,b.enemies),encounterKind:b.encounterKind??null,
    foes:b.enemies.map(e=>e.monsterId),before,levels,lowerStarRevisit:star<highStar,
    finalBoss:b.enemies.some(e=>e.monsterId==='map5_null_azravel')};
   highStar=Math.max(star,highStar);
   arrival[star]??={battle:row.battle,trip:row.trip,site:node.id,levels,
    cumulativeQuestions:a.asked,gear:inventory(data,g),items:{...g.items},before};
   staged=row;
  },
  finishFight(a,g,b,questions) {
   assert.equal(staged?.battle,a.battles,'unaligned native battle observation');
   fights.push({...staged,result:b.result,rounds:b.round,questions,after:vitals(data,g)});
   staged=null;
  },
  clear(a,node,r) {
   const key=[a.trips,node.id,r.floor].join('/');
   if(clearsSeen.has(key))return;
   clearsSeen.add(key);
   clears.push({battle:a.battles,trip:a.trips,star:node.rank,site:node.id,bossDefeated:Boolean(r.bossDefeated)});
  },
  complete(events) {
   const consumption=events.flatMap(e=>{
    if(!/^(useItem|usedInBattle|feather|ward|latePrep|incense)/i.test(e.kind))return [];
    const items=itemCosts(e);if(!Object.keys(items).length)return [];
    return [{star:e.star,site:e.site,trip:e.trip,battle:e.battle,kind:e.kind,items,
      alchemyIds:Object.keys(items).filter(id=>data.items.get(id)?.alchemyV2)}];
   });
   const supplies=events.flatMap(e=>{
    if(!/(buyItems|brew)/i.test(e.kind))return [];
    const items=itemGains(e);if(!Object.keys(items).length)return [];
    return [{star:e.star,site:e.site,trip:e.trip,battle:e.battle,kind:e.kind,items,gold:-e.gold,
      alchemyIds:Object.keys(items).filter(id=>data.items.get(id)?.alchemyV2)}];
   });
   return {arrival,fights,gearUpdates,clears,consumption,supplies};
  },
 };
}
