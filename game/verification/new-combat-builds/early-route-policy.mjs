// Experimental route policy for the existing natural campaign harness.
// AP is earned by afterBattle; the policy never grants AP, G, jobs, gear or EX.
import { equipmentWeight, WEIGHT_C } from '../../js/equipment-weight.js';
import { changeJob, equipBlock, jobChangeFee, jobWeightPlan, learnedSkillLevel } from '../../js/growth.js';
import { unequip } from '../../js/character.js';
import { purchaseStage7, equipStage7, ultimateGate } from '../combat-stage7/runtime.mjs';
export function trimTownWeight(session, member) {
  member.equipmentWeightGeneration=WEIGHT_C;
  const removed=[];
  for(const slot of ['arm','head','body','offhand','weapon']){
    if(equipmentWeight(session.data,member).ok)break;
    if(member.equip[slot]){removed.push(member.equip[slot].id);unequip(session.data,session.game,member,slot);}
  }
  if(!equipmentWeight(session.data,member).ok)throw Error('Stage7 trial could not fit live acquired equipment');
  return removed;
}
const CURRICULUM={
  warrior:{learn:['A01','A02','P01'], upgrades:[['A01',3]]},
  knight:{learn:['A01','A02','A03','P01'], upgrades:[['A02',2]]},
  white_mage:{learn:['A01','A02','P02'], upgrades:[['A01',3]]},
};
const leadPlan=mode=>mode==='three'?Object.keys(CURRICULUM):['warrior'];
export function learnStage7Town(session, mode, trace, point) {
  const {game,data}=session, lead=game.party.findIndex(x=>x.stage7Lead);
  if(lead<0)throw Error('Stage 7 lead missing');
  const row=(member,kind,id,cost)=>trace.push({...point,member,kind,id,cost,gold:game.gold,ap:game.party[member].ap});
  const buy=(i,id,{upgrade=false,slot=false}={})=>{
    const m=game.party[i],s=data.skills.get(id);
    if(!s||!session.skills.has(id))return false;
    if(!upgrade&&learnedSkillLevel(m,s))return true;
    try{
      const cost=purchaseStage7(session,m,id,{upgrade});
      row(i,upgrade?'upgrade':'learn',id,cost);
      if(slot&&!s.isFinal&&!equipBlock(data,m,s))equipStage7(session,m,id);
      return true;
    }catch(e){
      if(/AP|前提|修得|投資|investment|転職|next level/.test(String(e.message)))return false;
      throw e;
    }
  };
  for(const m of game.party)trimTownWeight(session,m);
  for(const [i,m] of game.party.entries()){
    if(i===lead)continue;
    const id=m.job+'_A01';
    if(buy(i,id,{slot:true})&&learnedSkillLevel(m,data.skills.get(id))<3)buy(i,id,{upgrade:true});
  }
  const m=game.party[lead];
  for(const job of leadPlan(mode)){
    const final=job+'_U01';
    if(m.stage7.ultimates.includes(final))continue;
    const remaining=job==='knight'?140:job==='white_mage'?145:0;
    if((m.ap<remaining&&m.job!==job)||game.gold<jobChangeFee(data,m,job))break;
    if(m.job!==job){
      const plan=jobWeightPlan(data,m,job);
      const price=changeJob(data,game,lead,job,{removeUids:plan?.removed.map(g=>g.uid)??[]});
      row(lead,'visit',job,price);
    }
    const {learn,upgrades}=CURRICULUM[job];
    let done=learn.every(id=>buy(lead,job+'_'+id,{slot:job==='warrior'}));
    if(done)for(const [id,steps] of upgrades){
      const key=job+'_'+id;
      while(learnedSkillLevel(m,data.skills.get(key))<steps+1){
        if(!buy(lead,key,{upgrade:true})){done=false;break;}
      }
    }
    if(!done||!ultimateGate(session,m,job).ok||!buy(lead,final))break;
    equipStage7(session,m,final);
    row(lead,'equip',final,0);
    if(m.job!=='warrior'){
      const plan=jobWeightPlan(data,m,'warrior');
      changeJob(data,game,lead,'warrior',{removeUids:plan?.removed.map(g=>g.uid)??[]});
    }
  }
}
