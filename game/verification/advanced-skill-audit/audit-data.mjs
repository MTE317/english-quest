import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';

// Match the production loader. The legacy all50 harness predates optional STEP6 loading.
export function loadAuditData() {
  const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) =>
    [key, file.endsWith('.json') ? readRankJobRulesJson(file) : readCsv(file).rows]));
  return buildGameData({ ...raw, worldEnemyRedesign: readJson('world_enemy_redesign.json') });
}
