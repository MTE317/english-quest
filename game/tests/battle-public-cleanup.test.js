import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { createBattle, makeEnemy, setPending, resolvePending, actionOptions, finishBattle, targetKind } from '../js/battle.js';

const data = await loadLiveData();
function fixture(d = data, canFlee = true) {
  const game = createNewGame(d, defaultPartySpecs(d));
  const battle = createBattle(d, game, {enemies:[makeEnemy(d,'slime')],seed:123,canFlee});
  battle.turn = {side:'ally',i:0,bleedProcessed:true};
  return {game,battle};
}
const use = (c,id,target=0,correct=true,d=data) => {
  setPending(c.battle,{type:'item',itemId:id,target},{});
  return resolvePending(d,c.game,c.battle,correct);
};

test('現行の全道具の戦闘可否はメニューと解決で一致、羽と旧攻撃・強化アイテムは消費しない',()=>{
  const c=fixture();
  c.game.items=Object.fromEntries([...data.items.keys()].map(id=>[id,1]));
  assert.deepEqual(actionOptions(data,c.game,c.battle,0).items.filter(e=>e.reason).map(e=>e.item.id),['return_feather']);
  const oldItems=new Map(data.items);
  for(const [id,effect] of [['old_attack','alchemy_attack'],['old_buff','buff_str'],['old_incense','resist_elem_all']])
    oldItems.set(id,{id,effect,name:id});
  const d={...data,items:oldItems};
  Object.assign(c.game.items,{old_attack:1,old_buff:1,old_incense:1});
  for(const id of ['return_feather','old_attack','old_buff','old_incense','missing']){
    const before=structuredClone(c);
    assert.ok(use(c,id,0,false,d).blocked,id);
    assert.deepEqual(c,before,id);
  }
});
test('予約後の在庫切れ・逃走不可・死亡した調査対象は行動や乱数を消費しない',()=>{
  for(const [id,canFlee,target,stock] of [['potion',true,0,0],['smoke_ball',false,0,1],['reveal_talisman',true,99,1]]){
    const c=fixture(data,canFlee);
    c.game.items[id]=stock;
    const before=structuredClone(c);
    assert.ok(use(c,id,target,false).blocked);
    assert.deepEqual(c,before);
  }
});
test('現行の回復道具と看破の札・煙玉は引き続き使用可能',()=>{
  for(const correct of [true,false]){
    const c=fixture();
    c.game.party[0].hp=1;c.game.items.potion=2;
    assert.equal(use(c,'potion',0,correct).blocked,undefined);
    assert.ok(c.game.party[0].hp>1);assert.equal(c.game.items.potion,1);
    const scan=fixture();scan.game.items.reveal_talisman=1;
    assert.equal(use(scan,'reveal_talisman',0,correct).blocked,undefined);
    assert.equal(scan.game.items.reveal_talisman,undefined);
    const escape=fixture();escape.game.items.smoke_ball=1;
    assert.equal(use(escape,'smoke_ball',0,correct).blocked,undefined);
    assert.equal(escape.battle.result,'fled');assert.equal(escape.game.items.smoke_ball,undefined);
  }
});
test('全状態異常は戦闘終了と次戦開始で同じ持ち越し条件を使い、残り期間・段階を保存する',()=>{
  const {game,battle}=fixture();
  const states=Object.fromEntries([...data.statusEffects.keys()].map(id=>[id,{turns:2,n:2}]));
  Object.assign(states,{curse:{turns:2,n:1,battleOnly:true},unknown:{turns:99,n:1}});
  battle.allies[0].statuses=states;
  finishBattle(data,game,battle);
  const excluded=new Set(['stun','taunt','curse','unknown']);
  const expected=Object.fromEntries(Object.entries(states).filter(([id])=>!excluded.has(id)));
  assert.deepEqual(game.party[0].persistState,expected);
  const saved=structuredClone(game);
  // 異常な古い状態が持ち越し領域にあっても新戦闘では再付与しない。
  saved.party[0].persist.push('curse','stun','taunt','unknown');
  Object.assign(saved.party[0].persistState,{curse:{turns:2,battleOnly:true}});
  const next=createBattle(data,saved,{enemies:[makeEnemy(data,'slime')],seed:124});
  assert.deepEqual(next.allies[0].statuses,expected);
});
test('全50職の現行技能には旧単一選択用の勇気・覇気の入力項目が存在しない',()=>{
  const {game,battle}=fixture();
  const member=game.party[0];
  assert.equal(data.jobs.length,50);
  for(const job of data.jobs){
    member.job=job.id;member.visitedJobs=[job.id];
    const skills=[...data.skills.values()].filter(s=>s.job===job.id);
    member.learned=skills.map(s=>s.id);
    member.loadout={actions:skills.filter(s=>s.kind!=='passive'&&!s.isFinal).slice(0,1).map(s=>s.id),passives:[],ultimate:skills.filter(s=>s.isFinal).slice(0,3).map(s=>s.id)};
    const options=actionOptions(data,game,battle,0);
    assert.ok(options.skills.length+options.ultimates.length>0,job.id);
    for(const e of [...options.skills,...options.ultimates]){
      assert.ok(!Object.hasOwn(e,'optionalCourage'));
      assert.ok(!Object.hasOwn(e,'optionalHaki'));
    }
  }
});

test('廃止技能を予約した状態の再開時は対象表示で例外にならず、戦闘を進めない',()=>{
  const c=fixture();
  const action={type:'skill',skillId:'old_removed_skill',target:0};
  assert.equal(targetKind(data,action,c.game.party[0],c.battle),'none');
  const before=structuredClone(c);
  setPending(c.battle,action,{});
  assert.ok(resolvePending(data,c.game,c.battle,true).blocked);
  assert.deepEqual(c,before);
});
