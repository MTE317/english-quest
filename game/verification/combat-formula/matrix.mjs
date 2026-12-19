// Opt-in comparison. No skill, item, flag or save is changed outside each cloned fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import * as engine from '../../js/battle.js';
import { maxHp, maxMp, computeStats, gearDef, canEquip, aptitudeGrade, makeGear } from '../../js/character.js';
import { makeEncounter } from '../../js/encounter.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipBlock, equipSkill, learnAndEquipSkill, learnBlock, learnSkill, learnedSkillLevel, upgradeSkill } from '../../js/growth.js';
import { dropRefreshPool } from '../../js/drop-refresh.js';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { configs, fixture, seedAt } from '../difficulty-design/fixed.mjs';
import { chooseAction, rngFor } from '../../../sim/balance.mjs';

const options = new Map(process.argv.slice(2).filter(a=>a.startsWith('--')).map(arg=>{
  const p=arg.indexOf('=');
  return p<0?[arg.slice(2),true]:[arg.slice(2,p),arg.slice(p+1)];
}));
const flags = new Map(Object.entries({
  legacy:null, A:{}, B:{}, C:{}, C50:{},
  'B-enemy':{enemySplit:true}, 'B-old-refs':{referenceMode:'legacy'},
  'B-old-affinity':{affinityMode:'legacy'},
}));
const modes=String(options.get('modes')??'legacy,A,B,C,B-enemy,B-old-refs').split(',');
assert(modes.length && modes.every(m=>flags.has(m)), 'Unknown combat formula mode');
const isSplit=modes.some(m=>m!=='legacy');
const {readCombatFormula}=isSplit
  ? await import('../../js/combat-formula.js') : { readCombatFormula:()=>null };
assert.equal(typeof readCombatFormula,'function','Cannot verify that the new rule is enabled');
const data=await loadLiveData({legacySkillFixtures:true});
if(options.has('qigong-rate')){
  assert(options.has('probes'),'qigong-rate is reserved for the isolated level-1 probe');
  const share=Number(options.get('qigong-rate'));
  assert(Number.isFinite(share)&&share>=0&&share<=1);
  const skill=data.skills.get('monk_A03'), fx=skill.effect;
  data.skills.set(skill.id,{...skill,effect:{...fx,rules:{...fx.rules,attack_reference:{weights:{str:1},equipment:['common',share]}}}});
}
const stars=String(options.get('stars')??'1,2,3,4,5,6,7').split(',').map(Number);
const stages=String(options.get('stages')??'entry,middle,boss').split(',');
const enhancements=String(options.get('enhancements')??'0,3,5,7,10').split(',').map(Number);
const n=Number(options.get('n')??4);
const accuracy=Number(options.get('accuracy')??.8);
const policy=options.get('policy')??'standard';
assert(['standard','active-fixed'].includes(policy));
const fixedSkillId='hunter_A05';
const encounters=String(options.get('encounters')??'normal,boss').split(',');
assert(Number.isSafeInteger(n)&&n>0&&Number.isFinite(accuracy)&&accuracy>=0&&accuracy<=1);
assert(stars.every(v=>Number.isInteger(v)&&v>=1&&v<=7)
  && stages.every(s=>['entry','middle','boss'].includes(s)) && enhancements.every(x=>[0,3,5,7,10].includes(x))
  && encounters.every(x=>['normal','boss'].includes(x)));

const rows=[];
const mean=xs=>xs.length ? +(xs.reduce((sum,val)=>sum+val,0)/xs.length).toFixed(3) : null;
function modeBattle(b,mode) {
  delete b.combatFormula;
  if(mode==='legacy')return;
  const equipmentElements=mode==='C50' ? mode : mode[0];
  b.combatFormula={mode:'split',equipmentElements,enemySplit:false,...flags.get(mode)};
  const read=readCombatFormula(b);
  assert.equal(read?.mode,'split', 'Runtime did not activate split mode');
  assert.equal(read.equipmentElements,equipmentElements,'Requested equipment-element toggle was not enabled');
  assert.equal(Boolean(read.enemySplit),mode==='B-enemy','Enemy switch was not enabled as requested');
  if(mode==='B-old-refs')assert.equal(read.referenceMode,'legacy');
  if(mode==='B-old-affinity')assert.equal(read.affinityMode,'legacy');
}
function currentBossScope(enemies,node,floor) {
  // mirror the three public, departure-snapshotted scope rules for these fresh fixed fixtures.
  const {forest_gate_approach:forest,thundercrest_basic_scope:ridge,orion_basic_scope:orion,late_boss_basic_scopes:late}=data.balance;
  const candidates=[
    forest?.enabled ? {...forest,targets:1} : null,
    ridge?.enabled ? ridge : null,
    orion?.enabled ? orion : null,
    ...(late?.enabled ? late.encounters : []),
  ];
  for(const rule of candidates)if(rule?.site===node.id&&(!rule.floor||floor===rule.floor)){
    const enemy=enemies.find(e=>e.monsterId===rule.enemy&&e.boss&&!e.bounty);
    if(enemy?.skillProfile)enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:rule.targets}:s);
  }
  return enemies;
}
function battleResult(g,b,seed,mode){
  modeBattle(b,mode);
  const answers=rngFor(seed^0x6cafda81);
  const result={win:false,questions:0,correct:0,rounds:0,dealt:0,taken:0,healed:0,mpSpent:0,enemyActions:0,weakHits:0,remainingMp:0,endKo:0,timeout:false};
  const roles=g.party.map(m=>({job:m.job,dealt:0,taken:0,healed:0,mpSpent:0,commands:0}));
  const actions={};
  let fixedSkillHits=0,fixedSkillDamage=0,observedFixedAction=null;
  function observe(fn) {
    for(const hit of engine.collectBattleHits(b,fn,{recoveries:true})) {
      if(hit.target.side==='enemy'){
        result.dealt+=hit.damage??0;
        if(hit.source?.side==='ally') {
          roles[hit.source.i].dealt+=hit.damage??0;
          if(hit.source.i===observedFixedAction && hit.damage>0){
            fixedSkillHits++;
            fixedSkillDamage+=hit.damage;
          }
        }
        if(['weak','strongWeak'].includes(hit.effectiveness))result.weakHits++;
      } else if(hit.target.side==='ally'){
        result.taken+=hit.damage??0;
        roles[hit.target.i].taken+=hit.damage??0;
        if(hit.resource==='HP'){result.healed+=hit.recovery??0;roles[hit.target.i].healed+=hit.recovery??0;}
      }
    }
  }
  let stop=0;
  while(!b.result&&result.questions<240&&stop++<1000) {
    let turn,ready;
    observe(()=>{turn=engine.nextTurn(data,g,b,{onEnemyAction:()=>{result.enemyActions++;}});});
    if(!turn)break;
    observe(()=>{ready=engine.prepareQuizAction(data,g,b);});
    if(!ready)continue;
    const actor=b.turn.i, m=g.party[actor], allowed=engine.actionOptions(data,g,b,actor);
    const fixedChoice=policy==='active-fixed' && allowed.skills.some(s=>s.skill.id===fixedSkillId&&!s.reason);
    const target=fixedChoice ? b.enemies.flatMap((e,i)=>e.hp>0?[{hp:e.hp,i}]:[])
      .sort((a,z)=>a.hp-z.hp||a.i-z.i)[0]?.i : null;
    const action=fixedChoice&&target!=null
      ? {type:'skill',skillId:fixedSkillId,target}
      : chooseAction(data,g,b,allowed,{supportAware:true});
    // One fixed tactical policy (the existing chooser, not re-optimized for the split model).
    const beforeMp=m.mp, correct=answers()<accuracy;
    engine.setPending(b,action,{wordId:'matrix-fixed-answer'});
    let resolved;
    observedFixedAction=action.skillId===fixedSkillId ? actor : null;
    observe(()=>{resolved=engine.resolvePending(data,g,b,correct);});
    observedFixedAction=null;
    if(resolved.blocked)throw Error('Verification policy selected blocked '+(action.skillId??action.type)+': '+resolved.blocked);
    result.questions++;result.correct+=Number(correct);
    roles[actor].commands++;
    actions[action.skillId??action.itemId??action.type]=(actions[action.skillId??action.itemId??action.type]??0)+1;
    if(action.type==='skill'){
      const spent=Math.max(0,beforeMp-m.mp);
      result.mpSpent+=spent;roles[actor].mpSpent+=spent;
    }
  }
  return {...result,win:b.result==='win',rounds:b.round,endKo:g.party.filter(m=>m.hp<=0).length,
    remainingMp:g.party.reduce((sum,m)=>sum+m.mp,0), timeout:!b.result||b.result==='timeout',roles,actions,
    fixedSkillHits,fixedSkillDamage};
}
function summarize(meta,results){
  const wins=results.filter(r=>r.win);
  const fields=['rounds','questions','correct','dealt','taken','healed','mpSpent','enemyActions','weakHits','remainingMp','endKo'];
  const roles={};
  for(const {roles:sample} of results)for(const role of sample){
    const rows=roles[role.job]??=[];
    rows.push(role);
  }
  const commonActions=[...new Set(results.flatMap(x=>Object.keys(x.actions)))].sort();
  return {...meta,n:results.length,wins:wins.length,timeouts:results.filter(r=>r.timeout).length,
    winRounds:mean(wins.map(r=>r.rounds)),winQuestions:mean(wins.map(r=>r.questions)),
    ...Object.fromEntries(fields.map(x=>[x,mean(results.map(r=>r[x]))])),
    roles:Object.fromEntries(Object.entries(roles).map(([job,rs])=>[job,Object.fromEntries(
      ['dealt','taken','healed','mpSpent','commands'].map(x=>[x,mean(rs.map(r=>r[x]))]))])),
    actionCounts:Object.fromEntries(commonActions.map(x=>[x,results.reduce((s,r)=>s+(r.actions[x]??0),0)])),
    fixedSkillCommands:results.reduce((s,r)=>s+(r.actions[fixedSkillId]??0),0),
    fixedSkillHits:results.reduce((s,r)=>s+r.fixedSkillHits,0),
    fixedSkillDamage:results.reduce((s,r)=>s+r.fixedSkillDamage,0),
    // Retain pairs (seed index), not simply independent win ratios.
    outcomes:results.map(r=>r.win?'W':r.timeout?'T':'L').join('')};
}
const lineup=['monk','knight','thief','hunter','black_mage','white_mage'];
if(!options.has('snapshot')&&!options.has('probes')&&!options.has('roster'))for(const star of stars){
  const [site]=configs[star-1], node=data.worldRoutes.nodes.find(row=>row.id===site);
  const floors=data.dungeonFloors.filter(row=>row.dungeonId===site);
  const bossFloor=floors.find(row=>row.worldFixedEncounter?.boss===node.bossId);
  const normalFloors=floors.filter(row=>row.worldEncounter?.formation&&!row.worldFixedEncounter);
  assert(bossFloor&&normalFloors.length,`No boss or ordinary encounter in ${site}`);
  const bossBase=engine.makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  for(const stage of stages){
    const normalFloor=normalFloors[Math.round((normalFloors.length-1)*({entry:0,middle:.5,boss:1}[stage]))];
    const prepared=fixture(data,star,bossBase,2,lineup,stage);
    const monk=prepared.g.party[0], qigong=data.skills.get('monk_A03');
    if(!learnBlock(data,monk,qigong))learnAndEquipSkill(data,monk,qigong.id);
    if(policy==='active-fixed'){
      // Deliberate workload fixture, not a claim that early progression earns this AP.
      const hunter=prepared.g.party.find(m=>m.job==='hunter');
      const fixed=data.skills.get(fixedSkillId), prerequisite=data.skills.get('hunter_A01');
      hunter.ap=Math.max(100,hunter.ap);
      if(!learnedSkillLevel(hunter,prerequisite))learnSkill(data,hunter,prerequisite.id);
      if(learnedSkillLevel(hunter,prerequisite)<2)upgradeSkill(data,hunter,prerequisite.id);
      if(!learnedSkillLevel(hunter,fixed))learnSkill(data,hunter,fixed.id);
      delete hunter.skillLevels?.[fixed.id];
      hunter.loadout.actions=hunter.loadout.actions.filter(id=>id!==fixed.id);
      // Preserve the original selection whenever the added active skill fits.
      while(hunter.loadout.actions.length && equipBlock(data,hunter,fixed))
        hunter.loadout.actions.pop();
      equipSkill(data,hunter,fixed.id);
    }
    for(const enhancement of enhancements) {
      const g=structuredClone(prepared.g);
      for(const m of g.party) {
        assert(m.equip.weapon);
        m.equip.weapon.enh=enhancement;
        // Same otherwise-identical weapon with a representative elemental affix.
        if(m.job==='hunter'){
          const w=m.equip.weapon, key=Object.keys(w.affixes)[0];
          assert(key,'Hunter reference weapon needs a replaceable affix');
          for(const field of ['affixes','affixOrigins','affixPositions'])if(w[field])delete w[field][key];
          w.affixes['ELEMENT:thunder']=1;
          w.affixOrigins['ELEMENT:thunder']='common';
        }
        m.hp=maxHp(data,m); m.mp=maxMp(data,m);
      }
      const party=g.party.map(m=>{
        const stats=computeStats(data,m),weapon=gearDef(data,m.equip.weapon);
        return {job:m.job,lv:m.lv,stats,weapon:weapon.id,weaponKind:weapon.kind,affixes:m.equip.weapon.affixes,
          skillIds:m.loadout.actions};
      });
      for(const kind of encounters){
        const floor=kind==='boss'?bossFloor.floor:normalFloor.floor;
        const inputs=Array.from({length:n},(_,i)=>{
          const seed=seedAt(i,0x13977421);
          const foes=makeEncounter(data,site,floor,rngFor(seed^0x59d9f385),{boss:kind==='boss',season:'spring'});
          return {seed,foes:currentBossScope(foes,node,floor)};
        });
        for(const mode of modes) {
          const rs=inputs.map(({seed,foes})=>{
            const copy=structuredClone(g);
            const b=engine.createBattle(data,copy,{enemies:structuredClone(foes),seed,firstBattle:true,canFlee:false});
            return battleResult(copy,b,seed,mode);
          });
          rows.push(summarize({source:'controlled',policy,star,stage,enhancement,site,floor,kind,mode,accuracy,
            inputKey:`${star}/${stage}/${enhancement}/${kind}`,party,
            opponents:inputs.map(({foes})=>foes.map(e=>[e.monsterId,e.lv]))},rs));
        }
      }
    }
  }
  if(options.has('progress'))console.error(`★${star}: ${rows.length} cumulative result rows`);
}
if(options.has('snapshot')){
  const paths=String(options.get('snapshot')).split(',');
  for(const path of paths){
    const parsed=JSON.parse(readFileSync(path,'utf8'));
    let snapshots=[];
    if(parsed.game&&parsed.battle)snapshots=[parsed];
    else for(const [scenario,batch] of Object.entries(parsed.results??{}))for(const [i,run] of batch.runs.entries()){
      for(const state of run.bossStates??[])snapshots.push({scenario,seed:(parsed.seedStart??1)+i,...state});
    }
    assert(snapshots.length,'No snapshots with game/battle or campaign bossStates in '+path);
    for(const [index,{site,floor,game,battle,scenario,seed,battleNumber}] of snapshots.entries()){
      const star=data.dungeons.get(site)?.rank;
      if(star&&!stars.includes(star))continue;
      const meta={source:'natural-snapshot',file:basename(path),site,floor,star,scenario,
        campaignSeed:seed,battleNumber,inputKey:`${path}:${index}`,kind:'boss',accuracy};
      for(const mode of modes){
        const rs=Array.from({length:n},(_,sample)=>{
          const seed=seedAt(sample,0x7222f617), g=structuredClone(game), b=structuredClone(battle);
          // Both conditions use the same rerolled combat seed; unchanged earned build, resources and enemy state.
          b.rng=seed;
          return battleResult(g,b,seed,mode);
        });
        rows.push(summarize({...meta,mode},rs));
      }
    }
  }
}
if(options.has('probes'))for(const star of stars){
  const [site]=configs[star-1], node=data.worldRoutes.nodes.find(row=>row.id===site);
  const made=engine.makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  const slots=[
    {id:'monk_A03',label:'qigong',slot:0},
    {id:'monk_A01',label:'monk_weapon',slot:0},
    {id:'knight_A03',label:'shield_bash',slot:1},
    {id:'black_mage_A01',label:'fire_spell',slot:4},
    {id:'berserker_A06',label:'fire_sword_thunder_affix',slot:0,job:'berserker',kind:'greatsword',prereq:'berserker_A01'},
    {id:'spellblade_A04',label:'adaptive_spellblade',slot:0,job:'spellblade',kind:'sword'},
    ...(options.has('extreme')?[{id:'berserker_A06',label:'fire_sword_thunder_affix_extreme',slot:0,job:'berserker',kind:'greatsword',
      prereq:'berserker_A01',extreme:true},
      {id:'monk_A03',label:'inherited_qigong_gunner',slot:0,job:'gunner',kind:'gun',qigongGun:true}]:[]),
  ];
  for(const stage of stages) {
    const prepared=fixture(data,star,made,2,lineup,stage).g;
    for(const enhancement of enhancements)for(const probe of slots) {
      const g=structuredClone(prepared), actor=probe.slot, m=g.party[actor];
      // The isolated level-1 probe deliberately omits other skills and actions.
      // AP is a fixture assumption, not a progression claim.
      m.ap=100;m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:null};
      if(probe.job){
        m.job=probe.job;m.visitedJobs=[probe.job,...(probe.qigongGun?['monk']:[])];
        const def=dropRefreshPool(data,star).find(row=>row.category==='weapon'&&row.kind===probe.kind)?.defs?.[0];
        if(!def)continue; // Some kinds have no current-drop candidate on individual ★.
        m.equip.weapon=makeGear(g,def.id,{rarity:'rare',enh:enhancement,affixes:{...(probe.qigongGun?{}:{'ELEMENT:thunder':1}),...(probe.extreme ? {'WEAPON_SKILL_DMG':800,'ELEM_DMG:thunder':800,
          'ELEM_DMG:slash':800,WEAK_DMG:800} : {})}});
        m.equip.offhand=null;
        if(probe.prereq)learnAndEquipSkill(data,m,probe.prereq);
      }
      m.equip.weapon.enh=enhancement;
      learnAndEquipSkill(data,m,probe.id);
      assert(m.loadout.actions.includes(probe.id),probe.id+' failed to equip');
      m.hp=maxHp(data,m);m.mp=maxMp(data,m);
      const armorModes=probe.label==='qigong'?['equipped','unarmed','gun','greatsword'] : probe.qigongGun?['equipped','unarmed','dual_gun']:['equipped'];
      for(const load of armorModes){
        const side=structuredClone(g), madeMember=side.party[actor];
        if(probe.label==='qigong')madeMember.equip.weapon=makeGear(side,m.equip.weapon.id,{rarity:'rare',enh:enhancement});
        let substitute=null;
        if(load!=='equipped'){
          if(load==='unarmed'){madeMember.equip.weapon=null;madeMember.equip.offhand=null;}
          else if(load==='dual_gun'){
            learnAndEquipSkill(data,madeMember,'gunner_P06');
            const sub=makeGear(side,m.equip.weapon.id,{rarity:'rare',enh:enhancement});
            assert(canEquip(data,madeMember,'offhand',sub).ok);
            madeMember.equip.offhand=sub;
          } else {
            const def=dropRefreshPool(data,star).find(row=>row.category==='weapon'&&row.kind===load)?.defs?.[0]
              ?? [...data.equipment.values()].find(item=>item.slot==='weapon'&&item.star===star&&item.kind===load);
            if(!def)continue; // Some weapon families do not yet drop at every ★.
            substitute=def.id;
            const weapon=makeGear(side,def.id,{rarity:'rare',enh:enhancement});
            assert(canEquip(data,madeMember,'weapon',weapon).ok);
            madeMember.equip.weapon=weapon;madeMember.equip.offhand=null;
          }
          madeMember.hp=maxHp(data,madeMember);madeMember.mp=maxMp(data,madeMember);
        }
        madeMember.hp=maxHp(data,madeMember);madeMember.mp=maxMp(data,madeMember);
        const def=madeMember.equip.weapon&&gearDef(data,madeMember.equip.weapon);
        for(const mode of modes){
          const samples=Array.from({length:n},(_,i)=>{
            const seed=seedAt(i,0x689c312d), copy=structuredClone(side);
            // Retain the published site's DEF/RES for real-target probes. The
            // fire-sword A/B/C control instead defines an intentionally contrasting target.
            const enemy=structuredClone(made);
            enemy.hp=enemy.maxHp=1e6;
            if(probe.job&&!probe.qigongGun){
              Object.assign(enemy,{weak:[],strongWeak:['thunder'],resist:[],immune:['fire'],def:200,res:50});
            }
            const b=engine.createBattle(data,copy,{enemies:[enemy],seed,firstBattle:true,canFlee:false});
            modeBattle(b,mode);
            b.round=1; b.turn={side:'ally',i:actor};
            if(probe.label==='adaptive_spellblade')b.allies[actor].weaponEnchant={element:'fire',remaining:3};
            const attack=engine.actionOptions(data,copy,b,actor).skills.find(item=>item.skill.id===probe.id);
            assert(attack&&!attack.reason,probe.id+': '+(attack?.reason??'not in actions'));
            const mpBefore=copy.party[actor].mp;
            engine.setPending(b,{type:'skill',skillId:probe.id,target:0},{wordId:'isolated-perfect-answer'});
            let status;
            const hits=engine.collectBattleHits(b,()=>{status=engine.resolvePending(data,copy,b,true);});
            assert(!status.blocked,status.blocked);
            return {damage:hits.filter(h=>h.target.side==='enemy').reduce((total,h)=>total+h.damage,0),
              labels:hits.filter(h=>h.target.side==='enemy').map(h=>h.effectiveness),
              mp:mpBefore-copy.party[actor].mp};
          });
          rows.push({source:'probe',kind:probe.label,skill:probe.id,star,stage,enhancement,site,mode,accuracy:1,n,
            inputKey:`${star}/${stage}/${enhancement}/${probe.label}/${load}`,load,weapon:def?.id??null,substitute,
            aptitude:def?aptitudeGrade(data,madeMember.job,def):null,stats:computeStats(data,madeMember),
            dealt:mean(samples.map(x=>x.damage)),mpSpent:mean(samples.map(x=>x.mp)),
            weakHits:mean(samples.map(x=>x.labels.filter(l=>['weak','strongWeak'].includes(l)).length)),
            samples});
        }
      }
    }
  }
}
if(options.has('roster'))for(const star of stars){
  const [site]=configs[star-1], node=data.worldRoutes.nodes.find(row=>row.id===site);
  const target=engine.makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  // A transparent cross-job control: one character, same nominal weapon ★,
  // no armor/affix tradeoffs, no claim about unlock timing or full builds.
  const grades=['S','A','B','C','D'];
  const weapons=dropRefreshPool(data,star).filter(row=>row.category==='weapon').flatMap(row=>row.defs);
  assert(weapons.length);
  for(const job of data.jobs)for(const stage of stages)for(const enhancement of enhancements){
    const template=defaultPartySpecs(data)[0];
    const g=createNewGame(data,[{...template,job:job.id}],{partySize:1});
    const m=g.party[0];
    assert.equal(m.job,job.id);
    m.lv=star*10-({entry:9,middle:5,boss:0}[stage]); m.ap=100;
    m.visitedJobs=[job.id,'white_mage'];
    m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:null};
    const main=weapons.toSorted((a,b)=>grades.indexOf(aptitudeGrade(data,job.id,a))-grades.indexOf(aptitudeGrade(data,job.id,b)))[0];
    m.equip={weapon:makeGear(g,main.id,{enh:enhancement,rarity:'rare'})};
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    const stats=computeStats(data,m);
    const healId='white_mage_A01';
    learnAndEquipSkill(data,m,healId);
    assert(m.loadout.actions.includes(healId));
    for(const mode of modes){
      const samples=Array.from({length:n},(_,i)=>{
        const seed=seedAt(i,0x58eef013);
        const setup=()=>{
          const copy=structuredClone(g),enemy=structuredClone(target);
          enemy.hp=enemy.maxHp=1e6;
          const battle=engine.createBattle(data,copy,{enemies:[enemy],seed,firstBattle:true,canFlee:false});
          modeBattle(battle,mode);
          battle.round=1;
          return [copy,battle];
        };
        const [atk,ab]=setup();
        ab.turn={side:'ally',i:0};
        engine.setPending(ab,{type:'attack',target:0},{wordId:'roster-hit'});
        const dealt=engine.collectBattleHits(ab,()=>engine.resolvePending(data,atk,ab,true))
          .filter(h=>h.target.side==='enemy').reduce((x,y)=>x+(y.damage??0),0);
        const [tank,tb]=setup();
        tb.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
        const taken=engine.collectBattleHits(tb,()=>engine.nextTurn(data,tank,tb))
          .filter(h=>h.target.side==='ally').reduce((x,y)=>x+(y.damage??0),0);
        const [heal,hb]=setup();
        heal.party[0].hp=1;
        hb.turn={side:'ally',i:0};
        const allowed=engine.actionOptions(data,heal,hb,0).skills.find(r=>r.skill.id===healId);
        assert(allowed&&!allowed.reason,job.id+' '+(allowed?.reason??'no healing action'));
        engine.setPending(hb,{type:'skill',skillId:healId,target:0},{wordId:'roster-heal'});
        engine.resolvePending(data,heal,hb,true);
        return {dealt,taken,healed:heal.party[0].hp-1,mpSpent:m.mp-heal.party[0].mp};
      });
      rows.push({source:'roster-control',inputKey:`${job.id}/${star}/${stage}/${enhancement}`,job:job.id,star,stage,
        enhancement,site,kind:'one_hit_and_heal',mode,accuracy:1,n,weapon:main.id,aptitude:aptitudeGrade(data,job.id,main),
        hp:stats.hp,mp:stats.mp,def:stats.def,res:stats.res,mnd:stats.mnd,
        ...Object.fromEntries(['dealt','taken','healed','mpSpent'].map(k=>[k,mean(samples.map(r=>r[k]))]))});
    }
  }
}
assert(rows.length);
assert.equal(new Set(rows.map(row=>row.mode)).size,modes.length);
if(options.has('csv')){
  const k=['source','policy','inputKey','star','stage','enhancement','site','floor','kind','mode','accuracy','n','wins','timeouts',
    'skill','job','load','weapon','aptitude','hp','mp','def','res','mnd','outcomes','rounds','questions','winRounds','winQuestions','dealt','taken','healed','mpSpent','enemyActions',
    'weakHits','remainingMp','endKo','fixedSkillCommands','fixedSkillHits','fixedSkillDamage'];
  const cell=x=>x==null?'':/[,"\n]/.test(String(x))?'"'+String(x).replaceAll('"','""')+'"':String(x);
  console.log([k.join(','),...rows.map(x=>k.map(y=>cell(x[y])).join(','))].join('\n'));
} else console.log(JSON.stringify({n,accuracy,modes,stars,stages,enhancements,rows},null,2));
