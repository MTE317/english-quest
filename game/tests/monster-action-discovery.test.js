import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,collectBattleHits,setPending,resolvePending} from '../js/battle.js';
import {observedMonsterActions} from '../js/monster-knowledge.js';
import {GameSession} from '../js/save.js';
import {makeRare} from '../js/rare-species.js';
import {MemoryStorage} from './helpers.js';
import {battleEnemyDetail} from '../js/ui/battle-enemy-detail.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const attack={id:'test_attack',name:'観測テスト攻撃',kind:'attack',basic:true,magic:false,element:'slash',
  targets:1,weight:100,power:.1,mp:0,cooldown:0,ailments:[{id:'poison',rate:1}]};
const heal={id:'test_heal',name:'観測テスト回復',kind:'heal',magic:true,targets:'self',weight:100,rate:.1,mp:0,cooldown:0};
const charge={...attack,id:'test_charge',name:'観測テストため',kind:'charge',basic:false};
function setup(game,skills=[attack]) {
  const e=makeEnemy(data,'slime');
  e.skillProfile={version:2,skills};e.str=1;e.mag=1;e.hp=Math.floor(e.maxHp/2);
  const b=createBattle(data,game,{enemies:[e],seed:42});
  b.round=1;
  return b;
}
function act(game,b) {
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(data,game,b);
}
const observed=(game,enemy)=>observedMonsterActions(game,enemy);

test('実際に実行された技だけが観測され、同じ技は増えない',()=>{
  const g=fresh(),b=setup(g),e=b.enemies[0];
  // 使っていない技は討伐数に関係なく隠す。
  g.catalog.defeats={slime:5};
  assert.deepEqual(battleEnemyDetail(data,g,e).actions,[]);
  act(g,b);
  assert.equal(observed(g,e).length,1);
  assert.equal(observed(g,e)[0].name,attack.name);
  assert.deepEqual(observed(g,e)[0].ailments,[{id:'poison'}]);
  assert.ok(!('power' in observed(g,e)[0])&&!('weight' in observed(g,e)[0]));
  act(g,b);assert.equal(observed(g,e).length,1);
  e.skillProfile.skills=[heal];act(g,b);
  assert.deepEqual(observed(g,e).map(a=>a.name),[attack.name,heal.name]);
  assert.deepEqual(battleEnemyDetail(data,g,e).actions.map(a=>a.name),[attack.name,heal.name]);
});

test('実際に回避してダメージが発生しなかった技も解放する',()=>{
  let evaded=false;
  for(let seed=1;seed<=30&&!evaded;seed++){
    const g=fresh(),b=setup(g),e=b.enemies[0];
    b.rng=seed;
    b.allies.forEach(a=>{a.buffs.eva=[1,99];});
    const hits=collectBattleHits(b,()=>act(g,b),{evasions:true});
    if(!hits.some(h=>h.evaded))continue;
    evaded=true;
    assert.equal(observed(g,e)[0].name,attack.name);
  }
  assert.ok(evaded,'回避が発生する実戦の乱数を使用');
});

test('防御中に受けた技と希少種の回復・逃走も実行時に解放する',()=>{
  const g=fresh(),b=setup(g),e=b.enemies[0];
  e.sureHit=true;
  for(let i=0;i<g.party.length;i++){
    b.turn={side:'ally',i};
    setPending(b,{type:'redesignGuard'},{});resolvePending(data,g,b,true);
  }
  act(g,b);
  assert.ok(b.log.some(line=>line.includes('防御した')));
  assert.equal(observed(g,e)[0].name,attack.name);
  const rare=makeRare('map1_field');
  rare.rare.flee=0;rare.hp=Math.floor(rare.maxHp/2);
  const rb=createBattle(data,g,{enemies:[rare,makeEnemy(data,'slime')],seed:7});
  rb.round=1;act(g,rb);
  assert.deepEqual(observed(g,rb.enemies[0]).map(a=>a.kind),['heal']);
  rb.enemies[0].rare.flee=100;act(g,rb);
  assert.deepEqual(observed(g,rb.enemies[0]).map(a=>a.kind),['heal','escape']);
});

test('行動不能・ため予告は未観測、ため技の実発動だけを記録する',()=>{
  const g=fresh(),b=setup(g,[charge]),e=b.enemies[0];
  e.statuses.stun={turns:2};
  act(g,b);assert.deepEqual(observed(g,e),[]);
  delete e.statuses.stun;
  act(g,b);assert.ok(e.redesignCharge);
  assert.deepEqual(observed(g,e),[]);
  b.turn=null;b.queue=[];b.round=e.redesignCharge.round;
  nextTurn(data,g,b);
  assert.equal(observed(g,e).find(a=>a.name===charge.name)?.kind,'charge');
});

test('途中保存・全滅・闘技場の巻き戻し・逃走後の帰還で観測記録を保持する',()=>{
  for (const outcome of ['wipe','rollback','fled']){
    const storage=new MemoryStorage(),session=new GameSession({storage});
    session.startNew(fresh());session.enterDungeon({dungeonId:'map1_grassland',worldVersion:2,...(outcome==='rollback'?{challenge:'arena',jobArenaVersion:1}:{})});
    session.setBattle(setup(session.game));act(session.game,session.run.battle);
    const e=session.run.battle.enemies[0];const expected=structuredClone(observed(session.game,e));
    assert.equal(expected.length,1);assert.ok(session.save());
    const resumed=new GameSession({storage});
    assert.deepEqual(observed(resumed.game,e),expected);
    if(outcome==='wipe')resumed.wipe();
    else if(outcome==='rollback')resumed.rollbackRun();
    else {resumed.endBattle();resumed.leaveDungeon();}
    const town=new GameSession({storage});
    assert.deepEqual(observed(town.game,e),expected,outcome);
  }
});
