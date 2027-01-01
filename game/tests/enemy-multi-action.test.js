import test from 'node:test';
import assert from 'node:assert/strict';
import { distributeEnemyActions, enemyActionCount, validateEnemyActionCounts } from '../js/enemy-action-order.js';
import { createBattle, makeEnemy, nextTurn, prepareQuizAction, resolvePending, setPending } from '../js/battle.js';
import { upcomingBattleActors } from '../js/ui/battle-view.js';
import { equippedGame } from './combat-fixtures.js';
import { MemoryStorage, realGameData } from './helpers.js';
import { GameSession } from '../js/save.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const ally = i => ({ side:'ally', i });
const foe = i => ({ side:'enemy', i });
const status = turns => ({ turns, n:1 });
const data = realGameData();

function encounter(count=2, options={}) {
  const game = equippedGame(data, ['warrior','knight','black_mage','white_mage','thief','bard']
    .map(job=>({name:job,job,icon:'x'})));
  const enemy = {...makeEnemy(data,'goblin',{lv:1}),actionCount:count, hp:10000,maxHp:10000,str:1,mag:1,
    spd:1,mp:10,maxMp:20,magicRate:0,status:null,tactics:null,skillProfile:null,...options};
  const battle = createBattle(data,game,{enemies:[enemy],seed:78});
  return {game,battle,enemy};
}

function defend(game,battle) {
  assert.ok(prepareQuizAction(data,game,battle));
  setPending(battle,{type:'defend'},{wordId:'test'});
  resolvePending(data,game,battle,true);
}

function manualRound(battle, queue, round=1) {
  battle.round=round;
  battle.queue=queue;
}

test('追加枠は1〜4回、未指定は1回。既存の速度順はそのまま',()=>{
  const units=[...Array.from({length:6},(_,i)=>({...ally(i),spd:60-i*10})),{...foe(0),spd:1}];
  assert.deepEqual(distributeEnemyActions(units,[{}]),units);
  assert.equal(enemyActionCount({}),1);
  for(const bad of [0,5,2.5,'2',NaN])assert.throws(()=>enemyActionCount({actionCount:bad}));
  for(const index of units.keys()){
    const base=units.filter(u=>u.side==='ally');
    base.splice(index,0,{...foe(0),spd:50-index*5});
    base.sort((a,b)=>b.spd-a.spd);
    for(const count of [2,3,4]){
      const queue=distributeEnemyActions(base,[{actionCount:count}]);
      const positions=queue.flatMap((u,i)=>u.side==='enemy'?[i]:[]);
      assert.equal(positions.length,count);
      assert.deepEqual(queue.filter(u=>u.side==='ally'),base.filter(u=>u.side==='ally'));
      assert.ok(positions.slice(1).every((p,i)=>p-positions[i]>=2));
    }
  }
  const multiple=[...units,{...foe(1),spd:0}];
  const queue=distributeEnemyActions(multiple,[{actionCount:3},{actionCount:2}]);
  assert.equal(queue.length,11);
  assert.equal(queue.filter(u=>u.side==='enemy'&&u.i===0).length,3);
  assert.equal(queue.filter(u=>u.side==='enemy'&&u.i===1).length,2);
});

test('マスターで個別設定し、無指定・未登録・範囲外を扱う',()=>{
  const configured={...data,balance:{...data.balance,enemy_action_counts:{goblin:3}}};
  assert.equal(validateEnemyActionCounts(configured),configured);
  assert.equal(makeEnemy(configured,'goblin',{lv:1}).actionCount,3);
  assert.equal(makeEnemy(data,'goblin',{lv:1}).actionCount,1);
  for (const counts of [{goblin:5},{goblin:'2'},{goblin:null},{unknown:2},[]]) {
    assert.throws(()=>validateEnemyActionCounts({...data,balance:{...data.balance,enemy_action_counts:counts}}));
  }
});

test('実戦で4枠を分散して処理し、味方は各1回。敵の行動順表示も同じ列を使う',()=>{
  const {game,battle}=encounter(4);
  const actions=[];
  const advance=()=>nextTurn(data,game,battle,{onEnemyAction:i=>actions.push('e'+i)});
  let turn=advance();
  const allies=[];
  // 初回の全行動を確認し、次巡に入る直前まで実行する。
  const initial=[...actions,turn,...battle.queue];
  assert.equal(initial.filter(u=>u==='e0'||u.side==='enemy').length,4);
  assert.equal(initial.filter(u=>u.side==='ally').length,6);
  assert.deepEqual(upcomingBattleActors(data,game,battle),battle.queue.slice(0,3));
  for(let i=0;i<6;i++){
    allies.push(turn.i);
    defend(game,battle);
    if(i<5)turn=advance();
  }
  assert.equal(new Set(allies).size,6);
  const remaining=battle.queue.filter(u=>u.side==='enemy').length;
  assert.equal(actions.length+remaining,4);
  assert.equal(battle.round,1);
});

test('同じ巡の毒・出血・再生・MP回復・能力弱体は1回分、行動は3回',()=>{
  const {game,battle,enemy}=encounter(3,{regen:.01,mpRegen:.1});
  enemy.statuses={poison:status(2),bleed:status(2)};
  enemy.debuffs={str:[.2,2]};
  enemy.buffs={res:[.2,2]};
  enemy.industryResists={test:{element:'fire',rate:.1,remaining:2}};
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)]);
  const actions=[];
  for(let i=0;i<3;i++){
    assert.equal(nextTurn(data,game,battle,{onEnemyAction:(e,name)=>actions.push(name)}).i,i);
    if(i<2){assert.equal(enemy.statuses.poison.turns,2);defend(game,battle);}
  }
  assert.equal(actions.length,3);
  assert.equal(enemy.statuses.poison.turns,1);
  assert.equal(enemy.statuses.bleed.turns,1);
  assert.equal(enemy.debuffs.str[1],1);
  assert.equal(enemy.buffs.res[1],1);
  assert.equal(enemy.industryResists.test.remaining,1);
  assert.equal(enemy.mp,12);
  assert.equal(battle.log.filter(line=>line.includes('毒で ')).length,1);
  assert.equal(battle.log.filter(line=>line.includes('出血で ')).length,1);
  const dotCap=Math.round(enemy.maxHp*.12);
  assert.equal(enemy.hp,enemy.maxHp-dotCap+Math.round(enemy.maxHp*.01));
});

test('途中の状態異常とスタン：毒はその巡1回、睡眠は残り枠を止め、スタンは1枠だけ',()=>{
  const {game,battle,enemy}=encounter(3);
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)]);
  const actions=[];
  const advance=()=>nextTurn(data,game,battle,{onEnemyAction:(e,n)=>actions.push(n)});
  advance();
  enemy.statuses.poison=status(2);
  enemy.statuses.stun=status(1);
  assert.deepEqual(upcomingBattleActors(data,game,battle),[ally(1),foe(0),ally(2)]);
  defend(game,battle);advance();
  assert.equal(enemy.statuses.stun,undefined);
  assert.equal(actions.length,1);
  defend(game,battle);advance();
  assert.equal(actions.length,2);
  assert.equal(enemy.statuses.poison.turns,1);
  assert.equal(battle.log.filter(line=>line.includes('毒で ')).length,1);
  const sleeping=encounter(3);
  sleeping.enemy.statuses.sleep=status(1);
  manualRound(sleeping.battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)]);
  for(let i=0;i<3;i++){
    nextTurn(data,sleeping.game,sleeping.battle,{onEnemyAction:()=>assert.fail('睡眠中の行動')});
    if(i<2){assert.ok(sleeping.enemy.statuses.sleep);defend(sleeping.game,sleeping.battle);}
  }
  assert.equal(sleeping.enemy.statuses.sleep,undefined);
});

test('戦闘途中に行動不能・撃破した敵の追加枠を実行しない',()=>{
  for(const disable of [enemy=>{enemy.hp=0;},enemy=>{enemy.statuses.petrify=status(1);}]) {
    const {game,battle,enemy}=encounter(3);
    battle.enemies.push({...makeEnemy(data,'slime',{lv:1}),actionCount:1});
    manualRound(battle,[ally(0),foe(0),foe(0),foe(0),ally(1)]);
    nextTurn(data,game,battle);
    disable(enemy);
    defend(game,battle);
    assert.equal(nextTurn(data,game,battle,{onEnemyAction:()=>assert.fail('行動不能の敵')}).i,1);
  }
});

test('ため開始・翌巡の解放は各1回。残り追加枠はため中に実行しない',()=>{
  const {game,battle,enemy}=encounter(3);
  enemy.skillProfile={version:2,skills:[
    {id:'charge',name:'試験技',kind:'charge',magic:false,mp:2,targets:1,power:.5,cooldown:2,priority:1,weight:1},
  ]};
  const actions=[];
  const advance=()=>nextTurn(data,game,battle,{onEnemyAction:(e,n)=>actions.push(n)});
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)]);
  for(let i=0;i<3;i++){advance();if(i<2)defend(game,battle);}
  assert.equal(actions.length,1);
  assert.equal(enemy.redesignCharge.round,2);
  assert.equal(enemy.mp,8);
  // 次巡の通常枠は全部飛ばし、巡末の解放だけを実行する。
  defend(game,battle);
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)],2);
  for(let i=0;i<3;i++){advance();defend(game,battle);}
  assert.equal(actions.length,1);
  assert.deepEqual(upcomingBattleActors(data,game,battle),[foe(0)]);
  advance();
  assert.equal(actions.filter(n=>n==='試験技').length,1);
  assert.equal(enemy.redesignCharge,undefined);
  assert.equal(enemy.mp,8);
});

test('途中保存・再開でも追加行動列と巡内効果を保存し、毒や再生を重複させない',()=>{
  const {game,battle,enemy}=encounter(2,{regen:.01});
  enemy.statuses.poison=status(2);
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1)]);
  nextTurn(data,game,battle);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(game);
  session.enterDungeon({dungeonId:'mossy_cave'});
  session.setBattle(battle);
  const restored=new GameSession({storage});
  const saved=restored.run.battle;
  assert.deepEqual(saved.queue,battle.queue);
  assert.deepEqual(saved.enemies[0].multiActionEffects,enemy.multiActionEffects);
  const hp=enemy.hp;
  defend(restored.game,saved);
  assert.equal(nextTurn(data,restored.game,saved).i,1);
  assert.equal(saved.enemies[0].hp,hp);
  assert.equal(saved.enemies[0].statuses.poison.turns,1);
});

test('同じ敵の複数枠は表示上も省略せず、従来の巡指定全体攻撃は1巡1回',()=>{
  const {game,battle,enemy}=encounter(3,{boss:true,sweepEvery:3,maxMp:30,mp:30});
  manualRound(battle,[ally(0),foe(0),ally(1),foe(0),ally(2),foe(0),ally(3)],3);
  nextTurn(data,game,battle);
  assert.deepEqual(upcomingBattleActors(data,game,battle),[foe(0),ally(1),foe(0)]);
  const names=[];
  for(let i=0;i<3;i++){
    defend(game,battle);
    nextTurn(data,game,battle,{onEnemyAction:(e,n)=>names.push(n)});
  }
  assert.equal(names.length,3);
  assert.equal(names.filter(n=>n.startsWith('全体')).length,1);
  assert.equal(enemy.sweepUsedRound,3);
});

test('追加枠もMP・クールダウン・回数上限を共用する',()=>{
  const {game,battle,enemy}=encounter(3);
  enemy.skillProfile={version:2,skills:[
    {id:'special',name:'試験技能',kind:'attack',magic:false,mp:3,targets:1,power:.5,cooldown:1,maxUses:1,priority:1,weight:1},
    {id:'basic',name:'通常攻撃',kind:'attack',magic:false,mp:0,targets:1,power:.5,cooldown:0,weight:1,basic:true},
  ]};
  manualRound(battle,[foe(0),ally(0),foe(0),ally(1),foe(0),ally(2)]);
  const names=[];
  for(let i=0;i<3;i++){
    nextTurn(data,game,battle,{onEnemyAction:(e,n)=>names.push(n)});
    if(i<2)defend(game,battle);
  }
  assert.deepEqual(names,['試験技能','通常攻撃','通常攻撃']);
  assert.equal(enemy.mp,7);
  assert.equal(enemy.skillUses.special,1);
  assert.equal(enemy.skillReadyRound.special,3);
});

test('遠征再開後の次戦は出発時の行動回数を使い、旧遠征は1回', async () => {
  const {pinEnemyActionCounts} = await import('../js/enemy-action-order.js');
  const {worldDataForRun} = await import('../js/world-journey.js');
  const config = count => ({...data,balance:{...data.balance,enemy_action_counts:{goblin:count}}});
  const oldRun={};
  const run={};
  pinEnemyActionCounts(config(2),run);
  const saved=JSON.parse(JSON.stringify(run));
  const updated=config(3);
  assert.equal(makeEnemy(worldDataForRun(updated,saved),'goblin').actionCount,2);
  assert.equal(makeEnemy(worldDataForRun(updated,oldRun),'goblin').actionCount,1);
  assert.equal(makeEnemy(updated,'goblin').actionCount,3);
  const next={};
  pinEnemyActionCounts(updated,next);
  assert.equal(makeEnemy(worldDataForRun(updated,next),'goblin').actionCount,3);
});

test('個別コンセプト改訂後の行動枠が実マスターと一致する',async()=>{
  const data=await loadLiveData();
  const originalCounts=Object.fromEntries(Object.entries(data.balance.enemy_action_counts).filter(([id])=>!id.startsWith("champion_trial_v1_")&&!data.monsters.get(id).skillProfile?.strongExpansion));
  assert.equal(Object.keys(originalCounts).length,52);
  assert.equal(Object.keys(data.balance.enemy_action_counts).length,161);
  for(const id of ["wandering_armor","thunderbird"]) assert.equal(data.balance.enemy_action_counts[id],2);
  assert.equal(Object.values(originalCounts).filter(n=>n===3).length,3);
  const enemy=makeEnemy(data,'map1_highway_fang_goblin',{dungeonId:'map1_highway',lv:6});
  assert.equal(enemy.actionCount,2);
  const queue=distributeEnemyActions([...Array.from({length:6},(_,i)=>({...ally(i),spd:60-i*10})),{...foe(0),spd:1}],[enemy]);
  const slots=queue.flatMap((u,i)=>u.side==='enemy'?[i]:[]);
  assert.equal(slots.length,2);
  assert.ok(slots[1]-slots[0]>1);
  assert.equal(makeEnemy(data,'goblin',{lv:1}).actionCount,1);
});
