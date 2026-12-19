import assert from 'node:assert/strict';
import { targetKind } from '../../js/battle.js';
import { baseStat, computeStats, gearDef, xpToNext } from '../../js/character.js';
import { availableJobs, changeJobAndRecommend, equipBlock, equipSkill, jobChangeFee, jobSkills,
  learnBlock, learnSkill, learnedSkillLevel } from '../../js/growth.js';
import { goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { apAward, withApCosts } from './ap-variants.mjs';
import { OPTIONAL_SITES, OPTIONAL_ALTERNATES } from '../growth-step2/branches-policy.mjs';

export const arms=['A','B','C','D','E','F','G-income','G-fees','Mix'];
export const policies=['main','diary','multi','optional'];
export const optionalTargets=[...Object.values(OPTIONAL_SITES),...Object.values(OPTIONAL_ALTERNATES)];
const apArm=arm=>arm==='Mix'?'F':arm.startsWith('G-')?'A':arm;
const incomeArm=arm=>['G-income','Mix'].includes(arm);
const feeArm=arm=>['G-fees','Mix'].includes(arm);
const tally=(map,key,count=1)=>{if(count)map[key]=(map[key]??0)+count;};
export function armData(data,arm){
  assert(arms.includes(arm));
  // Guard against accidentally simulating the historical, inverted curve.
  const progression = process.env.EQ_GROWTH_BASELINE === '723';
  const levelBased = progression && process.env.EQ_GROWTH_XP_MODEL === 'level-based';
  const campaignXp = progression && process.env.EQ_GROWTH_XP_MODEL === 'campaign-130';
  if (progression) assert.equal(arm, 'A', 'the #723 baseline does not apply historical economy variants');
  assert.deepEqual([9,10,16].map(lv=>xpToNext(data,lv)),
    campaignXp ? [392,540,756] : levelBased ? [392,450,630] : progression ? [133,145,222] : [1013,1038,1200],
    campaignXp ? 'campaign-130 requires the adjusted thresholds' : levelBased ? 'level-based campaign requires the C thresholds' : progression
      ? 'baseline requires the #723 thresholds' : 'historical STEP4 requires C-prime');
  // loadGameData caches the parsed object. Separate test inputs must not
  // share formulas or upgrade rows even in the same Node process.
  data={...data,balance:{...data.balance,loot:{...data.balance.loot}},skills:new Map(data.skills)};
  if(incomeArm(arm)){
    assert.equal(data.balance.loot.battle_gold_multiplier,1.2);
    data.balance.loot.battle_gold_multiplier=1.08;
  }
  withApCosts(data,apArm(arm));
  return data;
}
export function enhancementData(data,arm){
  if(!feeArm(arm))return data;
  const pricing=data.balance.equipment_economy;
  // This view is supplied only to enhanceQuote / enhance. Reroll, dismantle,
  // resale and every other workshop action get the unaltered live data.
  return {...data,balance:{...data.balance,equipment_economy:{...pricing,
    workshopIncomeByStar:pricing.workshopIncomeByStar.map((income,i)=>i>=3?income*.85:income)}}};
}
const sparseDiff=(before,after)=>Object.fromEntries([...new Set([...Object.keys(before??{}),...Object.keys(after??{})])]
  .map(id=>[id,(after?.[id]??0)-(before?.[id]??0)]).filter(([,delta])=>delta));
const counter=(rows,key)=>Object.fromEntries(rows.reduce((all,row)=>{
  all.set(row[key],(all.get(row[key])??0)+row.count);return all;
},new Map()));
const equipped=m=>[...new Set([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),
  ...[m.loadout?.ultimate??[]].flat()].filter(Boolean))];
const knowledge=(data,m)=>Object.fromEntries((m.learned??[]).flatMap(id=>{
  const rule=data.skills.get(id);return rule?[[id,learnedSkillLevel(m,rule)]]:[];
}));
const keys=(x)=>Object.keys(x).length>0;
function state(data,g){
  return {gold:g.gold,ap:g.party.map(m=>m.ap),items:{...g.items},materials:{...g.storage.materials},
    jobs:[...new Set(g.party.flatMap(m=>[m.job,...(m.visitedJobs??[])]))],
    members:g.party.map(m=>({job:m.job,...(process.env.EQ_GROWTH_BASELINE==='723' ? {base:Object.fromEntries(['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].map(k=>[k,baseStat(data,m,k)])), stats:computeStats(data,m), hp:m.hp, mp:m.mp} : {}),jobs:[...(m.visitedJobs??[])],skills:knowledge(data,m),
      equipped:equipped(m),gear:Object.fromEntries(Object.entries(m.equip).flatMap(([slot,x])=>
        x?[[slot,{id:x.id,uid:x.uid,star:gearDef(data,x).star,enh:x.enh,rarity:x.rarity}]]:[]))})),
    levels:g.party.map(m=>m.lv)};
}
export function createEconomy(data,game,arm){
  const events=[], checkpoints={}, activatedByStar={}, selectedByStar={}, blockedByStar={}, equippedByStar={};
  const initial=state(data,game), pending={battleGold:0,bountyGold:0,materials:{},gear:0};
  const itemKeys={};const finalized={bankedGold:0,lostGold:0,byStar:{}};
  const write=(at,kind,fields)=>events.push({...at,kind,...fields});
  const snap=(at,g,r)=>({...at,eventCount:events.length,...state(data,g),pending:{gold:r?.earned?.gold??0,materials:{...r?.backpack?.materials},gear:r?.backpack?.gear?.length??0}});
  const before=(g,know=false)=>({gold:g.gold,items:{...g.items},materials:{...g.storage.materials},ap:g.party.map(m=>m.ap),
    ...(know?{learned:g.party.map(m=>knowledge(data,m)),jobs:g.party.map(m=>[...(m.visitedJobs??[])])}:{})});
  const transaction=(at,kind,old,g)=>{
    const gold=g.gold-old.gold, materials=sparseDiff(old.materials,g.storage.materials), items=sparseDiff(old.items,g.items),
      ap=g.party.map((m,i)=>m.ap-old.ap[i]);
    const skillCost=old.learned?old.learned.map((was,i)=>Object.entries(knowledge(data,g.party[i])).flatMap(([id,lv])=>{
      const prior=was[id]??0, rule=data.skills.get(id);
      return lv<=prior?[]:[{id,learn:prior?0:1,upgrades:lv-Math.max(1,prior),
        ap:(prior?0:rule.apToLearn)+(rule.effect.levels??[]).slice(Math.max(0,prior-1),lv-1).reduce((sum,step)=>sum+step.ap,0)}];
    })):null;
    const changes=old.learned?g.party.map((m,i)=>sparseDiff(old.learned[i],knowledge(data,m))):null;
    const changesJobs=old.jobs?g.party.map((m,i)=>(m.visitedJobs??[]).filter(id=>!old.jobs[i].includes(id))):null;
    if(gold||keys(materials)||keys(items)||ap.some(Boolean)||changes?.some(keys)||changesJobs?.some(x=>x.length)) {
      write(at,kind,{gold,materials,items,ap,...(changes?{skills:changes,skillCost,jobs:changesJobs}:{})});
    }
  };
  return {site:"map1_grassland",star:1,initial,before,transaction,
    arrive(at,g,r) {
      this.site=at.site; this.star=at.star;
      const row=checkpoints[at.star]??={};row.entry??=snap(at,g,r);
      const counts=equippedByStar[at.star]??={};
      for(const m of g.party)for(const id of equipped(m))tally(counts,id);
    },
    clear(at,g,r,boss){
      const row=checkpoints[at.star]??={};row.firstClear??=snap(at,g,r);
      if(boss){row.clear??=snap(at,g,r);row.lastBossClear=snap(at,g,r);}
    },
    settle(at,old,g,reason,gear){
      const gold=g.gold-old.gold,materials=sparseDiff(old.materials,g.storage.materials);
      const lostGold=-gold;
      const bankedGold=pending.battleGold+pending.bountyGold-lostGold;
      const lostMaterials=sparseDiff(materials,pending.materials);
      const zero=(bankedGold===0 && reason==='wipe')||gold===0;
      assert(zero||reason==='timeout-return',`gold did not reconcile: ${reason}, ${JSON.stringify([pending,gold])}`);
      if(reason!=='wipe'&&reason!=='timeout-return')assert.equal(gear,pending.gear);
      write(at,reason,{gold,materials,items:sparseDiff(old.items,g.items),ap:g.party.map((m,i)=>m.ap-old.ap[i]),
        loot:{battleGold:pending.battleGold,bountyGold:pending.bountyGold,
          keptGear:gear,lostGear:pending.gear-gear,bankedGold,lostGold,lostMaterials}});
      finalized.bankedGold+=bankedGold;finalized.lostGold+=lostGold;
      pending.battleGold=pending.bountyGold=pending.gear=0;pending.materials={};
    },
    actionBefore(g,b){
      const {actor,action}=b.pending;
      return {actor,action,landing:b.allies[actor].landingReady?.skill?.id,
        itemCount:action.itemId?g.items[action.itemId]??0:null};
    },
    action(at,observe,g,b,answer){
      const {action,landing,itemCount}=observe;
      const id=landing??action.skillId;
      if(id){
        tally(selectedByStar[at.star]??={},id);
        if(answer.blocked)tally(blockedByStar[at.star]??={},id);
        else if(answer.executed && answer.actualSkillId)tally(activatedByStar[at.star]??={},answer.actualSkillId);
      }
      if(action.itemId){
        const delta=(g.items[action.itemId]??0)-itemCount;
        if(delta)write(at,'usedInBattle',{items:{[action.itemId]:delta}});
      }
      if(action.type==='redesignGuard'&&answer.executed)
        tally(activatedByStar[at.star]??={},'__guard');
    },
    adjustAp(star,res,g){
      let changed=false;
      for(const [i,row] of res.growth.entries()){
        const after=apAward(row.ap,star,apArm(arm));
        if(after!==row.ap){g.party[i].ap+=after-row.ap;row.ap=after;changed=true;}
      }
      return changed;
    },
    battle(at,b,res,old,g,bounty){
      const role=b.enemies.some(e=>e.bounty)?'bounty':b.enemies.some(e=>e.boss&&e.rewardProfile?.role==='midboss')?'midboss':
        b.enemies.some(e=>e.boss)?'boss':b.enemies.some(e=>e.eliteId)?'elite':'normal';
      if(!res.loot){write(at,'battleResult',{outcome:res.result,role});return;}
      const gold=res.loot.gold, materials=counter([...res.loot.materials,...(res.loot.gathered??[])],'id'),
        gear=res.loot.gear.length, items=sparseDiff(old.items,g.items);
      pending.battleGold+=gold-bounty;pending.bountyGold+=bounty;pending.gear+=gear;
      for(const [id,count] of Object.entries(materials))tally(pending.materials,id,count);
      write(at,'battleRewards',{gold,ap:res.growth.map(x=>x.ap),...(process.env.EQ_GROWTH_BASELINE==='723'?{xp:res.growth.map(x=>x.xp)}:{}),items,
        loot:{battleGold:gold-bounty,bountyGold:bounty,materials,gear},outcome:res.result,role});
    },
    finish(at,g,r){
      return {initial,events,checkpoints,activatedByStar,selectedByStar,blockedByStar,equippedByStar,final:snap(at,g,r),finalized};
    }
  };
}

export function moreJobs(data,g,star,track){
  if(!star||star<2)return;
  // Keep the same starter party roles. Only switch back after securing an
  // inheritable skill through the native job/skill permission checks.
  const plans=[['thief','merchant','status'],['thief','elementalist','attack'],
    ['warrior','berserker','passive'],['warrior','monk','passive'],['white_mage','priest','heal']];
  for(const [main,other,kind] of plans.slice(0,Math.min(star-1,plans.length))){
    const i=g.party.findIndex(m=>m.job===main);
    const m=g.party[i];
    if(!m||m.visitedJobs.includes(other)||!data.jobsById.has(other))continue;
    const opened=availableJobs(data,g).some(j=>j.id===other);
    const unlock=opened?0:goldJobUnlockFee(data,other);
    const change=jobChangeFee(data,m,other);
    const candidate=jobSkills(data,other,m).find(s=>!s.isFinal&&s.kind===kind&&s.apToLearn<=m.ap
      &&!s.effect?.prerequisites?.length);
    if(!candidate||unlock==null||!Number.isFinite(change)||g.gold<750+unlock+change)continue;
    if(!opened)track('unlockJob',()=>unlockJob(data,g,other));
    if(!availableJobs(data,g).some(j=>j.id===other))continue;
    track('changeJob',()=>changeJobAndRecommend(data,g,i,other));
    let switched=g.party[i];
    if(!learnBlock(data,switched,candidate))track('inheritLearn',()=>learnSkill(data,switched,candidate.id));
    track('changeJob',()=>changeJobAndRecommend(data,g,i,main));
    switched=g.party[i];
    if(switched.learned.includes(candidate.id)&&!equipBlock(data,switched,candidate))
      track('inheritEquip',()=>equipSkill(data,switched,candidate.id));
    break;
  }
}


export function trainUltimates(data, g){
  for(const m of g.party){
    const skill=jobSkills(data,m.job,m).find(s=>s.isFinal);
    if(!skill)continue;
    if(!m.learned.includes(skill.id)&&!learnBlock(data,m,skill))learnSkill(data,m,skill.id);
    if(m.learned.includes(skill.id)&&!equipBlock(data,m,skill))equipSkill(data,m,skill.id);
  }
}
export function chooseUltimate(data,g,b,options,base,rejected=new Set()){
  const final=options.ultimate;
  const ordinary=['attack','fixed_damage','delayed'];
  if(!final||final.reason||rejected.has(final.skill.id)||!ordinary.includes(final.skill.kind)||options.landing||
    final.elements?.length||final.natureChoices?.length||final.itemChoices?.length||final.civicItems?.length||
    !(base.type==='attack'||base.type==='skill'&&ordinary.includes(data.skills.get(base.skillId)?.kind)))return base;
  const boss=b.enemies.findIndex((e,i)=>e.hp>0&&e.boss&&!e.bounty&&!final.targetReasons?.[i]);
  if(boss<0)return base;
  const use={type:'skill',skillId:final.skill.id,target:boss};
  return ['enemy','enemies'].includes(targetKind(data,use,g.party[b.turn.i],b))?use:base;
}
