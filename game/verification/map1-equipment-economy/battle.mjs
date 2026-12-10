import assert from 'node:assert/strict';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { canEquip, equipmentPerformance, gainXp, gearDef, makeGear, maxHp, maxMp, partyCanAct } from '../../js/character.js';
import { learnAndEquipSkill } from '../../js/growth.js';
import { gainAp } from '../../js/ap.js';
import { createBattle, collectBattleHits, nextTurn, prepareQuizAction, actionOptions, setPending,
  resolvePending, finishBattle, battleRewards } from '../../js/battle.js';
import { makeEncounter } from '../../js/encounter.js';
import { stayInn } from '../../js/town.js';
import { recoverAfterBattle } from '../../js/dungeon.js';
import { chooseAction, prepareNextBattle, rngFor } from '../../../sim/balance.mjs';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, path]) =>
  [key, path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
for (const [k, file] of Object.entries({
  worldEnemyRedesign: 'world_enemy_redesign.json', map1Crafting: 'map1_crafting.json',
  monsterMaterialDrops: 'monster_material_drops_v2.json', materialCraftRecipes: 'material_craft_recipes_v2.json',
  recipeUnlocks: 'recipe_unlocks.json',
})) raw[k] = readJson(file);
const expansion = readJson('extra_game_data.json');
for (const key of ['uniques', 'monsters', 'dungeons', 'dungeonFloors', 'dropTables', 'materials'])
  if (Array.isArray(expansion[key])) raw[key] = [...(raw[key] ?? []), ...expansion[key]];
const data = buildGameData(raw);
const fresh = createNewGame(data, defaultPartySpecs(data));
const sampleN = Number(process.argv[2] ?? 48);
const healOn = process.argv.includes('--heal');
const innOn = process.argv.includes('--inn');
const routesOnly = process.argv.includes('--routes-only');
const isolatedOnly = process.argv.includes('--isolated-only');
assert.ok(Number.isInteger(sampleN) && sampleN > 0);
const swordBase = 21;
if (healOn) learnAndEquipSkill(data, fresh.party.find(m=>m.job==='white_mage'),'white_mage_A01');
const floorRows = id => data.dungeonFloors.filter(row => row.dungeonId === id).sort((a,b) => a.floor-b.floor);
const GRASS = 'map1_grassland';
const WELL = 'map1_well';
const gram = floorRows(WELL).find(r => r.worldFixedEncounter?.boss === 'map1_well_keeper');
assert.ok(gram);
const kits = ['starter', 'ironCurrent', 'iron21', 'iron21Plus3', 'iron21AndBody'];
function configure(game, kit) {
  if (kit === 'starter') return;
  const warrior = game.party.find(m => m.job === 'warrior');
  const gear = makeGear(game, 'sword_t2', {
    enh: kit === 'iron21Plus3' ? 3 : 0,
    affixGeneration: game.affixRulesGeneration, effectSchema: game.affixRulesGeneration,
  });
  gear.crafted = true; // zero randomly generated affixes; proposal base override stays local
  if (kit !== 'ironCurrent') gear.craftWeaponBase = swordBase;
  assert.equal(canEquip(data, warrior, 'weapon', gear).ok, true);
  warrior.equip.weapon = gear;
  if (kit === 'iron21AndBody') {
    const knight = game.party.find(m => m.job === 'knight');
    const body = makeGear(game, 'heavy_body_t2', { armorRulesGeneration: game.armorRulesGeneration });
    assert.equal(canEquip(data, knight, 'body', body).ok, true);
    knight.equip.body = body;
  }
}
function stats(game) {
  const w = game.party.find(m => m.job === 'warrior'), k = game.party.find(m => m.job === 'knight');
  const weapon = w.equip.weapon, body = k.equip.body;
  const def = gearDef(data, weapon);
  return { weaponId: weapon.id, rawWeaponBase: def.weaponBase ?? data.equipmentTiers.get(def.star).weaponBase,
    warriorWeapon: equipmentPerformance(data, w, weapon).base.weapon, knightBodyDef: equipmentPerformance(data, k, body).base.def };
}
function fixedLevel(level, kit) {
  const game = structuredClone(fresh);
  configure(game, kit);
  for (const m of game.party) {
    m.lv = level;
    m.hp = maxHp(data, m);
    m.mp = maxMp(data, m);
  }
  return game;
}
function battle(game, enemies, seed, accuracy, firstBattle) {
  const b = createBattle(data, game, { enemies, seed, firstBattle, canFlee: false });
  const answers = rngFor(seed ^ 0x5f3759df);
  const atStart = { ...game.items };
  let actions = 0, hpDamage = 0, hpRecovered = 0, healActions = 0, selectedHealingMp = 0;
  function observe(advance) {
    for (const e of collectBattleHits(b, advance, { recoveries: true })) {
      if (e.target.side !== 'ally') continue;
      hpDamage += e.damage ?? 0;
      if (e.resource === 'HP') hpRecovered += e.recovery ?? 0;
    }
  }
  let next;
  observe(() => { next = nextTurn(data, game, b); });
  while (next && actions < 400) {
    const options = actionOptions(data, game, b, b.turn.i);
    const action = chooseAction(data, game, b, options);
    const actor = game.party[b.turn.i];
    const recovery = ['heal','heal_all','revive','regen','heal_regen','heal_delayed'].includes(
      options.skills.find(({skill}) => skill.id === action.skillId)?.skill.kind);
    let ready;
    observe(() => { ready = prepareQuizAction(data, game, b); });
    if (ready) {
      const before = actor.mp;
      setPending(b, action, { wordId: 'simulation' });
      observe(() => { resolvePending(data, game, b, answers() < accuracy); });
      if (recovery) { healActions++; selectedHealingMp += Math.max(0, before - actor.mp); }
      actions++;
    }
    observe(() => { next = nextTurn(data, game, b); });
  }
  if (b.result === 'win') finishBattle(data, game, b);
  return { b, win: b.result === 'win', wipe: b.result === 'lose' && !partyCanAct(game),
    timeoutOrCap: b.result !== 'win' && (b.result !== 'lose' || partyCanAct(game)), rounds: b.round, actions,
    hpDamage, hpRecovered, healActions, selectedHealingMp,
    items: Object.entries(atStart).reduce((n,[id,start])=>n+start-(game.items[id]??0),0),
    ko: game.party.filter(m=>m.hp<=0).length };
}
const mean = values => values.length ? Math.round(100 * values.reduce((s,v)=>s+v,0) / values.length)/100 : null;
function summary(results) {
  const w = results.filter(result => result.win);
  const fields = ['rounds','actions','hpDamage','hpRecovered','healActions','selectedHealingMp','items','ko'];
  return { attempts: results.length, wins: w.length, wipes: results.filter(r=>r.wipe).length,
    timeoutOrCap: results.filter(r=>r.timeoutOrCap).length,
    allMean: Object.fromEntries(fields.map(k=>[k,mean(results.map(v=>v[k]))])),
    winMean: Object.fromEntries(fields.map(k=>[k,mean(w.map(v=>v[k]))])) };
}
const seedAt = i => Math.imul(0x9e3779b9, i + 1) >>> 0;
const accuracyLevels = healOn || innOn ? [0.8] : [0.65,0.8,0.95];
const isolated = [];
if (!routesOnly) for (const [id,floor,level,boss] of [[GRASS,1,1,false],[WELL,gram.floor,2,true],[WELL,gram.floor,3,true]]) {
  for (const accuracy of accuracyLevels) for (const kit of kits) {
    const initial = fixedLevel(level, kit);
    const results = Array.from({length:sampleN},(_,i)=>{
      const seed = seedAt(i);
      const enemies = makeEncounter(data,id,floor,rngFor(seed ^ 0xb9170b86),{boss,season:'spring',elites:false});
      return battle(structuredClone(initial),enemies,seed,accuracy,true);
    });
    isolated.push({id,floor,level,boss,accuracy,kit,...stats(initial),...summary(results)});
  }
}

// 01→02 directly, or clear 01, return, equip, and repeat 01 before 02.
// Latest main allows direct travel to 02 only after a prior visit there.
const startStone = data.worldRoutes.stones.find(x=>x.id===data.worldRoutes.startStone);
assert.deepEqual(startStone.entries,['01']);
assert.ok(data.worldRoutes.nodes.find(x=>x.id===GRASS).exits.some(x=>x.to==='02'));
function route(seed, accuracy, kit, policy) {
  const game = structuredClone(fresh), sections = {};
  const itinerary = policy==='direct'
    ? [['firstGrass',GRASS,true],['well',WELL,false]]
    : [['firstGrass',GRASS,true],['repeatGrass',GRASS,true],['well',WELL,false]];
  for (const [tag,id,firstOfExpedition] of itinerary) {
    if (tag==='repeatGrass') {
      configure(game, kit); // represents gear crafted after return
      if (innOn) stayInn(data, game, false); // actual cheap-room recovery, expense excludes craft/loot
    }
    const rng = rngFor(seed ^ ({firstGrass:0x88eaea,repeatGrass:0x626b1,well:0x4193d}[tag]));
    const record = { levelsOnEntry: game.party.map(m=>m.lv), winsBeforeExit: 0, battles: 0,
      hpOnEntry: game.party.reduce((n,m)=>n+m.hp,0), result: 'clear' };
    sections[tag]=record;
    for (const row of floorRows(id)) for (let i=0;i<row.battles;i++) {
      if (record.result!=='clear') continue;
      const first = record.battles===0 && firstOfExpedition;
      if (!first) prepareNextBattle(data, game);
      const boss = row.lastBattleIsBoss && i===row.battles-1;
      const enemies = makeEncounter(data,id,row.floor,rng,{boss,season:'spring',elites:false});
      const result = battle(game,enemies,(Math.imul(seed,1009) ^ (tag==='repeatGrass'?0x626b1:tag==='well'?0x4193d:0)) + row.floor*37+i,accuracy,first);
      record.battles++;
      if (!result.win) { record.result = result.wipe ? 'wipe' : 'timeoutOrCap'; continue; }
      record.winsBeforeExit++;
      const rewards = battleRewards(data,game,result.b,{dungeonId:id});
      game.party.forEach((m,i)=>{gainXp(data,m,rewards.xp[i]); gainAp(data,m,rewards.ap[i]);});
      recoverAfterBattle(data,game);
    }
    if (record.result!=='clear') break;
  }
  return sections;
}
const routes = [];
if (!isolatedOnly) for (const accuracy of accuracyLevels) for (const [policy,kit] of [
  ['direct','starter'], ...['starter','iron21','iron21Plus3','iron21AndBody'].map(k=>['craftThenRepeat',k]),
]) {
  const records = Array.from({length:sampleN},(_,i)=>route(seedAt(i),accuracy,kit,policy));
  routes.push({accuracy,kit,policy,...Object.fromEntries(['firstGrass','repeatGrass','well'].map(tag=>{
    const x = records.map(row=>row[tag]).filter(Boolean);
    return [tag,{entries:x.length,clears:x.filter(y=>y.result==='clear').length,wipes:x.filter(y=>y.result==='wipe').length,
      timeouts:x.filter(y=>y.result==='timeoutOrCap').length,entryHpMean:mean(x.map(y=>y.hpOnEntry)),
      entryLvMean:x.length?fresh.party.map((_,i)=>mean(x.map(y=>y.levelsOnEntry[i]))):[],
      winsBeforeWipe: Array.from({length:floorRows(tag==='well'?WELL:GRASS).length},(_,i)=>x.filter(y=>y.result==='wipe'&&y.winsBeforeExit===i).length)}];
  }))});
}
const report = {samples:sampleN,whiteHealOn:healOn,innOn,proposalSwordBase:swordBase,
  healingRulesGeneration:fresh.healingRulesGeneration ?? null,
  jobs:fresh.party.map(m=>m.job),
  grassFloorRows:floorRows(GRASS).map(r=>[r.floor,r.battles]), wellFloorRows:floorRows(WELL).map(r=>[r.floor,r.battles]),
  isolated,routes};
console.log(JSON.stringify(report,null,process.argv.includes('--compact') ? 0 : 2));
