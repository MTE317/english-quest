import { enemyIntent } from '../../js/battle.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { gearDef, maxHp, maxMp } from '../../js/character.js';
import { availableJobs, changeJobAndRecommend, equipBlock, equipSkill, jobChangeFee, jobSkills,
  learnBlock, learnAndEquipSkill, learnedSkillLevel, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';
import { goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { availableAlchemyRecipes, brew, canBrew, canCraft, craft } from '../legacy-adventure-v3/workshop.js';

export const growthCases = Object.fromEntries(['beginner','standard','expert'].map(profile => [profile,{
  profile, rate:.8, hours:0, incense:false, craft:profile!=='beginner', jobs:false, recovery:true, supply:true,
}]));

function prioritize(member, skill) {
  const heal=['heal','heal_all','cure','revive','mp_give'].includes(skill.kind);
  if(member.job==='white_mage')return heal?100:skill.kind==='passive'?70:20;
  return ({attack:90,party_buff:75,debuff:73,status:72,passive:65,self_buff:60,heal:55})[skill.kind]??30;
}

export function develop(data, game, profile, trip, metrics) {
  const count=(key,n=1)=>{metrics[key]=(metrics[key]??0)+n;};
  if(profile==='expert'&&!metrics.jobChange&&trip>=3){
    // One role-motivated change for the Thief; the game itself decides eligibility.
    const index=game.party.findIndex(m=>m.job==='thief');
    const member=game.party[index];
    if(member&&member.ap>=30&&data.jobsById.has('elementalist')){
      const id='elementalist', opened=availableJobs(data,game).some(j=>j.id===id);
      const fee=opened?0:goldJobUnlockFee(data,id);
      const changeFee=jobChangeFee(data,member,id);
      if(fee!=null&&Number.isFinite(changeFee)&&game.gold>=500+fee+changeFee){
        if(!opened) {unlockJob(data,game,id);count('jobUnlock');}
        if(availableJobs(data,game).some(j=>j.id===id)){
          changeJobAndRecommend(data,game,index,id);
          count('jobChange');
        }
      }
    }
  }
  for(const member of game.party){
    const oldAp=member.ap;
    const skills=jobSkills(data,member.job,member).filter(s=>!s.isFinal)
      .sort((a,b)=>prioritize(member,b)-prioritize(member,a));
    const available=skills.filter(s=>s.kind!=='passive');
    const countPerKind=new Map();
    const core=available.filter(s=>{
      const limit=s.kind==='attack'?2:1;
      const n=countPerKind.get(s.kind)??0;
      if(n>=limit)return false;
      countPerKind.set(s.kind,n+1);return true;
    }).slice(0,profile==='beginner'?2:profile==='standard'?5:7);
    const candidates=[...core,...skills.filter(s=>s.kind==='passive').slice(0,profile==='beginner'?0:profile==='standard'?4:8)];
    if(profile==='expert'&&member.job==='elementalist'){
      for(const s of jobSkills(data,'thief',member).filter(s=>s.kind==='passive').slice(0,2))candidates.push(s);
    }
    for(const skill of candidates){
      if(!member.learned.includes(skill.id)&&!learnBlock(data,member,skill)){
        learnAndEquipSkill(data,member,skill.id);count('skillsLearned');
      }
      if(member.learned.includes(skill.id)&&!equipBlock(data,member,skill)){
        equipSkill(data,member,skill.id);count('skillsEquipped');
      }
    }
    if(profile!=='beginner'||trip%2===0){
      for(const skill of candidates){
        const max=profile==='beginner'?2:profile==='standard'?4:5;
        if(learnedSkillLevel(member,skill)<max&&!upgradeSkillBlock(data,member,skill)){
          upgradeSkill(data,member,skill.id);count('skillUpgrades');
        }
      }
    }
    count('apSpent',oldAp-member.ap);
  }
}

export function workshopVisit(data, game, profile, track, rng, metrics) {
  if(profile==='beginner')return;
  if(data.balance?.loot_refresh?.active!==true){
    // Compare only a visible, legal recipe to the member's current weapon; never issue a free item.
    const member=game.party[0], equipped=member.equip.weapon&&gearDef(data,member.equip.weapon);
    if(equipped){
      const owned=new Set([...game.storage.gear,...game.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(item=>item.id));
      const candidate=[...data.equipment.values()].filter(d=>d.slot==='weapon'&&d.kind===equipped.kind&&d.star>equipped.star&&!owned.has(d.id))
        .sort((a,b)=>a.star-b.star).find(d=>canCraft(data,game,d));
      if(candidate){track('growthCraft',()=>craft(data,game,candidate,rng));metrics.crafted=(metrics.crafted??0)+1;}
    }
  }
  if(profile==='expert'&&game.gold>=1000){
    const recipes=availableAlchemyRecipes(data,game);
    const recipe=['revive_pct','heal_mp','heal_hp','damage'].flatMap(effect=>recipes.filter(r=>{
      const item=data.items.get(r.result);
      return item?.effect===effect&&(game.items[r.result]??0)<2&&canBrew(data,game,r);
    }))[0];
    if(recipe){track('growthBrew',()=>brew(data,game,recipe));metrics.brewed=(metrics.brewed??0)+1;}
  }
}

// The combat policy may look at HP bars and status icons. Unknown matchups are
// treated as neutral; undisclosed numeric DEF/RES/STR/MAG are not used.
export function observableBattle(game, battle, profile) {
  return {...battle,enemies:battle.enemies.map(e=>{
    const learned=game.catalog?.affinities?.[e.monsterId];
    const known=new Set(learned?.elements??[]);
    const filter=(values=[],scan=false)=>profile==='beginner'?[]:values.filter(id=>known.has(id)||(scan&&(learned?.scanned||e.revealed)));
    return {...e,weak:filter(e.weak,true),strongWeak:filter(e.strongWeak,true),resist:filter(e.resist),
      immune:filter(e.immune),def:0,res:0,str:0,mag:0,statusAffinity:{}};
  })};
}

export function growthAction(data, game, battle, options, profile, metrics) {
  const visible=observableBattle(game,battle,profile);
  const action=chooseAction(data,game,visible,options,{supportAware:profile!=='beginner'});
  const member=game.party[battle.turn.i], hp=member.hp/maxHp(data,member);
  const final=action.type==='attack'||action.type==='skill'&&['attack','status','fixed_damage','delayed'].includes(data.skills.get(action.skillId)?.kind);
  if(profile!=='beginner'&&final&&hp<.25&&battle.enemies.some(e=>e.hp>0&&enemyIntent(data,e,battle.round).warning&&
    e.redesignCharge?.skill.showTarget&&e.redesignCharge.targets.includes(battle.turn.i))){
    metrics.defends=(metrics.defends??0)+1;return {type:'redesignGuard'};
  }
  if(profile==='expert'&&final&&hp>.45){
    const recipient=game.party.map((m,i)=>({i,m})).find(({i,m})=>m.hp>0&&i!==battle.turn.i&&m.job==='white_mage'&&m.mp/maxMp(data,m)<.2);
    const ether=options.items.find(row=>!row.reason&&row.item.effect==='heal_mp');
    if(recipient&&ether){metrics.mpSupport=(metrics.mpSupport??0)+1;return {type:'item',itemId:ether.item.id,target:recipient.i};}
  }
  return action;
}

export function growthRetreat(data, game, run, profile, dead) {
  if(profile==='beginner')return dead>=3&&run.backpack.gear.length>=3;
  const alive=game.party.filter(m=>m.hp>0);
  return dead>=3||profile==='expert'&&dead>=1&&alive.every(m=>m.hp/maxHp(data,m)<.4)&&
    ![...data.items.values()].some(x=>['heal_hp','revive_pct'].includes(x.effect)&&game.items[x.id]>0);
}
