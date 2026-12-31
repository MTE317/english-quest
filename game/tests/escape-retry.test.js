import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, normalizeGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {formationKey,chooseAuthoredFormation} from '../js/encounter-shared.js';
import { startRun, startNextBattle, afterBattle, chooseWorldExit, returnToTown, chooseWorldBounty, discardBountyRetry, flushPendingLoot } from '../js/dungeon.js';

const world = realGameData({ world: true });
const legacy = realGameData();
const party = ['warrior', 'knight', 'white_mage', 'black_mage', 'thief', 'bard']
  .map(job => ({ name: job, job, icon: 'human_01' }));

function fixture(data, dungeonId = 'world_a') {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const game = createNewGame(data, party);
  game.cleared.windward_plain = 1;
  session.startNew(game);
  startRun(data, session, { dungeonId, stoneId: '00', quizState: { asked: 0 }, seed: 37 });
  return { session, storage };
}

function win(data, session) {
  startNextBattle(data, session);
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  session.run.battle.result = 'win';
  afterBattle(data, session);
}

function flee(data, session) {
  session.run.battle.result = 'fled';
  return afterBattle(data, session);
}

test('2戦目の逃走は進行・報酬・踏破を増やさず、再読込後も2戦目で敵を再抽選する', () => {
  let { session, storage } = fixture(world);
  win(world, session);
  assert.equal(session.run.floor, 2);
  const before = structuredClone({ earned: session.run.earned, backpack: session.run.backpack,
    gold: session.game.gold, rankPoints: session.game.rankPoints,
    growth: session.game.party.map(({ xp, ap }) => ({ xp, ap })), map: session.game.worldJourney });
  const formations = new Set();
  for (let attempt = 0; attempt < 12; attempt++) {
    const rng = session.run.rng;
    startNextBattle(world, session);
    const enemies = session.run.battle.enemies;
    formations.add(enemies.map(enemy => enemy.monsterId).join(','));
    assert.notEqual(session.run.rng, rng);
    assert.ok(enemies.every(enemy => enemy.hp === enemy.maxHp && enemy.mp === enemy.maxMp));
    assert.ok(enemies.every(enemy => Object.keys(enemy.statuses).length === 0));
    enemies[0].hp = 1;
    enemies[0].statuses.poison = { turns: 3 };
    session.game.party[0].hp = 5;
    session.game.party[0].mp = 1;
    session.run.battle.allies[0].statuses.poison = { turns: 2, n: 1 };
    session.run.quiz.asked++;
    const result = flee(world, session);
    assert.equal(result.loot, null);
    assert.deepEqual(result.growth, []);
    assert.equal(session.run.floor, 2);
    assert.equal(session.run.battleIndex, 0);
    assert.equal(session.run.state, 'ready');
    assert.equal(session.run.cleared, false);
    assert.deepEqual(session.run.worldClears, {});
    assert.equal(session.run.bossEncounter, undefined);
    assert.throws(() => chooseWorldExit(world, session, 'left', session.run.worldVisit), /出口/);
    session = new GameSession({ storage });
    normalizeGame(world, session.game, session.run);
    assert.equal(session.run.floor, 2);
    assert.equal(session.run.quiz.asked, attempt + 1);
    assert.equal(session.game.party[0].hp, 5);
    assert.equal(session.game.party[0].mp, 1);
    assert.ok(session.game.party[0].persist.includes('poison'));
  }
  assert.ok(formations.size > 1, '乱数を巻き戻さず、再挑戦ごとに通常敵を再抽選する');
  assert.deepEqual(session.run.earned, before.earned);
  assert.deepEqual(session.run.backpack, before.backpack);
  assert.equal(session.game.gold, before.gold);
  assert.equal(session.game.rankPoints, before.rankPoints);
  assert.deepEqual(session.game.party.map(({ xp, ap }) => ({ xp, ap })), before.growth);
  assert.deepEqual(session.game.worldJourney, before.map);
  win(world, session);
  assert.equal(session.run.floor, 3);
});

test('1階に複数戦ある旧形式でも、逃走では階も階内の戦闘番号も進まない', () => {
  const { session } = fixture(world);
  session.run.route[0].battles = 3;
  win(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 1);
  startNextBattle(world, session);
  flee(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 1);
  win(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 2);
});

for (const floor of [2, 4]) test(`${floor === 2 ? '途中の中ボス' : '最終ボス'}は取り巻きも同じ編成で全回復し、状態異常・能力変化を持ち越さない`, () => {
  let { session, storage } = fixture(legacy, 'mossy_cave');
  // 中間にもボスを置いた経路を使い、位置によらず同じ再戦処理になることを確かめる。
  session.run.floor = floor;
  const row = session.run.route.find(row => row.floor === floor);
  row.introEncounter = null;
  row.lastBattleIsBoss = true;
  row.bossEscorts = 2;
  startNextBattle(legacy, session);
  const original = JSON.parse(JSON.stringify(session.run.battle.enemies));
  assert.equal(original.length, 3);
  assert.ok(original[0].boss);
  for (let attempt = 0; attempt < 2; attempt++) {
    session.run.battle.enemies.forEach(enemy => {
      enemy.hp = 0;
      enemy.mp = 0;
      enemy.str *= 2;
      enemy.buffs.str = [0.5, 3];
      enemy.debuffs.def = [0.3, 3];
      enemy.statuses.poison = { turns: 3 };
      enemy.statusHits.sleep = 2;
      enemy.controlGuardUntil = 10;
    });
    flee(legacy, session);
    assert.equal(session.run.floor, floor);
    assert.equal(session.run.battleIndex, 0);
    assert.equal(session.run.state, 'ready');
    assert.equal(session.run.cleared, false);
    assert.throws(() => returnToTown(legacy, session), /帰れない/);
    session = new GameSession({ storage });
    normalizeGame(legacy, session.game, session.run);
    startNextBattle(legacy, session);
    assert.deepEqual(session.run.battle.enemies, original);
  }
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  session.run.battle.result = 'win';
  afterBattle(legacy, session);
  assert.equal(session.run.bossEncounter, undefined);
  if (floor === 2) {
    assert.equal(session.run.floor, 3);
    assert.equal(session.run.cleared, false);
    startNextBattle(legacy, session);
    assert.ok(session.run.battle.enemies.every(enemy => !enemy.boss));
  } else assert.equal(session.run.state, 'cleared');
});

test('更新前に開始したボス戦のセーブでも、逃走後は同じ位置で全回復したボスに再挑戦できる', () => {
  const { session, storage } = fixture(legacy, 'mossy_cave');
  session.run.floor = 4;
  startNextBattle(legacy, session);
  const bossId = session.run.battle.enemies[0].monsterId;
  delete session.run.bossEncounter;
  session.run.battle.enemies[0].hp = 1;
  session.run.battle.enemies[0].mp = 0;
  session.save();
  const loaded = new GameSession({ storage });
  flee(legacy, loaded);
  startNextBattle(legacy, loaded);
  const boss = loaded.run.battle.enemies[0];
  assert.equal(loaded.run.floor, 4);
  assert.equal(boss.monsterId, bossId);
  assert.equal(boss.hp, boss.maxHp);
  assert.equal(boss.mp, boss.maxMp);
});

// Public authored encounters use two-stage weighted formations, not the historical pools above.
const live = await loadLiveData();

test('現行通常戦は同じ敵構成を除外し、逃走後の保存再開でも毎回別編成を抽選する',()=>{
  const storage=new MemoryStorage();
  let session=new GameSession({storage});
  session.startNew(createNewGame(live,defaultPartySpecs(live)));
  startRun(live,session,{dungeonId:'map1_grassland',stoneId:'00',seed:37});
  session.updateRun(run=>{delete run.bounty;});
  const patterns=session.run.route[0].worldEncounter.formation.patterns;
  assert.ok(new Set(patterns.map(p=>formationKey(p.enemies))).size>1);
  const earned=structuredClone(session.run.earned);
  let previous;
  for(let i=0;i<15;i++){
    const rng=session.run.rng;
    startNextBattle(live,session);
    const b=session.run.battle;
    const key=formationKey(patterns.find(p=>p.id===b.enemies[0].formationId).enemies);
    assert.notEqual(key,previous);
    assert.notEqual(session.run.rng,rng);
    assert.equal(session.run.retryFormation,undefined);
    const saved=structuredClone(b);
    session=new GameSession({storage});
    session.load(live);
    assert.deepEqual(session.run.battle,saved);
    flee(live,session);
    assert.equal(session.run.retryFormation,key);
    assert.equal(session.run.floor,1);
    assert.equal(session.run.battleIndex,0);
    assert.deepEqual(session.run.earned,earned);
    session=new GameSession({storage});
    session.load(live);
    assert.equal(session.run.retryFormation,key);
    previous=key;
  }
  win(live,session);
  assert.equal(session.run.retryFormation,undefined);
  assert.equal(session.run.floor,2);
});

test('再抽選は同種・同数で並び順だけ違う編成も除外し、候補1種では元の抽選に戻る',()=>{
  const patterns=[{id:'a',count:2,enemies:['a','b'],weight:10},
    {id:'b',count:2,enemies:['b','a'],weight:10},
    {id:'c',count:1,enemies:['c'],weight:1}];
  const f={counts:{1:1,2:100},patterns};
  const key=formationKey(['a','b']);
  assert.equal(chooseAuthoredFormation(f,()=>.99,live,null,key).id,'c');
  assert.equal(chooseAuthoredFormation({...f,counts:{2:100},patterns:patterns.slice(0,2)},()=>0,live,null,key).id,'a');
});

test('現行固定戦は再抽選対象外で逃走後も同じ編成を全回復して再戦する',()=>{
  // Use an actual public fixed-boss route, keeping all other rules of the public release.
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(live,defaultPartySpecs(live)));
  startRun(live,s,{dungeonId:'map1_grassland',stoneId:'00',seed:37});
  const row=live.dungeonFloors.find(r=>r.worldFixedEncounter&&r.dungeonId==='map1_grassland')
    ?? live.dungeonFloors.find(r=>r.worldFixedEncounter);
  s.updateRun(run=>{
    run.dungeonId=row.dungeonId;
    run.route=live.dungeonFloors.filter(r=>r.dungeonId===row.dungeonId);
    run.floor=row.floor;
    delete run.bounty;
  });
  startNextBattle(live,s);
  const original=structuredClone(s.run.battle.enemies);
  s.run.battle.enemies[0].hp=1;
  flee(live,s);
  assert.equal(s.run.retryFormation,undefined);
  startNextBattle(live,s);
  assert.deepEqual(s.run.battle.enemies,original);
});

// The actual current public bounty placement, not an injected enemy group.
function liveBountyFixture() {
  for (const seed of [1980,5000,10000,100000,123456,789012,456789,987654,20261229]) {
    const storage=new MemoryStorage(), session=new GameSession({storage});
    session.startNew(createNewGame(live,defaultPartySpecs(live)));
    startRun(live,session,{dungeonId:'map1_grassland',seed,stoneId:'00'});
    if(!session.run.bounty?.optional)continue;
    while(session.run.floor<session.run.bounty.floor) {
      win(live,session);
      flushPendingLoot(live,session);
    }
    startNextBattle(live,session);
    assert.equal(session.run.state,'bounty_choice');
    return {session,storage};
  }
  assert.fail('賞金首の出現シードがない');
}

test('現行賞金首から逃走すると同じ戦闘枠で通常敵の再抽選に戻り、再読込でも賞金首を再提示しない',()=>{
  let {session,storage}=liveBountyFixture();
  assert.ok(live.currentBattleOnly);
  const offer=structuredClone(session.run.bountyEncounter);
  const id=session.run.bounty.id, {floor,battleIndex}=session.run;
  chooseWorldBounty(live,session,'challenge',offer.instanceId);
  const before=structuredClone({earned:session.run.earned,backpack:session.run.backpack});
  const bounty=session.run.battle.enemies.find(e=>e.bounty);
  assert.ok(bounty);
  bounty.hp=0; // 部分討伐でも、逃走は報酬・討伐加算なし。
  session.game.party[0].hp=5;
  assert.equal(flee(live,session).loot,null);
  assert.equal(session.run.state,'ready');
  assert.equal(session.run.bounty,undefined);
  assert.equal(session.run.bountyEncounter,undefined);
  assert.ok(session.run.presentedBounties.includes(id));
  assert.equal(session.game.catalog.defeats?.[id]??0,0);
  assert.deepEqual(session.run.earned,before.earned);
  assert.deepEqual(session.run.backpack,before.backpack);
  let previous;
  for(let attempt=0;attempt<5;attempt++) {
    session=new GameSession({storage});
    session.load(live);
    assert.equal(session.run.floor,floor);
    assert.equal(session.run.battleIndex,battleIndex);
    assert.equal(session.game.party[0].hp,5);
    assert.throws(()=>chooseWorldBounty(live,session,'challenge',offer.instanceId),/賞金首を選べません/);
    const rng=session.run.rng;
    startNextBattle(live,session);
    assert.notEqual(session.run.rng,rng);
    assert.ok(session.run.battle.enemies.every(e=>!e.bounty));
    const row=session.run.route.find(row=>row.floor===floor);
    const key=formationKey(row.worldEncounter.formation.patterns.find(p=>p.id===session.run.battle.enemies[0].formationId).enemies);
    assert.notEqual(key,previous);
    previous=key;
    flee(live,session);
  }
  win(live,session);
  if(floor===session.run.route.length)assert.equal(session.run.cleared,true);
  else assert.equal(session.run.floor,floor+1);
});

for (const state of ['retry','challenge']) test('旧賞金首再戦セーブを通常抽選に戻す: '+state,()=>{
  let {session,storage}=liveBountyFixture();
  const instance=session.run.bountyEncounter.instanceId;
  session.updateRun(run=>{
    run.bounty.state=run.bountyEncounter.state=state;
    run.state=state==='retry'?'bounty_choice':'ready';
  });
  session=new GameSession({storage});
  if(state==='retry') {
    assert.throws(()=>chooseWorldBounty(live,session,'challenge',instance),/賞金首を選べません/);
    // Same transaction used by the public page to show the recovery screen.
    assert.equal(session.updateRun(discardBountyRetry),true);
    assert.equal(session.run.state,'ready');
  }
  startNextBattle(live,session);
  assert.equal(session.run.bounty,undefined);
  assert.equal(session.run.bountyEncounter,undefined);
  assert.ok(session.run.battle.enemies.every(e=>!e.bounty));
});
