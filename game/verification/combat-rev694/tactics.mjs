import {grantFixtureArenaJobs} from '../job-arena/fixtures.mjs';
// STEP4/5. Only current public native tables+engine, with clearly synthetic legal fixture parties.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { formations, fixture, profiles, prepareBenchmarkEnemies } from '../star-winrate/measure.mjs';
import { runBattle, seedFor } from './tactics-combat.mjs';
import { createBattle, targetKind } from '../../js/battle.js';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';
import { activeOnHitStacking } from '../../js/on-hit-status.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { JOB_ARENA_TIERS } from '../../js/arena-jobs.js';
import { brew, canBrew } from '../../js/workshop.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { introTrialRow, INTRO_EQUIPMENT_V1 } from '../../js/intro-equipment-trial.js';
import { craftAccess } from '../../js/craft-access.js';
import { RARITY_FIRST } from '../../js/rarity-first.js';
import { dropRefreshPool } from '../../js/drop-refresh.js';
import { canEquip, makeGear, maxHp, maxMp, SLOTS } from '../../js/character.js';
import { availableJobs, changeJob, equipBlock, equipSkill, isLearned, jobChangeFee, jobSkills, learnBlock, learnSkill, learnedSkillLevel, skillWeaponBlock, upgradeSkillBlock, upgradeSkill, unequipSkill } from '../../js/growth.js';

const [axis='smoke', indexArg='0', nshardArg='1', samplesArg='2', saltArg='6942401', breadth='full']=process.argv.slice(2);
const [idx,nShard,samples,salt]=[indexArg,nshardArg,samplesArg,saltArg].map(Number);
assert(['smoke','tactics','jobs'].includes(axis)&&Number.isInteger(idx)&&idx>=0&&idx<nShard&&samples>=1&&Number.isInteger(samples));
const d=await loadLiveData(), rules=activeWorldEnemyCombatRules(d);
assert.equal(d.jobs.length,50);
assert.equal(d.balance.enemy_concept_revision,1);

const specs=[
 ['physical','warrior','monk','knight',/physical|weapon|atk:|STR|PATK/i],
 ['magic','black_mage','white_mage','bard',/spell|magic|MAG|MATK/i],
 ['element','black_mage','bard','knight',/element|weak|imbue/i],
 ['cover','knight','white_mage','bard',/cover|taunt|guard|barrier/i],
 ['counter','knight','monk','white_mage',/counter|riposte|reflect/i],
 ['evasion','thief','hunter','bard',/eva|dodge|avoid|回避/i],
 ['status','thief','hunter','black_mage',/statuses|status|poison|stun|sleep|seal|bind/i],
 ['ward','white_mage','knight','bard',/ward|prevent|resist|cure|予防/i],
 ['buff','bard','knight','black_mage',/party_buff|ally_buff|party.?buff|buff_stats/i],
 ['debuff','thief','bard','black_mage',/enemy_debuff|debuff|statdown|下げ/i],
 ['sustain','white_mage','bard','knight',/heal|regen|revive|mp_give|mnd/i],
 ['ultimate','warrior','bard','white_mage',/ultimate|奥義/i],
 ['alchemy','bard','white_mage','knight',/alchemy|item|medicine|調合/i],
 ['companion','hunter','bard','black_mage',/companion|summon|pet|beast|puppet|familiar|nature|召喚/i],
 ['dot','thief','black_mage','bard',/dot|poison|bleed|burn|猛毒/i],
 ['balanced','warrior','knight','white_mage',/attack|heal|guard/i],
];
const specialists={
 cover:['paladin','guardian','holy_knight','royal_guard'],
 counter:['duelist','samurai','swordmaster','sword_dancer'],
 evasion:['ninja','assassin','dancer'],
 status:['apothecary','assassin','ninja'],
 ward:['paladin','apothecary','oracle'],
 buff:['dancer','commander','minstrel'],
 debuff:['witch','warlock','oracle'],
 alchemy:['alchemy','alchemist','apothecary'],
 companion:['summoner','beastmaster','puppeteer','necromancer'],
 dot:['apothecary','necromancer','assassin','witch'],
};
const sortedJobs=d.jobs.toSorted((a,b)=>a.id.localeCompare(b.id));
const occupationScore=(id,rx)=>jobSkills(d,id).filter(s=>matches(s,rx)).length;
function matches(s,rx){return rx.test([s.kind,JSON.stringify(s.effect.rules??{}),JSON.stringify(s.effect.buff??{}),JSON.stringify(s.effect.st??[]),s.effect.base??''].join(' '));}
const unique=(xs)=>[...new Set(xs)];
function jobsFor(spec){
 const [id,primary,...rest]=spec,rx=rest.at(-1),fallback=rest.slice(0,-1);
 if(id==='balanced')return ['warrior','knight','monk','hunter','black_mage','white_mage'];
 const secondary=[...specialists[id]??[]].filter(id=>d.jobsById.has(id)).sort((a,b)=>occupationScore(b,rx)-occupationScore(a,rx))[0];
 const discovered=specialists[id]&&!secondary?sortedJobs.filter(j=>j.tier!=='base').toSorted((a,b)=>occupationScore(b.id,rx)-occupationScore(a.id,rx)||a.id.localeCompare(b.id))[0]?.id:null;
 return unique([secondary??discovered??primary,primary,...fallback,'hunter','white_mage','knight','monk','black_mage','bard']).slice(0,6);
}
const kit = new Map();
function stockFor(star){
 if(!kit.has(star))kit.set(star,dropRefreshPool(d,star).flatMap(x=>x.defs).filter(x=>!x.unique).toSorted((a,b)=>a.id.localeCompare(b.id)));
 return kit.get(star);
}
function equipKit(g,m,p){
 const job=d.jobsById.get(m.job);
 const star=Math.max(1,p.star+p.offset), defs=stockFor(star);
 m.equip=Object.fromEntries(SLOTS.map(s=>[s,null]));
 for(const slot of ['weapon','body','head','arm','offhand','cloak','accessory1','accessory2']){
   const type=slot.startsWith('accessory')?'accessory':slot==='offhand'?'shield':slot;
   if(slot==='offhand'&&!['knight','paladin','guardian','holy_knight','royal_guard'].includes(m.job))continue;
   const choices=defs.filter(x=>x.slot===type&&x.id!==m.equip.accessory1?.id);
   const preference=x=>type==='weapon'? Number(x.kind===job.startWeapon)*10 : Number(x.armorWeight===job.startArmorWeight);
   choices.sort((a,b)=>preference(b)-preference(a)||a.id.localeCompare(b.id));
   for(const def of choices){
     const r=p.stage===4?2:0, config=d.balance.loot_refresh.rarityFirst;
     const gear=makeGear(g,def.id,{enh:p.enh[0],rarity:r?'rare':'common',armorRulesGeneration:def.armorStatus?1:undefined});
     const trial=introTrialRow(d,def.id), gen=d.dropRefreshRoleIdentityVersion;
     const recipe=craftAccess(d,def)?.recipe, identity=d.dropRefreshFixedIdentity?.get(def.id), role=d.dropRefreshLineups?.get(gen)?.get(def.id);
     Object.assign(gear,{dropRefresh:true,dropRarityGeneration:RARITY_FIRST,dropRarityFill:config.gapFill[r],dropRarityEnhance:config.enhanceGapPerLevel,dropRarityStarOneBase:config.starOneWeaponBase});
     if(trial)gear.introEquipmentTrial=INTRO_EQUIPMENT_V1;
     else{
       gear.craftFixedEffects={...identity,...recipe?.fixedEffects,...role?.fixed};
       if(recipe?.weaponBase!=null)gear.craftWeaponBase=recipe.weaponBase;
       const mul=(def.dropBaseMultiplier??1)*(role?.baseMultiplier??1);
       if(mul!==1)gear.dropBaseMultiplier=mul;
       if(role?.name)gear.dropLineupName=role.name;
       if(role?.element)gear.dropLineupElement=role.element;
     }
     if(canEquip(d,m,slot,gear).ok){m.equip[slot]=gear;break;}
   }
 }
 assert(m.equip.weapon&&equipmentWeight(d,m)?.ok!==false,'inadmissible native gear fixture '+m.job);
}
function learnChain(m,s,chain=new Set()){
 if(isLearned(m,s))return true;
 if(chain.has(s.id))return false;
 const next=new Set([...chain,s.id]);
 for(const dep of s.effect.prerequisites??[]){
  const prev=d.skills.get(dep.id);
  if(!prev||!learnChain(m,prev,next))return false;
  while(learnedSkillLevel(m,prev)<dep.level){
   if(upgradeSkillBlock(d,m,prev))return false;
   upgradeSkill(d,m,prev.id);
  }
 }
 if(learnBlock(d,m,s))return false;
 learnSkill(d,m,s.id);
 return true;
}
function priority(list,rx){
 return list.toSorted((a,b)=>Number(matches(b,rx))-Number(matches(a,rx))||
  Number(a.kind==='passive')-Number(b.kind==='passive')||a.stage-b.stage||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
}
function rekit(g,i,to,p,rx,mode){
 let m=g.party[i];const original=m.job;
 let fees=0, funded=0;
 const switchTo=(target)=>{
   if(m.job===target)return;
   const fee=jobChangeFee(d,m,target);
   const topUp=Math.max(0,fee-g.gold);
   g.gold+=topUp;funded+=topUp;
   fees+=changeJob(d,g,i,target);
   m=g.party[i];
 };
 m.equip=Object.fromEntries(SLOTS.map(s=>[s,null]));
 m.learned=[];m.skillLevels={};m.common=[];m.masteredJobs=[];m.visitedJobs=[original];m.loadout={actions:[],passives:[],ultimate:null};
 const donor= to==='white_mage'?'bard':to==='knight'?'white_mage':'knight';
 if(mode==='inherit'){
   switchTo(donor);m.ap=Math.floor(p.ap*.28);
   const candidates=priority(jobSkills(d,donor,m).filter(s=>!s.isFinal),/cover|ward|heal|barrier|counter|buff/i);
   for(const skill of candidates.slice(0,5))learnChain(m,skill);
 }
 const beforeAP=mode==='inherit'?m.ap:0;
 switchTo(to);m.ap=mode==='inherit'?p.ap-Math.floor(p.ap*.28)+beforeAP:p.ap;
 equipKit(g,m,p);
 const list=priority(jobSkills(d,to,m).filter(s=>!s.isFinal),rx);
 // Legal AP and prerequisite checks gate learning, including an ultimate after prerequisite AP spend.
 for(const s of list)learnChain(m,s);
 for(const s of jobSkills(d,to,m).filter(s=>s.isFinal))learnChain(m,s);
 const cross=mode==='inherit'?priority(jobSkills(d,donor,m).filter(s=>isLearned(m,s)),/cover|ward|heal|barrier|counter|buff/i).slice(0,2):[];
 m.loadout={actions:[],passives:[],ultimate:null};
 for(const s of [...cross,...list,...jobSkills(d,to,m).filter(s=>s.isFinal)]){
   if(isLearned(m,s)&&!equipBlock(d,m,s)&&(s.kind==='passive'||!skillWeaponBlock(d,m,s)))equipSkill(d,m,s.id);
 }
 const ids=[...m.loadout.actions,...m.loadout.passives,...(m.loadout.ultimate?[m.loadout.ultimate]:[])];
 const equipped=ids.map(id=>d.skills.get(id));
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 return {fees,funded,apLeft:m.ap,learned:m.learned.length,actions:m.loadout.actions.length,passives:m.loadout.passives.length,
  ultimateEquipped:Boolean(m.loadout.ultimate),matching:equipped.filter(s=>matches(s,rx)).map(s=>s.id),
  inherited:equipped.filter(s=>s.job!==to).map(s=>s.id),weight:equipmentWeight(d,m)?.total??null,weapon:m.equip.weapon?.id??null};
}
function fresh(p){
 const {game}=fixture(d,p,{supplies:'starter-budget'});
 // All arena clearance prerequisites conditioned explicitly only in this optimized fixture.
 for(const tier of JOB_ARENA_TIERS)grantFixtureArenaJobs(d,game,tier.id);
 assert.equal(availableJobs(d,game).length,50);
 return game;
}
function financeAlchemy(g,star){
 // Explicit conditional two-recipe material allocation, never included in natural-progress data.
 const purchases=[];
 for(const family of ['attack','buff']){
   const recipe=d.alchemyRecipes.find(r=>{const item=d.items.get(r.result);return item?.alchemyV2?.star===star&&item.alchemyV2.family.startsWith(family+'_');});
   if(!recipe)continue;
   const materials=Object.fromEntries(recipe.materials.split('|').map(v=>{const [id,n]=v.split(':');return [id,Number(n)]}));
   for(const [id,n] of Object.entries(materials))g.storage.materials[id]=(g.storage.materials[id]??0)+n;
   g.gold+=Number(recipe.gold);
   if(!canBrew(d,g,recipe))continue;
   brew(d,g,recipe);purchases.push({item:recipe.result,gold:Number(recipe.gold),materials});
 }
 return purchases;
}
const magicIDs=new Set(['fire','water','thunder','ice','earth','wind','light','dark']);
function policy(id,rx){
 return (d,g,b,o,action)=>{
  if(b.turn.i!==0||action.type==='item'||(action.type==='skill'&&/heal|cure|revive/.test(d.skills.get(action.skillId)?.kind??'')))return action;
  const i=b.turn.i;
  const live=b.enemies.flatMap((e,j)=>e.hp>0?[j]:[]);
  if(id==='ultimate'&&o.ultimate&&!o.ultimate.reason) return {type:'skill',skillId:o.ultimate.skill.id,target:live[0]};
  if(id==='alchemy'&&b.round<=3){
   const potion=o.items.find(x=>!x.reason&&x.item.alchemyV2?.family?.startsWith('attack_'));
   if(potion)return {type:'item',itemId:potion.item.id,target:live[0]};
  }
  for(const x of o.skills){
   const s=x.skill;if(x.reason||!matches(s,rx)||s.mp<=0&&b.round>2)continue;
   const kind=targetKind(d,{type:'skill',skillId:s.id},g.party[i],b);
   const setup=/buff|debuff|counter|guard|imbue|summon|ward|cover/.test(s.kind)||/cover|counter|summon|ward|prevent/.test(JSON.stringify(s.effect.rules??{}));
   if(setup&&b.round>2)continue;
   if(!setup&&['heal','heal_all','revive','cure','cure_all','mp_give'].includes(s.kind))continue;
   if(!setup&&!['attack','fixed_damage','delayed','status'].includes(s.kind))continue;
   const element=x.elements?.find(el=>live.some(j=>b.enemies[j].weak?.includes(el)||b.enemies[j].strongWeak?.includes(el)))??x.elements?.[0];
   const target=kind==='ally'?g.party.map((m,j)=>({j,q:m.hp/maxHp(d,m)})).filter(z=>z.j!==i&&z.q>0&&!x.allyTargetReasons?.[z.j]).sort((a,b)=>a.q-b.q)[0]?.j:
     live.find(j=>!x.targetReasons?.[j]&&element&&(b.enemies[j].weak?.includes(element)||b.enemies[j].strongWeak?.includes(element)))??live.find(j=>!x.targetReasons?.[j]);
   if(['ally','enemy'].includes(kind)&&!Number.isInteger(target))continue;
   if(id==='magic'&&s.kind==='attack'&&s.effect.base!=='mag'&&!s.elements?.some(el=>magicIDs.has(el)))continue;
   return {type:'skill',skillId:s.id,target,...(element?{element}:{})};
  }
  return action;
 };
}
const cases=axis==='jobs'?sortedJobs.map(j=>({job:j.id,key:j.id})):
 specs.slice(0,axis==='smoke'?2:undefined).map(s=>({spec:s,key:s[0]}));
for(const [i,c] of cases.entries()){
 if(i%nShard!==idx)continue;
 const stars=axis==='smoke'?[1]:breadth==='screen'?[4]:axis==='jobs'?[1,4,7]:[1,2,3,4,5,6,7];
 const rx=c.spec?.at(-1)??/cover|ward|combat|attack|heal|counter|buff|status|companion/i;
 const preparedJobs=c.spec?jobsFor(c.spec):null;
 for(const star of stars){
  const nodes=d.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending);
  const roleList=['normal','boss'];
  const ps=axis==='smoke'||breadth==='screen'?[2]:[2,4];
  const modes=axis==='jobs'?['own','inherit']:['own'];
  const rates=axis==='smoke'||breadth==='screen'?[.8]:[.65,.8,.95,1];
  for(const stage of ps){
   const p=profiles.find(x=>x.star===star&&x.stage===stage);
   assert(p,'missing standardized reference');
   for(const mode of modes){
    const start=fresh(p);
    const role=preparedJobs??[c.job], loadouts=role.map((j,slot)=>rekit(start,slot,j,p,rx,mode));
    const conditionedRecipes=c.key==='alchemy'?financeAlchemy(start,star):[];
    for(const kind of roleList){
     let pick=null;
     for(const node of nodes){
      const group=formations(d,node,1,salt)[kind];
      if(group.length){pick={node,group};break;}
     }
     if(!pick){console.log(JSON.stringify({kind:'coverage',key:c.key,star,stage,mode,enemyRole:kind,reason:'no authored formation'}));continue;}
     const f=pick.group[0];
     for(const accuracy of rates)for(let j=0;j<samples;j++){
      const seed=seedFor('combat694-tactics',salt,star,stage,kind,j);
      for(const agent of ['basic','tactical']){
       const g=structuredClone(start);
       const foes=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:pick.node.id,floor:f.floor});
       const b=createBattle(d,g,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g),onHitStackingGeneration:activeOnHitStacking(d)});
       const stats=runBattle(d,g,b,seed,accuracy,agent==='basic'?'beginner':'expert',{maxQuestions:180,tactic:agent==='tactical'&&c.spec?policy(c.key,rx):null});
       const {skillUses,...summary}=stats;
       const matching=unique(loadouts.flatMap(x=>x.matching)), inherited=unique(loadouts.flatMap(x=>x.inherited));
       console.log(JSON.stringify({kind:'battle',scope:axis,fixture:'conditional-arena-clear/non-natural',key:c.key,party:g.party.map(m=>m.job),star,stage,mode,accuracy,enemyRole:kind,site:pick.node.id,floor:f.floor,salt,seed,agent,
        loadouts,conditionedRecipes,skillUses,matchingUses:matching.reduce((n,id)=>n+(skillUses[id]??0),0),inheritedUses:inherited.reduce((n,id)=>n+(skillUses[id]??0),0),...summary}));
      }
     }
    }
   }
  }
 }
}
