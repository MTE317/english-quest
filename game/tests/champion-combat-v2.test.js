import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,CHAMPION_COMBAT_VERSION,installChampionArena,arenaRunAction,settleChampionVictory} from '../js/arena-champions.js';
import {JOB_ARENA_VERSION,JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,finishBattle,enemyStatusChance,battleStats,collectBattleHits} from '../js/battle.js';
import {redesignChoices,advanceRedesignPhase} from '../js/enemy-actions-v2.js';
import {maxHp} from '../js/character.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {pinEnemyActionCounts} from '../js/enemy-action-order.js';
import {observedMonsterActions} from '../js/monster-knowledge.js';
const master=name=>JSON.parse(readFileSync(new URL('../../data/'+name,import.meta.url),'utf8'));
const v1=master('arena_champions_v1.json'),v2=master('arena_champions_v2.json'),jobs=master('arena_job_bosses_v2.json');
const data=await loadLiveData({adventureStonesV3:false});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const skillBy=(e,key)=>e.skillProfile.skills.find(s=>s.id===e.monsterId+'_'+key);
function encounter(rank){
  const t=CHAMPION_TIERS[rank-1],g=fresh(),e=makeEnemy(data,t.enemyId,{boss:true,lv:t.recommendedLevel});
  const b=createBattle(data,g,{enemies:[e],seed:71,canFlee:false});
  return {g,e,b,t};
}
const all=g=>g.party.map((_,i)=>i);
const options=({g,b})=>redesignChoices(data,g,b,0,all(g),maxHp);
const option=(x,key)=>options(x).find(o=>o.skill.id===x.e.monsterId+'_'+key);
const hp=(unit,pct)=>{unit.hp=Math.max(1,Math.floor(unit.maxHp*pct/100));};

test('覇者の新世代は12階級・報酬・図鑑ID・既存ジョブ試練を維持する',()=>{
  assert.equal(data.championCombatVersion,CHAMPION_COMBAT_VERSION);
  assert.equal(data.championArenaVersion,CHAMPION_ARENA_VERSION);
  assert.equal(v1.version,1);assert.equal(v2.version,2);assert.equal(v2.bosses.length,12);
  const signatures=new Set();
  for(const [i,b] of v2.bosses.entries()){
    const old=v1.bosses[i];
    for(const k of ['id','name','types','attackElement','weak','resist','strongWeak','immune','reward','actionCount'])
      assert.ok(JSON.stringify(b[k])===JSON.stringify(old[k]),'継続コンテンツ属性は不変');
    assert.ok(JSON.stringify(b.profile)!==JSON.stringify(old.profile),'各階級に戦闘の変更がある');
    const signature=b.profile.skills.map(({kind,when,selector,targets,effect})=>({kind,when,selector,targets,effect}));
    signatures.add(JSON.stringify(signature));
  }
  assert.equal(signatures.size,12);
  for(const [i,t] of JOB_ARENA_TIERS.entries()){
    const m=data.monsters.get(t.enemyId);
    assert.ok(JSON.stringify(m.skillProfile)===JSON.stringify(jobs.bosses[i].profile),'継承の試練戦闘データは不変');
    assert.ok(JSON.stringify(m.fixedStats)===JSON.stringify(jobs.bosses[i].stats));
  }
});

test('新規条件と行動選択は不正なデータを全件登録前に拒否する',()=>{
  for(const mutate of [
    c=>c.version=1,
    c=>c.bosses[0].profile.skills[1].selector='unknown',
    c=>c.bosses[1].profile.skills[1].when.targetLacks='unknown',
    c=>c.bosses[10].profile.redesignPhaseThresholds.reverse(),
  ]){
    const c=structuredClone(v2);mutate(c);
    const d={...data,monsters:new Map([...data.monsters].filter(([,m])=>m.arenaKind!=='champion')),balance:{...data.balance}};
    const before=d.monsters.size;
    assert.throws(()=>installChampionArena(d,c));assert.equal(d.monsters.size,before);
  }
});

test('専用行動すべてが実際の戦闘エンジンで成立し、保存後に予告を解決できる',()=>{
  let total=0;
  for(const tier of CHAMPION_TIERS){
    for(const skill of data.monsters.get(tier.enemyId).skillProfile.skills){
      const x=encounter(tier.rank),{g,e,b}=x;
      // 行動の作動だけを独立に検証する。強さの検証には本番の能力値を使う。
      e.str=1;e.mag=1;
      const w=skill.when??{},thresholds=e.skillProfile.redesignPhaseThresholds??[],phase=w.minPhase??0;
      e.redesignPhase=phase;
      let pct=phase?thresholds[phase-1]-1:100;
      if(w.selfHpAtMost!=null)pct=Math.min(pct,w.selfHpAtMost-1);
      if(skill.kind==='heal')pct=Math.min(pct,(w.targetHpAtMost??55)-1);
      hp(e,pct);b.round=Math.max(w.fromRound??1,2);
      if(w.targetHpAtMost!=null&&['attack','charge'].includes(skill.kind))
        g.party[0].hp=Math.max(1,Math.floor(maxHp(data,g.party[0])*(w.targetHpAtMost-1)/100));
      if(w.targetHasAny?.length){
        for(const id of w.targetHasAny)b.allies[0].statuses[id]={turns:3,n:1};
        b.allies[0].redesignStatusClock=Object.fromEntries(w.targetHasAny.map(id=>[id,1]));b.redesignPlayerActions=2;
      }
      e.skillProfile.skills=skill.basic?[skill]:[e.skillProfile.skills.find(s=>s.basic),{...skill,priority:1}];
      assert.ok(options(x).some(o=>o.skill.id===skill.id),'行動条件成立');
      const beforeHp=e.hp,beforeMp=e.mp,announced=[];
      b.queue=[{side:'enemy',i:0},{side:'ally',i:g.party.length-1}];
      nextTurn(data,g,b,{onEnemyAction:(_,name)=>announced.push(name)});
      if(skill.kind==='charge'){
        assert.ok(e.redesignCharge?.skill.id===skill.id);
        assert.ok(announced.length>0&&!announced.includes(skill.name));
        const resumed=structuredClone(b);resumed.turn=null;resumed.pending=null;resumed.queue=[];
        resumed.round=resumed.enemies[0].redesignCharge.round;
        const release=[];nextTurn(data,structuredClone(g),resumed,{onEnemyAction:(_,name)=>release.push(name)});
        assert.ok(release.includes(skill.name));assert.equal(resumed.enemies[0].redesignCharge,undefined);
        const interrupt=Object.keys(e.statusAffinity).find(id=>e.statusAffinity[id]!=='×'&&
          (id==='fear'||(skill.magic?id==='silence':id==='seal')||['stun','sleep','freeze'].includes(id)));
        if(interrupt){
          const cancelled=structuredClone(b);cancelled.turn=null;cancelled.pending=null;cancelled.queue=[];
          cancelled.round=cancelled.enemies[0].redesignCharge.round;
          cancelled.enemies[0].statuses[interrupt]={turns:2,n:1};
          const events=[];nextTurn(data,structuredClone(g),cancelled,{onEnemyAction:(_,name)=>events.push(name)});
          assert.ok(!events.includes(skill.name));assert.equal(cancelled.enemies[0].redesignCharge,undefined);
        }
      }else{
        assert.ok(e.lastSkillId===skill.id,'実戦行動が選択された');
        if(skill.kind==='heal')assert.ok(e.hp>beforeHp);
        if(skill.kind==='buff')assert.ok(e.buffs[skill.stat]);
        if(skill.kind==='barrier')assert.ok(e.buffs.barrier);
      }
      assert.equal(e.mp,beforeMp-skill.mp);total++;
    }
  }
  assert.equal(total,v2.bosses.reduce((n,b)=>n+b.profile.skills.length,0));
});

test('条件によって対象・行動可能性が実際に変更され、対処すると候補から外れる',()=>{
  for(const [rank,key] of [[2,'spread'],[9,'drain']]){
    const x=encounter(rank),id=skillBy(x.e,key).when.targetLacks;
    assert.equal(option(x,key).targets.length,6);
    x.b.allies.forEach(a=>a.statuses[id]={turns:3});
    assert.ok(!option(x,key));
    delete x.b.allies[3].statuses[id];
    assert.deepEqual(option(x,key).targets,[3]);
  }
  {
    const x=encounter(3),s=skillBy(x.e,'follow'),id=s.when.targetHasAny[0];
    x.b.allies[0].statuses[id]={turns:3};x.b.allies[0].redesignStatusClock={[id]:1};x.b.redesignPlayerActions=1;
    assert.ok(!option(x,'follow'));
    x.b.redesignPlayerActions=2;assert.deepEqual(option(x,'follow').targets,[0]);
    delete x.b.allies[0].statuses[id];assert.ok(!option(x,'follow'));
  }
  {
    const x=encounter(4);x.b.round=3;assert.ok(option(x,'stance')&&option(x,'quick'));
    for(const k of ['stance','quick']){x.e.buffs[skillBy(x.e,k).stat]=[.2,2];assert.ok(!option(x,k));}
  }
  {
    const x=encounter(5);assert.ok(option(x,'shield'));
    x.e.buffs.barrier=[20,2];assert.ok(!option(x,'shield'));
    delete x.e.buffs.barrier;assert.ok(option(x,'shield'));
  }
  {
    const x=encounter(6),s=skillBy(x.e,'charge');x.b.round=s.when.fromRound;
    assert.ok(option(x,'charge'));
    const id=s.magic?'silence':'seal';assert.ok(enemyStatusChance(data,x.e,2,id,.5,true)>0);
    x.e.statuses[id]={turns:2};assert.ok(!option(x,'charge'));
  }
  {
    const x=encounter(7);assert.ok(!option(x,'execute'));
    x.g.party[2].hp=Math.max(1,Math.floor(maxHp(data,x.g.party[2])*.2));
    assert.deepEqual(option(x,'execute').targets,[2]);
    x.g.party[2].hp=maxHp(data,x.g.party[2]);assert.ok(!option(x,'execute'));
  }
  {
    const x=encounter(8);hp(x.e,48);assert.ok(option(x,'heal'));
    x.e.statuses.curse={turns:3};assert.ok(!option(x,'heal'));
    delete x.e.statuses.curse;assert.ok(option(x,'heal'));
  }
  {
    const x=encounter(10),tempo=skillBy(x.e,'tempo'),late=skillBy(x.e,'deadline');
    x.b.round=tempo.when.fromRound-1;assert.ok(!option(x,'tempo')&&!option(x,'deadline'));
    x.b.round=tempo.when.fromRound;assert.ok(option(x,'tempo')&&!option(x,'deadline'));
    x.e.skillUses={[tempo.id]:tempo.maxUses};x.b.round=late.when.fromRound;
    assert.ok(!option(x,'tempo')&&option(x,'deadline'));
  }
  for(const [rank,keys] of [[11,['physical','magic','final']],[12,['trial1','trial2','end']]]){
    const x=encounter(rank);assert.ok(option(x,keys[0])&&!option(x,keys[1]));
    for(const [i,p] of x.e.skillProfile.redesignPhaseThresholds.entries()){
      hp(x.e,p-1);assert.ok(advanceRedesignPhase(x.e));assert.ok(option(x,keys[i+1])&&!option(x,keys[i]));
    }
    hp(x.e,100);assert.equal(advanceRedesignPhase(x.e),false);assert.ok(option(x,keys[2]));
  }
});

test('条件付き対象選択は実際の攻撃とプレイヤーの防御判断に反映される',()=>{
  function target(x,key){
    const s=skillBy(x.e,key);x.e.str=1;x.e.mag=1;x.e.sureHit=true;
    x.e.skillProfile.skills=[x.e.skillProfile.skills.find(a=>a.basic),{...s,priority:1}];
    x.b.queue=[{side:'enemy',i:0},{side:'ally',i:5}];
    const hits=collectBattleHits(x.b,()=>nextTurn(data,x.g,x.b));
    return hits.find(hit=>hit.target.side==='ally')?.target.i;
  }
  {
    const x=encounter(1);
    const score=i=>{const st=battleStats(data,x.g,x.b,i);return Math.max(st.str,st.mag);};
    const strongest=all(x.g).sort((a,b)=>score(b)-score(a)||a-b)[0];
    assert.equal(target(x,'focus'),strongest);
    const y=encounter(1),guard=all(y.g).find(i=>i!==strongest);
    y.e.statuses.taunt={actor:guard,turns:2};
    assert.equal(target(y,'focus'),guard);
  }
  {
    const x=encounter(7);
    x.g.party[4].hp=Math.max(1,Math.floor(maxHp(data,x.g.party[4])*.3));
    assert.equal(target(x,'execute'),4);
  }
  {
    const x=encounter(12);
    x.g.party.forEach((m,i)=>{if(i!==5)m.hp=Math.max(1,Math.floor(maxHp(data,m)*.5));});
    assert.equal(target(x,'trial1'),5);
  }
});

test('新規ボスの行動は戦闘中の実観測まで図鑑に開示されない',()=>{
  const x=encounter(6),{g,e,b}=x;const skill=skillBy(e,'charge');
  assert.equal(observedMonsterActions(g,e).length,0);
  e.str=1;e.mag=1;b.round=skill.when.fromRound;
  b.queue=[{side:'enemy',i:0},{side:'ally',i:5}];
  nextTurn(data,g,b);
  assert.ok(e.redesignCharge);
  assert.ok(!observedMonsterActions(g,e).some(a=>a.name===skill.name));
  b.turn=null;b.pending=null;b.queue=[];b.round=e.redesignCharge.round;
  const observed=[];nextTurn(data,g,b,{onEnemyAction:(_,name)=>observed.push(name)});
  assert.ok(observedMonsterActions(g,e).some(a=>a.name===skill.name));
  assert.ok(observedMonsterActions(g,e).every(a=>observed.includes(a.name)),'実発動された行動のみ開示する');
});

test('保存済み戦闘・確定済み勝利権利と新方式の報酬を保持する',()=>{
  const g=fresh(),tier=CHAMPION_TIERS[0],storage=new MemoryStorage();
  g.cleared[data.worldRoutes.nodes.find(n=>!n.pending&&n.rank===tier.rank&&n.fixedBattles?.[n.battles]?.boss).id]=1;
  let s=new GameSession({storage});s.startNew(g);
  s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,championArenaVersion:CHAMPION_ARENA_VERSION,arenaTier:tier.id,questionPool:['x']},r=>pinEnemyActionCounts(data,r));
  const oldRow=v1.bosses[0],oldData={...data,monsters:new Map(data.monsters)};
  oldData.monsters.set(tier.enemyId,{...data.monsters.get(tier.enemyId),fixedStats:{...oldRow.stats},
    statusAffinity:{...oldRow.statusAffinity},skillProfile:structuredClone(oldRow.profile)});
  const e=makeEnemy(oldData,tier.enemyId,{boss:true,lv:tier.recommendedLevel});
  s.setBattle(createBattle(oldData,s.game,{enemies:[e],seed:1,canFlee:true}));
  const snapshot=structuredClone(s.run.battle.enemies[0]);s=new GameSession({storage});
  assert.equal(arenaRunAction(s.run),'keep');
  assert.ok(JSON.stringify(s.run.battle.enemies[0])===JSON.stringify(snapshot));
  s.run.battle.enemies[0].hp=0;s.run.battle.result='win';s.save();
  s.endBattle((game,run)=>finishBattle(data,game,run.battle));
  const reward=settleChampionVictory(data,s);
  assert.deepEqual(reward,{...v1.bosses[0].reward,materials:{star_luck_crystal_1:3}});assert.equal(s.run,null);
  assert.equal(s.game.championArenaClears[tier.id],1);
});
