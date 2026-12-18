import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { liveStats } from '../verification/difficulty-step6/profiles.mjs';
import { withFirepower } from '../verification/enemy-firepower/candidate.mjs';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startNextBattle, startRun } from '../js/dungeon.js';
import { worldDataForRun } from '../js/world-journey.js';
import { nextTurn, prepareQuizAction, resolvePending, setPending } from '../js/battle.js';

const data=await loadLiveData();
const location='map1_grassland';
const power=(s)=>s.run.battle.enemies.map(({monsterId,str,mag,lv,maxHp,def,res,spd,mp})=>({monsterId,str,mag,lv,maxHp,def,res,spd,mp}));
function start(d,seed,storage=new MemoryStorage()){
 const s=new GameSession({storage,now:()=>42});
 assert(s.startNew(createNewGame(d,defaultPartySpecs(d))));
 startRun(d,s,{dungeonId:location,worldStoneId:d.worldRoutes.startStone,stoneId:'00',quizState:{asked:0},seed});
 return s;
}
test('firepower trial pins only new expeditions, including an in-progress saved question',()=>{
 const seed=4206, storage=new MemoryStorage();
 const old=start(data,seed,storage);
 startNextBattle(data,old);
 const baseline=power(old), id=baseline[0].monsterId;
 const expectedBase=liveStats(data).encounterStatsByStar.get(1).get(id);
 assert(expectedBase);
 const {data:tuned,changes}=withFirepower(data,{1:{[id]:{str:expectedBase.str+13}}});
 assert.deepEqual(Object.keys(changes[0].after).filter(k=>changes[0].before[k]!==changes[0].after[k]),['str']);
 assert.equal(worldDataForRun(tuned,old.run).encounterStatsByStar.get(1).get(id).str,expectedBase.str);
 const oldRules=worldDataForRun(tuned,old.run);
 const oldBattle=old.run.battle;
 assert(nextTurn(oldRules,old.game,oldBattle));
 assert(prepareQuizAction(oldRules,old.game,oldBattle));
 setPending(oldBattle,{type:'attack',target:0},{wordId:'fixture-only'});
 assert(old.save());
 const reopened=new GameSession({storage,now:()=>42});
 assert.deepEqual(reopened.run.battle.pending,oldBattle.pending);
 assert.deepEqual(power(reopened),power(old));
 resolvePending(oldRules,old.game,oldBattle,true);
 resolvePending(worldDataForRun(tuned,reopened.run),reopened.game,reopened.run.battle,true);
 assert.deepEqual(reopened.run.battle,oldBattle);
 assert.deepEqual(reopened.game.party,old.game.party);
 const fresh=start(tuned,seed);
 assert.notEqual(fresh.run.enemyStatRevisions[1],old.run.enemyStatRevisions[1]);
 startNextBattle(tuned,fresh);
 assert.deepEqual(power(fresh),baseline.map(row=>({...row,str:row.str+(row.monsterId===id?13:0)})));
});
test('retired seasonal archives are preserved and trial rejects all other changes',()=>{
 const id='owl_sage', baseline=liveStats(data).encounterStatsByStar.get(3).get(id);
 const tuned=withFirepower(data,{3:{[id]:{mag:baseline.mag+1}}});
 for(const [key,value] of data.encounterStatPreview.revisions)
  assert.equal(tuned.data.encounterStatPreview.revisions.get(key),value);
 for(const key of ['hp','def','res','spd','mp','level','skillProfile'])
  assert.throws(()=>withFirepower(data,{3:{[id]:{[key]:999}}}));
 assert.throws(()=>withFirepower(data,{3:{[id]:{mag:baseline.mag}}}));
});
