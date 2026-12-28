import { readLegacyRulesJson } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {readCsv,readJson,seededRng,MemoryStorage} from './helpers.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {craft,canCraft,enchant,reroll} from '../verification/legacy-adventure-v3/workshop.js';
import {makeGear,weaponPower,spellPower,scytheSpellPower,armorPieceValue,computeStats} from '../js/character.js';
import {equipmentBaseMultiplier} from '../js/equipment-scaling.js';
import {uniqueCandidates} from '../js/enchantment-roll.js';
import {convertMaterials} from '../js/essences.js';
import {parseAmounts} from '../js/csv.js';
import {GameSession} from '../js/save.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../js/battle.js';
import {materialsForEnemy} from '../js/loot.js';
const data=buildGameData(Object.fromEntries(Object.entries(GAME_FILES).map(([k,n])=>[k,n.endsWith('.json')?readLegacyRulesJson(n):readCsv(n).rows])));
const early=data.recipes.filter(r=>Number(r.workshop_rank)<=3);
const authoredBossRecipes=new Map([
 ['cr5_thorn_ward_cloak',['15','map1_castle_lord','map1_thorn_crown_shard','essence_soul_2',2]],
 ['cr2_nox_requiem_staff',['05','map2_catacombs_nox','map2_nox_candle_wick','essence_soul_1',1]],
 ['cr3_sylvan_guard_armor',['12','map2_gate_sylvan','map2_sylvan_heartwood','essence_life_1',1]],
 ['cr_map3_coral_armguard',['20','map3_coral_shelka','map3_coral_shelka_core','essence_life_1',1]],
 ['cr_map3_drowned_robe',['24','map3_city_neris','map3_city_neris_core','essence_soul_2',2]],
 ['cr_map3_moon_earring',['25','map3_altar_selene','map3_altar_selene_core','essence_spirit_2',2]],
 ['cr_map3_tide_chest',['26','map3_palace_neptos','map3_palace_neptos_core','essence_water_2',2]],
 ['cr_map4_lightning_gun',['33','map4_ridge_zaig','map4_ridge_zaig_core','essence_thunder_2',2]],
 ['cr_map4_starweave',['34','map4_spring_aster','map4_spring_aster_core','essence_soul_2',2]],
 ['cr_map4_canopy_helm',['35','map4_canopy_caeloth','map4_canopy_caeloth_core','essence_light_2',2]],
 ['cr_map4_primordial_mail',['36','map4_den_ryuzan','map4_den_ryuzan_core','essence_beast_dragon_2',2]],
 ['cr_map5_breach_hammer',['38','map5_foundry_bastion','map5_foundry_bastion_core','essence_machine_2',2]],
 ['cr_map5_drive_spear',['42','map5_tower_arkon','map5_tower_arkon_core','essence_machine_2',2]],
 ['cr_map5_mechanism_talisman',['44','map5_core_lumegis','map5_core_lumegis_core','essence_machine_2',2]],
 ['cr_map5_nullcloak',['45','map5_null_azravel','map5_null_azravel_core','essence_humanoid_demon_3',2]],
]);
const earlyOriginal=early.filter(r=>r.slot!=='shield'&&!authoredBossRecipes.has(r.id));
const tunedRecipes=new Set(['tidal_sword','obsidian_sword','craft_dagger_s4','craft_spear_s4','craft_tome_s4',
 'craft_axe_s4','craft_fist_s4','craft_staff_s4','craft_whip_s4','craft_ring_4_s4','craft_necklace_5_s4','craft_axe_s6','craft_hammer_s6']);
function type(r){return r.weapon_type || (r.armor_weight ? r.armor_weight+'_'+r.slot:r.base_equipment_id.split('_t')[0]);}
const fresh=()=>{const g=createNewGame(data,defaultPartySpecs(data));g.gold=1e9;g.facilities.workshop=11;g.storage.materials={};g.storage.gear=[];return g;};
function supply(g,r){for(const {id,count} of parseAmounts(r.materials))g.storage.materials[id]=(g.storage.materials[id]??0)+count;}

test('既存の序盤90件は★1の全30種類と★2〜3の各種類1〜3件を維持し、候補は4つ',()=>{
 assert.equal(earlyOriginal.length,90);
 const first=earlyOriginal.filter(r=>r.workshop_rank==='1');assert.equal(first.length,30);assert.equal(new Set(first.map(type)).size,30);
 assert.equal(first.filter(r=>r.slot==='weapon').length,16);
 for(const r of first){const count=earlyOriginal.filter(x=>type(x)===type(r)&&Number(x.workshop_rank)>1).length;assert.ok(count>=1&&count<=3,type(r));}
 for(const r of earlyOriginal)assert.equal(Object.keys(uniqueCandidates(data,data.equipment.get(r.id))).length,4,r.id);
});
function checkEarlyMaterials(routes, recipes) {
 const active=new Set(routes.nodes.flatMap(n=>[...n.pool,n.bossId]));
 for(const r of recipes)for(const {id} of parseAmounts(r.materials)){
  const m=data.materials.get(id);assert.ok(m,id);
  if(m.kind==='essence'){
   const sources=Object.entries(data.essences.conversions).filter(([,e])=>e===id).map(([id])=>data.monsters.get(data.materials.get(id).sourceMonster)).filter(m=>active.has(m.id));
   assert.ok(sources.length,id);if(r.workshop_rank==='1')assert.ok(sources.some(m=>m.season==='all'&&m.role!=='boss'),id);
  }else{
   const monster=data.monsters.get(m.sourceMonster);assert.ok(active.has(monster.id),id);
   if(r.workshop_rank==='1'){assert.equal(monster.season,'all',id);assert.equal(monster.role,'normal',id);}
  }
 }
}
test('MAP1で★1の製作素材を通年入手できる。7地点版は★1〜2の供給を保持する', () => {
 checkEarlyMaterials(data.worldRoutes, earlyOriginal.filter(r => Number(r.workshop_rank) === 1));
 checkEarlyMaterials(data.previousWorldRoutes, earlyOriginal.filter(r => Number(r.workshop_rank) <= 2));
});
test('旧地図では従来どおり★1〜3の製作素材を入手できる', () => {
 checkEarlyMaterials(data.legacyWorldRoutes, earlyOriginal);
});
test('直接使用はレア・季節限定レア・ボス由来。既存の属性武器は同属性のエッセンスを要求',()=>{
 for(const r of data.recipes){
  const def=data.equipment.get(r.id),needs=parseAmounts(r.materials);
  for(const {id,count} of needs){assert.ok(count>0);const m=data.materials.get(id);assert.ok(['rare','season_rare','boss','essence'].includes(m.kind),`${r.id} ${id}`);
   if(m.kind==='boss'){const mon=data.monsters.get(m.sourceMonster);assert.equal(mon.role,'boss');assert.ok(mon.materialCommon===id||data.rewardProfiles[mon.id]?.guaranteed?.id===id,id);assert.equal(data.essences.conversions[id],undefined);}
  }
  const element=r.added_element||(def.kind==='fan'?'wind':'');
  if(element&&!authoredBossRecipes.has(r.id))assert.ok(needs.some(n=>n.id===`essence_${element}_${Math.ceil(def.star/3)}`&&n.count===(tunedRecipes.has(r.id)?2:1)),r.id);
  assert.equal(r.derive_from,'');
 }
});
test('MAP1〜5の新ボス製作品15件は配置先のボスが確定で素材を落とし、仕様どおりの専用素材とエッセンスを消費する',()=>{
 for(const [recipeId,[site,monsterId,materialId,essenceId,essenceCount]] of authoredBossRecipes){
  const node=data.worldRoutes.nodes.find(n=>n.key===site);
  assert.ok(Object.values(node.fixedBattles??{}).some(fight=>fight.boss===monsterId),site);
  const enemy=makeEnemy(data,monsterId,{dungeonId:node.id,boss:true});
  const material=data.materials.get(materialId);
  assert.equal(material.kind,'boss',recipeId);
  assert.equal(material.sourceMonster,monsterId,recipeId);
  assert.deepEqual(materialsForEnemy(data,node.id,enemy,()=>0.99999)
    .filter(d=>d.id===materialId),[{id:materialId,count:2}],recipeId);
  const r=data.recipes.find(x=>x.id===recipeId);
  assert.deepEqual(parseAmounts(r.materials),[{id:materialId,count:3},{id:essenceId,count:essenceCount}],recipeId);
  const candidateCount=Object.keys(uniqueCandidates(data,data.equipment.get(recipeId))).length;
  assert.ok(candidateCount>=4,recipeId);
 }
 // 鎮魂の杖は光属性が持ち味だが、特記の霊魂エッセンスで製作する。
 assert.equal(data.equipment.get('cr2_nox_requiem_staff').addedElement,'light');
});
test('雷穿ちの銃は付与なしでも雷弱点に効き、天護りの兜は重装頭部で盾ではない',()=>{
 const gun=data.equipment.get('cr_map4_lightning_gun'), helm=data.equipment.get('cr_map4_canopy_helm');
 assert.deepEqual([gun.kind,gun.slot,gun.addedElement],['gun','weapon','thunder']);
 assert.deepEqual([helm.slot,helm.armorWeight],['head','heavy']);
 assert.ok(!data.weaponTypes.has('shield'));
 assert.notEqual(helm.kind,'shield');
 function damage(withThunder,seed) {
  const local={...data,equipment:new Map(data.equipment)};
  if(!withThunder)local.equipment.set(gun.id,{...gun,addedElement:null});
  const game=fresh(), member=game.party[0];
  member.equip.weapon=makeGear(game,gun.id,{affixes:{}});
  member.equip.offhand=null;
  const enemy=makeEnemy(local,'slime');
  Object.assign(enemy,{hp:100000,maxHp:100000,weak:['thunder'],resist:[],strongWeak:[],immune:[],spd:0});
  const battle=createBattle(local,game,{enemies:[enemy],seed});
  battle.turn={side:'ally',i:0};
  setPending(battle,{type:'attack',target:0},{});
  resolvePending(local,game,battle,true);
  return 100000-battle.enemies[0].hp;
 }
 const pairs=[5,11,23,61,97].map(seed=>[damage(true,seed),damage(false,seed)]);
 assert.ok(pairs.some(([charged,plain])=>plain>0&&charged>plain),JSON.stringify(pairs));
 assert.ok(pairs.every(([charged,plain])=>charged>=plain),JSON.stringify(pairs));
});
test('季節限定レアは1個で製作、通常素材のまとめ変換でもレシピの直接素材は失わない',()=>{
 const g=fresh();
 for(const r of early)for(const {id,count} of parseAmounts(r.materials)){const m=data.materials.get(id);if(m.kind==='season_rare')assert.equal(count,1,r.id);if(m.kind!=='essence')g.storage.materials[id]=Math.max(g.storage.materials[id]??0,count);}
 const before={...g.storage.materials};
 for(const id of ['goblin_mat','fire_lizard_mat','pollen_bug_mat'])g.storage.materials[id]=5;
 convertMaterials(data,g);
 for(const [id,n] of Object.entries(before))assert.equal(g.storage.materials[id],n,id);
 assert.equal(g.storage.materials.essence_fire_1,1);
 assert.equal(early.find(r=>r.id==='cr1_dagger').materials,'poison_cap_rare:1|essence_life_1:1');
 assert.ok(data.equipment.get('cr2_staff_summer').fixedEffects.HEAL_POWER>data.equipment.get('cr2_staff').fixedEffects.HEAL_POWER);
});
test('全専用レシピは素体不要で製作でき、手持ちの装備・付与効果を消費も継承もしない',()=>{
 for(const r of data.recipes){const g=fresh();const old=makeGear(g,'sword_t1',{affixes:{STR:999}});old.crafted=true;g.storage.gear=[old];supply(g,r);
  const before=structuredClone(old);assert.ok(canCraft(data,g,data.equipment.get(r.id)),r.id);
  craft(data,g,data.equipment.get(r.id),seededRng(83));
  assert.deepEqual(g.storage.gear[0],before);assert.equal(g.storage.gear.length,2);
  const made=g.storage.gear[1];assert.equal(made.id,r.id);assert.ok(made.crafted);assert.notEqual(made.affixes.STR,999);
  const origins=Object.values(made.affixOrigins);assert.ok(origins.filter(x=>x==='unique').length>=2&&origins.filter(x=>x==='unique').length<=4);
  assert.ok(origins.filter(x=>x==='common').length<=2);
 }
});
test('製作基礎倍率は武器・術・鎌術・防具・マントへ一度だけ適用し、ドロップ品はレア度を維持',()=>{
 const g=fresh(),m=g.party[0];m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 // 丸め前は b-1 より大きく b 以下。倍率を先に掛けた a もこの範囲から決まる。
 const near=(a,b)=>assert.ok(a > (b-1)*1.1 && a <= Math.ceil(b*1.1),`${a}/${b}`);
 for(const star of [1,2,3,8,12])for(const enh of [0,5]){
  const gear=makeGear(g,`sword_t${star*2}`,{enh}),made={...gear,crafted:true,rarity:'unique'};
  near(weaponPower(data,m,made),weaponPower(data,m,gear));
  const armor=makeGear(g,`heavy_body_t${star*2}`,{enh});near(armorPieceValue(data,m,{...armor,crafted:true}),armorPieceValue(data,m,armor));
  m.job='white_mage';const staff=makeGear(g,`staff_t${star*2}`,{enh});near(spellPower(data,m,{...staff,crafted:true}),spellPower(data,m,staff));
  m.job='necromancer';m.equip.weapon=makeGear(g,`scythe_t${star*2}`,{enh});const normal=scytheSpellPower(data,m);m.equip.weapon.crafted=true;if(normal)near(scytheSpellPower(data,m),normal);
  m.job='warrior';m.equip.weapon=null;
 }
 assert.equal(equipmentBaseMultiplier(data,data.equipment.get('sword_t1'),{rarity:'artifact'}),1.13);
 assert.equal(equipmentBaseMultiplier(data,data.equipment.get('sword_t1'),{rarity:'artifact',crafted:true}),1.1);
 const cloak=makeGear(g,'cloak_t6');m.equip.cloak=cloak;const a=computeStats(data,m).res;cloak.crafted=true;assert.ok(computeStats(data,m).res>a);
});
test('新製作品の再付与・再抽選・保存後も製作倍率と素材消費を維持する',()=>{
 const g=fresh(),r=early.find(r=>r.id==='cr1_sword');supply(g,r);craft(data,g,data.equipment.get(r.id),seededRng(3));const gear=g.storage.gear[0];
 g.storage.materials.enchant_powder=20;enchant(data,g,gear,null,seededRng(5));
 const key=Object.keys(gear.affixes).find(k=>!k.startsWith('ELEMENT:')&&k!=='ENDURE');reroll(data,g,gear,key,()=>.9);
 assert.equal(g.storage.materials.enchant_powder,15);assert.equal(equipmentBaseMultiplier(data,data.equipment.get(gear.id),gear),1.1);
 const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(g);s.save();assert.deepEqual(new GameSession({storage}).game.storage.gear[0],gear);
});

test('供給調整13件は旧素材IDを消さず、対応する普通敵の単一レア枠と同段階エッセンス2個に接続する',()=>{
 const placed=new Map(data.worldRoutes.nodes.flatMap(n=>n.sections.flatMap(s=>s.pool.map(id=>[id,n]))));
 const active=new Set(data.worldRoutes.nodes.flatMap(n=>n.sections.flatMap(s=>s.pool)));
 assert.equal(tunedRecipes.size,13);
 for(const id of tunedRecipes){
  const recipe=data.recipes.find(r=>r.id===id);
  const [rare,essence]=parseAmounts(recipe.materials), star=data.equipment.get(id).star;
  assert.equal(rare.count,1,id);
  assert.equal(essence.count,2,id);
  assert.equal(data.materials.get(essence.id).essenceStage,Math.ceil(star/3),id);
  const mat=data.materials.get(rare.id), source=data.monsters.get(mat.sourceMonster);
  const node=placed.get(source.id);assert.ok(node&&active.has(source.id)&&source.season==='all',id);
  assert.equal(data.rewardProfiles[source.id].rare.type,'material');
  assert.equal(data.rewardProfiles[source.id].rare.chance,.1);
  const e=makeEnemy(data,source.id,{dungeonId:node.id});
  assert.ok(materialsForEnemy(data,node.id,e,()=>0).some(x=>x.id===rare.id&&x.count===1),id);
 }
 for(const id of ['fishman_rare','guardian_automaton_rare','sea_serpent_rare','m04_006_rare','m06_009_rare'])
  assert.ok(data.materials.has(id),id);
});
