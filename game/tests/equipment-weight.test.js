import { SAVE_KEY } from '../js/storage.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs, normalizeSessionGame} from '../js/game-state.js';
import {canEquip, computeStats, equipFromStorage, equipRecommended, makeGear, offhandWeapon, spellPower, weaponPower} from '../js/character.js';
import {equipmentProjection} from '../js/equipment-picker-model.js';
import {equipmentWeight, usesEquipmentWeight, validateWeightRules} from '../js/equipment-weight.js';
import {changeJob, jobWeightPlan} from '../js/growth.js';
import {GameSession} from '../js/save.js';
import {assertExpeditionWeight} from '../js/equipment-weight.js';
import {MemoryStorage} from './helpers.js';

const current = await loadLiveData({publishEquipment:false,legacySkillFixtures:true});
const data = {...current,balance:{...current.balance,equipment_weight:{...current.balance.equipment_weight,enabled:true}}};
const fresh = (d=data) => createNewGame(d, defaultPartySpecs(d));
const shieldId = [...data.equipment.values()].find(d=>d.kind==='great_shield').id;
const gear = (g, id, opts) => makeGear(g,id,opts);
const heavy = g => ({head:gear(g,'heavy_head_t2'),body:gear(g,'heavy_body_t2'),arm:gear(g,'heavy_arm_t2')});
const place = (g, membersId, equip) => Object.assign(g.party[membersId].equip, equip);

test('承認済み上限と装備IDを全件検証、初期8職が収まり、公開設定OFFは従来のまま', () => {
  validateWeightRules(data);
  assert.equal(current.balance.equipment_weight.enabled,false);
  for(const j of data.jobs.filter(x=>x.tier==='base')) {
    const g=createNewGame(data, defaultPartySpecs(data).map(m=>({...m,job:j.id})));
    assert(g.party.every(m=>equipmentWeight(data,m).ok));
  }
  const old=fresh(current);
  assert(!usesEquipmentWeight(old.party[0]));
  assert.equal(old.equipmentWeightGeneration,undefined);
});
test('Cは適性だけ撤去、武器・魔法補助を表示と戦闘に使い、重量によるSPD減算をしない', () => {
  const g=fresh(), m=g.party[0];
  m.job='warrior';
  m.equip.weapon=gear(g,'staff_t2');
  const old={...m,equipmentWeightGeneration:undefined};
  assert.equal(weaponPower(data,m,m.equip.weapon),weaponPower(data,old,m.equip.weapon,undefined,{includeAptitude:false}));
  assert.equal(spellPower(data,m),spellPower(data,old,m.equip.weapon,undefined,{includeAptitude:false}));
  assert.notEqual(spellPower(data,m),spellPower(data,old));
  assert.equal(computeStats(data,m).spd,computeStats(data,old).spd);
});
test('付け替えは戻る盾を先に除外し、境界ちょうどは許可、違反時はUID・所持品不変', () => {
  const g=fresh(), m=g.party[0];
  m.job='black_mage';
  place(g,0,{weapon:gear(g,'staff_t2'),offhand:gear(g,shieldId),head:gear(g,'light_head_t2'),body:gear(g,'medium_body_t2'),arm:gear(g,'light_arm_t2')});
  const shieldUid=m.equip.offhand.uid;
  const candidate=gear(g,'greatsword_t2');
  const forbidden=gear(g,'heavy_body_t2');
  g.storage.gear.push(candidate,forbidden);
  const before=structuredClone(g);
  assert.equal(canEquip(data,m,'body',forbidden).ok,false);
  assert.throws(()=>equipFromStorage(data,g,m,'body',forbidden.uid),/超過/);
  assert.deepEqual(g,before);
  const plan=canEquip(data,m,'weapon',candidate);
  assert(plan.ok);
  assert.equal(plan.weight.total,12);
  assert.equal(plan.returned.uid,shieldUid);
  const projection=equipmentProjection(data,m,'weapon',candidate);
  equipFromStorage(data,g,m,'weapon',candidate.uid);
  assert.equal(equipmentWeight(data,m).total,12);
  assert.equal(m.equip.offhand,null);
  assert.equal(g.storage.gear.filter(x=>x.uid===shieldUid).length,1);
  assert.deepEqual(computeStats(data,m),computeStats(data,projection.afterMember));
});
test('超過したまま再開しても装備効果を無効化せず、旧遠征だけを維持して出発前に止める', () => {
  const old=fresh({...current,skillRefresh:undefined}), storage=new MemoryStorage(); let m=old.party[0];
  place(old,0,{...heavy(old),weapon:gear(old,'dagger_t2'),offhand:gear(old,'dagger_t2')});
  m.job='black_mage';m.learned=['thief_P06'];m.loadout.passives=['thief_P06'];
  const originalUids=Object.values(m.equip).filter(Boolean).map(x=>x.uid).sort();
  let session=new GameSession({storage});session.startNew(old);
  session.enterDungeon({dungeonId:'map1_well',worldVersion:2,worldLayout:'map1'});
  session.setBattle({allies:[],enemies:[],result:null});
  session=new GameSession({storage});
  normalizeSessionGame(data,session);
  assert.equal(session.game.equipmentWeightGeneration,undefined);
  assert.equal(session.run.snapshot.equipmentWeightGeneration,undefined);
  assert.equal(session.game.party[0].equipmentWeightGeneration,undefined);
  session.rollbackRun();
  normalizeSessionGame(data,session);
  m = session.game.party[0];
  assert.equal(equipmentWeight(data,m).ok,false);
  assert(offhandWeapon(data,m));
  assert.throws(()=>assertExpeditionWeight(data,session.game),/出発|仲間画面/);
  assert.deepEqual(Object.values(m.equip).filter(Boolean).map(x=>x.uid).sort(),originalUids);
  assert.equal(storage.getItem(SAVE_KEY+'.beforeEquipmentWeight'),null);
  session=new GameSession({storage});
  assert.deepEqual(Object.values(session.game.party[0].equip).filter(Boolean).map(x=>x.uid).sort(),originalUids);
  assert.equal(session.game.equipmentWeightGeneration,1);
});
test('転職は重量超過を無断で外さず、承認済みの解除と料金のみ反映する', () => {
  const g=fresh(), m=g.party[0];
  m.job='warrior';place(g,0,{...heavy(g),offhand:gear(g,shieldId)});
  const initial=structuredClone(g);
  const plan=jobWeightPlan(data,m,'black_mage');
  assert(!plan.target.ok && plan.after.ok && plan.removed.length);
  assert.throws(()=>changeJob(data,g,0,'black_mage'),/超過/);
  assert.deepEqual(g,initial);
  const removed=plan.removed.map(x=>x.uid);
  const fee=changeJob(data,g,0,'black_mage',{removeUids:removed});
  assert(equipmentWeight(data,m).ok);
  assert.equal(g.gold,initial.gold-fee);
  assert(removed.every(uid=>g.storage.gear.some(x=>x.uid===uid)));
});
test('おまかせは装備全体を重量内に収め、固定枠・全UID・他の仲間を保つ', () => {
  const g=fresh(), m=g.party[0];
  m.job='black_mage';place(g,0,{...heavy(g),weapon:gear(g,'tome_t2')});
  m.equipmentLocks={weapon:true}; const uid=m.equip.weapon.uid;
  g.storage.gear.push(...['light_head_t2','light_body_t2','light_arm_t2','medium_body_t2'].map(id=>gear(g,id)));
  const other=structuredClone(g.party.slice(1));
  const uids=()=>[...Object.values(m.equip),...g.storage.gear].filter(Boolean).map(x=>x.uid).sort();
  const a=uids();
  equipRecommended(data,g,m);
  assert(equipmentWeight(data,m).ok);
  assert.equal(m.equip.weapon.uid,uid);
  assert.deepEqual(uids(),a);
  assert.deepEqual(g.party.slice(1),other);
});

test('現行保存が失敗しても原本・画面の装備世代を変更しない', () => {
  const storage=new MemoryStorage();
  const session=new GameSession({storage});
  assert(session.startNew(fresh(current)));
  const before=structuredClone(session.game);
  const set=storage.setItem.bind(storage);
  storage.setItem=(key,value) => {
    if (key===SAVE_KEY) throw new Error('quota');
    return set(key,value);
  };
  assert.throws(()=>normalizeSessionGame(data,session),/保存できなかった/);
  assert.deepEqual(session.game,before);
  assert.deepEqual(new GameSession({storage}).game,before);
  storage.setItem=set;
  normalizeSessionGame(data,session);
  assert.equal(session.game.equipmentWeightGeneration,1);
});

test('現行Cの遠征は世代・HP計算を再読込と全滅精算の前後で維持する', () => {
  const storage=new MemoryStorage();
  let session=new GameSession({storage});
  session.startNew(fresh());
  session.enterDungeon({dungeonId:'map1_well',worldVersion:2,worldLayout:'map1'});
  assert.equal(session.run.equipmentWeightGeneration,1);
  const before=computeStats(data,session.game.party[0]);
  session=new GameSession({storage});
  normalizeSessionGame(data,session);
  assert.deepEqual(computeStats(data,session.game.party[0]),before);
  session.wipe();
  assert.equal(session.game.equipmentWeightGeneration,1);
  assert.equal(session.game.party[0].equipmentWeightGeneration,1);
});
