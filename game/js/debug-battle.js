// 開発用の戦闘と学習記録はメモリにだけ保存する。
import { GameSession } from './save.js?v=study-journal-1';
import { createBattle, makeEnemy } from './battle.js?v=enemy-action-names-1';
import { floorRow, makeEncounter } from './encounter.js?v=comprehensive-audit-1';
import { seededRng } from './dungeon.js?v=return-rank-1';
import { maxHp, maxMp } from './character.js?v=individual-weapon-rules-1';
import { createNewGame, defaultPartySpecs } from './game-state.js?v=individual-weapon-rules-1';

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

const TEST_DUNGEON = 'sunlit_forest';
const TEST_ENEMIES = [
  'slime', 'nut_squirrel', 'wolf_pup', 'poison_cap', 'prank_pixie',
  'glowmoss_sprite', 'mushroom_soldier', 'pollen_bug',
];

export function createEnemyCountDebugSession(data, { count, stoneId }) {
  if (count !== 5 && count !== 8) throw new Error('敵の数は5体か8体を選んでください。');
  const dungeonId = TEST_DUNGEON;
  const lv = floorRow(data, dungeonId, 1).enemyLevel;
  const enemies = TEST_ENEMIES.slice(0, count).map(id => makeEnemy(data, id, { lv, dungeonId }));
  const game = createNewGame(data, defaultPartySpecs(data));
  return createDebugBattleSession(data, game, { dungeonId, stoneId, enemies });
}
