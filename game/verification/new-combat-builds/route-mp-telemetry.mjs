// Passive telemetry for the isolated stage7 campaign. No new action policy.
import assert from 'node:assert/strict';
import { maxHp, maxMp } from '../../js/character.js';

const sum=xs=>xs.reduce((a,b)=>a+b,0);
export const partyMp=g=>sum(g.party.map(m=>m.mp));

export function beginBattleTelemetry(g,b,meta){
  return {...meta, startMp:partyMp(g), startMaxMp:sum(g.party.map(m=>maxMp(meta.data,m))),
    byJob:{}, normal:0,mpBlockedNormal:0,healShortage:0,firstMpStop:null,skillPaid:0,
    normalNet:0,skillNet:0,itemNet:0,otherNet:0,ticks:0};
}
const mpReason=e=>typeof e.reason==='string' && /MP( が|不足|が|を)/.test(e.reason);
const atRisk=(data,g)=>g.party.some(m=>m.hp>0&&m.hp/maxHp(data,m)<.5);

function capture(b,actor,advance){
  const unit=b.allies[actor],key='advancedAction',prior=Object.getOwnPropertyDescriptor(unit,key);
  assert(!prior || ('value' in prior && prior.configurable));
  let value=unit[key],record=null;
  const get=()=>value;
  Object.defineProperty(unit,key,{configurable:true,enumerable:prior?.enumerable??true,
    get,set(next){value=next;record=next;}});
  try{return {result:advance(),record};}
  finally{
    if(Object.getOwnPropertyDescriptor(unit,key)?.get===get){
      if(prior||record)Object.defineProperty(unit,key,{configurable:true,enumerable:prior?.enumerable??true,writable:true,value});
      else delete unit[key];
    }
  }
}

export function measureRouteCommand(data,g,b,options,action,report,advance){
  const actor=b.turn.i, m=g.party[actor], before=partyMp(g), at=report.ticks++;
  const job=report.byJob[m.job]??={paid:0,calls:0,normals:0,mpBlockedNormal:0,healShortage:0};
  const blocked=options.skills.filter(mpReason);
  // "MP-constrained normal" is not asserted to be a counterfactual forced
  // attack: it means at least one equipped option is blocked by MP.
  if(action.type==='attack') {
    report.normal++;job.normals++;
    if(blocked.length){report.mpBlockedNormal++;job.mpBlockedNormal++;}
  }
  const healBlocked=atRisk(data,g)&&blocked.some(e=>/^heal|^regen/.test(e.skill.kind))
    &&!options.skills.some(e=>/^heal|^regen/.test(e.skill.kind)&&!e.reason);
  if(healBlocked){report.healShortage++;job.healShortage++;}
  if((action.type==='attack'&&blocked.length)||healBlocked)
    report.firstMpStop??={questionInFight:at+1,job:m.job,mp:m.mp,healShortage:healBlocked,
      skillIds:blocked.map(e=>e.skill.id)};
  const {result,record}=action.type==='skill'?capture(b,actor,advance):{result:advance()};
  const delta=partyMp(g)-before;
  if(action.type==='skill'){
    report.skillNet+=delta;
    if(record?.skillId===action.skillId&&Number.isFinite(record.mpPaid)){
      report.skillPaid+=record.mpPaid;
      job.paid+=record.mpPaid;
      job.calls++;
    }
  }else if(action.type==='attack') report.normalNet+=delta;
  else if(action.type==='item') report.itemNet+=delta;
  else report.otherNet+=delta;
  return result;
}

export function finishBattleTelemetry(report,g,b,assist){
  const {data,...row}=report;
  return {...row,outcome:b.result,endMpBeforeReward:partyMp(g),
    questions:assist.questions,correct:assist.correct};
}
