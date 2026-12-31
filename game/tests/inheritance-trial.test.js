import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {JOB_ARENA_TIERS,JOB_ARENA_NAME,inheritanceCanChallenge,arenaGateStatus,settleJobArenaVictory,grantArenaJobs,INHERITANCE_GATE_VERSION,newlyAvailableArenaTiers,pendingArenaUnlockTiers,queueArenaUnlockNotice,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION} from '../js/arena-jobs.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown,surveyWorldExit,chooseWorldExit} from '../js/dungeon.js';
import {recoverTownParty} from '../js/town-recovery.js';
const d=await loadLiveData();
const fresh=()=>createNewGame(d,defaultPartySpecs(d));
const tiers=JOB_ARENA_TIERS;

test('継承の試練は17箇所の公開最終戦に結び付き、冒険ルート上で到達可能',()=>{
  assert.equal(JOB_ARENA_NAME,'継承の試練');
  const world=d.worldRoutes,byKey=new Map([...world.nodes.map(n=>[n.key,n]),...world.stones.map(s=>[s.id,s])]);
  const reachable=new Set([world.startStone]);
  let changed=true;
  while(changed){
    changed=false;
    for(const key of [...reachable]){
      const n=byKey.get(key);if(!n||n.pending)continue;
      for(const e of [...(n.exits??[]),...(n.entries??[]).map(to=>({to}))]){
        if(!e.to||reachable.has(e.to)||!byKey.has(e.to)||byKey.get(e.to).pending||e.flags?.length)continue;
        if(e.clears?.some(id=>!reachable.has(world.nodes.find(x=>x.id===id)?.key??id)))continue;
        reachable.add(e.to);changed=true;
      }
    }
  }
  assert.deepEqual(tiers.map(t=>t.gateSiteId),['map1_well','map2_stoneguard_pass','map2_forest_king_gate','map3_ocean_palace','map1_castle']);
  assert.deepEqual(tiers.map(t=>t.gateSites.map(g=>g.siteId)),[
    ['map1_well','map1_old_road'],
    ['map2_stoneguard_pass','map2_old_catacombs'],
    ['map2_forest_king_gate','map2_windward_trail','map3_coral_shoals'],
    ['map3_ocean_palace','map3_drowned_quarter','map3_moontide_altar','map8_salt_crypt','map9_tidal_canal'],
    ['map1_castle','map4_thundercrest','map4_starfall_spring','map5_abandoned_foundry','map7_wind_glade'],
  ]);
  for(const t of tiers)for(const {siteId,bossId} of t.gateSites){
    const node=world.nodes.find(n=>n.id===siteId);
    assert.equal(node.rank,t.rank);
    assert.equal(node.fixedBattles[node.battles].boss,bossId);
    assert.ok(reachable.has(node.key));
    if(siteId!==t.gateSiteId)assert.equal(d.worldDiscovery.kindByKey[node.key],'main');
  }
});

test('指定ダンジョンの討伐と前階級の両条件、他ボス・観測だけでは解放しない',()=>{
  const g=fresh();
  for(const t of tiers){
    assert.equal(inheritanceCanChallenge(g,t.id),false);
    assert.throws(()=>settleJobArenaVictory(d,g,{challenge:"arena",arenaTier:t.id,jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION,battlesDone:1,battle:null,snapshot:structuredClone(g)}));
    const other=d.worldRoutes.nodes.find(n=>n.rank===t.rank&&!t.gateSites.some(g=>g.siteId===n.id)&&n.fixedBattles?.[n.battles]?.boss);
    if(other)g.cleared[other.id]=1;
  }
  (g.catalog??={}).defeats??={};
  for(const t of tiers)for(const {bossId} of t.gateSites)g.catalog.defeats[bossId]=1;
  assert.ok(tiers.every(t=>!inheritanceCanChallenge(g,t.id)));
  for(const t of [...tiers].reverse())g.cleared[t.gateSites.at(-1).siteId]=1;
  assert.deepEqual(tiers.map(t=>inheritanceCanChallenge(g,t.id)),[true,false,false,false,false]);
  for(const [i,t] of tiers.entries()){
    const before=structuredClone(g);
    assert.ok(inheritanceCanChallenge(g,t.id));
    assert.equal(settleJobArenaVictory(d,g,{challenge:"arena",arenaTier:t.id,jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION,battlesDone:1,battle:null,snapshot:before}).length,i===4?6:9);
    assert.deepEqual(newlyAvailableArenaTiers(g,before).map(t=>t.id),tiers.slice(i+1,i+2).map(t=>t.id));
    assert.deepEqual(grantArenaJobs(d,g,t.id),[]);
  }
});

test('全17地点は各1ヶ所だけで解放、対象外の踏破や異なる★は不可',()=>{
  for(const t of tiers){
    const before=fresh();
    for(const previous of tiers.slice(0,t.rank-1))grantArenaJobs(d,before,previous.id);
    for(const {siteId} of t.gateSites){
      const g=structuredClone(before);
      g.cleared[siteId]=1;
      normalizeGame(d,g); // 追加地点を踏破済みの既存セーブも再周回不要
      assert.equal(arenaGateStatus(g,t.id).bossDefeated,true,siteId);
      assert.equal(inheritanceCanChallenge(g,t.id),true,siteId);
      queueArenaUnlockNotice(d,g,before);
      assert.deepEqual(g.pendingArenaUnlocks,[t.id],siteId);
      const already=structuredClone(g);
      for(const other of t.gateSites)g.cleared[other.siteId]=1;
      delete g.pendingArenaUnlocks;
      queueArenaUnlockNotice(d,g,already);
      assert.equal(g.pendingArenaUnlocks,undefined,siteId);
      assert.equal(settleJobArenaVictory(d,g,{
        challenge:'arena',arenaTier:t.id,jobArenaVersion:JOB_ARENA_VERSION,
        jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION,
        battlesDone:1,battle:null,snapshot:already,
      }).length,t.jobs.length,siteId);
    }
    const g=structuredClone(before);
    for(const n of d.worldRoutes.nodes.filter(n=>!t.gateSites.some(g=>g.siteId===n.id)))g.cleared[n.id]=1;
    assert.equal(inheritanceCanChallenge(g,t.id),false);
    assert.equal(arenaGateStatus(g,t.id).bossDefeated,false);
  }
});

test('現行の制覇・解放済みジョブは維持し、旧転職歴を自動解放しない',()=>{
  const g=fresh(),t=tiers[0];
  g.cleared[t.gateSiteId]=1;grantArenaJobs(d,g,t.id);
  const unrelated=tiers[1].jobs[0];g.party[0].visitedJobs.push(unrelated);
  normalizeGame(d,g);
  assert.ok(!g.unlockedJobs.includes(unrelated));
  assert.ok(inheritanceCanChallenge(g,t.id));assert.ok(t.jobs.every(id=>g.unlockedJobs.includes(id)));
  assert.equal(inheritanceCanChallenge(g,tiers[1].id),false);
  const x=fresh(),r={challenge:'arena',arenaTier:t.id,jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,battlesDone:1,battle:null};
  for(const invalid of [{...r,battlesDone:0},{...r,arenaTier:tiers[1].id},{...r,championArenaVersion:1},{...r,battle:{result:'win'}}])
    assert.throws(()=>settleJobArenaVictory(d,x,invalid));
  assert.throws(()=>settleJobArenaVictory(d,x,{...r,inheritanceGateVersion:INHERITANCE_GATE_VERSION,snapshot:structuredClone(x)}));
  assert.equal(settleJobArenaVictory(d,x,r).length,9);
  assert.ok(inheritanceCanChallenge(x,t.id));
  assert.equal(inheritanceCanChallenge(x,tiers[1].id),false);
});

function clear(s){
  while(s.run.state==='ready'){
    startNextBattle(d,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
    for(const e of s.run.battle.enemies)e.hp=0;
    s.run.battle.result='win';afterBattle(d,s);flushPendingLoot(d,s);
  }
  assert.equal(s.run.state,'cleared');
}
function clearFirstGate(s){
  startRun(d,s,{dungeonId:'map1_grassland',stoneId:'00',seed:48312,quizState:{asked:0}});
  clear(s);
  returnToTown(d,s);
  startRun(d,s,{dungeonId:tiers[0].gateSiteId,stoneId:'00',seed:48312,quizState:{asked:0}});
  assert.equal(s.run.dungeonId,tiers[0].gateSiteId);
  clear(s);
}
test('実遠征の最終戦・帰還精算・保存再読込だけで通知、取り消しや再通知は起きない',()=>{
  const storage=new MemoryStorage();let s=new GameSession({storage});s.startNew(fresh());const t=tiers[0];
  clearFirstGate(s);assert.ok(inheritanceCanChallenge(s.game,t.id));assert.equal(s.game.pendingArenaUnlocks,undefined);
  s.rollbackRun(g=>recoverTownParty(d,g));assert.equal(inheritanceCanChallenge(s.game,t.id),false);
  clearFirstGate(s);s=new GameSession({storage});assert.equal(s.game.pendingArenaUnlocks,undefined);
  const write=storage.setItem.bind(storage);storage.setItem=()=>{throw Error('test storage full');};
  assert.throws(()=>returnToTown(d,s),/保存できなかった/);
  assert.ok(s.run);assert.equal(s.game.pendingArenaUnlocks,undefined);
  storage.setItem=write;
  returnToTown(d,s);s=new GameSession({storage});
  assert.equal(s.run,null);assert.ok(inheritanceCanChallenge(s.game,t.id));
  assert.deepEqual(s.game.pendingArenaUnlocks,[t.id]);
  assert.deepEqual(pendingArenaUnlockTiers(s.game).map(x=>x.id),[t.id]);
  s.transactTown(g=>{delete g.pendingArenaUnlocks;});
  const before=structuredClone(s.game);queueArenaUnlockNotice(d,s.game,before);
  assert.equal(s.game.pendingArenaUnlocks,undefined);
});

test('前階級未制覇の帰還時は通知せず、制覇後なら次の挑戦が可能になる',()=>{
  const g=fresh(),before=structuredClone(g);
  g.cleared[tiers[1].gateSites[1].siteId]=1;
  queueArenaUnlockNotice(d,g,before);assert.equal(g.pendingArenaUnlocks,undefined);
  assert.deepEqual(arenaGateStatus(g,tiers[1].id),{cleared:false,bossDefeated:true,previousCleared:false,available:false});
  g.cleared[tiers[0].gateSiteId]=1;
  const pre=structuredClone(g);
  grantArenaJobs(d,g,tiers[0].id);
  assert.deepEqual(newlyAvailableArenaTiers(g,pre).map(t=>t.id),[tiers[1].id]);
});
