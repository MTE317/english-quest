import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {FORMER_SEASONAL_NORMALS} from '../js/season-calendar-retirement.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown,seededRng} from '../js/dungeon.js';
import {makeEncounter,makeWorldBountyOffer,planWorldBounty,floorRow} from '../js/encounter.js';
import {worldDataForRun,worldEntries,currentSeasonId} from '../js/world-journey.js';
import {dropRefreshNamed,dropRefreshRole} from '../js/drop-refresh.js';
import {NAMED_BALANCE} from '../js/named-drop-balance.js';
import {gearDef} from '../js/character.js';
import {rollBattleLoot} from '../js/loot.js';
import {dropRefreshMonsterInfo} from '../js/ui/drop-refresh-catalog.js';
import {calendarOf} from '../js/town.js';

const data=await loadLiveData({legacyBattleFixtures:true}),old=data.previousEnemyRedesignWorld;
const bounties=['wandering_armor','thunderbird'];
const weights=patterns=>patterns.reduce((r,p)=>(r[p.enemies.length]=(r[p.enemies.length]??0)+p.weight,r),{});
const fresh=world=>createNewGame(world,defaultPartySpecs(world));
const rng=seed=>seededRng({rng:seed});

test('既存45地点と氷原・樹海・群島・鏡界・ヴェナ・アーカディアの各6地点とガルゼア・クロノア・アルケミア・グラヴィス・ユグドラ・ネクロディアの各5地点と塩原・ヴァルヘルム・アストレアの各4地点の季節制限・経過日数を除去し、元の敵数分布と通常8体の生息地を維持',()=>{
  assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v4');
  assert.equal(data.worldRoutes.nodes.length,123);
  assert.equal(data.worldRoutes.expeditionDays,undefined);
  const found=new Set();
  for(const n of data.worldRoutes.nodes){
    const prior=old.worldRoutes.nodes.find(x=>x.id===n.id);
    assert.equal(data.dungeons.get(n.id).days,undefined);
    assert.equal(n.seasons,undefined);
    assert.equal(n.warpShardSeasons,undefined);
    assert.ok(n.exits.every(e=>!e.seasons));
    assert.ok(n.habitat.every(h=>h.season==='all'));
    for(const [i,s] of n.sections.entries()){
      const a=weights(s.formation.patterns),b=prior ? weights(prior.sections[i].formation.patterns) : s.formation.counts;
      assert.deepEqual(Object.keys(a),Object.keys(b));
      for(const k of Object.keys(a))assert.ok(Math.abs(a[k]-b[k])<1e-6,n.id);
      assert.ok(s.pool.every(id=>!bounties.includes(id)));
      for(const p of s.formation.patterns){
        assert.deepEqual(p.seasonal_variants,{});
        for(const id of p.enemies){
          assert.ok(!bounties.includes(id));
          if(FORMER_SEASONAL_NORMALS.includes(id))found.add(id);
        }
      }
      for(const f of s.floorNumbers){
        const draw=season=>makeEncounter(data,n.id,f,rng(456),{season}).map(e=>e.monsterId);
        assert.deepEqual(draw('spring'),draw('winter'));
        assert.deepEqual(draw('summer'),draw(undefined));
      }
    }
    for(const b of n.bounties)for(const f of b.floors){
      const offer=season=>makeWorldBountyOffer(data,n.id,floorRow(data,n.id,f),b,season,rng(123));
      assert.deepEqual(offer('spring'),offer('winter'));
      assert.ok(offer(undefined).escortMonsterIds.every(id=>!bounties.includes(id)));
    }
  }
  assert.deepEqual([...found].sort(),[...FORMER_SEASONAL_NORMALS].sort());
  for(const id of FORMER_SEASONAL_NORMALS){
    assert.equal(data.monsters.get(id).role,'normal');
    assert.equal(data.monsterMaterialDrops.drops.get(id).role,'normal');
    assert.equal(data.monsters.get(id).season,'all');
  }
  for(const id of bounties){
    assert.equal(data.monsters.get(id).role,'bounty');
    assert.equal(data.monsterMaterialDrops.drops.get(id).role,'bounty');
    assert.equal(data.balance.enemy_action_counts[id],2);
    assert.equal(data.worldRoutes.nodes.filter(n=>n.bounties.some(b=>b.id===id)).length,1);
  }
});

function win(session){
  session.run.battle.result='win';
  afterBattle(data,session);
  flushPendingLoot(data,session);
}

for(const id of bounties)test(id+'：抽選・遭遇・再読込・逃走・再戦・報酬・帰還',()=>{
  const site=data.worldRoutes.nodes.find(n=>n.bounties.some(b=>b.id===id));
  const storage=new MemoryStorage(),session=new GameSession({storage});
  const g=fresh(data); g.gold=1000000;g.worldJourney.visited.push(site.key);g.worldJourney.seen.push(site.key);
  const stone=data.worldRoutes.stones.find(s=>s.region===(site.region??1)).id;
  if(!g.worldJourney.stones.includes(stone))g.worldJourney.stones.push(stone);
  session.startNew(g);
  assert.ok(worldEntries(data,g,stone).some(n=>n.id===site.id));
  let seed=1;
  for(;seed<100000;seed++){
    if(planWorldBounty(data,g,site,rng(seed))?.id===id)break;
  }
  assert.ok(seed<100000);
  startRun(data,session,{dungeonId:site.id,worldStoneId:stone,stoneId:'00',seed});
  assert.equal(session.run.bounty.id,id);
  assert.equal(session.game.day,undefined);
  assert.equal(session.run.worldSeason,undefined);
  for(let i=0;i<10&&session.run.state==='ready';i++){
    startNextBattle(data,session);
    if(session.run.state==='bounty_choice')break;
    win(session);
  }
  assert.equal(session.run.state,'bounty_choice');
  const offer=session.run.bountyEncounter, instance=offer.instanceId;
  const resumed=new GameSession({storage});
  assert.deepEqual(resumed.run.bountyEncounter,offer);
  chooseWorldBounty(data,resumed,'challenge',instance);
  const first=resumed.run.battle.enemies.find(e=>e.monsterId===id);
  assert.equal(first.actionCount,3);
  assert.equal(dropRefreshRole(data,first),'bounty');
  assert.ok(first.lv>=site.rank*10-2&&first.lv<=site.rank*10);
  assert.equal(first.skillProfile.skills.length,3);
  resumed.run.battle.result='fled';
  afterBattle(data,resumed);
  assert.equal(resumed.run.state,'bounty_choice');
  chooseWorldBounty(data,resumed,'challenge',instance);
  assert.deepEqual(resumed.run.battle.enemies.find(e=>e.monsterId===id),first);
  const before=resumed.game.gold, earned=resumed.run.earned.gold;
  win(resumed);
  const itemId=id==='wandering_armor'?'nd_revenant_armor':'nd_thunderbird_cloak';
  assert.equal(resumed.run.backpack.gear.filter(gear=>gear.id===itemId).length,1);
  assert.equal(resumed.run.bountyEncounter.state,'defeated');
  assert.ok(resumed.run.earned.gold-earned>=site.bounties.find(b=>b.id===id).rewardGold);
  assert.ok(resumed.game.gold>=before);
  assert.throws(()=>chooseWorldBounty(data,resumed,'challenge',instance));
  while(resumed.run.state==='ready'){startNextBattle(data,resumed);win(resumed);}
  assert.equal(resumed.run.state,'cleared');
  returnToTown(data,resumed);
  assert.equal(resumed.run,null);
  const town=new GameSession({storage}).game;
  assert.ok(town.catalog.gear.includes(itemId));
  assert.equal(town.storage.gear.filter(gear=>gear.id===itemId).length,1);
  assert.equal(resumed.game.day,undefined);
});

test('既存セーブは帰還後に日付を除去し、旧遠征は旧版を読み込める',()=>{
  const legacy=fresh(old);
  assert.ok(Number.isInteger(legacy.day));
  legacy.day=121;
  const upgraded=normalizeGame(data,structuredClone(legacy));
  assert.equal(upgraded.day,undefined);
  assert.equal(currentSeasonId(data,upgraded),undefined);
  assert.equal(calendarOf(data,upgraded.day).season,null);
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(legacy);
  startRun(old,s,{dungeonId:'map1_grassland',stoneId:'00',seed:12});
  const resumed=new GameSession({storage});
  assert.equal(worldDataForRun(data,resumed.run).worldRoutes.encounterRevision,'world-enemy-v3');
  assert.ok(resumed.run.worldSeason);
  assert.ok(resumed.game.day>121);
  while(resumed.run.state==='ready'){startNextBattle(data,resumed);if(resumed.run.state==='bounty_choice')chooseWorldBounty(data,resumed,'skip',resumed.run.bountyEncounter.instanceId);win(resumed);}
  returnToTown(data,resumed);
  assert.equal(resumed.game.day,undefined);
  startRun(data,resumed,{dungeonId:'map1_grassland',stoneId:'00',seed:12});
  assert.equal(resumed.run.worldEncounterRevision,'world-enemy-v4');
  assert.equal(resumed.run.worldSeason,undefined);
});

test('全賞金首の本人枠は地点と同じ★で固有レア以上と共通各1点、旧遠征の2体は共通のみ',()=>{
  const game=fresh(data);
  const session=new GameSession({storage:new MemoryStorage()});
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:41});
  const random=rng(20261222);
  for(const site of data.worldRoutes.nodes)for(const {id} of site.bounties){
    const enemy={monsterId:id,bounty:true};
    const draw=ruleSnapshot=>rollBattleLoot(data,game,site.id,1,[enemy],random,{ruleSnapshot}).gear;
    const [named,common,...others]=draw(session.run);
    assert.equal(others.length,0);
    const def=gearDef(data,named);
    assert.ok(def.unique && !gearDef(data,common).unique);
    assert.equal(def.star,site.rank);
    assert.equal(gearDef(data,common).star,site.rank);
    assert.ok(!['common','uncommon'].includes(named.rarity));
    const info=dropRefreshMonsterInfo(data,game,data.monsters.get(id),site.id).rewards[0];
    assert.ok(info.rareMinimum && info.bonusCommon);
    assert.ok(info.named.some(row=>row.id===def.id));
    assert.deepEqual(def.intrinsicEffects,NAMED_BALANCE.get(def.id).fixed);
    assert.equal(named.namedBalanceGeneration,1);
    if(!bounties.includes(id))continue;
    assert.equal(info.named[0].rate,1);
    const [previous]=draw({...session.run,namedDropGeneration:2});
    assert.equal(previous.id,named.id);
    assert.equal(previous.namedBalanceGeneration,undefined);
    assert.deepEqual(gearDef(data,previous).intrinsicEffects,id==='wandering_armor'?{PHYS_CUT:4}:{'ELEM_RES:thunder':15});
    assert.ok(def.excludedCommonIds.every(key=>!Object.hasOwn(named.affixes,key)));
    assert.equal(named.introEquipmentTrial,1);
    assert.deepEqual(dropRefreshNamed(old,id,site.rank),[]);
    for(const namedDropGeneration of [0,1]){
      const gear=draw({...session.run,namedDropGeneration});
      assert.equal(gear.length,1);
      assert.equal(gearDef(data,gear[0]).unique,false);
    }
  }
});
