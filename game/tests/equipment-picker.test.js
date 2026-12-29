import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage, readJson, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, equipFromStorage, computeStats, gearEffects, gearDef, weaponPower } from '../js/character.js';
import { battleStats, createBattle, makeEnemy } from '../js/battle.js';
import { affixV2CraftRating } from '../js/affix-rulebook-v2.js';
import { GameSession } from '../js/save.js';
import { equipmentEntries, equipmentPage, equipmentBaseRows, equipmentEffectRows, equipmentProjection } from '../js/equipment-picker-model.js';
const modern = loadData({worldLayout:'map5'});
function fixture(data=modern) {
  const game=createNewGame(data,defaultPartySpecs(data));
  const member=game.party[0]; game.storage.gear=[];
  const add=(id,opts={})=>{const gear=makeGear(game,id,{effectSchema:2,affixGeneration:2,...opts});game.storage.gear.push(gear);return gear;};
  return {data,game,member,add};
}
test('種類・持ち方・レアリティで絞り込み、同名個体を消さず24件ずつ表示',()=>{
  const {data,game,member,add}=fixture();
  for(let i=0;i<55;i++)add('sword_t1',{rarity:'rare'});
  add('bow_t1'); add('staff_t1');
  const entries=equipmentEntries(data,game,member,'weapon'), before=structuredClone(game);
  const state={type:'sword',hands:'1',rarity:'rare',page:1};
  const page=equipmentPage(entries,state);
  assert.equal(page.total,55); assert.equal(page.entries.length,24);assert.equal(page.pages,3);
  assert.equal(new Set(page.entries.map(e=>e.gear.uid)).size,24);
  assert.equal(equipmentPage(entries,{...state,page:50}).entries.length,7);
  assert.deepEqual(game,before);
});
test('装備名検索と★を既存フィルターと同時に適用し、個体を変更しない',()=>{
  const {data,game,member,add}=fixture();
  member.lv=100;
  const a=add('sword_t1',{rarity:'rare'}), b=add('sword_t3',{rarity:'rare'});
  add('bow_t1',{rarity:'rare'});
  const entries=equipmentEntries(data,game,member,'weapon'),before=structuredClone(game);
  const row=entries.find(e=>e.gear.uid===b.uid);
  const result=equipmentPage(entries,{query:'  '+row.def.name+'  ',star:String(row.def.star),rarity:'rare',showUnavailable:true});
  assert.deepEqual(result.entries.map(e=>e.gear.uid),[b.uid]);
  assert.equal(equipmentPage(entries,{query:'存在しない装備'}).total,0);
  assert.ok(equipmentPage(entries,{star:String(entries.find(e=>e.gear.uid===a.uid).def.star),showUnavailable:true}).total>=1);
  assert.deepEqual(game,before);
});
test('サブ候補の盾3種類と二刀流不可の武器を分け、装備不可も閲覧できる',()=>{
  const {data,game,member,add}=fixture();
  add('sword_t1');
  for(const kind of ['small_shield','shield','great_shield']) {
    const def=[...data.equipment.values()].find(d=>d.slot==='shield'&&d.kind===kind);
    assert.ok(def);add(def.id);
  }
  const entries=equipmentEntries(data,game,member,'offhand');
  assert.equal(equipmentPage(entries).total,3);
  assert.equal(equipmentPage(entries,{showUnavailable:true}).total,4);
  assert.equal(equipmentPage(entries,{type:'great_shield'}).total,1);
});
test('並び替えはレアリティ・★・入手順を区別する',()=>{
  const {data,game,member,add}=fixture();
  member.lv=10;
  const rare=add('sword_t1',{rarity:'rare'}), star=add('sword_t3'), last=add('bow_t1');
  const entries=equipmentEntries(data,game,member,'weapon');
  assert.equal(equipmentPage(entries,{sort:'rarity'}).entries[0].gear.uid,rare.uid);
  assert.equal(equipmentPage(entries,{sort:'star'}).entries[0].gear.uid,star.uid);
  assert.equal(equipmentPage(entries,{sort:'recent'}).entries[0].gear.uid,last.uid);
  game.storage.gear.push(game.storage.gear.shift()); // 古い装備が所持品へ戻っても入手順を変えない。
  assert.equal(equipmentPage(equipmentEntries(data,game,member,'weapon'),{sort:'recent'}).entries[0].gear.uid,last.uid);
});
test('プレビューは両手武器で外れる盾と失効するセット技能を含み、実際の交換後と一致する',()=>{
  const {data,game,member,add}=fixture();
  const shield=[...data.equipment.values()].find(d=>d.slot==='shield'&&d.kind==='shield');
  member.equip.offhand=makeGear(game,shield.id);
  const skill=[...data.skills.values()].find(s=>s.effect?.offhand_types?.includes('shield'));
  assert.ok(skill);member.learned.push(skill.id);member.loadout.actions=[skill.id];
  const candidate=add('bow_t1',{affixes:{STR:4}}), before=structuredClone(game);
  const preview=equipmentProjection(data,member,'weapon',candidate);
  assert.ok(preview.offhandRemoved);assert.ok(preview.skills.some(s=>s.name===skill.name&&s.to));
  assert.deepEqual(game,before);
  const actual=structuredClone(game);
  equipFromStorage(data,actual,actual.party[0],'weapon',candidate.uid);
  assert.deepEqual(computeStats(data,preview.afterMember),computeStats(data,actual.party[0]));
  assert.equal(actual.storage.gear.length,2);
});
test('装備単体の武器威力は適性・熟練度に依存せず、強化とレアリティを反映',()=>{
  for(const data of [realGameData(),modern]) {
    const {member,add}=fixture(data), gear=add('sword_t1',{enh:5,rarity:'rare'});
    const value=equipmentBaseRows(data,member,gear).find(r=>r.id==='weapon').value;
    const mage={...member,job:'black_mage',mastery:{sword:500}};
    assert.equal(equipmentBaseRows(data,mage,gear)[0].value,value);
    assert.ok(Number.isInteger(value));
    assert.ok(value>equipmentBaseRows(data,member,{...gear,enh:0,rarity:'common'})[0].value);
  }
});

test('補正後のSTRは表示と戦闘で一致し、同じ表示値でも色と製作品レアリティは抽選値で決まる', () => {
  const { data, game, member, add } = fixture({ ...modern, map1Crafting: readJson('map1_crafting.json') });
  member.equipmentRulesGeneration = 0;
  const make = (str) => {
    const workshopMultiplier = 1.03;
    const gear = add('bow_t1', { enh: 10, affixes: { STR: str, CRT: 2.3 }, affixOrigins: { STR: 'common', CRT: 'common' },
      affixContext: { workshopMultiplier } });
    gear.craftRating = affixV2CraftRating(data, gearDef(data, gear), gear.affixes, workshopMultiplier);
    return gear;
  };
  const low = make(5.1), high = make(5.2);
  const [lowStr, lowCrit] = equipmentEffectRows(data, member, low);
  const [highStr] = equipmentEffectRows(data, member, high);
  assert.equal(lowStr.amount, '+8');
  assert.equal(highStr.amount, '+8');
  assert.equal(lowStr.rarity, 'common');
  assert.equal(highStr.rarity, 'uncommon');
  assert.equal(low.craftRating.rarity, 'common');
  assert.equal(high.craftRating.rarity, 'uncommon');
  assert.equal(lowCrit.amount, '+3.5%');
  const without = computeStats(data, member);
  equipFromStorage(data, game, member, 'weapon', low.uid);
  const battle = createBattle(data, game, { enemies: [makeEnemy(data, 'slime', { lv: 1 })], seed: 1 });
  const stats = battleStats(data, game, battle, 0);
  assert.equal(stats.str - without.str, 8);
  assert.equal(stats.attack, weaponPower(data, member, low));
  assert.ok(Math.abs(stats.crit - without.crit - .0345) < 1e-12);
  const storage = new MemoryStorage();
  new GameSession({ storage }).startNew(game);
  const saved = new GameSession({ storage }).game;
  assert.deepEqual(saved.party[0].equip.weapon.affixes, { STR: 5.1, CRT: 2.3 });
  assert.deepEqual(saved.party[0].equip.weapon.craftRating, low.craftRating);
  assert.deepEqual(battleStats(data, saved, battle, 0), stats);
});
test('付与効果は両手補正を含め、旧エンチャントと実在する個体効果を表示',()=>{
  const {data,member,add}=fixture();
  const gear=add('bow_t1',{enh:10,affixes:{STR:4,'ELEM_RES:fire':10},affixOrigins:{STR:'unique'}});
  gear.enchants=[{stat:'MAG',value:3}];
  const rows=equipmentEffectRows(data,member,gear), def=gearDef(data,gear);
  assert.equal(rows.find(r=>r.group==='固有付与').value,gearEffects({...gear,enchants:[]},{...def,intrinsicEffects:{}},data,member).STR);
  assert.ok(rows.some(r=>r.group==='エンチャント'&&r.label==='MAG'&&r.amount==='+3'));
  assert.ok(rows.some(r=>r.key==='ELEM_RES:fire'));
  const legacy=realGameData(), oldDef=[...legacy.equipment.values()].find(d=>Object.keys(d.fixedEffects||{}).length);
  assert.ok(oldDef);
  const unrolled={uid:999,id:oldDef.id,affixes:{},enh:0,rarity:'common'};
  assert.ok(!equipmentEffectRows(legacy,member,unrolled).some(r=>Object.hasOwn(oldDef.fixedEffects,r.key)));
});
