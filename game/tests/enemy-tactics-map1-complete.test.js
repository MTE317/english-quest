import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending,finishBattle} from '../js/battle.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';
import {maxHp} from '../js/character.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision,enemyTacticsSitesV1} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV2} from '../js/enemy-tactics-map1-woods-road-hill.js';
import {enemyTacticsSitesV3} from '../js/enemy-tactics-map1-complete.js';

// 各弾の編成網羅テストは、その弾を公開した時点の世界で検証する。
const data=(await loadLiveData({legacyBattleFixtures:true})).previousEnemyRedesignWorld.previousEnemyRedesignWorld;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const castle='map1_castle', crown='map1_castle_lord', gate='map1_castle_mordred';
function unit(id,site=castle){
  const e=makeEnemy(data,id);
  applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:3},[e]);
  return e;
}
function enemyAct(b,g,i=0){
  b.turn=null;
  b.queue=[{side:'enemy',i},{side:'ally',i:0}];
  const names=[];nextTurn(data,g,b,{onEnemyAction:(_,name)=>names.push(name)});
  return names;
}

test('MAP1の残り4地点で通常・季節置換・強敵・賞金首・固定戦の行動だけを差し替える',()=>{
  for(const [id,ids] of Object.entries(enemyTacticsSitesV3)){
    const node=data.worldRoutes.nodes.find(n=>n.id===id);
    assert.deepEqual(new Set(ids),new Set([...node.sections.flatMap(s=>s.pool),...node.bounties.map(b=>b.id),...Object.values(node.fixedBattles).flatMap(f=>f.enemies)]));
    for(const mid of ids){
      const old=makeEnemy(data,mid), latest=unit(mid,id);
      const {skillProfile,...rest}=latest,{skillProfile:oldProfile,...before}=old;
      assert.deepEqual(rest,before);
      assert.equal(skillProfile.skills.reduce((n,s)=>n+s.weight,0),100,mid);
      for(const s of skillProfile.skills){
        if(s.kind==='heal')assert.ok(s.rate>0,mid);
        if(s.kind==='buff')assert.ok(s.rate>0&&s.turns>0&&s.stat,mid);
        if(s.element)assert.ok(data.elements.has(s.element),mid);
        for(const a of s.ailments??[])assert.ok(data.statusEffects.has(a.id),mid);
      }
      applyEnemyTacticsForRun({enemyTacticsRevision:2,dungeonId:id},[old]);
      assert.deepEqual(old.skillProfile,oldProfile);
      applyEnemyTacticsForRun({enemyTacticsRevision:3,dungeonId:'map2_stoneguard_pass'},[old]);
      assert.deepEqual(old.skillProfile,oldProfile);
    }
  }
  const allSites=new Set([...Object.keys(enemyTacticsSitesV1),...Object.keys(enemyTacticsSitesV2),...Object.keys(enemyTacticsSitesV3)]);
  assert.deepEqual(allSites,new Set(data.worldRoutes.nodes.filter(n=>n.id.startsWith('map1_')).map(n=>n.id)));
  assert.equal(unit('map1_valley_ironboar','map1_valley').skillProfile.skills[0].targets,'all');
});

test('荊冠王の短期呪い、追撃の間隔、防御用の旧長期呪いは互いに混ざらない',()=>{
  const g=fresh(),e=unit(crown);e.sureHit=true;e.mag=3;
  const edict=e.skillProfile.skills.find(s=>s.id.endsWith('_edict'));
  const punish=e.skillProfile.skills.find(s=>s.id.endsWith('_punish'));
  assert.equal(edict.ailments[0].turns,3);
  edict.ailments[0].rate=1;edict.selector='lowestHpRatio';e.skillProfile.skills=[edict];
  g.party[0].hp=2+Math.floor(g.party[0].hp*.65);
  const b=createBattle(data,g,{enemies:[e],seed:17});b.round=1;
  assert.deepEqual(enemyAct(b,g),['黒冠の勅令']);
  const cursed=b.allies.findIndex(a=>a.statuses.curse);
  assert.ok(cursed>=0);
  assert.deepEqual(b.allies[cursed].statuses.curse,{turns:3,n:1,battleOnly:true});
  assert.ok(!g.party[cursed].persist.includes('curse'));
  e.skillProfile.skills=[punish];
  assert.deepEqual(redesignChoices(data,g,b,0,[cursed],maxHp),[]);
  b.redesignPlayerActions=(b.redesignPlayerActions??0)+1;
  assert.equal(redesignChoices(data,g,b,0,[cursed],maxHp)[0].skill,punish);
  for(const expected of [2,1,undefined]){
    b.turn={side:'ally',i:cursed};
    setPending(b,{type:'redesignGuard'},{});
    resolvePending(data,g,b,true);
    assert.equal(b.allies[cursed].statuses.curse?.turns,expected);
  }
  // An unexpired temporary curse also must not carry into the next fight.
  b.allies[cursed].statuses.curse={turns:2,n:1,battleOnly:true};
  b.result='win';finishBattle(data,g,b);
  assert.ok(!g.party[cursed].persist.includes('curse'));
  assert.equal(data.statusEffects.get('curse').persists,true);
  assert.equal(data.statusEffects.get('curse').turns,99);
});

test('モルドレッドの全体予告・MP・実発動は新規遠征の戦闘再開で失われない',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(fresh());startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:111});
  s.updateRun(r=>{
    assert.equal(r.enemyTacticsRevision,currentEnemyTacticsRevision);
    Object.assign(r,{dungeonId:castle,route:structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===castle)),floor:5,battleIndex:0,state:'ready'});
    delete r.bounty;
  });
  startNextBattle(data,s);
  const b=s.run.battle,index=b.enemies.findIndex(x=>x.monsterId===gate), e=b.enemies[index];
  assert.equal(e.skillProfile.skills[0].name,'重斬');
  b.enemies.forEach((x,i)=>{if(i!==index)x.hp=0;});
  e.skillProfile.skills=e.skillProfile.skills.filter(x=>x.kind==='charge');e.str=4;b.round=2;
  const mp=e.mp;assert.deepEqual(enemyAct(b,s.game,index),['力をためている']);
  assert.ok(b.log.includes(`${e.name}は力をためている`));
  s.save();
  const resumed=new GameSession({storage}), rb=resumed.run.battle, foe=rb.enemies[index];
  assert.equal(foe.mp,mp-5);
  assert.deepEqual(foe.redesignCharge,e.redesignCharge);
  setPending(rb,{type:'redesignGuard'},{});resolvePending(data,resumed.game,rb,true);
  rb.round=3;rb.queue=[];
  const used=[];nextTurn(data,resumed.game,rb,{onEnemyAction:(_,name)=>used.push(name)});
  assert.ok(used.includes('城門の断撃'));
  assert.equal(foe.mp,mp-5);
});
