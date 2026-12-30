// Runtime projection. Only dungeon code with a new pinned enemyBehaviorRevision calls this.
import {ordinaryEnemyDesign} from './enemy-ordinary-v2-data.js?v=enemy-redesign-runtime-1';

export function applyOrdinaryProfile(enemy,star) {
  const entry=ordinaryEnemyDesign[enemy.monsterId];
  if(!entry||enemy.boss||enemy.bounty||enemy.rare||!entry.stars.includes(Number(star)))return false;
  const skills=entry.skills.map(source=>{
    const {powerByStar, ...skill}=structuredClone(source);
    if(powerByStar)skill.power=powerByStar[star];
    if(skill.alternatingBasic){
      const {powerByStar:alternatingPower,...alternating}=skill.alternatingBasic;
      skill.alternatingBasic={...alternating,power:alternatingPower[star]};
    }
    return skill;
  });
  enemy.skillProfile={version:2,role:entry.role,level:enemy.lv,redesignOrdinary:true,
    ...(entry.allowBasicWhileCharging?{allowBasicWhileCharging:true}:{}),skills};
  // Enemy affinity/stat/MP/action count are already pinned by the #1031 placement.
  // The passive and special-action modules independently attach their authorized definitions.
  return true;
}
