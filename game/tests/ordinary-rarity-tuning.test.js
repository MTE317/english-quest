import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs} from '../js/game-state.js';
import {MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';
import {startRun} from '../js/dungeon.js';
import {rollBattleLoot} from '../js/loot.js';
import {gearDef} from '../js/character.js';
import {rarityFirstTier, validateRarityFirst} from '../js/rarity-first.js';

const data=await loadLiveData();
const rule=data.balance.loot_refresh.rarityFirst;
const grass='map1_grassland', slime={monsterId:'slime'};
const initial=()=>createNewGame(data,defaultPartySpecs(data));
const award=(site,enemy,roll,opts)=>
  rollBattleLoot(data,initial(),site,1,[enemy],()=>roll,opts).gear;

test('通常の新規抽選だけ高レア3段階を下げ、通常装備数と中間2等級は維持する',()=>{
  assert.deepEqual(rule.ordinaryWeights,[37,30.5,18,11,2,1.2,0.3]);
  assert.deepEqual(rule.weights,[35,28,18,11,5,2.5,.5]);
  assert.equal(rule.normalBattleWeights.reduce((sum,x,i)=>sum+x*(i+2),0)/100,3);
  for(const [u,r] of [[.95,'epic'],[.966,'legendary'],[.987,'artifact'],[.9975,'origin']]){
    const gear=award(grass,slime,u);
    assert.equal(gear.length,4);
    assert.ok(gear.every(x=>x.rarity===r&&gearDef(data,x).star===1));
  }
  assert.throws(()=>validateRarityFirst({...rule,ordinaryWeights:[37,30.5,18,11,2,1.2,.4]}),/不正/);
});

test('新しい遠征は通常の抽選率を保存し、旧遠征は当初の確率を使う',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(initial());
  startRun(data,s,{dungeonId:grass,stoneId:'00',seed:41});
  assert.deepEqual(s.run.ordinaryRarityWeights,rule.ordinaryWeights);
  assert.notEqual(s.run.ordinaryRarityWeights,rule.ordinaryWeights);
  const loaded=new GameSession({storage});
  loaded.load(data);
  assert.deepEqual(loaded.run.ordinaryRarityWeights,rule.ordinaryWeights);
  assert.ok(award(grass,slime,.95,{ruleSnapshot:loaded.run}).every(g=>g.rarity==='epic'));
  loaded.updateRun(run=>delete run.ordinaryRarityWeights);
  const old=new GameSession({storage});
  old.load(data);
  assert.equal(old.run.ordinaryRarityWeights,undefined);
  assert.ok(award(grass,slime,.95,{ruleSnapshot:old.run}).every(g=>g.rarity==='legendary'));
  assert.ok(award(grass,slime,.95,{ruleSnapshot:{...old.run, ordinaryRarityWeights:['invalid']}}).every(g=>g.rarity==='legendary'));
});

test('ボス・賞金首の最低レアと通常の追加ドロップは旧配分のまま',()=>{
  const gram={monsterId:'map1_well_keeper',boss:true};
  const material={worldVersion:2,dropRarityGeneration:1,ordinaryRarityWeights:rule.ordinaryWeights};
  const normal=award('map1_well',gram,.95,{ruleSnapshot:material});
  assert.equal(normal.length,1);
  assert.equal(normal[0].rarity,'legendary');
  assert.equal(gearDef(data,normal[0]).unique,true);
  const low=award('map1_well',gram,0,{ruleSnapshot:material});
  assert.equal(low[0].rarity,'rare');
  const node=data.worldRoutes.nodes.find(n=>n.habitat.some(({id})=>data.monsters.get(id)?.role==='bounty'));
  const enemy=node.habitat.map(({id})=>data.monsters.get(id)).find(x=>x?.role==='bounty');
  const reward=award(node.id,{monsterId:enemy.id,bounty:true},.95,{ruleSnapshot:material});
  assert.equal(reward.length,2);
  assert.ok(reward.every(x=>x.rarity==='legendary'));
  assert.equal(gearDef(data,reward[1]).unique,false);
  assert.equal(rarityFirstTier(rule,()=>.995).rarity,'origin');
});
