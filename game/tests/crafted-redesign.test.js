import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {readCsv,readJson,seededRng,MemoryStorage} from './helpers.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {craft,canCraft,enchant,reroll} from '../js/workshop.js';
import {makeGear,weaponPower,spellPower,scytheSpellPower,armorPieceValue,computeStats} from '../js/character.js';
import {equipmentBaseMultiplier} from '../js/equipment-scaling.js';
import {uniqueCandidates} from '../js/enchantment-roll.js';
import {convertMaterials} from '../js/essences.js';
import {parseAmounts} from '../js/csv.js';
import {GameSession} from '../js/save.js';
const data=buildGameData(Object.fromEntries(Object.entries(GAME_FILES).map(([k,n])=>[k,n.endsWith('.json')?readJson(n):readCsv(n).rows])));
const early=data.recipes.filter(r=>Number(r.workshop_rank)<=3);
function type(r){return r.weapon_type || (r.armor_weight ? r.armor_weight+'_'+r.slot:r.base_equipment_id.split('_t')[0]);}
const fresh=()=>{const g=createNewGame(data,defaultPartySpecs(data));g.gold=1e9;g.facilities.workshop=11;g.storage.materials={};g.storage.gear=[];return g;};
function supply(g,r){for(const {id,count} of parseAmounts(r.materials))g.storage.materials[id]=(g.storage.materials[id]??0)+count;}

test('★1は全30種類を1件ずつ、★2〜3は各種類1〜3件、候補は必ず4つ',()=>{
 const first=early.filter(r=>r.workshop_rank==='1');assert.equal(first.length,30);assert.equal(new Set(first.map(type)).size,30);
 assert.equal(first.filter(r=>r.slot==='weapon').length,16);
 for(const r of first){const count=early.filter(x=>type(x)===type(r)&&Number(x.workshop_rank)>1).length;assert.ok(count>=1&&count<=3,type(r));}
 for(const r of early)assert.equal(Object.keys(uniqueCandidates(data,data.equipment.get(r.id))).length,4,r.id);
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
 checkEarlyMaterials(data.worldRoutes, early.filter(r => Number(r.workshop_rank) === 1));
 checkEarlyMaterials(data.previousWorldRoutes, early.filter(r => Number(r.workshop_rank) <= 2));
});
test('旧地図では従来どおり★1〜3の製作素材を入手できる', () => {
 checkEarlyMaterials(data.legacyWorldRoutes, early);
});
test('全段階で直接使用はレア・季節限定レア・ボス通常だけ。属性武器は同属性のエッセンスを要求',()=>{
 for(const r of data.recipes){
  const def=data.equipment.get(r.id),needs=parseAmounts(r.materials);
  for(const {id,count} of needs){assert.ok(count>0);const m=data.materials.get(id);assert.ok(['rare','season_rare','boss','essence'].includes(m.kind),`${r.id} ${id}`);
   if(m.kind==='boss'){const mon=data.monsters.get(m.sourceMonster);assert.equal(mon.role,'boss');assert.equal(mon.materialCommon,id);assert.equal(data.essences.conversions[id],undefined);}
  }
  const element=r.added_element||(def.kind==='fan'?'wind':'');
  if(element)assert.ok(needs.some(n=>n.id===`essence_${element}_${Math.ceil(def.star/3)}`&&n.count===1),r.id);
  assert.equal(r.derive_from,'');
 }
});
test('季節限定レアは1個で製作、通常素材のまとめ変換でもレシピの直接素材は失わない',()=>{
 const g=fresh();
 for(const r of early)for(const {id,count} of parseAmounts(r.materials)){const m=data.materials.get(id);if(m.kind==='season_rare')assert.equal(count,1,r.id);if(m.kind!=='essence')g.storage.materials[id]=Math.max(g.storage.materials[id]??0,count);}
 const before={...g.storage.materials};
 for(const id of ['goblin_mat','fire_lizard_mat','pollen_bug_mat'])g.storage.materials[id]=5;
 convertMaterials(data,g);
 for(const [id,n] of Object.entries(before))assert.equal(g.storage.materials[id],n,id);
 assert.equal(g.storage.materials.essence_fire_1,1);
 assert.ok(!early.find(r=>r.id==='cr1_dagger').materials.includes('essence_'));
 assert.ok(data.equipment.get('cr2_staff_summer').fixedEffects.HEAL_POWER>data.equipment.get('cr2_staff').fixedEffects.HEAL_POWER);
});
test('全203件は前段階や素体なしで製作でき、手持ちの装備・付与効果を消費も継承もしない',()=>{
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
 const near=(a,b)=>assert.ok(Math.abs(a/b-1.1)<1e-10,`${a}/${b}`);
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
 assert.equal(g.storage.materials.enchant_powder??0,0);assert.equal(equipmentBaseMultiplier(data,data.equipment.get(gear.id),gear),1.1);
 const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(g);s.save();assert.deepEqual(new GameSession({storage}).game.storage.gear[0],gear);
});
