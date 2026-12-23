// 正答率100%・初期6職。各地点で同一の装備と持ち物から開始し、戦闘間は通常の遠征処理で引き継ぐ。
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture, profiles, spec} from '../star-winrate/measure.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {startRun, startNextBattle, afterBattle, chooseWorldBounty, flushPendingLoot, returnToTown} from '../../js/dungeon.js';
import {runBattle, seedFor} from '../difficulty-step5/replay-combat.mjs';
import {prepareNextBattle} from '../../../sim/balance.mjs';

const data = await loadLiveData();
spec.jobs = defaultPartySpecs(data).map(m=>m.job);
const [, ,key,stageArg='2',trialsArg='8',gapArg='0'] = process.argv;
const node = data.worldRoutes.nodes.find(n=>n.key===key);
const stage = Number(stageArg), trials = Number(trialsArg), gap = Number(gapArg);
assert(node?.region>=6 && node.region<=18 && [1,2,3].includes(stage));
assert(Number.isSafeInteger(trials) && trials>0 && [0,1,2].includes(gap));
const star = node.rank, lv = star*10;
// ★9〜12のAP予算は★8の同段階と同じに固定。
const profile = {...profiles.find(p=>p.star===Math.min(8,star) && p.stage===stage),star,lv,offset:-gap};
const setup = fixture(data,profile,{supplies:'starter-budget'});
const floors = Array(node.battles).fill(0);
let wins=0, questions=0;
for(let i=0;i<trials;i++){
  const session = new GameSession({storage:new MemoryStorage()});
  const game = structuredClone(setup.game);
  game.gold=1e6;
  game.worldJourney.stones.push('map_stone_'+node.region);
  game.worldJourney.visited.push(key);
  session.startNew(game);
  startRun(data,session,{worldStoneId:'map_stone_'+node.region,dungeonId:node.id,stoneId:'00',seed:seedFor('upper',key,i)});
  for(let floor=1;floor<=node.battles;floor++){
    if(floor>1)prepareNextBattle(data,session.game);
    startNextBattle(data,session);
    if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
    const battle=session.run.battle;
    const r=runBattle(data,session.game,battle,seedFor('answers',key,i,floor),1,'standard',{maxQuestions:600});
    assert.equal(r.questions,r.correct);
    assert(['win','loss'].includes(r.outcome),r.outcome);
    questions+=r.questions;
    afterBattle(data,session);
    if(r.outcome==='loss')break;
    floors[floor-1]++;
    flushPendingLoot(data,session);
    if(floor===node.battles){
      assert.equal(session.run.state,'cleared');
      returnToTown(data,session);
      assert(session.game.cleared[node.id]);
      wins++;
    }
  }
}
console.log(JSON.stringify({key,stage,gap,lv,trials,floors,wins,questions}));
