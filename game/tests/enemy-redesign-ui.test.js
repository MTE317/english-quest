import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleEnemyMechanics, pendingEnemyMechanic, enemyAppearanceLabel, enemyFieldLayout } from '../js/ui/enemy-redesign-view.js';
import { battleEnemyDetail } from '../js/ui/battle-enemy-detail.js';
import { battleEnemyArt } from '../js/ui/enemy-sprite.js';
import { learnMonsterPassive, observedMonsterPassives, learnMonsterElements, learnMonsterHp, learnMonsterAction, observedMonsterActions, knownMonsterAffinities } from '../js/monster-knowledge.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';

test('未発動の能力・未発動の形態を詳細に露出しない。同じ発動の観測は1件だけ保存',()=>{
  const monster={id:'slime',types:[]};
  const data={monsters:new Map([['slime',monster]]),elements:new Map(),statusEffects:new Map()};
  const game={catalog:{monsters:['slime'],defeats:{slime:5}}};
  const enemy={monsterId:'slime',weak:[],resist:[],hp:10,maxHp:20,redesignPassives:[
    {id:'hidden',name:'未発動',description:'伏せる'},
    {id:'active',name:'観測済み',description:'効果'},
  ]};
  const detail=()=>battleEnemyDetail(data,game,enemy,2);
  assert.deepEqual(detail().passives,[]);
  assert.deepEqual(detail().mechanisms,[]);
  learnMonsterPassive(game,enemy,enemy.redesignPassives[1]);
  learnMonsterPassive(game,enemy,enemy.redesignPassives[1]);
  assert.deepEqual(detail().passives,[{name:'観測済み',description:'効果'}]);
  assert.ok(!JSON.stringify(detail()).includes('未発動'));
});

test('特殊状態・予告・派生の表示は実際に公開されたフィールドと残り巡だけを参照',()=>{
  const enemy={hp:10,redesignAppearance:{kind:'split'},name:'分裂体・左',
    redesignVisibleStates:[
      {id:'a',label:'反射中',description:'魔法を反射',expiresRound:2,count:1},
      {id:'b',label:'終了済み',expiresRound:1},
      {id:'c',label:'装甲'},
    ],redesignSpecialPending:{label:'合体予告',targetNames:['相方'],round:3}};
  assert.deepEqual(visibleEnemyMechanics(enemy,2),[
    {label:'反射中',description:'魔法を反射',remaining:1,count:1},
    {label:'装甲',description:'',remaining:null,count:null},
  ]);
  assert.deepEqual(pendingEnemyMechanic(enemy),{label:'合体予告',targetNames:['相方'],round:3});
  assert.equal(enemyAppearanceLabel(enemy),'分裂体・左');
  assert.deepEqual(visibleEnemyMechanics({...enemy,redesignRetired:true},2),[]);
  assert.equal(pendingEnemyMechanic({...enemy,hp:0}),null);
  assert.equal(enemyAppearanceLabel({...enemy,redesignRetired:true}),'');
});

test('分裂・合体・召喚で表示数が変化しても攻撃対象のDOM添字を変更しない',()=>{
  const enemies=[{hp:10},{redesignRetired:true},{hp:20},{hp:30}];
  const orderVisible=visible=>visible.map((_,i)=>visible.length-1-i);
  assert.deepEqual(enemyFieldLayout(enemies,orderVisible),{count:3,orders:[2,-1,1,0]});
  enemies.push({hp:40});
  assert.deepEqual(enemyFieldLayout(enemies,orderVisible),{count:4,orders:[3,-1,2,1,0]});
  const expanded=[{hp:0},{hp:0},...Array.from({length:8},()=>({hp:10}))];
  const plan=enemyFieldLayout(expanded,orderVisible);
  assert.equal(plan.count,8);assert.deepEqual(plan.orders.slice(0,2),[-1,-1]);
  assert.equal(plan.orders[9],0);

});

test('元の画像を分裂・合体で再使用する。未知ID・読み込み失敗は安全なフォールバック',t=>{
  const prev=globalThis.document;
  globalThis.document={createElement:tag=>({tag,attrs:{},children:[],listeners:{},
    setAttribute(k,v){this.attrs[k]=v;},append(child){this.children.push(child);},
    addEventListener(k,fn){this.listeners[k]=fn;}})};
  t.after(()=>{if(prev===undefined)delete globalThis.document;else globalThis.document=prev;});
  const base={monsterId:'slime',icon:'🟢'};
  const fusion=battleEnemyArt('map1_grassland',{...base,redesignAppearance:{kind:'fusion',spriteIds:['slime','nut_squirrel']}});
  assert.match(fusion.className,/redesign-fusion/);
  assert.equal(fusion.children.length,2);
  assert.match(fusion.children[0].attrs.src,/slime\.png/);
  assert.match(fusion.children[1].attrs.src,/nut_squirrel\.png/);
  fusion.children[1].listeners.error();
  assert.equal(fusion.textContent,'🟢');
  const split=battleEnemyArt('map1_grassland',{...base,redesignAppearance:{kind:'split',spriteId:'unknown-id'}});
  assert.match(split.className,/redesign-small-form/);
  assert.match(split.children[0].attrs.src,/slime\.png/);
  assert.equal(split.children[0].attrs.width,48);
});

test('観測した特殊能力は保存・再開・途中の巻き戻しを経ても保持',()=>{
  const data=realGameData(),storage=new MemoryStorage(),s=new GameSession({storage});
  assert.ok(s.startNew(createNewGame(data,defaultPartySpecs(data))));
  s.enterDungeon({dungeonId:'region1_a',worldVersion:2});
  const enemy={monsterId:'slime'};
  const passive={name:'先陣',description:'実際に発動した効果'};
  learnMonsterPassive(s.game,enemy,passive);
  assert.ok(s.save());
  const resumed=new GameSession({storage});
  assert.deepEqual(observedMonsterPassives(resumed.game,enemy),[passive]);
  resumed.rollbackRun();
  const town=new GameSession({storage});
  assert.deepEqual(observedMonsterPassives(town.game,enemy),[passive]);
});

test('派生個体の観測は一時状態に分離し、親の図鑑へ技・相性を誤登録しない',()=>{
  const game={catalog:{monsters:['slime'],defeats:{slime:5},affinities:{slime:{elements:['slash']}}}};
  const child={monsterId:'slime',redesignDerived:'split',hp:10,weak:['fire'],resist:[]};
  const parent={...child,redesignDerived:null};
  assert.deepEqual([...knownMonsterAffinities(game,child)],[]);
  learnMonsterHp(game,child);
  learnMonsterElements(game,child,['fire']);
  learnMonsterAction(game,child,{name:'分裂体の技',kind:'attack',element:'fire'});
  learnMonsterPassive(game,child,{name:'分裂体の能力',description:'発動'});
  assert.deepEqual([...knownMonsterAffinities(game,child)],['fire']);
  assert.deepEqual([...knownMonsterAffinities(game,parent)],['slash']);
  assert.equal(observedMonsterActions(game,child)[0].name,'分裂体の技');
  assert.deepEqual(observedMonsterActions(game,parent),[]);
  assert.equal(observedMonsterPassives(game,child)[0].name,'分裂体の能力');
  assert.deepEqual(observedMonsterPassives(game,parent),[]);
  const data={monsters:new Map([['slime',{id:'slime'}]]),elements:new Map([['fire',{name:'炎'}],['slash',{name:'斬撃'}]]),statusEffects:new Map()};
  const detail=battleEnemyDetail(data,game,child,2);
  assert.equal(detail.count,0);assert.equal(detail.hp,true);assert.equal(detail.mp,false);
  assert.deepEqual(detail.groups.weak,['炎']);assert.deepEqual(detail.groups.normal,[]);
});

// 実エンジンが初期障壁を発動し、UI向け可視状態と観測情報を自動で生成することを確認する。
test('初期障壁パッシブの実発動を、最初の操作前から敵詳細と図鑑で観測できる',async()=>{
  const {makeEnemy,createBattle}=await import('../js/battle.js');
  const {applyOrdinaryProfile}=await import('../js/enemy-ordinary-v2.js');
  const {assignOrdinaryPassives}=await import('../js/enemy-redesign-passives.js');
  const data=realGameData(),game=createNewGame(data,defaultPartySpecs(data));
  const enemy=makeEnemy(data,'ice_ghost',{lv:14});
  assert.ok(applyOrdinaryProfile(enemy,2));assert.ok(assignOrdinaryPassives(enemy,2));
  assert.deepEqual(observedMonsterPassives(game,enemy),[]);
  const b=createBattle(data,game,{enemies:[enemy],seed:20261230});
  assert.equal(enemy.buffs.barrier[0],Math.max(1,Math.round(enemy.maxHp*.08)));
  assert.ok(b.log.some(line=>line.includes('初期障壁')));
  const detail=battleEnemyDetail(data,game,enemy,b.round);
  assert.ok(detail.mechanisms.some(state=>state.label==='初期障壁'));
  assert.deepEqual(detail.passives,[{name:'初期障壁',description:'最大HPの8%の障壁を得る'}]);
});
