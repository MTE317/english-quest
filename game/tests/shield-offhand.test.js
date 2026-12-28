import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { aptitudeGrade, aptitudeMul, canEquip, computeStats, equipFromStorage, equipRecommended,
  gearEffects, makeGear, offhandWeapon, unequip } from '../js/character.js';
import { allyElementMultiplier, createBattle, makeEnemy, setPending, resolvePending } from '../js/battle.js';
import { changeJob } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { canCraft, craft, craftAccess, dismantle, enchant, enhance, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { equipmentBaseMultiplier, equipmentTier } from '../js/equipment-scaling.js';
import { uniqueCandidates } from '../js/enchantment-roll.js';
import { describeIntrinsicEffects } from '../js/equipment-effects.js';
import { materialsForEnemy, rollGearDrop } from '../js/loot.js';
import { sellGear } from '../js/town.js';
import { parseAmounts } from '../js/csv.js';

const data = loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
const equip = (g,m,s,id,opts) => {
  const gear = makeGear(g,id,opts);g.storage.gear.push(gear);
  equipFromStorage(data,g,m,s,gear.uid);return gear;
};
function fresh() {
  const g=createNewGame(data,defaultPartySpecs(data));
  g.gold=1e8;
  g.facilities.workshop=11;
  return g;
}

test('盾36点、専用7点、全職の適性・16武器種の手数と二刀流の互換', () => {
  const g=fresh(), m=g.party[0], shield=makeGear(g,'shield_t1'), dagger=makeGear(g,'dagger_t1');
  assert.ok(g.party.every(m=>!m.equip.offhand));
  assert.equal(data.shieldTypes.size,3);
  const all = [...data.equipment.values()].filter(d=>d.slot==='shield');
  assert.equal(all.filter(d=>!d.recipeId).length,36);
  assert.equal(all.filter(d=>d.recipeId).length,7);
  assert.equal(data.weaponTypes.has('shield'),false);
  assert.equal(data.jobShieldApt.size,data.jobs.length);
  for (const j of data.jobs) for(const kind of data.shieldTypes.keys())
    assert.ok(data.aptitude.get(data.jobShieldApt.get(j.id)?.[kind])>0,j.id+' '+kind);
  assert.equal(aptitudeGrade(data,'knight',data.equipment.get('great_shield_t1')),'S');
  m.equip.weapon=null;
  assert.equal(canEquip(data,m,'offhand',shield).ok,false);
  m.learned.push('sword_saint_P06'); m.loadout.passives.push('sword_saint_P06');
  let count=0;
  for (const wt of data.weaponTypes.values()) {
    m.equip.weapon=makeGear(g,wt.id+'_t1');
    const allowed=canEquip(data,m,'offhand',shield).ok;
    assert.equal(allowed,wt.hands===1,wt.name);
    assert.equal(canEquip(data,m,'offhand',dagger).ok,wt.dualWield,wt.name);
    assert.equal(canEquip(data,m,'arm',shield).ok,false);
    assert.equal(canEquip(data,m,'weapon',shield).ok,false);
    count+=Number(allowed);
  }
  assert.equal(count,8);
});

test('片手→鞭→扇で盾を維持。転職・両手・ロードでUIDと在庫を保持', () => {
  const g=fresh(), m=g.party[0], shield=equip(g,m,'offhand','great_shield_t1',{enh:6,affixes:{DEF:3}});
  for (const id of ['whip_t1','fan_t1']) {
    equip(g,m,'weapon',id);
    assert.equal(m.equip.offhand,shield);
    assert.equal(offhandWeapon(data,m),null);
  }
  changeJob(data,g,0,'knight');
  assert.equal(m.equip.offhand,shield);
  equip(g,m,'weapon','greatsword_t1');
  assert.equal(m.equip.offhand,null);
  assert.equal(g.storage.gear.filter(x=>x.uid===shield.uid).length,1);
  const ow = g.storage.gear.splice(g.storage.gear.indexOf(shield),1)[0];
  m.equip.offhand=ow; // 不適合な旧装備を再読込
  const oldTransition=structuredClone(g.equipmentTransition), gold=g.gold;
  for(let i=0;i<2;i++) normalizeGame(data,g);
  assert.equal(m.equip.offhand,null);
  assert.deepEqual(g.storage.gear.filter(x=>x.uid===shield.uid),[ow]);
  assert.deepEqual(g.equipmentTransition,oldTransition);
  assert.equal(g.gold,gold);
  equip(g,m,'weapon','sword_t1');
  equipFromStorage(data,g,m,'offhand',ow.uid);
  m.equipmentLocks={weapon:true,offhand:true};
  const inventoryIds=()=>[...g.storage.gear,...Object.values(m.equip).filter(Boolean)].map(x=>x.uid).sort();
  const owned=inventoryIds();equipRecommended(data,g,m);
  assert.deepEqual(inventoryIds(), owned);
  assert.equal(m.equip.offhand,ow);
  unequip(data,g,m,'weapon');
  assert.equal(m.equip.offhand,null);
  assert.equal(g.storage.gear.find(x=>x.uid===shield.uid).enh,6);
});

test('盾は通常攻撃を増やさず、二刀流の通常攻撃は維持。DEFとSPDだけに基礎倍率適用', () => {
  const use=id=>{
    const g=fresh(),m=g.party[0];
    m.lv=10; // Same eligible level for all three matched comparisons.
    equip(g,m,'weapon','sword_t1');
    m.learned.push('sword_saint_P06'); m.loadout.passives.push('sword_saint_P06');
    const before=computeStats(data,m);
    if(id)equip(g,m,'offhand',id);
    const after=computeStats(data,m);
    const b=createBattle(data,g,{enemies:[makeEnemy(data,'slime',{dungeonId:'map1_grassland',lv:1})],seed:529});
    b.enemies[0].hp=10000;
    b.turn={side:'ally',i:0};
    setPending(b,{actor:0,type:'attack',target:0},{wordId:'test'});
    resolvePending(data,g,b,true);
    return {b,before,after,m};
  };
  const empty=use(null),shield=use('great_shield_t2'),dual=use('dagger_t1');
  assert.equal(shield.b.enemies[0].hp,empty.b.enemies[0].hp);
  assert.ok(dual.b.enemies[0].hp<empty.b.enemies[0].hp);
  assert.equal(shield.after.offhandAttack,0);
  assert.equal(shield.after.res,shield.before.res);
  assert.equal(shield.after.spd,shield.before.spd-5);
  assert.ok(shield.after.def>shield.before.def);
  const before = shield.after.def, gear=shield.m.equip.offhand, def=data.equipment.get(gear.id);
  gear.enh=10;
  const rawDelta=equipmentTier(data,def.star).armorBase*1.6/3*1.10*aptitudeMul(data,shield.m.job,def)
    *data.balance.enhance_value_per_level*10;
  assert.ok(Math.abs(computeStats(data,shield.m).def-before-rawDelta)<1);
});

test('専用小盾は戦闘で80/115/110/95/20。強化・再付与・ロード後も固定相性の値は不変', () => {
  const g=fresh(),m=g.party[0],def=data.equipment.get('cr_shield_coral');
  m.lv=Math.max(1, (def.star-1)*10);
  g.storage.materials={map3_coral_shelka_core:3,essence_life_1:1,enchant_powder:100,enhancement_stone_1:15};
  assert.ok(canCraft(data,g,def));
  craft(data,g,def,()=>0);
  const shield=g.storage.gear.at(-1);
  assert.equal(equipmentBaseMultiplier(data,def,shield),1.1);
  assert.equal(Object.keys(uniqueCandidates(data,def)).length,4);
  assert.ok(!Object.keys(uniqueCandidates(data,def)).some(k=>k in def.intrinsicEffects));
  assert.equal(describeIntrinsicEffects(data,def),'水ダメージ−20% ／ 雷ダメージ＋15%');
  equipFromStorage(data,g,m,'offhand',shield.uid);
  const battle=createBattle(data,g,{enemies:[makeEnemy(data,'slime',{lv:1})],seed:1});
  const dealt=(el)=>Math.round(100*allyElementMultiplier(data,g,battle,0,el,true));
  assert.equal(dealt('water'),80);
  assert.equal(dealt('thunder'),115);
  battle.incenseBuffs={'eres:thunder':[.05,2]};assert.equal(dealt('thunder'),110);
  battle.incenseBuffs={'eres:thunder':[.2,2]};assert.equal(dealt('thunder'),95);
  battle.incenseBuffs={'eres:water':[.8,2]};assert.equal(dealt('water'),20);
  const rng=()=>0;
  enhance(data,g,shield,rng);
  enchant(data,g,shield,null,rng);
  reroll(data,g,shield,Object.keys(shield.affixes)[0],rng);
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(g);
  const saved=new GameSession({storage});
  for(const n of [0,5,10]){
    const copy=saved.game.party[0].equip.offhand;copy.enh=n;
    const effects=gearEffects(copy,def);
    assert.equal(effects['ELEM_RES:water'],20);
    assert.equal(effects['ELEM_RES:thunder'],-15);
  }
  assert.throws(()=>sellGear(data,g,shield.uid));
  unequip(data,g,m,'offhand');
  assert.ok(sellGear(data,g,shield.uid)>0);
});

test('MAP1〜5の盾レシピの素材は公開配置から取れ、汎用盾は通常戦と同じ装備抽選経路を通る', () => {
  const g=fresh(), nodes=data.worldRoutes.nodes;
  for(const r of data.recipes.filter(r=>r.slot==='shield')){
    const def=data.equipment.get(r.id);
    assert.ok(craftAccess(data,def)?.recipe,r.id);
    assert.equal(Number(r.gold),Number(data.economy.get(def.star).craft_gold),r.id);
    const [rare,essence]=parseAmounts(r.materials);
    const sourceId=rare.id==='stone_giant_rare'?'map2_pass_grondel':data.materials.get(rare.id)?.sourceMonster;
    const site=nodes.find(n=>n.bossId===sourceId||Object.values(n.fixedBattles??{}).some(x=>x.boss===sourceId));
    assert.ok(site,r.id);
    const enemy=makeEnemy(data,sourceId,{dungeonId:site.id,boss:true});
    assert.ok(materialsForEnemy(data,site.id,enemy,()=>0).some(x=>x.id===rare.id),rare.id);
    assert.ok(Object.entries(data.essences.conversions).some(([id,to])=>to===essence.id
      && nodes.some(n=>n.region<=site.region && n.pool.includes(data.materials.get(id).sourceMonster))),essence.id);
  }
  g.facilities.workshop=1;g.storage.materials={essence_life_1:3};
  for(const kind of data.shieldTypes.keys()) craft(data,g,data.equipment.get(kind+'_t1'),seededRng(101));
  const values=[.75,.1,.1,.1],gear=rollGearDrop(data,g,'map1_grassland',1,()=>values.shift()??.1,{commonOnly:true});
  assert.equal(data.equipment.get(gear.id).slot,'shield');
  g.storage.gear.push(gear);
  dismantle(data,g,gear);
  assert.ok(!g.storage.gear.some(x=>x.uid===gear.uid));
});
