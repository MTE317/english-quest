// STEP4 counterfactual fixtures only; no mutation of live data or battle rules.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gearDef,maxHp,maxMp,canEquip,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {mintFixedEquipmentBatch} from '../../js/fixed-equipment.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,capacity,usedCapacity,skillWeaponBlock,effectiveSkill} from '../../js/growth.js';
import {enemyStatusTier,enemyCanAct} from '../../js/battle.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {magicStoneRecipeUnlockStar} from '../../js/magic-stone-unlocks.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../../js/magic-stone-unique-data.js';
import {prepareFixture} from '../nightly-20261231/expeditions.mjs';

export const TARGETS={
 map1_old_road:'map1_old_road_knight',map2_old_catacombs:'map2_catacombs_nox',
 map2_stoneguard_pass:'map2_pass_grondel',map2_forest_king_gate:'map2_gate_sylvan',
 map2_windward_trail:'map2_trail_valstorm',map3_coral_shoals:'map3_strong_020',map9_drift_beach:'map9_strong_062',
};
export const ARMS=['upper','weak','status','stones','combined','futureRace','oneStone','statusOneStone'];
const rolePrefs={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],
 thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],
 bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
const offense=new Set(['warrior','thief','black_mage']);
const roleSupport=new Set(['white_mage','bard','knight']);
const uniq=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(r=>[r.id,r]));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sum=o=>Object.values(o??{}).reduce((a,b)=>a+b,0);
const allowedWeak=(e,el)=>e.strongWeak?.includes(el)?2:e.weak?.includes(el)?1:0;
const vulnerable=(data,e,id)=>['★','◎'].includes(enemyStatusTier(data,e,id));
const idsOf=(data,s)=>{
 const st=s?.effect?.st?.[0]; if(!st)return [];
 const id=data.statusEffects.has(st)?st:data.statusByName.get(st)?.id;
 return id?[id]:[];
};
function elementsFor(data,m,skill){
 const e=skill?.effect??{},def=gearDef(data,m.equip.weapon),wt=data.weaponTypes.get(def.kind);
 if(e.element&&e.element!=='best')return [e.element];
 if(e.rules?.choose_element)return e.rules.choose_element;
 if(e.element==='best')return skill.elements?.length?skill.elements:['wind','earth','water'];
 if(!skill||!e.base||e.base==='weapon')return [...new Set([...(wt?.elements??[]),...(def.addedElement?[def.addedElement]:[])])];
 return skill.elements?.length?skill.elements:['none'];
}
export function trainCounter(data,m,target,mode){
 const p=rolePrefs[m.job];
 const priority=s=>{
  if(s.isFinal)return 1000;
  const normal=(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
  // Preserve the healing/support roles. Explicitly diversify the damage and
  // control slots without increasing AP or granting unavailable job skills.
  if(roleSupport.has(m.job)&&['heal','heal_all','cure','cure_all','revive','party_buff','ally_buff'].includes(s.kind))return normal-40;
  if(skillWeaponBlock(data,m,s))return normal+60;
  if(mode.status&&['attack','status'].includes(s.kind)&&idsOf(data,s).some(id=>vulnerable(data,target,id)&&id!=='taunt'))return -15;
  if(mode.weak&&s.kind==='attack'&&elementsFor(data,m,s).some(el=>allowedWeak(target,el)))return -12;
  return normal;
 };
 const skills=jobSkills(data,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let n=0;n<500;n++){
  const learn=skills.find(s=>!learnBlock(data,m,s));if(learn){learnAndEquipSkill(data,m,learn.id);continue;}
  const upgrade=skills.find(s=>!upgradeSkillBlock(data,m,s));if(upgrade){upgradeSkill(data,m,upgrade.id);continue;}
  break;
 }
 const c=capacity(data,m),u=usedCapacity(data,m);assert(u.actions<=c.actions&&u.passives<=c.passives);
}
export function replaceGear(data,g,m,star,target,mode,changes){
 if(mode.upper||mode.lower){
  const slot=offense.has(m.job)?'weapon':Object.keys(m.equip).find(s=>s==='body'||s==='armor'||s==='chest')??'weapon';
  const old=m.equip[slot];if(old){
   const src=data.fixedEquipmentCatalog.get(old.id);
   const candidates=data.fixedEquipmentCatalog.atStar(star+(mode.lower?-1:1)).filter(r=>r.category===src.category&&r.slot===src.slot&&r.subtype===src.subtype&&r.fixed.hands===src.fixed.hands)
    .sort((a,b)=>Number(b.series===src.series)-Number(a.series===src.series)||sum(b.qualityBase[0])-sum(a.qualityBase[0])||a.id.localeCompare(b.id));
   for(const r of candidates){
    const proposed=mintFixedEquipmentBatch(data.fixedEquipmentCatalog,g,[{id:r.id,quality:0}])[0],p=canEquip(data,m,slot,proposed);
    if(p.ok&&!p.returned&&m.lv>=equipmentRequiredLevel(gearDef(data,proposed),data)){
     m.equip[slot]=proposed;changes.push({job:m.job,slot,from:old.id,to:r.id,reason:mode.lower?'lower':'upper'});break;
    }
   }
  }
 }
 // Same-tier weakness-focused warrior weapon swap, leaving learned skill
 // requirements, weight and offhand legality intact. Other jobs use skill choices.
 if(mode.weak&&m.job==='warrior'&&!elementsFor(data,m,null).some(el=>allowedWeak(target,el))){
  let old=m.equip.weapon,src=data.fixedEquipmentCatalog.get(old.id);
  const candidates=data.fixedEquipmentCatalog.atStar(src.star).filter(r=>r.category==='weapon'&&r.fixed.hands===src.fixed.hands&&allowedWeak(target,r.fixed.native_element)&&['sword','greatsword','katana','axe','hammer','fist','spear','whip','scythe','bow','dagger','gun'].includes(r.subtype))
   .sort((a,b)=>sum(b.qualityBase[old.quality])-sum(a.qualityBase[old.quality])||a.id.localeCompare(b.id));
  for(const r of candidates){
   const proposed=mintFixedEquipmentBatch(data.fixedEquipmentCatalog,g,[{id:r.id,quality:old.quality}])[0],p=canEquip(data,m,'weapon',proposed);
   if(!p.ok||p.returned)continue;
   const probe={...m,equip:{...m.equip,weapon:proposed}};
   // Retain all usable learned/loaded skills (do not remove gear restrictions).
   if(m.loadout.actions.some(id=>!skillWeaponBlock(data,m,data.skills.get(id))&&skillWeaponBlock(data,probe,data.skills.get(id))))continue;
   m.equip.weapon=proposed;changes.push({job:m.job,slot:'weapon',from:old.id,to:r.id,reason:'weakness'});break;
  }
 }
 assert(equipmentWeight(data,m).ok);m.hp=maxHp(data,m);m.mp=maxMp(data,m);
}
export function chooseStone(data,g,m,star,node,target,mode,records){
 if(!offense.has(m.job)||(mode.one&&m.job!=='black_mage'))return;
 const group=catalog.weaponGroup(gearDef(data,m.equip.weapon).kind);
 // One low-tier stone per damage dealer. Recipe availability includes the
 // actual ingredient stars and avoids a unique material obtainable only in
 // the target dungeon; synthetic crafting stock, not free natural acquisition.
 const targetRaces=target.types??[];
 const usableElements=new Set([...elementsFor(data,m,null),...m.loadout.actions.map(id=>data.skills.get(id)).filter(s=>s.kind==='attack'&&!skillWeaponBlock(data,m,s)).flatMap(s=>elementsFor(data,m,s))]);
 const candidates=catalog.listItems().filter(i=>i.rank==='low'&&(i.group===group||i.group==='all'))
  .filter(i=>i.exclusive==='race'&&targetRaces.includes(i.target)||i.exclusive==='element'&&allowedWeak(target,i.target)&&usableElements.has(i.target)||i.exclusive==='proc'&&vulnerable(data,target,i.target)&&i.target!=='taunt');
 function record(i){
  const recipe=data.magicStoneRecipesV1.get(i.itemId),unlock=magicStoneRecipeUnlockStar(recipe);
  const unique=recipe.options[0].map(m=>uniq.get(m.id)).filter(Boolean);
  return {i,unlock,unique:unique.map(x=>({name:x.name,sites:x.sites,star:x.minStar})),circular:unique.some(x=>x.sites.every(s=>s===node.id)),score:i.exclusive==='race'?30:i.exclusive==='element'?15+allowedWeak(target,i.target):10};
 }
 const avail=candidates.map(record).filter(x=>mode.future?x.i.exclusive==='race':x.unlock<=star&&!x.circular).sort((a,b)=>b.score-a.score||a.unlock-b.unlock||a.i.itemId.localeCompare(b.i.itemId));
 const best=avail[0];if(!best){records.push({job:m.job,group,unavailable:true,eligibleRace:candidates.filter(i=>i.exclusive==='race').map(i=>record(i))});return;}
 const {i,unlock,unique,circular}=best;
 assert(i.cost<=magicStoneCapacity(m.lv));
 const st=g.magicStoneV1;st.instances.push({uid:'ms:'+st.nextUid++,itemId:i.itemId,ownerMemberId:m.id,slotIndex:0});
 validateMagicStoneLoadout(st.instances.filter(x=>x.ownerMemberId===m.id),{level:m.lv,group});
 records.push({job:m.job,item:i.itemId,kind:i.exclusive,target:i.target,unlock,unique,circular,future:unlock>star||circular});
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
}
export function actionCounter(mode,primary){
 const count=new WeakMap();
 return ({data,game,battle,options,action,slot},diag)=>{
  const m=game.party[slot], base=action.skillId&&data.skills.get(action.skillId);
  // Do not override healing, revival, buffs, defensive commands, items or taunt.
  if(action.type!=='attack'&&!(action.type==='skill'&&['attack','status'].includes(base?.kind)&&!base.effect.rules?.taunt&&!(base.effect.st?.[0]==='taunt')))return null;
  const living=battle.enemies.map((e,j)=>({e,j})).filter(x=>enemyCanAct(x.e));
  const target=living.find(x=>x.e.monsterId===primary)??living.sort((a,b)=>b.e.hp-a.e.hp)[0]; if(!target)return null;
  const candidates=options.skills.filter(o=>!o.reason&&!o.targetReasons?.[target.j]).map(o=>({o,s:effectiveSkill(data,m,o.skill)}));
  const keyMap=count.get(battle)??new Map();count.set(battle,keyMap);
  if(mode.status){
   const valid=candidates.flatMap(({s,o})=>['attack','status'].includes(s.kind)?idsOf(data,s).filter(id=>id!=='taunt'&&vulnerable(data,target.e,id)&&!target.e.statuses?.[id]&&(keyMap.get(id)??0)<2).map(id=>({s,o,id,score:(s.effect.st?.[1]??0)+(s.kind==='attack'?.3:0)})):[]);
   valid.sort((a,b)=>b.score-a.score||a.s.id.localeCompare(b.s.id));
   if(valid.length){const {s,id}=valid[0];keyMap.set(id,(keyMap.get(id)??0)+1);if(diag)diag.policy['status:'+id]=(diag.policy['status:'+id]??0)+1;return {type:'skill',skillId:s.id,target:target.j};}
  }
  if(mode.weak){
   const baseElements=elementsFor(data,m,base),baseTarget=battle.enemies[action.target];if(baseTarget&&baseElements.some(el=>allowedWeak(baseTarget,el)))return null;
   const choices=candidates.filter(({s})=>s.kind==='attack').map(({s})=>({s,els:elementsFor(data,m,s)})).filter(x=>x.els.some(el=>allowedWeak(target.e,el))).map(x=>({...x,score:(x.s.effect.m??1)*(1+.5*Math.max(...x.els.map(e=>allowedWeak(target.e,e))))}));
   choices.sort((a,b)=>b.score-a.score||a.s.id.localeCompare(b.s.id));
   if(choices.length){const s=choices[0].s;if(diag)diag.policy.weak=(diag.policy.weak??0)+1;return {type:'skill',skillId:s.id,target:target.j};}
   if(elementsFor(data,m,null).some(el=>allowedWeak(target.e,el)))return {type:'attack',target:target.j};
  }
  return null;
 };
}
export function counterFixture(data,node,arm,gear){
 assert(ARMS.includes(arm));const star=node.rank,id=TARGETS[node.id],target=data.monsters.get(id);assert(target);
 const mode={upper:['upper','combined'].includes(arm),weak:['weak','combined'].includes(arm),status:['status','combined','statusOneStone'].includes(arm),stones:['stones','combined','futureRace','oneStone','statusOneStone'].includes(arm),one:['oneStone','statusOneStone'].includes(arm),future:arm==='futureRace'};
 const changes=[],stones=[];
 const cfg={fixedGear:gear[star],quality:arm==='combined'?1:0,levelOffset:0,stones:'none',carryProfile:'standard',memo:true,accuracy:.8,seed:791233,profile:'standard',bounty:'skip',recovery:'native',withdraw:false,maxQuestions:300,counterDiagnostics:true};
 if(mode.weak||mode.status)cfg.trainMember=(d,m)=>trainCounter(d,m,target,mode);
 cfg.postBuild=(d,g)=>{for(const m of g.party){replaceGear(d,g,m,star,target,mode,changes);if(mode.stones)chooseStone(d,g,m,star,node,target,mode,stones);}};
 if(mode.weak||mode.status)cfg.actionPolicy=actionCounter(mode,id);
 const fixture=prepareFixture(data,star,cfg);
 // No illegal slot or mismatched group after swaps. All mutations are fixture-only.
 for(const m of fixture.game.party){assert(equipmentWeight(data,m).ok);for(const [slot,item] of Object.entries(m.equip))assert(canEquip(data,m,slot,item).ok);}
 return {fixture,cfg,changes,stones,primary:{id,name:target.name,types:target.types,weak:target.weak,strongWeak:target.strongWeak,statusAffinity:target.statusAffinity}};
}
