import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,collectBattleHits,setPending,resolvePending} from '../js/battle.js';
import {MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV5} from '../js/enemy-tactics-map3.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const palace='map3_ocean_palace', king='map3_palace_neptos', guard='map3_palace_triton';
function unit(id,site=palace){
  const e=makeEnemy(data,id);
  applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:5},[e]);
  return e;
}
function enemyThenAlly(g,b){
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const used=[];nextTurn(data,g,b,{onEnemyAction:(_,name)=>used.push(name)});return used;
}

test('MAP3全9地点45種の新行動のみを適用、旧遠征と対象外は不変',()=>{
  const nodes=data.worldRoutes.nodes.filter(x=>x.id.startsWith('map3_')), seen=new Set();
  assert.equal(nodes.length,9);
  assert.deepEqual(new Set(Object.keys(enemyTacticsSitesV5)),new Set(nodes.map(n=>n.id)));
  for(const n of nodes){
    const ids=enemyTacticsSitesV5[n.id];
    assert.deepEqual(new Set(ids.filter(id=>id!=='map4_melt_volk'||n.id!=='map5_alloy_vault')),new Set([...n.sections.flatMap(s=>s.pool).filter(id=>!data.monsters.get(id).skillProfile?.strongExpansion),...n.bounties.map(b=>b.id),...Object.values(n.fixedBattles).flatMap(f=>f.enemies)]));
    for(const id of ids){
      seen.add(id);
      const prev=makeEnemy(data,id), current=unit(id,n.id);
      const {skillProfile:p,...a}=prev,{skillProfile:c,...b}=current;
      assert.deepEqual(b,a);
      assert.equal(c.skills.reduce((sum,s)=>sum+s.weight,0),100,id);
      for(const s of c.skills){
        if(s.kind==='heal')assert.ok(s.rate>0,id);
        if(s.kind==='buff')assert.ok(s.rate>0&&s.stat&&s.turns,id);
        if(s.element)assert.ok(data.elements.has(s.element));
        for(const status of s.ailments??[])assert.ok(data.statusEffects.has(status.id));
      }
      applyEnemyTacticsForRun({dungeonId:n.id,enemyTacticsRevision:4},[prev]);
      assert.deepEqual(prev.skillProfile,p);
      applyEnemyTacticsForRun({dungeonId:'map4_thundercrest',enemyTacticsRevision:5},[prev]);
      assert.deepEqual(prev.skillProfile,p);
    }
  }
  assert.equal(seen.size,45);
});

test('ネプトスは初回有効時に大津波を優先、再読込して解放しても次回は通常抽選',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(fresh());startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:666});
  assert.equal(s.run.enemyTacticsRevision,currentEnemyTacticsRevision);
  s.updateRun(r=>{
    Object.assign(r,{dungeonId:palace,floor:6,battleIndex:0,state:'ready',route:structuredClone(data.dungeonFloors.filter(x=>x.dungeonId===palace))});
    delete r.bounty;
  });
  startNextBattle(data,s);
  const b=s.run.battle,e=b.enemies[0];
  assert.equal(e.monsterId,king);
  e.hp=Math.floor(e.maxHp*.6); e.mag=e.str=4;
  const id=king+'_signature',mp=e.mp;
  b.round=2;
  assert.deepEqual(enemyThenAlly(s.game,b),['魔力を集めている']);
  assert.equal(e.redesignPrioritiesUsed[id],true);
  assert.equal(e.mp,mp-7);
  s.save();
  const resumed=new GameSession({storage}),rb=resumed.run.battle, f=rb.enemies[0];
  assert.equal(f.redesignPrioritiesUsed[id],true);
  assert.deepEqual(f.redesignCharge,e.redesignCharge);
  setPending(rb,{type:'redesignGuard'},{});resolvePending(data,resumed.game,rb,true);
  rb.round=3;rb.queue=[];
  const released=[];nextTurn(data,resumed.game,rb,{onEnemyAction:(_,name)=>released.push({name,mp:f.mp})});
  assert.deepEqual(released.find(x=>x.name==='海王の大津波'),{name:'海王の大津波',mp:mp-7});
  f.skillProfile.skills=f.skillProfile.skills.filter(x=>x.basic||x.id===id);
  f.skillProfile.skills.find(x=>x.id===id).weight=0;
  rb.round=6;rb.rng=1;
  assert.deepEqual(enemyThenAlly(resumed.game,rb),['海王の三叉槍']);
  assert.equal(f.redesignCharge,undefined);
});

test('潮門三叉槍は単体への実ダメージとEXを増やさず3つの表示へ配分する',()=>{
  const measure=display=>{
    const g=fresh(),e=unit(guard);
    const a=e.skillProfile.skills.find(s=>s.displayHits===3);if(!display)delete a.displayHits;
    e.skillProfile.skills=[a];e.str=50;e.sureHit=true;
    const b=createBattle(data,g,{enemies:[e],seed:17});b.round=2;
    const hits=collectBattleHits(b,()=>assert.deepEqual(enemyThenAlly(g,b),['潮門三叉槍']));
    return {hits,party:g.party.map(m=>[m.hp,Number(m.ultimateGauge??0)]),mp:e.mp};
  };
  const a=measure(false),b=measure(true);
  assert.equal(a.hits.length,1);assert.equal(b.hits.length,3);
  assert.equal(b.hits.reduce((s,x)=>s+x.damage,0),a.hits[0].damage);
  assert.ok(b.hits.every(x=>x.target.i===a.hits[0].target.i));
  assert.deepEqual(b.party,a.party);assert.equal(b.mp,a.mp);assert.ok(a.party.some(([,ex])=>ex>0));
});
