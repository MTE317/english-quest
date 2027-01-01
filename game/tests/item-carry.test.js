import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { CARRY_TOTAL, carryCategory, carrySummary, validateCarrySelection, prepareCarrySelection,
  initializeItemCarry, assertItemCarry } from '../js/item-carry.js';
import { startRun, startNextBattle, chooseWorldBounty, returnItems, returnToTown, useItemOutsideBattle } from '../js/dungeon.js';
import { actionOptions } from '../js/battle.js';
import { autoRecover } from '../js/auto-recovery.js';
import { JOB_ARENA_VERSION, JOB_ARENA_BOSS_VERSION, INHERITANCE_GATE_VERSION, JOB_ARENA_TIERS, settleJobArenaVictory } from '../js/arena-jobs.js';
import { CHAMPION_ARENA_VERSION, CHAMPION_TIERS, settleChampionVictory } from '../js/arena-champions.js';
import { settleArenaFlee } from '../js/arena-retreat.js';
import { recoverTownParty } from '../js/town-recovery.js';
import { SAVE_KEY } from '../js/save-format.js';

const data=await loadPublicGameData();
const stock={potion:50,hi_potion:30,healing_incense:10,ether:40,hi_ether:20,antidote:20,panacea:10,
  revive_salts:20,hi_revive_salts:20,return_feather:8,smoke_ball:10};
const options={dungeonId:'map1_grassland',stoneId:'00',seed:48312,quizState:{}};
function fixture(){
  const storage=new MemoryStorage(),s=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.items={...stock};
  s.startNew(game);
  normalizeSessionGame(data,s);
  return {s,storage};
}
test('合計20個のみ。全カテゴリーで単一道具20個・任意の組み合わせが可能',()=>{
  const valid={potion:3,hi_potion:2,healing_incense:1,ether:5,hi_ether:3,antidote:2,revive_salts:2,hi_revive_salts:1,return_feather:1};
  assert.equal(CARRY_TOTAL,20);
  assert.equal(carrySummary(data,valid).total,20);
  assert.deepEqual(validateCarrySelection(data,stock,valid),valid);
  for(const mode of ['dungeon','arena']){
    const ampleStock={...stock,smoke_ball:30};
    for(const plan of [{potion:20},{ether:20},{antidote:20},{revive_salts:20},{smoke_ball:20},
      {potion:12,healing_incense:8},{ether:12,hi_ether:8},{panacea:10,antidote:10},
      {revive_salts:10,hi_revive_salts:10},{potion:13,ether:7}]){
      assert.deepEqual(validateCarrySelection(data,ampleStock,plan,mode),plan);
      assert.equal(carrySummary(data,plan,mode).total,20);
      const restored=prepareCarrySelection(data,ampleStock,plan,mode);
      assert.deepEqual(restored.selection,plan);
      assert.deepEqual(restored.missing,{});
      assert.equal(restored.first,false);
    }
    for(const plan of [{potion:21},{potion:13,ether:8}])
      assert.throws(()=>validateCarrySelection(data,ampleStock,plan,mode),/合計20個/);
    for(const plan of [{potion:-1},{ether:1.5},{unknown:1}])
      assert.throws(()=>validateCarrySelection(data,stock,plan,mode));
    assert.throws(()=>validateCarrySelection(data,{potion:1},{potion:2},mode),/不足/);
    assert.deepEqual(validateCarrySelection(data,stock,{},mode),{});
  }
  assert.equal(carryCategory(data.items.get('vital_all')),'hp');
  assert.equal(carryCategory(data.items.get('mana_l')),'mp');
  assert.throws(()=>validateCarrySelection(data,stock,{return_feather:1},'arena'),/持ち込めません/);
});
test('初回の標準構成を生成し、前回の設定は不足分を通知して在庫だけで復元',()=>{
  for(const mode of ['dungeon','arena']){
    const plan=prepareCarrySelection(data,stock,undefined,mode);
    assert.ok(plan.first&&carrySummary(data,plan.selection,mode).total<=20);
    assert.deepEqual(validateCarrySelection(data,stock,plan.selection,mode),plan.selection);
    assert.equal(plan.selection.return_feather,mode==='dungeon'?1:undefined);
    assert.deepEqual(carrySummary(data,plan.selection,mode).counts,{hp:5,mp:7,cure:3,revive:3,other:2});
    assert.deepEqual(prepareCarrySelection(data,stock,{potion:20,ether:1},mode).selection,{potion:20});
  }
  const result=prepareCarrySelection(data,{potion:1,hi_potion:15,ether:2},{potion:5,ether:7,panacea:1});
  assert.deepEqual(result.selection,{potion:1,ether:2});
  assert.deepEqual(result.missing,{potion:4,ether:5,panacea:1});
  assert.deepEqual(prepareCarrySelection(data,stock,{}).selection,{});
});
test('出発時の超過・不正設定はセーブと町の在庫を変更しない',()=>{
  const {s,storage}=fixture(),before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  for(const selection of [{potion:21},{return_feather:9},{smoke_ball:-1},{potion:6,ether:8,antidote:5,revive_salts:3}]){
    assert.throws(()=>startRun(data,s,{...options,itemCarrySelection:selection}));
    assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
test('持込分だけ戦闘・戦闘外で使え、再読込、拾得品の隔離、途中帰還で在庫を正確に精算',()=>{
  let {s,storage}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{potion:1,return_feather:1}});
  assert.deepEqual(s.game.items,{potion:1,return_feather:1});
  startNextBattle(data,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'challenge',s.run.bountyEncounter.instanceId);
  const items=actionOptions(data,s.game,s.run.battle,0).items;
  assert.ok(items.some(entry=>entry.item.id==='potion'));
  assert.ok(!items.some(entry=>entry.item.id==='hi_potion'||entry.item.id==='ether'));
  // 保存された戦闘を終わらせて戦闘外の道具使用を確認する。
  s.endBattle(()=>{});
  s.updateRun((run,game)=>{run.state='ready';game.party[0].hp=1;run.acquiredItems.ether=3;});
  assert.throws(()=>useItemOutsideBattle(data,s.game,'hi_potion',0),/持っていない/);
  s.updateRun((_,game)=>useItemOutsideBattle(data,game,'potion',0));
  assert.equal(s.game.items.potion,undefined);
  s=new GameSession({storage});normalizeSessionGame(data,s);
  assert.deepEqual(s.game.items,{return_feather:1});
  assert.deepEqual(returnItems(data,s.game,s.run),['return_feather']);
  assert.throws(()=>useItemOutsideBattle(data,s.game,'ether',0),/持っていない/);
  returnToTown(data,s,'return_feather');
  assert.deepEqual(s.game.items,{...stock,potion:49,return_feather:7,ether:43});
  assert.throws(()=>returnToTown(data,s,'return_feather'));
});
test('単一道具20個で出発し、使用後のセーブ再開と精算でも残数を保持する',()=>{
  let {s,storage}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{potion:20}});
  assert.deepEqual(s.run.itemCarry.initial,{potion:20});
  assert.deepEqual(s.game.items,{potion:20});
  s.updateRun((_,g)=>{g.items.potion--;});
  s=new GameSession({storage});normalizeSessionGame(data,s);
  assert.deepEqual(s.run.itemCarry.initial,{potion:20});
  assert.deepEqual(s.game.items,{potion:19});
  s.wipe();
  assert.deepEqual(s.game.items,{...stock,potion:49});
});
test('おまかせ回復も町の在庫を使用しない。帰還の羽を持ち込まなければ途中帰還不可',()=>{
  const {s}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{}});
  s.updateRun((_,game)=>{game.party[0].hp=1;game.party[0].mp=0;});
  const report=s.updateRun((_,game)=>autoRecover(data,game,{useItems:true}));
  assert.equal(report.used.items.size,0);
  assert.deepEqual(s.game.items,{});
  assert.deepEqual(returnItems(data,s.game,s.run),[]);
  assert.throws(()=>returnToTown(data,s,'return_feather'),/使えません/);
  s.rollbackRun();assert.deepEqual(s.game.items,stock);
});
test('全滅は消費した持込分だけ失い、町在庫・未使用分は維持、拾得分は失う',()=>{
  const {s}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{potion:2,ether:2}});
  s.updateRun((run,g)=>{g.items.potion--;run.acquiredItems.ether=3;});
  s.wipe();
  assert.deepEqual(s.game.items,{...stock,potion:49});
});
test('両闘技場の共通制限、勝利は消費分のみ減り、敗北・逃走・中止は全在庫復元',()=>{
  for(const champion of [false,true]){
    for(const result of ['win','defeat','fled','cancel']){
      const {s}=fixture();
      const tier=champion?CHAMPION_TIERS[0]:JOB_ARENA_TIERS[0];
      const site=champion?data.worldRoutes.nodes.find(n=>n.rank===tier.rank&&n.fixedBattles?.[n.battles]?.boss).id:tier.gateSiteId;
      s.transactTown(g=>{g.cleared[site]=1;});
      s.enterDungeon({challenge:'arena',arenaTier:tier.id,jobArenaVersion:JOB_ARENA_VERSION,
        ...(champion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION})},
        (run,g)=>{
          run.fixedEquipmentSchema=g.fixedEquipmentSchema;
          initializeItemCarry(data,g,run,{potion:19,smoke_ball:1},'arena');
        });
      assert.deepEqual(s.game.items,{potion:19,smoke_ball:1});
      s.updateRun((_,g)=>{g.items.potion--;delete g.items.smoke_ball;});
      if(result==='win'){
        s.endBattle();
        if(champion)settleChampionVictory(data,s);
        else s.leaveDungeon((g,run)=>{settleJobArenaVictory(data,g,run);recoverTownParty(data,g);});
      }else if(result==='fled'){
        // Real escape settlement requires the resolved battle flag.
        s.run.battle={result:'fled'};
        settleArenaFlee(s,g=>recoverTownParty(data,g));
      }else s.rollbackRun(g=>recoverTownParty(data,g));
      assert.deepEqual(s.game.items,result==='win'?{...stock,potion:49,smoke_ball:9}:stock);
    }
  }
});
test('再読込時に持ち込んでいない道具や上限を超える初期設定を検出する',()=>{
  const {s}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{potion:2}});
  const run=structuredClone(s.run),g=structuredClone(s.game);
  assertItemCarry(data,g,run);
  g.items.potion=3;
  assert.throws(()=>assertItemCarry(data,g,run),/残数/);
  g.items={ether:1};
  assert.throws(()=>assertItemCarry(data,g,run),/残数/);
  run.itemCarry.initial={potion:20};
  g.items={potion:20};
  assertItemCarry(data,g,run);
  run.itemCarry.initial={potion:21};
  assert.throws(()=>assertItemCarry(data,g,run),/20個/);
});
test('帰還の保存失敗は持ち込み・町の在庫・拾得品を二重精算しない',()=>{
  const {s,storage}=fixture();
  startRun(data,s,{...options,itemCarrySelection:{potion:2,return_feather:1}});
  s.updateRun((run,g)=>{g.items.potion--;run.acquiredItems.ether=2;});
  const raw=storage.getItem(SAVE_KEY),before=structuredClone(s.state);
  const write=storage.setItem.bind(storage);
  storage.setItem=(key,value)=>{if(key===SAVE_KEY)throw Error('QuotaExceededError');write(key,value);};
  assert.throws(()=>returnToTown(data,s,'return_feather'),/保存できなかった/);
  assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  storage.setItem=write;
  returnToTown(data,s,'return_feather');
  assert.deepEqual(s.game.items,{...stock,potion:49,return_feather:7,ether:42});
});
