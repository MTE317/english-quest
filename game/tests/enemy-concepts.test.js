import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {makeEnemy,createBattle} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp} from '../js/character.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks,startRun,startNextBattle} from '../js/dungeon.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {enemyConceptEditsV1} from '../js/enemy-concepts-v1.js';
import {redesignChoices,conditionalPower,redesignAvailable} from '../js/enemy-actions-v2.js';
import {MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';

const current=await loadLiveData({legacyBattleFixtures:true}), archived=current.previousEnemyRedesignWorld;
const data={...current,...archived,monsters:new Map([...current.monsters,...archived.monsters])};
const rules=activeWorldEnemyCombatRules(data);
const originalLedger=JSON.parse(readFileSync(new URL('../../docs/design/enemy-multi-action-concepts-20261216/ledger.json',import.meta.url))).rows;
// 12/16の査定は履歴として残し、闘技場だけは再検証時の行動回数を使う。
const arenaResults=JSON.parse(readFileSync(new URL('../verification/job-arena/tier-balance.json',import.meta.url)));
const ledger=originalLedger.map(r=>r.grade==='arena' ? {...r,actionCount:arenaResults.actionCounts[r.id]} : r);
const review=JSON.parse(readFileSync(new URL('../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url))).rows;
const decisions=new Map(ledger.map(r=>[r.id,r]));
const oldCounts=Object.fromEntries(ledger.filter(r=>r.previousCount>1).map(r=>[r.id,r.previousCount]));
const legacy={...data,balance:{...data.balance,enemy_action_counts:oldCounts,enemy_concept_revision:0}};
function unit(source,r,c,revision=1){
  const e=makeEnemy(source,r.id,{dungeonId:c.dungeonId,boss:c.bossId===r.id||c.arena});
  if(c.bountyId===r.id){e.bounty=true;e.boss=false;}
  const ctx={...rules,enemyConceptRevision:revision,dungeonId:c.dungeonId,floor:c.floor};
  if(c.arena)applyEnemyConcepts(ctx,[e]);else applyEnemyTacticsForRun(ctx,[e]);
  applyScopedBossBasicAttacks(ctx,[e]);
  return e;
}

test('公開245種のうち67種を個別査定、通常・季節は変更しない。2回47種、3回3種',()=>{
  assert.equal(review.length,245);
  assert.equal(ledger.length,67);
  assert.equal(decisions.size,67);
  assert.deepEqual(data.balance.enemy_action_counts,Object.fromEntries(ledger.filter(r=>r.actionCount>1).map(r=>[r.id,r.actionCount])));
  assert.equal(activeEnemyConceptRevision(data),1);
  assert.equal(ledger.filter(r=>r.actionCount===2).length,47);
  assert.equal(ledger.filter(r=>r.actionCount===3).length,3);
  for(const r of review){
    const proposal=decisions.get(r.id);
    assert.equal(!!proposal,!['normal','seasonal'].includes(r.grade));
    const before=unit(legacy,r,r.representative,0),after=unit(data,r,r.representative);
    assert.equal(after.actionCount,proposal?.actionCount??1,r.id);
    const {actionCount:ac,skillProfile:ap,...a}=after,{actionCount:bc,skillProfile:bp,...b}=before;
    assert.deepEqual(a,b,r.id); // 能力、属性相性、報酬に関わる個体属性は不変。
    if(!proposal)assert.deepEqual(ap,bp,r.id);
    if(proposal)assert.deepEqual(enemyConceptEditsV1[r.id]??{},proposal.skillEdits,r.id);
  }
});

test('全対象の地点別プロファイルに技差分が適用され、範囲・状態・効果・制限が実在する',()=>{
  let locations=0;
  for(const r of ledger){
    const sites=data.worldRoutes.nodes.filter(n=>n.habitat?.some(h=>h.id===r.id));
    if(r.grade==='arena')sites.push({id:null});
    assert.ok(sites.length,r.id);
    for(const node of sites){
      const floors=node.id?new Set([...node.sections.flatMap(s=>s.floorNumbers),...Object.keys(node.fixedBattles??{}).map(Number)]):[null];
      for(const floor of floors){
        const context={dungeonId:node.id,floor,arena:!node.id,bossId:node.fixedBattles?.[floor]?.boss,bountyId:r.grade==='bounty'?r.id:null};
        const e=unit(data,r,context),skills=e.skillProfile.skills;
        locations++;
        assert.equal(skills.filter(s=>s.basic).length,1,r.id);
        for(const [id,patch] of Object.entries(r.skillEdits)){
          const actual=skills.find(s=>s.id===id);
          assert.ok(actual,r.id);
          for(const [k,v] of Object.entries(patch))assert.deepEqual(actual[k],v,r.id+' '+k);
        }
        for(const s of skills){
          assert.ok(Number.isFinite(s.weight)&&s.weight>=0);
          assert.ok(Number.isInteger(s.cooldown)&&s.cooldown>=0);
          assert.ok(Number.isFinite(s.mp)&&s.mp>=0);
          if(s.maxUses!=null)assert.ok(Number.isInteger(s.maxUses)&&s.maxUses>0);
          if(s.kind==='attack'||s.kind==='charge')assert.ok(s.targets==='all'||(Number.isInteger(s.targets)&&s.targets>0&&s.targets<=6));
          for(const a of s.ailments??[]){assert.ok(data.statusEffects.has(a.id));assert.ok(a.rate>=0&&a.rate<=1);}
          if(s.kind==='heal'&&r.actionCount>1)assert.ok(s.maxUses>0&&s.cooldown>0);
          if(s.kind==='attack'&&s.priority>0)assert.ok(s.cooldown>0);
        }
      }
    }
  }
  assert.ok(locations>=400);
});

test('条件付き追撃は付与直後には行わず、味方行動後のみ成立・解除で不成立。MPと巡の再使用も共有',()=>{
  let checked=0;
  for(const r of review.filter(r=>decisions.has(r.id))){
    const e=unit(data,r,r.representative);
    const g=createNewGame(data,defaultPartySpecs(data)),b=createBattle(data,g,{enemies:[e],seed:37});
    b.round=4;
    for(const skill of e.skillProfile.skills.filter(s=>s.priority>0&&s.when?.afterPlayerCommandSinceAilment&&s.effect?.powerIfHitTargetHasAny)){
      const ailment=skill.when.targetHasAny[0];
      b.allies[0].statuses={ [ailment]:{turns:3,n:1} };
      b.allies[0].redesignStatusClock={[ailment]:0};b.redesignPlayerActions=0;
      const available=()=>redesignChoices(data,g,b,0,[0],maxHp).some(x=>x.skill.id===skill.id);
      assert.equal(available(),false,r.id);
      b.redesignPlayerActions=1;
      assert.equal(available(),true,r.id);
      assert.ok(conditionalPower(skill,b.allies[0])>1);
      assert.equal(redesignAvailable({...e,mp:0},skill,b.round),false);
      assert.equal(redesignAvailable({...e,skillReadyRound:{[skill.id]:b.round+1}},skill,b.round),false);
      delete b.allies[0].statuses[ailment];
      assert.equal(available(),false,r.id);
      assert.equal(conditionalPower(skill,b.allies[0]),1);
      checked++;
    }
  }
  assert.ok(checked>=10);
});

test('遠征の新旧世代・回数の保存と再読込、闘技場の開始前セーブも固定',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:12});
  const saved=new GameSession({storage});
  assert.equal(saved.run.enemyConceptRevision,1);
  assert.deepEqual(saved.run.enemyActionCounts,data.balance.enemy_action_counts);
  startNextBattle(data,saved);
  const resumed=new GameSession({storage});
  assert.deepEqual(resumed.run.battle.enemies,saved.run.battle.enemies);
  const arena=review.find(r=>r.grade==='arena'&&decisions.get(r.id).actionCount===3);
  const pending={};pinEnemyActionCounts(data,pending);pending.enemyConceptRevision=1;
  const newer=unit(enemyActionDataForRun(legacy,pending),arena,arena.representative,pending.enemyConceptRevision);
  const older=unit(enemyActionDataForRun(data,{}),arena,arena.representative,0);
  assert.equal(newer.actionCount,3);assert.equal(older.actionCount,1);
  assert.notDeepEqual(newer.skillProfile,older.skillProfile);
});

test('闘技場の★3・4は開始済みの行動回数を維持し、新規挑戦だけ変更する',()=>{
  const pending={};
  pinEnemyActionCounts({...data,balance:{...data.balance,enemy_action_counts:{
    ...data.balance.enemy_action_counts,job_trial_v2_3:3,job_trial_v2_4:2,
  }}},pending);
  const resumed=enemyActionDataForRun(data,JSON.parse(JSON.stringify(pending)));
  for(const [id,lv,before,after] of [['job_trial_v2_3',25,3,2],['job_trial_v2_4',35,2,3]]){
    assert.equal(makeEnemy(resumed,id,{lv,boss:true}).actionCount,before);
    assert.equal(makeEnemy(data,id,{lv,boss:true}).actionCount,after);
  }
});
