import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {learnSkill,equipSkill} from '../js/growth.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending} from '../js/battle.js';
import {ordinaryPassiveAssignments} from '../js/enemy-redesign-passive-data.js';
import {applyEnemyBehaviors} from '../js/enemy-redesign-runtime.js';

const data=await loadPublicGameData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
function unit(key) {
  const [id,rank]=key.split('@'),star=Number(rank);
  const node=data.worldRoutes.nodes.find(n=>n.rank===star&&n.habitat?.some(h=>h.id===id))
    ??(id==='map4_melt_volk'&&star===6?data.worldRoutes.nodes.find(n=>n.id==='map5_alloy_vault'):null);
  assert.ok(node,key);
  const enemy=makeEnemy({...data,enemyProfileRevision:1},id,{dungeonId:node.id});
  applyEnemyBehaviors({enemyBehaviorRevision:1,dungeonId:node.id,floor:1},[enemy],star);
  return enemy;
}
function byPassive(id) {
  const key=Object.keys(ordinaryPassiveAssignments).find(k=>ordinaryPassiveAssignments[k][0].id===id);
  assert.ok(key,id);
  const enemy=unit(key);
  // Controlled engine activation fixture: retain the actual authored skill and
  // passive. Keep HP/defense/evasion within the range of introductory attacks
  // so an individual threshold or reaction can be deliberately exercised.
  enemy.hp=enemy.maxHp=200;enemy.str=enemy.mag=20;enemy.def=enemy.res=0;
  enemy.evasion=0;enemy.weak=[];enemy.strongWeak=[];enemy.resist=[];enemy.immune=[];
  enemy.star=1;
  enemy.gearGapStar=1;
  return enemy;
}
function begin(...enemies){
  const game=fresh(),b=createBattle(data,game,{enemies,seed:123456});b.round=1;
  return {game,b,enemies};
}
function playerAttack(f,index=0,actor=0){
  const {b,game}=f;b.turn={side:'ally',i:actor};b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
  setPending(b,{type:'attack',target:index},{});
  resolvePending(data,game,b,true);
}
function runEnemy(f,i=0){
  const {b,game,enemies}=f;
  b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
  const names=[];
  nextTurn(data,game,b,{onEnemyAction:(_,name)=>names.push(name)});
  return names;
}
test('実ゲームの公開データから325通常/強敵の配置能力を復元。旧出発版は変更しない',()=>{
  let n=0;
  for(const [key,ps] of Object.entries(ordinaryPassiveAssignments)){
    const enemy=unit(key);
    assert.deepEqual(enemy.redesignPassives.map(p=>p.id),ps.map(p=>p.id),key);
    const f=begin(enemy);
    // Public battle construction and JSON snapshot round-trip, not fake skill rules.
    const packed=JSON.parse(JSON.stringify(f.b));
    assert.deepEqual(packed.enemies[0].redesignPassives,enemy.redesignPassives,key);
    n++;
  }
  assert.equal(n,325);
  const old=makeEnemy(data,'fort_bandit',{dungeonId:'map1_grassland'});
  const was=JSON.stringify(old);
  applyEnemyBehaviors({enemyBehaviorRevision:undefined,dungeonId:'map1_grassland'},[old],2);
  assert.equal(JSON.stringify(old),was);
});
test('開幕障壁・小再生・先陣はcreateBattle/nextTurnを通して実発動',()=>{
  const barrier=byPassive('A02'),regen=byPassive('A03'),first=byPassive('A01'),f=begin(barrier,regen,first);
  assert.deepEqual(barrier.buffs.barrier,[16,2]);
  regen.hp=100;
  regen.skillProfile.skills=regen.skillProfile.skills.filter(s=>s.basic);
  first.skillProfile.skills=first.skillProfile.skills.filter(s=>s.basic);
  runEnemy(f,1);
  assert.ok(regen.hp>=106);
  assert.equal(regen.redesignPassiveState.used.A03,1);
  runEnemy(f,2);
  assert.equal(first.redesignPassiveState.used.A01,1);
  runEnemy(f,2);
  assert.equal(first.redesignPassiveState.used.A01,1);
});
test('根性D03で致死攻撃を1HPに制限し、元の攻撃終了後の次行動で倒せる',()=>{
  const enemy=byPassive('D03');enemy.hp=5;
  const f=begin(enemy);
  playerAttack(f);
  assert.equal(enemy.hp,1);
  assert.ok(enemy.redesignPassiveSeen.includes('D03'));
  assert.equal(f.b.result,null);
  playerAttack(f);
  assert.equal(enemy.hp,0);
  assert.equal(f.b.result,'win');
});
test('怒りD01・不屈D02・装甲崩壊D04・反応装甲B07が実際のHP損失後に発動',()=>{
  for(const id of ['D01','D02','D04','B07']){
    const enemy=byPassive(id);enemy.hp=85;
    const f=begin(enemy);
    playerAttack(f);
    assert.ok(enemy.hp>0, id+': '+f.b.log.join('|'));
    assert.ok(enemy.redesignPassiveSeen.includes(id),id+': '+f.b.log.join('|'));
    if(id==='B07')assert.equal(enemy.buffs.barrier[0],16);
  }
});
test('棘の体の反射ダメージはHPを実際に削り、敵陣で1R1回（旧敵との同条件比較）',()=>{
  const enemy=byPassive('B01');
  const old=structuredClone(enemy);delete old.redesignPassives;
  const a=begin(enemy),c=begin(old);
  const hp0=a.game.party[0].hp;
  playerAttack(a);playerAttack(c);
  assert.equal(c.game.party[0].hp,hp0);
  assert.ok(a.game.party[0].hp<hp0,a.b.log.join('|'));
  const hp1=a.game.party[0].hp;
  playerAttack(a);
  assert.equal(a.game.party[0].hp,hp1);
  assert.equal(enemy.redesignPassiveState.used.B01,1);
});
test('実戦遺志継承F01・仇討ちE04と爆発F03: 初期個体の撃破のみ・発動済み状態',()=>{
  const enemy=byPassive('F01');enemy.hp=1;
  const friend=byPassive('E04');
  const f=begin(enemy,friend);
  playerAttack(f);
  assert.equal(enemy.hp,0);
  assert.equal(enemy.redesignPassiveState.used.F01,1);
  assert.equal(friend.redesignPassiveState.avenged.length,1);
  const second=byPassive('F03');second.hp=1;
  const x=begin(second);const hp=x.game.party.map(m=>m.hp);
  playerAttack(x);
  assert.ok(second.redesignPassiveSeen.includes('F03'));
  assert.ok(x.game.party.some((m,i)=>m.hp<hp[i]),x.b.log.join('|'));
  assert.ok(x.game.party.every(m=>m.hp>0));
});
test('実戦守護本能E06: 低HPの仲間への単体攻撃を引き受け、1巡目には1回のみ',()=>{
  const protector=byPassive('E06'),target=byPassive('D05');target.hp=50;
  const f=begin(protector,target);playerAttack(f,1);
  assert.equal(target.hp,50,f.b.log.join('|'));
  assert.ok(protector.hp<200);
  assert.equal(protector.redesignPassiveState.used.E06,1);
  playerAttack(f,1);
  assert.ok(target.hp<50);
  assert.equal(protector.redesignPassiveState.used.E06,1);
});
test('開始Rの経年劣化D05・覚醒D06・指定Rのみ追加枠D07',()=>{
  for(const [id,round] of [['D05',3],['D06',4]]){
    const enemy=byPassive(id),f=begin(enemy);
    f.b.round=round-1;f.b.queue=[];f.b.turn=null;
    nextTurn(data,f.game,f.b);
    assert.equal(f.b.round,round);
    assert.ok(enemy.redesignPassiveSeen.includes(id));
  }
  const enemy=byPassive('D07');enemy.hp=100;
  const f=begin(enemy);playerAttack(f);
  assert.equal(enemy.redesignPassiveState.extraRound,2,f.b.log.join('|'));
  f.b.round=1;f.b.queue=[];f.b.turn=null;
  // First action must see a prepared extra slot; some slots can be processed
  // before the first player decision, so observe the queue plus enemy calls.
  const actions=[];nextTurn(data,f.game,f.b,{onEnemyAction:(i,name)=>actions.push([i,name])});
  assert.equal(f.b.round,2);
  assert.ok(f.b.queue.some(u=>u.side==='enemy'&&u.redesignExtra)||actions.length>(enemy.actionCount??1),JSON.stringify(f.b.queue));
});
test('複数対象の実戦では同種反応は指定した主対象から1回だけ',()=>{
  const first=byPassive('B01'),chosen=byPassive('B01'),f=begin(first,chosen);
  const {b,game}=f,actor=game.party.findIndex(m=>m.job==='warrior');
  assert.ok(actor>=0);
  const member=game.party[actor],id='V2-warrior-A02';member.ap=9999;member.mp=9999;
  learnSkill(data,member,id);equipSkill(data,member,id);
  b.turn={side:'ally',i:actor};b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
  setPending(b,{type:'skill',skillId:id,target:1,targets:[1,0]},{});
  const r=resolvePending(data,game,b,true);assert.equal(r.blocked,undefined);
  assert.ok(first.hp<200&&chosen.hp<200);
  assert.equal(chosen.redesignPassiveState.used.B01,1);
  assert.equal(first.redesignPassiveState.used.B01,undefined);
});
