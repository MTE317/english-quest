// Verification-only: buy a small role-based loadout using earned AP and normal limits.
import { equipBlock, equipSkill, learnBlock, learnSkill, upgradeSkill, upgradeSkillBlock, learnedSkillLevel } from '../../js/growth.js';

const byJob={
 warrior:['A03','A04','P02','P01'],
 knight:['A02','P01','P02'],
 white_mage:['A04','P01','P05','P03'],
 hunter:['A05','P02','P05'],
 black_mage:['A03','A02','P02','P01'],
};

export function spendRoleAp(data,game) {
 for(const m of game.party){
  for(const suffix of byJob[m.job]??[]){
   const id=m.job+'_'+suffix, skill=data.skills.get(id);
   if(!skill)throw new Error('Unknown pilot skill: '+id);
   if(!m.learned.includes(id)&&!learnBlock(data,m,skill))learnSkill(data,m,id);
   if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
   // Give each skill a measured, achievable Lv3 target; the existing rule checks costs and caps.
   if(learnedSkillLevel(m,skill)<3&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
  }
 }
}
