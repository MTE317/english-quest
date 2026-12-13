// Not a natural arrival: isolate a legal public targeted warning to exercise and measure defense.
import assert from 'node:assert/strict';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { actionOptions, collectBattleHits, createBattle, makeEnemy, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { applyEnemyTacticsForRun, currentEnemyTacticsRevision } from '../../js/enemy-tactics-rollout.js';
import { maxHp, maxMp } from '../../js/character.js';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { canTargetGuard } from './branches-policy.mjs';

const d=await loadLiveData(), site='map1_well', specimen='map1_well_keeper';
const game=createNewGame(d,defaultPartySpecs(d));
const gram=makeEnemy(d,specimen,{dungeonId:site,boss:true});
applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:currentEnemyTacticsRevision},[gram]);
const setup=createBattle(d,game,{enemies:[gram],seed:1});
const chargedSkill=setup.enemies[0].skillProfile.skills.find(s=>s.id.endsWith('_strike'));
assert(chargedSkill.showTarget&&chargedSkill.kind==='charge'&&chargedSkill.targets===1);
game.party.forEach(m=>{m.hp=Math.floor(maxHp(d,m)*.65);m.mp=Math.floor(maxMp(d,m)*.1);});
const count=Number(process.argv[2]??12);
assert(Number.isSafeInteger(count)&&count>0);
const out=[];
for(let i=1;i<=count;i++) {
  const seed=Math.imul(i,0x9e3779b1)>>>0;
  const run=guard=>{
    const g=structuredClone(game),b=structuredClone(setup);
    b.rng=seed;
    const before=b.enemies[0].hp;
    // Set an identical, valid, already-telegraphed next enemy command.
    // Schedule one player action, then the charged strike, to measure only this exchange.
    b.round=2;b.turn={side:'ally',i:0};b.queue=[{side:'enemy',i:0}];
    b.enemies[0].redesignCharge={skill:chargedSkill,targets:[0]};
    assert(prepareQuizAction(d,g,b));
    assert(actionOptions(d,g,b,0));
    const attack={type:'attack',target:0};
    assert(canTargetGuard(d,g,b,attack));
    setPending(b,guard?{type:'redesignGuard'}:attack,{wordId:'synthetic-answer'});
    const p=g.party[0],hp=p.hp,mp=p.mp;
    resolvePending(d,g,b,true);
    // Counterfactual identical strike RNG: the control's preceding attack otherwise consumes
    // numbers for hit/damage. This is intentionally not a full natural battle.
    b.rng=seed;
    const hits=collectBattleHits(b,()=>nextTurn(d,g,b));
    assert(!b.enemies[0].redesignCharge,'the native charge did not resolve');
    return {hpLoss:hp-p.hp,survived:p.hp>0,mpDelta:p.mp-mp,bossHpLoss:before-b.enemies[0].hp,
      recordedDamage:hits.filter(h=>h.target.side==='ally'&&h.target.i===0).reduce((z,h)=>z+(h.damage??0),0)};
  };
  out.push({seed,attack:run(false),guard:run(true)});
}
console.log(JSON.stringify({constructed:true,site,enemy:specimen,action:chargedSkill.id,answers:'correct',rows:out},null,2));
