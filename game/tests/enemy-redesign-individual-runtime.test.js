import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn,battleStats,setPending,resolvePending} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {individualReleaseReady} from '../js/enemy-redesign-bosses.js';
import {individualExtraReleaseReady} from '../js/enemy-redesign-individual-extra.js';
import {individualPlacements,bossPlacements} from '../js/enemy-redesign-boss-data.js';

const data=await loadPublicGameData(),ready=new Set([...individualReleaseReady,...individualExtraReleaseReady]);
function start(key,{old=false,requireFriends=false,requireEnemy=null}={}){
  const [id,star]=key.split('@');
  // The fixture selects an actual authored pattern. Nothing is added to a
  // production formation nor injected into a real player's save.
  const row=data.dungeonFloors.find(f=>data.dungeons.get(f.dungeonId)?.rank===+star&&f.worldEncounter?.formation?.patterns?.some(p=>p.enemies.includes(id)&&(!requireFriends||p.enemies.length>1)&&(!requireEnemy||p.enemies.includes(requireEnemy))));
  assert.ok(row,key+' active normal formation');
  const pattern=row.worldEncounter.formation.patterns.find(p=>p.enemies.includes(id)&&(!requireFriends||p.enemies.length>1)&&(!requireEnemy||p.enemies.includes(requireEnemy)));
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:1701});
  assert.equal(session.run.enemyBossRevision,1);
  session.updateRun(run=>{
    if(old)delete run.enemyBossRevision;
    const route=structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===row.dungeonId));
    const f=route.find(f=>f.floor===row.floor);
    f.worldEncounter.formation={...f.worldEncounter.formation,counts:{[pattern.count]:1},patterns:[structuredClone(pattern)]};
    Object.assign(run,{dungeonId:row.dungeonId,route,floor:row.floor,battleIndex:0,state:'ready'});
    delete run.bounty;delete run.bountyEncounter;delete run.battle;
  });
  startNextBattle(data,session);
  const b=session.run.battle,e=b.enemies.find(e=>e.monsterId===id);
  assert.ok(e,key);
  return {storage,session,id};
}
function act(session,id,round,{skillName=null,before=()=>{}}={}){
  const observed=[];
  session.updateRun((run,g)=>{
    const b=run.battle,e=b.enemies.find(e=>e.monsterId===id),i=b.enemies.indexOf(e);
    e.str=e.mag=1;e.sureHit=true;
    b.round=round;b.turn=null;b.pending=null;
    before(e,b,g);
    if(skillName)e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.name===skillName);
    b.queue=[{side:'enemy',i},...b.allies.map((_,j)=>({side:'ally',i:j}))];
    nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
    assert.ok([e,...g.party].every(m=>Number.isFinite(m.hp)&&Number.isFinite(m.mp)),id);
  });
  return observed;
}
test('全公開候補の自然配置で実際の出発・敵行動と再開を確認、旧版には反映しない',()=>{
  let count=0,extra=0;
  for(const [key,p] of Object.entries(individualPlacements)){
    if(!ready.has(p.id))continue;
    const {storage,session,id}=start(key),b=session.run.battle,e=b.enemies.find(x=>x.monsterId===id);
    assert.equal(e.redesignIndividual,p.id,key);
    const names=act(session,id,1);
    assert.ok(names.length,key);
    const restored=new GameSession({storage}).run.battle.enemies.find(e=>e.monsterId===id);
    assert.equal(restored.redesignIndividual,p.id,key);
    if(individualExtraReleaseReady.has(p.id)){
      assert.equal(restored.redesignIndividualExtra,true,key);
      assert.ok(restored.redesignIndividualExtraState?.opportunity>0,key);
      extra++;
    }
    count++;
  }
  const {session,id}=start('map3_trench_meruk@5',{old:true});
  assert.equal(session.run.battle.enemies.find(e=>e.monsterId===id).redesignIndividual,undefined);
  console.log('individual public authored placements exercised:',count,'extra placement snapshots',extra);
});
test('実エンジンで最高魔攻対象への狙撃を行い、次R・挑発も同じセレクタ',()=>{
  const {session,id}=start('map17_ragnia@12');
  let target;
  act(session,id,2,{skillName:'水鏡の狙撃',before:(_e,b,g)=>{
    target=g.party.map((_,i)=>i).sort((a,c)=>battleStats(data,g,b,c).mag-battleStats(data,g,b,a).mag||a-c)[0];
  }});
  let e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.equal(e.redesignIndividualExtraState.hits['水鏡の狙撃'].target,target);
  const taunter=target===0?1:0;
  act(session,id,4,{before:e=>{e.statuses.taunt={actor:taunter,turns:2};}});
  e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.equal(e.redesignIndividualExtraState.hits['水鏡の狙撃'].target,taunter);
});
test('実エンジンで初手封縛→仲間撃破→拡散一度、被害なしの通常順を区別',()=>{
  const {session,id}=start('map5_null_eyris@7',{requireFriends:true});
  assert.equal(act(session,id,1)[0],'零界封縛');
  assert.notEqual(act(session,id,2)[0],'零界封縛・拡散');
  const names=act(session,id,3,{before:(e,b)=>{
    for(const x of b.enemies)if(x!==e)x.hp=0;
    // The expansion requires unsealed targets; this models a successful
    // intervening player's recovery, not an automatic effect.
    for(const a of b.allies)delete a.statuses.seal;
  }});
  assert.equal(names[0],'零界封縛・拡散');
  assert.notEqual(act(session,id,6)[0],'零界封縛・拡散');
});
test('実エンジンで水牙・岩殻突き・双頭の波の順序を保存から再開',()=>{
  const {session,id,storage}=start('map11_rugmea@10');
  assert.equal(act(session,id,1)[0],'水牙');
  assert.equal(act(new GameSession({storage}),id,2)[0],'岩殻突き');
  assert.equal(act(new GameSession({storage}),id,3)[0],'双頭の波');
  assert.equal(act(new GameSession({storage}),id,4)[0],'水牙');
});
test('S35/S36: 実プレイヤー回避判定から一度の貫通、実命中対象への連携',()=>{
  const {session,id}=start('map16_garek@9',{requireEnemy:'map16_egra'});
  session.updateRun((run,g)=>{
    const b=run.battle,e=b.enemies.find(e=>e.monsterId===id),i=b.enemies.indexOf(e),live=worldDataForRun(data,run);
    b.round=1;e.evasion=.99;
    // A controlled extreme evasion fixture lets the real hit-rate code
    // generate an evasion, without claiming natural hit probabilities.
    for(let seed=1;seed<=40&&!e.redesignIndividualExtraState?.garekReady;seed++){
      b.rng=seed;b.pending=null;b.turn={side:'ally',i:0};
      setPending(b,{type:'attack',target:i},{wordId:'test'});resolvePending(live,g,b,true);
    }
    assert.ok(e.redesignIndividualExtraState?.garekReady,'actual player evasion must prepare penetration');
  });
  assert.equal(act(session,id,2,{skillName:'隙間抜け'})[0],'隙間抜け');
  let e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.equal(e.redesignIndividualExtraState.garekUsed,true);
  const hit=e.redesignIndividualExtraState.hits['隙間抜け'];
  assert.equal(hit.landed,true);
  assert.equal(act(session,'map16_egra',2)[0],'虚ろな波動');
  e=session.run.battle.enemies.find(e=>e.monsterId==='map16_egra');
  assert.equal(e.redesignIndividualExtraState.hits['虚ろな波動'].target,hit.target);
});
test('S14: 実際の状態異常付与失敗を記録して次Rの拡散だけ解禁',()=>{
  const {session,id}=start('map5_seal_shivra@5');
  const names=act(session,id,2,{before:e=>{
    const skill=e.skillProfile.skills.find(s=>s.name==='侵蝕の封印');
    // Force the opening attempt with a zero-rate fixture while leaving
    // other skill definitions present for the following legal decision.
    skill.priority=1;skill.ailments=[{id:'seal',rate:0}];
  }});
  assert.equal(names[0],'侵蝕の封印');
  let e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.deepEqual(e.redesignIndividualExtraState.shivraSeal,{round:2,success:false});
  assert.equal(act(session,id,3)[0],'侵蝕の封印・拡散');
  e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.equal(e.skillUses[e.skillProfile.skills.find(s=>s.name==='侵蝕の封印・拡散').id],1);
});

test('S30: 賞金首の実際の印がある間は別対象、解決後は同Rの攻撃排他',()=>{
  const p=bossPlacements.E109;
  let pair;
  for(let seed=1;seed<=100&&!pair;seed++){
    const storage=new MemoryStorage(),session=new GameSession({storage});
    session.startNew(createNewGame(data,defaultPartySpecs(data)));
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
    session.updateRun(run=>{
      const node=data.worldRoutes.nodes.find(n=>n.id===p.site),floor=p.floors[0];
      Object.assign(run,{dungeonId:p.site,route:structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
      delete run.bountyEncounter;delete run.battle;
      run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
    });
    startNextBattle(data,session);
    chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
    if(session.run.battle.enemies.some(e=>e.monsterId==='map13_nerik'))pair={storage,session};
  }
  assert.ok(pair,'authored bounty formation with companion');
  let {session,storage}=pair,marked;
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E109'),e=b.enemies[i];
    const companion=b.enemies.find(e=>e.monsterId==='map13_nerik');
    assert.equal(companion.redesignIndividual,'S30');
    e.str=e.mag=1;b.round=1;b.turn=null;
    b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    marked=e.redesignBossState.orvasMark?.target;
    assert.ok(Number.isInteger(marked));
  });
  session=new GameSession({storage});
  const id='map13_nerik';
  assert.equal(act(session,id,2,{skillName:'空間斬り'})[0],'空間斬り');
  const e=session.run.battle.enemies.find(e=>e.monsterId===id);
  assert.notEqual(e.redesignIndividualExtraState.hits['空間斬り'].target,marked);
  // An expired mark must restore normal exclusions; the first action was
  // carried out on R2, so check a new round without a valid mark.
  const {session:normal,id:nid}=start('map13_nerik@10');
  assert.equal(act(normal,nid,1,{before:e=>{
    e.skillProfile.skills.find(s=>s.name==='空間斬り').priority=1;
  }})[0],'空間斬り');
  assert.notEqual(act(normal,nid,1,{before:e=>{
    e.skillProfile.skills.find(s=>s.name==='永刻の波').priority=1;
  }})[0],'永刻の波');
});
