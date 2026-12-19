import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createBattle,collectBattleHits,resolvePending,setPending,skillAffinityTargets} from '../../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxMp} from '../../js/character.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {draw,step5Data,verifyGrid} from './coverage.mjs';

const live=await loadLiveData({legacySkillFixtures:true});
test('all authored floors, seasonal branches, fixed groups and bounty sizes instantiate via the real encounter engine',()=>{
  assert.deepEqual(verifyGrid(live),{sites:45,sections:86,floors:186,basePatterns:521,ordinary:4600,
    seasonal:204,fixed:28,bounty:484,affinityMonsters:236,distinctNewPatterns:3,bountyIds:19});
});

test('grassland spring replacement actually swaps only the selected enemy and never modifies live input',()=>{
  const copy=step5Data(live,{affinity:true,formation:true});
  const e=(data,season,replacement)=>draw(data,'map1_grassland',1,'01a-2A',season,replacement);
  const control=e(live,'spring',false);
  const dry=e(copy,'spring',false);
  const spring=e(copy,'spring',true);
  const summer=e(copy,'summer',true);
  assert.deepEqual(spring.map(x=>x.monsterId),['pollen_bug','nut_squirrel']);
  assert.deepEqual(spring[1],dry[1]);
  assert.equal(spring[0].seasonalVariant,'pollen_bug');
  assert.deepEqual(summer,dry);
  assert(!control[0].weak.includes('dark'));
  assert(dry[0].weak.includes('dark'));
  assert(!live.monsters.get('slime').weak.includes('dark'));
  assert.equal(step5Data(live),live);
});

function actualDarkHit(data){
  const game=createNewGame(data,defaultPartySpecs(data));
  const actor=1, m=game.party[actor], skillId='witch_A03';
  m.job='witch';m.visitedJobs=['witch'];m.learned=[skillId];
  m.loadout={actions:[skillId],passives:[],ultimate:null};
  m.lv=4;m.equip={};m.hp=50;m.mp=maxMp(data,m);
  const enemies=draw(data,'map1_grassland',1,'01a-2A','summer',false);
  const b=createBattle(data,game,{enemies,seed:41});
  b.turn={side:'ally',i:actor};
  b.combatFormula={mode:'split',equipmentElements:'C50'};
  const action={type:'skill',skillId,target:0}, preview=()=>skillAffinityTargets(data,game,b,actor,action,[0]);
  assert.equal(preview().size,0,'never reveal an unobserved affinity');
  game.catalog.affinities={slime:{elements:['dark'],scanned:false}};
  const known=preview().get(0);
  const hp=enemies[0].maxHp;
  const hits=collectBattleHits(b,()=>{setPending(b,action,null);resolvePending(data,game,b,true);});
  const hit=hits.find(e=>e.target.side==='enemy'&&e.target.i===0);
  assert(hit && hit.damage>0);
  return {known,hp,hit,seed:b.rng};
}
test('paired real dark hit and known preview change only when authored slime weakness is enabled',()=>{
  const before=actualDarkHit(live), after=actualDarkHit(step5Data(live,{affinity:true}));
  assert.equal(before.hp,after.hp);
  assert.equal(before.seed,after.seed);
  assert.equal(after.hit.effectiveness,'weak');
  assert.notEqual(before.hit.effectiveness,'weak');
  assert(after.hit.damage>before.hit.damage);
  assert.notDeepEqual(before.known,after.known);
  assert.deepEqual([before.hit.damage,after.hit.damage],[45,67]);
});
