// Offline paired replay of naturally reached battle-entry snapshots.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {collectBattleHits,nextTurn,prepareQuizAction,skillMp} from '../../js/battle.js';
import {finishBattle} from '../../js/battle.js';
import {recoverAfterBattle} from '../../js/dungeon.js';
import {gearDef} from '../../js/character.js';
import {equipBlock,equipSkill,learnBlock,learnedSkillLevel,skillWeaponBlock,unequipSkill} from '../../js/growth.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
import {createStage7,equipStage7,purchaseStage7,stage7Options,stage7Resolve,startStage7Battle} from '../combat-stage7/runtime.mjs';
import {createWarriorLab,resolveWarriorLab,warriorId} from '../combat-stage7/warrior-skill-lab.mjs';
import {trimTownWeight} from './early-route-policy.mjs';

const commonPlan=['A01','A02','A03','P01','P02'];
const runtimeId = suffix=>'warrior_'+suffix;
const acquired = m=>m.equip.weapon?.id??null;
const add=(output,key,value=1)=>{output[key]=(output[key]??0)+value;};

function prepareTownLoadout(session, lead, mode){
  const {data,game}=session,m=game.party[lead], budget=m.ap, bought=[], unavailable={};
  const trimmed=game.party.map(m=>trimTownWeight(session,m));
  for(const suffix of commonPlan){
    const id=mode==='candidate'?warriorId(suffix):runtimeId(suffix);
    const skill=data.skills.get(id);
    if(!session.skills.has(id)){unavailable[suffix]='missing verified declaration';continue;}
    const weapon=skillWeaponBlock(data,m,skill);
    if(weapon){unavailable[suffix]=weapon;continue;}
    if(!learnedSkillLevel(m,skill)){
      const why=learnBlock(data,m,skill);
      if(why){unavailable[suffix]=why;continue;}
      bought.push([id,purchaseStage7(session,m,id)]);
    }
    const slot=skill.kind==='passive'?'passives':'actions';
    if(m.loadout[slot].includes(id))continue;
    const prior=runtimeId(suffix);
    const replaced=mode==='candidate'&&m.loadout[slot].includes(prior);
    if(replaced)unequipSkill(data,game,m,prior);
    const why=equipBlock(data,m,skill);
    if(why){unavailable[suffix]=why;if(replaced)equipSkill(data,m,prior);continue;}
    equipStage7(session,m,id);
  }
  assert.equal(m.ap,budget-bought.reduce((sum,[,cost])=>sum+cost,0));
  return {budget,remainingAP:m.ap,bought,unavailable,trimmed};
}

function initializeReplay(data, master, snapshot, mode){
  assert(['control','candidate'].includes(mode));
  const raw=structuredClone(snapshot.game);
  const lead=raw.party.findIndex(m=>m.job==='warrior');
  if(lead<0)return {missing:'No Warrior in natural snapshot'};
  const session = mode==='candidate' ? createWarriorLab(data,raw,{master,verification:true})
    : createStage7(data,raw,{sources:master,verification:true});
  const {game}=session,m=game.party[lead];
  const prep=prepareTownLoadout(session,lead,mode);
  const start={lead,weapon:acquired(m),gear:game.party.map(x=>Object.fromEntries(Object.entries(x.equip)
    .filter(([,g])=>g).map(([slot,g])=>[slot,{id:g.id,uid:g.uid,star:gearDef(session.data,g).star,enh:g.enh,rarity:g.rarity}]))),
    resources:game.party.map(x=>[x.lv,x.hp,x.mp]),gold:game.gold,
    foes:snapshot.battle.enemies.map(x=>[x.monsterId,x.lv,x.hp,x.maxHp])};
  return {session,lead,prep,start};
}

function fight(initial,snapshot,{mode,accuracy,seed,carry=false,reserveMp=0}){
  const {session,lead}=initial,{game}=session,m=game.party[lead];
  const entry=()=>({hp:game.party.map(x=>x.hp),mp:game.party.map(x=>x.mp),ex:game.party.map(x=>x.ultimateGauge??0)});
  const beforeFight=entry();
  // Rebuild engine objects under the same opted-in C50 rules, no healed/reset
  // party, granted EX, dropped equipment reroll, monster substitution or edit.
  const battle=startStage7Battle(session,{enemies:structuredClone(snapshot.battle.enemies),seed,
    canFlee:snapshot.battle.canFlee,firstBattle:snapshot.battle.firstBattle});
  assert.equal(battle.combatFormula.equipmentElements,'C50');
  const answer=rngFor(seed^0x48268ff3), metrics={questions:0,correct:0,leadActions:{},leadDamage:0,
    leadMpSpent:0,leadRecovery:0,teamDamageTaken:0};
  const mp={normal:0,actionOther:0,turn:0,turnLost:0,after:0,spent:0,denied:0,denials:{},correctNormal:0,
    wrongNormal:0,wrongNormalGain:0};
  let ko=0;
  const countKo=before=>{ko+=game.party.filter((x,i)=>x.hp<=0&&before[i]>0).length;};
  for(let ticks=0;ticks<750&&!battle.result;ticks++){
    const beforeTurn=m.mp, beforeTurnHp=game.party.map(x=>x.hp);
    for(const event of collectBattleHits(battle,()=>nextTurn(session.data,game,battle)))
      if(event.target.side==='ally')metrics.teamDamageTaken+=event.damage??0;
    countKo(beforeTurnHp);
    mp.turn+=Math.max(0,m.mp-beforeTurn);mp.turnLost+=Math.max(0,beforeTurn-m.mp);
    if(!battle.turn||!prepareQuizAction(session.data,game,battle))continue;
    const actor=battle.turn.i;
    const opts=stage7Options(session,battle,actor);
    let cmd=chooseAction(session.data,game,battle,opts);
    if(actor===lead&&cmd.type!=='item'){
      const alive=battle.enemies.flatMap((x,i)=>x.hp>0&&!x.statuses?.petrify?[i]:[]);
      const boss=alive.find(i=>battle.enemies[i].boss&&!battle.enemies[i].bounty);
      const id=mode==='candidate'?warriorId:runtimeId;
      const skill=(suffix)=>opts.skills.find(x=>x.skill.id===id(suffix)&&!x.reason)?.skill;
      const preferred=alive.length>=2?'A02':boss!=null&&!battle.enemies[boss].masterDebuffs?.[id('A03')+':def']
        ?'A03':null;
      const main=preferred?skill(preferred):null;
      const denied=[...(preferred?[preferred]:[]),...(!main?['A01']:[])]
        .filter(suffix=>opts.skills.find(x=>x.skill.id===id(suffix))?.reason==='MP が足りない');
      if(denied.length){mp.denied++;for(const suffix of denied)add(mp.denials,suffix);}
      const pick=main??skill('A01');
      if(pick&&alive.length){
        const targets=alive.slice(0,pick.effect.target_limit??1);
        const target=pick===main&&pick.id===id('A03')?boss:targets[0];
        cmd=reserveMp>0 && boss==null && m.mp-skillMp(session.data,m,pick,{battle,actor})<reserveMp
          ? {type:'attack',target}
          : {type:'skill',skillId:pick.id,target,...(pick.id===id('A02')?{targets}:{})};
      }
    }
    const before=game.party[actor].mp, leadBefore=m.mp, beforeActionHp=game.party.map(x=>x.hp), correct=answer()<accuracy;
    const run=mode==='candidate'?resolveWarriorLab:stage7Resolve;
    const events=collectBattleHits(battle,()=>run(session,battle,cmd,{wordId:'synthetic-answer'},correct));
    countKo(beforeActionHp);
    const leadChange=m.mp-leadBefore;
    mp.spent+=Math.max(0,-leadChange);
    if(actor===lead&&cmd.type==='attack'){
      if(correct){mp.correctNormal++;mp.normal+=Math.max(0,leadChange);}
      else{mp.wrongNormal++;mp.wrongNormalGain+=Math.max(0,leadChange);}
    }else mp.actionOther+=Math.max(0,leadChange);
    metrics.questions++;if(correct)metrics.correct++;
    for(const event of events)if(event.target.side==='ally')metrics.teamDamageTaken+=event.damage??0;
    if(actor===lead){
      add(metrics.leadActions,cmd.skillId??cmd.itemId??cmd.type);
      metrics.leadDamage+=events.filter(x=>x.target.side==='enemy').reduce((sum,x)=>sum+(x.damage??0),0);
      const mpChange=before-m.mp;
      metrics.leadMpSpent+=Math.max(0,mpChange);metrics.leadRecovery+=Math.max(0,-mpChange);
    }
  }
  const result={...metrics,rounds:battle.round,outcome:battle.result??'timeout',hp:game.party.map(x=>x.hp),mp:m.mp};
  if(carry){
    const close=entry();
    if(battle.result==='win'){
      const before=m.mp;finishBattle(session.data,game,battle);recoverAfterBattle(session.data,game);
      mp.after=m.mp-before;
    }
    assert.equal(m.mp,beforeFight.mp[lead]+mp.normal+mp.wrongNormalGain+mp.actionOther+mp.turn-mp.turnLost+mp.after-mp.spent,
      'Warrior MP ledger must reconcile to actual held MP');
    return {...result,site:snapshot.site,floor:snapshot.floor,naturalBattle:snapshot.battleNumber,
      boss:snapshot.battle.enemies.some(x=>x.boss&&!x.bounty),before:beforeFight,close,after:entry(),mpFlow:mp,ko};
  }
  return result;
}

export function replay(data,master,snapshot,options){
  const init=initializeReplay(data,master,snapshot,options.mode);
  if(init.missing)return init;
  return {prep:init.prep,start:init.start,...fight(init,snapshot,options)};
}

export function replayCarry(data,master,snapshots,{mode,accuracy,naturalSeed,replaySeed=naturalSeed,reserveMp=0}){
  assert(snapshots.length>=2);
  const init=initializeReplay(data,master,snapshots[0],mode);
  if(init.missing)return init;
  const rows=[];
  for(const snapshot of snapshots){
    const seed=(Math.imul(replaySeed,0x9e3779b1)^snapshot.battleNumber)>>>0;
    const r=fight(init,snapshot,{mode,accuracy,seed,carry:true,reserveMp});
    if(rows.length)assert.deepEqual(r.before,rows.at(-1).after,'whole party HP/MP/EX must carry between encounters');
    rows.push(r);
    if(r.outcome!=='win')break;
  }
  return {prep:init.prep,start:init.start,rows,bossReached:rows.at(-1).boss,
    bossWon:rows.at(-1).boss&&rows.at(-1).outcome==='win'};
}

export async function report(master, paths){
  const data=await loadLiveData(), balanceBefore=structuredClone(data.balance), rows=[];
  for(const file of paths){
    const capture=JSON.parse(readFileSync(file,'utf8'));
    for(const cfg of Object.values(capture.results))for(const [i,trial] of cfg.runs.entries()){
      // First authored ordinary and first boss of each reached site, per natural attempt.
      const picked=new Map();
      for(const snap of trial.bossStates){
        const scope=snap.battle.enemies.some(x=>x.boss)?'boss':'normal';
        const key=snap.site+':'+scope;
        if(!picked.has(key))picked.set(key,{snap,scope});
      }
      for(const {snap,scope} of picked.values()){
        const seed=(Math.imul(capture.seedStart+i,0x9e3779b1)^snap.battleNumber)>>>0;
        const control=replay(data,master,snap,{mode:'control',accuracy:cfg.rate,seed});
        const candidate=replay(data,master,snap,{mode:'candidate',accuracy:cfg.rate,seed});
        assert.equal(Boolean(control.missing),Boolean(candidate.missing));
        if(!control.missing){
          assert.deepEqual(control.start,candidate.start);
          assert.deepEqual(control.prep.trimmed,candidate.prep.trimmed);
        }
        rows.push({naturalSeed:capture.seedStart+i,seed,accuracy:cfg.rate,scope,site:snap.site,
          floor:snap.floor,naturalBattle:snap.battleNumber,control,candidate});
      }
    }
  }
  assert.deepEqual(data.balance,balanceBefore);
  assert(rows.length);
  return {rows};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [manifest,...paths]=process.argv.slice(2);
  const compact=paths[0]==='--compact';
  if(compact)paths.shift();
  const result=await report(JSON.parse(readFileSync(manifest,'utf8')),paths);
  const view=(run)=>run.missing?{missing:run.missing}:{outcome:run.outcome,questions:run.questions,rounds:run.rounds,
    teamDamageTaken:run.teamDamageTaken,leadActions:run.leadActions,leadDamage:run.leadDamage,
    leadMpSpent:run.leadMpSpent,leadRecovery:run.leadRecovery,prep:run.prep};
  const output=compact?{rows:result.rows.map(({control,candidate,...row})=>{
    const lead=control.start?.lead??-1;
    const gear=lead>=0?{...control.start.gear[lead].weapon}:null;
    if(gear)delete gear.uid;
    return {...row,gear,foes:control.start?.foes,control:view(control),candidate:view(candidate)};
  })}:result;
  console.log(JSON.stringify(output,null,2));
}
