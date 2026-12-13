import { maxHp as recoveredMaxHp } from '../js/character.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { gearDef, equipmentPerformance } from '../js/character.js';
import { MemoryStorage, readJson } from './helpers.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { rollIntroGathering } from '../js/intro-crafting.js';
import { rollMonsterMaterials } from '../js/monster-material-drops.js';
import { isRecipeUnlocked, queueRecipeUnlockNotice } from '../js/recipe-unlocks.js';
import { craftAccess, canCraft, craft } from '../js/workshop.js';
import { knownCraftMaterialSources } from '../js/craft-material-sources.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, returnToTown, chooseWorldExit } from '../js/dungeon.js';

const cfg = readJson('material_craft_recipes_v2.json'), rulebook = readJson('recipe_unlocks.json');
const raw = loadRaw();
const data = buildGameData({...raw,materialCraftRecipes:cfg,recipeUnlocks:rulebook});
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const grass='map1_grassland', well='map1_well';
const source = 'gather_weapon_1';
const cfgOld = {...cfg};
delete cfgOld.introCrafting;
const oldData = buildGameData({...loadRaw(),materialCraftRecipes:cfgOld,recipeUnlocks:rulebook});
const sessionWith = game => {
  const storage = new MemoryStorage(), session = new GameSession({storage});
  session.startNew(game);
  return {storage,session};
};
const start = (s) => startRun(data,s,{dungeonId:grass,stoneId:'00',quizState:{asked:0},seed:48312});
const win = s => {
  startNextBattle(data,s);
  s.run.battle.enemies.forEach(e=>{e.hp=0;});
  s.run.battle.result='win';
  return afterBattle(data,s).loot;
};

test('草原・井戸の採取は戦闘単位、1枠1個。既存遠征と範囲外には適用しない', () => {
  const active={introCraftingVersion:1};
  assert.deepEqual(rollIntroGathering(data,active,grass,()=>.65),[{id:source,count:1}]);
  assert.deepEqual(rollIntroGathering(data,active,well,()=>.65),[{id:source,count:1}]);
  assert.deepEqual(rollIntroGathering(data,active,grass,()=>0).map(x=>x.count),[1,1,1,1]);
  assert.deepEqual(rollIntroGathering(data,active,'map1_woods',()=>0),[]);
  assert.deepEqual(rollIntroGathering(data,{},grass,()=>0),[]);
  assert.equal(rollMonsterMaterials(data,{monsterId:'slime'},()=>.75,0,true).some(x=>x.id==='slime_mat'),true);
  assert.equal(rollMonsterMaterials(data,{monsterId:'slime'},()=>.75).some(x=>x.id==='slime_mat'),false);
  assert.equal(knownCraftMaterialSources(data,fresh(),source)[0].name,'川沿いの草原');
  const game = fresh();
  const {session:s,storage} = sessionWith(game);
  start(s);
  let sum=0;
  for(let i=0;i<3;i++){
    const loot=win(s);
    assert.ok((loot.gathered??[]).every(x=>x.count===1));
    sum+=(loot.gathered??[]).find(x=>x.id===source)?.count??0;
    assert.equal(s.run.backpack.materials[source]??0,sum);
    assert.throws(()=>afterBattle(data,s),/終わって/);
  }
  assert.ok(sum>0);
  const s2=new GameSession({storage});
  returnToTown(data,s2);
  const reloaded=new GameSession({storage});
  assert.equal(reloaded.game.storage.materials[source],sum);
  assert.equal(reloaded.run,null);
});

test('新規だけ刀・鞭はE+。未所持・未制作の旧Eセーブと通知・支払いに同じ条件を適用', () => {
  const game=fresh(), legacy=createNewGame(oldData,defaultPartySpecs(oldData));
  for(const id of ['katana_t2','whip_t2']){
    const def=data.equipment.get(id);
    game.storage.materials={slime_mat:2,[source]:1};
    assert.equal(isRecipeUnlocked(data,game,id),false);
    assert.equal(canCraft(data,game,def),false);
    assert.throws(()=>craft(data,game,def,()=>0),/未解放/);
    normalizeGame(data,legacy);
    assert.equal(legacy.rank,'E');
    assert.equal(legacy.storage.gear.some(x=>x.id===id),false);
    assert.equal(isRecipeUnlocked(data,legacy,id),true);
  }
  const before=structuredClone(game);
  game.rank='E+';
  queueRecipeUnlockNotice(data,game,before);
  for(const id of ['katana_t2','whip_t2']){
    const def=data.equipment.get(id);
    assert.ok(game.pendingRecipeUnlocks.includes(id));
    assert.equal(canCraft(data,game,def),true);
    assert.equal(game.storage.gear.some(x=>x.id===id),false);
  }
});

test('★1の初期武器から更新でき、★1鉄剣は素材・Gを一度消費し基礎21を保存する', () => {
  const game=fresh(), m=game.party[0], beforeGold=game.gold;
  assert.equal(m.equip.weapon.starterIssued,true);
  assert.equal(gearDef(data, m.equip.weapon).star, 1);
  assert.deepEqual(m.equip.weapon.affixes, {});
  assert.equal(game.party[1].equip.offhand,null);
  const def=data.equipment.get('sword_t2');
  assert.equal(craftAccess(data,def).recipe.weaponBase,21);
  assert.equal(craftAccess(oldData,oldData.equipment.get(def.id)).recipe.weaponBase ??
    gearDef(oldData,{id:def.id}).weaponBase ?? oldData.equipmentTiers.get(1).weaponBase,16.8);
  game.storage.materials={slime_mat:2,[source]:1};
  assert.equal(canCraft(data,game,def),true);
  craft(data,game,def,()=>0);
  const {storage}=sessionWith(game);
  const r=new GameSession({storage}).game, item=r.storage.gear.at(-1);
  assert.equal(r.gold,beforeGold-400);
  assert.equal(r.storage.materials.slime_mat,undefined);
  assert.equal(r.storage.materials[source],undefined);
  assert.equal(item.craftWeaponBase,21);
  assert.equal(gearDef(data,item).weaponBase,21);
  assert.ok(equipmentPerformance(data,r.party[0],item).base.weapon>equipmentPerformance(data,r.party[0],r.party[0].equip.weapon).base.weapon);
  assert.match(gearDef(data,r.party[1].equip.weapon).name,/初期装備/);
  assert.equal(canCraft(data,r,def),false);
});

test('旧遠征の再開では採取せず、羽帰還は全量、全滅は採取の半分を持ち帰りGを失う', () => {
  for(const mode of ['legacy','feather','wipe']){
    const {session:s, storage}=sessionWith(fresh());
    start(s);
    if(mode==='legacy') s.updateRun(r=>delete r.introCraftingVersion);
    let r=new GameSession({storage});
    for(let i=0;i<3;i++) {
      const loot=win(r);
      if(mode==='legacy') assert.equal(loot.gathered,undefined);
    }
    if(mode==='legacy')continue;
    const picked=Object.fromEntries(Object.entries(r.run.backpack.materials).filter(([id])=>data.introCrafting.ids.has(id)));
    assert.ok(Object.keys(picked).length);
    chooseWorldExit(data,r,'left',r.run.worldVisit,{commit:true});
    assert.equal(r.run.dungeonId,well);
    if(mode==='feather') returnToTown(data,r,'return_feather');
    else {
      const beforeGold=r.run.snapshot.gold;
      startNextBattle(data,r);
      r.game.party.forEach(m=>{m.hp=0;});
      r.run.battle.result='lose';
      assert.equal(afterBattle(data,r).wiped,true);
      assert.equal(r.game.gold,beforeGold);
      assert.ok(r.game.party.every(m=>m.hp===recoveredMaxHp(data,m)));
    }
    r=new GameSession({storage});
    for (const [id, count] of Object.entries(picked)) {
      const kept = r.game.storage.materials[id] ?? 0;
      if (mode === 'wipe') assert.ok(kept >= Math.floor(count / 2) && kept <= Math.ceil(count / 2), id);
      else assert.equal(kept, count);
    }
    assert.equal(r.game.items.return_feather,mode==='wipe'?1:undefined);
  }
});
