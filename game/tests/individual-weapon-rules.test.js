import test from 'node:test';
import assert from 'node:assert/strict';
import {loadData} from '../../sim/balance.mjs';
import {GameSession} from '../js/save.js';
import {MemoryStorage, readJson} from './helpers.js';
import {createNewGame, defaultPartySpecs, normalizeGame} from '../js/game-state.js';
import {installCombatRulebook, stagedWeaponBalance} from '../js/combat-rulebook.js';
import {individualWeaponRules, weaponCategoryFeature, weaponCategoryTraits} from '../js/individual-equipment.js';
import {computeStats, equipmentAttackPreview, makeGear, maxHp, maxMp, weaponPower, spellPower} from '../js/character.js';
import {createBattle, makeEnemy, resolvePending, setPending, skillMp} from '../js/battle.js';
import {rollBattleLoot} from '../js/loot.js';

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
  assert.ok(equipmentAttackPreview(prev.data,prev.m).heal>equipmentAttackPreview(a.data,a.m).heal);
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
