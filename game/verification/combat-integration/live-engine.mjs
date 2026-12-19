// Isolated actual-engine bridge: no save writes, production toggle, or enemy/master changes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCsv} from '../../js/csv.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {configs, fixture, seedAt} from '../difficulty-design/fixed.mjs';
import {gearDef, maxHp, maxMp, canEquip, makeGear} from '../../js/character.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {weaponHands} from '../../js/dual-wield.js';
import {equipmentWeight, syncWeightGeneration} from '../../js/equipment-weight.js';
import {readCombatFormula} from '../../js/combat-formula.js';
import {makeEncounter} from '../../js/encounter.js';
import {recoverAfterBattle} from '../../js/dungeon.js';
import {learnAndEquipSkill, learnBlock, learnedSkillLevel, effectiveSkill} from '../../js/growth.js';
import {createBattle, makeEnemy, actionOptions, collectBattleHits, finishBattle, nextTurn, prepareQuizAction, resolvePending, setPending} from '../../js/battle.js';
import {chooseAction, rngFor} from '../../../sim/balance.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(x=>x.slice(2).split('=')));
const list = (name, fallback) => String(args[name]??fallback).split(',');
const modes = list('modes','live,weight,c50,both,affix507,skill508,both-design');
const stars = list('stars','1,2,3,4,5,6,7').map(Number);
const enhancements = list('enh','0,5,10').map(Number);
const rarities = list('rarities','rare,epic');
const n = Number(args.n??2), accuracy=Number(args.acc??.8);
const seedBase = Number(args.seed??0x628de85b);
const scope = list('scope','normal,boss,expedition');
const preset=args.preset??'standard';
assert(['standard','normal-main','dual-thief','two-hand','guard'].includes(preset));
const knownModes=['live','weight','c50','both','affix507','skill508','both-design'];
assert(Number.isInteger(n)&&n>0&&accuracy>=0&&accuracy<=1&&Number.isInteger(seedBase));
assert(modes.every(x=>knownModes.includes(x))&&stars.every(x=>Number.isInteger(x)&&x>=1&&x<=7));
assert(enhancements.every(x=>[0,5,10].includes(x))&&rarities.every(x=>['rare','epic'].includes(x)));
assert(scope.every(x=>['normal','boss','expedition','wide8'].includes(x)));

const base=await loadLiveData({legacySkillFixtures:true});
const published=JSON.stringify(base.balance.equipment_weight);
assert.equal(base.balance.equipment_weight.enabled,false);
const read = path => {
  const csv=parseCsv(readFileSync(new URL(path,import.meta.url),'utf8'));
  assert.deepEqual(csv.errors,[]);
  return csv.rows;
};
const affixPlan=new Map(read('../../../docs/design/equipment-redesign-20261212/affix-proposal.csv').map(r=>[r.id,r]));
const skillPlan=read('../../../docs/design/skill-design-v2-20261212.csv');
const checkedSkills = ['warrior_A01','hunter_A01','hunter_A05','black_mage_A01','white_mage_A01'];
const selectedPlans=Object.fromEntries(checkedSkills.map(id=>{
  const row=skillPlan.find(r=>r['設計ID']===`V2-${id.replace(/_([A-Z]\d+)$/,'-$1')}`);
  assert(row&&base.skills.get(id).name===row['スキル名'],id);
  const rates=Array.from({length:5},(_,i)=>Number(row[`Lv${i+1}倍率`]));
  const mp=Number(row['基礎MP']);
  assert(rates.every(x=>Number.isFinite(x)&&x>0)&&mp>0,id);
  return [id,{rates,mp}];
}));
function model(mode) {
  const usesWeight=['weight','both','affix507','skill508','both-design'].includes(mode);
  const usesC50=['c50','both','affix507','skill508','both-design'].includes(mode);
  const skill=['skill508','both-design'].includes(mode), affix=['affix507','both-design'].includes(mode);
  // Only these name+ID matched skills' numeric m/baseMP change; other effects, AP and capacity stay current.
  const data={...base,balance:{...base.balance,equipment_weight:{...base.balance.equipment_weight,enabled:usesWeight}},
    skillRulebook:new Map(base.skillRulebook)};
  if(skill)for(const [id,p] of Object.entries(selectedPlans)){
    const before=data.skillRulebook.get(id)??{};
    const more=before.additional??{};
    data.skillRulebook.set(id,{...before,additional:{...more,base_mp:p.mp,mp_by_level:p.rates.map(()=>p.mp),
      effects_by_level:p.rates.map((m,j)=>({...more.effects_by_level?.[j],m}))}});
  }
  return {data,usesWeight,usesC50,skill,affix};
}
const modelByMode=Object.fromEntries(modes.map(m=>[m,model(m)]));
function reviseRolls(data, g) {
  // Numeric width only: existing slots/IDs, definition, rarity, positions, fixed effects and workshop Lv1.
  // The real engine still applies the actual two-hand treatment. No drop or pool changes.
  let count=0;
  for(const member of g.party)for(const gear of Object.values(member.equip)){
    if(!gear)continue;
    const star=gearDef(data,gear).star;
    for(const [id,original] of Object.entries(gear.affixes??{})){
      const plan=affixPlan.get(id)??affixPlan.get(id.split(':')[0]);
      if(!plan||!['flat','pct','mnd','constant'].includes(plan.growth_mode)) continue;
      const lo=Number(plan.new_star1_min), hi=Number(plan.new_star1_max);
      if(!(star>=1&&star<=7&&lo>0&&hi>=lo)) continue;
      const f=plan.growth_mode==='pct'?[1,1.08,1.16,1.24,1.32,1.40,1.5][star-1]
        : plan.growth_mode==='constant'?1:[1,1.5,2,2.5,3,3.5,4][star-1];
      gear.affixes[id]= (lo+(hi-lo)*(gear.affixPositions?.[id]??.55))*f;
      if(gear.affixes[id]!==original)count++;
    }
  }
  return count;
}
const armorSlots=['arm','head','body'];
function setFixture(config, setup, enhancement) {
  const {data,usesWeight,skill,affix}=config;
  const g=structuredClone(setup.g), trims=[];
  if(preset==='dual-thief'){
    const thief=g.party.find(x=>x.job==='thief');
    const passive=data.skills.get('thief_P06');
    if(!thief.learned.includes(passive.id)){
      const reason=learnBlock(data,thief,passive);
      assert(!reason,reason);
      learnAndEquipSkill(data,thief,passive.id);
    }
    const old=thief.equip.weapon;
    assert.equal(gearDef(data,old).kind,'dagger');
    const sub={...structuredClone(old),uid:makeGear(g,old.id).uid};
    assert(canEquip(data,thief,'offhand',sub).ok);
    thief.equip.offhand=sub;
  }
  if(preset==='two-hand'){
    const warrior=g.party.find(x=>x.job==='warrior');
    const old=warrior.equip.weapon;
    const def=dropRefreshPool(data,gearDef(data,old).star).find(r=>r.category==='weapon'&&r.kind==='greatsword')
      ?.defs.find(def=>weaponHands(data,def,warrior.equipmentRulesGeneration)===2);
    assert(def);
    const weapon={...structuredClone(old),id:def.id,uid:makeGear(g,def.id).uid};
    delete weapon.craftFixedEffects;
    delete weapon.craftWeaponBase;
    delete weapon.dropBaseMultiplier;
    if(def.dropBaseMultiplier!=null)weapon.dropBaseMultiplier=def.dropBaseMultiplier;
    warrior.equip.weapon=weapon;warrior.equip.offhand=null;
  }
  if(usesWeight) {
    syncWeightGeneration(data,g,null,{town:true});
    for(const m of g.party){
      // Test equal source fixtures: if it is overweight, remove pieces in a
      // fixed order instead of secretly choosing a better weapon/affix.
      for(const slot of armorSlots)if(!equipmentWeight(data,m).ok&&m.equip[slot]){
        trims.push([m.job,slot,m.equip[slot].id]);m.equip[slot]=null;
      }
      assert(equipmentWeight(data,m).ok,m.job);
      for(const [slot,gear] of Object.entries(m.equip))if(gear)assert(canEquip(data,m,slot,gear).ok,`${m.job}:${slot}`);
    }
  }
  for(const m of g.party){
    for(const gear of Object.values(m.equip))if(gear)gear.enh=enhancement;
    if(skill)for(const id of m.loadout.actions.filter(id=>selectedPlans[id])){
      const al=learnedSkillLevel(m,data.skills.get(id));
      const view=effectiveSkill(data,m,data.skills.get(id));
      assert.equal(view.effect.m,selectedPlans[id].rates[al-1],id);
      assert.equal(view.mp,selectedPlans[id].mp,id);
    }
  }
  const changedRolls=affix?reviseRolls(data,g):0;
  for(const m of g.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  return {g,trims,changedRolls};
}
function currentScope(enemies,site,floor) {
  const {forest_gate_approach:f,thundercrest_basic_scope:r,orion_basic_scope:o,late_boss_basic_scopes:l}=base.balance;
  for(const rule of [f?.enabled?{...f,targets:1}:null,r?.enabled?r:null,o?.enabled?o:null,...(l?.enabled?l.encounters:[])])
    if(rule?.site===site&&(!rule.floor||rule.floor===floor)){
      const enemy=enemies.find(e=>e.monsterId===rule.enemy&&e.boss&&!e.bounty);
      if(enemy?.skillProfile)enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:rule.targets}:s);
    }
  return enemies;
}
function enemiesAt(row, seed, boss) {
  return currentScope(makeEncounter(base,row.dungeonId,row.floor,rngFor(seed^0x59d9f385),{boss,season:'spring'}),row.dungeonId,row.floor);
}
const statFields=['battleCount','wins','rounds','questions','correct','normalAttacks','skillCommands','damage','taken','healed','spentMP','enemyActions','weakHits','windArrowDamage','windArrowCommands','mappedCommands','blocked'];
function run(config, source, encounters, seed) {
  const {data,usesC50}=config, g=structuredClone(source.g);
  const totals=Object.fromEntries(statFields.map(key=>[key,0]));
  const mpStart=g.party.reduce((s,m)=>s+m.mp,0);
  const actions={};
  const opponentCount=encounters.map(xs=>xs.length);
  for(const [j,enemies] of encounters.entries()){
    const subSeed=(seed+Math.imul(j,0x7f4a7c15))>>>0;
    const b=createBattle(data,g,{enemies:structuredClone(enemies),seed:subSeed,firstBattle:j===0,canFlee:false});
    if(usesC50) {
      b.combatFormula={mode:'split',equipmentElements:'C50',enemySplit:false};
      assert.equal(readCombatFormula(b)?.equipmentElements,'C50');
    }
    const answers=rngFor(subSeed^0x6cafda81);
    let questions=0, stop=0, windActor=null;
    const observe=fn=>{
      for(const x of collectBattleHits(b,fn,{recoveries:true})){
        if(x.target.side==='enemy'){
          totals.damage+=x.damage??0;
          if(['weak','strongWeak'].includes(x.effectiveness)&&x.damage>0)totals.weakHits++;
          if(windActor!=null&&x.source?.side==='ally'&&x.source.i===windActor)totals.windArrowDamage+=x.damage??0;
        }else{
          totals.taken+=x.damage??0;
          if(x.resource==='HP')totals.healed+=x.recovery??0;
        }
      }
    };
    while(!b.result&&questions<180&&stop++<1000){
      let turn,ready;
      observe(()=>{turn=nextTurn(data,g,b,{onEnemyAction:()=>totals.enemyActions++});});
      if(!turn)break;
      observe(()=>{ready=prepareQuizAction(data,g,b);});
      if(!ready)continue;
      const actor=b.turn.i,m=g.party[actor];
      const opt=actionOptions(data,g,b,actor);
      const fixed=opt.skills.some(x=>x.skill.id==='hunter_A05'&&!x.reason);
      const foe=b.enemies.findIndex(e=>e.hp>0&&!e.statuses?.petrify);
      const forced=preset==='normal-main'&&actor===0&&foe>=0
        ? {type:'attack',target:foe}
        : preset==='guard'&&m.job==='knight'&&b.round%2===1
          ? {type:'redesignGuard'} : null;
      const move=forced??(fixed&&foe>=0?{type:'skill',skillId:'hunter_A05',target:foe}
        :chooseAction(data,g,b,opt,{supportAware:true}));
      const before=m.mp, correct=answers()<accuracy, code=move.skillId??move.itemId??move.type;
      setPending(b,move,{wordId:'integration-engine-fixture'});
      let res;
      windActor=code==='hunter_A05'?actor:null;
      observe(()=>{res=resolvePending(data,g,b,correct);});
      windActor=null;
      if(res?.blocked){
        // Some generic-policy commands can become invalid in unusual states.
        // Do not continue or pretend a blocked action was a successful round.
        totals.blocked++;
        break;
      }
      actions[code]=(actions[code]??0)+1;
      totals.normalAttacks+=Number(move.type==='attack');
      totals.skillCommands+=Number(Boolean(move.skillId));
      totals.windArrowCommands+=Number(code==='hunter_A05');
      totals.mappedCommands+=Number(checkedSkills.includes(code));
      if(move.skillId)totals.spentMP+=Math.max(0,before-m.mp);
      questions++;totals.correct+=Number(correct);
    }
    totals.battleCount++;
    totals.questions+=questions;
    totals.rounds+=b.round;
    if(b.result!=='win')return {...totals,outcome:b.result??(totals.blocked?'blocked':'timeout'),mpStart,
      mpEnd:g.party.reduce((s,m)=>s+m.mp,0),opponentCount,actions};
    totals.wins++;
    finishBattle(data,g,b);
    recoverAfterBattle(data,g);
  }
  return {...totals,outcome:'clear',mpStart,mpEnd:g.party.reduce((s,m)=>s+m.mp,0),opponentCount,actions};
}
function group(star, kind, normalRows, bossRow, seed) {
  const normal=enemiesAt(normalRows[0],seed,false);
  const boss=enemiesAt(bossRow,seed,true);
  switch(kind){
    case 'normal':return [normal];
    case 'boss':return [boss];
    case 'wide8':{
      assert(normal.length);
      // Synthetic count stress only; each actual enemy retains original data and affinities.
      return [Array.from({length:8},(_,i)=>structuredClone(normal[i%normal.length]))];
    }
    case 'expedition':return [normal,enemiesAt(normalRows.at(-1),(seed+1)>>>0,false),boss];
    default:throw Error(`unknown ${star} ${kind}`);
  }
}
const rows=[];
for(const star of stars){
  const [site]=configs[star-1],node=base.worldRoutes.nodes.find(x=>x.id===site);
  const floors=base.dungeonFloors.filter(x=>x.dungeonId===site);
  const bossFloor=floors.find(x=>x.worldFixedEncounter?.boss===node.bossId);
  const normalRows=floors.filter(x=>x.worldEncounter?.formation&&!x.worldFixedEncounter);
  assert(bossFloor&&normalRows.length,site);
  const boss=makeEnemy(base,node.bossId,{dungeonId:site,boss:true});
  // Both rarities use the same counter-aware action setup.
  for(const rarity of rarities) {
    const setup=fixture(base,star,boss,rarity==='rare'?4:5,['warrior','knight','thief','hunter','black_mage','white_mage'],'boss');
    // Fixed-element actions actually resolve when legal, unlike simply enabling a feature.
    const hunter=setup.g.party.find(x=>x.job==='hunter');
    if(!hunter.learned.includes('hunter_A05')){
      const skill=base.skills.get('hunter_A05');
      if(!learnBlock(base,hunter,skill))learnAndEquipSkill(base,hunter,skill.id);
    }
    for(const enhancement of enhancements)for(const mode of modes){
      const config=modelByMode[mode], source=setFixture(config,setup,enhancement);
      for(const kind of scope)for(let i=0;i<n;i++){
        const seed=seedAt(i,seedBase);
        const encounters=group(star,kind,normalRows,bossFloor,seed);
        rows.push({star,site,kind,mode,preset,rarity,enhancement,seed,changedRolls:source.changedRolls,trims:source.trims,
          foes:encounters.map(es=>es.map(e=>e.monsterId)),...run(config,source,encounters,seed)});
      }
    }
  }
  console.error(`★${star} complete (${rows.length} paired rows)`);
}
assert.equal(JSON.stringify(base.balance.equipment_weight),published);
assert(rows.some(r=>r.windArrowCommands>0),'fixed element should actually be used');
console.log(JSON.stringify({anchor:'970491f0',n,accuracy,seedBase,selectedPlans,rows}));
