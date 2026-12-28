import test from 'node:test';
import assert from 'node:assert/strict';
import {loadData} from '../../sim/balance.mjs';
import {GameSession} from '../js/save.js';
import {MemoryStorage, readJson} from './helpers.js';
import {createNewGame, defaultPartySpecs, normalizeGame} from '../js/game-state.js';
import {installCombatRulebook, stagedWeaponBalance} from '../js/combat-rulebook.js';
import {individualWeaponRules, installIndividualEquipment, weaponCategoryFeature, weaponCategoryTraits} from '../js/individual-equipment.js';
import {computeStats, equipmentAttackPreview, gearDef, makeGear, maxHp, maxMp, weaponPower, spellPower} from '../js/character.js';
import {createBattle, makeEnemy, resolvePending, setPending, skillMp} from '../js/battle.js';
import {rollBattleLoot} from '../js/loot.js';
import {craft} from '../verification/legacy-adventure-v3/workshop.js';

const raw=loadData({worldLayout:'map5'});
function fixture(job,weapon,affixes={},normal=true) {
  const data=structuredClone(raw);
  installCombatRulebook(data,{...readJson('combat_rules.json'),activeGeneration:1});
  data.equipmentRules.activeAffixGeneration=2;
  data.balance.battle_formulas.ally_rand=[1,1];data.balance.battle_formulas.crit_cap=0;
  const specs=defaultPartySpecs(data);specs[0].job=job;
  const game=createNewGame(data,specs), m=game.party[0];
  m.lv=30;m.learned=[];m.loadout={actions:[],passives:[],ultimate:null};
  m.equip.weapon=makeGear(game,weapon+'_t1',{affixes,effectSchema:2,affixGeneration:2,affixContext:{source:'drop'}});
  if(!normal){delete m.individualWeaponRules;delete game.individualWeaponRules;}
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  const enemies=Array.from({length:3},()=>Object.assign(makeEnemy(data,'goblin',{lv:3}),{
    hp:10000,maxHp:10000,def:0,res:0,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],skillProfile:null
  }));
  const battle=createBattle(data,game,{enemies,seed:12});
  return {data,game,m,battle,enemies};
}
function hit({data,game,battle,enemies},skill=null){
  battle.turn={side:'ally',i:0,bleedProcessed:true};battle.queue=[];
  setPending(battle,skill?{type:'skill',skillId:skill,target:0}:{type:'attack',target:0},{});
  const outcome=resolvePending(data,game,battle,true);
  assert.equal(outcome.blocked,undefined);
  return enemies.map(e=>10000-e.hp);
}

test('all 16 categories keep physical/spell/velocity basis and original archived rule rows',()=>{
  const {data,game}=fixture('warrior','sword');
  for(const type of data.weaponTypes.values()){
    const base=stagedWeaponBalance(data,type.id,1,true), former=stagedWeaponBalance(data,type.id,1);
    for(const key of ['power','spell','spd'])assert.equal(base[key],former[key],type.id);
    for(const key of ['accuracy','crit','pierce','resFromSpell','mpFromSpell','normalAll'])assert.equal(base[key],0,type.id);
    assert.deepEqual(base.hits,[1]);
    assert.deepEqual(weaponCategoryTraits(data,type,game),{});
    assert.deepEqual(weaponCategoryTraits(data,type,{}),type.traits);
    assert.equal(weaponCategoryFeature(data,type,{}),type.feature);
    assert.match(weaponCategoryFeature(data,type,game),/系統共通の追加効果なし/);
  }
});

test('通常の全武器種と既存製作品が、入手時点によらず同★の基礎値を得る', () => {
  const {data, game, m} = fixture('warrior', 'sword');
  assert.equal(data.equipmentTiers.has(0), false);
  const bases = [16.8, 53, 88, 125, 175, 237, 316, 413, 530, 674, 850, 1075];
  assert.deepEqual([...data.equipmentTiers.values()].map(row => row.weaponBase), bases);
  for (const kind of data.weaponTypes.keys()) {
    const gear = makeGear(game, kind + '_t4', {affixGeneration: 2, effectSchema: 2});
    const legacyGear = makeGear(game, gear.id);
    assert.equal(gearDef(data, gear).star, 2);
    const power = weaponPower(data, m, gear);
    assert.ok(power > 0, kind);
    assert.equal(weaponPower(data, m, legacyGear), power, kind);
    data.equipmentTiers.get(2).weaponBase = 106;
    assert.ok([power * 2 - 1, power * 2].includes(weaponPower(data, m, gear)), kind);
    data.equipmentTiers.get(2).weaponBase = 53;
  }
  const crafted = makeGear(game, 'cr2_sword', {affixGeneration: 2, effectSchema: 2});
  const dropped = makeGear(game, 'sword_t4', {affixGeneration: 2, effectSchema: 2});
  const made = weaponPower(data, m, crafted), plain = weaponPower(data, m, dropped);
  assert.ok(made > (plain - 1) * 1.1 && made <= Math.ceil(plain * 1.1));
});

test('両手補正と二刀流のサブ攻撃が新しい武器基礎値を参照する', () => {
  const twoHanded = fixture('warrior', 'greatsword');
  const greatsword = makeGear(twoHanded.game, 'greatsword_t4', {effectSchema: 2});
  twoHanded.m.equip.weapon = greatsword;
  const twoHandPower = weaponPower(twoHanded.data, twoHanded.m, greatsword);
  twoHanded.data.combatRulebook.weaponBalance.twoHandBase = 1;
  const unscaled = weaponPower(twoHanded.data, twoHanded.m, greatsword);
  assert.ok(twoHandPower > (unscaled - 1) * 1.6 && twoHandPower <= Math.ceil(unscaled * 1.6));

  const dualStrike = (offhand) => {
    const scene = fixture('thief', 'dagger');
    const {data, game, m} = scene;
    m.learned = ['thief_P06'];
    m.loadout.passives = ['thief_P06'];
    if (offhand) m.equip.offhand = makeGear(game, offhand, {effectSchema: 2});
    return {preview: equipmentAttackPreview(data, m), damage: hit(scene)[0]};
  };
  const mainOnly = dualStrike();
  for (const offhand of ['dagger_t2', 'dagger_t4']) {
    const {preview, damage} = dualStrike(offhand);
    // 戦闘はサブ武器の一撃を丸めてから二刀目補正を適用する。
    assert.ok(Math.abs(damage - mainOnly.damage - Math.round(preview.subNormal)) <= 1);
  }
  assert.ok(dualStrike('dagger_t4').damage > dualStrike('dagger_t2').damage);
});

test('個別武器基礎値が制作・強化・戦闘と装備比較に反映され、通常武器と魔法補助値は独立する', () => {
  const {data, game, m} = fixture('black_mage', 'staff');
  const packed = readJson('individual_equipment_v2.json');
  const staff = packed.equipment.find(row => row[0] === 'cr2_staff');
  const shield = packed.equipment.find(row => row[2] === 'shield');
  const staffGear = makeGear(game, staff[0], {affixGeneration: 2, effectSchema: 2});
  m.equip.weapon = staffGear;
  const standardPower = weaponPower(data, m, staffGear);
  const standardSpellPower = spellPower(data, m);
  for (const invalid of [0, -1, '147', Infinity]) {
    staff[15] = invalid;
    assert.throws(() => installIndividualEquipment(data, packed), /個別武器の基礎値が不正：cr2_staff/);
  }
  staff[15] = 147;
  shield[15] = 147;
  assert.throws(() => installIndividualEquipment(data, packed), /個別武器の基礎値が不正/);
  delete shield[15];
  installIndividualEquipment(data, packed);
  game.facilities.workshop = 2;
  game.gold = 10000;
  const recipe = packed.recipes.find(row => row[1] === staff[0]);
  game.storage.materials = Object.fromEntries(recipe[5]);
  craft(data, game, data.equipment.get(staff[0]), () => 0.5);
  const crafted = game.storage.gear.at(-1);
  assert.equal(gearDef(data, crafted).weaponBase, 147);
  const craftedPower = weaponPower(data, m, crafted);
  assert.ok(craftedPower > (standardPower - 1) * 147 / 53 && craftedPower <= Math.ceil(standardPower * 147 / 53));
  assert.equal(gearDef(data, makeGear(game, 'staff_t4', {effectSchema: 2})).weaponBase, undefined);

  // 固有効果の抽選は検証対象から外し、同じ個体の基礎値だけを比較する。
  crafted.affixes = {};
  m.equip.weapon = crafted;
  assert.equal(spellPower(data, m), standardSpellPower);
  const improved = equipmentAttackPreview(data, m);
  crafted.enh = 5;
  assert.ok(equipmentAttackPreview(data, m).normal > improved.normal);
  crafted.enh = 0;
  const target = () => ({...makeEnemy(data, 'goblin', {lv: 3}), hp: 10000, maxHp: 10000,
    def: 0, res: 0, evasion: 0, weak: [], resist: [], immune: [], strongWeak: [], skillProfile: null});
  m.learned = ['black_mage_A01'];
  m.loadout.actions = ['black_mage_A01'];
  const damage = skill => {
    const enemies = [target()];
    const battle = createBattle(data, game, {enemies, seed: 12});
    return hit({data, game, battle, enemies}, skill)[0];
  };
  const improvedNormal = damage(null);
  const improvedMagic = damage('black_mage_A01');
  delete data.individualEquipment.definitions.get(staff[0]).weaponBase;
  assert.ok(improvedNormal > damage(null));
  assert.equal(improvedMagic, damage('black_mage_A01'));
});

test('saved old whip still hits all; new whip needs individual AoE, and explicit weapon skills remain',()=>{
  const old=fixture('beastmaster','whip',{},false), modern=fixture('beastmaster','whip');
  const stored=new MemoryStorage(), s=new GameSession({storage:stored});
  s.startNew(old.game);
  s.enterDungeon({dungeonId:'test',worldVersion:2});
  s.setBattle(old.battle);
  const reopened=new GameSession({storage:stored});
  normalizeGame(old.data,reopened.game,reopened.run);
  assert.equal(individualWeaponRules(old.data,reopened.run.battle),false);
  const enemies=reopened.run.battle.enemies;
  assert.ok(hit({data:old.data,game:reopened.game,battle:reopened.run.battle,enemies}).every(n=>n>0));
  assert.ok(individualWeaponRules(modern.data,modern.battle));
  const [first,...others]=hit(modern);assert.ok(first>0);assert.deepEqual(others,[0,0]);
  assert.ok(hit(fixture('beastmaster','whip',{NORMAL_ALL:50})).every(n=>n>0));
  const stance=fixture('monk','fist'), previous=fixture('monk','fist',{},false);
  const now=equipmentAttackPreview(stance.data,stance.m), archived=equipmentAttackPreview(previous.data,previous.m);
  assert.equal(now.weaponBase,archived.weaponBase);
  assert.ok(archived.normal>now.normal);
  const chosen=stance.data.skills.get('monk_A01');
  stance.m.learned=[chosen.id];stance.m.loadout.actions=[chosen.id];
  assert.ok(hit(stance,chosen.id)[0]>0);
  reopened.endBattle();reopened.leaveDungeon(g=>normalizeGame(old.data,g));
  assert.equal(new GameSession({storage:stored}).game.individualWeaponRules,true);
});

test('bow accuracy and axe defense ignore are gone, but HIT and DEF_PIERCE affixes still work',()=>{
  function attack(job,weapon,legacy,affixes={},enemy={}){
    const scene=fixture(job,weapon,affixes,!legacy);Object.assign(scene.enemies[0],enemy);return hit(scene)[0];
  }
  assert.ok(attack('warrior','axe',true,{},{def:500})>attack('warrior','axe',false,{},{def:500}));
  assert.ok(attack('warrior','axe',false,{DEF_PIERCE:15},{def:500})>attack('warrior','axe',false,{},{def:500}));
  const rates=(legacy,affixes)=>{
    let hitCount=0;
    for(let i=1;i<=32;i++){
      const scene=fixture('hunter','bow',affixes,!legacy);
      scene.battle.rng=i*817;scene.enemies[0].evasion=1;
      if(hit(scene)[0]>0)hitCount++;
    }
    return hitCount;
  };
  assert.equal(rates(false,{}),0);
  assert.ok(rates(true,{})>0);
  assert.ok(rates(false,{HIT:100})>0);
});

test('equipment power and SPD, staff spell base and skill MP view stay aligned to generation',()=>{
  const a=fixture('white_mage','staff'), prev=fixture('white_mage','staff',{},false);
  const as=computeStats(a.data,a.m), ps=computeStats(prev.data,prev.m);
  assert.equal(weaponPower(a.data,a.m,a.m.equip.weapon),weaponPower(prev.data,prev.m,prev.m.equip.weapon));
  assert.equal(as.spd,ps.spd);
  assert.equal(spellPower(a.data,a.m),spellPower(prev.data,prev.m));
  assert.ok(ps.res>as.res);
  assert.equal(equipmentAttackPreview(prev.data,prev.m).heal,equipmentAttackPreview(a.data,a.m).heal); // MND uses the same spell support, not retired categorical healing traits
  const x=fixture('warrior','sword'), old=fixture('warrior','sword',{},false);
  const skill={...x.data.skills.get('warrior_A01'),mp:40};
  assert.ok(skillMp(old.data,old.m,skill)<skillMp(x.data,x.m,skill));
  assert.equal(skillMp(x.data,x.m,skill),skillMp(x.data,x.m,skill,{battle:x.battle,actor:0}));
  const bard=fixture('bard','instrument',{},false);
  const oldCap=maxMp(bard.data,bard.m), mp=bard.m.mp;
  normalizeGame(bard.data,bard.game);
  assert.ok(maxMp(bard.data,bard.m)<oldCap);
  assert.ok(bard.m.mp<mp);assert.equal(bard.m.mp,maxMp(bard.data,bard.m));
});

test('short dagger material multiplier follows saved run and not staged generation on the newest page',()=>{
  const {data,game}=fixture('thief','dagger');
  const node='map1_grassland', monster=makeEnemy(data,'slime',{dungeonId:node});
  const limit=data.dropTables.get(node).materialRate;
  data.dropTables.get(node).materialRate=Math.min(.6,limit);
  const rate=data.dropTables.get(node).materialRate;
  assert.ok(rate>0);
  const rng=()=>rate*1.025;
  const old=rollBattleLoot(data,structuredClone(game),node,1,[monster],rng,{ruleSnapshot:{}});
  const modern=rollBattleLoot(data,structuredClone(game),node,1,[monster],rng,{ruleSnapshot:{individualWeaponRules:true}});
  assert.ok(old.materials.some(m=>m.id==='slime_mat'));
  assert.ok(!modern.materials.some(m=>m.id==='slime_mat'));
  assert.equal(modern.gear.length,old.gear.length);
});
