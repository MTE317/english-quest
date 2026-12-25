import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun, useIncense, fieldItemChange, useItemOutsideBattle, returnToTown } from '../js/dungeon.js';
import { worldNode } from '../js/world-journey.js';
import { availableIncense, incenseForDeparture } from '../js/ui/expedition-incense.js';
import { sharedExperience } from '../js/ui/expedition-ui.js';

const data = await loadLiveData();
const grass = worldNode(data, '01');
function fresh() {
  const game = createNewGame(data, defaultPartySpecs(data));
  Object.assign(game.items, { search_g1: 2, reward_gold_g2: 1, bounty_lure_g1: 1, element_guard: 2, status_guard: 2, healing_incense: 2, potion: 3, antidote: 1 });
  return game;
}

test('出発前の3枠は消費せず、入場できたときだけ各1個を消費。途中の上書きと前回設定の保持', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  const plan={reward:'search_g1',target:{category:'armor',kind:null},encounter:'bounty_lure_g1',combat:'element_guard',guardTarget:'fire'};
  const before={...session.game.items};
  assert.deepEqual(availableIncense(data,session.game,grass,plan),plan);
  const options={dungeonId:grass.id,stoneId:'00',seed:48312,...incenseForDeparture(plan)};
  assert.throws(()=>startRun(data,session,{...options,worldStoneId:'map_stone_2'}));
  assert.throws(()=>startRun(data,session,{...options,resistanceIncense:{combat:{id:'element_guard',target:'invalid'}}}));
  assert.throws(()=>startRun(data,session,{...options,resistanceIncense:{element:'element_guard',status:'status_guard'}}));
  assert.deepEqual(session.game.items,before);
  startRun(data,session,options);
  const resumed=new GameSession({storage});
  assert.equal(resumed.run.dropIncense.category,'armor');
  for(const key of ['reward','encounter','combat'])assert.equal(resumed.game.items[plan[key]]??0,before[plan[key]]-1);
  assert.equal(resumed.run.incense.combat.battles,3);
  assert.equal(resumed.run.incense.combat.key,'eres:fire');
  useIncense(data,resumed,'status_guard','継続ダメージ');
  assert.deepEqual(Object.keys(resumed.run.incense),['combat','combat2']);
  assert.equal(resumed.run.incense.combat.key,'eres:fire');
  assert.equal(resumed.run.incense.combat2.key,'sres:継続ダメージ');
  assert.equal(resumed.run.incense.combat2.value,.4);
  returnToTown(data,resumed,'return_feather');
  const town=new GameSession({storage});
  assert.equal(town.game.worldJourney.lastDeparture.dungeonId,grass.id);
  assert.deepEqual(town.game.worldJourney.lastDeparture.resistance.combat,{id:'element_guard',target:'fire'});
  assert.deepEqual(availableIncense(data,town.game,grass,plan),{reward:plan.reward,combat:plan.combat,target:plan.target,guardTarget:'fire'});
});

test('★不一致・賞金首なし・枠違いの香は前回設定から復元しない', () => {
  assert.deepEqual(availableIncense(data,fresh(),worldNode(data,'02'),{
    reward:'reward_gold_g2',encounter:'bounty_lure_g1',status:'element_guard',target:{category:'armor'},
  }),{});
});

test('個別の回復量と実行結果が一致し、効果のない薬は減らず、全体回復は1個だけ消費', () => {
  const game = fresh();
  const [one, two, three] = game.party;
  const hp = one.hp;
  for (const id of ['potion', 'antidote', 'healing_incense']) {
    const count = game.items[id];
    assert.throws(() => useItemOutsideBattle(data, game, id, 0), /効果/);
    assert.equal(game.items[id], count);
  }
  one.hp -= 1;
  const change = fieldItemChange(data, data.items.get('potion'), one);
  assert.equal(change.hp, hp);
  assert.equal(one.hp, hp - 1);
  useItemOutsideBattle(data, game, 'potion', 0);
  assert.equal(one.hp, change.hp);
  one.hp = two.hp = 1;
  three.hp = 0;
  useItemOutsideBattle(data, game, 'healing_incense', 0);
  assert.ok(one.hp > 1 && two.hp > 1);
  assert.equal(three.hp, 0);
  assert.equal(game.items.healing_incense, 1);
});

test('全員同じときだけ獲得EXPをまとめる。0EXPと未取得の区別を保つ', () => {
  assert.equal(sharedExperience([{ xp: 45 }, { xp: 45 }]), 45);
  assert.equal(sharedExperience([{ xp: 45 }, { xp: 0 }]), null);
  assert.equal(sharedExperience([{ xp: 0 }]), 0);
  assert.equal(sharedExperience([]), null);
});

test('新しい耐性の香は対象にのみ効き、3勝で失効する',async()=>{
  const {startNextBattle,afterBattle,chooseWorldBounty,flushPendingLoot}=await import('../js/dungeon.js');
  const {allyElementMultiplier,allyStatusChance}=await import('../js/battle.js');
  const s=new GameSession({storage:new MemoryStorage()});s.startNew(fresh());
  startRun(data,s,{dungeonId:grass.id,stoneId:'00',seed:48312,resistanceIncense:{combat:{id:'element_guard',target:'fire'}}});
  for(let n=3;n>0;n--){
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'challenge',s.run.bountyEncounter.instanceId);
    const b=s.run.battle,no={...b,incenseBuffs:{}};
    assert.equal(s.run.incense.combat.battles,n);
    assert(Math.abs(allyElementMultiplier(data,s.game,no,0,'fire')-allyElementMultiplier(data,s.game,b,0,'fire')-.3)<1e-8);
    assert.equal(allyElementMultiplier(data,s.game,no,0,'ice'),allyElementMultiplier(data,s.game,b,0,'ice'));
    assert.throws(()=>useIncense(data,s,'status_guard','継続ダメージ'),/戦闘の外/);
    s.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
    afterBattle(data,s);flushPendingLoot(data,s);
  }
  assert.equal(s.run.incense,undefined);
});

test('戦闘3枠：在庫・対象・攻勢排他・等級を出発前に検証し、5枠を一緒に保存', async()=>{
  const {incenseBuffs,combatIncenseSlots,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty}=await import('../js/dungeon.js');
  const storage=new MemoryStorage(), s=new GameSession({storage}), game=fresh();
  Object.assign(game.items,{offense_g1:3,offense_g2:1,element_guard:3,status_guard:3,monster_lure:1});
  s.startNew(game);
  const choice=(id,target)=>({id,target});
  const fire=choice('element_guard','fire'),ice=choice('element_guard','ice'),
    phys=choice('offense_g1','physical'),magic=choice('offense_g1','magic');
  const options={dungeonId:grass.id,stoneId:'00',seed:48312};
  const rejected=[
    {combat:fire,combat2:fire},
    {combat:phys,combat2:magic},
    {combat:choice('offense_g2','physical')},
    {combat:choice('offense_g1','fire')},
    {combat4:fire},
    {combat:fire,combat2:ice,combat3:choice('element_guard','slash'),combat4:choice('element_guard','blunt')}
  ];
  const before=structuredClone(s.game.items);
  for(const guards of rejected){assert.throws(()=>startRun(data,s,{...options,resistanceIncense:guards}));assert.deepEqual(s.game.items,before);assert(!s.run);}
  s.game.items.element_guard=1;
  assert.throws(()=>startRun(data,s,{...options,resistanceIncense:{combat:fire,combat2:ice}}),/在庫/);
  assert.equal(s.game.items.element_guard,1);
  s.game.items.element_guard=3;
  const plan={combat:'element_guard',guardTarget:'fire',combat2:'element_guard',guardTarget2:'ice',combat3:'offense_g1',guardTarget3:'physical',reward:'search_g1',target:{category:'armor',kind:null},encounter:'monster_lure'};
  assert.deepEqual(availableIncense(data,s.game,grass,plan),plan);
  const duplicate=availableIncense(data,s.game,grass,{...plan,guardTarget2:'fire'});
  assert.equal(duplicate.combat2,undefined);assert.equal(duplicate.combat3,plan.combat3);
  startRun(data,s,{...options,...incenseForDeparture(plan)});
  const r=new GameSession({storage});
  assert.equal(r.game.items.element_guard,1);assert.equal(r.game.items.offense_g1,2);
  assert.equal(r.game.items.search_g1,1);assert.equal(r.game.items.monster_lure,undefined);
  assert.equal(r.run.alchemyReward.family,'search');assert.equal(r.run.alchemyEncounter.key,'monster');
  assert.deepEqual(Object.keys(combatIncenseSlots(r.run)),['combat','combat2','combat3']);
  assert.deepEqual(incenseBuffs(r.run,1),{'eres:fire':[.3,9999],'eres:ice':[.3,9999],'odmg:physical':[.15,9999]});
  assert(!('odmg:physical' in incenseBuffs(r.run,3)));assert.equal(incenseBuffs(r.run,3)['eres:ice'][0],.3);
  const saved=structuredClone(r.run.incense),count=structuredClone(r.game.items);
  assert.throws(()=>useIncense(data,r,'status_guard','継続ダメージ'),/3枠/);
  assert.throws(()=>useIncense(data,r,'offense_g1','magic','combat'),/重複/);
  assert.throws(()=>useIncense(data,r,'offense_g2','magic','combat3'),/★帯/);
  assert.deepEqual(r.run.incense,saved);assert.deepEqual(r.game.items,count);
  useIncense(data,r,'offense_g1','weak','combat3');
  assert.equal(r.run.incense.combat3.key,'odmg:weak');assert.deepEqual(r.run.incense.combat,saved.combat);
  useIncense(data,r,'status_guard','継続ダメージ','combat2');
  assert.equal(r.run.incense.combat2.key,'sres:継続ダメージ');
  for(let n=3;n>0;n--){
    startNextBattle(data,r);
    if(r.run.state==='bounty_choice')chooseWorldBounty(data,r,'skip',r.run.bountyEncounter.instanceId);
    const b=r.run.battle;
    assert.deepEqual(b.incenseBuffs,incenseBuffs(r.run,1));
    assert.equal(r.run.incense.combat3.battles,n);
    r.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
    afterBattle(data,r);flushPendingLoot(data,r);
  }
  assert.equal(r.run.incense,undefined);
});
