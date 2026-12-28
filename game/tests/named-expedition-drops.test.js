import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/equipment-affix-design/live-data.mjs';
import { afterBattle, startNextBattle, startRun, chooseWorldBounty, returnToTown } from '../js/dungeon.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { rollBattleLoot } from '../js/loot.js';
import { NAMED_DROP_GENERATION } from '../js/drop-refresh-named.js';
import { dropRefreshPool } from '../js/drop-refresh.js';
import { enchant, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { dropRefreshMonsterDropText, dropRefreshMonsterInfo } from '../js/ui/drop-refresh-catalog.js';

const data = await loadLiveData();
const game = () => createNewGame(data,defaultPartySpecs(data));
const run = {worldVersion:2,dropRarityGeneration:1,namedDropGeneration:1};
const old = {...run,namedDropGeneration:undefined};
const grass = 'map1_grassland';
const squirrel = {monsterId:'nut_squirrel'};
const unique = gear=>definitionForInstance(data,gear).unique;
const roll = (id,enemy,rng,ruleSnapshot=run) => rollBattleLoot(data,game(),id,1,[enemy],rng,{ruleSnapshot}).gear;

test('新規遠征の通常戦は共通装備を減らさず、対象敵だけ固有を同★で追加する',()=>{
  const oldMin=roll(grass,squirrel,()=>0,old);
  const newer=roll(grass,squirrel,()=>0);
  assert.equal(oldMin.length,2);
  assert.equal(newer.length,3);
  assert.equal(newer.filter(unique).length,1);
  const named=newer.find(unique);
  assert.equal(named.id,'nd_squirrel_charm');
  assert.equal(named.rarity,'rare');
  assert.equal(definitionForInstance(data,named).star,1);
  assert.equal(roll(grass,squirrel,()=>.999).length,4);
  assert.equal(roll('map2_white_quarry',squirrel,()=>0).filter(unique).length,0);
  assert.equal(roll(grass,{monsterId:'slime',eliteId:'elite'},()=>0).filter(unique).length,0);
  assert.ok(!dropRefreshPool(data,1).some(row=>row.defs.some(def=>def.id===named.id)));
});

test('中ボスの抽選失敗では共通品に置換。旧版の遠征と賞金首の固有保証は維持する',()=>{
  const gram={monsterId:'map1_well_keeper',boss:true};
  const [success]=roll('map1_well',gram,()=>0);
  const [failure]=roll('map1_well',gram,()=>.8);
  assert.ok(unique(success));
  assert.ok(!unique(failure));
  assert.ok(unique(roll('map1_well',gram,()=>.8,old)[0]));
  const bounty={monsterId:'map1_bounty_almiraj',bounty:true};
  const bountyDrops=roll(grass,bounty,()=>.98);
  assert.deepEqual(bountyDrops.map(unique),[true,false]);
  const boss={monsterId:'map2_pass_grondel',boss:true};
  assert.deepEqual(roll('map2_stoneguard_pass',boss,()=>.8).map(unique),[false]);
  assert.deepEqual(roll('map2_stoneguard_pass',boss,()=>0).map(unique),[true,false]);
});

function setup(seed) {
  const storage=new MemoryStorage(), s=new GameSession({storage}); s.startNew(game());
  startRun(data,s,{dungeonId:grass,stoneId:'00',seed});
  return {s,storage};
}
const next = s => {
  startNextBattle(data,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
};
const finish = (s,result) => {
  s.updateRun(r=>{r.battle.result=result;if(result==='win')r.battle.enemies.forEach(e=>e.hp=0);});
  afterBattle(data,s);
};

test('新固有の遠征世代は保存され、帰還確定または全滅で消失する',()=>{
  let seed;
  for(let i=1;i<=250;i++){
    const {s}=setup(Math.imul(i,0x45d9f3b)>>>0);
    next(s); finish(s,'win');
    if(s.run.backpack.gear.some(x=>x.id==='nd_squirrel_charm')) {seed=Math.imul(i,0x45d9f3b)>>>0;break;}
  }
  assert.ok(seed,'expected seeded squirrel charm drop');
  for (const wipe of [true,false]) {
    const {s,storage}=setup(seed);
    next(s); finish(s,'win');
    const named=s.run.backpack.gear.find(x=>x.id==='nd_squirrel_charm');
    const saved=new GameSession({storage}); saved.load(data);
    assert.equal(saved.run.namedDropGeneration,NAMED_DROP_GENERATION);
    assert.ok(!saved.game.catalog.gear.includes(named.id));
    assert.equal(saved.run.backpack.gear.find(x=>x.id===named.id).uid,named.uid);
    next(saved); finish(saved,wipe?'lose':'win');
    if(!wipe){next(saved);finish(saved,'win');returnToTown(data,saved);}
    const final = new GameSession({storage}); final.load(data);
    assert.equal(final.run,null);
    assert.equal(final.game.storage.gear.filter(x=>x.uid===named.uid).length,wipe?0:1);
    assert.equal((final.game.catalog.gear??[]).includes(named.id),!wipe);
  }
});

test('V4固有品の固定効果は再付与・数値再抽選の拒否後も変更されない',()=>{
  const g=game();
  const gear=roll(grass,squirrel,()=>0,{...run,affixDesignVersion:4}).find(unique);
  assert.equal(gear.affixContext.designVersion,4);
  g.storage.gear.push(gear);
  g.gold=1_000_000;
  const fixed={...definitionForInstance(data,gear).intrinsicEffects};
  const before=structuredClone(g);
  assert.throws(()=>enchant(data,g,gear,null,()=>.42),/再付与できません/);
  assert.throws(()=>reroll(data,g,gear,Object.keys(gear.affixes)[0],()=>.53),/再抽選できません/);
  assert.deepEqual(g,before);
  assert.deepEqual(definitionForInstance(data,gear).intrinsicEffects,fixed);
  assert.ok(Object.keys(gear.affixes).every(id=>!Object.hasOwn(fixed,id)));
  assert.equal(gear.rarity,'rare');
});

test('図鑑の公開候補は対象敵の固有率と共通枠を区別する',()=>{
  const g=game(), gram=data.monsters.get('map1_well_keeper'), squirrel=data.monsters.get('nut_squirrel');
  const gramInfo=dropRefreshMonsterInfo(data,g,gram,'map1_well');
  const squirrelInfo=dropRefreshMonsterInfo(data,g,squirrel,grass);
  assert.equal(gramInfo.rewards[0].named[0].rate,.45);
  assert.match(dropRefreshMonsterDropText(data,gramInfo),/45%.*外れた場合は共通装備1点/);
  assert.equal(squirrelInfo.rewards[0].named[0].rate,.05);
  assert.match(dropRefreshMonsterDropText(data,squirrelInfo),/通常戦：共通装備2〜4点.*別枠・敵1体あたりの固有装備.*5%/);
});
