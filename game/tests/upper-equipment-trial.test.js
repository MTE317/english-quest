import test from 'node:test';
import assert from 'node:assert/strict';
import {data,enable,fresh,mint,acquisition,supportedStars} from '../verification/upper-equipment-trial/fixtures.mjs';
import {gearDef,equipmentPerformance} from '../js/character.js';
import {weaponHands} from '../js/dual-wield.js';
import {sellPrice} from '../js/town.js';
import {enhanceQuote} from '../js/workshop.js';
import {GameSession} from '../js/save.js';
import {startRun} from '../js/dungeon.js';
import {MemoryStorage,readJson} from './helpers.js';

const release=fresh();enable(1);
const previousPreview=fresh();enable();
const preview=fresh();
assert.notEqual(preview.introEquipmentTrial,undefined);
const control=structuredClone(previousPreview);delete control.introEquipmentTrial;
assert.notEqual(control.equipmentWeightGeneration,undefined);
const unavailable={2:['cr2_whip','w2_whip_dot','w2_whip_exploit','whip_t4'],3:['u_bulk_bark'],6:['u_baruk_cinder']};
const commonCount={2:98,3:91,4:81,5:72,6:65,7:66};

for(const star of supportedStars){
 test(`★${star}: published candidates preserve identity, weight/price and fixed-effect eligibility`,()=>{
  const {ordinary,named,nodes}=acquisition(star), trial=data.introEquipmentTrial;
  const rows=readJson(`star${star}_equipment_trial.json`).items;
  assert.equal(ordinary.length,commonCount[star]);
  const live=new Set([...ordinary.map(d=>d.id),...named.keys()]);
  assert(live.size>ordinary.length);
  for(const id of live)assert.equal(trial.rows.get(id)?.star,star,id);
  assert.deepEqual(rows.map(r=>r[0]).filter(id=>!live.has(id)),unavailable[star]??[]);
  for(const def of ordinary.filter(d=>d.slot==='weapon'))assert.equal(trial.rows.get(def.id).hands,weaponHands(data,def,1),def.id);
  const ids=[`sword_t${star*2}`,`medium_body_t${star*2}`,`shield_t${star}`];
  const trialRoll=mint(structuredClone(preview),nodes[0].id,ids), releaseRoll=mint(structuredClone(control),nodes[0].id,ids);
  const oldRoll=mint(structuredClone(previousPreview),nodes[0].id,[ids[0]]);
  assert.equal(oldRoll.get(ids[0]).introEquipmentTrial,undefined);
  for(const id of ids){
    const item=trialRoll.get(id),normal=releaseRoll.get(id),row=trial.rows.get(id);
    assert.equal(item.introEquipmentTrial,1);
    assert.equal(normal.introEquipmentTrial,undefined);
    assert.equal(gearDef(data,item).introEquipmentDefinition.weight,row.weight);
    assert(Object.keys(row.fixed).every(key=>!Object.hasOwn(item.affixes,key)));
    const common={...item,rarity:'common',dropRarityFill:0,enh:0,affixes:{},affixOrigins:{}};
    assert.deepEqual(equipmentPerformance(data,preview.party[0],common).base,row.base,id);
    const nominal={...normal,rarity:item.rarity,enh:item.enh};
    assert.equal(sellPrice(data,item),sellPrice(data,nominal));
    assert.equal(enhanceQuote(data,preview,item).gold,enhanceQuote(data,preview,nominal).gold);
  }
 });
}
test('preview selection is saved at departure; unflagged live saves and older preview starts are not upgraded',()=>{
  assert.equal(release.introEquipmentTrial,undefined);assert.equal(previousPreview.introEquipmentTrialMaxStar,undefined);
  assert.equal(preview.introEquipmentTrialMaxStar,supportedStars.at(-1));
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(preview);
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:41});
  assert.equal(new GameSession({storage}).run.introEquipmentTrialMaxStar,supportedStars.at(-1));
});
