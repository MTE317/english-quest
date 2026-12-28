import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../js/arena-jobs.js';
import {changeJob,learnSkill,equipSkill} from '../js/growth.js';
import {maxHp,maxMp} from '../js/character.js';
import {makeEnemy,createBattle,nextTurn,actionOptions,setPending,resolvePending,targetKind} from '../js/battle.js';
import {horizonAllowance} from '../js/horizon-skill-refresh.js';

const data=await loadLiveData();
function fixture(suffix){
  const game=createNewGame(data,defaultPartySpecs(data));
  const actor=0,member=game.party[actor];
  for(const tier of JOB_ARENA_TIERS){game.cleared[tier.gateSiteId]=1;grantArenaJobs(data,game,tier.id);}
  member.equip=Object.fromEntries(Object.keys(member.equip).map(k=>[k,null]));
  changeJob(data,game,actor,'merchant');
  for(const m of game.party){m.lv=30;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  member.ap=500;
  const key=`V2-merchant-${suffix}`;
  learnSkill(data,member,key);equipSkill(data,member,key);
  const b=createBattle(data,game,{enemies:[makeEnemy(data,'slime')],seed:41,horizonMpBudget:horizonAllowance(data,game)});
  game.party[1].mp=Math.max(0,game.party[1].mp-20);
  b.queue=[{side:'ally',i:actor}];
  assert.deepEqual(nextTurn(data,game,b),{side:'ally',i:actor});
  const action={type:'skill',skillId:key,target:1};
  assert.equal(targetKind(data,action,member,b),'ally');
  return {game,b,member,key,action};
}
for (const suffix of ['A01','A02']) test(`公開版商人${suffix}: 補給できない味方を戦闘対象選択前に除外し、有効な補給対象は維持する`,()=>{
  const valid=fixture(suffix),invalid=fixture(suffix);
  const {game,b,key,action}=valid;
  const option=actionOptions(data,game,b,0).skills.find(x=>x.skill.id===key);
  assert.equal(option.reason,'');
  // Same eligibility consumed by chooseTarget() in ui/battle-view.js.
  assert.match(option.allyTargetReasons[2]??'',/補給できる味方/);
  assert.equal(option.allyTargetReasons[1]??'','');
  if(suffix==='A02')assert.match(option.allyTargetReasons[0]??'',/補給できる味方/);
  const before=game.party[1].mp;
  setPending(b,action,{wordId:'night-audit-recipient'});
  assert.equal(resolvePending(data,game,b,true).blocked,undefined);
  assert(game.party[1].mp>before);
  const badBefore=invalid.member.mp;
  setPending(invalid.b,{...invalid.action,target:2},{wordId:'night-audit-recipient'});
  assert.match(resolvePending(data,invalid.game,invalid.b,true).blocked,/補給できる味方/);
  assert.equal(invalid.member.mp,badBefore);
});
