import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp, spellPower } from '../js/character.js';
import { effectiveSkill } from '../js/growth.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { rand, battleStats, collectBattleHits, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { expeditionMagicStoneSnapshot } from '../js/magic-stone-state.js';

const data = await loadPublicGameData();
const relic = 'V2-archaeologist-A04', rain = 'V2-white_mage-A02';
const staff = 'V2-white_mage-P08', rescue = 'V2-white_mage-P03';

function fixture(skillId, passives = [], stones = [], level = 45) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const actor = 3, caster = game.party[actor], target = game.party[0];
  caster.job = data.skills.get(skillId).job;
  if (!caster.visitedJobs.includes(caster.job)) caster.visitedJobs.push(caster.job);
  caster.learned = [skillId, ...passives];
  caster.loadout = { actions: [skillId], passives, ultimate: [] };
  for (const member of game.party) {
    member.lv = level;
    member.hp = maxHp(data,member);
    member.mp = maxMp(data,member);
  }
  game.magicStoneV1.nextUid = stones.length + 1;
  game.magicStoneV1.instances = stones.map((itemId,i) =>
    ({ uid:'ms:'+(i+1), itemId, ownerMemberId:caster.id, slotIndex:i }));
  const enemy = makeEnemy(data,'goblin',{lv:1});
  const b = createBattle(data,game,{enemies:[enemy],seed:200,
    expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
  assert.equal(b.magicStoneLoadouts?.[0].stones.length ?? 0,stones.length);
  function cast(extra = {}) {
    b.round = 1;
    b.turn = {side:'ally',i:actor,bleedProcessed:true};
    setPending(b,{type:'skill',skillId,target:0,...extra},{});
    const result = resolvePending(data,game,b,true);
    assert.equal(result.blocked,undefined);
  }
  return {game,b,actor,caster,target,ally:b.allies[0],enemy,cast};
}

// 同じ攻撃の属性・分析状態だけを切り替え、通常容量と強化容量の境界を比較する。
function incoming({scanned = true, element = 'fire', power = 1, ward = 'fire'} = {}) {
  const {game,b,target,ally,enemy,cast} = fixture(relic);
  game.catalog.affinities = {goblin:{scanned}};
  cast({element:ward});
  const initial = ally.masterEffects[relic].shield;
  const hp = target.hp;
  enemy.skillProfile = {version:2,skills:[{id:'test',name:'検証攻撃',kind:'attack',basic:true,
    element,magic:true,power,weight:10,targets:'all',mp:0,cooldown:0}]};
  enemy.str = enemy.mag = 640;
  enemy.mp = 50;
  b.turn = null;
  b.queue = [{side:'enemy',i:0},{side:'ally',i:1}];
  const hits = collectBattleHits(b,()=>nextTurn(data,game,b));
  const damage = hits.filter(h=>h.target.side==='ally' && h.target.i===0).reduce((n,h)=>n+h.damage,0);
  assert.equal(damage,hp-target.hp);
  return {initial,damage,hp:target.hp,remaining:ally.masterEffects[relic]?.shield ?? 0,log:b.log};
}

test('遺物の障壁は分析済みの敵の攻撃でも整数の吸収量・被害・残HPを保つ',()=>{
  const plain = incoming({scanned:false}), boosted = incoming();
  const raw = plain.damage + plain.initial;
  const capacity = Math.round(plain.initial * 1.30 / 0.85);
  assert.ok(raw > capacity && capacity > plain.initial);
  assert.equal(plain.remaining,0);
  assert.equal(boosted.remaining,0);
  assert.equal(boosted.damage,raw-capacity);
  assert.ok(Number.isSafeInteger(boosted.hp));
  assert.ok(boosted.log.some(line=>line.includes('防護が'+capacity+'のダメージを防いだ')));
});

test('遺物の障壁は属性違いでは消費せず、部分吸収では未強化時の単位で残す',()=>{
  const other = incoming({element:'ice'}), partial = incoming({power:0.25});
  assert.ok(other.damage>0);
  assert.equal(other.remaining,other.initial);
  assert.equal(partial.damage,0);
  const raw = incoming({power:0.25,ward:'ice'}).damage;
  assert.ok(raw>0 && raw<partial.initial);
  assert.equal(partial.remaining,Math.round(partial.initial-raw*0.85/1.30));
});

test('救護の決意による増加分で初めて最大HPを超える場合にも聖杖の心得が発動する',()=>{
  const {game,b,actor,caster,target,ally,cast} = fixture(rain,[staff,rescue]);
  target.lv = 7;
  target.hp = 5;
  const max = maxHp(data,target), deficit = max-target.hp;
  const mnd = battleStats(data,game,b,actor).mnd;
  const base = mnd + Math.min(spellPower(data,caster)*0.5,mnd*0.35);
  const skill = id=>effectiveSkill(data,caster,data.skills.get(id)).effect;
  const normal = base * (1+skill(staff).mod.healp) * skill(rain).m;
  const enhanced = normal * (1+skill(rescue).rules.low_hp_healing.rate);
  assert.ok(normal<deficit && enhanced>deficit);
  const shield = Math.round((enhanced-deficit)*skill(staff).rules.f2Overheal);
  assert.ok(shield>0 && shield<max*0.10);
  cast();
  assert.equal(target.hp,max);
  assert.equal(ally.masterEffects['staff:3']?.shield,shield);
});

test('治癒・守護・節魔は公開マスターの3等級の補正を各1回適用する',()=>{
  for (const [rank,rate,mpRate] of [['low',0.10,0.10],['mid',0.20,0.15],['high',0.30,0.25]]) {
    // 上級2個の合計容量は上限を超えるため、各効果を個別に検査する。
    const {game,b,actor,caster,target,cast} = fixture(rain,[],['gem_all_support_heal_'+rank],90);
    const mnd = battleStats(data,game,b,actor).mnd;
    const base = mnd+Math.min(spellPower(data,caster)*0.5,mnd*0.35);
    const skill = effectiveSkill(data,caster,data.skills.get(rain));
    const cost = skill.mp*(1+(data.balance.mp_rules?.skill_mp_per_lv??0)*(caster.lv-1));
    target.hp = 1;
    cast();
    assert.equal(target.hp-1,Math.round(base*skill.effect.m*(1+rate)),rank);
    const saving = fixture(rain,[],['gem_all_support_mp_'+rank],90);
    const mp = saving.caster.mp;
    saving.target.hp = 1;
    saving.cast();
    assert.equal(mp-saving.caster.mp,Math.ceil(cost*(1-mpRate)),rank);

    const guard = fixture(relic,[],['gem_all_support_shield_'+rank],90);
    const res = battleStats(data,guard.game,guard.b,guard.actor).res;
    const scale = effectiveSkill(data,guard.caster,data.skills.get(relic)).effect.rules.industry.shield;
    guard.cast({element:'fire'});
    assert.equal(guard.ally.masterEffects[relic].shield,
      Math.floor(Math.floor(10+0.5*guard.caster.lv+res)*scale*(1+rate)),rank);
  }
});

test('通常攻撃は品質、戦神征伐章と猛撃の加算、炎変換後の弱点と防御を順に反映する',()=>{
  const catalog = data.fixedEquipmentCatalog;
  const sword = catalog.get('weapon_sword_1h_s12');
  for (const quality of [0,1,2,3]) {
    const game = createNewGame(data,defaultPartySpecs(data)), member = game.party[0];
    member.lv = 120;
    member.equip = {
      weapon:makeFixedEquipmentGear(catalog,game,sword.id,quality),
      accessory1:makeFixedEquipmentGear(catalog,game,'acc_special_fury_s12',0),
    };
    member.loadout = {actions:[],passives:[],ultimate:[]};
    member.hp = maxHp(data,member);
    member.mp = maxMp(data,member);
    game.magicStoneV1.nextUid = 3;
    game.magicStoneV1.instances = ['gem_blade_elem_fire_high','gem_all_atk_normal_mid'].map((itemId,i) =>
      ({uid:'ms:'+(i+1),itemId,ownerMemberId:member.id,slotIndex:i}));
    const enemy = Object.assign(makeEnemy(data,'goblin',{lv:1}),{hp:100000,maxHp:100000,
      weak:['fire'],strongWeak:[],immune:[],resist:[],def:100,res:300,evasion:0,gearGapStar:0});
    const seed = 38, b = createBattle(data,game,{enemies:[enemy],seed,
      expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
    b.round = 1;
    b.turn = {side:'ally',i:0,bleedProcessed:true};
    const stats = battleStats(data,game,b,0), rolls = {rng:seed};
    assert.ok(rand(rolls)>stats.crit);
    const variance = 0.95 + 0.10*rand(rolls);
    const reference = stats.str*0.8 + stats.dex*0.2 + sword.qualityBase[quality].weapon;
    // 斬撃40%は物防、炎60%は魔防。炎にだけ弱点1.5倍。
    const expected = Math.round(reference * variance * (1+0.14+0.25) * (0.4/2+0.6*1.5/4));
    setPending(b,{type:'attack',target:0},{});
    assert.equal(resolvePending(data,game,b,true).blocked,undefined);
    assert.equal(enemy.maxHp-enemy.hp,expected,'品質+'+quality);
  }
});
