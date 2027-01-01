import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,installArenaJobs,arenaBossRunAction,grantArenaJobs,settleJobArenaVictory,arenaCleared} from '../js/arena-jobs.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,enemyStatusChance,elementMul,finishBattle,actionOptions,setPending,resolvePending} from '../js/battle.js';
import {redesignChoices,advanceRedesignPhase} from '../js/enemy-actions-v2.js';
import {maxHp} from '../js/character.js';
import {catalogMonsters,monsterUnlocks} from '../js/monster-catalog.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';
import {GameSession} from '../js/save.js';
import {recoverTownParty} from '../js/town-recovery.js';
import {MemoryStorage} from './helpers.js';
import {enableArenaFlee,settleArenaFlee} from '../js/arena-retreat.js';

const data=await loadLiveData();
const config=JSON.parse(readFileSync(new URL('../../data/arena_job_bosses_v2.json',import.meta.url),'utf8'));
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const freshEnemy=t=>makeEnemy(data,t.enemyId,{lv:t.recommendedLevel,boss:true});

test('闘技場v2の5種族・弱点数・全状態異常の有効数と実戦係数が一致する',()=>{
  assert.equal(data.arenaBossVersion,JOB_ARENA_BOSS_VERSION);
  const types=new Set();
  for(const [i,t] of JOB_ARENA_TIERS.entries()){
    const e=freshEnemy(t);const m=data.monsters.get(t.enemyId);
    assert.equal(e.skillProfile.version,2);
    assert.equal(e.lv,t.recommendedLevel);
    assert.equal(m.arenaOnly,true);
    assert.equal(e.types.length,1);types.add(e.types[0]);
    assert.ok(e.weak.length+e.strongWeak.length>=1&&e.weak.length+e.strongWeak.length<=2);
    assert.equal(Object.keys(e.statusAffinity).length,data.statusEffects.size);
    assert.equal(Object.values(e.statusAffinity).filter(x=>x==='〇'||x==='◎'||x==='★').length,[5,4,4,3,3][i]);
    for(const [id] of data.statusEffects){
      // #940でボスの挑発耐性・無効は実戦時だけ解除される。マスターの他異常の相性は引き続き厳密に検証する。
      const allowed=id==='taunt'||e.statusAffinity[id]!=='×';
      assert.equal(enemyStatusChance(data,e,2,id,.5,false)>0,allowed,`${e.monsterId}/${id}: 通常の付与率`);
      assert.equal(enemyStatusChance(data,e,2,id,.5,true)>0,allowed,`${e.monsterId}/${id}: 制御異常の付与率`);
    }
    for(const [id] of data.elements){
      const multiplier=elementMul(data,e,id);
      assert.equal(multiplier>1,e.weak.includes(id)||e.strongWeak.includes(id),'弱点倍率');
      assert.equal(multiplier<1,e.resist.includes(id)||e.immune.includes(id),'耐性倍率');
    }
    assert.ok(!monsterUnlocks(m,0).elements&&!monsterUnlocks(m,0).statuses);
    assert.equal(data.monsters.has('job_trial_'+(i+1)),false);
  }
  assert.equal(types.size,5);
  assert.equal(catalogMonsters(data).filter(m=>m.arenaKind==='jobs').length,5);
});

test('闘技場v2ローダーは不完全な相性・旧プロファイル・重複種族・不正な予告を拒否する',()=>{
  const base=()=>({...data,monsters:new Map([...data.monsters].filter(([,m])=>!m.arenaOnly))});
  const mutations=[
    c=>{delete c.bosses[0].statusAffinity[Object.keys(c.bosses[0].statusAffinity)[0]];},
    c=>{c.bosses[0].weak=[];},
    c=>{c.bosses[1].types=[...c.bosses[0].types];},
    c=>{c.bosses[0].profile.version=1;},
    c=>{c.bosses[0].profile.skills[0].showTarget=true;},
    c=>{c.bosses[0].resist.push(c.bosses[0].weak[0]);},
    c=>{c.bosses[0].profile.skills[0].mp=1;},
  ];
  for(const mutate of mutations){
    const c=structuredClone(config);mutate(c);const d=base();
    assert.throws(()=>installArenaJobs(d,c),/闘技場の/);
    assert.equal([...d.monsters.values()].filter(x=>x.arenaOnly).length,0,'検証失敗時は一部だけ登録しない');
  }
});

test('現行公開では追加対象地点の欠損を拒否し、旧比較の未公開地点のみ許容する',()=>{
  const base=()=>({...data,monsters:new Map([...data.monsters].filter(([,m])=>!m.arenaOnly))});
  const siteId='map8_salt_crypt';
  const missing=d=>({...d,worldRoutes:{...d.worldRoutes,nodes:d.worldRoutes.nodes.filter(n=>n.id!==siteId)}});
  const current=missing(base());
  assert.equal(current.currentBattleOnly,true);
  assert.throws(()=>installArenaJobs(current,config),/map8_salt_crypt/);
  assert.ok([...current.monsters.values()].every(m=>!m.arenaOnly));
  const historical={...missing(base()),currentBattleOnly:false};
  assert.equal(installArenaJobs(historical,config).arenaJobProgression,true);
  const invalid=base();
  invalid.worldRoutes={...invalid.worldRoutes,nodes:invalid.worldRoutes.nodes.filter(n=>n.id!==JOB_ARENA_TIERS[0].gateSiteId)};
  assert.throws(()=>installArenaJobs({...invalid,currentBattleOnly:false},config),/map1_well/);
});

function isolatedAction(t,skill){
  // 固有行動ごとに実際のエンジンで条件を整え、選択と一回の処理を検証。
  // 攻撃力のみ検査用に下げる。勝率シミュレーションは本番値を使用。
  const g=fresh(),e=freshEnemy(t),b=createBattle(data,g,{enemies:[e],seed:71,canFlee:false});
  e.str=1;e.mag=1;
  const w=skill.when??{},thresholds=e.skillProfile.redesignPhaseThresholds??[];
  const phase=w.minPhase??0;
  let pct=phase?thresholds[phase-1]-1:100;
  if(w.selfHpAtMost!=null)pct=Math.min(pct,w.selfHpAtMost-1);
  if(['heal','barrier','buff'].includes(skill.kind)&&w.targetHpAtMost!=null)pct=Math.min(pct,w.targetHpAtMost-1);
  e.hp=Math.max(1,Math.floor(e.maxHp*pct/100));
  b.round=Math.max(w.fromRound??1,2);
  if(w.targetHasAny?.length){
    for(const id of w.targetHasAny)b.allies[0].statuses[id]={turns:3,n:1};
    b.allies[0].redesignStatusClock=Object.fromEntries(w.targetHasAny.map(id=>[id,1]));b.redesignPlayerActions=2;
  }
  if(!skill.basic) e.skillProfile.skills=[e.skillProfile.skills.find(s=>s.basic),{...skill,priority:1}];
  else e.skillProfile.skills=[skill];
  e.redesignPhase=phase;
  const options=redesignChoices(data,g,b,0,g.party.map((_,i)=>i),maxHp);
  assert.ok(options.some(x=>x.skill.id===skill.id),'条件付き行動が候補に出る');
  const beforeHp=e.hp,beforeMp=e.mp,announced=[];
  b.queue=[{side:'enemy',i:0},{side:'ally',i:g.party.length-1}];
  nextTurn(data,g,b,{onEnemyAction:(_,name)=>announced.push(name)});
  if(skill.kind==='charge'){
    assert.equal(e.redesignCharge?.skill.id,skill.id,'ため行動の保存状態');
    assert.ok(announced.length&&!announced.includes(skill.name),'発動前に技名を通知しない');
    assert.equal(e.mp,beforeMp-skill.mp);
    const resumed=structuredClone(b);
    resumed.turn=null;resumed.pending=null;resumed.queue=[];
    resumed.round=resumed.enemies[0].redesignCharge.round;
    const resumedGame=structuredClone(g),release=[];
    nextTurn(data,resumedGame,resumed,{onEnemyAction:(_,name)=>release.push(name)});
    assert.ok(release.includes(skill.name),'再読込したため行動が発動する');
    assert.equal(resumed.enemies[0].redesignCharge,undefined,'ためは重複発動しない');
    const interrupt=Object.keys(e.statusAffinity).find(id=>e.statusAffinity[id]!=='×'&&
      (id==='fear'||(skill.magic?id==='silence':id==='seal')||['stun','sleep','freeze','petrify'].includes(id)));
    assert.ok(interrupt,'有効な中断手段が存在する');
    const cancelled=structuredClone(b);cancelled.turn=null;cancelled.pending=null;cancelled.queue=[];
    cancelled.round=cancelled.enemies[0].redesignCharge.round;
    cancelled.enemies[0].statuses[interrupt]={turns:2,n:1};
    const cancelEvents=[];
    nextTurn(data,structuredClone(g),cancelled,{onEnemyAction:(_,name)=>cancelEvents.push(name)});
    assert.ok(!cancelEvents.includes(skill.name),'有効な状態異常によってためが中断する');
    assert.equal(cancelled.enemies[0].redesignCharge,undefined);
  }else{
    assert.ok(e.lastSkillId===skill.id,'実エンジンで選択された行動');
    assert.equal(e.mp,beforeMp-skill.mp);
    if(skill.kind==='heal')assert.ok(e.hp>beforeHp,'回復が働く');
    if(skill.kind==='buff')assert.ok(e.buffs[skill.stat],'強化が働く');
    if(skill.kind==='barrier')assert.ok(e.buffs.barrier,'防護が働く');
  }
}
test('全ボスの全24行動が条件成立時に実戦エンジンで動作する',()=>{
  let count=0;
  for(const t of JOB_ARENA_TIERS)for(const skill of data.monsters.get(t.enemyId).skillProfile.skills){
    isolatedAction(t,skill);count++;
  }
  assert.equal(count,24);
});

test('旧ボス途中の保存は損失なく戻し、確定済み勝利は旧図鑑で精算して解放を保持する',()=>{
  const t=JOB_ARENA_TIERS[0],storage=new MemoryStorage();let s=new GameSession({storage});s.startNew(fresh());
  const old=structuredClone(s.game);
  const start=()=>{
    s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,arenaTier:t.id,questionPool:['x']});
    const e=freshEnemy(t);e.monsterId='job_trial_'+t.rank;
    s.setBattle(createBattle(data,s.game,{enemies:[e],canFlee:false,seed:1}));
  };
  start();s.game.gold=0;s.game.items={};s.save();
  s=new GameSession({storage});assert.equal(arenaBossRunAction(s.run),'rollback');
  s.rollbackRun(g=>recoverTownParty(data,g));assert.equal(s.game.gold,old.gold);assert.deepEqual(s.game.items,old.items);assert.equal(s.run,null);
  start();s.run.battle.enemies[0].hp=0;s.run.battle.result='win';s.save();
  s=new GameSession({storage});assert.equal(arenaBossRunAction(s.run),'settle-battle');
  s.endBattle((g,r)=>{finishBattle(data,g,r.battle);recordMonsterDefeats(g,r.battle.enemies);});
  s=new GameSession({storage});assert.equal(arenaBossRunAction(s.run),'settle');
  s.leaveDungeon((g,r)=>{settleJobArenaVictory(data,g,r);recoverTownParty(data,g);});
  assert.ok(arenaCleared(s.game,t.id));assert.equal(s.game.catalog.defeats['job_trial_'+t.rank],1);
  assert.equal(s.game.catalog.defeats[t.enemyId],undefined);
  assert.deepEqual(grantArenaJobs(data,s.game,t.id),[]);
  assert.equal(arenaBossRunAction({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION}),'keep');
});

test('段階変化はHPに応じて一方向に進み、回復で巻き戻らない',()=>{
  const t=JOB_ARENA_TIERS.find(t=>data.monsters.get(t.enemyId).skillProfile.redesignPhaseThresholds?.length);
  assert.ok(t);
  const e=freshEnemy(t),thresholds=e.skillProfile.redesignPhaseThresholds;
  assert.equal(advanceRedesignPhase(e),false);
  for(const [i,pct] of thresholds.entries()){
    e.hp=Math.floor(e.maxHp*pct/100);
    assert.equal(advanceRedesignPhase(e),true);
    assert.equal(e.redesignPhase,i+1);
    e.hp=e.maxHp;
    assert.equal(advanceRedesignPhase(e),false);
    assert.equal(e.redesignPhase,i+1);
  }
});


test('旧版キャッシュと現行版の敵マスターを別URLで提供し、検証済みの戦闘設定を保持する',()=>{
  const legacy=readFileSync(new URL('../../data/legacy/arena_job_bosses.json',import.meta.url));
  const archived=readFileSync(new URL('../verification/job-arena/legacy-v1.json',import.meta.url));
  const current=readFileSync(new URL('../../data/arena_job_bosses_v2.json',import.meta.url));
  const results=JSON.parse(readFileSync(new URL('../verification/job-arena/tier-balance.json',import.meta.url),'utf8'));
  assert.deepEqual(legacy,archived);
  assert.equal(JSON.parse(legacy).version,1);
  assert.equal(JSON.parse(current).version,JOB_ARENA_BOSS_VERSION);
  // STEP7 applies the approved STEP5/6 balance to ★1–3 only. Restore
  // precisely those three stats per boss for the historical evidence hash;
  // keep the original 2026 verification evidence rather than relabel it.
  const historical=JSON.parse(current);
  for(const [i,hp,str,mag] of [[0,4785,240,109],[1,12320,779,489],[2,26235,1430,2420]])
    Object.assign(historical.bosses[i].stats,{hp,str,mag});
  assert.equal(createHash('sha256').update(JSON.stringify(historical,null,2)+'\n').digest('hex'),results.dataSha256);
  for(const tier of JOB_ARENA_TIERS){
    const enemy=freshEnemy(tier);
    assert.equal(enemy.actionCount,results.actionCounts[tier.enemyId]);
    const {hp,str}=config.bosses.find(row=>row.id===tier.enemyId).stats;
    assert.equal(enemy.maxHp,hp);
    assert.equal(enemy.str,str);
  }
  // loadLiveData はブラウザと同一のロード処理を実行するため、共有旧URLを誤参照するとここまで読み込めない。
  assert.equal(data.arenaBossVersion,JOB_ARENA_BOSS_VERSION);
  assert.ok(JOB_ARENA_TIERS.every(t=>data.monsters.has(t.enemyId)));
});

test('闘技場で逃亡の実行・失敗・保存再開と無報酬帰還ができる',()=>{
  const t=JOB_ARENA_TIERS[0],storage=new MemoryStorage();
  let s=new GameSession({storage});s.startNew(fresh());
  const before=structuredClone(s.game);
  s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:t.id,questionPool:['x']});
  s.setBattle(createBattle(data,s.game,{enemies:[freshEnemy(t)],canFlee:false,seed:1}));
  s=new GameSession({storage});
  assert.equal(s.run.battle.canFlee,false);
  enableArenaFlee(s.run);
  assert.equal(s.run.battle.canFlee,true);
  assert.equal(actionOptions(data,s.game,s.run.battle,0).flee.reason,'');
  assert.throws(()=>settleArenaFlee(s,g=>recoverTownParty(data,g)),/逃亡が確定/);
  const initial=structuredClone(s.run.battle),game=structuredClone(s.game);
  let escaped=null,failed=false;
  for(let i=1;i<=100&&(!escaped||!failed);i++){
    const b=structuredClone(initial),g=structuredClone(game);
    b.rng=Math.imul(i,2654435761)>>>0;
    b.turn={side:'ally',i:0};
    setPending(b,{type:'flee'},{});
    resolvePending(data,g,b,true);
    if(b.result==='fled')escaped=b;
    if(!b.result)failed=true;
  }
  assert.ok(escaped,'成功すると逃亡結果になる');
  assert.ok(failed,'失敗すると戦闘が継続する');
  s.setBattle(escaped);s.game.gold=0;s.game.items={};s.game.party[0].hp=1;s.save();
  s=new GameSession({storage});
  assert.equal(s.run.battle.result,'fled');
  settleArenaFlee(s,g=>recoverTownParty(data,g));
  s=new GameSession({storage});
  assert.equal(s.run,null);
  assert.equal(s.game.gold,before.gold);
  assert.deepEqual(s.game.items,before.items);
  assert.deepEqual(s.game.unlockedJobs,before.unlockedJobs);
  assert.ok(!arenaCleared(s.game,t.id));
  assert.equal(s.game.catalog?.defeats?.[t.enemyId],before.catalog?.defeats?.[t.enemyId]);
  for(const m of s.game.party)assert.equal(m.hp,maxHp(data,m));
  const unrelated={battle:{canFlee:false}};
  enableArenaFlee(unrelated);
  assert.equal(unrelated.battle.canFlee,false);
});
