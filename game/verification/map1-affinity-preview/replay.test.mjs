import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createBattle,elementMul,enemyStatusChance,makeEnemy} from '../../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {learnMonsterElements} from '../../js/monster-knowledge.js';
import {applyMap1Affinities,coverage,prepareEarnedElements,runBattle,stripAffinity} from './replay.mjs';

const data=await loadLiveData();
const setup=()=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  const battle=createBattle(data,game,{enemies:[makeEnemy(data,'slime'),makeEnemy(data,'nut_squirrel')],seed:13});
  return {game,battle};
};
test('authored MAP1 overlay modifies no tactics, composition, enemy stats or rewards',()=>{
  const {battle}=setup();
  const old=structuredClone(battle.enemies), candidate=applyMap1Affinities(data,battle.enemies);
  assert.deepEqual(stripAffinity(old),stripAffinity(candidate));
  assert.deepEqual(candidate.map(f=>f.monsterId),['slime','nut_squirrel']);
  assert.equal(elementMul(data,old[0],'dark'),1);
  assert.equal(elementMul(data,candidate[0],'dark'),1.5);
  assert(enemyStatusChance(data,candidate[0],1,'blind',.4)>enemyStatusChance(data,old[0],1,'blind',.4));
  assert.throws(()=>applyMap1Affinities(data,[{monsterId:'not-a-real-encounter'}]),/No #528 affinity/);
});
test('paired genuine native engine results are deterministic and do not mutate saved snapshots or the live master',()=>{
  const entry=setup(), before=structuredClone(entry);
  const a=runBattle(data,entry,'control',.8,43), b=runBattle(data,entry,'candidate',.8,43);
  assert(a.asked>0&&b.asked>0);
  assert.deepEqual(runBattle(data,entry,'control',.8,43),a);
  assert.deepEqual(runBattle(data,entry,'candidate',.8,43),b);
  assert.deepEqual(entry,before);
  assert(!makeEnemy(data,'slime').weak.includes('dark'));
});
test('equipped legal weakness options remain distinct from what that save has actually learned',()=>{
  const {game,battle}=setup(), enemy=battle.enemies[0];
  const initial=coverage(data,game,battle)[0];
  assert(initial.available.length>0);
  assert.equal(initial.seen.length,0);
  learnMonsterElements(game,enemy,enemy.weak);
  const known=coverage(data,game,battle)[0];
  assert.deepEqual(known.available,initial.available);
  assert(known.seen.length>0);
});

test('AP sensitivity buys and equips real elemental skills without borrowing mid-expedition AP',()=>{
  const departure=setup(), reached=structuredClone(departure);
  for(const m of reached.game.party)m.ap+=1000;
  const {entry,purchases}=prepareEarnedElements(data,reached,departure);
  assert(purchases.some(x=>x.id==='V2-black_mage-A01'));
  for(const [i,m] of entry.game.party.entries()){
    const delta=reached.game.party[i].ap-m.ap;
    assert(delta>=0&&delta<=departure.game.party[i].ap);
    assert.equal(delta,purchases.filter(x=>x.job===m.job).reduce((n,p)=>n+p.cost,0));
    assert.deepEqual(m.equip,reached.game.party[i].equip);
  }
  assert.deepEqual(entry.battle,reached.battle);
});
