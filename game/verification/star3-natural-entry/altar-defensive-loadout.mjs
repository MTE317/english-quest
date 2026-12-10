// Synthetic campaign / replay only: equip gear actually obtained from storage.
import { aptitudeGrade, canEquip, equipFromStorage, equipRecommended, gearDef } from '../../js/character.js';
import { weaponHands } from '../../js/dual-wield.js';
import { equippedShieldType } from '../../js/skill-equipment.js';
import { availableJobs, changeJob, equipBlock, equipSkill, jobChangeFee, learnAndEquipSkill,
 learnBlock, learnedSkillLevel, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';

const grade={S:5,A:4,B:3,C:2,D:1};
function score(data,m,item,{weapon=false}={}){
 const def=gearDef(data,item);
 return 10*(def.star??0)+3*(grade[aptitudeGrade(data,m.job,def)]??0)+(item.enh??0)+(weapon&&['hammer','mace','club'].includes(def.kind)?8:0);
}
export function equipAltarDefense(data,game){
 const knight=game.party.find(m=>m.job==='knight');
 if(!knight||!knight.learned?.includes('knight_A10'))return false;
 if(equippedShieldType(data,knight)==='great_shield')return true;
 const available=[...game.storage.gear];
 const mainIsOne=weaponHands(data,gearDef(data,knight.equip.weapon),knight.equipmentRulesGeneration)===1;
 const oneHand=mainIsOne?knight.equip.weapon:available.filter(g=>{
  const d=gearDef(data,g);
  return d.slot==='weapon'&&weaponHands(data,d,knight.equipmentRulesGeneration)===1&&canEquip(data,knight,'weapon',g).ok;
 }).sort((a,b)=>score(data,knight,b,{weapon:true})-score(data,knight,a,{weapon:true})||a.uid-b.uid)[0];
 if(!oneHand)return false;
 const candidate={...knight,equip:{...knight.equip,weapon:oneHand}};
 const shield=available.filter(g=>gearDef(data,g).kind==='great_shield'&&canEquip(data,candidate,'offhand',g).ok)
  .sort((a,b)=>score(data,knight,b)-score(data,knight,a)||a.uid-b.uid)[0];
 if(!shield)return false;
 if(knight.equip.weapon?.uid!==oneHand.uid)equipFromStorage(data,game,knight,'weapon',oneHand.uid);
 equipFromStorage(data,game,knight,'offhand',shield.uid);
 return equippedShieldType(data,knight)==='great_shield';
}

export function orionTacticalAction(fight,options,target,{guard=false}={}){
 if(target<0||fight.enemies[target].hp<=0)return null;
 const nextEnemy=fight.queue.findIndex(t=>t.side==='enemy'&&t.i===target);
 const playable=id=>options.skills.some(o=>o.skill.id===id&&!o.reason);
 if(guard&&nextEnemy>=0&&!fight.partyBuffs.pcut?.[0]&&playable('knight_A10')){
  return {type:'skill',skillId:'knight_A10',target:fight.turn.i};
 }
 if(nextEnemy===0&&!fight.enemies[target].statuses.freeze&&playable('black_mage_A08')){
  return {type:'skill',skillId:'black_mage_A08',target};
 }
 return null;
}

export function equipAltarThunder(data,game){
 const index=3, m=game.party[index], job='black_mage';
 if(m.job!==job){
  if(game.gold<jobChangeFee(data,m,job)||!availableJobs(data,game).some(j=>j.id===job))return false;
  changeJob(data,game,index,job);
 }
 for(const id of ['black_mage_A03','black_mage_P02','black_mage_P01']){
  const skill=data.skills.get(id);
  if(!m.learned.includes(id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,id);
  if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
  while(learnedSkillLevel(m,skill)<3&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
 }
 equipRecommended(data,game,m);
 return m.loadout.actions.includes('black_mage_A03');
}
