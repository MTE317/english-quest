import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown, chooseWorldExit, surveyWorldExit, enterWorldFrontier } from '../js/dungeon.js';
import { worldEntries, worldNode, worldGraph, knownWorldDungeons, exitChoices } from '../js/world-journey.js';
import { battleRewards, createBattle, enemyIntent, makeEnemy } from '../js/battle.js';
import { makeEncounter } from '../js/encounter.js';
import { materialsForEnemy } from '../js/loot.js';
import { fixedBattleRewards } from '../js/monster-rewards.js';
import { seededRng } from './helpers.js';
import { spendEnemySkill } from '../js/monster-skills.js';

const d=realGameData({world:'map2'}), origin='map_stone_origin', stone2='map_stone_2';
function fixture() {
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(d,defaultPartySpecs(d)));
  return {storage,s};
}
const node=k=>worldNode(d,k);
const departure=(s,k,stone=origin)=>startRun(d,s,{dungeonId:node(k).id,worldStoneId:stone,stoneId:'00',seed:48312,quizState:null});
const survey=(s,dir)=>surveyWorldExit(d,s,dir,s.run.worldVisit);
const choose=(s,dir)=>chooseWorldExit(d,s,dir,s.run.worldVisit);
const move=(s,dir)=>{ survey(s,dir); return choose(s,dir); };
function win(s,check=()=>{}) {
  startNextBattle(d,s);
  if(s.run.state==='bounty_choice') chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
  check(s.run.battle);
  s.run.battle.enemies.forEach(e=>{e.hp=0;});
  s.run.battle.result='win';
  afterBattle(d,s);
  flushPendingLoot(d,s);
}
function clear(s) { while(s.run.state==='ready') win(s); assert.equal(s.run.state,'cleared'); }
function reachStone(s) { departure(s,'01'); clear(s); move(s,'forward'); clear(s); move(s,'forward'); }
const enter10=s=>enterWorldFrontier(d,s,node('10').id,s.run.worldVisit);

test('MAP2は9地点・4段、07の迂回不可、18は16からだけ',()=>{
  const links=Object.fromEntries(d.worldRoutes.nodes.filter(n=>n.region===2).map(n=>[n.key,Object.fromEntries(n.exits.map(e=>[e.direction,e.to]))]));
  assert.deepEqual(links,{
    '10':{left:'05',forward:'09',right:'16'}, '05':{left:'map_stone_8',forward:'07',right:'17'},
    '09':{forward:'07'}, '16':{forward:'17',right:'18'}, '07':{forward:'11',right:'12'},
    '17':{}, '18':{}, '11':{forward:'map_stone_6'}, '12':{forward:'map_stone_7'},
  });
  assert.deepEqual(Object.keys(links).filter(k=>node(k).pending),[]);
  const paths=new Map();
  function traverse(k,path) {
    assert.ok(!path.includes(k));
    paths.set(k,[...(paths.get(k)??[]),path]);
    for(const to of Object.values(links[k]??{})) traverse(to,[...path,k]);
  }
  traverse('10',[]);
  for(const [key,gate] of [['map_stone_6','07'],['map_stone_7','07'],['map_stone_8','05'],['18','16']]) assert.ok(paths.get(key).every(path=>path.includes(gate)));
  assert.ok(paths.get('map_stone_6').some(path=>!path.includes('05')));
  assert.equal(Math.max(...Object.keys(links).flatMap(k=>paths.get(k).map(path=>path.length+1))),4);
});

test('ストーン2に到達しても自動入場せず、再読込・入場でもHPや荷物・日付を引き継ぐ',()=>{
  let {storage,s}=fixture();
  assert.throws(()=>departure(s,'10',stone2),/出発できる入口/);
  reachStone(s);
  assert.deepEqual([s.run.worldFrontier,s.run.battle,s.game.worldJourney.visited.includes('10')],[stone2,null,false]);
  const snapshot=()=>structuredClone([s.game.party,s.game.day,s.run.backpack,s.run.earned]);
  const before=snapshot();
  s=new GameSession({storage});
  assert.throws(()=>enterWorldFrontier(d,s,node('05').id,s.run.worldVisit),/公開された入口/);
  // 訪問済みの場合も遠征を継続するときに地域内ワープはできない。
  s.game.worldJourney.visited.push('05');
  assert.ok(worldEntries(d,s.game,stone2).some(n=>n.key==='05'));
  assert.throws(()=>enterWorldFrontier(d,s,node('05').id,s.run.worldVisit),/公開された入口/);
  s.game.worldJourney.visited.pop();
  enter10(s);
  assert.deepEqual(snapshot(),before);
  assert.ok(worldGraph(d,s.game,s.run.worldSeason).edges.some(e=>e.from===stone2&&e.to==='10'&&e.passed));
  const pools=[['marsh_frog','mud_slime'],['wisp_dragonfly','stone_statue','paper_golem']];
  for(let i=0;i<5;i++) win(s,b=>{
    assert.equal(s.run.floor,i+1);
    assert.equal(b.enemies.length,1);
    assert.ok(pools[i<2?0:1].includes(b.enemies[0].monsterId));
    assert.equal(b.enemies[0].boss,false);
  });
  for(const [direction,open] of [['left',true],['forward',true],['right',true]]) {
    const e=exitChoices(d,s.game,s.run,s.run.worldSeason).find(e=>e.direction===direction);
    assert.deepEqual([e.open,e.town],[open,false]);
  }
  survey(s,'right');
  assert.ok(knownWorldDungeons(d,s.game).some(n=>n.worldKey==='16'));
  assert.ok(!worldEntries(d,s.game,origin).some(n=>n.key==='16'));
  returnToTown(d,s);
  assert.ok(!worldEntries(d,s.game,origin).some(n=>n.key==='10'));
  assert.ok(worldEntries(d,s.game,stone2).some(n=>n.key==='10'));
  assert.throws(()=>departure(s,'10'),/出発できる入口/);
  departure(s,'10',stone2);
  assert.equal(s.run.floor,1);
});

test('入場せずストーンから帰還した場合は入口ワープが解放されない',()=>{
  const {s}=fixture(); reachStone(s); returnToTown(d,s);
  assert.ok(s.game.worldJourney.stones.includes(stone2));
  assert.ok(!worldEntries(d,s.game,origin).some(n=>n.key==='10'));
  departure(s,'10',stone2);
  assert.equal(s.run.floor,1);
});

const bosses={
 '05':[[3,'map2_catacombs_verm',7,'blunt'],[6,'map2_catacombs_nox',9,'light']],
 '07':[[4,'map2_pass_grondel',10,'thunder']],
 '11':[[4,'map2_trail_valstorm',12,'pierce']],
 '12':[[3,'map2_gate_bulk',11,'ice'],[6,'map2_gate_sylvan',14,'fire']],
};
function fight(s,k) {
  const battles=bosses[k];
  for(let floor=1;floor<=node(k).battles;floor++) {
    win(s,b=>{
      assert.equal(s.run.floor,floor);
      const slot=battles.find(b=>b[0]===floor), actual=b.enemies.filter(e=>e.boss);
      if(!slot) { assert.equal(actual.length,0); return;}
      const [,id,lv,weak]=slot;
      assert.equal(b.enemies.length,1);
      const e=actual[0];
      assert.deepEqual([e.monsterId,e.lv,e.weak,e.immune],[id,lv,[weak],[]]);
      if (id === 'map2_catacombs_nox' || id === 'map2_gate_sylvan') {
        for (const round of [2, 4, 6, 8]) {
          assert.equal(enemyIntent(d, e, round - 1).warning, true);
          const intent = enemyIntent(d, e, round);
          assert.equal(intent.sweep, true);
          assert.equal(intent.skill.element, id.endsWith('nox') ? 'dark' : 'wind');
          spendEnemySkill(e, intent.skill, round);
        }
        assert.equal(enemyIntent(d, e, 10).sweep, false);
      }
    });
    if(floor<node(k).battles) {
      assert.equal(s.run.state,'ready');
      assert.equal(s.run.bossDefeated,false);
      assert.throws(()=>survey(s,'left'),/出口を選べません/);
      assert.throws(()=>returnToTown(d,s),/踏破後/);
    }
  }
}
for(const [target,stone] of [['05','map_stone_8'],['11','map_stone_6'],['12','map_stone_7']]) test(`新規遠征の実経路で ${target} の最終ボスのみが ${stone} を開く`,()=>{
  let {s,storage}=fixture();reachStone(s);enter10(s);clear(s);
  if(target==='05') move(s,'left');
  else {
    move(s,'forward'); clear(s); move(s,'forward'); fight(s,'07');
    move(s,target==='11'?'forward':'right');
  }
  fight(s,target);
  assert.ok(s.run.bossDefeated);
  assert.ok(!s.game.worldJourney.stones.includes(stone));
  const direction=target==='05'?'left':'forward';
  survey(s,direction);
  s=new GameSession({storage});
  assert.ok(!s.game.worldJourney.stones.includes(stone));
  assert.equal(choose(s,direction).stoneId,stone);
  assert.equal(s.run.worldFrontier,stone);
  assert.deepEqual(worldEntries(d,s.game,stone),[]);
  assert.throws(()=>enter10(s),/公開された入口/);
  returnToTown(d,s);
  assert.ok(s.game.worldJourney.stones.includes(stone));
});

test('公開MAPの能力補正は戦闘個体のみに適用され、固定報酬と基礎データは維持', () => {
  const dungeonId = node('05').id;
  const [ordinary] = makeEncounter(d, dungeonId, 1, () => 0, { season: 'spring' });
  const [boss] = makeEncounter(d, dungeonId, 6, () => 0, { boss: true, season: 'spring' });
  for (const [enemy, scale] of [
    [ordinary, d.balance.world_combat.ordinary[2]],
    [boss, d.balance.world_combat.bosses[boss.monsterId]],
  ]) {
    const base = makeEnemy(d, enemy.monsterId, { dungeonId });
    assert.equal(enemy.maxHp, Math.round(base.maxHp * scale.hp));
    assert.equal(enemy.hp, enemy.maxHp);
    assert.equal(enemy.str, Math.round(base.str * scale.power * 100) / 100);
    assert.equal(enemy.mag, Math.round(base.mag * (scale.magicPower ?? scale.power) * 100) / 100);
    assert.deepEqual(enemy.baseStats, base.baseStats);
    assert.deepEqual(fixedBattleRewards(d, [enemy], dungeonId), fixedBattleRewards(d, [base], dungeonId));
  }
});

test('MAP2中ボスから逃走して再読込しても、同じ戦闘番号・全回復の同一個体',()=>{
  let {s,storage}=fixture();
  reachStone(s);enter10(s);clear(s);move(s,'left');
  win(s);win(s);
  startNextBattle(d,s);
  const [boss]=s.run.battle.enemies;
  boss.hp=1; boss.mp=0;
  s.run.battle.result='fled';
  afterBattle(d,s);
  s=new GameSession({storage});
  assert.equal(s.run.floor,3);
  assert.equal(s.run.state,'ready');
  startNextBattle(d,s);
  assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,e.hp,e.mp]),[[boss.monsterId,boss.maxHp,boss.maxMp]]);
  assert.equal(s.run.bossDefeated,false);
});

for(const upstream of ['05','16']) test(`${upstream}から青晶の洞窟へ進み、素材地点を踏破後に再訪`,()=>{
 const {s}=fixture();reachStone(s);enter10(s);clear(s);
 move(s,upstream==='05'?'left':'right');clear(s);
 move(s,upstream==='05'?'right':'forward');
 assert.equal(s.run.dungeonId,node('17').id);
 for(let i=1;i<=4;i++) win(s,b=>{
   assert.equal(s.run.floor,i);
   assert.ok(b.enemies.length>=1&&b.enemies.length<=2);
   assert.ok(b.enemies.every(e=>!e.boss&&e.lv>=(i<3?8:9)&&e.lv<=(i<3?9:10)));
 });
 assert.ok(exitChoices(d,s.game,s.run,s.run.worldSeason).every(e=>e.town));
 returnToTown(d,s);
 departure(s,'17',stone2);
 assert.equal(s.run.floor,1);
});

test('青晶の洞窟の通年Lv10既存敵が、特定2素材を従来のドロップ処理で供給する',()=>{
 const {s}=fixture(), id=node('17').id;
 for(const [floor,target] of [[3,'living_tome'],[4,'rogue_mage']]){
   const def=d.monsters.get(target);
   assert.deepEqual([def.fixedStats.level,def.season,def.baseExp,def.baseAp],[10,'all',41,10]);
   assert.equal(def.materialCommon,`${target}_mat`);
   assert.equal(def.materialRare,`${target}_rare`);
   for(const season of d.seasons){
     const enemies=makeEncounter(d,id,floor,()=>0,{season:season.id});
     const e=enemies.find(e=>e.monsterId===target);
     assert.ok(e);
     assert.deepEqual(fixedBattleRewards(d,[e],id),[{exp:41,ap:10}]);
     assert.ok(materialsForEnemy(d,id,e,()=>0).some(x=>x.id===def.materialCommon));
   }
 }
});

test('霧深い湿原は通常Lv6〜8・2〜3体、同時に複数の妨害役を置かず、全員に固定報酬がある',()=>{
 const {s}=fixture(), id=node('16').id, controls=new Set(['wisp_dragonfly','poison_spider']);
 const generated=new Set();
 for(const season of d.seasons) for(let floor=1;floor<=3;floor++){
   const rng=seededRng(2013);
   for(let i=0;i<180;i++){
     const enemies=makeEncounter(d,id,floor,rng,{season:season.id});
     enemies.forEach(e=>generated.add(e.monsterId));
     assert.ok(enemies.length>=2&&enemies.length<=3);
     assert.ok(enemies.every(e=>!e.boss&&e.lv>=6&&e.lv<=8));
     assert.ok(enemies.filter(e=>controls.has(e.monsterId)).length<=1);
   }
 }
 assert.ok(generated.has('m02_001'));
 assert.equal(d.monsters.get('m02_001').baseExp,undefined);
 const enemies=makeEncounter(d,id,3,()=>0,{season:d.seasons[0].id});
 assert.ok(enemies.some(e=>e.monsterId==='m02_001'));
 assert.deepEqual(fixedBattleRewards(d,enemies,id),[{exp:32,ap:10},{exp:35,ap:10}]);
 const reference=fixture().s.game; // Isolate the reward contract from the earlier route's level-ups.
 const result=battleRewards(d,reference,createBattle(d,reference,{enemies,seed:12}),{dungeonId:id,levelBasedXp:false});
 assert.ok(result.xp.every(x=>x===Math.round(67*4.6)));
 assert.ok(result.ap.every(x=>x===20));
});

test('封じられた貯水殿は湿原からだけ入り、Lv16〜17からLv18〜20になり、7戦すべて通常戦',()=>{
 const {s}=fixture();
 assert.throws(()=>departure(s,'18'),/出発できる入口/);
 reachStone(s);enter10(s);clear(s);
 move(s,'right');clear(s);move(s,'right');
 const fortress=node('18');
 assert.equal(s.run.dungeonId,fortress.id);
 assert.equal(s.run.worldFrontier,undefined);
 for(let i=1;i<=7;i++) win(s,b=>{
   assert.equal(s.run.floor,i);
   assert.ok(b.enemies.length>=1&&b.enemies.length<=2);
   assert.ok(b.enemies.every(e=>!e.boss&&e.lv>=(i<=3?16:18)&&e.lv<=(i<=3?17:20)));
 });
 assert.equal(s.run.bossDefeated,false);
 assert.ok(exitChoices(d,s.game,s.run,s.run.worldSeason).every(e=>e.town));
 returnToTown(d,s);
 departure(s,'18',stone2);
 assert.equal(s.run.floor,1);
 assert.equal(fortress.habitat.find(x=>x.id==='exp_moonlit_lake_2').season,'all');
 for(const [id,lv,role,weak,xp] of [
   ['map2_reservoir_varnaga',18,'aquatic','thunder',64],['map2_reservoir_aquaguard',19,'golem','blunt',67],
   ['map2_reservoir_mirage_wraith',20,'ghost','light',70],
 ]){
   const m=d.monsters.get(id);
   assert.deepEqual([m.fixedStats.level,m.isBoss,m.types[0],m.weak,m.baseExp,m.baseAp,m.materialCommon,m.materialRare],
                    [lv,false,role,[weak],xp,10,`${id}_mat`,undefined]);
   assert.deepEqual(fixedBattleRewards(d,[{monsterId:id}],fortress.id),[{exp:xp,ap:10}]);
 }
 const early=makeEncounter(d,fortress.id,1,()=>0,{season:'spring'});
 assert.deepEqual(fixedBattleRewards(d,early,fortress.id),[{exp:57,ap:10}]);
 const reference=fixture().s.game;
 const earlyRewards=battleRewards(d,reference,createBattle(d,reference,{enemies:early,seed:12}),{dungeonId:fortress.id});
 assert.ok(earlyRewards.xp.every(x=>x>0));
 assert.ok(earlyRewards.ap.every(x=>x===10));
});
