import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { MemoryStorage } from './helpers.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { SLOTS, STAT_LABEL, canEquip, equipFromStorage, unequip, computeStats, weaponPower,
  spellPower, scytheSpellPower } from '../js/character.js';
import { equipmentWeight } from '../js/equipment-weight.js';
import { equippedShieldType } from '../js/skill-equipment.js';
import { fixedGearView } from '../js/ui/fixed-equipment-bridge.js';
import { sellGear, sellPrice } from '../js/town.js';

const data = await loadPublicGameData();
const catalog = data.fixedEquipmentCatalog;
const fresh = () => createNewGame(data,defaultPartySpecs(data));
const mint = (game,model,quality=0) => makeFixedEquipmentGear(catalog,game,model.id,quality);
const weapons = catalog.models.filter(x=>x.category==='weapon');
const sword = catalog.get('weapon_sword_1h_s1');
const dualSkills = [...data.skills.values()].filter(s=>s.effect.dual_wield_types?.length);

test('公開版の全装備・全品質で現物の性能、表示、着脱、重量、売却とUIDを照合する', () => {
  const game = fresh(), member = game.party[0];
  for (const slot of SLOTS) unequip(data,game,member,slot);
  const empty = computeStats(data,member);
  const starter = game.storage.gear.find(g=>g.id===sword.id);
  const initial = structuredClone(game.storage.gear);
  const oldGold = game.gold, firstUid = game.nextUid;
  let count = 0, proceeds = 0;
  for (const model of catalog.models) {
    const slot = model.slot==='shield'?'offhand':model.slot==='accessory'?'accessory1':model.slot;
    if (slot==='offhand') equipFromStorage(data,game,member,'weapon',starter.uid);
    const before = computeStats(data,member);
    for (let q=0;q<4;q++) {
      const gear = mint(game,model,q), base = model.qualityBase[q], label = model.id+' +'+q;
      assert.equal(gear.uid,firstUid+count++);
      game.storage.gear.push(gear);
      const plan = canEquip(data,member,slot,gear);
      assert.ok(plan.ok,label);
      equipFromStorage(data,game,member,slot,gear.uid);
      assert.equal(member.equip[slot],gear);
      assert.ok(!game.storage.gear.includes(gear));
      assert.deepEqual(equipmentWeight(data,member),plan.weight);
      assert.equal(plan.weight.total,model.fixed.weight+(slot==='offhand'?sword.fixed.weight:0));
      const view = fixedGearView(data,gear), stats = computeStats(data,member);
      assert.equal(view.quality,q);
      assert.deepEqual(view.fixed,model.fixed);
      for (const [key,value] of Object.entries(base))
        assert.equal(view.base[key==='scythe_spell'?'scytheSpell':key],value,label);
      if (slot==='weapon') {
        assert.equal(stats.attack,base.weapon,label);
        assert.equal(weaponPower(data,member,gear),base.weapon,label);
        assert.equal(spellPower(data,member),base.spell??0,label);
        assert.equal(scytheSpellPower(data,member),base.scythe_spell??0,label);
      }
      if (slot==='offhand') assert.equal(equippedShieldType(data,member),model.subtype);
      // 初期戦士はパッシブなし。盾の比較では標準片手剣を装備した状態を基準にする。
      for (const key of Object.keys(STAT_LABEL)) {
        const speed = key==='spd'?1+(model.fixed.spd_pct??0)/100:1;
        const penalty = 1+(model.fixed.stat_penalty_pct?.[key]??0)/100;
        const expected = Math.round(Math.round((before[key]+(base[key]??0))*speed)*penalty);
        assert.equal(stats[key],expected,label+' '+key);
      }
      unequip(data,game,member,slot);
      assert.equal(game.storage.gear.at(-1),gear);
      const price = sellPrice(data,gear);
      assert.equal(sellGear(data,game,gear.uid),price);
      proceeds += price;
      assert.ok(!game.storage.gear.includes(gear));
    }
    if (slot==='offhand') unequip(data,game,member,'weapon');
  }
  assert.equal(count,5828);
  assert.equal(game.gold,oldGold+proceeds);
  assert.deepEqual(computeStats(data,member),empty);
  assert.deepEqual(game.storage.gear.sort((a,b)=>a.uid-b.uid),initial.sort((a,b)=>a.uid-b.uid));
});

test('現行の二刀流マスターは解放条件を代替しない。異種なら不足する技能だけを案内する', () => {
  const game = fresh(), m = game.party[0];
  const master = data.skills.get('V2-sword_saint-P06');
  assert.ok(master.effect.rules.legendFirst.dualDamage>0);
  const permit = kind=>dualSkills.find(s=>s.effect.dual_wield_types.includes(kind));
  const dagger = mint(game,weapons.find(r=>r.subtype==='dagger'&&r.fixed.dual_eligible));
  const swordSkill = permit('sword'), daggerSkill = permit('dagger');
  m.visitedJobs.push(master.job,swordSkill.job,daggerSkill.job);
  m.learned.push(master.id,swordSkill.id,daggerSkill.id);
  m.loadout.passives = [master.id];
  const denied = canEquip(data,m,'offhand',dagger);
  assert.equal(denied.ok,false);
  assert.match(denied.reason,/二刀流（剣）.*二刀流（短剣）/);
  assert.doesNotMatch(denied.reason,/マスター/);
  m.loadout.passives.push(swordSkill.id);
  const partial = canEquip(data,m,'offhand',dagger);
  assert.equal(partial.ok,false);
  assert.match(partial.reason,/二刀流（短剣）/);
  assert.doesNotMatch(partial.reason,/二刀流（剣）|マスター/);
  m.loadout.passives.push(daggerSkill.id);
  assert.ok(canEquip(data,m,'offhand',dagger).ok);
});

test('両手武器への変更で盾を1回だけ返し、重量超過時は変更前のままにする', () => {
  const game = fresh(), m = game.party[0], shield = m.equip.offhand;
  const two = mint(game,weapons.find(x=>x.fixed.hands===2&&x.fixed.weight===8));
  game.storage.gear.push(two);
  for (const slot of ['arm','head']) {
    const armor = mint(game,catalog.models.find(x=>x.slot===slot&&x.fixed.weight===4));
    game.storage.gear.push(armor);
    equipFromStorage(data,game,m,slot,armor.uid);
  }
  const {total,cap} = equipmentWeight(data,m);
  assert.equal(total,cap);
  assert.equal(canEquip(data,m,'weapon',two).weight.excess,2);
  const before = structuredClone(game);
  assert.throws(()=>equipFromStorage(data,game,m,'weapon',two.uid),/重量/);
  assert.deepEqual(game,before);
  unequip(data,game,m,'arm');
  const plan = canEquip(data,m,'weapon',two);
  assert.equal(plan.returned,shield);
  equipFromStorage(data,game,m,'weapon',two.uid);
  assert.deepEqual(equipmentWeight(data,m),plan.weight);
  assert.equal(m.equip.offhand,null);
  assert.equal(game.storage.gear.filter(x=>x.uid===shield.uid).length,1);
  assert.throws(()=>equipFromStorage(data,game,m,'offhand',shield.uid),/片手/);
});

test('町で不正な装備構成を保存しようとしても、直前の正常なデータから復元できる', t => {
  t.mock.method(console,'warn',()=>{});
  const storage = new MemoryStorage(), session = new GameSession({storage});
  const game = fresh();
  const accessory = catalog.models.find(x=>x.slot==='accessory');
  assert.ok(session.startNew(game));
  normalizeSessionGame(data,session);
  const saved = storage.getItem(SAVE_KEY);
  for (const change of [
    (g,e)=>{e.arm=mint(g,sword);},
    (g,e)=>{e.accessory1=mint(g,accessory);e.accessory2=mint(g,accessory,3);},
    (g,e)=>{e.weapon=mint(g,weapons.find(x=>x.fixed.hands===2));},
    (g,e)=>{e.offhand=mint(g,sword);},
  ]) {
    const previous = structuredClone(session.game);
    assert.throws(()=>session.transactTown(g=>change(g,g.party[0].equip)),/保存できなかった/);
    assert.deepEqual(session.game,previous);
    assert.equal(storage.getItem(SAVE_KEY),saved);
  }
  const restored = new GameSession({storage});
  assert.equal(restored.loadStatus,'ok');
  normalizeSessionGame(data,restored);
  assert.deepEqual(restored.game.party[0].equip,session.game.party[0].equip);
});

test('新規保存の検査で合法な二刀流や、既存データの不適合なサブ装備の返却を妨げない', () => {
  const game = fresh(), storage = new MemoryStorage();
  const session = new GameSession({storage});
  assert.ok(session.startNew(game));
  normalizeSessionGame(data,session);
  const skill = dualSkills.find(s=>s.effect.dual_wield_types.includes('sword'));
  session.transactTown(g=>{
    const m = g.party[0], sub = mint(g,sword,3);
    m.visitedJobs.push(skill.job);
    m.learned.push(skill.id);
    m.loadout.passives.push(skill.id);
    g.storage.gear.push(sub);
    equipFromStorage(data,g,m,'offhand',sub.uid);
  });
  const uid = session.game.party[0].equip.offhand.uid;
  const load = () => {
    const restored = new GameSession({storage});
    normalizeSessionGame(data,restored);
    return restored;
  };
  assert.equal(load().game.party[0].equip.offhand.uid,uid);
  const prior = JSON.parse(storage.getItem(SAVE_KEY));
  prior.game.party[0].loadout.passives = [];
  storage.setItem(SAVE_KEY,JSON.stringify(prior));
  for (let i=0;i<2;i++) {
    const restored = load();
    assert.equal(restored.game.party[0].equip.offhand,null);
    assert.equal(restored.game.storage.gear.filter(g=>g.uid===uid).length,1);
    assert.ok(restored.save());
  }
});

test('公開版の全主武器で盾と二刀流の持ち方・武器別パッシブを照合する', () => {
  const game = fresh(), m = game.party[0];
  for (const slot of SLOTS) unequip(data,game,m,slot);
  const shields = catalog.models.filter(r=>r.slot==='shield');
  const pairs = [...weapons,...shields].map(model=>({model,gear:mint(game,model,3)}));
  m.visitedJobs.push(...dualSkills.map(s=>s.job));
  m.learned.push(...dualSkills.map(s=>s.id));
  m.loadout.passives = dualSkills.map(s=>s.id);
  const types = new Set(dualSkills.flatMap(s=>s.effect.dual_wield_types));
  assert.deepEqual(types,new Set(weapons.filter(w=>w.fixed.dual_eligible).map(w=>w.subtype)));
  // 武器種・手数・可否・重量が同じサブは代表1点で検証する。主武器は全件。
  const samples = new Map(pairs.map(pair=>{
    const {slot,subtype,fixed} = pair.model;
    return [[slot,subtype,fixed.hands,fixed.dual_eligible,fixed.weight].join('/'),pair];
  }));
  for (const main of weapons) {
    m.equip.weapon = mint(game,main);
    for (const {model:sub,gear} of samples.values()) {
      const allowed = main.fixed.hands===1 && (sub.slot==='shield' ||
        sub.fixed.hands===1 && main.fixed.dual_eligible && sub.fixed.dual_eligible);
      assert.equal(canEquip(data,m,'offhand',gear).ok,allowed,main.id+' / '+sub.id);
    }
  }
});
