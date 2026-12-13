// 開発用の戦闘と学習記録はメモリにだけ保存する。
import { GameSession } from './save.js?v=battle-settlement-1';
import { createBattle, makeEnemy } from './battle.js?v=enemy-tactics-map5-1';
import { floorRow, makeEncounter } from './encounter.js?v=forest-approach-1';
import { seededRng } from './dungeon.js?v=catalog-detail-1';
import { maxHp, maxMp } from './character.js?v=job-change-auto-equipment-2';
import { createNewGame, defaultPartySpecs } from './game-state.js?v=starter-gear-schema-3';
import { learnAndEquipSkill, upgradeSkill } from './growth.js?v=job-change-auto-equipment-2';
import { learnMonsterElements } from './monster-knowledge.js?v=battle-affinity-preview-1';

export function createDebugBattleSession(data, sourceGame, { dungeonId, stoneId, seed = 317, enemies }) {
  if (!sourceGame?.party?.length) throw new Error('先にパーティーを作ってください。');
  if (!data.dungeons.has(dungeonId)) throw new Error('ダンジョンが見つかりません。');
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  const session = new GameSession({ storage });
  session.startNew(sourceGame);
  for (const member of session.game.party) {
    member.persist = [];
    delete member.persistState;
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  session.enterDungeon({ dungeonId, stoneId });
  const formation = enemies ?? makeEncounter(data, dungeonId, 1, seededRng({ rng: seed }), { elites: false });
  session.setBattle(createBattle(data, session.game, { enemies: formation, seed, firstBattle: true }));
  return session;
}

const TEST_DUNGEON = 'map1_woods';
const TEST_ENEMIES = [
  'slime', 'nut_squirrel', 'wolf_pup', 'poison_cap', 'prank_pixie',
  'glowmoss_sprite', 'mushroom_soldier', 'pollen_bug',
];

export function createEnemyCountDebugSession(data, { count, stoneId, weaknessPreview = false }) {
  if (!(weaknessPreview && count === 1) && count !== 5 && count !== 8) {
    throw new Error('敵の数は5体か8体を選んでください。');
  }
  const dungeonId = TEST_DUNGEON;
  const lv = floorRow(data, dungeonId, 1).enemyLevel;
  const ids = count === 1 ? ['ice_ghost'] : TEST_ENEMIES.slice(0, count);
  if (weaknessPreview && count > 1) ids[1] = 'fire_lizard';
  const enemies = ids.map(id => makeEnemy(data, id, { lv, dungeonId }));
  const game = createNewGame(data, defaultPartySpecs(data));
  const actor = game.party.findIndex(member => member.job === 'black_mage');
  if (weaknessPreview) {
    const mage = game.party[actor];
    mage.ap = 100;
    learnAndEquipSkill(data, mage, 'black_mage_A01');
    upgradeSkill(data, mage, 'black_mage_A01');
    learnAndEquipSkill(data, mage, 'black_mage_A02');
    learnAndEquipSkill(data, mage, 'black_mage_A04');
    learnMonsterElements(game, enemies[0], count === 1 ? ['fire', 'ice'] : ['fire']);
    if (count > 1) learnMonsterElements(game, enemies[1], ['fire']);
  }
  const session = createDebugBattleSession(data, game, { dungeonId, stoneId, enemies });
  if (weaknessPreview) session.run.battle.turn = { side: 'ally', i: actor };
  return session;
}
