import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {strongEnemyDesigns} from '../js/strong-enemy-expansion-data.js';
import {makeEnemy} from '../js/battle.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';
import {strongExpansionOptions,strongExpansionPrepared,strongExpansionPerformed,strongExpansionRoundStart,strongExpansionEndRound,strongExpansionNoticeTransitions} from '../js/strong-enemy-expansion-combat.js';
import {pendingEnemyMechanic} from '../js/ui/enemy-redesign-view.js';

const data=await loadPublicGameData();
const pin={};pinEnemyStatPreview(data,pin);
const live=encounterStatsForRun(data,pin);
const noop=()=>{};
function setup(key){
  const design=strongEnemyDesigns.find(d=>d.key===key);
  const enemy=makeEnemy(live,design.id,{dungeonId:design.site});
  const b={round:1,enemies:[enemy],allies:[{statuses:{}},{statuses:{}}]};
  const game={party:[{hp:100},{hp:100}]};
  const options=()=>strongExpansionOptions(live,b,0,redesignChoices(live,game,b,0,[0,1],()=>100));
  return {enemy,b,options};
}

test('強敵の予告は行動不能で一巡経過しても、次に使用可能な行動枠まで保存される',()=>{
  const {enemy,b,options}=setup('01');
  const prep=options().find(o=>o.skill.kind==='strongPrepare').skill;
  strongExpansionPrepared(enemy,prep,1,noop);b.round=2;
  // 一巡丸ごとの行動阻害を再現。敵自身は行動していない。
  strongExpansionEndRound(b,noop);b.round=3;
  b.enemies[0]=JSON.parse(JSON.stringify(enemy));
  const saved=b.enemies[0];
  assert.equal(options()[0]?.skill.releaseOf,prep.id);
  assert.equal(pendingEnemyMechanic(saved,b.round)?.round,3);
  strongExpansionPerformed(saved,options()[0].skill,3,noop);
  assert.equal(saved.strongExpansionState.pending,undefined);
});

test('一時的な封印で予告技が使用不能でも、基本技の発動で予約を消さない',()=>{
  const {enemy,b,options}=setup('01');
  const prep=options().find(o=>o.skill.kind==='strongPrepare').skill;
  strongExpansionPrepared(enemy,prep,1,noop);b.round=2;
  enemy.statuses.seal={turns:1};
  const fallback=options()[0].skill;
  assert.equal(fallback.basic,true);
  strongExpansionPerformed(enemy,fallback,2,noop);
  assert.equal(enemy.strongExpansionState.pending?.id,prep.id);
  delete enemy.statuses.seal;b.round=3;
  assert.equal(options()[0].skill.releaseOf,prep.id);
});

test('予告後にMP不足になった場合は設計どおり解除し、基本技を使用する',()=>{
  const {enemy,b,options}=setup('01');
  const prep=options().find(o=>o.skill.kind==='strongPrepare').skill;
  strongExpansionPrepared(enemy,prep,1,noop);b.round=2;enemy.mp=0;
  assert.equal(options()[0].skill.basic,true);
  assert.equal(enemy.strongExpansionState.pending,undefined);
});

test('専用能力の予告も一時的な封印や沈黙で消失しない',()=>{
  const {enemy,b,options}=setup('27');b.round=2;
  const prep=options()[0].skill;
  assert.equal(prep.specialPrepare,true);
  strongExpansionPrepared(enemy,prep,2,noop);b.round=3;
  enemy.statuses.silence={turns:1};
  const fallback=options()[0].skill;
  assert.equal(fallback.basic,true);
  strongExpansionPerformed(enemy,fallback,3,noop);
  assert.equal(enemy.strongExpansionState.pending?.special,true);
  delete enemy.statuses.silence;b.round=4;
  assert.equal(options()[0].skill.name,enemy.skillProfile.special.strongSkill);
});

test('HP閾値の形態変化は一度だけ予告し、保存再開して次巡の開始時に切り替える',()=>{
  const {enemy,b}=setup('79');const logs=[];const log=s=>logs.push(s);
  strongExpansionRoundStart(b,log);
  assert.equal(enemy.strongExpansionState.phase,'closed');
  enemy.hp=Math.floor(enemy.maxHp/2);
  strongExpansionNoticeTransitions(b,log);strongExpansionNoticeTransitions(b,log);
  assert.equal(logs.filter(s=>s.includes('兆し')).length,1);
  assert.equal(enemy.strongExpansionState.phase,'closed');
  assert.equal(pendingEnemyMechanic(enemy,b.round)?.round,2);
  const saved=JSON.parse(JSON.stringify(b));saved.round=2;
  strongExpansionRoundStart(saved,log);
  assert.equal(saved.enemies[0].strongExpansionState.phase,'open');
  assert.equal(pendingEnemyMechanic(saved.enemies[0],saved.round),null);
});
