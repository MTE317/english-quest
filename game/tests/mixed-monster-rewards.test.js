import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, battleRewards } from '../js/battle.js';
import { makeEncounter } from '../js/encounter.js';
import { loadData } from '../../sim/balance.mjs';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle } from '../js/dungeon.js';
import { fixedBattleRewards, publicMonsterReward } from '../js/monster-rewards.js';

const live = realGameData({world:'map2'});
// 候補の追加などで再び未設定の敵が混じった場合も、他の敵の払い出しを保護する。
const data = {...live,publicMonsterFixedRewards:{}};
const cave = 'map2_misty_marsh';
const ordinary = data.balance.rewards.ap_per_battle;
const boss = data.balance.rewards.ap_per_boss_battle;
const fresh = () => createNewGame(data,defaultPartySpecs(data));
const run = (foes,id = cave) => {
  const game=fresh();
  return battleRewards(data,game,createBattle(data,game,{enemies:foes,seed:12}),{dungeonId:id,levelBasedXp:false});
};
const known = () => makeEnemy(data,'wisp_dragonfly',{dungeonId:cave});
const unknown = () => makeEnemy(data,'m02_001',{dungeonId:cave,lv:8});
const rewardsOf = foes => fixedBattleRewards(data,foes,cave);

test('公開経路のフォールバック：片方に固定値がなくても、他の敵のEXP35/AP10は消えない', () => {
  const full = makeEncounter(data,cave,1,()=>0,{season:'spring'});
  const mixed = makeEncounter(data,cave,3,()=>0,{season:'spring'});
  assert.deepEqual(full.map(x=>x.monsterId),['mud_slime','wisp_dragonfly']);
  assert.deepEqual(mixed.map(x=>x.monsterId),['m02_001','wisp_dragonfly']);
  assert.deepEqual(rewardsOf(mixed),[null,{exp:35,ap:10}]);
  assert.equal(run(full).ap[0],20);
  assert.equal(run(mixed).ap[0],10+ordinary);
  assert.equal(run(mixed).xp[0],Math.round((35+31.6)*4.6));
});

test('未設定の取り巻きに旧APを一度だけ加え、別の固定ボスを旧ボス倍率へ数えない', () => {
  const fixedBoss = {...known(),boss:true};
  const ordinaryLegacy = [unknown(),unknown()];
  assert.deepEqual(rewardsOf([fixedBoss,...ordinaryLegacy]),[{exp:35,ap:10},null,null]);
  let r=run([fixedBoss,...ordinaryLegacy]);
  assert.equal(r.ap[0],10+ordinary);
  assert.equal(r.xp[0],Math.round((35+31.6*2)*4.6));
  const legacyBoss = {...unknown(),boss:true};
  r=run([fixedBoss,legacyBoss,unknown()]);
  assert.equal(r.ap[0],10+boss);
  assert.equal(r.xp[0],Math.round((35+31.6*6)*4.6));
});

test('賞金首自身は保存済みの固定値、同伴個体だけ旧式。賞金首のボス・冠フラグで重ねない', () => {
  const bounty = {...known(),boss:true,bounty:true,eliteId:data.elitePrefixes[0].id,
    rewardProfile:{role:'bounty',exp:90,ap:18}};
  const mixed=[bounty,unknown()];
  assert.deepEqual(rewardsOf(mixed),[{exp:90,ap:18},null]);
  assert.equal(run(mixed).ap[0],18+ordinary);
  assert.equal(run(mixed).xp[0],Math.round((90+31.6)*4.6));
  const legacyBounty={...unknown(),bounty:true,boss:true};
  assert.equal(run([legacyBounty,known()]).ap[0],10+ordinary);
  assert.equal(run([legacyBounty,known()]).xp[0],Math.round((35+31.6)*4.6));
});

test('固定対象外と全個体未設定を含む旧式の戦闘は従来通り', () => {
  for (const outside of ['not_a_public_dungeon','sand_tomb']) {
    const group=[known(),{...unknown(),boss:true}];
    assert.equal(fixedBattleRewards(data,group,outside),null);
    assert.equal(run(group,outside).ap[0],boss);
    assert.equal(run(group,outside).xp[0],outside==='sand_tomb'?1063:183);
  }
  const allLegacy=[unknown(),{...unknown(),boss:true}];
  assert.equal(rewardsOf(allLegacy),null);
  assert.equal(run(allLegacy).ap[0],boss);
  assert.equal(run(allLegacy).xp[0],Math.round(31.6*6*4.6));
});

test('湿原の勝利前セーブを再開しても、本番の精算でAP20だけを一度受け取る', () => {
  const storage=new MemoryStorage(), game=fresh();
  game.worldJourney.visited.push('16');
  game.worldJourney.stones.push('map_stone_2');
  const starter=new GameSession({storage});
  starter.startNew(game);
  startRun(live,starter,{dungeonId:cave,worldStoneId:'map_stone_2',stoneId:'00',seed:1,quizState:{asked:0}});
  starter.updateRun(r=>{r.floor=3;r.battlesDone=2;});
  startNextBattle(live,starter);
  starter.updateRun(r=>{
    assert.deepEqual(r.battle.enemies.map(e=>e.monsterId),['m02_001','wisp_dragonfly']);
    r.battle.enemies.forEach(e=>{e.hp=0;});
    r.battle.result='win';
  });
  const resume=new GameSession({storage});
  const before=resume.game.party.map(m=>m.ap);
  const expected=battleRewards(live,resume.game,resume.run.battle,{dungeonId:cave});
  const settlement=afterBattle(live,resume);
  assert.ok(settlement.growth.every(({xp,ap},i)=>xp===expected.xp[i]&&ap===20));
  const resumedAgain=new GameSession({storage});
  assert.deepEqual(resumedAgain.game.party.map(m=>m.ap),before.map(n=>n+20));
  assert.throws(()=>afterBattle(live,resumedAgain),/戦闘はまだ終わっていません/);
  assert.deepEqual(resumedAgain.game.party.map(m=>m.ap),before.map(n=>n+20));
});

test('現行MAP1〜5の通常敵すべての固定報酬を戦闘と図鑑で参照できる', () => {
  const d=loadData({worldLayout:'map5'});
  const imported={m02_001:[32,10],m03_001:[57,10],m03_002:[60,10],exp_moonlit_lake_2:[60,10]};
  assert.deepEqual(Object.keys(d.publicMonsterFixedRewards).sort(),Object.keys(imported).sort());
  assert.equal(d.worldRoutes.nodes.length,45);
  for (const node of d.worldRoutes.nodes) for (const {id} of node.habitat) {
    const monster=d.monsters.get(id);
    if (monster.isBoss || monster.role==='bounty') continue;
    const catalogue=publicMonsterReward(d,monster);
    const fixed=fixedBattleRewards(d,[{monsterId:id}],node.id);
    assert.ok(catalogue,`${node.id} / ${id} の図鑑に固定値がない`);
    assert.deepEqual(fixed,[catalogue],`${node.id} / ${id} の報酬が図鑑と異なる`);
  }
  for(const [id,[exp,ap]] of Object.entries(imported)){
    assert.deepEqual(publicMonsterReward(d,d.monsters.get(id)),{exp,ap});
    assert.equal(d.monsters.get(id).baseAp,undefined,'旧データへ値を移植しない');
    assert.equal(fixedBattleRewards(d,[{monsterId:id}],'misty_marsh'),null,'旧地図には適用しない');
  }
});
