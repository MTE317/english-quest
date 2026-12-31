// Current public merchant MP generation at a synthetic near-exhausted
// expedition budget. Save/reopen and repeated stale pending command are real
// resolver calls; all initial resources are fixture values.
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../difficulty-design/live-data.mjs';
import { supplyJobMaterials } from '../job-material-fixture.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp } from '../../js/character.js';
import { changeJob, learnAndEquipSkill } from '../../js/growth.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { createBattle, makeEnemy, actionOptions, nextTurn, prepareQuizAction, setPending, resolvePending, battleSkillMp } from '../../js/battle.js';
import { emptyMagicStoneState, expeditionMagicStoneSnapshot } from '../../js/magic-stone-state.js';

const d=await loadPublicGameData(),id='V2-merchant-A01';
for(const withStone of [false,true]){
  let g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
  g.unlockedJobs.push('merchant');for(const k of Object.keys(m.equip))m.equip[k]=null;
  supplyJobMaterials(d,g,0,'merchant');changeJob(d,g,0,'merchant');assert.equal(m.job,'merchant');
  m.lv=120;m.ap=100000;m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  g.party[1].lv=120;g.party[1].mp=0;g.party[1].hp=maxHp(d,g.party[1]);
  learnAndEquipSkill(d,m,id);assert(m.loadout.actions.includes(id));
  if(withStone)g.magicStoneV1={...emptyMagicStoneState(),nextUid:2,instances:[{uid:'ms:1',itemId:'gem_all_support_mp_high',ownerMemberId:m.id,slotIndex:0}]};
  const ledger=horizonAllowance(d,g);
  assert(ledger.initial>37);ledger.spent=ledger.initial-37;
  let b=createBattle(d,g,{enemies:[makeEnemy(d,'goblin')],seed:111,horizonMpBudget:ledger,firstBattle:true,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  const cast=()=>{
    b.turn=null;b.pending=null;b.queue=[{side:'ally',i:0}];assert.equal(nextTurn(d,g,b).i,0);
    assert(prepareQuizAction(d,g,b));
    const option=actionOptions(d,g,b,0).skills.find(s=>s.skill.id===id),skill=d.skills.get(id);
    const before={mp:m.mp,target:g.party[1].mp,spent:b.horizonMpBudget.spent},quote=battleSkillMp(d,m,skill,{battle:b,actor:0});
    setPending(b,{type:'skill',skillId:id,target:1},{wordId:'night-mp'});
    const resolution=resolvePending(d,g,b,true);
    return {reason:option.reason,blocked:resolution.blocked??null,quote,before,after:{mp:m.mp,target:g.party[1].mp,spent:b.horizonMpBudget.spent}};
  };
  b.round=1;
  const first=cast();
  assert.equal(first.blocked,null);
  assert.equal(first.after.target-first.before.target,37);
  assert.equal(first.after.spent,b.horizonMpBudget.initial);
  assert.equal(first.before.mp-first.after.mp,first.quote);
  // Restore a real serialized pending-free game/battle snapshot. No caller
  // supplies a fresh generation budget, and the target still has a deficit.
  ({g,b}=JSON.parse(JSON.stringify({g,b})));m=g.party[0];
  assert(g.party[1].mp<maxMp(d,g.party[1]));
  const blocked=cast();
  assert(blocked.blocked);assert.deepEqual(blocked.before,blocked.after);
  console.log(JSON.stringify({withStone,budget:b.horizonMpBudget.initial,first,blocked}));
}
