import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { OPTIONAL_SITES, branchAction, canTargetGuard, prepareBranchAlchemy } from './branches-policy.mjs';

const data=await loadLiveData();
const game=()=>createNewGame(data,defaultPartySpecs(data));

test('optional branch cases are live sites of the declared ★ and have a boss',()=>{
  for(const [star,id] of Object.entries(OPTIONAL_SITES)) {
    const site=data.worldRoutes.nodes.find(n=>n.id===id);
    assert(site&&!site.pending&&site.rank===Number(star)&&site.bossId);
  }
});
test('public brew spends required materials and G, and does not repeat with stocked item',()=>{
  const state=game(), ledger={};
  const noMats=prepareBranchAlchemy(data,state,2,ledger);
  assert.equal(noMats,null);
  assert.equal(ledger.notAffordable,1);
  state.gold=10000;
  state.storage.materials={mana_star_1:3,essence_v2_spirit_1:1};
  assert.equal(prepareBranchAlchemy(data,state,2,ledger),'debuff_mag_1');
  assert.equal(state.items.debuff_mag_1,2);
  assert.equal(state.gold,9800);
  assert.deepEqual(ledger.brews[0],{item:'debuff_mag_1',produced:2,gold:200,materials:{mana_star_1:3,essence_v2_spirit_1:1}});
  const before=structuredClone(state);
  assert.equal(prepareBranchAlchemy(data,state,2,ledger),'debuff_mag_1');
  assert.deepEqual(state,before);
});
test('exposed guard uses a visible target only, and alchemy obeys legal stock',()=>{
  const state=game(), ledger={};
  state.party[0].hp=10;
  const charge={skill:{showTarget:true,name:'見える予告',kind:'attack'},targets:[0]};
  const battle={round:1,turn:{i:0},allies:[{}],enemies:[{hp:1,boss:true,skillProfile:{version:2},redesignCharge:charge}]};
  const base={type:'attack',target:0};
  assert.equal(canTargetGuard(data,state,battle,base),true);
  assert.deepEqual(branchAction(data,state,battle,{items:[]},base,{guard:true},ledger),{type:'redesignGuard'});
  battle.enemies[0].redesignCharge={...charge,skill:{...charge.skill,showTarget:false}};
  assert.equal(canTargetGuard(data,state,battle,base),false);
  const item=data.items.get('debuff_mag_1');
  assert.equal(branchAction(data,state,battle,{items:[{item,reason:'未所持'}]},base,{alchemy:true},ledger),base);
  assert.deepEqual(branchAction(data,state,battle,{items:[{item,reason:''}]},base,{alchemy:true},ledger),
    {type:'item',itemId:'debuff_mag_1',target:0});
});

test('a real published warning executes the native defense command in a seeded fixture',async()=>{
  const {createBattle,makeEnemy}=await import('../../js/battle.js');
  const {applyEnemyTacticsForRun,currentEnemyTacticsRevision}=await import('../../js/enemy-tactics-rollout.js');
  const {replay}=await import('./branches-replay.mjs');
  const {maxHp,maxMp}=await import('../../js/character.js');
  const g=game(),site='map1_well';
  const boss=makeEnemy(data,'map1_well_keeper',{dungeonId:site,boss:true});
  applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:currentEnemyTacticsRevision},[boss]);
  const battle=createBattle(data,g,{enemies:[boss],seed:1});
  const chargedSkill=battle.enemies[0].skillProfile.skills.find(s=>s.id.endsWith('_strike'));
  assert(chargedSkill.showTarget);
  g.party.forEach(m=>{m.hp=Math.floor(maxHp(data,m)*.5);m.mp=Math.floor(maxMp(data,m)*.1);});
  battle.enemies[0].redesignCharge={skill:chargedSkill,targets:[0],round:2};
  const pristine=structuredClone({game:g,battle});
  const rows=Array.from({length:3},(_,i)=>replay(data,pristine,'guard',14+i));
  assert(rows.some(r=>r.guarded>0),'visible charge must reach the executable guard path');
  assert.deepEqual({game:g,battle},pristine,'replays cannot modify input snapshot');
});
