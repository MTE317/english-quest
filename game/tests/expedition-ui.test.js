import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun, useIncense, fieldItemChange, useItemOutsideBattle, returnToTown } from '../js/dungeon.js';
import { worldNode } from '../js/world-journey.js';
import { bountyProbability, planWorldBounty } from '../js/encounter.js';
import { availableIncense, incenseForDeparture, previousIncense } from '../verification/legacy-adventure-v3/expedition-incense.js';
import { sharedExperience } from '../js/ui/expedition-ui.js';

const data = await loadLiveData({adventureV4:false});
const grass = worldNode(data, '01');
function fresh() {
  const game = createNewGame(data, defaultPartySpecs(data));
  Object.assign(game.items, { search_g1: 2, reward_gold_g2: 1, bounty_lure_g1: 1, element_guard_g1: 2, status_guard_g1: 2, healing_incense: 2, potion: 3, antidote: 1 });
  return game;
}

test('出発前の3枠は消費せず、入場できたときだけ各1個を消費。途中の上書きと前回設定の保持', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  const plan={combat:{id:'element_guard_g1',target:'fire'},combat2:{id:'search_g1',target:{category:'armor',kind:null}},combat3:{id:'bounty_lure_g1'}};
  const before={...session.game.items};
  assert.deepEqual(availableIncense(data,session.game,grass,plan),plan);
  const options={dungeonId:grass.id,stoneId:'00',seed:48312,...incenseForDeparture(plan)};
  assert.throws(()=>startRun(data,session,{...options,worldStoneId:'map_stone_2'}));
  assert.throws(()=>startRun(data,session,{...options,incenseSelection:{...plan,combat:{id:'element_guard_g1',target:'invalid'}}}));
  assert.throws(()=>startRun(data,session,{...options,incenseSelection:{...plan,combat4:{id:'element_guard_g1',target:'ice'}}}));
  assert.deepEqual(session.game.items,before);
  startRun(data,session,options);
  const resumed=new GameSession({storage});
  assert.equal(resumed.run.dropIncense.category,'armor');
  for(const {id} of Object.values(plan))assert.equal(resumed.game.items[id]??0,before[id]-1);
  assert.equal(resumed.run.incense.combat.battles,3);
  assert.equal(resumed.run.incense.combat.key,'eres:fire');
  assert.equal(resumed.run.alchemySlots.combat3.used,true);
  assert.throws(()=>useIncense(data,resumed,'status_guard_g1','継続ダメージ'),/3枠/);
  assert.throws(()=>useIncense(data,resumed,'status_guard_g1','継続ダメージ','combat2'),/出発時/);
  assert.throws(()=>useIncense(data,resumed,'status_guard_g1','継続ダメージ','combat3'),/出発時/);
  useIncense(data,resumed,'status_guard_g1','継続ダメージ','combat');
  assert.deepEqual(Object.keys(resumed.run.incense),['combat']);
  assert.equal(resumed.run.incense.combat.key,'sres:継続ダメージ');
  assert.equal(resumed.run.incense.combat.value,.4);
  returnToTown(data,resumed,'return_feather');
  const town=new GameSession({storage});
  assert.equal(town.game.worldJourney.lastDeparture.dungeonId,grass.id);
  assert.deepEqual(town.game.worldJourney.lastDeparture.slots.combat,{id:'element_guard_g1',target:'fire'});
  assert.deepEqual(availableIncense(data,town.game,grass,plan),{combat:plan.combat,combat2:plan.combat2});
});

test('★不一致・賞金首なし・枠違いの香は前回設定から復元しない', () => {
  assert.deepEqual(availableIncense(data,fresh(),worldNode(data,'02'),{
    combat:{id:'reward_gold_g2'},combat2:{id:'bounty_lure_g1'},combat3:{id:'element_guard_g1',target:'invalid'},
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
  startRun(data,s,{dungeonId:grass.id,stoneId:'00',seed:48312,resistanceIncense:{combat:{id:'element_guard_g1',target:'fire'}}});
  for(let n=3;n>0;n--){
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'challenge',s.run.bountyEncounter.instanceId);
    const b=s.run.battle,no={...b,incenseBuffs:{}};
    assert.equal(s.run.incense.combat.battles,n);
    assert(Math.abs(allyElementMultiplier(data,s.game,no,0,'fire')-allyElementMultiplier(data,s.game,b,0,'fire')-.3)<1e-8);
    assert.equal(allyElementMultiplier(data,s.game,no,0,'ice'),allyElementMultiplier(data,s.game,b,0,'ice'));
    assert.throws(()=>useIncense(data,s,'status_guard_g1','継続ダメージ'),/戦闘の外/);
    s.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
    afterBattle(data,s);flushPendingLoot(data,s);
  }
  assert.equal(s.run.incense,undefined);
});

test('共通3枠：戦闘3個も可能、在庫・対象・攻勢排他・等級を検証', async()=>{
  const {incenseBuffs,combatIncenseSlots,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty}=await import('../js/dungeon.js');
  const storage=new MemoryStorage(), s=new GameSession({storage}), game=fresh();
  Object.assign(game.items,{offense_g1:3,offense_g2:1,element_guard_g1:3,status_guard_g1:3,monster_lure_g1:1});
  s.startNew(game);
  const choice=(id,target)=>({id,target});
  const fire=choice('element_guard_g1','fire'),ice=choice('element_guard_g1','ice'),
    phys=choice('offense_g1','physical'),magic=choice('offense_g1','magic');
  const options={dungeonId:grass.id,stoneId:'00',seed:48312};
  const rejected=[
    {combat:fire,combat2:fire},
    {combat:phys,combat2:magic},
    {combat:choice('offense_g2','physical')},
    {combat:choice('offense_g1','fire')},
    {combat4:fire},
    {combat:fire,combat2:ice,combat3:choice('element_guard_g1','slash'),combat4:choice('element_guard_g1','blunt')}
  ];
  const before=structuredClone(s.game.items);
  for(const guards of rejected){assert.throws(()=>startRun(data,s,{...options,resistanceIncense:guards}));assert.deepEqual(s.game.items,before);assert(!s.run);}
  s.game.items.element_guard_g1=1;
  assert.throws(()=>startRun(data,s,{...options,resistanceIncense:{combat:fire,combat2:ice}}),/在庫/);
  assert.equal(s.game.items.element_guard_g1,1);
  s.game.items.element_guard_g1=3;
  const plan={combat:fire,combat2:ice,combat3:phys};
  assert.deepEqual(availableIncense(data,s.game,grass,plan),plan);
  const duplicate=availableIncense(data,s.game,grass,{...plan,combat2:fire});
  assert.throws(()=>startRun(data,s,{...options,resistanceIncense:plan,alchemySelection:{rewardId:'search_g1',searchTarget:{category:'armor',kind:null}}}),/3枠/);
  assert.throws(()=>startRun(data,s,{...options,incenseSelection:{...plan,combat4:{id:'monster_lure_g1'}}}),/3枠/);
  assert.equal(duplicate.combat2,undefined);assert.deepEqual(duplicate.combat3,plan.combat3);
  startRun(data,s,{...options,...incenseForDeparture(plan)});
  const r=new GameSession({storage});
  assert.equal(r.game.items.element_guard_g1,1);assert.equal(r.game.items.offense_g1,2);
  assert.equal(r.game.items.search_g1,2);assert.equal(r.game.items.monster_lure_g1,1);
  assert.deepEqual(r.run.alchemySlots,{});
  assert.deepEqual(Object.keys(combatIncenseSlots(r.run)),['combat','combat2','combat3']);
  assert.deepEqual(incenseBuffs(r.run,1),{'eres:fire':[.3,9999],'eres:ice':[.3,9999],'odmg:physical':[.15,9999]});
  assert.deepEqual(incenseBuffs(r.run,3),{});
  const saved=structuredClone(r.run.incense),count=structuredClone(r.game.items);
  assert.throws(()=>useIncense(data,r,'status_guard_g1','継続ダメージ'),/3枠/);
  assert.throws(()=>useIncense(data,r,'offense_g1','magic','combat'),/重複/);
  assert.throws(()=>useIncense(data,r,'offense_g2','magic','combat3'),/★帯/);
  assert.deepEqual(r.run.incense,saved);assert.deepEqual(r.game.items,count);
  useIncense(data,r,'offense_g1','weak','combat3');
  assert.equal(r.run.incense.combat3.key,'odmg:weak');assert.deepEqual(r.run.incense.combat,saved.combat);
  useIncense(data,r,'status_guard_g1','継続ダメージ','combat2');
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

test('探索・報酬と遭遇だけで3枠、同じ効果の重複は拒否。過去の5枠設定は復元しない',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage}),g=fresh();
  Object.assign(g.items,{reward_gold_g1:2,reward_essence_g1:1,search_precise_g1:1,monster_lure_g1:1});
  s.startNew(g);
  const base={dungeonId:grass.id,stoneId:'00',seed:48312};
  const search={id:'search_g1',target:{category:'armor',kind:null}},precise={id:'search_precise_g1',target:{category:'armor',kind:'heavy'}};
  const gold={id:'reward_gold_g1'},essence={id:'reward_essence_g1'},monster={id:'monster_lure_g1'};
  for(const plan of [{combat:search,combat2:precise},{combat:gold,combat2:gold}]){
    const before=structuredClone(s.game.items);
    assert.throws(()=>startRun(data,s,{...base,incenseSelection:plan}),/重複/);
    assert.deepEqual(s.game.items,before);assert(!s.run);
  }
  const plan={combat:gold,combat2:essence,combat3:monster};
  assert.deepEqual(availableIncense(data,s.game,grass,plan),plan);
  startRun(data,s,{...base,incenseSelection:plan});
  const r=new GameSession({storage});
  assert.deepEqual(Object.keys(r.run.alchemySlots),Object.keys(plan));
  assert.throws(()=>useIncense(data,r,'element_guard_g1','fire'),/3枠/);
  assert.equal(r.game.items.reward_gold_g1,1);
  assert.equal(r.game.items.reward_essence_g1,undefined);
  assert.equal(r.game.items.monster_lure_g1,undefined);
  const old={resistance:{combat:{id:'element_guard_g1',target:'fire'},combat2:{id:'status_guard_g1',target:'継続ダメージ'},combat3:{id:'element_guard_g1',target:'ice'}},alchemy:{rewardId:'search_g1',searchTarget:search.target,encounterId:'bounty_lure_g1'}};
  assert.deepEqual(previousIncense(old),{});
  assert.deepEqual(previousIncense(r.game.worldJourney.lastDeparture),plan);
});

test('遭遇の異なる2種類も併用でき、賞金首の使用済み枠も途中で戦闘枠にはできない',()=>{
  const s=new GameSession({storage:new MemoryStorage()}),g=fresh();g.items.monster_lure_g1=1;s.startNew(g);
  startRun(data,s,{dungeonId:grass.id,stoneId:'00',seed:48312,incenseSelection:{combat:{id:'bounty_lure_g1'},combat2:{id:'monster_lure_g1'}}});
  assert.equal(s.run.alchemySlots.combat.used,true);
  assert.equal(s.run.alchemySlots.combat2.key,'monster');
  assert.throws(()=>useIncense(data,s,'element_guard_g1','fire','combat'),/出発時/);
  useIncense(data,s,'element_guard_g1','fire');
  assert.equal(s.run.incense.combat3.key,'eres:fire');
});

test('賞金首の香は全等級＋70pt、通常8%は不変、全対象地点で78%・補正上限80%',()=>{
  const game={party:[]};
  const nodes=data.worldRoutes.nodes.filter(n=>n.bounties?.length);
  assert.ok(nodes.length>0);
  assert.equal(data.worldRoutes.bountyChance,.08);
  for(const node of nodes){
    const grade=node.rank<=2?1:node.rank<=4?2:node.rank<=8?3:4;
    const value=data.items.get('bounty_lure_g'+grade).value;
    assert.equal(value,70);
    assert.equal(bountyProbability(data,game,node.id,false,false,data.worldRoutes.bountyChance),.08);
    assert.ok(Math.abs(bountyProbability(data,game,node.id,false,value,data.worldRoutes.bountyChance)-.78)<1e-12);
    assert.equal(bountyProbability(data,game,node.id,false,100,data.worldRoutes.bountyChance),.8);
    // 100 equally spaced draws, independent of the placement draw.
    for(const [lure,expected] of [[false,8],[value,78]]){
      let offers=0;
      for(let i=0;i<100;i++){
        let first=true;
        if(planWorldBounty(data,game,node,()=>{if(first){first=false;return (i+.5)/100;}return 0;},{lure}))offers++;
      }
      assert.equal(offers,expected);
    }
    assert.equal(planWorldBounty(data,game,node,()=>0,{lure:value,presented:node.bounties.map(b=>b.id)}),null);
  }
});

test('出発時に賞金首の香の値を実抽選に使用し、消費・遭遇計画を保存する',()=>{
  const seed=1000; // initial LCG draw ≈ 0.624: above both normal and former +15pt, below +70pt.
  const plain=new GameSession({storage:new MemoryStorage()});plain.startNew(fresh());
  startRun(data,plain,{dungeonId:grass.id,stoneId:'00',seed});
  assert.equal(plain.run.bounty??null,null);
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(fresh());
  startRun(data,s,{dungeonId:grass.id,stoneId:'00',seed,incenseSelection:{combat:{id:'bounty_lure_g1'}}});
  assert.equal(s.run.alchemySlots.combat.value,70);
  assert.equal(s.run.alchemySlots.combat.used,true);
  assert.equal(s.game.items.bounty_lure_g1,undefined);
  assert.equal(s.run.bounty.lure,70);
  assert.ok(s.run.bounty.chance>=.78-1e-12&&s.run.bounty.chance<=.8);
  const resumed=new GameSession({storage});
  assert.deepEqual(resumed.run.bounty,s.run.bounty);
  assert.equal(resumed.run.alchemySlots.combat.used,true);
  assert.equal(resumed.game.items.bounty_lure_g1,undefined);
});
