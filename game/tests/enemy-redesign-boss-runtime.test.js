import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {settleEnemySpecials,specialOnHpLoss} from '../js/enemy-redesign-special.js';
import {bossReleaseReady} from '../js/enemy-redesign-bosses.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';

const data=await loadPublicGameData();
function start(id,{old=false}={}){
  const p=bossPlacements[id],storage=new MemoryStorage(),session=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  session.startNew(game);startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  assert.equal(session.run.enemyBossRevision,1);
  session.updateRun(run=>{
    if(old)delete run.enemyBossRevision;
    const node=data.worldRoutes.nodes.find(n=>n.id===p.site);
    const floor=p.floors[0];
    Object.assign(run,{dungeonId:p.site,route:structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
    delete run.bounty;delete run.bountyEncounter;delete run.battle;
    if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
  });
  const b=startNextBattle(data,session);
  if(p.bounty){
    assert.equal(b,null);
    assert.equal(session.run.state,'bounty_choice');
    chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
  }
  return {storage,session};
}

test('公開候補の全配置が通常の出発/固定戦/賞金首導線から開始でき、初R実行と再開を保持',()=>{
  for(const id of bossReleaseReady){
    const {storage,session}=start(id),p=bossPlacements[id],battle=session.run.battle;
    for(const monsterId of p.actors)assert.ok(battle.enemies.some(e=>e.monsterId===monsterId&&e.redesignBossPlacement===id),id);
    session.updateRun((run,g)=>{
      const b=run.battle,e=b.enemies.find(e=>e.redesignBossPlacement===id),i=b.enemies.indexOf(e);
      // Reduce attack only in a test battle so every normal opportunity is
      // observable without the high-star encounter wiping an initial party.
      e.str=e.mag=1;b.round=1;b.turn=null;
      b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
      const observed=[];
      nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
      assert.ok(observed.length>0,id);
      assert.ok(observed.length<=e.actionCount,id);
      if(['E001','E003'].includes(id))assert.deepEqual(observed,['角で突く','身構え','鋭角突き'],id);
      assert.ok(e.redesignBossState?.records,id);
    });
    const resumed=new GameSession({storage}),e=resumed.run.battle.enemies.find(e=>e.redesignBossPlacement===id);
    assert.ok(e?.redesignBossState?.records,id);
  }
});

test('未公開配置や出発済み旧版は新AIを適用せず、賞金首スナップショットも同じ版を維持',()=>{
  for(const id of ['E001','E003']){
    const {session}=start(id,{old:true});
    assert.ok(session.run.battle.enemies.every(e=>!e.redesignBossPlacement),id);
  }
  const remaining=Object.keys(bossPlacements).find(id=>!bossReleaseReady.has(id));
  const {session}=start(remaining);
  assert.ok(session.run.battle.enemies.every(e=>!e.redesignBossPlacement),remaining);
});

test('E109実行経路: 双刃の対象記録と翌R予告を保存できる',()=>{
  const {storage,session}=start('E109');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E109'),e=b.enemies[i];
    e.str=e.mag=1;b.round=1;b.turn=null;
    b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignBossState.orvasMark?.phase,'marked');
    const target=e.redesignBossState.orvasMark.target;
    b.round=2;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignBossState.orvasMark?.phase,'charging');
    assert.equal(e.redesignBossState.orvasMark.announcedTargets[0],target);
  });
  const resumed=new GameSession({storage}),e=resumed.run.battle.enemies.find(e=>e.redesignBossPlacement==='E109');
  assert.equal(e.redesignBossState.orvasMark.phase,'charging');
});

test('特殊機構12配置の実戦版: 既存枠で後段技能を選択、旧技を使わない',()=>{
  const cases={
    E086:['鏡膜打ち'],E072:['双槍','皇槍'],E067:['氷冠の急襲','氷冠鳥の嘴撃'],
    E112:['天光の咆哮','光竜の息吹'],E103:['竜巻の牙','風の息吹'],
    E120:['灼熱の羽音','炉殻突進'],E130:['凍土の爪','霜王の牙'],
    E132:['創生の根','根の鞭'],E137:['終焉の刻','虚無の剣'],
    E145:['無涯の星蝕','白竜の息'],E087:[],E073:[],
  };
  for(const [id,expected] of Object.entries(cases)){
    const {session}=start(id);
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
      assert.ok(e.redesignSpecial,id);
      e.str=e.mag=1;b.round=2;b.turn=null;b.queue=[];
      if(e.redesignSpecial.kind==='gauge'){
        e.hp=0;assert.equal(specialOnHpLoss(b,i,{actionId:100}).transition,true,id);
      }else{
        e.hp=Math.floor(e.maxHp*.35);settleEnemySpecials(b);
      }
      b.round=3;
      if(!expected.length){
        const children=b.enemies.flatMap((u,i)=>u.redesignDerived==='split'?[i]:[]);
        assert.equal(children.length,2,id);
        b.queue=[...children.map(i=>({side:'enemy',i})),{side:'ally',i:0}];
        const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
        assert.equal(observed.length,2,id);
      }else{
        assert.equal(e.redesignSpecial.phase,2,id);
        b.queue=[{side:'enemy',i},{side:'ally',i:0}];
        const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
        if(e.redesignCharge?.skill?.name)observed.splice(0,1,e.redesignCharge.skill.name);
        assert.ok(observed.some(n=>expected.some(x=>n.includes(x))),id+':'+observed.join(','));
        assert.ok(observed.every(n=>expected.some(x=>n.includes(x))),id+':'+observed.join(','));
      }
    });
  }
});
