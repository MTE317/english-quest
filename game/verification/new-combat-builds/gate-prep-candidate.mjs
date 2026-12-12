// Supplemental earned-AP support package; only after defeating Grondel.
// Still uses the exact Stage 7 learn/equip rules and ordinary enemy files.
import { equipBlock,learnBlock,learnedSkillLevel,upgradeSkillBlock } from '../../js/growth.js';
import { purchaseStage7,equipStage7 } from '../combat-stage7/runtime.mjs';

const jobs={
  white_mage:['A02','A04','A03'],
  knight:['A02','A01'],
  black_mage:['A02','A03'],
  hunter:['A05'],
};
export function buyGatePrep(session,trace,point){
  const {data,game}=session;
  if(!game.cleared?.map2_stoneguard_pass)return;
  for(const [i,m] of game.party.entries())for(const suffix of jobs[m.job]??[]){
    const id=m.job+'_'+suffix,s=data.skills.get(id),mounted=session.skills.get(id);
    if(!s||!mounted)throw Error('Gate preparation missing reviewed legacy hook: '+id);
    const log=(kind,cost)=>trace.push({...point,member:i,kind,id,cost,ap:m.ap,gold:game.gold});
    if(!learnedSkillLevel(m,s)&&!learnBlock(data,m,s))log('learn',purchaseStage7(session,m,id));
    if(!learnedSkillLevel(m,s)) continue;
    const cap=Math.min(mounted.supportedMax,3);
    while(learnedSkillLevel(m,s)<cap&&!upgradeSkillBlock(data,m,s))log('upgrade',purchaseStage7(session,m,id,{upgrade:true}));
    if(!m.loadout.actions.includes(id)&&!equipBlock(data,m,s)){equipStage7(session,m,id);log('equip',0);}
  }
}
