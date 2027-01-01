import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {createBattle,makeEnemy,nextTurn,enemyIntent,setPending,resolvePending} from '../js/battle.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision,enemyTacticsSitesV1,enemyTacticsActionsV1} from '../js/enemy-tactics-rollout.js';

const data=await loadLiveData(), well='map1_well', meadow='map1_grassland', gram='map1_well_keeper';
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
function starting(seed=127) {
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(fresh());
  startRun(data,session,{dungeonId:meadow,stoneId:'00',seed});
  return {session,storage};
}
function putAtWellBoss(session){
  session.updateRun(r=>{
    Object.assign(r,{dungeonId:well,floor:3,battleIndex:0,route:structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===well)),state:'ready'});
    delete r.bounty;
  });
}
function profiles(site){
  const units=enemyTacticsSitesV1[site].map(id=>makeEnemy(data,id));
  applyEnemyTacticsForRun({enemyTacticsRevision:1,dungeonId:site},units);
  return units;
}

test('対象全12体・現行の全通常編成と季節置換、固定戦、賞金首を網羅。変更は対象地点の行動のみ',()=>{
  assert.equal(Object.keys(enemyTacticsActionsV1).length,12);
  for(const [id,allowed] of Object.entries(enemyTacticsSitesV1)){
    const node=data.worldRoutes.nodes.find(n=>n.id===id);
    assert.deepEqual(new Set(allowed),new Set([...node.sections.flatMap(s=>s.pool).filter(id=>!data.monsters.get(id).skillProfile?.strongExpansion),...node.bounties.map(b=>b.id),...Object.values(node.fixedBattles).flatMap(f=>f.enemies)]));
    for(const enemy of profiles(id)){
      const prior=makeEnemy(data,enemy.monsterId);
      const {skillProfile,...rest}=enemy, {skillProfile:old,...before}=prior;
      assert.deepEqual(rest,before);
      assert.equal(skillProfile.skills.reduce((sum,s)=>sum+s.weight,0),100);
      assert.ok(skillProfile.skills.every(s=>(!s.element||data.elements.has(s.element))&&(s.ailments??[]).every(a=>data.statusEffects.has(a.id))));
      for(const run of [{dungeonId:id},{dungeonId:'map2_stoneguard_pass',enemyTacticsRevision:1},{dungeonId:'map1_sunlit_forest',enemyTacticsRevision:1}]){
        applyEnemyTacticsForRun(run,[prior]);
        assert.deepEqual(prior.skillProfile,old);
      }
    }
  }
});
test('新遠征の通常・春冬季節と井戸固定戦だけが更新され、開始済み遠征は保存・再読込後も従来行動',()=>{
  for(const season of ['spring','winter']){
    const {session}=starting();
    session.updateRun(r=>{r.worldSeason=season;delete r.bounty;});
    const normal=startNextBattle(data,session);
    for(const e of normal.enemies)assert.deepEqual(e.skillProfile,profiles(meadow).find(x=>x.monsterId===e.monsterId).skillProfile);
  }
  const {session,storage}=starting(), old=starting().session;
  assert.equal(session.run.enemyTacticsRevision,currentEnemyTacticsRevision);
  putAtWellBoss(session);putAtWellBoss(old);old.updateRun(r=>delete r.enemyTacticsRevision);
  const battle=startNextBattle(data,new GameSession({storage})), previous=startNextBattle(data,old);
  assert.deepEqual(battle.enemies.map(e=>e.monsterId),[gram,'slime','cave_bat']);
  assert.deepEqual(battle.enemies.map(e=>e.maxHp),previous.enemies.map(e=>e.maxHp));
  assert.equal(battle.enemies[0].skillProfile.skills[3].priority,1);
  assert.equal(previous.enemies[0].skillProfile.skills[3].priority,undefined);
  assert.equal(new GameSession({storage}).run.battle.enemies[2].skillProfile.skills.find(s=>s.kind==='heal').maxUses,2);
});
test('草原の賞金首は提示確定時の行動を使い、再抽選しない',()=>{
  const {session,storage}=starting();
  session.updateRun(r=>{
    r.floor=2;
    r.bounty={...data.worldRoutes.nodes.find(n=>n.id===meadow).bounties[0],floor:2,battle:0,optional:true};
  });
  assert.equal(startNextBattle(data,session),null);
  const resumed=new GameSession({storage}), offer=resumed.run.bountyEncounter;
  assert.equal(offer.enemies[0].skillProfile.skills.find(s=>s.kind==='buff').rate,.22);
  const b=chooseWorldBounty(data,resumed,'challenge',offer.instanceId);
  assert.deepEqual(b.enemies[0].skillProfile,offer.enemies[0].skillProfile);
});
function enemyThenAlly(game,b,i=0){
  b.queue=[{side:'enemy',i},{side:'ally',i:0}];
  const used=[];
  nextTurn(data,game,b,{onEnemyAction:(_,name)=>used.push(name)});
  return used;
}
test('グラムの優先全体予告は2巡・HP70%以下、保存再開し解放時にMPを二重消費せず一度のみ',()=>{
  const {session,storage}=starting();putAtWellBoss(session);
  startNextBattle(data,session);const b=session.run.battle;
  const boss=b.enemies[0];b.enemies.slice(1).forEach(e=>e.hp=0);
  boss.hp=Math.floor(boss.maxHp*.7);b.round=2;
  const before=boss.mp;
  assert.deepEqual(enemyThenAlly(session.game,b),['魔力を集めている']);
  assert.equal(boss.mp,before-4);
  assert.equal(boss.skillUses[boss.redesignCharge.skill.id],1);
  assert.ok(b.log.includes(`${boss.name}は魔力を集めている`));
  session.save();
  const resumed=new GameSession({storage}), rb=resumed.run.battle, foe=rb.enemies[0];
  assert.deepEqual(foe.redesignCharge,boss.redesignCharge);
  assert.equal(enemyIntent(data,foe,rb.round).warning,true);
  setPending(rb,{type:'redesignGuard'},{});resolvePending(data,resumed.game,rb,true);
  rb.round=3;rb.queue=[];
  const used=[];nextTurn(data,resumed.game,rb,{onEnemyAction:(_,name)=>used.push(name)});
  assert.ok(used.includes('水脈の奔流'));
  assert.equal(foe.redesignCharge,undefined);
  assert.equal(foe.mp,before-4);
  assert.equal(foe.skillUses[gram+'_torrent'],1);
  assert.equal(foe.skillReadyRound[gram+'_torrent'],5);
});
test('グラムの単体予告はHP割合が最低の1人で固定し、同巡の対象変更で飛び先を変えない',()=>{
  const game=fresh(), boss=profiles(well).find(e=>e.monsterId===gram);
  const strike=boss.skillProfile.skills.find(s=>s.id.endsWith('_strike'));
  boss.skillProfile.skills=[strike];boss.sureHit=true;boss.str=8;
  game.party[2].hp=30;
  const b=createBattle(data,game,{enemies:[boss],seed:75});
  b.round=2;assert.deepEqual(enemyThenAlly(game,b),['力をためている']);
  assert.deepEqual(boss.redesignCharge.targets,[2]);
  assert.ok(b.log.includes(`${boss.name}は力をためている`));
  game.party[3].hp=1;
  const before=game.party.map(m=>m.hp);
  setPending(b,{type:'redesignGuard'},{});resolvePending(data,game,b,true);
  b.round=3;b.queue=[];
  const used=[];nextTurn(data,game,b,{onEnemyAction:(_,name)=>used.push(name)});
  assert.ok(used.includes('井戸底の一撃'));
  assert.deepEqual(game.party.flatMap((m,i)=>m.hp!==before[i]?[i]:[]),[2]);
});
test('護衛と回復、束縛付与を実戦処理で確認。回復は呪い・閾値・回数を守る',()=>{
  const game=fresh(), units=profiles(well);
  const take=(id,kind)=>{const e=units.find(u=>u.monsterId===id);e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.kind===kind);return e;};
  const beetle=take('map1_carabus','cover'), bat=take('cave_bat','heal'), slime=units.find(u=>u.monsterId==='slime'), spider=units.find(u=>u.monsterId==='m01_001');
  const enemies=[beetle,bat,slime,spider];
  spider.skillProfile.skills=spider.skillProfile.skills.filter(s=>s.id.endsWith('_web'));
  spider.skillProfile.skills[0].ailments[0].rate=1;
  spider.sureHit=true;spider.str=5;
  slime.hp=Math.ceil(slime.maxHp*.4);slime.statuses.curse={turns:99};
  const b=createBattle(data,game,{enemies,seed:2});b.round=1;
  assert.deepEqual(enemyThenAlly(game,b,0),['殻かばい']);
  assert.equal(beetle.redesignCover.target,2);
  b.turn=null;
  assert.deepEqual(enemyThenAlly(game,b,1),['待機']);
  delete slime.statuses.curse;b.turn=null;
  assert.deepEqual(enemyThenAlly(game,b,1),['洞鳴きの癒し']);
  assert.equal(slime.hp,Math.ceil(slime.maxHp*.4)+Math.round(slime.maxHp*.2));
  b.turn=null;
  assert.deepEqual(enemyThenAlly(game,b,1),['待機']);
  bat.skillUses={cave_bat_heal:2};slime.hp=2;b.round=5;b.turn=null;
  assert.deepEqual(enemyThenAlly(game,b,1),['待機']);
  b.turn=null;
  assert.deepEqual(enemyThenAlly(game,b,3),['張り糸']);
  assert.ok(b.allies.some(a=>a.statuses.bind));
});
