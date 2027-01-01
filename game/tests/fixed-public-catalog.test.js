import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty} from '../js/dungeon.js';
import {legacyFixedSiteForNode,fixedVictoryEquipmentDescriptors} from '../js/fixed-equipment-acquisition.js';
import {focusSubtype,matchesDropFocus} from '../js/fixed-equipment-focus.js';
import {fixedDropDistribution,FIXED_ARMOR_PART_MULTIPLIER,FIXED_CATEGORY_MULTIPLIERS,
  FIXED_PRECISE_MULTIPLIERS} from '../js/fixed-equipment-drops.js';
import {sellGear} from '../js/town.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {catalogSites} from '../js/monster-catalog-details.js';
import {buyGuildHabitat} from '../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../js/guild-habitat-rewards.js';
import {recordStoredMaterials} from '../js/temple.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {revealedUniqueMaterialSites} from '../js/ui/magic-material-disclosure.js';
import {materialCatalogRows} from '../js/ui/material-catalog-view.js';

const data=await loadPublicGameData();
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
function sessionFor(game) {
  const storage=new MemoryStorage();
  const session=new GameSession({storage});
  assert.ok(session.startNew(game));
  normalizeSessionGame(data,session);
  function reload() {
    const restored=new GameSession({storage});
    assert.equal(restored.loadStatus,'ok');
    normalizeSessionGame(data,restored);
    return restored;
  }
  return {session,reload};
}

test('固有素材は実際の遭遇地点と購入済みの発見地点を併記し、遭遇履歴には混ぜない',()=>{
  const multi=MAGIC_STONE_UNIQUE_MATERIALS.filter(row=>row.sites.length>1);
  // STEP5 removes the two shared Volk habitats, leaving only its original placement.
  assert.equal(multi.length,45);
  const volk=MAGIC_STONE_UNIQUE_MATERIALS.find(row=>row.enemyId==='map4_melt_volk');
  assert.equal(volk.sites.length,1);
  assert.deepEqual(volk.sites,nodes.filter(n=>n.habitat?.some(h=>h.id===volk.enemyId)).map(n=>n.id));
  for(const {id,enemyId,sites} of multi) {
    const game=fresh(), [observed,...others]=sites;
    game.worldJourney.seen=nodes.map(n=>n.key);
    game.gold=100000000;
    game.catalog={monsters:[enemyId],defeats:{[enemyId]:5},encounterSites:{[enemyId]:{[observed]:[1]}}};
    const sources=()=>revealedUniqueMaterialSites(data,game,id);
    assert.deepEqual(sources().map(s=>s.id),[observed]);
    for(const site of others)assert.ok(buyGuildHabitat(data,game,site));
    assert.deepEqual(sources().map(s=>s.id).sort(),[...sites].sort(),id);
    assert.deepEqual(sources().filter(s=>s.observed).map(s=>s.id),[observed]);
    assert.deepEqual(catalogSites(data,game,data.monsters.get(enemyId)).map(s=>s.id),[observed]);
    const row=materialCatalogRows(data,game).find(r=>r.id===id);
    assert.deepEqual(row.sources.map(s=>s.siteId).sort(),[...sites].sort());
    assert.equal(row.collected,false);
    game.catalog.defeats[enemyId]=0;
    assert.deepEqual(sources(),[]);
  }
});

test('触媒も購入済み地点を含め、未発見・未購入・ドロップ未解禁の情報は出さない',()=>{
  const game=fresh();
  const [first,second]=nodes.filter(n=>n.habitat?.some(h=>h.id==='slime'));
  game.worldJourney.seen=nodes.map(n=>n.key);
  game.catalog={monsters:['slime'],defeats:{slime:5},encounterSites:{slime:{[first.id]:[1]}}};
  const sites=()=>materialCatalogRows(data,game).find(r=>r.id==='ms_catalyst_blade')?.sources.map(s=>s.siteId).sort();
  assert.deepEqual(sites(),[first.id]);
  game.habitatPurchases=[second.id];
  assert.deepEqual(sites(),[first.id,second.id].sort());
  game.worldJourney.seen=[first.key];
  assert.deepEqual(sites(),[first.id]);
  game.catalog.defeats.slime=4;
  assert.equal(sites(),undefined);
});

function win(session) {
  const battle=session.run.battle;
  for(const enemy of battle.enemies)enemy.hp=0;
  battle.result='win';
  afterBattle(data,session);
  flushPendingLoot(data,session);
}

test('戦闘時間切れでも遭遇階・希少種の遭遇と逃走を保存し、未帰還の装備を登録しない',()=>{
  const game=fresh(), node=nodes.find(n=>n.id==='map1_well');
  game.worldJourney.seen.push(node.key);
  const {session,reload}=sessionFor(game);
  startRun(data,session,{dungeonId:node.id,seed:42});
  session.updateRun(run=>{run.rareRng=1972;run.fixedEquipmentRng=1982;});
  startNextBattle(data,session);
  const rare=session.run.battle.enemies.find(e=>e.rare);
  assert.ok(rare);
  rare.fled=true;
  win(session);
  assert.ok(session.run.backpack.gear.length);
  startNextBattle(data,session);
  const history=structuredClone(session.game.catalog.encounterSites);
  assert.ok(history[rare.monsterId][node.id].includes(1));
  session.run.battle.result='lose';
  assert.equal(afterBattle(data,session).wiped,false);
  const town=reload().game;
  assert.deepEqual(town.catalog.encounterSites,history);
  assert.equal(town.catalog.rareEncounters[rare.monsterId],1);
  assert.equal(town.catalog.rareEscapes[rare.monsterId],1);
  assert.deepEqual(town.catalog.gear,game.catalog.gear);
  assert.deepEqual(town.storage.gear,game.storage.gear);
});

test('踏破前後の再開・帰還・売却を通じて確定した装備と素材だけを図鑑に残す',()=>{
  const game=fresh(), {session,reload}=sessionFor(game);
  const equipmentFocus={mode:'precise',category:'armor',subtype:'light',slot:'arm'};
  startRun(data,session,{dungeonId:'map1_grassland',seed:42,equipmentFocus});
  session.updateRun(run=>{run.fixedEquipmentRng=1982;}); // first roll .0042 succeeds at 20%; upper-star item is new to catalog
  const active=reload();
  assert.equal(active.run.equipmentFocus,undefined);
  assert.equal(active.run.fixedEquipmentDropSite.focus,undefined);
  for(let i=0;i<25&&active.run.state!=='cleared';i++) {
    startNextBattle(data,active);
    if(active.run.state==='bounty_choice')chooseWorldBounty(data,active,'skip',active.run.bountyEncounter.instanceId);
    win(active);
  }
  const cleared=reload();
  assert.equal(cleared.run.state,'cleared');
  const {gear,materials}=cleared.run.backpack;
  assert.ok(gear.some(g=>!game.catalog.gear.includes(g.id)));
  assert.ok(Object.keys(materials).length);
  assert.deepEqual(cleared.game.catalog.gear,game.catalog.gear);
  returnToTown(data,cleared);
  assert.throws(()=>returnToTown(data,cleared),/遠征中ではありません/);
  const town=reload();
  const known=[...new Set([...game.catalog.gear,...gear.map(g=>g.id)])];
  assert.deepEqual(town.game.catalog.gear,known);
  for(const [id,count] of Object.entries(materials)) {
    assert.equal(town.game.storage.materials[id],(game.storage.materials[id]??0)+count);
    assert.equal(town.game.discoveredMaterials[id],true);
  }
  town.transactTown(g=>{for(const item of gear)sellGear(data,g,item.uid);});
  const sold=reload();
  assert.deepEqual(sold.game.storage.gear,game.storage.gear);
  assert.deepEqual(sold.game.catalog.gear,known);
  assert.throws(()=>sold.transactTown(g=>sellGear(data,g,gear[0].uid)),/所持品にない/);
});

test('全地域の調査報酬は表示した刻印石・原石のみを一度だけ付与する',()=>{
  const game=fresh(), monsters=catalogMonsters(data).map(m=>m.id);
  game.worldJourney.seen=nodes.map(n=>n.key);
  game.habitatPurchases=nodes.map(n=>n.id);
  game.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  Object.assign(game.catalog,{monsters,defeats:Object.fromEntries(monsters.map(id=>[id,5]))});
  const {session,reload}=sessionFor(game);
  const {rows,regions,sites}=habitatRewardState(data,session.game);
  assert.equal(sites.size,123);
  assert.equal(regions.size,20);
  assert.equal(rows.length,372);
  assert.ok(rows.every(r=>r.complete&&!r.claimed));
  assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
  // 刻印石は在庫で変わるため、段階ごとに直前の表示と比較する。
  const samples=new Map(rows.map(r=>[r.key.replace(/^(site|map):[^:]+:/,'$1:'),r.key]));
  const stock={...game.storage.materials};
  let gold=game.gold;
  for(const key of samples.values()) {
    const reward=habitatRewardState(data,session.game).rows.find(r=>r.key===key);
    for(const [id,count] of Object.entries(reward.materials)) {
      assert.match(id,/^ms_(imprint|core)_/);
      stock[id]=(stock[id]??0)+count;
    }
    assert.equal(reward.gold,undefined);
    session.transactTown(g=>{claimHabitatReward(data,g,key);recordStoredMaterials(g);});
    assert.deepEqual(session.game.storage.materials,stock);
    assert.equal(session.game.gold,gold);
    assert.throws(()=>session.transactTown(g=>claimHabitatReward(data,g,key)),/受取済/);
  }
  const town=reload();
  assert.deepEqual(town.game.storage.materials,stock);
  assert.equal(town.game.gold,gold);
  const claimed=habitatRewardState(data,town.game).rows.filter(r=>r.claimed).map(r=>r.key);
  assert.deepEqual(claimed.sort(),[...samples.values()].sort());
  for(const key of claimed)assert.throws(()=>town.transactTown(g=>claimHabitatReward(data,g,key)),/受取済/);
});

function focusOptions(pool) {
  const options=new Map([['',null]]);
  const add=focus=>options.set(JSON.stringify(focus),focus);
  for(const model of pool) {
    const {category,slot}=model;
    add({mode:'category',category});
    const detail={mode:'precise',category,subtype:focusSubtype(model)};
    add(detail);
    if(category==='armor')add({...detail,slot});
  }
  return [...options.values()];
}

test('旧遠征の全地点で出発時の絞り込み倍率、同★・越境の抽選と品質を照合する',()=>{
  const catalog=data.fixedEquipmentCatalog;
  const {fixedEquipmentSchema}=fresh();
  assert.equal(catalog.models.length,1457);
  assert.equal(new Set(nodes.map(n=>n.rank)).size,12);
  for(const {rank:star,id} of nodes) {
    for(const focus of focusOptions(catalog.atStar(star))) {
      const site=legacyFixedSiteForNode(catalog,star,id,focus);
      assert.deepEqual(site.focus??null,focus);
      const run={fixedEquipmentSchema,fixedEquipmentDropSite:site};
      const multiplier=!focus?1:focus.mode==='category'?FIXED_CATEGORY_MULTIPLIERS[focus.category]:
        focus.slot?FIXED_ARMOR_PART_MULTIPLIER:FIXED_PRECISE_MULTIPLIERS[focus.category];
      for(const tier of star<12?[star,star+1]:[star]) {
        const options={legacy:true,siteCategory:site.category};
        const base=fixedDropDistribution(catalog,star,tier,options);
        const pool=catalog.atStar(tier);
        const weights=base.map(({probability},i)=>
          probability*(focus&&matchesDropFocus(pool[i],focus)?multiplier:1));
        const total=weights.reduce((a,b)=>a+b,0);
        const actual=fixedDropDistribution(catalog,star,tier,{...options,focus});
        assert.equal(actual.length,pool.length);
        for(const [i,row] of actual.entries()) {
          assert.equal(row.id,pool[i].id);
          assert.ok(Math.abs(row.probability-weights[i]/total)<1e-12,row.id);
        }
        // 装備選択は遠征と同じ32ビット乱数の格子上。通常敵1個、同★は+3、越境時は+0。
        const draw=Math.floor(0.37*2**32)/2**32;
        let remaining=draw*total;
        const target=weights.findIndex(w=>(remaining-=w)<0);
        const sequence=star===12?[0,draw,0.99]:tier===star?[0,0.1,draw,0.99]:[0,0.099999,draw];
        const rolled=fixedVictoryEquipmentDescriptors(catalog,run,id,star,'normal',()=>sequence.shift());
        assert.deepEqual(rolled,[{id:pool[target].id,quality:tier===star?3:0}]);
        assert.equal(sequence.length,0);
      }
    }
  }
});
