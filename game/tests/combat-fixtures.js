import {grantFixtureArenaJobs} from '../verification/job-arena/fixtures.mjs';
// 旧商品技能を再導入せず、汎用戦闘エンジンの効果キーと装備の相互作用を検証する制御データ。
// 実際の職業・120技能は jobs-master-* とデータ検証で別途検証する。
import { readFileSync } from 'node:fs';
import { parseCsv, splitList } from '../js/csv.js';
import { createNewGame } from '../js/game-state.js';
import { starterGearIds, makeGear } from '../js/character.js';
import { arenaJobsActive, JOB_ARENA_TIERS } from '../js/arena-jobs.js';

/** 戦闘エンジンの単体試験用。上級職は闘技場クリア済みの制御データとして作成する。
 * 旧来の初期装備・AP・技能状態を保つため、生成時のみテスト内のデータコピーを使う。
 * 本番の createNewGame やデータは変更せず、生成後は現行の報酬処理で解放状態を整える。
 */
export function createCombatFixtureGame(data, specs, options) {
  if (!arenaJobsActive(data)) return createNewGame(data, specs, options);
  const highest = Math.max(-1, ...specs.map(spec =>
    JOB_ARENA_TIERS.findIndex(tier => tier.jobs.includes(spec.job))));
  if (highest < 0) return createNewGame(data, specs, options);
  const game = createNewGame({ ...data, arenaJobProgression: false }, specs, options);
  for (const tier of JOB_ARENA_TIERS.slice(0, highest + 1)) grantFixtureArenaJobs(data, game, tier.id);
  return game;
}

export function withEngineSkillFixtures(data) {
  const rows = parseCsv(readFileSync(new URL('./fixtures/engine-skill-effects.csv', import.meta.url), 'utf8')).rows;
  const skills = new Map(data.skills);
  for (const row of rows) {
    skills.set(row.id, {
      id: row.id, job: row.job, path: row.path, stage: Number(row.stage), name: row.name,
      kind: row.kind, cost: Number(row.cost), mp: Number(row.mp), apToLearn: Number(row.ap_to_learn),
      isFinal: row.is_final === '1', elements: splitList(row.element), effect: JSON.parse(row.effect_json || '{}'),
    });
  }
  return { ...data, skills };
}

/** 新規ゲームを作り、初期装備のない試験用ジョブには手動で装着する。 */
export function equippedGame(data, specs, options) {
  const game = createCombatFixtureGame(data, specs, options);
  game.cleared.windward_plain = 1; // 戦闘基盤テストは入門踏破後の状態から行う。
  for (const member of game.party) {
    for (const [slot, id] of Object.entries(starterGearIds(data, member.job))) {
      if (member.equip[slot]) continue;
      const index = game.storage.gear.findIndex((gear) => gear.id === id);
      member.equip[slot] = index >= 0 ? game.storage.gear.splice(index, 1)[0] : makeGear(game, id);
    }
  }
  return game;
}
