import test from 'node:test';
import { createBattle, makeEnemy, nextTurn, expeditionBattleAp } from '../js/battle.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { installWorldData, worldEntries, worldNode, worldDataForRun, exitChoices } from '../js/world-journey.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot,
  surveyWorldExit, chooseWorldExit, enterWorldFrontier, returnToTown } from '../js/dungeon.js';
import { makeEncounter, planWorldBounty, makeWorldBountyOffer, floorRow } from '../js/encounter.js';
import { publicMonsterReward } from '../js/monster-rewards.js';
import { NAMED_BALANCE } from '../js/named-drop-balance.js';
import { dropRefreshRole } from '../js/drop-refresh.js';
import { levelBasedEnemyXp } from '../js/expedition-experience.js';
import { rollBattleLoot } from '../js/loot.js';
import { gearDef } from '../js/character.js';
import { pinEnemyStatPreview, pinEnemyStatsForSite } from '../js/encounter-stat-preview.js';
import { dropRefreshMonsterInfo } from '../js/ui/drop-refresh-catalog.js';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';
import { expeditionBattleScene } from '../js/ui/scenery.js';
import { habitatPrice } from '../js/guild-habitat.js';
import { catalogSites } from '../js/monster-catalog-details.js';

// 歴史的な連続遠征・編成の比較。現行の発見方式は world-discovery.test.js で全地域を検査。
const data = {...await loadLiveData(), worldDiscovery:undefined};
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
  if (!data.worldRoutes.stones.find(st=>st.id===worldStoneId).entries.includes(key)) game.worldJourney.visited.push(key);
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
  assert.deepEqual(sites.map(n=>[n.key,n.rank,n.battles]),[['46',4,4],['47',6,5],['48',7,4],['49',8,5],['50',9,2],['51',10,5]]);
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

// Use the actual first v5 release's archived revisions rather than inventing
// old profiles; enter MAP6 via normal game operations and save/reload.
const earlyV5=JSON.parse(readFileSync(new URL('./fixtures/v5-first-release-run.json',import.meta.url),'utf8')).run;
test('初期v5の遠征から後発の同★地域へ移動しても配置版・行動数・装備差が欠落しない',()=>{
  const {storage,session:s}=begin('11');
  s.updateRun(r=>{
    r.enemyStatRevisions={...earlyV5.enemyStatRevisions};
    delete r.gearGapVersion;
  });
  clear(s);
  go(s,'forward');
  enterWorldFrontier(data,s,sites[0].id,s.run.worldVisit);
  assert.deepEqual(s.run.enemyStatRevisions,earlyV5.enemyStatRevisions);
  assert.equal(s.run.enemyStatSiteRevisions[sites[0].id],data.encounterStatPreview.active[4]);
  startNextBattle(data,s);
  const resumed=new GameSession({storage});
  assert.deepEqual(resumed.run.battle,s.run.battle);
  assert.ok(resumed.run.battle.enemies.every(e=>e.star===4&&e.gearGapStar===4));
  // All later same-star placements must resolve to the active stats, even when
  // the old star revision has some guest species but lacks newly authored ones.
  for (const node of data.worldRoutes.nodes.filter(n=>n.region>=6&&n.rank<=7)){
    const run={...earlyV5,dungeonId:node.id,enemyStatRevisions:{...earlyV5.enemyStatRevisions}};
    pinEnemyStatsForSite(data,run,node);
    const live=worldDataForRun(data,run);
    const fresh={...earlyV5,dungeonId:node.id,enemyActionCounts:{...data.balance.enemy_action_counts}};
    pinEnemyStatPreview(data,fresh);
    const current=worldDataForRun(data,fresh);
    assert.deepEqual(run.enemyStatRevisions,earlyV5.enemyStatRevisions);
    for (const {id} of node.habitat){
      assert.deepEqual(live.encounterStatsByStar.get(node.rank).get(id),
        data.encounterStatPreview.revisions.get(node.rank+':'+data.encounterStatPreview.active[node.rank]).get(id),node.id+':'+id);
      const oldEnemy=makeEnemy(live,id,{dungeonId:node.id}),newEnemy=makeEnemy(current,id,{dungeonId:node.id});
      for(const key of ['lv','hp','mp','str','mag','def','res','spd','actionCount','star','gearGapStar'])
        assert.equal(oldEnemy[key],newEnemy[key],node.id+':'+id+':'+key);
    }
    // Moving back to an older site selects the original ★ revision.
    run.dungeonId='map1_grassland';
    assert.equal(worldDataForRun(data,run).encounterStatsByStar.get(node.rank),
      data.encounterStatPreview.revisions.get(node.rank+':'+earlyV5.enemyStatRevisions[node.rank]));
  }
});
test('修正前に後発地域へ到着していたv5も次戦から補正し、保存済み戦闘は変えない',()=>{
  const {storage,session:s}=begin('46');
  startNextBattle(data,s);
  s.updateRun(r=>{r.enemyStatRevisions={...earlyV5.enemyStatRevisions};delete r.gearGapVersion;});
  const battle=structuredClone(s.run.battle);
  const resumed=new GameSession({storage});
  normalizeGame(data,resumed.game,resumed.run);
  assert.deepEqual(resumed.run.battle,battle);
  win(resumed);
  resumed.updateRun(r=>{delete r.bounty;});
  startNextBattle(data,resumed);
  assert.ok(resumed.run.battle.enemies.every(e=>e.star===4&&e.gearGapStar===4));
  assert.equal(new GameSession({storage}).run.enemyStatSiteRevisions[sites[0].id],data.encounterStatPreview.active[4]);
});

for (const [region,monsterCount,patternCount] of [[6,25,97],[7,34,112],[8,22,72],[9,30,106],[10,37,106],[11,29,110],[12,27,100],[13,25,72],[14,34,116],[15,30,94],[16,26,82],[17,30,101],[18,31,98],[19,21,63],[20,28,84]]) {
const sites=data.worldRoutes.nodes.filter(n=>n.region===region);
const prefix='map'+region+'_';
test(`第${region}地域の通常${patternCount}編成をすべて実抽選し、能力・画像・素材・図鑑・固有装備を照合`,()=>{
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
      if(id.startsWith(prefix)){
        ids.add(id);
        const size=m.role==='normal'?48:['strong','midboss'].includes(m.role)?64:72;
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size]);
        assert.deepEqual(catalogSites(data,game,m),[]);
        assert.equal(m.skillProfile.skills.reduce((v,a)=>v+a.weight,0),100);
      }
      const info=dropRefreshMonsterInfo(data,game,m,n.id).rewards[0];
      assert.ok(info.materials.some(r=>r.id==='mana_star_'+n.rank));
      assert.ok(info.materials.some(r=>data.essenceDefs.get(r.id)?.essenceStage===Math.min(5,Math.ceil(n.rank/2))));
      if(id.startsWith(prefix))for(const item of info.named)named.set(item.id,item.rate);
    }
  }
  assert.equal(ids.size,monsterCount);
  assert.equal(seen.size,patternCount);
  assert.deepEqual(Object.fromEntries(named),region===20?{
    map20_named_luque_ring:.05,map20_named_grasel_great_shield:.05,map20_named_avel_charm:.05,
    map20_named_oldra_sword:.05,map20_named_xenova_dagger:1,map20_named_arachno_bow:.45,
    map20_named_ornesia_tome:.65,map20_named_elnagis_cloak:.65
  }:region===19?{
    map19_named_gald_bracelet:.05,map19_named_serik_spear:.05,map19_named_reiva_cloak:.05,
    map19_named_galvis_heavy_body:1,map19_named_regva_sword:.65,map19_named_sein_spear:.65,
    map19_named_dolk_great_shield:.65,map19_named_verdi_charm:.65,
    map19_named_balzark_necklace:.45,map19_named_arvel_hammer:.65
  }:region===18?{
    map18_named_mora_bracelet:.05,map18_named_aldin_spear:.05,map18_named_shelma_charm:.05,
    map18_named_galvera_cloak:.05,map18_named_lunax_ring:.05,map18_named_rigva_sword:1,
    map18_named_zalvan_tome:.65,map18_named_dolve_dagger:.65,map18_named_morgna_great_shield:.65,
    map18_named_vernas_staff:1,map18_named_elmuda_necklace:.45,map18_named_zolmadia_heavy_body:.65
  }:region===17?{
    map17_named_oren_spear:.05,
    map17_named_valk_dagger:.05,
    map17_named_kalem_bracelet:.05,
    map17_named_filga_cloak:.05,
    map17_named_celegriff_bow:.05,
    map17_named_iltia_ring:.05,
    map17_named_alegria_necklace:1,
    map17_named_valgar_fist:.65,
    map17_named_fernard_necklace:1,
    map17_named_ilmera_great_shield:.45,
    map17_named_arcelion_staff:.65
  }:region===16?{
    map16_named_greno_spear:.05,
    map16_named_balka_bracelet:.05,
    map16_named_golze_hammer:.05,
    map16_named_valsia_cloak:.05,
    map16_named_egne_ring:.1,
    map16_named_gargano_necklace:1,
    map16_named_balkran_great_shield:.65,
    map16_named_dolvan_hammer:.65,
    map16_named_noctalis_tome:.65,
    map16_named_regna_bow:.45,
    map16_named_galzea_sword:.65
  }:region===15?{
    map15_named_palk_spear:.05,
    map15_named_metia_ring:.05,
    map15_named_vila_cloak:.05,
    map15_named_rivet_gun:.05,
    map15_named_kaldan_bracelet:.05,
    map15_named_carva_great_shield:.65,
    map15_named_zorken_staff:.65,
    map15_named_beligana_necklace:1,
    map15_named_axion_tome:.65,
    map15_named_verdona_hammer:.45,
    map15_named_ignelard_sword:.65
  }:region===14?{
    map14_named_kalda_tome:.05,
    map14_named_libna_cloak:.05,
    map14_named_ragme_bracelet:.05,
    map14_named_erine_ring:.05,
    map14_named_rapia_bow:.05,
    map14_named_eldora_necklace:.05,
    map14_named_lufelis_staff:1,
    map14_named_maldia_ring:1,
    map14_named_lumiard_spear:.65,
    map14_named_ignia_tome:.65,
    map14_named_glacia_great_shield:.65,
    map14_named_tonia_bow:.65,
    map14_named_garone_gun:.45,
    map14_named_eldris_staff:.65
  }:region===13?{
    map13_named_ferne_cloak:.05,
    map13_named_tremo_hammer:.05,
    map13_named_valt_bracelet:.05,
    map13_named_felda_ring:.1,
    map13_named_nerik_sword:.05,
    map13_named_chronom_gun:1,
    map13_named_enros_staff:.65,
    map13_named_procros_spear:.65,
    map13_named_retrocros_great_shield:.65,
    map13_named_valein_necklace:.45,
    map13_named_tonerio_tome:.65,
    map13_named_orvas_scythe:1
  }:region===12?{
    map12_named_volda_heavy_arm:.05,
    map12_named_grantz_spear:.05,
    map12_named_zava_dagger:.05,
    map12_named_regol_bracelet:.05,
    map12_named_ariek_cloak:.05,
    map12_named_baldona_great_shield:1,
    map12_named_barava_ring:.45,
    map12_named_volnia_staff:.65,
    map12_named_askaro_bow:1,
    map12_named_gairos_hammer:.65,
    map12_named_aerion_tome:.65
  }:region===11?{
    map11_named_rimux_charm:.05,
    map11_named_vermil_cloak:.05,
    map11_named_narvi_dagger:.05,
    map11_named_polune_bow:.1,
    map11_named_zelios_bracelet:.05,
    map11_named_carnos_ring:.05,
    map11_named_grave_great_shield:1,
    map11_named_luvora_staff:.65,
    map11_named_gloria_spear:1,
    map11_named_meltina_necklace:.45,
    map11_named_centra_heavy_body:.65
  }:region===10?{
    map10_named_serena_charm:.05,
    map10_named_colume_shield:.05,
    map10_named_volna_cloak:.05,
    map10_named_parche_ring:.05,
    map10_named_tiel_necklace:.05,
    map10_named_zarnia_bracelet:.05,
    map10_named_vilmi_ring:1,
    map10_named_glichet_staff:.65,
    map10_named_negrad_tome:.65,
    map10_named_luciam_great_shield:.65,
    map10_named_noxiam_spear:.65,
    map10_named_elphine_staff:.65,
    map10_named_fiora_dagger:.45,
    map10_named_seivan_greatsword:.65
  }:region===9?{
    map9_named_lagoon_charm:.05,map9_named_merula_ring:.05,map9_named_albar_cloak:.1,
    map9_named_nork_bracelet:.05,map9_named_ariela_necklace:.05,map9_named_legato_ring:.05,
    map9_named_calvi_bow:1,map9_named_ecrio_shield:.65,map9_named_reivo_sword:1,
    map9_named_aldo_spear:.45,map9_named_aqueris_staff:.65,map9_named_spinor_spear:.65
  }:region===8?{
    map8_named_razek_charm:.05,map8_named_ravik_dagger:.05,map8_named_krum_bracelet:.05,
    map8_named_garm_necklace:.1,map8_named_forno_cloak:1,map8_named_salvan_staff:.65,
    map8_named_cavalry_spear:.45,map8_named_terragal_armor:.65
  }:region===7?{
    map7_named_milne_charm:.05,map7_named_film_ring:.05,map7_named_nemura_necklace:.05,
    map7_named_solma_shield:.05,map7_named_leom_bracelet:.05,map7_named_helga_bow:.05,
    map7_named_ragam_heavy:1,map7_named_tirne_staff:.65,map7_named_faremia_charm:1,
    map7_named_velgaza_spear:.65,map7_named_molzea_shield:.65,map7_named_kromil_ring:.45,
    map7_named_micolard_staff:.65
  }:{map6_named_valro_fang:1,map6_named_pilra_bow:.05,
    map6_named_gracil_staff:.65,map6_named_elvi_charm:.05,map6_named_ryum_shield:.05,
    map6_named_freika_bracelet:.05,map6_named_guld_armor:1,map6_named_seiran_charm:.45,
    map6_named_rivel_bow:.65,map6_named_dorgan_hammer:.65});
});

test(`第${region}地域の賞金首は指定階でのみ登場し、再読込後も報奨金と固有品を二重取得できない`,()=>{
  for(const [key,floors,itemId] of region===20?[
    ['121',[2,4],'map20_named_xenova_dagger']
  ]:region===19?[
    ['117',[2,4],'map19_named_galvis_heavy_body']
  ]:region===18?[
    ['111',[2,4],'map18_named_rigva_sword'],['114',[2,4],'map18_named_vernas_staff']
  ]:region===17?[
    ['106',[2,4],'map17_named_alegria_necklace'],
    ['109',[2,4],'map17_named_fernard_necklace']
  ]:region===16?[
    ['101',[2,4],'map16_named_gargano_necklace']
  ]:region===15?[
    ['98',[3,5],'map15_named_beligana_necklace']
  ]:region===14?[
    ['90',[2,4],'map14_named_lufelis_staff'],['92',[2,4],'map14_named_maldia_ring']
  ]:region===13?[
    ['85',[2,4],'map13_named_chronom_gun'],['89',[2,4],'map13_named_orvas_scythe']
  ]:region===12?[
    ['80',[2,4],'map12_named_baldona_great_shield'],['82',[2,4],'map12_named_askaro_bow']
  ]:region===11?[
    ['74',[2,4],'map11_named_grave_great_shield'],['77',[2,4],'map11_named_gloria_spear']
  ]:region===10?[['68',[2,4],'map10_named_vilmi_ring']]:region===9?[
    ['62',[2,3],'map9_named_calvi_bow'],['65',[2,4],'map9_named_reivo_sword']
  ]:region===8?[['59',[2,4],'map8_named_forno_cloak']]:region===7?[
    ['52',[2,4],'map7_named_ragam_heavy'],['54',[2,4],'map7_named_faremia_charm']
  ]:[['46',[2,4],'map6_named_valro_fang'],['49',[3,5],'map6_named_guld_armor']]){
    const node=worldNode(data,key), option=node.bounties[0];
    const prize=Math.round(.75*data.balance.world_economy.referenceGoldByStar[(option.rewardStar??node.rank)-1]/5)*5;
    assert.equal(option.rewardGold,prize);assert.equal(data.rewardProfiles[option.id].gold,prize);
    assert.equal(planWorldBounty(data,fresh(),node,()=>.08),null);
    assert.equal(planWorldBounty(data,fresh(),node,()=>.22,{lure:15}).id,option.id);
    for (const floor of floors) {
      const offer=makeWorldBountyOffer(data,node.id,floorRow(data,node.id,floor),option,null,()=>.95);
      assert.equal(offer.escortCount,1);
      assert.ok(floorRow(data,node.id,floor).worldEncounter.pool.includes(offer.escortMonsterIds[0]));
    }
    const game=fresh();
    let seed=1;
    while(seed<10000 && !planWorldBounty(data,game,node,seededRng(seed))) seed++;
    const {session:s,storage}=begin(key,seed);
    assert.ok(floors.includes(s.run.bounty.floor));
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
    assert.ok(resumed.run.earned.gold-earned>=prize);
    assert.throws(()=>chooseWorldBounty(data,resumed,'challenge',instance));
    clear(resumed);
    returnToTown(data,resumed);
    assert.equal(new GameSession({storage}).game.storage.gear.filter(g=>g.id===itemId).length,1);
  }
});

test(`第${region}地域の固有装備は実際の戦利品にも公開装備の基礎値・重量・固定効果が付く`,()=>{
  const {session:s}=begin(sites[0].key);
  const config=JSON.parse(readFileSync(new URL('../../data/world_map'+region+'.json',import.meta.url)));
  for(const [monsterId,role,template,id,name,fixed] of config.namedItems){
    const node=sites.find(n=>n.habitat.some(h=>h.id===monsterId));
    const enemy={monsterId,bounty:role==='bounty',boss:role==='boss'||role==='midboss',rewardProfile:data.rewardProfiles[monsterId]};
    const base=data.introEquipmentTrial.rows.get(template);
    for(const namedDropGeneration of [2,3]){
      const loot=rollBattleLoot(data,s.game,node.id,1,[enemy],()=>0,{ruleSnapshot:{...s.run,namedDropGeneration}});
      const item=loot.gear.find(g=>g.id===id);
      assert.equal(item?.introEquipmentTrial,1,id);
      const def=gearDef(data,item);
      assert.equal(def.name,name);
      assert.equal(def.star,node.rank);
      assert.deepEqual(def.introEquipmentDefinition.base,base.base);
      assert.equal(def.introEquipmentDefinition.weight,base.weight);
      const expected=namedDropGeneration===3?{...NAMED_BALANCE.get(id).fixed}:fixed;
      if(namedDropGeneration===3&&Object.hasOwn(expected,'MND')&&Object.hasOwn(fixed,'MND'))expected.MND=fixed.MND;
      assert.deepEqual(def.intrinsicEffects,expected);
      assert.equal(item.namedBalanceGeneration,namedDropGeneration===3?1:undefined);
      for(const key of Object.keys(expected)) assert.ok(!Object.hasOwn(item.affixes,key));
    }
  }
});

}

test('氷原の後半へ全5経路から進み、以前の遠征でも新規の★帯だけを記録する',()=>{
  for(const [from,direction,to] of [
    ['46','right','51'],['47','forward','49'],['48','left','49'],
    ['48','forward','50'],['49','forward','50']
  ]){
    const {session:s,storage}=begin(from);
    clear(s);
    const node=worldNode(data,to);
    delete s.run.enemyStatRevisions[node.rank];
    const prior={...s.run.enemyStatRevisions};
    go(s,direction);
    assert.equal(s.run.dungeonId,node.id);
    assert.deepEqual(s.run.enemyStatRevisions,{...prior,[node.rank]:data.encounterStatPreview.active[node.rank]});
    startNextBattle(data,s);
    const saved=new GameSession({storage});
    normalizeGame(data,saved.game,saved.run);
    for(const e of saved.run.battle.enemies){
      assert.equal(e.star,node.rank);
      assert.equal(e.gearGapStar,node.rank);
      assert.ok(e.lv>10*(e.star-1) && e.lv<=10*e.star);
    }
    win(saved);
    clear(saved);
    returnToTown(data,saved);
    assert.ok(entry(new GameSession({storage}).game).includes(to));
  }
});

test('双関は通常戦なしで中ボス→最終ボス。中断後も戦闘順と追加報酬、初回討伐の区別を保つ',()=>{
  const node=worldNode(data,'50');
  assert.deepEqual(node.sections,[]);
  assert.deepEqual(node.pool,[]);
  const {session,storage}=begin('50');
  let s=session;
  for(const [floor,id,ap,count] of [[1,'map6_seiran',24,3],[2,'map6_rivel',36,5]]){
    assert.equal(s.run.floor,floor);
    assert.equal(s.run.bossDefeated,false);
    assert.equal(s.game.cleared[node.id],undefined);
    startNextBattle(data,s);
    assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),[id]);
    assert.equal(s.run.battle.enemies[0].actionCount,3);
    s.run.battle.enemies[0].hp=0;
    s.run.battle.result='win';
    const {growth,loot}=afterBattle(data,s);
    assert.ok(growth.every(m=>m.ap===ap && m.xp>0));
    assert.ok(loot.gold>0);
    assert.ok(loot.gear.filter(g=>!data.equipment.get(g.id).unique).length>=count);
    assert.ok(loot.gear.every(g=>gearDef(data,g).star===9));
    flushPendingLoot(data,s);
    s=new GameSession({storage});
    normalizeGame(data,s.game,s.run);
    assert.equal(s.run.state,floor===1?'ready':'cleared');
  }
  assert.equal(s.run.bossDefeated,true);
  assert.equal(s.game.cleared[node.id],1);
  returnToTown(data,s);
  assert.equal(new GameSession({storage}).run,null);
});

test('通常区画のない地点には全戦番号の固定戦と最終ボスを必須にする',()=>{
  const node=worldNode(data,'50');
  for(const floor of [1,2]){
    const copy=structuredClone(node);
    delete copy.fixedBattles[floor];
    const config={...data.worldRoutes,nodes:[copy],bountyMaterials:[]};
    assert.throws(()=>installWorldData({...data},config),/区画設定が不正/);
    const [enemy]=makeEncounter(data,node.id,floor,()=>0);
    assert.equal(enemy.monsterId,node.fixedBattles[floor].boss);
  }
});

test('森王の門から樹海へ進み、7経路の戦闘を再開して帰還後のワープ先を確認',()=>{
  const region='map_stone_7';
  const forest=data.worldRoutes.nodes.filter(n=>n.region===7);
  assert.deepEqual(forest.map(n=>[n.key,n.rank,n.battles]),[
    ['52',4,4],['53',5,4],['54',7,4],['55',7,6],['56',8,4],['57',10,8]]);
  assert.deepEqual(entry(fresh(),region),[]);
  const {session}=begin('12');
  clear(session);
  assert.equal(go(session,'forward').stoneId,region);
  assert.deepEqual(entry(session.game,region),['52']);
  enterWorldFrontier(data,session,forest[0].id,session.run.worldVisit);
  assert.equal(session.run.dungeonId,forest[0].id);
  for(const [from,direction,to] of [
    ['52','left','53'],['52','forward','54'],['52','right','57'],['53','forward','55'],
    ['54','left','55'],['54','forward','56'],['55','forward','56']
  ]){
    const {session:s,storage}=begin(from);
    clear(s);
    const node=worldNode(data,to);
    if(node.rank>=8)delete s.run.enemyStatRevisions[node.rank];
    go(s,direction);
    assert.equal(s.run.dungeonId,node.id);
    assert.equal(s.run.enemyStatRevisions[node.rank],data.encounterStatPreview.active[node.rank]);
    startNextBattle(data,s);
    const saved=new GameSession({storage});
    normalizeGame(data,saved.game,saved.run);
    assert.deepEqual(saved.run.battle.enemies,s.run.battle.enemies);
    win(saved);
    clear(saved);
    returnToTown(data,saved);
    assert.ok(entry(new GameSession({storage}).game,region).includes(to));
  }
});

test('樹海の転移石は最終勝利のみで開く。大迷宮の中ボス直後の再開では未達成',()=>{
  for(const [key,direction,target] of [['53','left','map_stone_10'],['57','forward','map_stone_17']]){
    const {session,storage}=begin(key);
    let s=session;
    const node=worldNode(data,key);
    for(let floor=1;floor<=node.battles;floor++){
      assert.equal(s.run.bossDefeated,false);
      assert.equal(s.game.cleared[node.id],undefined);
      assert.equal(exitChoices(data,s.game,s.run).find(e=>e.direction===direction).open,false);
      startNextBattle(data,s);
      if(floor===node.battles||floor===4){
        const id=floor===node.battles?node.bossId:'map7_kromil';
        assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),[id]);
      }
      win(s);
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
    }
    assert.equal(s.game.cleared[node.id],1);
    assert.equal(go(s,direction).stoneId,target);
    assert.deepEqual(entry(s.game,target),key==='53'?['68']:['106']);
    returnToTown(data,s);
    assert.ok(new GameSession({storage}).game.worldJourney.stones.includes(target));
  }
});

test('滴糸のメロアの養分分けは大空洞と大迷宮で味方の最大HPの18%を回復する', () => {
  for (const [key, id] of [['56','map7_leom'], ['57','map7_helga']]) {
    const game = fresh();
    const dungeonId = worldNode(data, key).id;
    const caster = makeEnemy(data, 'map7_meloa', {dungeonId});
    const friend = makeEnemy(data, id, {dungeonId});
    const before = friend.hp = Math.floor(friend.maxHp / 2);
    // 抽選だけを固定し、対象選択・消費MP・回復は実際の敵ターンを通す。
    caster.skillProfile.skills = caster.skillProfile.skills.filter(a => a.kind === 'heal');
    const battle = createBattle(data, game, {enemies:[caster,friend], seed:917});
    battle.round = 1;
    battle.queue = [{side:'enemy',i:0}, {side:'ally',i:0}];
    nextTurn(data, game, battle);
    assert.equal(friend.hp, before + Math.round(friend.maxHp * .18), dungeonId);
    assert.equal(caster.mp, caster.maxMp - 3);
  }
});

test('樹海の護衛と網脚のヴェラトは技ごとに物理属性を使い分ける', () => {
  for (const [id, basic, burst] of [
    ['map7_solma','pierce','blunt'], ['map7_trem','blunt','earth'], ['map7_verat','pierce','slash']
  ]) {
    const monster = data.monsters.get(id);
    assert.equal(monster.attackElement, basic);
    assert.equal(monster.skillProfile.skills.find(a => a.id === id+'_burst').element, burst);
  }
});

test('古い地下墓地から塩原へ進み、霊廟の最終戦に勝つと樹海へ続行できる', () => {
  const {session:s,storage} = begin('05');
  clear(s);
  assert.equal(go(s,'left').stoneId,'map_stone_8');
  assert.deepEqual(entry(s.game,'map_stone_8'),['58']);
  enterWorldFrontier(data,s,worldNode(data,'58').id,s.run.worldVisit);
  clear(s);
  go(s,'forward');
  assert.equal(s.run.dungeonId,'map8_salt_crypt');
  assert.equal(exitChoices(data,s.game,s.run).find(e=>e.direction==='left').open,false);
  clear(s);
  assert.equal(go(s,'left').stoneId,'map_stone_7');
  const saved = new GameSession({storage});
  normalizeGame(data,saved.game,saved.run);
  enterWorldFrontier(data,saved,worldNode(data,'52').id,saved.run.worldVisit);
  assert.equal(saved.run.dungeonId,'map7_spore_woods');
  clear(saved);
  returnToTown(data,saved);
  assert.deepEqual(entry(saved.game,'map_stone_8'),['58','60']);
  assert.deepEqual(entry(saved.game,'map_stone_7'),['52']);
});

test('塩原の左は亡霊の宿場経由で霊廟に合流、右は地層宮の4戦目で中断しても8戦目まで未踏破', () => {
  const {session:inn} = begin('58');
  clear(inn);
  go(inn,'left');
  assert.equal(inn.run.dungeonId,'map8_ghost_inn');
  clear(inn);
  go(inn,'forward');
  assert.equal(inn.run.dungeonId,'map8_salt_crypt');

  const {session,storage} = begin('58');
  let s = session;
  clear(s);
  go(s,'right');
  const node = worldNode(data,'61');
  assert.equal(s.run.dungeonId,node.id);
  for (let f=1; f<=8; f++) {
    assert.equal(s.game.cleared[node.id],undefined);
    startNextBattle(data,s);
    if (f===4 || f===8) {
      s = new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      const [enemy] = s.run.battle.enemies;
      assert.equal(enemy.monsterId,f===4?'map8_cavalry':'map8_terragal');
      assert.equal(enemy.star,8);
    }
    win(s);
  }
  assert.equal(s.game.cleared[node.id],1);
  returnToTown(data,s);
  assert.deepEqual(entry(s.game,'map_stone_8'),['58','61']);
});

test('塩原の再登場敵は図鑑IDを共有し、危険な状態異常を持つ通常敵を重ねない', () => {
  const stats = data.encounterStatPreview;
  const levels = (id,stars) => stars.map(star=>stats.revisions.get(star+':'+stats.active[star]).get(id).level);
  assert.deepEqual(levels('cave_rat',[1,2]),[3,12]);
  assert.deepEqual(levels('eq3_road_wisp',[1,2,3]),[3,11,23]);
  for (const node of data.worldRoutes.nodes.filter(n=>n.region===8)) {
    for (const section of node.sections) for (const pattern of section.formation.patterns) {
      const pack = pattern.enemies.map(id=>data.monsters.get(id));
      if (node.key==='59') assert.ok(pack.every(m=>m.types.includes('ghost')));
      const control = pack.filter(m=>m.skillProfile.skills.some(a=>['petrify','curse'].includes(a.status)));
      assert.ok(control.length<=1,pattern.id);
      for (const m of control) for (const skill of m.skillProfile.skills.filter(a=>a.status==='petrify')) {
        assert.equal(skill.targets,1);
        assert.equal(skill.maxUses,1);
        assert.ok(skill.when.fromRound>=2);
      }
    }
  }
});

test('塩原・群島・鏡界・生体迷宮・時の断層・万象書庫・アルケミア・グラヴィス・ユグドラの回復・障壁は対象の最大HPを基準に発動する', () => {
  for (const [key, casterId, friendId, rate] of [
    ['59','map8_minel','map8_holos',.16], ['60','map8_minel','map8_krum',.16],
    ['61','map8_orvan','map8_orda',.16], ['61','map8_cavalry',null,.12],
    ['63','map9_ecrio',null,.16], ['64','map9_albar','map9_zephari',.18],
    ['64','map9_lapil','map9_elyua',.16], ['65','map9_nagua','map9_nork',.16],
    ['66','map9_ariela','map9_argon',.18], ['71','map10_parche','map10_luxid',.16],
    ['71','map10_mariam','map10_meitel',.18], ['72','map10_tiel','map10_arme',.18],
    ['77','map11_carne','map11_granne',.18], ['79','map11_carne','map11_gilza',.18],
    ['87','map13_ryuen','map13_valt',.16], ['90','map14_lufe','map14_veg',.16],
    ['93','map14_erine','map14_astel',.18], ['95','map14_lamias','map14_areus',.16],
    ['99','map15_nomek','map15_garne',.16], ['99','map15_axion',null,.10],
    ['102','map16_balkran',null,.10], ['106','map17_ilva','map17_ceres',.18],
    ['108','map17_yuric','map17_boldor',.18], ['109','map17_rayel','map17_filga',.16],
    ['110','map17_yuric','map17_iltia',.18], ['110','map17_ilmera',null,.10],
    ['112','map18_morgan','map18_zalva',.16], ['112','map18_zalvan','map18_dolve',.12],
    ['115','map18_volmea','map18_olmea',.14],
    ['117','map19_alda','map19_volde',.16], ['118','map19_verdi','map19_regva',.12],
    ['123','map20_lunea','map20_argna',.16]
  ]) {
    const game = fresh();
    const dungeonId = worldNode(data,key).id;
    const caster = makeEnemy(data,casterId,{dungeonId,boss:!friendId});
    const target = friendId ? makeEnemy(data,friendId,{dungeonId}) : caster;
    const before = target.hp = Math.floor(target.maxHp / 2);
    const support = caster.skillProfile.skills.find(a=>a.kind==='heal'||a.kind==='barrier');
    caster.skillProfile.skills = [support];
    const battle = createBattle(data,game,{enemies:friendId?[caster,target]:[caster],seed:917});
    battle.round = 1;
    battle.queue = [{side:'enemy',i:0},{side:'ally',i:0}];
    nextTurn(data,game,battle);
    const amount = Math.round(target.maxHp * rate);
    if (support.kind==='heal') assert.equal(target.hp, before + amount);
    else {
      assert.equal(target.buffs.barrier[0], amount);
      assert.ok(target.buffs.barrier[1]>0);
    }
    assert.equal(caster.mp, caster.maxMp - support.mp);
  }
});

test('珊瑚の浅瀬から群島に入り、潮紋の水路のボス撃破でヴェナの転移石に到達する', () => {
  const {session:s,storage} = begin('20');
  assert.deepEqual(entry(s.game,'map_stone_9'),[]);
  clear(s);
  assert.equal(go(s,'left').stoneId,'map_stone_9');
  assert.deepEqual(entry(s.game,'map_stone_9'),['62']);
  enterWorldFrontier(data,s,'map9_drift_beach',s.run.worldVisit);
  clear(s);
  go(s,'left');
  assert.equal(s.run.dungeonId,'map9_tidal_canal');
  assert.equal(exitChoices(data,s.game,s.run).find(e=>e.direction==='left').open,false);
  clear(s);
  assert.equal(go(s,'left').stoneId,'map_stone_11');
  returnToTown(data,s);
  const saved = new GameSession({storage});
  assert.ok(saved.game.worldJourney.stones.includes('map_stone_11'));
  assert.deepEqual(entry(saved.game,'map_stone_9'),['62','63']);
});

test('群島の水路・浮島は隠れ港で合流、浮島からは竜礁へ直行もできる', () => {
  for (const [dir,first,via] of [['left','63',true],['forward','64',true],['forward','64',false]]) {
    const {session:s} = begin('62');
    clear(s);
    go(s,dir);
    assert.equal(s.run.dungeonId,worldNode(data,first).id);
    clear(s);
    if (via) {
      go(s,first==='63'?'forward':'left');
      assert.equal(s.run.dungeonId,'map9_pirate_haven');
      clear(s);
    }
    go(s,'forward');
    assert.equal(s.run.dungeonId,'map9_dragon_reef');
  }
});

test('竜礁の中ボスで再開しても未踏破。砂浜から右は★10の闘殿に直行する', () => {
  for (const [key,rank,floors,boss] of [['66',8,7,'map9_aqueris'],['67',10,5,'map9_spinor']]) {
    const {session,storage} = begin('62');
    let s = session;
    clear(s);
    go(s,key==='66'?'forward':'right');
    if (key==='66') {
      clear(s);
      go(s,'forward');
    }
    const node = worldNode(data,key);
    assert.equal(s.run.dungeonId,node.id);
    for (let f=1; f<=floors; f++) {
      assert.equal(s.game.cleared[node.id],undefined);
      startNextBattle(data,s);
      if ((key==='66' && f===4) || f===floors) {
        s = new GameSession({storage});
        normalizeGame(data,s.game,s.run);
        assert.equal(s.run.battle.enemies[0].monsterId,f===floors?boss:'map9_aldo');
      }
      assert.ok(s.run.battle.enemies.every(e=>e.star===rank && e.lv>rank*10-10 && e.lv<=rank*10));
      win(s);
    }
    assert.equal(s.game.cleared[node.id],1);
    returnToTown(data,s);
    assert.ok(entry(s.game,'map_stone_9').includes(key));
  }
});

test('水路は水棲、浮島は鳥のみ。群島の複数地点で同一の敵が出る場合も難度別に能力を使い分ける', () => {
  const pin = {};
  pinEnemyStatPreview(data,pin);
  const live = worldDataForRun(data,pin);
  for (const [key,type] of [['63','aquatic'],['64','bird']]) {
    for (const {id} of worldNode(data,key).habitat) assert.ok(data.monsters.get(id).types.includes(type));
  }
  for (const [from,to,ids] of [
    ['62','63',['map3_shore_kail','map9_kappal']], ['64','65',['map9_zephari']],
    ['65','66',['map9_nagua']], ['66','67',['map9_argon','map9_levim','map9_barak']]
  ]) {
    for (const id of ids) {
      const [a,b] = [from,to].map(key=>makeEnemy(live,id,{dungeonId:worldNode(data,key).id}));
      assert.equal(a.monsterId,b.monsterId);
      assert.ok(a.star<b.star && a.lv<b.lv && a.maxHp<b.maxHp,id);
    }
  }
});

test('月潮の祭壇と風胞の広場から同じ鏡界へ入り、氷鏡の湖を経てクロノアの転移石を開く', () => {
  for(const key of ['25','53']){
    const {session:s,storage}=begin(key);
    clear(s);
    const stone=go(s,'left').stoneId;
    assert.equal(stone,'map_stone_10');
    assert.deepEqual(entry(s.game,stone),['68']);
    enterWorldFrontier(data,s,'map10_hall_of_echoes',s.run.worldVisit);
    clear(s);
    go(s,'left');
    assert.equal(s.run.dungeonId,'map10_frozen_lake');
    assert.equal(exitChoices(data,s.game,s.run)[0].open,false);
    clear(s);
    assert.equal(go(s,'left').stoneId,'map_stone_13');
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),['68','69']);
    assert.ok(saved.game.worldJourney.stones.includes('map_stone_13'));
  }
});

test('鏡界の全分岐と難度別配置、精霊・妖精の単一種族を確認',()=>{
  for(const [from,dir,to] of [['68','forward','70'],['68','right','73'],['69','forward','71'],
    ['70','left','71'],['70','forward','72'],['71','forward','72']]){
    const {session:s}=begin(from);
    clear(s);
    go(s,dir);
    assert.equal(s.run.dungeonId,worldNode(data,to).id);
  }
  for(const [key,type] of [['71','spirit'],['72','fairy']]){
    for(const {id} of worldNode(data,key).habitat) assert.deepEqual(data.monsters.get(id).types,[type]);
  }
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const [id,keys] of [['map10_sylve',['68','69','71']],['map10_mirek',['68','70']],
    ['map10_ristia',['71','73']],['map10_elune',['72','73']]]){
    for(const key of keys){
      const node=worldNode(data,key);
      const enemy=makeEnemy(live,id,{dungeonId:node.id});
      assert.ok(node.pool.includes(id));
      assert.equal(enemy.star,node.rank);
      assert.ok(enemy.lv>node.rank*10-10 && enemy.lv<=node.rank*10);
    }
  }
});

for(const [key,bossIds,gearIds] of [
  ['71',['map10_luciam','map10_noxiam'],['map10_named_luciam_great_shield','map10_named_noxiam_spear']],
  ['87',['map13_procros','map13_retrocros'],['map13_named_procros_spear','map13_named_retrocros_great_shield']]
]){
test(worldNode(data,key).name+'の同時ボス戦ではどちらを先に倒しても再開後にもう一体が残り、両方の討伐後のみ踏破する',()=>{
  const node=worldNode(data,key);
  for(const first of [0,1]){
    const {session:s,storage}=begin(key);
    for(let f=1;f<5;f++){startNextBattle(data,s);win(s);}
    startNextBattle(data,s);
    const foes=s.run.battle.enemies;
    assert.deepEqual(foes.map(e=>e.monsterId),bossIds);
    assert.ok(foes.every(e=>e.boss && e.actionCount===2 && e.star===8));
    const loot=rollBattleLoot(data,s.game,node.id,5,foes,()=>0,{ruleSnapshot:s.run});
    for(const id of gearIds){
      assert.equal(loot.gear.filter(g=>g.id===id).length,1);
    }
    foes[first].hp=0;
    s.save();
    const resumed=new GameSession({storage});
    normalizeGame(data,resumed.game,resumed.run);
    const b=resumed.run.battle;
    b.queue=[{side:'ally',i:0}];
    assert.equal(nextTurn(data,resumed.game,b).side,'ally');
    assert.ok(!b.result && !resumed.run.bossDefeated && !resumed.game.cleared[node.id]);
    assert.equal(b.enemies[first].hp,0);
    assert.ok(b.enemies[1-first].hp>0);
    b.enemies[1-first].hp=0;
    b.turn=null;
    nextTurn(data,resumed.game,b);
    assert.equal(b.result,'win');
    afterBattle(data,resumed);
    flushPendingLoot(data,resumed);
    assert.equal(resumed.run.bossDefeated,true);
    assert.equal(resumed.game.cleared[node.id],1);
    for(const e of foes)assert.equal(resumed.game.catalog.defeats[e.monsterId],1);
  }
});
}

test('裂鏡の剣殿の中ボスは4戦目。再開して7戦目の武王を倒すまで未踏破',()=>{
  const {session,storage}=begin('73');
  let s=session;
  for(let f=1;f<=7;f++){
    assert.equal(s.run.bossDefeated,false);
    startNextBattle(data,s);
    const bosses=s.run.battle.enemies.filter(e=>e.boss).map(e=>e.monsterId);
    assert.deepEqual(bosses,f===4?['map10_fiora']:f===7?['map10_seivan']:[]);
    win(s);
    s=new GameSession({storage});
    normalizeGame(data,s.game,s.run);
  }
  assert.equal(s.run.state,'cleared');
  assert.equal(s.game.cleared.map10_sword_palace,1);
});

test('海王の宮殿と潮紋の水路からヴェナに入り、脈水の洞道を踏破してグラヴィスを開く',()=>{
  for(const [key,dir] of [['26','forward'],['63','left']]){
    const {session:s,storage}=begin(key);
    clear(s);
    const stone=go(s,dir).stoneId;
    assert.equal(stone,'map_stone_11');
    assert.deepEqual(entry(s.game,stone),['74']);
    enterWorldFrontier(data,s,'map11_pulsing_shell',s.run.worldVisit);
    clear(s);
    go(s,'forward');
    assert.equal(s.run.dungeonId,'map11_tidal_tunnel');
    for(const dir of ['left','forward'])assert.equal(exitChoices(data,s.game,s.run).find(e=>e.direction===dir).open,false);
    clear(s);
    assert.equal(go(s,'left').stoneId,'map_stone_16');
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),['74','76']);
    assert.ok(saved.game.worldJourney.stones.includes('map_stone_16'));
  }
});

test('ヴェナの全分岐・温室の植物・拒魔の隔壁の魔法防御と各地点の敵レベルを確認',()=>{
  for(const [from,dir,to] of [['74','left','75'],['74','right','79'],['75','left','77'],
    ['75','forward','78'],['76','forward','77'],['77','forward','78']]){
    const {session:s}=begin(from);
    clear(s);
    go(s,dir);
    assert.equal(s.run.dungeonId,worldNode(data,to).id);
  }
  for(const {id} of worldNode(data,'77').habitat) assert.deepEqual(data.monsters.get(id).types,['plant']);
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===11)){
    for(const id of node.pool){
      const enemy=makeEnemy(live,id,{dungeonId:node.id});
      assert.equal(enemy.star,node.rank,id);
      assert.ok(enemy.lv>node.rank*10-10 && enemy.lv<=node.rank*10,id);
      if(node.key==='78')assert.ok(enemy.res>enemy.def,id);
    }
  }
});

test('生命の培養殿は5戦目の中ボスを倒して再開しても、9戦目の勝利までネクロディアへ進めない',()=>{
  const {session,storage}=begin('79');
  let s=session;
  for(let f=1;f<=9;f++){
    assert.equal(s.run.bossDefeated,false);
    assert.ok(!s.game.cleared.map11_genesis_chamber);
    assert.ok(!s.game.worldJourney.stones.includes('map_stone_18'));
    assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='map_stone_18').open,false);
    startNextBattle(data,s);
    const bosses=s.run.battle.enemies.filter(e=>e.boss).map(e=>e.monsterId);
    assert.deepEqual(bosses,f===5?['map11_meltina']:f===9?['map11_centra']:[]);
    win(s);
    s=new GameSession({storage});
    normalizeGame(data,s.game,s.run);
  }
  assert.equal(s.run.state,'cleared');
  assert.equal(s.game.cleared.map11_genesis_chamber,1);
  assert.equal(go(s,'forward').stoneId,'map_stone_18');
  assert.ok(new GameSession({storage}).game.worldJourney.stones.includes('map_stone_18'));
});

test('雷鳴の稜線と蒼氷の竜洞からガルゼアへ入り、風蝕の岩門で分岐して帰還後にワープできる',()=>{
  for(const [from,dir,to] of [['33','forward','82'],['47','right','84']]){
    const {session:s,storage}=begin(from);
    clear(s);
    const stone=go(s,'left').stoneId;
    assert.equal(stone,'map_stone_12');
    assert.deepEqual(entry(s.game,stone),['80']);
    enterWorldFrontier(data,s,'map12_wind_gate',s.run.worldVisit);
    clear(s);
    go(s,dir);
    assert.equal(s.run.dungeonId,worldNode(data,to).id);
    clear(s);
    if(to==='82'){
      go(s,'forward');
      assert.equal(s.run.dungeonId,'map12_titan_village');
      clear(s);
    }
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),to==='82'?['80','82','83']:['80','84']);
  }
});

test('稲光の峡路は中ボス戦から再開しても6戦目の勝利までクロノアと古巨人の集落への道が閉じている',()=>{
  for(const dir of ['left','forward']){
    const {session,storage}=begin('80');
    let s=session;
    clear(s);
    go(s,'left');
    assert.equal(s.run.dungeonId,'map12_lightning_pass');
    for(let f=1;f<=6;f++){
      assert.ok(!s.run.bossDefeated && !s.game.cleared.map12_lightning_pass);
      assert.ok(!s.game.worldJourney.stones.includes('map_stone_13'));
      const exits=exitChoices(data,s.game,s.run).filter(e=>!e.town);
      assert.deepEqual(exits.map(e=>[e.to,e.open]),[['map_stone_13',false],['83',false]]);
      startNextBattle(data,s);
      s.save();
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      const bosses=s.run.battle.enemies.filter(e=>e.boss).map(e=>e.monsterId);
      assert.deepEqual(bosses,f===3?['map12_barava']:f===6?['map12_volnia']:[]);
      win(s);
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
    }
    assert.equal(s.game.cleared.map12_lightning_pass,1);
    assert.equal(s.game.catalog.defeats.map12_barava,1);
    assert.equal(s.game.catalog.defeats.map12_volnia,1);
    if(dir==='left'){
      assert.equal(go(s,dir).stoneId,'map_stone_13');
      assert.ok(new GameSession({storage}).game.worldJourney.stones.includes('map_stone_13'));
    }else{
      go(s,dir);
      assert.equal(s.run.dungeonId,'map12_titan_village');
    }
  }
});

test('ガルゼアは岩門の高物防、巨人のみの集落、雷と風の攻撃属性、再登場個体の難度を維持する',()=>{
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  const gate=worldNode(data,'80');
  for(const id of ['eq3_sealed_golem','map4_melt_volk']){
    assert.ok(gate.pool.includes(id));
    assert.ok(data.monsters.get(id).dungeons.length>=3);
  }
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===12)){
    for(const {id} of node.habitat){
      const enemy=makeEnemy(live,id,{dungeonId:node.id});
      assert.equal(enemy.star,node.rank,id);
      assert.ok(enemy.lv>node.rank*10-10 && enemy.lv<=node.rank*10,id);
      if(node.key==='80')assert.ok(enemy.def>enemy.res,id);
      if(node.key==='83')assert.deepEqual(data.monsters.get(id).types,['giant']);
      if(node.key==='84'||(node.key==='81'&&id!=='map12_barava')){
        const element=node.key==='81'?'thunder':'wind';
        assert.ok(enemy.skillProfile.skills.some(a=>a.element===element),id);
      }
    }
  }
});

test('星降る泉・氷鏡の湖・稲光の峡路からクロノアに入り、3方向へ続行して訪問済みの地点を保存する',()=>{
  for(const [from,dir,branch,key] of [['34','forward','left','86'],['69','left','forward','87'],['81','left','right','89']]){
    const {session:s,storage}=begin(from);
    clear(s);
    const stone=go(s,dir).stoneId;
    assert.equal(stone,'map_stone_13');
    assert.deepEqual(entry(s.game,stone),['85']);
    enterWorldFrontier(data,s,'map13_lost_ruins',s.run.worldVisit);
    clear(s);
    go(s,branch);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    clear(s);
    if(key==='86')assert.equal(go(s,'left').stoneId,'map_stone_14');
    if(key==='89')assert.equal(s.run.bossDefeated,false);
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),['85',key]);
    if(key==='86')assert.ok(saved.game.worldJourney.stones.includes('map_stone_14'));
  }
});

test('止刻の回廊と双刻の時計塔は最終ボス討伐後に断時の関門へ合流し、中ボス戦後の再開では未踏破',()=>{
  for(const key of ['86','87']){
    const {session:s,storage}=begin(key);
    assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='88').open,false);
    clear(s);
    go(s,'forward');
    assert.equal(s.run.dungeonId,'map13_rift_gate');
    startNextBattle(data,s);
    assert.equal(s.run.battle.enemies.length,1);
    assert.equal(dropRefreshRole(data,s.run.battle.enemies[0]),'strong');
    win(s);
    startNextBattle(data,s);
    assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),['map13_valein']);
    win(s);
    const resumed=new GameSession({storage});
    normalizeGame(data,resumed.game,resumed.run);
    assert.ok(!resumed.run.bossDefeated && !resumed.game.cleared.map13_rift_gate);
    startNextBattle(data,resumed);
    assert.deepEqual(resumed.run.battle.enemies.map(e=>e.monsterId),['map13_tonerio']);
    win(resumed);
    assert.equal(resumed.run.state,'cleared');
    assert.equal(resumed.game.cleared.map13_rift_gate,1);
  }
});

test('断時の関門の初戦2種は強敵の報酬と経験値を使用し、止刻の回廊の行動阻害技には回数制限を設ける',()=>{
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  const gate=worldNode(data,'88');
  for(const [roll,id] of [[0,'map13_felda'],[.99,'map13_alvi']]){
    const enemies=makeEncounter(live,gate.id,1,()=>roll);
    assert.deepEqual(enemies.map(e=>e.monsterId),[id]);
    const enemy=enemies[0];
    assert.equal(enemy.boss,false);
    assert.equal(dropRefreshRole(data,enemy),'strong');
    assert.equal(expeditionBattleAp(data,enemies),18);
    assert.ok(enemy.lv>=88 && enemy.lv<=90);
    const rules=data.balance.rewards.level_based_xp;
    const normal={...data, balance:{...data.balance,rewards:{...data.balance.rewards,
      level_based_xp:{...rules,role_multipliers:{...rules.role_multipliers,strong:1}}}}};
    assert.equal(levelBasedEnemyXp(data,enemy,gate.id),levelBasedEnemyXp(normal,enemy,gate.id)*rules.role_multipliers.strong);
  }
  const statuses=new Set();
  for(const {id} of worldNode(data,'86').habitat){
    for(const skill of data.monsters.get(id).skillProfile.skills){
      for(const a of skill.ailments??[]){
        statuses.add(a.id);
        assert.ok(skill.maxUses<=2 && skill.cooldown>=2 && skill.targets===1);
      }
    }
  }
  assert.deepEqual([...statuses].sort(),['paralysis','stun']);
});

test('天蓋の祭壇と止刻の回廊から万象の前庭に入り、書架・閲覧室の両方から聖廊と記録殿に進める',()=>{
  for(const [from,dir,branch,key,via,direct] of [
    ['35','forward','left','91','left','forward'], ['86','left','forward','92','forward','right']
  ]){
    const {session:s}=begin(from);
    clear(s);
    const stone=go(s,dir).stoneId;
    assert.equal(stone,'map_stone_14');
    assert.deepEqual(entry(s.game,stone),['90']);
    enterWorldFrontier(data,s,'map14_archive_court',s.run.worldVisit);
    clear(s);
    go(s,branch);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    clear(s);
    go(s,via);
    assert.equal(s.run.dungeonId,'map14_radiant_gallery');
    assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='94').open,false);
    clear(s);
    go(s,'forward');
    assert.equal(s.run.dungeonId,'map14_three_rings');
    const alt=begin(key).session;
    clear(alt);
    go(alt,direct);
    assert.equal(alt.run.dungeonId,s.run.dungeonId);
  }
});

function defeatOrders(indices) {
  if (!indices.length) return [[]];
  return indices.flatMap(i=>defeatOrders(indices.filter(j=>j!==i)).map(rest=>[i,...rest]));
}

for(const [key,star,last,ids,items] of [
  ['94',9,5,['map14_ignia','map14_glacia','map14_tonia'],
    ['map14_named_ignia_tome','map14_named_glacia_great_shield','map14_named_tonia_bow']],
  ['112',11,6,['map18_zalvan','map18_dolve','map18_morgna'],
    ['map18_named_zalvan_tome','map18_named_dolve_dagger','map18_named_morgna_great_shield']],
  ['118',12,6,['map19_regva','map19_sein','map19_dolk','map19_verdi'],
    ['map19_named_regva_sword','map19_named_sein_spear','map19_named_dolk_great_shield','map19_named_verdi_charm']]
]) {
const node=worldNode(data,key);
const orders=defeatOrders([...ids.keys()]);
test(node.name+'は全'+orders.length+'通りの撃破順で途中再開でき、個別に討伐・抽選し、APと踏破は1戦分',()=>{
  assert.equal(floorRow(data,node.id,last).bossEscorts,0);
  assert.equal(orders.length,ids.length===4?24:6);
  for(const order of orders){
    const {session,storage}=begin(node.key);
    let s=session;
    for(let f=1;f<last;f++){startNextBattle(data,s);win(s);}
    startNextBattle(data,s);
    const foes=s.run.battle.enemies;
    assert.deepEqual(foes.map(e=>e.monsterId),ids);
    assert.ok(foes.every(e=>e.boss && e.star===star && dropRefreshRole(data,e)==='boss'));
    assert.equal(expeditionBattleAp(data,foes),36);
    const loot=rollBattleLoot(data,s.game,node.id,last,foes,()=>0,{ruleSnapshot:s.run});
    for(const id of items){
      assert.equal(loot.gear.filter(g=>g.id===id).length,1);
    }
    for(const [step,i] of order.entries()){
      const b=s.run.battle;
      b.enemies[i].hp=0;
      b.turn=null;
      b.queue=[{side:'ally',i:0}];
      nextTurn(data,s.game,b);
      if(step===ids.length-1)break;
      assert.ok(!b.result);
      s.save();
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      assert.ok(!s.run.bossDefeated && !s.game.cleared[node.id]);
      assert.deepEqual(s.run.battle.enemies.map(e=>e.hp===0),ids.map((_,j)=>order.indexOf(j)<=step));
    }
    assert.equal(s.run.battle.result,'win');
    afterBattle(data,s);
    flushPendingLoot(data,s);
    assert.equal(s.run.bossDefeated,true);
    assert.equal(s.game.cleared[node.id],1);
    for(const id of ids)assert.equal(s.game.catalog.defeats[id],1);
  }
});
}

test('同時ボスの指定漏れ、重複、不正な形式と通常敵の混在を登録時に検出する',()=>{
  for(const patch of [{coBosses:[]},{coBosses:'map14_glacia'},{coBoss:'map14_tonia'},
    {coBosses:['map14_glacia']},{coBosses:['map14_glacia','map14_glacia']},
    {coBosses:['map14_glacia','map14_orti'],enemies:['map14_ignia','map14_glacia','map14_orti'],
      displayOrder:['map14_glacia','map14_ignia','map14_orti']}]){
    const node=structuredClone(worldNode(data,'94'));
    Object.assign(node.fixedBattles[5],patch);
    const config={version:2,nodes:[node],startStone:stone,stones:[{id:stone,entries:[]}]};
    const copy={...data,dungeons:new Map(data.dungeons),dropTables:new Map(data.dropTables)};
    copy.dungeons.delete(node.id);
    assert.throws(()=>installWorldData(copy,config),/同時出現ボス|戦闘番号/);
  }
});

test('禁書の深庫は3戦目の中ボス撃破後に再開し、7戦目勝利でユグドラへの出口を開く',()=>{
  const {session,storage}=begin('90');
  let s=session;
  clear(s);
  go(s,'right');
  assert.equal(s.run.dungeonId,'map14_forbidden_vault');
  for(let f=1;f<=7;f++){
    assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='map_stone_17').open,false);
    startNextBattle(data,s);
    if(f===3||f===7)assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),[f===3?'map14_garone':'map14_eldris']);
    win(s);
    if(f===3){
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      assert.ok(!s.run.bossDefeated && !s.game.cleared.map14_forbidden_vault);
    }
  }
  assert.equal(go(s,'forward').stoneId,'map_stone_17');
  returnToTown(data,s);
  assert.ok(new GameSession({storage}).game.worldJourney.stones.includes('map_stone_17'));
});

test('禁言の書架では沈黙と封印を単体・回数制限つきで使い、結界の閲覧室は魔法防御が高い',()=>{
  const statuses=new Set();
  for(const {id} of worldNode(data,'91').habitat){
    for(const skill of data.monsters.get(id).skillProfile.skills){
      for(const a of skill.ailments??[]){
        statuses.add(a.id);
        assert.ok(skill.maxUses<=2 && skill.cooldown>=2 && skill.targets===1);
      }
    }
  }
  assert.deepEqual([...statuses].sort(),['seal','silence']);
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  const hall=worldNode(live,'92');
  for(const {id} of hall.habitat){
    const foe=makeEnemy(live,id,{dungeonId:hall.id});
    assert.ok(foe.res>foe.def,id);
  }
});

test('廃棄された工廠からアルケミアに入り、荒地・地炉の全出口は各最終ボスの撃破後に開く',()=>{
  for(const [key,stone] of [['96','map_stone_16'],['97','map_stone_19']]){
    const {session:s,storage}=begin('38');
    clear(s);
    const arrival=go(s,'left').stoneId;
    assert.equal(arrival,'map_stone_15');
    assert.deepEqual(entry(s.game,arrival),['96']);
    enterWorldFrontier(data,s,'map15_mutant_waste',s.run.worldVisit);
    if(key==='97'){
      clear(s);
      go(s,'forward');
    }
    const site=worldNode(data,key);
    assert.equal(s.run.dungeonId,site.id);
    const branches=()=>exitChoices(data,s.game,s.run).filter(e=>!e.town);
    assert.deepEqual(branches().map(e=>[e.to,e.open]),site.exits.map(e=>[e.to,false]));
    clear(s);
    assert.deepEqual(branches().map(e=>[e.to,e.open]),site.exits.map(e=>[e.to,true]));
    assert.equal(go(s,'left').stoneId,stone);
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.ok(saved.game.worldJourney.stones.includes(stone));
    assert.deepEqual(entry(saved.game,arrival),key==='96'?['96']:['96','97']);
  }
});

test('錬成の地炉から自律兵器工房へ直行でき、実験場経由でも同じ中枢に到達する',()=>{
  for(const dir of ['right','forward']){
    const {session:s}=begin('97');
    clear(s);
    go(s,dir);
    if(dir==='forward'){
      assert.equal(s.run.dungeonId,'map15_scorched_lab');
      clear(s);
      assert.equal(s.run.bossDefeated,false);
      go(s,'forward');
    }
    assert.equal(s.run.dungeonId,'map15_automaton_works');
    for(let f=1;f<=6;f++){
      startNextBattle(data,s);
      for(const foe of s.run.battle.enemies)assert.deepEqual(data.monsters.get(foe.monsterId).types,['machine']);
      if(f===6)assert.deepEqual(s.run.battle.enemies.map(e=>e.monsterId),['map15_axion']);
      win(s);
    }
    assert.equal(s.run.state,'cleared');
  }
});

test('紅蓮の錬窯の3桁の地点キーは中ボス後の再開と踏破後のワープでも保たれる',()=>{
  const {session,storage}=begin('96');
  clear(session);
  go(session,'right');
  let s=session;
  assert.equal(s.run.dungeonId,'map15_crimson_kiln');
  for(let f=1;f<=8;f++){
    startNextBattle(data,s);
    const foes=s.run.battle.enemies;
    if(f===4||f===8)assert.deepEqual(foes.map(e=>e.monsterId),[f===4?'map15_verdona':'map15_ignelard']);
    win(s);
    if(f===4){
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      assert.equal(s.run.floor,5);
      assert.ok(!s.run.bossDefeated && !s.game.cleared.map15_crimson_kiln);
    }
  }
  assert.equal(s.game.cleared.map15_crimson_kiln,1);
  returnToTown(data,s);
  const saved=new GameSession({storage});
  const worldStoneId='map_stone_15';
  assert.ok(entry(saved.game,worldStoneId).includes('100'));
  startRun(data,saved,{worldStoneId,dungeonId:'map15_crimson_kiln',stoneId:'00',seed:8642});
  assert.equal(saved.run.dungeonId,worldNode(data,'100').id);
});

test('実験場の火傷と魔力漏出は単体・回数制限付き。再登場個体は図鑑を共有し配置先の★を使う',()=>{
  const statuses=new Set();
  for(const {id} of worldNode(data,'98').habitat){
    for(const skill of data.monsters.get(id).skillProfile.skills){
      for(const a of skill.ailments??[]){
        statuses.add(a.id);
        assert.ok(skill.maxUses<=2 && skill.cooldown>=2 && skill.targets===1);
      }
    }
  }
  assert.deepEqual([...statuses].sort(),['burn','weaken']);
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const [id,keys] of [['eq3_sealed_moth',['55','96']],['map15_grana',['96','97']],
    ['map15_barne',['97','98']],['map15_zarhe',['98','100']],['map15_valx',['99','100']]]){
    const monsters=keys.map(key=>{
      const n=worldNode(live,key);
      assert.ok(live.monsters.get(id).dungeons.includes(n.id));
      const enemy=makeEnemy(live,id,{dungeonId:n.id});
      assert.equal(enemy.star,n.rank);
      return enemy;
    });
    assert.equal(monsters[0].monsterId,monsters[1].monsterId);
    if(id==='eq3_sealed_moth')assert.equal(monsters[0].lv,monsters[1].lv);
    else assert.ok(monsters[1].lv>monsters[0].lv);
  }
});

test('グラヴィスへは3経路から続行でき、逆さ岩原の各分岐と再訪先を保存する',()=>{
  for(const [from,dir,branch,key] of [['44','forward','left','102'],['76','left','forward','103'],['96','left','right','105']]){
    const {session:s,storage}=begin(from);
    clear(s);
    const stone=go(s,dir).stoneId;
    assert.equal(stone,'map_stone_16');
    assert.deepEqual(entry(s.game,stone),['101']);
    enterWorldFrontier(data,s,'map16_inverted_mesa',s.run.worldVisit);
    clear(s);
    assert.equal(s.run.bossDefeated,false);
    go(s,branch);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    clear(s);
    returnToTown(data,s);
    assert.deepEqual(entry(new GameSession({storage}).game,stone),['101',key]);
  }
});

test('岩機の門と落界の石段はボス討伐後に竜底へ合流し、岩機の門の左はアストレアの転移石を開く',()=>{
  for(const [key,dir] of [['102','left'],['102','forward'],['103','forward']]){
    const {session:s,storage}=begin(key);
    const exits=()=>exitChoices(data,s.game,s.run).filter(e=>!e.town);
    assert.deepEqual(exits().map(e=>[e.to,e.open]),key==='102'?[['map_stone_20',false],['104',false]]:[['104',false]]);
    clear(s);
    assert.ok(exits().every(e=>e.open));
    const next=go(s,dir);
    if(dir==='left'){
      assert.equal(next.stoneId,'map_stone_20');
      returnToTown(data,s);
      const saved=new GameSession({storage});
      assert.ok(saved.game.worldJourney.stones.includes('map_stone_20'));
      assert.deepEqual(entry(saved.game,'map_stone_20'),['120']);
    }else{
      assert.equal(s.run.dungeonId,'map16_shadow_depths');
      clear(s);
      assert.equal(s.game.catalog.defeats.map16_noctalis,1);
    }
  }
});

test('地殻の反転門の初戦は強敵単独。中ボス撃破直後の再開ではネクロディアへの道はまだ開かない',()=>{
  const node=worldNode(data,'105'),pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const [roll,id] of [[0,'map16_ragul'],[.99,'map16_egne']]){
    const enemies=makeEncounter(live,node.id,1,()=>roll);
    assert.deepEqual(enemies.map(e=>e.monsterId),[id]);
    assert.equal(dropRefreshRole(data,enemies[0]),'strong');
    assert.equal(expeditionBattleAp(data,enemies),18);
    assert.ok(!enemies[0].boss && enemies[0].lv>=98 && enemies[0].lv<=100);
  }
  const {session,storage}=begin('105');
  let s=session;
  const exit=()=>exitChoices(data,s.game,s.run).find(e=>e.to==='map_stone_18');
  for(let f=1;f<=3;f++){
    assert.equal(exit().open,false);
    startNextBattle(data,s);
    const enemies=s.run.battle.enemies;
    assert.equal(enemies.length,1);
    if(f>1)assert.equal(enemies[0].monsterId,f===2?'map16_regna':'map16_galzea');
    assert.equal(expeditionBattleAp(data,enemies),[18,24,36][f-1]);
    win(s);
    if(f===2){
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
      assert.equal(s.run.floor,3);
      assert.ok(!s.run.bossDefeated && !s.game.cleared[node.id]);
      assert.ok(!s.game.worldJourney.stones.includes('map_stone_18'));
    }
  }
  assert.equal(s.game.cleared[node.id],1);
  assert.equal(exit().open,true);
  assert.equal(go(s,'forward').stoneId,'map_stone_18');
  assert.ok(new GameSession({storage}).game.worldJourney.stones.includes('map_stone_18'));
});

test('グラヴィスの岩機は高物防のゴーレム、石段は打撃、竜底は闇。既存の封竜の能力と図鑑を共有する',()=>{
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const key of ['102','103','104']){
    const node=worldNode(live,key);
    for(const {id} of node.habitat){
      const enemy=makeEnemy(live,id,{dungeonId:node.id,boss:node.bossId===id});
      assert.equal(enemy.star,node.rank);
      if(key==='102'){
        assert.deepEqual(live.monsters.get(id).types,['golem']);
        assert.ok(enemy.def>enemy.res,id);
      }else{
        assert.ok(enemy.skillProfile.skills.some(a=>a.element===(key==='103'?'blunt':'dark')),id);
      }
    }
  }
  const sealed='eq3_sealed_dragon';
  const dragon=key=>makeEnemy(live,sealed,{dungeonId:worldNode(live,key).id});
  const stats=e=>[e.monsterId,e.star,e.lv,e.maxHp,e.str,e.mag,e.def,e.res,e.spd];
  assert.deepEqual(stats(dragon('45')),stats(dragon('101')));
  assert.ok(live.monsters.get(sealed).dungeons.includes('map16_inverted_mesa'));
});

test('ユグドラの両入口で旧遠征からも★11・12に進み、神獣の苑からの三分岐と合流を記録する',()=>{
  for(const [from,branch,key] of [['57','left','107'],['95','forward','108'],['57','right','109']]){
    const {session:s,storage}=begin(from);
    delete s.run.enemyStatRevisions[11];
    delete s.run.enemyStatRevisions[12];
    clear(s);
    const stone=go(s,'forward').stoneId;
    assert.equal(stone,'map_stone_17');
    assert.deepEqual(entry(s.game,stone),['106']);
    enterWorldFrontier(data,s,'map17_sacred_garden',s.run.worldVisit);
    assert.equal(s.run.enemyStatRevisions[11],data.encounterStatPreview.active[11]);
    clear(s);
    go(s,branch);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    if(key==='107')assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='110').open,false);
    clear(s);
    assert.equal(s.run.bossDefeated,key==='107');
    if(key==='109'){
      assert.deepEqual(worldNode(data,key).exits,[]);
    }else{
      go(s,'forward');
      assert.equal(s.run.dungeonId,'map17_origin_tree');
      clear(s);
    }
    assert.equal(s.run.enemyStatRevisions[12],data.encounterStatPreview.active[12]);
    returnToTown(data,s);
    assert.ok(entry(new GameSession({storage}).game,stone).includes(key));
  }
});

for(const [key,stone,site,mid,final] of [
  ['110','map_stone_17','map17_origin_tree','map17_ilmera','map17_arcelion'],
  ['115','map_stone_18','map18_end_sanctum','map18_elmuda','map18_zolmadia']
]) {
test(worldNode(data,key).name+'は5戦目の中ボス後に6戦目で再開し、10戦目の最終ボス撃破で踏破する',()=>{
  const {session,storage}=begin(key);
  let s=session;
  for(let floor=1;floor<=10;floor++){
    assert.equal(s.run.floor,floor);
    assert.ok(!s.run.bossDefeated && !s.game.cleared[site]);
    startNextBattle(data,s);
    const foes=s.run.battle.enemies;
    assert.ok(foes.every(e=>e.star===12 && e.lv>=111 && e.lv<=120));
    if(floor===5||floor===10)assert.deepEqual(foes.map(e=>e.monsterId),[floor===5?mid:final]);
    else assert.ok(foes.every(e=>!e.boss));
    win(s);
    if(floor===5){
      s=new GameSession({storage});
      normalizeGame(data,s.game,s.run);
    }
  }
  assert.equal(s.run.state,'cleared');
  assert.equal(s.game.cleared[site],1);
  assert.equal(s.game.catalog.defeats[mid],1);
  assert.equal(s.game.catalog.defeats[final],1);
  returnToTown(data,s);
  assert.ok(entry(new GameSession({storage}).game,stone).includes(key));
});
}

test('神獣の苑と万獣の原は単一種族、永霜の原野は全種が氷技を持ち、再登場個体は★別の能力を持つ',()=>{
  for(const [key,type] of [['106','divine_beast'],['107','beast']]){
    for(const {id} of worldNode(data,key).habitat)assert.deepEqual(data.monsters.get(id).types,[type]);
  }
  for(const {id} of worldNode(data,'109').habitat){
    assert.ok(data.monsters.get(id).skillProfile.skills.some(s=>s.element==='ice'),id);
  }
  for(const id of ['ceres','arcelis','elgaia','boldor','yuric','orvina']){
    const m=data.monsters.get('map17_'+id);
    assert.equal(m.dungeons.length,2);
    const pin={};
    pinEnemyStatPreview(data,pin);
    const live=worldDataForRun(data,pin);
    const pair=m.dungeons.map(dungeonId=>makeEnemy(live,m.id,{dungeonId}));
    assert.ok(pair[0].lv<=110 && pair[1].lv>110 && pair[1].maxHp>pair[0].maxHp);
  }
});

test('生命の培養殿・地殻の反転門からネクロディアへ到達し、軍墓と墓標は祭殿に合流、城郭は帰還する',()=>{
  for(const [from,branch,key] of [['79','left','112'],['105','forward','113'],['79','right','114']]){
    const {session:s,storage}=begin(from);
    clear(s);
    const stone=go(s,'forward').stoneId;
    assert.equal(stone,'map_stone_18');
    assert.deepEqual(entry(s.game,stone),['111']);
    enterWorldFrontier(data,s,'map18_dead_wastes',s.run.worldVisit);
    clear(s);
    go(s,branch);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    if(key==='112')assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='115').open,false);
    clear(s);
    assert.equal(s.run.bossDefeated,key==='112');
    if(key==='114')assert.deepEqual(worldNode(data,key).exits,[]);
    else {
      go(s,'forward');
      assert.equal(s.run.dungeonId,'map18_end_sanctum');
      clear(s);
    }
    returnToTown(data,s);
    assert.ok(entry(new GameSession({storage}).game,stone).includes(key));
  }
});

test('軍墓はアンデッド、城郭は悪魔のみ。終刻の墓標では宣告と呪いの使い手が同時に出ない',()=>{
  for(const [key,type] of [['112','undead'],['114','demon']]){
    for(const {id} of worldNode(data,key).habitat)assert.deepEqual(data.monsters.get(id).types,[type]);
  }
  const statuses=new Set();
  for(const key of ['113','114']){
    for(const section of worldNode(data,key).sections)for(const p of section.formation.patterns){
      const skills=p.enemies.flatMap(id=>data.monsters.get(id).skillProfile.skills)
        .filter(s=>['doom','curse'].includes(s.status));
      if(key==='113')assert.equal(skills.length,1,p.id);
      assert.ok(skills.length<=1,p.id);
      for(const skill of skills){
        statuses.add(skill.status);
        assert.equal(skill.targets,1);
        assert.equal(skill.maxUses,1);
        assert.equal(skill.when.targetLacks,skill.status);
        assert.ok(skill.when.fromRound>=2);
      }
    }
  }
  assert.deepEqual(statuses,new Set(['doom','curse']));
});

test('亡灯・残影・終印は同一図鑑のまま★11から★12へ強化、亡鉄はアンデッドと機械を兼ねる',()=>{
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const id of ['map18_erno','map18_vels','map18_negrem']){
    const m=live.monsters.get(id);
    assert.equal(m.dungeons.length,2);
    const [a,b]=m.dungeons.map(dungeonId=>makeEnemy(live,id,{dungeonId}));
    assert.equal(a.star,11);
    assert.equal(b.star,12);
    assert.ok(a.lv<=110 && b.lv>110 && a.maxHp<b.maxHp);
  }
  assert.deepEqual(live.monsters.get('map18_dolgrey').types,['undead','machine']);
});

test('錬成の地炉から戦域へ進み、戦野の左は陣地、直進は戦砦。戦将を倒すと決戦場に進める',()=>{
  for(const [dir,key] of [['left','117'],['forward','118']]){
    const {session:s,storage}=begin('97');
    assert.deepEqual(entry(s.game,'map_stone_19'),[]);
    clear(s);
    const stone=go(s,'left').stoneId;
    assert.equal(stone,'map_stone_19');
    assert.deepEqual(entry(s.game,stone),['116']);
    enterWorldFrontier(data,s,'map19_iron_field',s.run.worldVisit);
    clear(s);
    go(s,dir);
    assert.equal(s.run.dungeonId,worldNode(data,key).id);
    if(key==='118')assert.equal(exitChoices(data,s.game,s.run).find(e=>e.to==='119').open,false);
    clear(s);
    if(key==='117')assert.deepEqual(worldNode(data,key).exits,[]);
    else {
      go(s,'forward');
      assert.equal(s.run.dungeonId,'map19_last_arena');
      clear(s);
    }
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),key==='117'?['116','117']:['116','118','119']);
  }
});

test('永劫の決戦場は通常戦なしの2連戦。中ボス撃破で中断し、戦王に勝って初めて踏破する',()=>{
  const node=worldNode(data,'119');
  assert.deepEqual(node.sections,[]);
  assert.equal(node.battles,2);
  const {session:s,storage}=begin('119');
  startNextBattle(data,s);
  assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,dropRefreshRole(data,e)]),[['map19_balzark','midboss']]);
  win(s);
  const resumed=new GameSession({storage});
  normalizeGame(data,resumed.game,resumed.run);
  assert.equal(resumed.run.floor,2);
  assert.ok(!resumed.run.bossDefeated && !resumed.game.cleared[node.id]);
  startNextBattle(data,resumed);
  assert.deepEqual(resumed.run.battle.enemies.map(e=>[e.monsterId,dropRefreshRole(data,e)]),[['map19_arvel','boss']]);
  win(resumed);
  assert.equal(resumed.run.state,'cleared');
  assert.equal(resumed.game.cleared[node.id],1);
  assert.equal(resumed.game.catalog.defeats.map19_balzark,1);
  assert.equal(resumed.game.catalog.defeats.map19_arvel,1);
});

test('陣地は人型のみ、戦砦の通常敵は全員斬撃持ち。銀弓と刃輪機は★別に能力を切り替える',()=>{
  for(const {id} of worldNode(data,'117').habitat)assert.deepEqual(data.monsters.get(id).types,['humanoid']);
  for(const id of worldNode(data,'118').pool){
    assert.ok(data.monsters.get(id).skillProfile.skills.some(s=>s.element==='slash'),id);
  }
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const [id,key] of [['map19_valt','117'],['map19_baldia','118']]){
    const [a,b]=['116',key].map(k=>makeEnemy(live,id,{dungeonId:worldNode(data,k).id}));
    assert.equal(a.star,11);
    assert.equal(b.star,12);
    assert.ok(a.lv<=110 && b.lv>110 && a.maxHp<b.maxHp);
  }
});

test('岩機の門から星屑の漂域へ入り、3方向とも別々に踏破・帰還して入場した地点だけ再訪できる',()=>{
  for(const [direction,key,boss] of [['left','121',null],['forward','122','map20_ornesia'],['right','123','map20_elnagis']]){
    const {session:s,storage}=begin('102');
    assert.deepEqual(entry(s.game,'map_stone_20'),[]);
    clear(s);
    const stone=go(s,'left').stoneId;
    enterWorldFrontier(data,s,'map20_stardust_drift',s.run.worldVisit);
    clear(s);
    assert.deepEqual(entry(s.game,stone),['120']);
    go(s,direction);
    const node=worldNode(data,key);
    assert.equal(s.run.dungeonId,node.id);
    assert.deepEqual(node.exits,[]);
    assert.equal(node.bossId,boss);
    clear(s);
    if(boss)assert.equal(s.game.catalog.defeats[boss],1);
    returnToTown(data,s);
    const saved=new GameSession({storage});
    assert.deepEqual(entry(saved.game,stone),['120',key]);
    assert.equal(saved.game.cleared[node.id],1);
  }
});

test('虚星の深奥は5戦目の中ボス撃破後に6戦目から再開し、9戦目の勝利で踏破する',()=>{
  const {session:s,storage}=begin('122');
  const node=worldNode(data,'122');
  for(let i=1;i<=5;i++){
    startNextBattle(data,s);
    if(i===5)assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,dropRefreshRole(data,e)]),[['map20_arachno','midboss']]);
    win(s);
  }
  const resumed=new GameSession({storage});
  normalizeGame(data,resumed.game,resumed.run);
  assert.equal(resumed.run.floor,6);
  assert.equal(resumed.game.catalog.defeats.map20_arachno,1);
  for(let i=6;i<=9;i++){
    assert.ok(!resumed.run.bossDefeated && !resumed.game.cleared[node.id]);
    startNextBattle(data,resumed);
    if(i===9)assert.deepEqual(resumed.run.battle.enemies.map(e=>[e.monsterId,dropRefreshRole(data,e)]),[['map20_ornesia','boss']]);
    win(resumed);
  }
  assert.equal(resumed.run.state,'cleared');
  assert.equal(resumed.game.cleared[node.id],1);
});

test('星巣は賞金首も異形、竜域は全員が無属性攻撃を持つ竜。最終竜は全技が無属性',()=>{
  for(const {id} of worldNode(data,'121').habitat)assert.deepEqual(data.monsters.get(id).types,['aberration']);
  const node=worldNode(data,'123');
  assert.equal(node.battles,8);
  for(const {id} of node.habitat){
    const m=data.monsters.get(id);
    assert.deepEqual(m.types,['dragon']);
    assert.ok(m.skillProfile.skills.some(a=>a.element==='none'),id);
  }
  assert.ok(data.monsters.get(node.bossId).skillProfile.skills.every(a=>a.element==='none'));
});

test('虚星の深奥は各通常編成に妨害役がいて混乱役は最大1体。単体の状態技は2巡目以降に各1回だけ',()=>{
  const statuses=new Set();
  for(const section of worldNode(data,'122').sections)for(const p of section.formation.patterns){
    const skills=p.enemies.flatMap(id=>data.monsters.get(id).skillProfile.skills).filter(s=>s.status);
    assert.ok(skills.length>0,p.id);
    assert.ok(skills.filter(s=>s.status==='confusion').length<=1,p.id);
    for(const skill of skills){
      statuses.add(skill.status);
      assert.equal(skill.targets,1);
      assert.equal(skill.maxUses,1);
      assert.equal(skill.when.targetLacks,skill.status);
      assert.ok(skill.when.fromRound>=2);
    }
  }
  assert.deepEqual(statuses,new Set(['fear','confusion','weaken']));
  assert.equal(data.statusEffects.get('weaken').kind,'mp_drain');
  const pin={};
  pinEnemyStatPreview(data,pin);
  const live=worldDataForRun(data,pin);
  for(const id of ['map20_ishel','map20_balgoa']){
    const [a,b]=live.monsters.get(id).dungeons.map(dungeonId=>makeEnemy(live,id,{dungeonId}));
    assert.ok(a.lv<=110 && b.lv>110 && b.maxHp>a.maxHp);
  }
});
