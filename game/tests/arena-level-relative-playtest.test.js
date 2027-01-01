import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION} from '../js/arena-champions.js';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION} from '../js/arena-jobs.js';
import {pinEnemyActionCounts} from '../js/enemy-action-order.js';
import {activeEnemyConceptRevision} from '../js/enemy-concepts.js';
import {createBattle} from '../js/battle.js';
import {pinArenaPlaytestBalance,makeArenaEnemies,previewArenaEnemy} from '../js/arena-playtest-enemies.js';
import {LEVEL_RELATIVE_PLAYTEST_REVISION,applyLevelRelativeArenaPlaytestBalance} from '../js/level-relative-playtest-balance.js';

const data=await loadPublicGameData(),tiers=[...CHAMPION_TIERS,...JOB_ARENA_TIERS];
const rules={
  champion_arena_4:[.85,.87,2],
  champion_arena_5:[.80,.82,2],
  champion_arena_6:[.76,.77,2],
  job_arena_4:[.76,.77,2],
  job_arena_5:[.80,.82,2],
  champion_arena_7:[.90,.80],
  champion_arena_8:[.82,.65,2],
  champion_arena_10:[.82,.65],
  champion_arena_11:[.82,.65],
  champion_arena_12:[.9,.8],
};
const stats=e=>[e.maxHp,e.hp,e.str,e.mag,e.actionCount];
function fresh(tier,pin=true){
  const storage=new MemoryStorage(),session=new GameSession({storage,now:()=>123});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  session.enterDungeon({challenge:'arena',arenaTier:tier.id,jobArenaVersion:JOB_ARENA_VERSION,
    ...(tier.id.startsWith('champion')?{championArenaVersion:CHAMPION_ARENA_VERSION}:
      {jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION})},run=>{
    pinEnemyActionCounts(data,run);
    run.enemyConceptRevision=activeEnemyConceptRevision(data);
    if(pin)pinArenaPlaytestBalance(data,run);
  });
  return {storage,session};
}
for(const tier of tiers)test(tier.id+': only verified changes, ready and battle resume, catalog parity',()=>{
  const {session,storage}=fresh(tier),legacy=fresh(tier,false);
  const ready=new GameSession({storage}),old=new GameSession({storage:legacy.storage});
  assert.equal(ready.run.levelRelativePlaytestRevision,LEVEL_RELATIVE_PLAYTEST_REVISION);
  assert.equal(old.run.levelRelativePlaytestRevision,undefined);
  const master=data.monsters.get(tier.enemyId),masterBefore=structuredClone(master);
  const base=makeArenaEnemies(data,old.run,tier)[0],enemy=makeArenaEnemies(data,ready.run,tier)[0];
  const v1=makeArenaEnemies(data,{...ready.run,levelRelativePlaytestRevision:1},tier)[0];
  assert.deepEqual(v1,base);
  const expected=structuredClone(base),rule=rules[tier.id];
  if(rule){
    const [hp,atk,actions]=rule;
    expected.hp=expected.maxHp=Math.max(1,Math.round(base.maxHp*hp));
    expected.str=Math.max(1,Math.round(base.str*atk));
    expected.mag=Math.max(1,Math.round(base.mag*atk));
    expected.actionCount=actions??base.actionCount;
    if(expected.baseStats)Object.assign(expected.baseStats,{hp:expected.maxHp,str:expected.str,mag:expected.mag});
  }
  assert.deepEqual(enemy,expected);
  const v2=makeArenaEnemies(data,{...ready.run,levelRelativePlaytestRevision:2},tier)[0];
  assert.deepEqual(v2,['champion_arena_7','champion_arena_8','champion_arena_10','champion_arena_11','champion_arena_12'].includes(tier.id)?base:expected);
  const v3=makeArenaEnemies(data,{...ready.run,levelRelativePlaytestRevision:3},tier)[0];
  assert.deepEqual(v3,['champion_arena_10','champion_arena_11','champion_arena_12'].includes(tier.id)?base:expected);
  assert.deepEqual(master,masterBefore);
  assert.deepEqual(stats(previewArenaEnemy(data,master)),stats(enemy));
  ready.setBattle(createBattle(data,ready.game,{enemies:[enemy],seed:123}));
  const b=ready.run.battle;
  const resumed=new GameSession({storage});
  assert.deepEqual(resumed.run.battle,JSON.parse(JSON.stringify(b)));
  assert.deepEqual(stats(resumed.run.battle.enemies[0]),stats(enemy));
});
test('arena revision excludes unrelated sites, enemy IDs, nonboss and legacy data',()=>{
  const tier=CHAMPION_TIERS[3],{session}=fresh(tier,false);
  const base=makeArenaEnemies(data,session.run,tier)[0];
  const run={...session.run,levelRelativePlaytestRevision:2};
  for(const other of [{...run,challenge:undefined},{...run,arenaTier:'champion_arena_5'}]){
    const e=structuredClone(base);applyLevelRelativeArenaPlaytestBalance(other,[e]);assert.deepEqual(e,base);
  }
  const nonBoss={...structuredClone(base),boss:false},original=structuredClone(nonBoss);
  applyLevelRelativeArenaPlaytestBalance(run,[nonBoss]);assert.deepEqual(nonBoss,original);
  pinArenaPlaytestBalance({...data,fixedEquipmentPublicRelease:false},session.run);
  assert.equal(session.run.levelRelativePlaytestRevision,undefined);
});
