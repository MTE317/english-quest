import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { canEquip, equipFromStorage, equipRecommended, equipmentRequiredLevel, gearDef, makeGear } from '../js/character.js';
import { equipmentEntries } from '../js/equipment-picker-model.js';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { changeJobAndRecommend, jobChangeEquipmentLevelWarnings } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('equipment levels follow star, not quality, enhancement or slot', () => {
  assert.deepEqual(Array.from({length:12}, (_, i) => equipmentRequiredLevel({star:i+1})),
    [1,9,19,29,39,49,59,69,79,89,99,109]);
  const game = fresh(), member = game.party[0];
  assert.ok(game.party.every(m => Object.values(m.equip).filter(Boolean).every(g => gearDef(data,g).star === 1)));
  for (const [slot, kind] of [['weapon','weapon'],['head','head'],['body','body'],['arm','arm'],
        ['offhand','shield'],['cloak','cloak'],['accessory1','accessory'],['accessory2','accessory']]) {
    const def = [...data.equipment.values()].find(d => d.slot===kind && d.star===7);
    assert.ok(def, slot);
    const gear = makeGear(game, def.id, { rarity:'legendary', enh:5 });
    game.storage.gear = [gear];
    member.lv = 58;
    const before = structuredClone(game);
    assert.equal(canEquip(data,member,slot,gear).ok,false,slot);
    assert.match(equipmentEntries(data,game,member,slot)[0].check.reason,/必要Lv59/);
    assert.throws(() => equipFromStorage(data,game,member,slot,gear.uid),/必要Lv59/);
    assert.deepEqual(game,before);
  }
  const accessory = [...data.equipment.values()].find(d=>d.slot==='accessory' && d.star===7);
  const gear = makeGear(game,accessory.id);
  game.storage.gear = [gear];
  member.lv = 59;
  equipFromStorage(data,game,member,'accessory1',gear.uid);
  assert.equal(member.equip.accessory1.uid,gear.uid);
});

test('recommendation and job change do not silently equip gear below its requirement', () => {
  const game = fresh(), m = game.party[0];
  const next = [...data.equipment.values()].filter(d=>d.star===7).slice(0,14).map(d=>makeGear(game,d.id));
  game.storage.gear.push(...next);
  const inventory = next.map(g=>g.uid);
  equipRecommended(data,game,m);
  assert.ok(Object.values(m.equip).filter(Boolean).every(g=>gearDef(data,g).star===1));
  changeJobAndRecommend(data,game,0,'knight');
  assert.equal(game.party[0].job,'knight');
  assert.ok(Object.values(game.party[0].equip).filter(Boolean).every(g=>gearDef(data,g).star===1));
  assert.ok(inventory.every(uid=>game.storage.gear.some(g=>g.uid===uid)));
});

test('existing saved high-star loadout is unchanged on load and is not transferable below its requirement', () => {
  const game=fresh(), member=game.party[0], storage=new MemoryStorage();
  const def=[...data.equipment.values()].find(d=>d.slot==='accessory' && d.star===7 && d.unique)
    ?? [...data.equipment.values()].find(d=>d.slot==='accessory' && d.star===7);
  member.equip.accessory1=makeGear(game,def.id);
  const uid=member.equip.accessory1.uid;
  new GameSession({storage}).startNew(game);
  const session=new GameSession({storage});
  normalizeSessionGame(data,session);
  const m=session.game.party[0], gear=m.equip.accessory1;
  assert.equal(m.lv,1);
  assert.equal(gear.uid,uid);
  assert.equal(canEquip(data,m,'accessory1',gear).ok,true);
  assert.match(canEquip(data,m,'accessory2',gear).reason,/必要Lv59/);
  assert.match(canEquip(data,session.game.party[1],'accessory1',gear).reason,/必要Lv59/);
});


test('loaded under-level gear is listed before changing jobs and returned only on commit', () => {
  const original=fresh(), storage=new MemoryStorage(), member=original.party[0];
  const def=[...data.equipment.values()].find(d=>d.slot==='accessory'&&d.star===7);
  member.lv=58;
  const gear=makeGear(original,def.id);
  member.equip.accessory1=gear;
  new GameSession({storage}).startNew(original);
  const session=new GameSession({storage});
  normalizeSessionGame(data,session);
  const game=session.game, m=game.party[0], before=structuredClone(game);
  assert.deepEqual(jobChangeEquipmentLevelWarnings(data,m),[
    {slot:'accessory1',uid:gear.uid,name:gearDef(data,gear).name,required:59},
  ]);
  assert.deepEqual(jobChangeEquipmentLevelWarnings(data,{...m,lv:59}),[]);
  assert.deepEqual(jobChangeEquipmentLevelWarnings({...data,balance:{...data.balance,equipment_level_requirements:false}},m),[]);
  assert.deepEqual(game,before);
  assert.equal(canEquip(data,m,'accessory1',m.equip.accessory1).ok,true);
  changeJobAndRecommend(data,game,0,'knight');
  assert.ok(game.party[0].equip.weapon,'remaining legal weapon stays available');
  assert.equal(game.storage.gear.filter(g=>g.uid===gear.uid).length,1);
  assert.equal(canEquip(data,game.party[0],'accessory1',gear).ok,false);
});
