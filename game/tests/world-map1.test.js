import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realGameData, MemoryStorage, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown, chooseWorldExit, surveyWorldExit, cancelWorldSurvey } from '../js/dungeon.js';
import { worldEntries, worldNode, worldGraph, worldDestinationInfo } from '../js/world-journey.js';
import { makeEncounter, makeWorldBountyOffer } from '../js/encounter.js';
import { enemyDisplayOrders } from '../js/ui/battle-view.js';
import { enemyIntent, stealableIds } from '../js/battle.js';
import { enemySkillAllowed, spendEnemySkill } from '../js/monster-skills.js';
import { buyGuildHabitat, guildHabitatInfo } from '../js/guild-habitat.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = realGameData({ world: 'map1' });
function fixture(gameData = data) {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(createNewGame(gameData, defaultPartySpecs(gameData)));
  return { storage, session };
}
const start = (s, key = '01', d = data) => startRun(d, s, {
  dungeonId: worldNode(d, key).id, stoneId: '00', seed: 48312, quizState: { asked: 0 },
});
function win(s, d = data) {
  if (!s.run.battle) startNextBattle(d, s);
  if (s.run.state==='bounty_choice') chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
  s.run.battle.enemies.forEach(e => { e.hp = 0; });
  s.run.battle.result = 'win';
  afterBattle(d,s);
  flushPendingLoot(d,s);
}
function clear(s, d = data) {
  while (s.run.state === 'ready') win(s,d);
  assert.equal(s.run.state, 'cleared');
}
const survey = (s, dir) => surveyWorldExit(data,s,dir,s.run.worldVisit);
const enter = (s, dir) => chooseWorldExit(data,s,dir,s.run.worldVisit);
const step = (s,dir) => { assert.equal(survey(s,dir),null); return enter(s,dir); };

test('★1のボス戦を保存再開すると、出発時の超過Lv補正で一度だけ精算する', async () => {
  const live = await loadLiveData();
  const {session, storage} = fixture(live);
  start(session, '01', live);
  clear(session, live);
  surveyWorldExit(live, session, 'left', session.run.worldVisit);
  chooseWorldExit(live, session, 'left', session.run.worldVisit);
  win(session, live);
  win(session, live);
  startNextBattle(live, session);
  assert.ok(session.run.battle.enemies.some(e => e.boss && e.lv === 7));
  delete session.run.levelBasedXp; // A save created before the new EXP model.
  session.game.party[0].lv = 11;
  session.run.battle.enemies.forEach(e => { e.hp = 0; });
  session.run.battle.result = 'win';
  session.save();

  const legacyStorage = new MemoryStorage();
  legacyStorage.m = new Map(storage.m);
  const legacy = new GameSession({storage:legacyStorage});
  legacy.updateRun(run => { delete run.overlevelDungeonXpRates; });
  const previous = afterBattle(live, legacy).growth[0];
  assert.ok(previous.xp > 0);

  const resumed = new GameSession({storage});
  const current = afterBattle(live, resumed).growth[0];
  assert.ok(Math.abs(current.xp - previous.xp / 2) <= 0.5);
  assert.equal(current.ap, previous.ap);
  assert.equal(new GameSession({storage}).run.battle, null);
});

test('9地点で循環なし、最長4段。ストーンへの全方向と古城の専用入口は設計どおり', () => {
  const links = Object.fromEntries(data.worldRoutes.nodes.map(n => [n.key,Object.fromEntries(n.exits.map(e => [e.direction,e.to]))]));
  assert.deepEqual(links,{
    '01': {left:'02', forward:'08', right:'13'}, '02': {left:'map_stone_5',forward:'04',right:'03'},
    '03': {forward:'04',right:'06'}, '04': {forward:'map_stone_2'}, '06': {forward:'map_stone_2'},
    '08': {forward:'map_stone_2',right:'15'}, '13': {forward:'14',right:'map_stone_4'},
    '14': {left:'map_stone_3'}, '15': {},
  });
  const nodes = new Set(), leaves = new Set();
  function depth(key, path) {
    assert.ok(!path.includes(key));
    if (key.startsWith('map_stone_')) { leaves.add(key); return path.length; }
    nodes.add(key);
    return Math.max(path.length+1,...Object.values(links[key]).map(k=>depth(k,[...path,key])));
  }
  assert.equal(depth('01',[]),4);
  assert.equal(nodes.size,9);
  assert.equal(leaves.size,4);
});

for (const [stoneId,route] of Object.entries({
  map_stone_2: [['01','forward'],['08','forward']],
  map_stone_3: [['01','right'],['13','forward'],['14','left']],
  map_stone_4: [['01','right'],['13','right']],
  map_stone_5: [['01','left'],['02','left']],
})) test(`${stoneId}は実際の到達でだけ解放。再読込、帰還、入口なし`, () => {
  let { session:s,storage } = fixture();
  start(s);
  for (const [key,dir] of route) {
    assert.equal(s.run.dungeonId, worldNode(data,key).id);
    assert.throws(()=>survey(s,dir),/出口を選べません/);
    clear(s);
    assert.throws(()=>enter(s,dir),/調査/);
    survey(s,dir);
    assert.ok(!s.game.worldJourney.stones.includes(stoneId));
    s = new GameSession({ storage });
    assert.equal(s.run.worldSurvey,dir);
    const before = structuredClone({ party:s.game.party, backpack:s.run.backpack, day:s.game.day, gold:s.game.gold });
    const arrival = enter(s,dir);
    if (arrival) {
      assert.equal(arrival.stoneId,stoneId);
      assert.equal(s.run.worldFrontier,stoneId);
      assert.deepEqual({ party:s.game.party, backpack:s.run.backpack,day:s.game.day,gold:s.game.gold },before);
    }
  }
  assert.ok(s.game.worldJourney.stones.includes(stoneId));
  assert.deepEqual(worldEntries(data,s.game,stoneId),[]);
  returnToTown(data,s);
  s = new GameSession({ storage });
  assert.equal(s.run,null);
  assert.ok(s.game.worldJourney.stones.includes(stoneId));
});

test('古城を調査してから見送れる。入場ワープは入るまで解放しない', () => {
  const { session:s } = fixture();
  start(s); clear(s); step(s,'forward'); clear(s);
  const castle = worldNode(data,'15');
  assert.equal(worldDestinationInfo(data,castle),'1日');
  assert.equal(worldGraph(data,s.game,'spring').nodes.some(n=>n.key==='15'),false);
  survey(s,'right');
  cancelWorldSurvey(data,s,s.run.worldVisit);
  assert.ok(s.game.worldJourney.exits.includes('08:right'));
  assert.ok(!worldEntries(data,s.game).includes(castle));
  assert.throws(()=>enter(s,'right'),/調査/);
  step(s,'right');
  assert.ok(worldEntries(data,s.game).includes(castle));
  assert.equal(s.run.floor,1);
});

test('はずれは即帰還・一度だけ精算。再読込後、再訪は1戦目から', () => {
  let { session:s,storage } = fixture();
  start(s); clear(s); step(s,'right'); clear(s);
  const id = 'nut_squirrel_mat';
  const qty = s.game.storage.materials[id] ?? 0;
  s.run.backpack.materials[id] = 4;
  const gold = s.game.gold;
  assert.match(survey(s,'left').message,/町へ戻ってきた/);
  s = new GameSession({ storage });
  assert.equal(s.run,null);
  assert.equal(s.game.gold,gold);
  assert.equal(s.game.storage.materials[id],qty+4);
  assert.ok(s.game.worldJourney.exits.includes('13:left'));
  assert.throws(()=>surveyWorldExit(data,s,'left',1),/出口を選べません/);
  start(s,'13');
  assert.equal(s.run.floor,1);
});

test('遠征・帰還・再読込で名声加算や昇格通知は発生しない', () => {
  const { session:s, storage } = fixture();
  const initialRank = s.game.rank;
  s.game.rankPoints = 999999;
  start(s); clear(s);
  assert.equal(s.game.rank, initialRank);
  assert.equal(s.game.rankPoints, 999999);
  assert.equal(s.game.pendingRankUp, undefined);
  step(s, 'forward'); clear(s);
  returnToTown(data, s);
  const returned = new GameSession({ storage });
  assert.equal(returned.game.rank, initialRank);
  assert.equal(returned.game.rankPoints, 999999);
  assert.equal(returned.game.pendingRankUp, undefined);
  assert.equal(returned.game.pendingRankUpFrom, undefined);
});

test('行き先は遠征の設定日数だけを表示し、未公開の場所は日数を伏せる', () => {
  const routes = { ...data, worldRoutes: { ...data.worldRoutes, expeditionDays: 3 } };
  const castle = worldNode(data, '15');
  assert.equal(worldDestinationInfo(routes, castle), '3日');
  assert.equal(worldDestinationInfo(routes, { ...castle, pending: true }), '未公開');
});

test('井戸の中ボスから逃げると同じ戦闘に再戦。踏破前にストーン5へ進めない', () => {
  const { session:s } = fixture();
  start(s); clear(s); step(s,'left'); win(s); win(s);
  startNextBattle(data,s);
  assert.equal(s.run.floor,3);
  const enemies = structuredClone(s.run.battle.enemies);
  assert.deepEqual(enemies.map(e=>[e.monsterId,e.lv,e.boss]),[['map1_well_keeper',4,true],['slime',1,false],['cave_bat',1,false]]);
  s.run.battle.enemies[0].hp -= 10;
  s.run.battle.result = 'fled';
  afterBattle(data,s);
  assert.throws(()=>survey(s,'left'),/出口を選べません/);
  startNextBattle(data,s);
  assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,e.hp]),enemies.map(e=>[e.monsterId,e.maxHp]));
  win(s);
  assert.equal(step(s,'left').stoneId,'map_stone_5');
});

test('四季・全戦闘の抽選で人数、強敵の群れ制限、敵別EXP/APを維持する', () => {
  const rng=seededRng(84051);
  for (const n of data.worldRoutes.nodes) for (let floor=1;floor<=n.battles;floor++) {
    const row=data.dungeonFloors.find(r=>r.dungeonId===n.id&&r.floor===floor);
    for (const {id:season} of data.seasons) for (let i=0;i<30;i++) {
      const es=makeEncounter(data,n.id,floor,rng,{season,boss:row.lastBattleIsBoss});
      if (row.lastBattleIsBoss) assert.deepEqual(es.map(e=>e.monsterId),row.worldFixedEncounter.enemies);
      else {
        const {counts,maxCountLevel}=row.worldEncounter;
        assert.ok(es.length>=counts[0]&&es.length<=counts[1],`${n.id}/${floor}/${season}: ${es.length}`);
        if (maxCountLevel && es.length===counts[1]) assert.ok(es.every(e=>e.lv<=maxCountLevel));
      }
      assert.ok(es.every(e=>Number.isSafeInteger(data.monsters.get(e.monsterId).baseExp)
        && Number.isSafeInteger(data.monsters.get(e.monsterId).baseAp)));
    }
  }
});

test('旧7地点の進行中遠征は旧経路で再開し、帰還後にMAP1へ移る', () => {
  const old=realGameData({world:2});
  let {session:s,storage}=fixture(old);
  start(s,'A',old); clear(s,old);
  s=new GameSession({storage});
  normalizeGame(data,s.game,s.run);
  assert.equal(chooseWorldExit(data,s,'left',s.run.worldVisit),null);
  assert.equal(s.run.dungeonId,'region1_b');
  clear(s,data);
  returnToTown(data,s);
  normalizeGame(data,s.game);
  assert.deepEqual(worldEntries(data,s.game).map(n=>n.key),['01']);
  assert.ok(s.game.worldJourney.previous.visited.includes('B'));
  assert.ok(!s.game.guildRecords?.clears?.includes('map1_grassland'));
});

test('見送って発見した道は、別の地点で全滅しても記録される', () => {
  let {session:s,storage}=fixture();
  start(s); clear(s);
  survey(s,'right');
  cancelWorldSurvey(data,s,s.run.worldVisit);
  step(s,'forward');
  startNextBattle(data,s);
  s.game.party.forEach(m=>{m.hp=0;});
  s.run.battle.result='lose';
  afterBattle(data,s);
  s=new GameSession({storage});
  assert.equal(s.run,null);
  assert.ok(s.game.worldJourney.exits.includes('01:right'));
  assert.ok(s.game.worldJourney.seen.includes('13'));
  assert.ok(!worldEntries(data,s.game).some(n=>n.key==='13'));
});

test('育成後の谷は★3・8戦、12種の固定敵を3区間で入れ替える。8戦目の後にだけMAP3へ', () => {
  const valley=worldNode(data,'14');
  assert.equal(worldDestinationInfo(data,valley),'1日');
  assert.equal(valley.pool.length,12);
  assert.deepEqual(valley.sections.map(({battles,counts})=>[battles,counts]), [[3,[3,5]],[3,[3,5]],[2,[3,5]]]);
  for (const id of valley.pool) {
    const m = data.monsters.get(id);
    assert.ok(m.dungeons.includes(valley.id));
    assert.ok(data.materials.has(m.materialCommon) && data.materials.has(m.materialRare));
    assert.ok(m.types.every(type=>data.monsterTypes.has(type)));
  }
  const { session:s }=fixture();
  start(s);clear(s);step(s,'right');clear(s);step(s,'forward');
  for (let i=1;i<=7;i++) {
    win(s);
    assert.throws(()=>survey(s,'left'),/出口を選べません/);
  }
  win(s);
  assert.equal(step(s,'left').stoneId,'map_stone_3');
});

function startBounty(s,key,seed=1980) {
  const zone=worldNode(data,key);
  s.game.worldJourney.visited.push(key);
  startRun(data,s,{dungeonId:zone.id,stoneId:'00',seed,quizState:null});
  assert.ok(s.run.bounty?.optional);
}
test('賞金首の見送りだけでは図鑑を開かず、同じ戦闘番号の通常戦に進む', () => {
  let {session:s,storage}=fixture();
  startBounty(s,'01');
  while (s.run.floor<s.run.bounty.floor) win(s);
  const id=s.run.bounty.id;
  const floor=s.run.floor;
  assert.equal(startNextBattle(data,s),null);
  const saved=structuredClone(s.run.bountyEncounter);
  s=new GameSession({storage});
  assert.deepEqual(s.run.bountyEncounter,saved);
  assert.ok(!s.game.catalog.monsters.includes(id));
  assert.ok(s.run.presentedBounties.includes(id));
  chooseWorldBounty(data,s,'skip',saved.instanceId);
  assert.equal(s.run.floor,floor);
  assert.ok(s.run.battle.enemies.every(e=>!e.bounty));
  assert.ok(!s.game.catalog.monsters.includes(id));
  assert.throws(()=>chooseWorldBounty(data,s,'challenge',saved.instanceId),/賞金首を選べません/);
  s.run.battle.result='fled';
  afterBattle(data,s);
  startNextBattle(data,s);
  assert.ok(s.run.battle.enemies.every(e=>!e.bounty));
});

test('賞金首の編成と全回復の再戦、勝利ごとの固有素材と図鑑記録', () => {
  let {session:s,storage}=fixture();
  startBounty(s,'06');
  while (s.run.floor<s.run.bounty.floor) win(s);
  assert.equal(startNextBattle(data,s),null);
  const b=structuredClone(s.run.bounty), instance=structuredClone(s.run.bountyEncounter);
  assert.ok(instance.escortCount>=1&&instance.escortCount<=3);
  assert.equal(instance.enemies[0].boss,false);
  assert.equal(instance.enemies[0].bounty,true);
  assert.deepEqual(stealableIds(data,instance.enemies[0]),[]);
  assert.ok(instance.enemies.slice(1).every(e=>e.eliteId==null&&!e.boss));
  chooseWorldBounty(data,s,'challenge',instance.instanceId);
  assert.ok(s.game.catalog.monsters.includes(b.id));
  s.run.battle.enemies[0].hp=0;
  s.run.battle.enemies[0].mp=0;
  s.run.battle.enemies[0].skillUses={heal:2};
  s.run.battle.result='fled';
  afterBattle(data,s);
  assert.equal(s.run.state,'bounty_choice');
  assert.equal(s.game.catalog.defeats?.[b.id]??0,0);
  assert.equal(s.run.backpack.materials[b.material]??0,0);
  s=new GameSession({storage});
  chooseWorldBounty(data,s,'challenge',instance.instanceId);
  assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,e.hp,e.mp,e.skillUses]),instance.enemies.map(e=>[e.monsterId,e.hp,e.mp,e.skillUses]));
  const gold=s.run.earned.gold;
  win(s);
  assert.equal(s.game.catalog.defeats[b.id],1);
  assert.equal(s.run.backpack.materials[b.material],1);
  assert.ok(s.run.earned.gold-gold>=b.rewardGold);
  s=new GameSession({storage});
  assert.throws(()=>afterBattle(data,s),/戦闘はまだ終わっていません/);
  assert.equal(s.run.backpack.materials[b.material],1);
});

test('賞金首不在なら香を消費しない。入場で1個だけ消費', () => {
  const {session:s}=fixture();
  s.game.worldJourney.visited.push('02');
  s.game.items.bounty_lure=2;
  assert.throws(()=>startRun(data,s,{dungeonId:'map1_well',stoneId:'00',seed:1980,bountyLure:true}),/賞金首を抽選できません/);
  assert.equal(s.game.items.bounty_lure,2);
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:1980,bountyLure:true});
  assert.equal(s.game.items.bounty_lure,1);
  while (s.run.floor<s.run.bounty.floor) win(s);
  startNextBattle(data,s);
  chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
  assert.equal(s.game.items.bounty_lure,1);
});

test('体数→編成→季節枠を別々に抽選し、50/30/20を二重に掛けない', () => {
  function run(draws) {
    const enemies=makeEncounter(data,'map1_grassland',1,()=>draws.shift(),{season:'spring'});
    return [enemies[0].formationId,enemies.map(e=>e.monsterId),enemies[0].seasonalVariant??null];
  }
  assert.deepEqual(run([.59,.49,.49]),['01a-2A',['slime','pollen_bug'],'pollen_bug']);
  assert.deepEqual(run([.61,.79,.51]),['01a-3B',['slime','map1_lepus','map1_lepus'],null]);
  assert.deepEqual(run([.61,.81,.51]),['01a-3C',['map1_carabus','map1_carabus','nut_squirrel'],null]);
});

test('古城の第5戦に中ボス、第9戦に最終ボス。各1体だけボスとする', () => {
  for (const [floor,expected] of [[5,['map1_castle_mordred','map1_nycter','map1_vesti']],
    [9,['map1_castle_lord','m04_007','cursed_idol','map1_nycter','map1_vesti']]]) {
    const rng=()=>{ throw new Error('固定戦闘で乱数を使用'); };
    const actual=makeEncounter(data,'map1_castle',floor,rng,{boss:true,season:'winter',elites:true});
    assert.deepEqual(actual.map(e=>e.monsterId),expected);
    assert.ok(actual[0].boss&&actual.slice(1).every(e=>!e.boss&&!e.bounty&&!e.eliteId));
    const order=enemyDisplayOrders(actual);
    const visible=actual.map((enemy,i)=>({id:enemy.monsterId,order:order[i]})).sort((a,b)=>a.order-b.order).map(e=>e.id);
    assert.deepEqual(visible,floor===5 ? ['map1_nycter','map1_castle_mordred','map1_vesti']
      : ['map1_nycter','m04_007','map1_castle_lord','cursed_idol','map1_vesti']);
  }
});

test('ギルドと図鑑に渡す生息地は49種を網羅する（季節・ボス・賞金首を含む）', () => {
  const list=new Set(data.worldRoutes.nodes.flatMap(n=>n.habitat.map(h=>h.id)));
  assert.equal(list.size,49);
  const grass=worldNode(data,'01').habitat;
  assert.deepEqual(grass.find(e=>e.id==='pollen_bug'),{id:'pollen_bug',season:'spring'});
  assert.deepEqual(grass.find(e=>e.id==='map1_bounty_almiraj'),{id:'map1_bounty_almiraj',season:'all'});
  assert.ok(worldNode(data,'15').habitat.some(e=>e.id==='map1_castle_mordred'));
});

test('実行用の編成と特殊役タグを設計正本と照合。全許可サイズの御供を四季で生成可能', () => {
  const spec=JSON.parse(readFileSync(new URL('../../docs/specs/map1-encounters.json',import.meta.url),'utf8'));
  for (const expected of spec.sections) {
    const section=worldNode(data,expected.dungeon).sections.find(s=>s.id===expected.id);
    assert.deepEqual(section.floorNumbers,expected.battles);
    assert.deepEqual(section.formation.counts,expected.count_probabilities);
    assert.deepEqual(section.formation.patterns,expected.patterns);
    assert.deepEqual(section.formation.lowSupport,expected.low_support);
    assert.deepEqual(section.formation.strong,[...expected.strong,...spec.rules.strong_season_additions[expected.dungeon]??[]]);
  }
  const control=new Set(['sleep','paralysis','confusion','stun','fear','freeze','petrify','petrification']);
  const tags=new Map();
  for (const m of spec.catalog) {
    const actual=data.monsters.get(m.id);
    const statuses=[...new Set([actual.status,...(actual.skillProfile?.skills??[]).map(s=>s.status)].filter(Boolean))];
    assert.equal(actual.fixedStats.level,m.level,m.id);
    assert.deepEqual(statuses.sort(),[...m.statuses].sort(),m.id);
    assert.equal(actual.tactics==='heal'||Boolean(actual.skillProfile?.skills.some(s=>s.kind==='heal')),m.healer,m.id);
    assert.equal(statuses.some(x=>control.has(x)),m.control,m.id);
    tags.set(m.id,m);
  }
  let checks=0;
  for (const node of data.worldRoutes.nodes) for (const bounty of node.bounties) for (const floor of bounty.floors) {
    const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===floor);
    for (const {id:season} of data.seasons) {
      let start=0;
      for (const [size,weight] of Object.entries(bounty.escortCounts)) {
        const expected=Number(size);
        for (let i=0;i<8;i++) {
          let first=true;
          const instance=makeWorldBountyOffer(data,node.id,row,bounty,season,()=>{
            if (first) {first=false;return (start+weight/2)/100;}
            return (i+.5)/8;
          });
          assert.equal(instance.escortMonsterIds.length,expected);
          for (const id of instance.escortMonsterIds) {
            assert.ok(row.worldEncounter.pool.includes(id));
            assert.ok(!row.worldEncounter.formation.strong.includes(id));
            assert.ok(['all',season].includes(tags.get(id).season));
            assert.ok(instance.escortMonsterIds.filter(x=>x===id).length<=2);
          }
          const fighting=instance.enemies.map(e=>tags.get(e.monsterId));
          assert.ok(fighting.filter(x=>x.healer).length<=1);
          assert.ok(fighting.filter(x=>x.control).length<=1);
          assert.ok(fighting.filter(x=>x.statuses.length).length<=2);
          if (fighting.length>=4) assert.ok(fighting.filter(x=>row.worldEncounter.formation.lowSupport.includes(x.id)).length>=2);
          checks++;
        }
        start+=weight;
      }
    }
  }
  assert.ok(checks>300);
});

test('オベロンの回復は間隔2巡かつ2回まで。グリムガルは固定ボス判定せず全体技を使用', () => {
  const node=worldNode(data,'06');
  const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===2);
  const oberon=makeWorldBountyOffer(data,node.id,row,node.bounties[0],'spring',()=>.5).enemies[0];
  const heal=oberon.skillProfile.skills.find(s=>s.kind==='heal');
  assert.ok(enemySkillAllowed(oberon,heal,1));
  spendEnemySkill(oberon,heal,1);
  assert.ok(!enemySkillAllowed(oberon,heal,2));
  assert.ok(!enemySkillAllowed(oberon,heal,3));
  assert.ok(enemySkillAllowed(oberon,heal,4));
  spendEnemySkill(oberon,heal,4);
  assert.ok(!enemySkillAllowed(oberon,heal,7));
  const valley=worldNode(data,'14'), valleyRow=data.dungeonFloors.find(r=>r.dungeonId===valley.id&&r.floor===4);
  const grimgar=makeWorldBountyOffer(data,valley.id,valleyRow,valley.bounties[0],'spring',()=>.5).enemies[0];
  assert.equal(grimgar.boss,false);
  assert.equal(enemyIntent(data,grimgar,data.balance.boss_patterns?.sweep_every??3).sweep,true);
});

test('更新前から進行中のMAP1遠征は、別地点へ進んでも旧配置を使い、帰還後に新版へ切り替わる', () => {
  const old={...data,...data.previousMap1Encounter};
  let {session:s,storage}=fixture(old);
  start(s,'01',old);
  assert.equal(s.run.worldEncounterRevision,undefined);
  clear(s,old);
  s=new GameSession({storage});
  step(s,'left');
  assert.equal(s.run.dungeonId,'map1_well');
  assert.equal(s.run.route.at(-1).worldFixedEncounter,undefined);
  win(s);win(s);
  startNextBattle(data,s);
  assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),['map1_well_keeper']);
  win(s);
  returnToTown(data,s);
  start(s,'01');
  assert.equal(s.run.worldEncounterRevision,'map1-v2');
  assert.ok(s.run.route[0].worldEncounter.formation);
});

test('購入済みの生息情報では、賞金首を見送っても伏せたまま。実際の遭遇で同じ敵の全生息地に反映', () => {
  let {session:s,storage}=fixture();
  const ids=['map1_grassland','map1_woods'];
  const id='map1_bounty_almiraj';
  const visible = () => ids.map(zone => guildHabitatInfo(data,s.game,zone,'spring').slots.some(slot=>slot.encounteredId===id));
  s.game.worldJourney.seen.push('03');
  for (const zone of ids) assert.ok(buyGuildHabitat(data,s.game,zone));
  function findOffer() {
    startBounty(s,'01');
    while (s.run.floor<s.run.bounty.floor) win(s);
    assert.equal(s.run.bounty.id,id);
    startNextBattle(data,s);
  }
  assert.deepEqual(visible(),[false,false]);
  findOffer();
  s=new GameSession({storage});
  assert.deepEqual(visible(),[false,false]);
  chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
  assert.deepEqual(visible(),[false,false]);
  assert.equal(s.game.catalog.defeats?.[id]??0,0);
  win(s);clear(s);returnToTown(data,s);
  findOffer();
  chooseWorldBounty(data,s,'challenge',s.run.bountyEncounter.instanceId);
  s=new GameSession({storage});
  assert.deepEqual(visible(),[true,true]);
  assert.equal(s.game.catalog.defeats?.[id]??0,0);
  win(s);
  assert.equal(s.game.catalog.defeats[id],1);
});
