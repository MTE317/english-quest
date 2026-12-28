import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { catalogMonsters } from '../js/monster-catalog.js';
import { makeEncounter } from '../js/encounter.js';
import { equippedGame } from './combat-fixtures.js';
import { equipSkill } from '../js/growth.js';
import { actionOptions, createBattle, enemyStatusChance, enemyStatusTier, makeEnemy,
  nextTurn, resolvePending, setPending } from '../js/battle.js';

const data = await loadLiveData();
const chance = (e, id='taunt', rate=.9, control=false) => enemyStatusChance(data,e,1,id,rate,control);

test('現行★1〜12の固定ボス配置と闘技場の全ボスで専用挑発は80〜90%', () => {
  const stars = new Set();
  const check = enemy => {
    const rate = chance(enemy);
    assert.ok(rate >= .8 && rate <= .9, enemy.monsterId+' '+rate);
    assert.notEqual(enemyStatusTier(data,enemy,'taunt'),'×',enemy.monsterId);
  };
  for (const row of data.dungeonFloors.filter(row=>row.worldFixedEncounter?.boss)) {
    const bosses = makeEncounter(data,row.dungeonId,row.floor,()=>.5).filter(e=>e.boss);
    assert.ok(bosses.length, row.dungeonId);
    stars.add(data.dungeons.get(row.dungeonId).rank);
    bosses.forEach(check);
  }
  assert.deepEqual([...stars].sort((a,b)=>a-b),[1,2,3,4,5,6,7,8,9,10,11,12]);
  const arena = catalogMonsters(data).filter(m=>m.arenaOnly);
  assert.ok(arena.length);
  arena.map(m=>makeEnemy(data,m.id)).filter(e=>e.boss).forEach(check);
});

test('ボス挑発のみ耐性・無効・連続拘束補正を解除し、低基礎率や通常敵・他異常の補正は維持する', () => {
  for (const tier of ['〇','△','×','◎','★']) {
    const enemy={boss:true,statusAffinity:{taunt:tier},statusHits:{taunt:4},controlGuardUntil:2};
    const expected = ['◎','★'].includes(tier) ? .9 : .855;
    assert.ok(Math.abs(chance(enemy)-expected)<1e-10,tier);
    assert.equal(chance(enemy,'taunt',.9,true),chance(enemy),tier);
    assert.equal(chance(enemy,'taunt',1.5),.9,tier);
  }
  const enemy={boss:true,statusAffinity:{taunt:'×',poison:'△',sleep:'〇',petrify:'★'},statusHits:{sleep:3},controlGuardUntil:2};
  assert.equal(chance(enemy,'taunt',.1),.095);
  assert.equal(chance(enemy,'poison'),.9*.5*.75);
  assert.equal(chance(enemy,'sleep',.9,true),0);
  assert.equal(chance(enemy,'petrify'),0);
  assert.equal(chance({...enemy,boss:false}),0);
  assert.equal(chance({...enemy,boss:false,statusAffinity:{taunt:'△'}}),.45);
  assert.equal(chance({...enemy,boss:false,statusAffinity:{taunt:'〇'}}),.9);
});

test('騎士の実スキルは従来無効のボスに成功し、保存再開後も単体攻撃を2行動誘導する', () => {
  const boss = catalogMonsters(data).find(m=>m.isBoss && m.statusAffinity?.taunt==='×' && !m.arenaOnly);
  assert.ok(boss);
  const fixture = seed => {
    const game = equippedGame(data,['knight','warrior','thief','white_mage','bard','black_mage'].map(job=>({job,name:job,icon:'x'})));
    const member=game.party[0], id='V2-knight-A06';
    member.learned.push(id);member.skillLevels??={};member.skillLevels[id]=1;
    equipSkill(data,member,id);
    const enemy = makeEnemy(data,boss.id,{boss:true});
    // 単体攻撃に固定した制御テスト。ボス個別の予告・全体攻撃は変更しない。
    Object.assign(enemy,{str:20,mag:20,actionCount:1,sureHit:true,
      skillProfile:{version:2,skills:[{id:'testBasic',name:'試験攻撃',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:'none'}]}});
    const b=createBattle(data,game,{enemies:[enemy],seed});
    b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];b.rng=seed;
    assert.equal(actionOptions(data,game,b,0).skills.find(s=>s.skill.id===id).reason,'');
    setPending(b,{type:'skill',skillId:id,target:0},{wordId:'probe'});
    assert.equal(resolvePending(data,game,b,true).blocked,undefined);
    return {game,b};
  };
  const {game,b}=fixture(20); // 旧通常相性の67.5%も上回る乱数（75.26%）。
  assert.equal(b.enemies[0].statuses.taunt.actor,0);
  assert.equal(b.enemies[0].statuses.taunt.turns,2);
  assert.equal(fixture(4).b.enemies[0].statuses.taunt,undefined); // 92.36%は失敗。
  const resumed=JSON.parse(JSON.stringify(b));
  for(let i=0;i<2;i++){
    const before=game.party.map(m=>m.hp);
    resumed.turn=null;
    resumed.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
    nextTurn(data,game,resumed);
    assert.ok(game.party[0].hp<before[0]);
    assert.deepEqual(game.party.slice(1).map(m=>m.hp),before.slice(1));
  }
  assert.equal(resumed.enemies[0].statuses.taunt,undefined);
});
