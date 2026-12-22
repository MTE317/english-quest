import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { worldEntries, worldNode, worldDataForRun, exitChoices } from '../js/world-journey.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot,
  surveyWorldExit, chooseWorldExit, enterWorldFrontier, returnToTown } from '../js/dungeon.js';
import { makeEncounter, planWorldBounty, makeWorldBountyOffer, floorRow } from '../js/encounter.js';
import { publicMonsterReward } from '../js/monster-rewards.js';
import { rollBattleLoot } from '../js/loot.js';
import { gearDef } from '../js/character.js';
import { pinEnemyStatPreview } from '../js/encounter-stat-preview.js';
import { dropRefreshMonsterInfo } from '../js/ui/drop-refresh-catalog.js';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';
import { expeditionBattleScene } from '../js/ui/scenery.js';
import { habitatPrice } from '../js/guild-habitat.js';
import { catalogSites } from '../js/monster-catalog-details.js';

const data = await loadLiveData();
const sites = data.worldRoutes.nodes.filter(n => n.region === 6);
const stone = 'map_stone_6';
const fresh = () => createNewGame(data,defaultPartySpecs(data));
const entry = (game,id=stone) => worldEntries(data,game,id).map(n=>n.key);

function begin(key,seed=48312) {
  const storage = new MemoryStorage();
  const session = new GameSession({storage});
  const game = fresh(), node = worldNode(data,key);
  const worldStoneId = 'map_stone_'+node.region;
  game.gold = 100000;
  game.worldJourney.stones.push(worldStoneId);
  if (key !== '46') game.worldJourney.visited.push(key);
  session.startNew(game);
  startRun(data,session,{worldStoneId,dungeonId:node.id,stoneId:'00',seed});
  return {storage,session};
}
function win(s) {
  s.run.battle.enemies.forEach(e=>{e.hp=0;});
  s.run.battle.result='win';
  afterBattle(data,s);
  flushPendingLoot(data,s);
}
function clear(s) {
  while (s.run.state==='ready') {
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice') chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
    win(s);
  }
  assert.equal(s.run.state,'cleared');
}
function go(s,dir) {
  surveyWorldExit(data,s,dir,s.run.worldVisit);
  return chooseWorldExit(data,s,dir,s.run.worldVisit);
}

test('風鳴りの山道から氷原へ続行し、戦闘再開・分岐・帰還後の実入場ワープを確認',()=>{
  assert.deepEqual(entry(fresh()),[]);
  assert.deepEqual(sites.map(n=>[n.key,n.rank,n.battles]),[['46',4,4],['47',6,5],['48',7,4]]);
  for (const [direction,key] of [['left','48'],['forward','47']]) {
    const {storage,session:s}=begin('11');
    clear(s);
    assert.equal(go(s,'forward').stoneId,stone);
    assert.deepEqual(entry(s.game),['46']);
    enterWorldFrontier(data,s,sites[0].id,s.run.worldVisit);
    clear(s);
    assert.deepEqual(entry(s.game),['46']);
    go(s,direction);
    const node=worldNode(data,key);
    assert.equal(s.run.dungeonId,node.id);
    startNextBattle(data,s);
    const resumed=new GameSession({storage});
    normalizeGame(data,resumed.game,resumed.run);
    assert.deepEqual(resumed.run.battle.enemies,s.run.battle.enemies);
    assert.ok(resumed.run.battle.enemies.every(e=>e.star===node.rank && e.lv>10*(node.rank-1)));
    win(resumed);
    clear(resumed);
    if(key==='47'){
      assert.equal(exitChoices(data,resumed.game,{dungeonId:node.id})[0].open,false);
      assert.equal(go(resumed,'left').stoneId,'map_stone_12');
    }
    returnToTown(data,resumed);
    const saved=new GameSession({storage});
    assert.equal(saved.run,null);
    assert.deepEqual(entry(saved.game),['46',key]);
    assert.equal(saved.game.cleared[node.id],1);
  }
});

test('通常59編成をすべて実抽選し、能力・画像・素材・図鑑・固有装備を照合',()=>{
  const game=fresh(), pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  const seen=new Set(), ids=new Set(), named=new Map();
  for(const n of sites){
    assert.ok(habitatPrice(data,n.id)>0);
    const scene=expeditionBattleScene(n.id);
    assert.equal(scene,n.id.replaceAll('_','-'));
    assert.ok(readFileSync(new URL('../art/'+scene+'.webp',import.meta.url)).length);
    for(const s of n.sections) {
      const {counts,patterns}=s.formation;
      let start=0;
      for(const [count,total] of Object.entries(counts)){
        let offset=0;
        for(const p of patterns.filter(p=>p.count===Number(count))){
          const rolls=[(start+total/2)/100,(offset+p.weight/2)/total];
          const enemies=makeEncounter(live,n.id,s.floorNumbers[0],()=>rolls.shift());
          assert.deepEqual(enemies.map(e=>e.monsterId),p.enemies);
          assert.ok(enemies.every(e=>e.star===n.rank && e.skillProfile.skills.length));
          seen.add(enemies[0].formationId);
          offset+=p.weight;
        }
        assert.equal(offset,total);
        start+=total;
      }
    }
    for(const {id} of n.habitat) {
      const m=data.monsters.get(id);
      assert.ok(m.dungeons.includes(n.id));
      assert.ok(publicMonsterReward(data,m).exp>0);
      const png=readFileSync(new URL(enemySpriteUrl(n.id,id)));
      if(id.startsWith('map6_')){
        ids.add(id);
        const size=m.role==='normal'?48:72;
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size]);
        assert.deepEqual(catalogSites(data,game,m),[]);
        assert.equal(m.skillProfile.skills.reduce((v,a)=>v+a.weight,0),100);
      }
      const info=dropRefreshMonsterInfo(data,game,m,n.id).rewards[0];
      assert.ok(info.materials.some(r=>r.id==='mana_star_'+n.rank));
      assert.ok(info.materials.some(r=>data.essenceDefs.get(r.id)?.essenceStage===Math.ceil(n.rank/2)));
      if(id.startsWith('map6_'))for(const item of info.named)named.set(item.id,item.rate);
    }
  }
  assert.equal(ids.size,13);
  assert.equal(seen.size,59);
  assert.deepEqual(Object.fromEntries(named),{map6_named_valro_fang:1,map6_named_pilra_bow:.05,
    map6_named_gracil_staff:.65,map6_named_elvi_charm:.05,map6_named_ryum_shield:.05});
});

test('氷原の賞金首は指定階でのみ登場し、再読込後も報奨金と固有品を二重取得できない',()=>{
  const node=sites[0], option=node.bounties[0];
  assert.equal(planWorldBounty(data,fresh(),node,()=>.08),null);
  assert.equal(planWorldBounty(data,fresh(),node,()=>.22,{lure:15}).id,option.id);
  for (const floor of [2,4]) {
    const offer=makeWorldBountyOffer(data,node.id,floorRow(data,node.id,floor),option,null,()=>.95);
    assert.equal(offer.escortCount,1);
    assert.ok(floorRow(data,node.id,floor).worldEncounter.pool.includes(offer.escortMonsterIds[0]));
  }
  const game=fresh();
  let seed=1;
  while(seed<10000 && !planWorldBounty(data,game,node,seededRng(seed))) seed++;
  const {session:s,storage}=begin('46',seed);
  assert.ok([2,4].includes(s.run.bounty.floor));
  while(s.run.state==='ready'){
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice')break;
    win(s);
  }
  const resumed=new GameSession({storage});
  const instance=resumed.run.bountyEncounter.instanceId;
  chooseWorldBounty(data,resumed,'challenge',instance);
  const earned=resumed.run.earned.gold;
  win(resumed);
  assert.ok(resumed.run.earned.gold-earned>=12000);
  assert.throws(()=>chooseWorldBounty(data,resumed,'challenge',instance));
  clear(resumed);
  returnToTown(data,resumed);
  assert.equal(new GameSession({storage}).game.storage.gear.filter(g=>g.id==='map6_named_valro_fang').length,1);
});

test('固有5点は実際の戦利品にも公開装備の基礎値・重量・固定効果が付く',()=>{
  const {session:s}=begin('46');
  const config=JSON.parse(readFileSync(new URL('../../data/world_map6.json',import.meta.url)));
  for(const [monsterId,role,template,id,name,fixed] of config.namedItems){
    const node=sites.find(n=>n.habitat.some(h=>h.id===monsterId));
    const enemy={monsterId,bounty:role==='bounty',boss:role==='boss'};
    const loot=rollBattleLoot(data,s.game,node.id,1,[enemy],()=>0,{ruleSnapshot:s.run});
    const item=loot.gear.find(g=>g.id===id);
    assert.equal(item?.introEquipmentTrial,1,id);
    const def=gearDef(data,item), base=data.introEquipmentTrial.rows.get(template);
    assert.equal(def.name,name);
    assert.equal(def.star,node.rank);
    assert.deepEqual(def.introEquipmentDefinition.base,base.base);
    assert.equal(def.introEquipmentDefinition.weight,base.weight);
    assert.deepEqual(def.intrinsicEffects,fixed);
    for(const key of Object.keys(fixed)) assert.ok(!Object.hasOwn(item.affixes,key));
  }
});
