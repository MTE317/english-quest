import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { chooseAction, prepareNextBattle, rngFor } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';
import { jobSkills, learnAndEquipSkill, learnBlock } from '../../js/growth.js';
import { equipRecommended, maxHp, maxMp } from '../../js/character.js';
import { buyItem } from '../../js/town.js';
import { afterBattle, chooseWorldBounty, flushPendingLoot, returnToTown, startNextBattle, startRun, travelWorldExit } from '../../js/dungeon.js';
import { nextTurn, resolvePending, setPending } from '../../js/battle.js';

const current = await loadLiveData({legacyBattleFixtures:true});
const meadow = 'map1_grassland', well = 'map1_well', road = 'map1_old_road';
const paths = { [meadow]: 'left', [well]: 'forward', [road]: 'forward' };
const runs = Number(process.argv[2] ?? 12);

function run(data, accuracy, seed, equipped) {
  const session = new GameSession({ storage: new MemoryStorage() });
  session.startNew(createNewGame(data, defaultPartySpecs(data)));
  const answer = rngFor(seed ^ 0x3e81d63a);
  const result = { battles: [], changes: 0, reachedStone: false };
  const equipAndLearn = update => {
    const old = new Set(session.game.party.flatMap(m => Object.values(m.equip).flatMap(g => g ? [g.uid] : [])));
    for (const member of session.game.party) {
      if (update) equipRecommended(data, session.game, member);
      const skill = jobSkills(data, member.job, member).find(s => s.id.includes('-A') && !s.isFinal && !learnBlock(data, member, s));
      if (skill) learnAndEquipSkill(data, member, skill.id);
    }
    if (update) result.changes = session.game.party.flatMap(m => Object.values(m.equip)).filter(g => g && !old.has(g.uid)).length;
  };
  const enter = roll => {
    const fee = data.worldRoutes.expeditionFee;
    for (const id of ['potion', 'ether']) {
      if (!(session.game.items[id] > 0) && session.game.gold >= fee + data.items.get(id).price) buyItem(data, session.game, id);
    }
    startRun(data, session, { dungeonId: meadow, stoneId: '00', seed: roll, quizState: { asked: 0 } });
  };
  equipAndLearn(false);
  enter(equipped ? seed ^ 90491 : seed);
  let staging = equipped;
  while (session.run) {
    const r = session.run;
    if (r.state === 'loot') {
      flushPendingLoot(data, session);
      continue;
    }
    if (r.state === 'cleared') {
      if (staging) {
        returnToTown(data, session);
        equipAndLearn(true);
        staging = false;
        enter(seed);
      } else {
        const arrival = travelWorldExit(data, session, paths[r.dungeonId], r.worldVisit);
        if (arrival?.stoneId === 'map_stone_2') {
          result.reachedStone = session.game.worldJourney.stones.includes('map_stone_2');
          break;
        }
      }
      continue;
    }
    prepareNextBattle(data, session.game);
    startNextBattle(data, session);
    if (session.run.state === 'bounty_choice') {
      chooseWorldBounty(data, session, 'skip', session.run.bountyEncounter.instanceId);
    }
    const { battle: b } = session.run, game = session.game;
    const ratio = (resource, max) => 100 * game.party.reduce((n, m) => n + m[resource], 0) / game.party.reduce((n, m) => n + max(data, m), 0);
    const row = { site: r.dungeonId, floor: r.floor, boss: b.enemies.some(e => e.boss),
      hp: ratio('hp', maxHp), mp: ratio('mp', maxMp), questions: 0 };
    for (let turn; (turn = nextTurn(data, game, b));) {
      const warned = b.enemies.some(e => e.redesignCharge?.round === b.round && e.redesignCharge.targets.includes(turn.i));
      setPending(b, warned ? { type: 'redesignGuard' } : chooseAction(data, game, b), { wordId: 'verification', reason: 'neutral' });
      resolvePending(data, game, b, answer() < accuracy);
      row.questions++;
    }
    if (!staging) result.battles.push({ ...row, win: b.result === 'win', rounds: b.round });
    afterBattle(data, session);
  }
  return result;
}

const mean = (rows, key) => rows.length ? Number((rows.reduce((n, x) => n + x[key], 0) / rows.length).toFixed(1)) : null;
const summarize = rows => ({ reached: rows.length, wins: rows.filter(b => b.win).length,
  winRounds: mean(rows.filter(b => b.win), 'rounds'), questions: mean(rows, 'questions'), arrivalHp: mean(rows, 'hp'), arrivalMp: mean(rows, 'mp') });
for (const accuracy of [.80, .65, .95]) for (const equipped of [false, true]) for (const data of [current.previousEnemyRedesignWorld, current]) {
  const rows = Array.from({ length: runs }, (_, i) => run(data, accuracy, 681392 + i * 9323, equipped));
  const battles = rows.flatMap(r => r.battles);
  console.log(JSON.stringify({ revision: data.worldRoutes.encounterRevision, accuracy, equipped, runs,
    meanGearChanges: mean(rows, 'changes'), gram: summarize(battles.filter(b => b.site === well && b.boss)),
    roadOrdinary: summarize(battles.filter(b => b.site === road && b.floor <= 2)),
    roadFinal: summarize(battles.filter(b => b.site === road && b.floor === 3)),
    reachedStone: rows.filter(r => r.reachedStone).length }));
}
