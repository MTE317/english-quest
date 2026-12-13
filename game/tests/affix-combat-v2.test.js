import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { readJson } from './helpers.js';
import { installCombatRulebook } from '../js/combat-rulebook.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, maxHp, maxMp } from '../js/character.js';
import { createBattle, makeEnemy, resolvePending, setPending, skillMp } from '../js/battle.js';
import { describeEffect } from '../js/equipment-effects.js';
import { monsterCatalogDetail } from '../js/ui/monster-catalog-view.js';

const zero=loadData({worldLayout:'map5'});
function scene({job='warrior',weapon='sword',affixes={},flags=true,seed=3,enemyCount=1}={}){
  const data=structuredClone(zero);
  data.equipmentRules.activeAffixGeneration=flags?2:0;
  installCombatRulebook(data,{...readJson('combat_rules.json'),activeGeneration:flags?1:0});
  data.balance.battle_formulas.ally_rand=[1,1];
  data.balance.battle_formulas.crit_cap=0;
  const specs=defaultPartySpecs(data);specs[0].job=job;
  const game=createNewGame(data,specs),m=game.party[0];
  for(const ally of game.party){ally.lv=20;ally.hp=maxHp(data,ally);ally.mp=maxMp(data,ally);
    ally.learned=[];ally.loadout={actions:[],passives:[],ultimate:null};}
  m.equip.weapon=makeGear(game,weapon+'_t1',{affixes,affixGeneration:2,effectSchema:2,affixContext:{source:'drop',workshopMultiplier:1}});
  const enemies=Array.from({length:enemyCount},()=>Object.assign(makeEnemy(data,'goblin',{lv:3}),
    {hp:99999,maxHp:99999,def:0,res:0,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],skillProfile:null}));
  const battle=createBattle(data,game,{enemies,seed});
  battle.round=1;
  return {data,game,m,battle,enemies,enemy:enemies[0]};
}
function act(c,id=null,target=0,correct=true,kind='skill'){
  if(id&&kind==='skill'&&!c.m.learned.includes(id)){
    c.m.learned.push(id);c.m.loadout.actions.push(id);
  }
  c.battle.turn={side:'ally',i:0,bleedProcessed:true};
  c.battle.queue=[];
  const before=c.enemy.hp;
  setPending(c.battle,id?{type:kind,skillId:id,itemId:id,target}:{type:'attack',target},{});
  const result=resolvePending(c.data,c.game,c.battle,correct);
  assert.equal(result.blocked,undefined);
  return before-c.enemy.hp;
}
const damage=(affixes={},options={})=>{
  const {id,def=0,res=0,evasion=0,...setup}=options;
  const c=scene({...setup,affixes});Object.assign(c.enemy,{def,res,evasion});
  return act(c,id);
};

test('HIT participates in a real attack only on the new battle rules; % and points are distinct in text',()=>{
  const old=scene();assert.equal(old.battle.affixRulesGeneration,2);
  assert.equal(damage({}, {evasion:1}),0);
  assert.ok(damage({HIT:100},{evasion:1})>0);
  assert.equal(damage({HIT:100},{evasion:1,flags:false}),0);
  assert.match(describeEffect(old.data,'HIT',10),/10ポイント/);
  assert.match(describeEffect(old.data,'WEAPON_SKILL_DMG',10),/10%/);
});

test('RES pierce ignores at most half of RES and never applies to physical or fixed attacks',()=>{
  const magic={job:'black_mage',weapon:'staff',id:'black_mage_A01',res:600};
  assert.ok(damage({RES_PIERCE:500},magic)>damage({},magic));
  assert.equal(damage({RES_PIERCE:500},magic),damage({RES_PIERCE:50},magic));
  assert.equal(damage({RES_PIERCE:500},magic),damage({}, {...magic,res:300}));
  assert.equal(damage({RES_PIERCE:500},{def:600}),damage({}, {def:600}));
});

test('three damage effects only modify their attack mode and never the DEF shield skill',()=>{
  const all={NORMAL_DMG:30,WEAPON_SKILL_DMG:30,MAGIC_DMG:30};
  const modes=[[{},'NORMAL_DMG'],[{id:'warrior_A01'},'WEAPON_SKILL_DMG'],
    [{job:'black_mage',weapon:'staff',id:'black_mage_A01'},'MAGIC_DMG']];
  for(const [mode,key] of modes){
    assert.ok(damage({[key]:30},mode)>damage({},mode));
    assert.equal(damage(all,mode),damage({[key]:30},mode));
  }
  const shieldHit=affixes=>{const c=scene({job:'knight',affixes});c.m.equip.offhand=makeGear(c.game,'shield_t1');return act(c,'knight_A03');};
  assert.ok(shieldHit({})>0);assert.equal(shieldHit(all),shieldHit({}));
});

test('only the strongest matching type and status apply, with shared equipment total capped at +150%',()=>{
  function shot(affixes){
    const c=scene({affixes});c.enemy.types=['beast','dragon'];
    c.enemy.statuses={poison:{turns:2,n:1},burn:{turns:2,n:1}};
    return act(c);
  }
  const best={'TYPE_BONUS:beast':35,'VS_STATUS:poison':31};
  const other={'TYPE_BONUS:dragon':20,'VS_STATUS:burn':30,VS_DEBUFFED:25};
  assert.equal(shot(best),shot({...best,...other}));
  const baseline=shot({});
  const stacked=shot({'TYPE_BONUS:beast':800,'ELEM_DMG:slash':800,'VS_STATUS:burn':800,NORMAL_DMG:800});
  assert.ok(Math.abs(stacked-baseline*2.5)<2,`${baseline} versus ${stacked}`);
});

test('normal attack ailment budget is one even with many hits/targets; a secondary target is never affected',()=>{
  const count=({flags,seed})=>{
    const c=scene({weapon:'whip',enemyCount:3,seed,affixes:{'STATUS_ON_HIT:poison':50,'STATUS_ON_HIT:burn':50,'STATUS_ON_HIT:blind':50},flags});
    for(const enemy of c.enemies)enemy.statusAffinity={poison:'★',burn:'★',blind:'★'};
    act(c);
    return c.enemies.map(enemy=>Object.keys(enemy.statuses).length);
  };
  let affected=0;
  for(let seed=1;seed<=12;seed++){
    const [main,...other]=count({flags:true,seed});
    assert.ok(main<=1);assert.deepEqual(other,[0,0]);affected+=main;
  }
  assert.ok(affected>0);
});

test('healing received works for ordinary healing spells, not HP-restoring items',()=>{
  function cast(gear,kind){
    const c=scene({job:'white_mage',weapon:'staff'});
    const target=c.game.party[1];target.hp=1;
    target.equip.accessory1=makeGear(c.game,'ring_t1',{affixes:gear,affixGeneration:2,effectSchema:2});
    c.game.items.potion=1;
    act(c,kind==='skill'?'white_mage_A01':'potion',1,true,kind);
    return target.hp;
  }
  const base=cast({},'skill');
  assert.ok(cast({HEAL_RECEIVED:500},'skill')>base);
  assert.equal(cast({HEAL_RECEIVED:500},'skill'),cast({HEAL_RECEIVED:50},'skill'));
  assert.equal(cast({HEAL_RECEIVED:500},'item'),cast({},'item'));
});

test('protection boosts caster-created initial durability, not duration, and respects the shared HP cap',()=>{
  const result=(affixes,targetAffixes={})=>{
    const c=scene({job:'white_mage',weapon:'staff',affixes});const target=c.game.party[1];
    target.equip.weapon.affixes=targetAffixes;
    act(c,'white_mage_A06',1);
    return {effect:c.battle.allies[1].masterEffects.white_mage_A06, maximum:maxHp(c.data,target)};
  };
  const normal=result({}), stronger=result({SHIELD_POWER:500});
  assert.ok(stronger.effect.shield>normal.effect.shield);
  assert.equal(stronger.effect.shield,result({SHIELD_POWER:50}).effect.shield);
  assert.equal(normal.effect.shield,result({},{SHIELD_POWER:50}).effect.shield);
  assert.equal(stronger.effect.remaining,normal.effect.remaining);
  assert.ok(stronger.effect.shield<=stronger.maximum*.5);
});

test('bonus MP from an attack skill shares the 5% equipment budget without changing normal recovery',()=>{
  const c=scene({job:'black_mage',weapon:'staff',affixes:{CRIT_MP:500}});
  c.data.balance.battle_formulas.crit_cap=.85;c.m.equip.weapon.affixes.CRT=1000;
  c.battle.rng=1;
  const skill=c.data.skills.get('black_mage_A01');
  const paid=skillMp(c.data,c.m,skill,{battle:c.battle,actor:0});
  c.m.mp=paid;
  act(c,skill.id);
  assert.ok(c.m.mp<=Math.ceil(maxMp(c.data,c.m)*.05));assert.ok(c.m.mp<=paid);
  const ordinary=scene();ordinary.m.mp=0;act(ordinary);
  assert.equal(ordinary.m.mp,Math.ceil(maxMp(ordinary.data,ordinary.m)*.1));
});

test('monster detail only renders conversion destinations after encounter and drops disclosure',()=>{
  const c=scene(), m=c.data.monsters.get('wind_spirit');
  assert.deepEqual(monsterCatalogDetail(c.data,c.game,m),[]);
  const document=globalThis.document, Node=globalThis.Node;
  class FakeNode {constructor(text=''){this.text=text;this.children=[];}
    setAttribute(){} append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    addEventListener(){} get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}}
  globalThis.Node=FakeNode;
  globalThis.document={createElement:()=>new FakeNode(),createTextNode:x=>new FakeNode(String(x))};
  try{
    c.game.catalog={monsters:[m.id],defeats:{[m.id]:4}};
    const render=()=>monsterCatalogDetail(c.data,c.game,m).filter(Boolean).map(x=>x.textContent).join(' ');
    assert.ok(!render().includes('精霊のエッセンス'));
    assert.match(render(),/討伐 4\/5/);
    c.game.catalog.defeats[m.id]=5;
    assert.match(render(),/風の結晶 → 精霊のエッセンス/);
  }finally{globalThis.document=document;globalThis.Node=Node;}
});
