// STEP 2: fail-closed compiler for exactly two authored water spells.
import assert from 'node:assert/strict';
import {createTimedSupportLab,resolveTimedSupportLab} from './timed-support-skill-lab.mjs';
import {STAGE7_GENERATION} from './runtime.mjs';

export const FLOOD_ID='stage7_lab_elementalist_flood11';
export const TORRENT_ID='stage7_lab_summoner_torrent09';
const profiles=[
  {id:FLOOD_ID,designId:'V2-elementalist-A11',job:'elementalist',name:'大瀑布',chance:'—',
    duration:'即時／常時／回数制（効果欄）',parse(text){
      assert.equal(text,'基本攻撃／追加効果なし'); return {};
    }},
  {id:TORRENT_ID,designId:'V2-summoner-A09',job:'summoner',name:'水精の奔流',chance:'85%',duration:'3対象行動',parse(text){
      const value=/^SPD低下(\d+)%（基礎付与率85%）（3対象行動）$/.exec(text)?.[1];
      assert(Number(value)>0&&Number(value)<=50,'Unexpected slow coefficient');
      // This existing hook checks landed positive HP damage, survival and statdown resistance.
      return {mystic:{statDebuff:{stat:'spd',value:Number(value)/100,rate:.85,turns:3}}};
    }},
];
export function createWaterAttackLab(base,game,options={}){
  const session=createTimedSupportLab(base,game,options);
  if(session.generation!==STAGE7_GENERATION)return session;
  for(const {id,designId,job,name,chance,duration,parse} of profiles){
    const row=options.master.skills.find(s=>s.designId===designId);
    assert(row&&row.legacyEvidence.runtimeId==null,designId);
    assert.deepEqual([row.jobId,row.kind,row.name],[job,'active',name]);
    const e=row.effectCandidate;
    assert.deepEqual([e.category,e.target,e.reference,e.attribute,e.unit,e.equipment,e.chance,e.duration,e.trigger,e.tradeoff,e.inheritance],
      ['魔法／MAG能力攻撃','敵全体','MAG','水100%','倍（攻撃基礎）','なし（個別条件は要照合）',chance,duration,
        'なし（有効な対象が必要）','なし（MP/EX別欄）','汎用']);
    assert.deepEqual(row.ap.prerequisites,[]);
    assert([row.baseMp,row.capacity,row.ap.learn].every(n=>Number.isSafeInteger(n)&&n>0));
    assert.equal(row.levels.length,5);
    assert.equal(row.levelMax,5);
    assert.equal(row.levels[0].ap,row.ap.learn);
    const ranks=row.levels.map((l,i)=>{
      assert(l.level===i+1&&Number.isSafeInteger(l.ap)&&l.ap>0&&Number.isFinite(l.multiplier)&&l.multiplier>0,designId);
      return {ap:l.ap,effect:{m:l.multiplier,rules:parse(l.effectText)}};
    });
    assert(!session.data.skills.has(id));
    session.data.skills.set(id,{id,job,kind:'attack',name,path:'lab',stage:1,elements:['water'],
      cost:row.capacity,apToLearn:row.ap.learn,mp:row.baseMp,
      effect:{master:true,base:'mag',tags:['magic','active'],element:'water',tgt:'all',
        prerequisites:[],...ranks[0].effect,levels:ranks.slice(1)}});
    session.skills.set(id,{id,designId,supportedMax:5,proposedMax:5,ultimateEligible:row.ap.countsForUltimate});
    session.unresolved=session.unresolved.filter(row=>row.designId!==designId);
  }
  return session;
}

export function resolveWaterAttackLab(session,battle,action,question,correct){
  if(action.type==='skill'&&[FLOOD_ID,TORRENT_ID].includes(action.skillId)){
    assert(session.generation===STAGE7_GENERATION&&battle.stage7Generation===STAGE7_GENERATION
      &&session.skills.has(action.skillId),'Water attack lab disabled');
    assert(action.targets==null,'The all-enemy spell does not accept selected targets');
  }
  return resolveTimedSupportLab(session,battle,action,question,correct);
}
