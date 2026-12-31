import { supplyJobMaterials } from '../job-material-fixture.mjs';
// Dedicated isolated fixtures, not natural progression and not player saves.
// Probe native menu legality and resolver, then require observed effect evidence.
import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions,battleStats,collectBattleHits,createBattle,expandedChoices,makeEnemy,nextTurn,prepareQuizAction,resolvePending,setPending,targetKind } from '../../js/battle.js';
import { canEquip,equipFromStorage,maxHp,maxMp } from '../../js/character.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { changeJob,effectiveSkill,equipBlock,equipSkill,jobSkills,learnBlock,learnSkill,learnedSkillLevel,memberMods,skillMaxLevel,upgradeSkill,upgradeSkillBlock } from '../../js/growth.js';

import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const defs=data.fixedEquipmentCatalog.models.map(d=>({...d,kind:d.subtype,addedElement:d.fixed.native_element?.split('|').find(x=>['fire','ice','thunder'].includes(x))}));
const makeGear=(g,id)=>makeFixedEquipmentGear(data.fixedEquipmentCatalog,g,id,0);
const all=[...data.skills.values()].filter(s=>s.skillRefreshVersion);
assert.equal(all.length,Number(process.env.EQ13_EXPECTED_SKILL_COUNT ?? 850));
const only=process.argv[2]?.split(',')??[];
const extra=process.env.EQ13_PASSIVE_CONTEXTS;
const supplemental=['1','2','3','4','5','6'].includes(extra);
const onlyIds=new Set(process.env.EQ13_SKILL_IDS?.split(',').filter(Boolean)??[]);
const base=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
const actor=0;
function setup(skill,level,{boss=false,seed=41}={}){
  const g=base(),m=g.party[actor];
  g.unlockedJobs=data.jobs.map(j=>j.id);
  g.gold=100000;
  if(m.job!==skill.job){
    for(const k of Object.keys(m.equip))m.equip[k]=null;
    supplyJobMaterials(data,g,actor,skill.job);
    changeJob(data,g,actor,skill.job);
  }
  m.lv=35;m.ap=100000; // 現行の全強化・奥義習得を含む単体検証用。
  const job=data.jobsById.get(skill.job);
  const need=(skill.id==='V2-gladiator-A09'||extra==='6'&&['V2-gladiator-P03','V2-gladiator-P06'].includes(skill.id))?'sword':skill.effect.weapons?.[0]??job.startWeapon;
  delete m.equip.offhand; m.equip.weapon=null;
  const own=def=>makeGear(g,def.id,{rarity:'common'});
  for(const def of defs){
    if(def.slot!=='weapon'||def.kind!==need||def.star!==3)continue;
    const item=own(def); if(canEquip(data,m,'weapon',item).ok){m.equip.weapon=item;break;}
  }
  if(!m.equip.weapon&&need!=='unarmed') for(const def of defs){
    if(def.slot!=='weapon'||def.kind!==need)continue;
    const item=own(def); if(canEquip(data,m,'weapon',item).ok){m.equip.weapon=item;break;}
  }
  for(const def of defs){
    if(def.slot!=='shield'||def.kind==='great_shield')continue;
    const item=own(def); if(canEquip(data,m,'offhand',item).ok){m.equip.offhand=item;break;}
  }
  if(extra==='6'){
    const inherited={
      'V2-onmyoji-P03':'V2-summoner-A03',
      'V2-beastmaster-P07':'V2-overlord-A06',
      'V2-sword_saint-P06':'V2-gladiator-P07',
    }[skill.id];
    if(inherited){
      const learn=data.skills.get(inherited), equip=structuredClone(m.equip);
      supplyJobMaterials(data,g,actor,learn.job);
      changeJob(data,g,actor,learn.job);
      if(!learnBlock(data,m,learn))learnSkill(data,m,learn.id);
      if(!m.learned.includes(learn.id))return {error:'could not learn legally inherited fixture skill'};
      changeJob(data,g,actor,skill.job);m.equip=equip;
    }
    if(skill.id==='V2-spellblade-P06'){
      const def=[...defs].find(d=>d.slot==='weapon'&&d.kind==='sword'&&['fire','ice','thunder'].includes(d.addedElement));
      if(!def)return {error:'no elemental sword in the master'};
      const gear=own(def);
      if(!canEquip(data,m,'weapon',gear).ok)return {error:'elemental sword not equippable'};
      m.equip.weapon=gear;
    }
  }
  const ownSkills=jobSkills(data,m.job,m).filter(s=>!s.isFinal);
  for(let pass=0;pass<10;pass++) for(const s of ownSkills){
    if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
    if(s.id!==skill.id&&!upgradeSkillBlock(data,m,s))upgradeSkill(data,m,s.id);
  }
  if(!learnBlock(data,m,skill))learnSkill(data,m,skill.id);
  for(let i=1;i<level;i++)if(!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,skill.id);
  if(learnedSkillLevel(m,skill)!==level)return {error:'fixture could not reach the selected skill level'};
  m.loadout={actions:[],passives:[],ultimate:null};
  const equip=equipBlock(data,m,skill);
  if(equip)return {error:equip};
  equipSkill(data,m,skill.id);
  if(extra==='6'&&skill.id==='V2-sword_saint-P06'){
    const id='V2-gladiator-P07';
    if(equipBlock(data,m,data.skills.get(id)))return {error:'sword dual-wield passive not equippable'};
    equipSkill(data,m,id);
    const def=[...defs].find(d=>d.slot==='weapon'&&d.kind==='sword'&&d.star===3);
    m.equip.offhand=null;
    m.equip.weapon=own(def);
    const other=own(def);
    g.storage.gear.push(other);
    if(!canEquip(data,m,'offhand',other).ok)return {error:'offhand not valid'};
    equipFromStorage(data,g,m,'offhand',other.uid);
  }
  g.party.forEach((a,i)=>{a.hp=Math.max(1,Math.floor(maxHp(data,a)*.55));a.mp=i===actor?maxMp(data,a):Math.floor(maxMp(data,a)*.45);});
  const kinds=skill.effect.rules?.condition_damage?.flatMap(c=>c.types??[])??[];
  const match=kinds.length?[...data.monsters.values()].find(x=>x.types?.some(t=>kinds.includes(t))):null;
  const archetypes=[match?.id??'slime','slime','slime'];
  g.items={potion:3,ether:3,revive_salts:3};
  const enemies=archetypes.map((id,i)=>({...makeEnemy(data,id),hp:4000-i*500,maxHp:6500,evasion:0,boss:boss&&i===0}));
  const create = (g,enemies)=>createBattle(data,g,{horizonMpBudget:horizonAllowance(data,g),firstBattle:true,enemies,seed});
  const b=create(g,structuredClone(enemies));
  b.round=1;
  m.ultimateGauge=100;
  m.mp=maxMp(data,m);
  if(skill.kind==='revive'||skill.effect.rules?.revive||skill.effect.rules?.sovereign?.revive)g.party[2].hp=0;
  return {g,m,b,skill,enemies,seed};
}
function open(f){
  f.b.turn=null;
  f.b.queue=[{side:'ally',i:actor}];
  assert.deepEqual(nextTurn(data,f.g,f.b),{side:'ally',i:actor});
  return prepareQuizAction(data,f.g,f.b);
}
function read(f){
  const {g,b}=f;
  return {party:g.party.map(m=>[m.hp,m.mp]),gold:g.gold,items:g.items,materials:g.storage.materials,
    enemies:b.enemies.map(({hp,mp,statuses,buffs,debuffs,masterEffects,curseMarks,civicMarks,industryResists,masterDebuffs,gardenMarks,weak,stolen})=>
      ({hp,mp,statuses,buffs,debuffs,masterEffects,curseMarks,civicMarks,industryResists,masterDebuffs,gardenMarks,weak,stolen})),
    allies:b.allies.map(({advancedAction,masterOpportunity,normalSkillReady,lastMasterAttack,...gameplay})=>gameplay),
    mechanics:b.allies.map(a=>Object.fromEntries(Object.entries(a).filter(([k])=>
      /^(masterEffects|buffs|statuses|puppet|machine|companion|clones|supply|industryPrep|industryReplace|weaponEnchant|loaded|imbue|stance|cover|ward|focus|markedPartyDamage|prayer|reagents|dish|relic|jump|song|dance|rhythm|anger|soul|tacticsShieldCounter|tacticsTarget|duel|decoy|familiar|strategistOrder|shield|barrier|magicShield)$/.test(k)))),
    targets:g.party.map((m,i)=>i===actor?[m.hp]:[m.hp,m.mp]),
    shared:{...(process.env.EQ13_EXPANSION_CONTEXT==='1'?{queue:b.queue,dawn:b.dawn}:{}),field:b.field,partyBuffs:b.partyBuffs,delayed:b.delayed,meal:b.gardenMealQueue,forecast:b.natureForecasts,horizon:b.horizonForecasts,partySong:b.partySong,budget:b.horizonMpBudget},
    knowledge:g.catalog?.affinities};
}
function probe(f, action){
  const {g,m,b,skill}=f;
  const before=structuredClone(read(f)), mp=m.mp, ex=m.ultimateGauge;
  let r;
  const events=collectBattleHits(b,()=>{
    setPending(b,action,{answerIndex:0,wordId:'step13-probe'});
    r=resolvePending(data,g,b,true);
  },{recoveries:true});
  return {blocked:r?.blocked??null,events,mp:mp-m.mp,ex:ex-m.ultimateGauge,
    changed:Object.keys(before).filter(k=>!equal(before[k],read(f)[k])),log:b.log.slice(-5)};
}
function preparePriority(f){
  const {skill,g,m,b}=f, suffix=skill.id.slice(-3);
  const nativeSetup=(kind, options={})=>{
    const id='V2-'+skill.job+'-'+kind;
    const prep=data.skills.get(id);
    if(!prep||equipBlock(data,m,prep))return false;
    equipSkill(data,m,id);
    try{
      if(!open(f))return false;
      const entry=actionOptions(data,g,b,actor).skills.find(x=>x.skill.id===id);
      if(!entry||entry.reason)return false;
      const a={type:'skill',skillId:id,target:0,...(entry.elements?.length?{element:entry.elements[0]}:{}),...options};
      return !probe({...f,skill:prep},a).blocked;
    }finally{
      m.loadout.actions=m.loadout.actions.filter(x=>x!==id);
      m.mp=maxMp(data,m);m.ultimateGauge=100;
    }
  };
  if(skill.job==='puppeteer'&&['A02','A03','A04','A05','A06','A08','A09'].includes(suffix)){
    if(nativeSetup('A01')&&suffix==='A05'&&b.allies[actor].puppet)b.allies[actor].puppet.hp=1;
  }
  if(skill.job==='machinist'&&['A02','A03','A04','A06','A07','A08','A09'].includes(suffix)){
    if(nativeSetup('A01')&&suffix==='A07'&&b.allies[actor].machine)b.allies[actor].machine.hp=1;
  }
  if(skill.job==='archaeologist'&&['A05','A08','A09'].includes(suffix))nativeSetup('A01');
  const matrix={
    'bard-A09':'A01','paladin-A05':'A02','berserker-A04':'A03','berserker-A05':'A03',
    'elementalist-A07':'A01','elementalist-A08':'A01','ninja-A02':'A01',
    'dancer-A06':'A01','dancer-A09':'A01','witch-A05':'A02','witch-A07':'A02','witch-A09':'A02',
    'gladiator-A07':'A01','spellblade-A06':'A01','spellblade-A07':'A01','druid-A04':'A01',
    'bounty_hunter-A07':'A01','necromancer-A02':'A01','necromancer-A09':'A01',
    'astrologer-A06':'A01','astrologer-A07':'A01','beastmaster-A03':'A01','beastmaster-A04':'A01',
    'beastmaster-A05':'A01','beastmaster-A06':'A01','beastmaster-A09':'A01',
    'jester-A03':'A01','jester-A07':'A01','jester-A08':'A01','jester-A09':'A01','cook-A06':'A03',
  };
  const key=skill.job+'-'+suffix, method=matrix[key];
  if(method)nativeSetup(method);
  if(key==='berserker-A04'){
    const rage=data.skills.get('V2-berserker-P01');
    if(!equipBlock(data,m,rage))equipSkill(data,m,rage.id);
    WeaponAttack(f);
    m.mp=maxMp(data,m);
  }
  if(f.passiveId==='V2-cook-P04'&&/^A0[345789]$/.test(suffix))nativeSetup('A01');
  if(extra==='4'&&suffix!=='A01'){
    if(skill.job==='ninja'&&f.passiveId==='V2-ninja-P01')nativeSetup('A01');
    if(skill.job==='bounty_hunter'&&/^V2-bounty_hunter-P0[134]$/.test(f.passiveId??''))nativeSetup('A01');
    if(skill.job==='gladiator'&&/^V2-gladiator-P0[14]$/.test(f.passiveId??''))nativeSetup('A01');
    if(skill.job==='alchemist'&&f.passiveId==='V2-alchemist-P03')nativeSetup('A01');
    if(skill.job==='spellblade'&&f.passiveId==='V2-spellblade-P06')nativeSetup('A01');
    if(skill.job==='beastmaster'&&/^V2-beastmaster-P0[467]$/.test(f.passiveId??''))nativeSetup('A01');
  }
  if(extra==='4'&&skill.job==='druid'&&f.passiveId==='V2-druid-P05'&&suffix!=='A07')nativeSetup('A07');

  // Controlled target states; the audited action still must pass native gates.
  if(key==='beastmaster-A06'&&b.allies[actor].companion)b.allies[actor].companion.hp=1;
  if(key==='jester-A07'&&b.allies[actor].decoy)b.allies[actor].decoy.hp=1;
  if(key==='apothecary-A10')b.enemies[0].statuses.poison={turns:3,n:1};
  const toCure={
    'apothecary-A02':'poison','apothecary-A03':'blind','shrine_maiden-A06':'poison',
    'shrine_maiden-A12':'doom','saint-A04':'poison',
  }[key];
  if(toCure)b.allies[1].statuses[toCure]={turns:3,n:1};
  // Current explicit cure rules: set an eligible condition in the fixture.
  if(['cure','cure_all'].includes(skill.kind)&&skill.effect.rules?.cure_statuses?.length){
    const targets=skill.effect.tgt==='self'?[actor]:skill.kind==='cure_all'?[1,2]:[1];
    const current=effectiveSkill(data,m,skill);
    const ids=current.effect.rules.cure_statuses.slice(0,Math.min(2,current.effect.rules.cure_limit??1));
    for(const i of targets)for(const id of ids)b.allies[i].statuses[id]={turns:3,n:1};
  }
  if(['gambler-A03','dragoon-A06'].includes(key)){
    const id='V2-'+skill.job+'-A02';
    if(!equipBlock(data,m,data.skills.get(id)))equipSkill(data,m,id);
  }
}
function active(f,prep=true){
  const {g,m,b,skill}=f;
  if(prep)preparePriority(f);
  if(!open(f))return {result:'not-tested',reason:'actor cannot act'};
  // Controlled prerequisites for expansion endpoints. The actual action must
  // still pass the live menu and pending-action resolver, including its choice.
  if(process.env.EQ13_EXPANSION_CONTEXT==='1'&&skill.id.endsWith('-A90')){
    const a=b.allies[actor];
    b.queue=g.party.flatMap((p,i)=>i!==actor&&p.hp>0?[{side:'ally',i}]:[]);
    if(skill.job==='berserker'){
      const rage=data.skills.get('V2-berserker-P01');
      if(!equipBlock(data,m,rage))equipSkill(data,m,rage.id);
      a.anger=3;
    }
    if(skill.job==='samurai')a.stance={mode:'attack',values:{}};
    if(skill.job==='gladiator'){a.tacticsTarget={target:0,remaining:3};a.hurtBy={1:b.round-1};}
    if(skill.job==='spellblade')a.weaponEnchant={remaining:3,element:'fire'};
    if(skill.job==='puppeteer')a.puppet={stance:'attack',hp:100,maxHp:100,remaining:3,stagecraft:true};
    if(skill.job==='machinist')a.machine={industry:true,hp:100,maxHp:100,remaining:3,mode:'attack',modeBonus:0,base:100};
    if(skill.job==='sword_saint')a.legendChain={id:'V2-sword_saint-A01',count:3};
    if(skill.job==='demon_lord')a.echoMp=30;
    if(skill.job==='sage')a.bridgeElement='fire';
    if(skill.job==='shrine_maiden')b.allies[1].statuses.sleep={turns:2};
    if(skill.job==='apothecary')b.enemies[0].statuses.poison={turns:3,potency:1,n:1,actor};
    if(skill.job==='druid')b.allies[1].masterEffects.seed={source:actor,remaining:3,regen:{amount:5,trigger:'end'}};
    if(skill.job==='saint')g.party[2].hp=0;
    if(skill.job==='white_mage')m.hp=g.party[1].hp=1;
  }
  const a=actionOptions(data,g,b,actor),entry=skill.isFinal?a.ultimate:a.skills.find(x=>x.skill.id===skill.id);
  if(!entry||entry.reason)return {result:'not-tested',reason:entry?.reason||'not offered'};
  const action={type:'skill',skillId:skill.id};
  if(entry.elements?.length)action.element=f.probeElement&&entry.elements.includes(f.probeElement)?f.probeElement:entry.elements[0];
  if(extra==='5'&&f.passiveId==='V2-ninja-P01'&&entry.optionalClone)action.consumeClone=true;
  if(['2','3','4','5','6'].includes(extra)&&f.passiveId==='V2-black_mage-P01')action.boost=Boolean(entry.boost);
  const resource=entry.natureChoices?.[0];
  if(resource)action.resourceIndex=resource.index;
  const enemyReasons={...entry.targetReasons,...resource?.targetReasons};
  if([...entry.itemChoices,...entry.civicItems].length)action.itemId=[...entry.itemChoices,...entry.civicItems][0].id;
  const r=skill.effect.rules??{}, t=targetKind(data,action,m,b);
  if(r.proxy_attack||r.civic_transfer||r.move_blessing)action.sourceTarget=1;
  if(t==='ally'||t==='allies')action.target=[1,2,3,4,5,actor].find(i=>g.party[i].hp>0&&!entry.allyTargetReasons?.[i]&&i!==action.sourceTarget)??-1;
  else if(t==='ko_ally')action.target=2;
  else if(t==='self')action.target=actor;
  else action.target=b.enemies.findIndex((x,i)=>x.hp>0&&!enemyReasons[i]);
  if(r.proxy_attack)action.secondaryTarget=action.target;
  if(action.target<0)return {result:'not-tested',reason:'no eligible fixture target',targetKind:t};
  if(skill.effect.select_targets)action.targets=b.enemies.flatMap((x,i)=>x.hp>0&&!entry.targetReasons?.[i]?[i]:[]).slice(0,skill.effect.target_limit??3);
  if(process.env.EQ13_EXPANSION_CONTEXT==='1'&&skill.id.endsWith('-A90')){
    const current=effectiveSkill(data,m,skill);
    Object.assign(action,expandedChoices(data,g,b,actor,current)?.[0]?.fields??{});
  }
  const oldStatus=b.allies.map(a=>Object.keys(a.statuses??{}));
  const effect=probe(f,action);
  const cured=oldStatus.flatMap((ids,i)=>ids.filter(id=>!b.allies[i].statuses?.[id]).map(id=>({i,id})));
  const cureObserved=['cure','cure_all'].includes(skill.kind)&&cured.length>0;
  return {result:effect.blocked?'needs-target-check':effect.events.length||effect.changed.some(k=>!['party','allies'].includes(k))||cureObserved?'effect-observed':'resolver-only',targetKind:t,effect,...(cureObserved?{cured}:{})};
}
// A supplementary fixture sets both twins to an explicitly listed combat state.
// Only behavior after a real action (or a real equip transaction) is evidence.
function conditionContext(p,kind){
  const rules=p.auditedPassive.effect.rules??{};
  const id=p.auditedPassive.id;
  const a=p.b.allies[actor],e=p.b.enemies[0];
  const targetStatus=id=>{e.statuses[id]={turns:3,n:1,actor};};
  if(kind==='context'){
    if(id==='V2-thief-P09')e.lastOpportunityRound=p.b.round;
    for(const r of [...rules.condition_damage??[],...rules.condition_target_crit??[]]){
      if(r.when==='target_def_down')e.debuffs.def=[.25,3];
      if(r.when==='target_def_buff')e.buffs.def=[.25,3];
      if(r.when==='target_hp_below')e.hp=Math.max(300,Math.floor(e.maxHp*r.threshold*.75));
      if(['target_status','any_enemy_status'].includes(r.when))targetStatus(r.statuses?.[0]??'poison');
      if(r.when==='hp_below')p.m.hp=Math.max(1,Math.floor(maxHp(data,p.m)*r.threshold*.7));
      if(r.when==='self_status')a.statuses[r.statuses?.[0]??'poison']={turns:3,n:1};
    }
    if(rules.legendFirst?.whenKo||rules.sovereign_passive?.healDown)p.g.party[2].hp=0;
    if(rules.legendFirst?.whenLow||rules.low_hp_healing||rules.arcana_low_target_healing||rules.sovereign_passive?.healLow)
      p.g.party[1].hp=Math.floor(maxHp(data,p.g.party[1])*.1);
    if(rules.cure_heal_frac)p.b.allies[1].statuses.poison={turns:3,n:1};
    if(rules.mp_boost||rules.normal_weak_mp||rules.sovereign_passive?.magicWeaponMp)
      p.m.mp=Math.floor(maxMp(data,p.m)*.65);
  }
  if(['4','6'].includes(extra)&&kind==='context'){
    if(id==='V2-executioner-P06')targetStatus('bleed');
    if(extra==='6'&&['V2-dancer-P04','V2-alchemist-P05'].includes(id)){
      for(const e of p.b.enemies){e.statusAffinity={...e.statusAffinity,charm:'〇',petrify:'〇'};e.boss=false;}
      if(id==='V2-alchemist-P05')p.m.mp=maxMp(data,p.m);
    }
    if(id==='V2-astrologer-P06')e.redesignCharge={round:p.b.round+1,targets:[actor],skill:{targets:1,kind:'attack',magic:true,element:'light'}};
    if(id==='V2-spellblade-P07'&&p.m.equip.weapon)p.m.equip.weapon.dropLineupElement='fire';
  }
  if(kind==='weak') {
    // Ice, pierce and flexible elements all use the same real weak-point path.
    e.weak=[...data.elements.keys()].filter(el=>el!=='none'); e.immune=[]; e.resist=[];
    p.m.mp=Math.floor(maxMp(data,p.m)*.45);
  }
}
function passive(f){
  const twin=g=>{
    const m=g.party[actor],b=createBattle(data,g,{enemies:structuredClone(f.enemies),seed:f.seed,firstBattle:true,horizonMpBudget:horizonAllowance(data,g)});
    b.round=1;
    return {...f,g,m,b};
  };
  const subject=structuredClone(f.g), control=structuredClone(f.g);
  control.party[actor].loadout.passives=control.party[actor].loadout.passives.filter(id=>id!==f.skill.id);
  const left=twin(subject),right=twin(control);
  const stat=p=>({stats:battleStats(data,p.g,p.b,actor),mod:memberMods(data,p.m)});
  const special=f.skill.id;
  if(supplemental){
    const types=f.skill.effect.dual_wield_types??[];
    if(types.length){
      const candidates=[...defs].filter(d=>d.slot==='weapon'&&types.includes(d.kind)&&d.star<=3);
      for(const def of candidates){
        const pair=[left,right].map(p=>({...p,g:structuredClone(p.g)}));
        for(const p of pair){
          p.m=p.g.party[actor];p.m.equip.offhand=null;
          p.m.equip.weapon=makeGear(p.g,def.id,{rarity:'common'});
          p.g.storage.gear=[makeGear(p.g,def.id,{rarity:'common'})];
          p.b=createBattle(data,p.g,{enemies:structuredClone(f.enemies),seed:f.seed,firstBattle:true,horizonMpBudget:horizonAllowance(data,p.g)});
        }
        const [L,R]=pair, [a,b]=pair.map(p=>canEquip(data,p.m,'offhand',p.g.storage.gear[0]));
        if(!a.ok||b.ok)continue;
        equipFromStorage(data,L.g,L.m,'offhand',L.g.storage.gear[0].uid);
        const X=WeaponAttack(L),Y=WeaponAttack(R);
        if(X&&Y&&X.events.filter(x=>x.damage>0).length>Y.events.filter(x=>x.damage>0).length)
          return {result:'effect-observed',triggerAction:'equip transaction and native offhand damage',entryEvidence:[],normalAttackEvidence:true,impact:{with:X.events,without:Y.events}};
      }
    }
    for(const kind of ['context','weak']){
      const L=twin(structuredClone(subject)),R=twin(structuredClone(control));
      for(const p of [L,R]){p.auditedPassive=f.skill;conditionContext(p,kind);}
      const X=WeaponAttack(L),Y=WeaponAttack(R);
      const effect=(p,v)=>v&&{events:v.events,mp:v.mp,enemy:p.b.enemies.map(e=>e.statuses),hp:p.g.party[actor].hp};
      if(X&&Y&&!equal(effect(L,X),effect(R,Y)))
        return {result:'effect-observed',triggerAction:'matched normal attack under '+kind,entryEvidence:[],normalAttackEvidence:true,impact:{with:effect(L,X),without:effect(R,Y)}};
    }
  }
  for(const p of [left,right]){
    if(special==='V2-dark_knight-P04')p.m.hp=Math.floor(maxHp(data,p.m)*.25);
    if(special==='V2-dark_knight-P08')p.b.enemies[0].statuses.fear={turns:3,n:1};
  }
  if(['2','3','4','5','6'].includes(extra)){
    const rules=f.skill.effect.rules??{};
    const cover=rules.cover||rules.on_cover||rules.cover_damage_cut||rules.legendFirst?.coverStrike&&special!=='V2-hero-P03';
    const last=rules.endure||rules.sovereign_passive?.selfWard;
    const newChains=['4','6'].includes(extra)&&({
      'V2-ninja-P04':['A01'],'V2-witch-P04':['A02'],'V2-gladiator-P03':['A09'],'V2-gladiator-P04':['A01'],
      'V2-gladiator-P06':['A09'],'V2-druid-P03':['A07'],'V2-bounty_hunter-P04':['A01'],'V2-beastmaster-P04':['A01','A05'],
      'V2-sage-P04':['A01'],'V2-samurai-P04':['A02'],'V2-hero-P03':['A02'],
      'V2-astrologer-P05':['A01'],'V2-gladiator-P05':extra==='6'?[]:['A03'],
    }[special]);
    const incoming=cover||last||newChains||['4','6'].includes(extra)&&rules.hit_weapon_next||rules.condition_cut||rules.legendFirst?.magicCut||rules.legendFirst?.darkFireResist
      ||rules.sea_resist||rules.arcana_resist||rules.soul_dark_resist||rules.type_source_cut||rules.status_resist;
    if(incoming){
      const modes=cover?['cover']:last?['lethal']:['magic','physical'];
      for(const mode of modes){
        const L=twin(structuredClone(subject)),R=twin(structuredClone(control));
        const attack=p=>{
          const e=p.b.enemies[0], a=p.b.allies[actor];
          let incomingIndex=0;
          e.skillProfile=undefined;e.tactics=undefined;e.boss=false;
          e.sureHit=!(extra==='6'&&special==='V2-gladiator-P05');
          if(extra==='6'&&special==='V2-gladiator-P05')a.buffs.eva=[.55,2];
          e.status=rules.status_resist?(extra==='4'?'blind':'poison'):null;e.statusRate=rules.status_resist ? (extra==='4' ? .55 : .4) : 0;
          e.magicRate=mode==='magic'?1:0;e.mp=100;
          e.attackElement=rules.legendFirst?.darkFireResist||rules.soul_dark_resist?'dark':rules.sea_resist?.elements[0]??rules.arcana_resist?.elements[0]??(mode==='magic'?'fire':'slash');
          e.str=e.mag=mode==='lethal'?5000:125;
          if(rules.type_source_cut)e.types=[rules.type_source_cut.type];
          p.g.party.forEach((m,i)=>{m.hp=i===actor?maxHp(data,m):0;});
          p.m.mp=maxMp(data,p.m);
          if(newChains){
            if(['V2-beastmaster-P04','V2-hero-P03'].includes(special)){
              p.g.party[1].hp=Math.floor(maxHp(data,p.g.party[1])*.55);
              e.statuses.taunt={actor:1,turns:3,n:1};
            }
            if(special==='V2-sage-P04'&&mode==='magic')e.attackElement='fire';
            for(const suffix of newChains){
              const skill=data.skills.get('V2-'+f.skill.job+'-'+suffix);
              p.m.loadout.actions=[];
              if(!skill||equipBlock(data,p.m,skill))return null;
              equipSkill(data,p.m,skill.id);p.skill=skill;
              const result=active(p,false);
              if(!result.effect||result.effect.blocked)return null;
            }
            if(special==='V2-hero-P03'&&a.masterCover?.targetIndex!==undefined){
              e.statuses.taunt={actor:a.masterCover.targetIndex,turns:3,n:1};
            }
            p.b.turn=null;
            if(special==='V2-gladiator-P04'&&p.b.enemies[1]) {
              incomingIndex=1;
              Object.assign(p.b.enemies[1],{skillProfile:undefined,tactics:undefined,boss:false,sureHit:true,magicRate:e.magicRate,mp:e.mp,attackElement:e.attackElement,str:e.str,mag:e.mag});
            }
          }
          if(rules.condition_cut?.some(x=>x.when==='self_status'))a.statuses.poison={turns:3,n:1};
          if(special==='V2-knight-P06'){
            const d=[...defs].find(x=>x.slot==='shield'&&x.kind==='great_shield');
            p.m.equip.offhand=null;
            const shield=makeGear(p.g,d.id,{rarity:'common'});
            if(!canEquip(data,p.m,'offhand',shield).ok)return null;
            p.m.equip.offhand=shield;
          }
          if(mode==='cover'){
            const ally=p.g.party[1];ally.hp=Math.floor(maxHp(data,ally)*.2);
            e.statuses.taunt={actor:1,turns:3,n:1};
            if(special!=='V2-knight-P01'){
              const id='V2-knight-P01';
              const help=data.skills.get(id);
              if(!help||equipBlock(data,p.m,help))return null;
              equipSkill(data,p.m,id);
            }
          }
          p.b.queue=[{side:'enemy',i:incomingIndex},{side:'ally',i:actor}];
          const hits=collectBattleHits(p.b,()=>nextTurn(data,p.g,p.b),{recoveries:true});
          return {hits,hp:p.g.party.map(m=>m.hp),def:a.masterEffects[special],effects:a.statuses,endured:a.endured,
            coverTicket:special==='V2-hero-P03'?a.legendCoverTicket:undefined,
            companionHp:special==='V2-beastmaster-P04'?a.companion?.hp??0:undefined,
            detail:(rules.legendFirst?.coverStrike||['4','6'].includes(extra)&&rules.hit_weapon_next)&&p.m.hp>0?WeaponAttack(p)?.events:undefined};
        };
        const a=attack(L),b=attack(R);
        if(a&&b&&(a.hits.length||b.hits.length||special==='V2-beastmaster-P04'&&a.companionHp!==b.companionHp)&&!equal(a,b))return {
          result:'effect-observed',triggerAction:'matched actual enemy hit: '+mode,
          entryEvidence:[],impact:{with:a,without:b}};
      }
    }
  }
  if(['3','4','5','6'].includes(extra)){
    const rules=f.skill.effect.rules??{};
    const firstSpeed=rules.first_spd??rules.tactics_first_speed;
    if(firstSpeed){
      const order=(g,mul)=>{
        const p=twin(structuredClone(g)), st=battleStats(data,p.g,p.b,actor);
        p.b.round=0;p.b.queue=[];
        p.b.enemies[0].spd=Math.round(st.spd*mul);
        const turn=nextTurn(data,p.g,p.b);
        return [turn,...p.b.queue].filter(Boolean).map(({side,i})=>[side,i]);
      };
      for(const rate of [1.05,1.12,1.2,1.3,1.4]){
        const X=order(subject,rate), Y=order(control,rate);
        if(!equal(X,Y)) return {result:'effect-observed',triggerAction:'actual first-round speed order near breakpoint',
          entryEvidence:[],impact:{with:X,without:Y}};
      }
    }
    const kill=Boolean(rules.soul_on_kill||rules.soul_kill_mp||rules.sea_kill_str||rules.sea_own_next_attack
      ||rules.sea_ally_next_attack||rules.sovereign_passive?.killRally);
    if(kill){
      const onKill=g=>{
        const p=twin(structuredClone(g));p.b.enemies[0].hp=1;p.m.mp=Math.floor(maxMp(data,p.m)*.35);
        const first=WeaponAttack(p), a=p.b.allies[actor];
        if(!first||p.b.enemies[0].hp!==0)return null;
        const follow=open(p)?probe(p,{type:'attack',target:1}):null;
        return {mp:first.mp, soul:a.soul, buffs:a.masterEffects, party:p.b.allies.map(x=>x.masterEffects),
          damage:follow?.events};
      };
      const X=onKill(subject),Y=onKill(control);
      if(X&&Y&&!equal(X,Y)) return {result:'effect-observed',triggerAction:'native finishing blow and following action',entryEvidence:[],impact:{with:X,without:Y}};
    }
    const sequences={
      ...['5','6'].includes(extra)?{
        'V2-bard-P04':[['A04','attack']],
        'V2-samurai-P01':[['A01','A02','A08'],['A02','A01','A03']],
        'V2-ninja-P01':[['A01','A08']],
        'V2-dragoon-P01':[['A02','attack']],
        'V2-dragoon-P05':[['A02','attack']],
        'V2-ascetic-P01':[['A02','A03','A02'],['A01','A02','A01']],
        'V2-necromancer-P04':[['A01','A02','A03']],
        'V2-beastmaster-P06':[['A01','attack']],
        'V2-beastmaster-P07':extra==='6'?[['V2-overlord-A06']]:[['A01','A07'],['A01','attack']],
        'V2-gambler-P05':[['A02','A01'],['A06','A01']],
        'V2-sage-P01':[['A01:ice','A04:fire'],['A03:ice','A08:fire']],
        'V2-overlord-P02':[['other','A01']],
        'V2-overlord-P05':[['other','other']],
        'V2-pirate-P05':[['other-kill','A01']],
        'V2-warrior_monk-P05':[['A01','attack'],['A05','attack'],['A05','A08']],
        'V2-spellblade-P06':extra==='6'?[['A09']]:[['A01','A05'],['A01','A07']],
        ...extra==='6'?{'V2-onmyoji-P03':[['V2-summoner-A03']]}:{},
      }:{},
      'V2-monk-P01':[['A01','A02','A01'],['A03','A05','A03']],
      'V2-bard-P02':[['A01','A02'],['A04','A03'],['A03','A04']],
      ...['5','6'].includes(extra)?{}:{'V2-samurai-P01':[['A01','A02','A03'],['A02','A01','A03']]},
      'V2-warrior_monk-P01':[['A01','A02','A01'],['A02','A04','A02']],
      ...extra==='6'?{}:{'V2-warrior_monk-P05':[['A02','A01'],['A04','A02']]},
      'V2-onmyoji-P01':[['A01','A02','A01'],['A02','A01','A02']],
      'V2-beastmaster-P05':[['A01','A03'],['A01','A04'],['A01','A09']],
      'V2-sword_saint-P02':[['A01','A01']],
      'V2-sword_saint-P01':[['A01','A01','A01']],
      'V2-sword_saint-P03':[['A01','A01','A01']],
      'V2-sword_saint-P05':[['A01','A01','A01']],
      'V2-sage-P05':[['A01','A02','A01'],['A03','A04','A05']],
      'V2-sage-P06':[['A01','A02','A01'],['A03','A04','A05']],
    };
    for(const sequence of sequences[special]??[]){
      const execute=g=>{
        const p=twin(structuredClone(g)), outputs=[];
        p.passiveId=special;
        if(extra==='5'&&['V2-bard-P04','V2-dragoon-P01'].includes(special)){
          p.m.hp=Math.floor(maxHp(data,p.m)*.18);
        }
        for(const entry of sequence){
          const [suffix,element]=entry.split(':');p.probeElement=element;
          if(suffix==='attack'){
            const hit=WeaponAttack(p);if(!hit||hit.blocked)return null;
            outputs.push({events:hit.events,mp:hit.mp,mechanics:read(p).mechanics,health:p.g.party.map(m=>m.hp)});
            continue;
          }
          if(suffix==='other'||suffix==='other-kill'){
            if(suffix==='other-kill')p.b.enemies[0].hp=1;
            p.b.turn=null;p.b.queue=[{side:'ally',i:1}];
            if(nextTurn(data,p.g,p.b)?.i!==1||!prepareQuizAction(data,p.g,p.b))return null;
            const hit=probe(p,{type:'attack',target:0});
            if(hit.blocked)return null;
            outputs.push({events:hit.events,mp:hit.mp,mechanics:read(p).mechanics,health:p.g.party.map(m=>m.hp)});
            continue;
          }
          const s=data.skills.get(suffix.startsWith('V2-')?suffix:'V2-'+f.skill.job+'-'+suffix);
          p.m.loadout.actions=[];
          if(!s||equipBlock(data,p.m,s))return null;
          equipSkill(data,p.m,s.id);
          p.skill=s;
          const r=active(p,false);
          if(!r.effect||r.effect.blocked)return null;
          outputs.push({events:r.effect.events,mp:r.effect.mp,
            fear:special==='V2-beastmaster-P05'?p.b.enemies.map(e=>Boolean(e.statuses.fear)):undefined,mechanics:read(p).mechanics,health:extra==='5'?p.g.party.map(m=>m.hp):undefined});
        }
        return outputs;
      };
      const X=execute(subject),Y=execute(control);
      if(X&&Y&&!equal(X,Y))return {result:'effect-observed',triggerAction:'native skill sequence '+sequence.join('/'),entryEvidence:[],impact:{with:X,without:Y}};
    }
  }
  const wearing=stat(left), ctrl=stat(right);
  const diffs=Object.keys(wearing.stats).filter(k=>!equal(wearing.stats[k],ctrl.stats[k]));
  const ruleMods=Object.keys(wearing.mod).filter(k=>!equal(wearing.mod[k],ctrl.mod[k]));
  const beforeLeft=structuredClone(read(left)), beforeRight=structuredClone(read(right));
  const visible=(a,b)=>!equal(a.events,b.events) || a.mp!==b.mp;
  const keys=['mechanics','shared','targets','enemies'];
  const entryEvidence=keys.filter(k=>!equal(beforeLeft[k],beforeRight[k]));
  const a=WeaponAttack(left), b=WeaponAttack(right);
  const delta=a&&b&&visible(a,b);
  const measurable={statKeys:diffs,modKeys:ruleMods,entryEvidence,normalAttackEvidence:delta};
  if(diffs.length||delta||entryEvidence.length)return {result:'effect-observed',...measurable};
  for(const frac of [.2,.8]){
    const L=twin(structuredClone(subject)),R=twin(structuredClone(control));
    const incoming=p=>{
      p.g.party.forEach((m,i)=>{m.hp=i===actor?Math.ceil(maxHp(data,m)*frac):0;});
      p.m.mp=Math.floor(maxMp(data,p.m)*frac);
      p.b.queue=[{side:'enemy',i:0},{side:'ally',i:actor}];
      return collectBattleHits(p.b,()=>nextTurn(data,p.g,p.b),{recoveries:true});
    };
    const a=incoming(L),b=incoming(R);
    if(!equal(a,b))return {result:'effect-observed',...measurable,triggerAction:'enemy attack against the bearer',hpAndMpFraction:frac,impact:{with:a,without:b}};
  }
  const firstOrder=p=>{
    p.b.round=0;
    p.b.queue=[];
    const turn=nextTurn(data,p.g,p.b);
    return [turn,...p.b.queue].map(({side,i})=>[side,i]);
  };
  const one=firstOrder(twin(structuredClone(subject))), other=firstOrder(twin(structuredClone(control)));
  if(!equal(one,other))return {result:'effect-observed',...measurable,triggerAction:'real opening turn ordering',impact:{with:one,without:other}};
  for(const action of jobSkills(data,f.m.job,f.m).filter(x=>!x.isFinal&&x.kind!=='passive')){
    const withPassive=twin(structuredClone(f.g)), withoutPassive=twin(structuredClone(control));
    if([withPassive,withoutPassive].some(p=>equipBlock(data,p.m,action)))continue;
    for(const p of [withPassive,withoutPassive]){
      p.skill=action;p.passiveId=special;equipSkill(data,p.m,action.id);
      if(special==='V2-dark_knight-P03'&&action.id.endsWith('-A02'))p.b.enemies[0].def=2250;
      if(special==='V2-merchant-P04')p.m.mp=Math.floor(maxMp(data,p.m)*.3);
    }
    if(supplemental)for(const p of [withPassive,withoutPassive]){
      p.auditedPassive=f.skill;
      if(['3','4','5','6'].includes(extra)&&['heal','heal_all','revive'].includes(action.kind)){
        for(let i=1;i<p.g.party.length;i++){
          const m=p.g.party[i];m.lv=35;m.hp=Math.max(1,Math.floor(maxHp(data,m)*.12));m.mp=Math.floor(maxMp(data,m)*.4);
        }
        if(action.kind==='revive')p.g.party[2].hp=0;
      }
      conditionContext(p,'context');
    }
    const a=active(withPassive), b=active(withoutPassive);
    if(!a.effect||!b.effect||a.effect.blocked||b.effect.blocked)continue;
    const L=read(withPassive), R=read(withoutPassive);
    const changed=keys.filter(k=>!equal(L[k],R[k]));
    if(visible(a.effect,b.effect)||changed.length)
      return {result:'effect-observed',...measurable,triggerAction:action.id,changed,
        mpDelta:a.effect.mp-b.effect.mp,impact:{with:a.effect.events,without:b.effect.events}};
  }
  return {result:'not-tested',...measurable,reason:'needs dedicated passive trigger (aggregated modifier alone not proof)'};
}
function WeaponAttack(f){
  return open(f)?probe(f,{type:'attack',target:0}):null;
}
const out=[];
for(const skill of all.filter(s=>(!only.length||only.includes(s.job))&&(!onlyIds.size||onlyIds.has(s.id)))){
  const max=skillMaxLevel(skill), levels=[];
  for(const level of (process.env.EQ13_LEVELS==='all'?Array.from({length:max},(_,i)=>i+1):process.env.EQ13_LEVELS==='intermediate'?Array.from({length:Math.max(0,max-2)},(_,i)=>i+2):new Set([1,max]))){
    const attempts=[];
    const probeSeeds=extra==='6'&&['V2-dancer-P04','V2-alchemist-P05'].includes(skill.id)?Array.from({length:72},(_,i)=>3109+i*123617):['4','5','6'].includes(extra)?[41,2027,930217,206139,606507,15281,...Array.from({length:12},(_,i)=>10009+i*710713)]:supplemental?[41,2027,930217,206139,606507,15281]:[41,2027,930217];
    for(const seed of probeSeeds.slice(0,process.env.EQ13_SEED_LIMIT ? Number(process.env.EQ13_SEED_LIMIT) : undefined)){
      const row=setup(skill,level,{seed});
      const evidence=row.error?{result:'not-tested',reason:row.error}:skill.kind==='passive'?passive(row):active(row);
      attempts.push({seed,...evidence});
      if(evidence.result==='effect-observed'||row.error)break;
      if(evidence.result==='not-tested'&&skill.kind!=='passive')break;
    }
    levels.push({level,...attempts.at(-1),attempts:attempts.map(({seed,result,reason})=>({seed,result,reason}))});
  }
  const row={id:skill.id,job:skill.job,name:skill.name,kind:skill.isFinal?'ultimate':skill.kind,levels};
  out.push(row); if(process.env.EQ13_OUT)appendFileSync(process.env.EQ13_OUT,JSON.stringify(row)+'\n');
}
console.log(JSON.stringify(out));
