import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_FILES,buildGameData } from '../js/gamedata.js';
import { readCsv,readJson,seededRng,MemoryStorage } from './helpers.js';
import { makeEncounter,makeWorldBountyOffer } from '../js/encounter.js';
import { makeEnemy, createBattle, nextTurn, setPending, resolvePending, enemyIntent, elementMul, enemyStatusChance } from '../js/battle.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { worldDataForRun } from '../js/world-journey.js';
import { GameSession } from '../js/save.js';
import { startRun,startNextBattle,afterBattle } from '../js/dungeon.js';
const config=readJson('world_enemy_redesign.json');
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readJson(path):readCsv(path).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:config});

test('MAP1〜5の敵相性を読み込み、属性弱点とボスの状態異常相性を戦闘に適用する', () => {
  for (const [id, profile] of Object.entries(config.enemies)) {
    const enemy = makeEnemy(data, id);
    for (const attribute of [...enemy.weak, ...enemy.resist, ...enemy.strongWeak, ...enemy.immune]) {
      assert.ok(data.elements.has(attribute) && attribute !== 'none', id);
    }
    assert.ok(enemy.weak.every(attribute => !enemy.resist.includes(attribute)), id);
    if (['midboss', 'regionalBoss', 'optionalBoss'].includes(profile.grade)) {
      assert.ok(enemy.boss, id);
      assert.deepEqual(Object.keys(enemy.statusAffinity).sort(), [...data.statusEffects.keys()].sort(), id);
      const ranks = Object.values(enemy.statusAffinity);
      assert.ok(ranks.every(rank => ['〇','△','◎','★','×'].includes(rank)), id);
      assert.equal(enemy.statusAffinity.petrify, '×', id);
      assert.equal(enemy.statusAffinity.doom, '×', id);
      assert.ok(ranks.filter(rank => rank === '★').length <= 1, id);
      assert.ok([1, 2].includes(ranks.filter(rank => rank === '◎' || rank === '★').length), id);
    }
  }

  const strongEnemy = makeEnemy(data, 'map4_flame_ignel');
  assert.deepEqual(
    ['pierce', 'ice', 'water', 'fire', 'none'].map(attribute => elementMul(data, strongEnemy, attribute)),
    [1.5, 2, 1, 0, 1],
  );

  const boss = makeEnemy(data, 'map1_well_keeper');
  assert.ok(boss.boss);
  const statusChance = (id, control = false) => enemyStatusChance(data, boss, 1, id, 0.4, control);
  for (const [id, expected] of [['burn', 0.3], ['poison', 0.45], ['blind', 0.45], ['petrify', 0], ['doom', 0]]) {
    assert.ok(Math.abs(statusChance(id) - expected) < 1e-9, id);
  }
  assert.ok(Math.abs(statusChance('sleep', true) - 0.18) < 1e-9);
});

test('STEP6: 公開45地点と236個体・新規34素材・固定能力・旧遠征を接続',()=>{
  assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v2');assert.equal(data.worldRoutes.nodes.length,45);
  assert.equal(Object.keys(config.enemies).length,236);
  let added=0;
  for(const [id,m] of Object.entries(config.enemies)){
    const actual=data.monsters.get(id);assert.equal(actual.skillProfile.version,2);
    assert.deepEqual(actual.fixedStats,{level:m.level,...m.stats});assert.equal(actual.skillProfile.skills.length,m.actions.length);
    assert.ok(data.materials.has(actual.materialCommon)||!actual.materialCommon);
    if(m.newRewards){added++;assert.equal(actual.baseExp,m.newRewards.exp);assert.ok(data.essences.conversions[m.material.id]);}
  }
  assert.equal(added,34);
  const old=worldDataForRun(data,{worldLayout:'map1',worldVersion:2,worldEncounterRevision:'map1-v2'});
  assert.equal(old.worldRoutes.encounterRevision,'map1-v2');assert.equal(old.monsters.has('eq3_mantis'),false);
});
test('STEP6: 全518編成・四季・8体まで生成、固定能力を二重補正しない',()=>{
  const seen=new Set();
  for(const node of data.worldRoutes.nodes){
    for(const section of node.sections)for(const pattern of section.formation.patterns){
      // 対象の編成だけを指定して、抽選処理と実敵生成を通す。
      for(const season of ['spring','summer','autumn','winter']){
        const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===section.floorNumbers[0]);
        const formation={...section.formation,counts:{[pattern.count]:100},patterns:[pattern]};
        const units=makeEncounter(data,node.id,row.floor,()=>0,{season,rowOverride:{...row,worldEncounter:{...row.worldEncounter,formation}}});
        assert.equal(units.length,pattern.count);assert.ok(units.length<=8);
        for(const unit of units){
          const m=config.enemies[unit.monsterId];
          assert.equal(unit.maxHp,node.rank>=5 ? Math.round(m.stats.hp*.92) : m.stats.hp);
          assert.equal(unit.hp,unit.maxHp);
          assert.equal(unit.str,m.stats.str);
          assert.ok(['all',season].includes(m.season));
        }
      }
      seen.add(pattern.id);
    }
    for(const [floor,fixed] of Object.entries(node.fixedBattles)){const units=makeEncounter(data,node.id,Number(floor),seededRng(7),{boss:true,season:'spring'});assert.deepEqual(units.map(e=>e.monsterId),fixed.enemies);
      for(const e of units) assert.equal(e.maxHp,config.enemies[e.monsterId].stats.hp);
    }
  }
  assert.equal(seen.size,518);
});
test('STEP6: 賞金首31配置の全季節・御供数の定義が実行可能',()=>{
  for(const node of data.worldRoutes.nodes)for(const option of node.bounties)for(const floor of option.floors)for(const season of ['spring','summer','autumn','winter'])for(const size of Object.keys(option.escortCounts)){
    const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===floor);
    const offer=makeWorldBountyOffer(data,node.id,row,{...option,escortCounts:{[size]:100}},season,seededRng(4));
    assert.equal(offer.escortCount,Number(size));assert.equal(offer.enemies[0].monsterId,option.id);
    assert.ok(offer.enemies.every(e=>e.skillProfile.version===2));
    for(const e of offer.enemies) assert.equal(e.maxHp,config.enemies[e.monsterId].stats.hp);
  }
});
test('STEP6: 新規遠征開始と戦闘開始で新しい編成を使用',()=>{
  const session=new GameSession({storage:new MemoryStorage()});session.startNew(createNewGame(data,defaultPartySpecs(data)));
  const node=data.worldRoutes.nodes.find(n=>n.key==='01');
  startRun(data,session,{dungeonId:node.id,stoneId:'00',seed:48312,quizState:{asked:0}});
  assert.equal(session.run.worldEncounterRevision,'world-enemy-v2');startNextBattle(data,session);
  assert.ok(session.run.battle?.enemies.every(e=>e.skillProfile.version===2));
  const b=session.run.battle;const turn=nextTurn(data,session.game,b);if(turn){setPending(b,{type:'attack',target:0},{});resolvePending(data,session.game,b,true);}
});

test('STEP6: 予告・防御・発動を実際の戦闘ターンで処理する',()=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  const enemy=makeEncounter(data,data.worldRoutes.nodes[0].id,1,seededRng(51),{season:'spring'})[0];
  enemy.hp=enemy.maxHp=100000;enemy.str=enemy.mag=5;enemy.mp=enemy.maxMp=100;
  const skill={id:'step6_charge_test',name:'試験予告技',kind:'charge',targets:3,element:'slash',magic:false,power:1,weight:1,mp:3,cooldown:3};
  enemy.skillProfile={version:2,skills:[skill]};
  const b=createBattle(data,game,{enemies:[enemy],seed:917});
  const actions=[];const opts={onEnemyAction:(i,name)=>actions.push(name)};
  b.round=1;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  assert.ok(nextTurn(data,game,b,opts));assert.equal(enemy.redesignCharge.round,2);
  assert.equal(enemy.redesignCharge.targets.length,3);
  assert.equal(enemy.mp,97);
  const warning = enemyIntent(data, enemy, b.round);
  assert.equal(warning.warning, true);
  assert.equal(warning.cue, '力をためている');
  assert.deepEqual(actions, ['力をためている']);
  assert.ok(b.log.includes(`${enemy.name}は力をためている`));
  assert.ok(b.log.every(line => !line.includes(skill.name)));
  const resumedEnemy = JSON.parse(JSON.stringify(enemy));
  assert.equal(enemyIntent(data, resumedEnemy, b.round).cue, warning.cue);
  setPending(b,{type:'redesignGuard'},{});resolvePending(data,game,b,true);
  assert.equal(b.allies[0].redesignGuard.cut,.4);
  b.round=2;b.queue=[{side:'enemy',i:0}];
  nextTurn(data,game,b,opts);
  assert.equal(enemy.redesignCharge,undefined);
  assert.equal(enemy.mp,97);
  assert.ok(actions.some(name=>name==='試験予告技'));
});

test('予告がなくても防御で敵の物理・魔法ダメージを次の巡まで軽減する', () => {
  function damageTaken({ magic, guard, round }) {
    const game = createNewGame(data, defaultPartySpecs(data));
    const [member] = game.party;
    for (const ally of game.party.slice(1)) ally.hp = 0;
    const enemy = makeEnemy(data, 'iron_worm');
    Object.assign(enemy, { str: 40, mag: 40, sureHit: true, skillProfile: { version: 2, skills: [
      { id: 'test_hit', name: '試験攻撃', kind: 'attack', targets: 1, element: magic ? 'fire' : 'slash',
        magic, power: 1, weight: 1, mp: 0, cooldown: 0 },
    ] } });
    const b = createBattle(data, game, { enemies: [enemy], seed: 917 });
    const allyTurn = { side: 'ally', i: 0 };
    b.round = 1;
    b.queue = [allyTurn];
    assert.equal(enemyIntent(data, enemy, b.round).warning, false);
    if (guard) {
      nextTurn(data, game, b);
      setPending(b, { type: 'redesignGuard' }, {});
      resolvePending(data, game, b, true);
      assert.deepEqual(b.allies[0].redesignGuard, { through: 2, cut: .4 });
    }
    b.round = round;
    b.queue = [{ side: 'enemy', i: 0 }, allyTurn];
    const before = member.hp;
    nextTurn(data, game, b);
    return before - member.hp;
  }
  for (const magic of [false, true]) {
    for (const round of [1, 2, 3]) {
      const normal = damageTaken({ magic, round, guard: false });
      const guarded = damageTaken({ magic, round, guard: true });
      assert.ok(normal > 0);
      if (round <= 2) assert.ok(Math.abs(guarded - normal * .6) <= 1);
      else assert.equal(guarded, normal);
    }
  }
});

test('鉄喰いワームは地中に潜る描写を表示する', () => {
  const enemy = makeEnemy(data, 'iron_worm');
  const skill = enemy.skillProfile.skills.find(candidate => candidate.kind === 'charge');
  enemy.redesignCharge = { skill, targets: [0], names: ['前衛'], round: 3 };
  const intent = enemyIntent(data, enemy, 2);
  assert.equal(intent.warning, true);
  assert.equal(intent.cue, '地中に潜った');
});
test('STEP6: 実際の初回遠征を通常攻撃で決着させて報酬を処理する',()=>{
  const session=new GameSession({storage:new MemoryStorage()});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  const node=data.worldRoutes.nodes.find(n=>n.key==='01');
  startRun(data,session,{dungeonId:node.id,stoneId:'00',seed:48312,quizState:{asked:0}});
  startNextBattle(data,session);
  const b=session.run.battle;
  for(let turns=0;turns<1000&&!b.result;turns++){
    const turn=nextTurn(data,session.game,b);
    if(!turn)break;
    const target=b.enemies.findIndex(e=>e.hp>0&&!e.statuses.petrify);
    setPending(b,{type:'attack',target},{});resolvePending(data,session.game,b,true);
  }
  assert.equal(b.result,'win','初回の通常戦は初期装備と通常攻撃の正答で勝てること');
  const outcome=afterBattle(data,session);
  assert.equal(outcome.result,'win');assert.ok(outcome.growth.some(g=>g.xp>0&&g.ap>0));
  assert.ok(outcome.loot&&Number.isFinite(outcome.loot.gold));
});
