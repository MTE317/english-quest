import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { makeRare } from '../js/rare-species.js';
import { catalogMonsters } from '../js/monster-catalog.js';
import { battleEnemyDetail } from '../js/ui/battle-enemy-detail.js';
import { catalogEnemyProfiles, enemyAffinityGroups } from '../js/monster-catalog-details.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { makeEncounter } from '../js/encounter.js';
import { createEnemyCountDebugSession } from './fixtures/debug-battle.js';
import { elementMul, enemyStatusChance, enemyStatusTier, makeEnemy, skillAffinityTargets } from '../js/battle.js';
import { seededRng } from './helpers.js';

const data = await loadLiveData();
const fromCatalog = monster => monster.isRare ? makeRare(monster.dungeons[0]) : makeEnemy(data, monster.id);
test('希少種を含む公開795種で属性の重複・無属性の補正がなく、状態異常の大弱点は付与率に反映される', () => {
  const catalog = catalogMonsters(data);
  assert.equal(catalog.length, 795);
  const counts = [0, 0, 0, 0];
  for (const monster of catalog) {
    const e = fromCatalog(monster);
    const elements = [...e.weak, ...e.resist, ...e.strongWeak, ...e.immune];
    assert.equal(new Set(elements).size, elements.length, monster.id);
    assert.ok(elements.every(id => data.elements.has(id) && id !== 'none'), monster.id);
    assert.equal(elementMul(data, e, 'none'), 1);
    for (const id of e.strongWeak) assert.equal(elementMul(data, e, id), 2);
    for (const id of e.immune) assert.equal(elementMul(data, e, id), 0);
    for (const [id, tier] of Object.entries(e.statusAffinity)) {
      assert.ok((data.statusEffects.has(id)||id==='statdown') && ['★','◎','〇','△','×'].includes(tier), monster.id);
      if (tier === '★') {
        const base = {...e, statusAffinity:{[id]:'〇'}};
        const normal = enemyStatusChance(data, base, 1, id, .1);
        assert.ok(normal > 0, monster.id);
        assert.equal(enemyStatusChance(data, e, 1, id, .1), 2 * normal, monster.id);
      }
      if (enemyStatusTier(data, e, id) === '×') assert.equal(enemyStatusChance(data, e, 1, id, .1), 0);
    }
    if (monster.arenaKind === "champion" || data.monsters?.get?.(monster.id)?.arenaKind === "champion" || monster.id.startsWith("champion_trial_v1_")) continue;
    const status = Object.values(e.statusAffinity);
    if (e.strongWeak.length) counts[0]++;
    if (e.immune.length) counts[1]++;
    if (status.includes('★')) counts[2]++;
    if (status.includes('×')) counts[3]++;
  }
  assert.deepEqual(counts, [125, 271, 157, 529]);
});

test('レグナード・カエロス・アズラヴェルの個別調整と大弱点を両立する', () => {
  const rate = (monsterId, id) => elementMul(data, makeEnemy(data, monsterId), id);
  assert.equal(rate('job_trial_v2_5', 'pierce'), 1);
  assert.equal(rate('job_trial_v2_5', 'blunt'), 1);
  assert.equal(rate('job_trial_v2_5', 'water'), 2);
  assert.equal(rate('map4_canopy_caeloth', 'slash'), 1);
  assert.equal(rate('map4_canopy_caeloth', 'ice'), 2);
  assert.equal(rate('map5_null_azravel', 'slash'), 1.5);
  assert.equal(rate('map5_null_azravel', 'fire'), 2);
});

test('通常戦がある★1〜12の配置先別に通常戦の実HPと図鑑のHPを一致させる', () => {
  const pin = {};
  pinEnemyStatPreview(data, pin);
  const live = encounterStatsForRun(data, pin);
  const stars = new Set();
  for (const node of live.worldRoutes.nodes) {
    for (const section of node.sections) {
      const floor = section.floorNumbers.find(n => !node.fixedBattles[n]);
      if (floor == null) continue;
      const site = {id:node.id, star:node.rank, floors:[floor]};
      for (const e of makeEncounter(live, node.id, floor, seededRng(45))) {
        const raw = makeEnemy(live, e.monsterId, {dungeonId:node.id});
        const profile = catalogEnemyProfiles(data, data.monsters.get(e.monsterId), site)[0];
        assert.equal(e.maxHp, raw.maxHp);
        assert.equal(profile.enemy.maxHp, e.maxHp, e.monsterId);
        stars.add(node.rank);
      }
    }
  }
  assert.deepEqual(stars,new Set([1,2,3,4,5,6,7,8,9,10,11,12]));
});

test('全公開種で図鑑と敵詳細の基礎相性を戦闘計算と照合する', () => {
  const rates = {strongWeak:2, weak:1.5, normal:1, resist:.5, immune:0};
  for (const monster of catalogMonsters(data)) {
    const game = {catalog:{defeats:{[monster.id]:3}}};
    const enemy = fromCatalog(monster);
    const detail = battleEnemyDetail(data, game, enemy);
    const catalog = enemyAffinityGroups(data, game, {...monster,boss:monster.isBoss}, {elements:true,statuses:true});
    assert.deepEqual(detail.groups, catalog.groups, monster.id);
    assert.deepEqual(detail.statusGroups, catalog.statusGroups, monster.id);
    for (const [id,element] of data.elements) {
      if (id === 'none') continue;
      const key = Object.keys(rates).find(k=>detail.groups[k].includes(element.name));
      assert.equal(rates[key], elementMul(data, enemy, id), monster.id+' '+id);
    }
    for (const [id,status] of data.statusEffects) {
      const key = Object.keys(rates).find(k=>detail.statusGroups[k].includes(status.name));
      const base = enemy.boss ? data.balance.battle_formulas[id==='taunt'?'boss_taunt_mul':'boss_status_mul'] : 1;
      const bindRate = enemy.rare && id==='bind' && key==='normal' ? .75 : 1;
      assert.equal(rates[key] * .1 * base * bindRate, enemyStatusChance(data, enemy, 1, id, .1), monster.id+' '+id);
    }
  }
});

test('現行の炎弾と氷槍で、サラマンダーの無効・大弱点を開示条件に応じて予告する',()=>{
  const {game,run:{battle}}=createEnemyCountDebugSession(data,{count:5,stoneId:'00',weaknessPreview:true});
  const id=battle.enemies[1].monsterId;
  assert.equal(id,'fire_lizard');
  const preview=skillId=>skillAffinityTargets(data,game,battle,battle.turn.i,{type:'skill',skillId},[1]).get(1);
  const fire='V2-black_mage-A01', ice='V2-black_mage-A02';
  game.catalog.defeats={[id]:1};
  assert.equal(preview(fire),'immune');
  assert.equal(preview(ice),undefined);
  game.catalog.defeats[id]=2;
  assert.equal(preview(ice),'strongWeak');
  game.catalog.defeats[id]=0;
  game.catalog.affinities[id]={industryElements:true};
  assert.equal(preview(fire),'immune');
  assert.equal(preview(ice),'strongWeak');
});
