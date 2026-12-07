import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData, rngFor } from '../../../sim/balance.mjs';
import { BATTLE_FORMULAS, allyElementMultiplier, battleStats, createBattle, makeEnemy } from '../../../game/js/battle.js';
import { maxHp, maxMp } from '../../../game/js/character.js';
import { makeEncounter } from '../../../game/js/encounter.js';
import { evaluate } from '../../../game/js/expr.js';
import { createNewGame, defaultPartySpecs } from '../../../game/js/game-state.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { nodes, seasonalWeightMultiplier } = json('../../../data/world_map1.json');
const { monsters } = json('./skills.json');
const { replacements } = json('./formation-changes.json');
const data = loadData({ worldLayout:'map5' });
const seasons = ['spring','summer','autumn','winter'];
const controlIds = new Set(['sleep','paralysis','petrify','stun','fear','freeze','confusion','charm']);
const supportedKinds = new Set(['attack','heal','cover','buff','charge']);
const tags = new Map();
const round = value => Math.round(value * 100) / 100;

function verifySkillCatalog() {
  const habitatIds = new Set(nodes.flatMap(node => data.worldRoutes.nodes.find(n => n.id === node.id).habitat.map(h => h.id)));
  assert.deepEqual(Object.keys(monsters).sort(), [...habitatIds].sort());
  for (const [id, profile] of Object.entries(monsters)) {
    const source = data.monsters.get(id);
    assert.equal(profile.name, source.name, id);
    assert.equal(profile.level, source.fixedStats.level, id);
    assert.equal(profile.category, source.role === 'bounty' ? 'bounty' : source.isBoss ? 'boss' : 'normal', id);
    assert.ok(profile.role && profile.skills.length <= 5, id);
    assert.equal(profile.basic.kind, 'attack', id);
    assert.equal(profile.basic.mp, 0, id);
    assert.equal(profile.basic.cooldown, 0, id);
    if (profile.basic.type === 'magic') assert.equal(profile.basicWhileSilenced, 'wait', id);
    const actions = [profile.basic, ...profile.skills];
    assert.equal(new Set(actions.map(action => action.id)).size, actions.length, id);
    for (const action of actions) {
      const key = id + '/' + action.id;
      assert.ok(action.id && action.name && supportedKinds.has(action.kind), key);
      assert.ok(['physical','magic'].includes(action.type), key);
      assert.ok([1,2,3,'all','self','otherEnemy'].includes(action.targets), key);
      assert.ok(Number.isInteger(action.weight) && action.weight > 0, key);
      assert.ok(Number.isInteger(action.mp) && action.mp >= 0 && action.mp <= source.fixedStats.mp, key);
      assert.ok(Number.isInteger(action.cooldown) && action.cooldown >= 0, key);
      if (action.kind === 'attack' || action.kind === 'charge') {
        assert.ok([1,2,3,'all'].includes(action.targets), key);
        assert.ok(data.elements.has(action.element) && action.power > 0 && action.power <= 2, key);
      }
      if (action.kind === 'charge') {
        assert.equal(action.release, 'endOfNextRound', key);
        assert.ok(action.chargeGroup === 'charge' && action.cooldown > 0, key);
      }
      if (action.kind === 'heal') {
        assert.equal(action.targets, 'otherEnemy', key);
        assert.ok(action.effect.maxHpRate > 0 && action.effect.maxHpRate <= .5 && action.cooldown > 0, key);
      }
      if (action.kind === 'cover') {
        assert.equal(action.targets, 'otherEnemy', key);
        assert.equal(action.effect.intercepts, 1, key);
        assert.ok(action.when.excludeEnemyIds.every(excluded => monsters[excluded]), key);
      }
      if (action.kind === 'buff') assert.ok(['str','def','res'].includes(action.effect.stat), key);
      if ('maxUses' in action) assert.ok(Number.isInteger(action.maxUses) && action.maxUses > 0, key);
      const ailments = action.ailments ?? [];
      assert.ok(ailments.length <= (action.id === 'basic' ? 1 : 3), key);
      assert.equal(new Set(ailments.map(ailment => ailment.id)).size, ailments.length, key);
      for (const ailment of ailments) {
        assert.ok(data.statusEffects.has(ailment.id) && ailment.rate > 0 && ailment.rate <= 1, key);
      }
    }
    const ailments = actions.flatMap(action => action.ailments ?? []);
    tags.set(id, {
      heals: actions.some(action => action.kind === 'heal'),
      control: ailments.some(ailment => controlIds.has(ailment.id)),
      status: ailments.length > 0,
      cover: actions.some(action => action.kind === 'cover'),
    });
  }
}

const count = (ids, predicate) => ids.filter(predicate).length;
const sorted = ids => [...ids].sort();
const tagCounts = ids => Object.fromEntries(['heals','control','status','cover']
  .map(tag => [tag, count(ids, id => tags.get(id)[tag])]));

function validFormation(ids, strong, low, sameLimit) {
  const counts = tagCounts(ids);
  return ids.length <= 5 && ids.length > 0
    && [...new Set(ids)].every(id => count(ids, next => id === next) <= sameLimit)
    && counts.heals <= 1 && counts.control <= 1 && counts.status <= 2
    && count(ids, id => strong.includes(id)) <= 1
    && (ids.length < 4 || count(ids, id => low.includes(id)) >= 2);
}

function patternWithReplacements(pattern) {
  const revision = replacements[pattern.id];
  if (!revision) return pattern;
  const enemies = [...pattern.enemies];
  for (const row of revision.swap) {
    assert.equal(enemies[row.slot], row.from, pattern.id);
    enemies[row.slot] = row.to;
  }
  assert.ok(revision.reason && revision.swap.length > 0, pattern.id);
  return { ...pattern, enemies, type:revision.type ?? pattern.type };
}

function verifyFormationCatalog() {
  let base = 0, seasonal = 0, bosses = 0;
  const seenReplacements = new Set();
  const changes = [];
  for (const node of nodes) {
    const slots = [];
    const localHaunt = new Set();
    for (const section of node.sections) {
      slots.push(...section.floorNumbers);
      const { counts, strong, lowSupport, patterns } = section.formation;
      assert.equal(Object.values(counts).reduce((sum, weight) => sum + weight, 0), 100, section.id);
      const patternsByCount = new Map();
      const seen = new Set();
      const sectionHaunt = new Set();
      for (const original of patterns) {
        const pattern = patternWithReplacements(original);
        if (replacements[pattern.id]) {
          seenReplacements.add(pattern.id);
          changes.push({ id:pattern.id, encounterRate:counts[pattern.count] * pattern.weight / 100 });
        }
        const es = pattern.enemies;
        assert.equal(es.length, pattern.count, pattern.id);
        assert.ok(es.every(id => section.pool.includes(id) && monsters[id].category === 'normal'), pattern.id);
        const sameLimit = pattern.type === '同種の群れ' ? 3 : 2;
        const key = sorted(es).join('|');
        assert.ok(!seen.has(key), pattern.id);
        seen.add(key);
        patternsByCount.set(es.length, (patternsByCount.get(es.length) ?? 0) + pattern.weight);
        assert.ok(validFormation(es, strong, lowSupport, sameLimit), pattern.id);
        for (const id of es) sectionHaunt.add(id);
        base++;
        for (const [season, variant] of Object.entries(pattern.seasonal_variants)) {
          assert.ok(seasons.includes(season), pattern.id);
          assert.equal(variant.chance, .5, pattern.id);
          assert.equal(es[variant.slot], variant.from, pattern.id);
          assert.equal(data.monsters.get(variant.to).season, season, pattern.id);
          assert.ok(section.pool.includes(variant.to), pattern.id);
          const changed = [...es];
          changed[variant.slot] = variant.to;
          assert.ok(validFormation(changed, strong, lowSupport, sameLimit), pattern.id + '/' + season);
          sectionHaunt.add(variant.to);
          seasonal++;
        }
      }
      for (const size of Object.keys(counts)) assert.equal(patternsByCount.get(+size), 100, section.id);
      assert.deepEqual(sorted(sectionHaunt), sorted(section.pool), section.id);
      for (const id of sectionHaunt) localHaunt.add(id);
    }
    for (const [floor, battle] of Object.entries(node.fixedBattles ?? {})) {
      slots.push(+floor);
      assert.deepEqual(sorted(battle.enemies), sorted(battle.displayOrder), battle.id);
      assert.equal(count(battle.enemies, id => monsters[id].category === 'boss'), 1, battle.id);
      assert.ok(validFormation(battle.enemies, [battle.boss], ['slime','cave_bat','map1_nycter','map1_vesti'], 2), battle.id);
      for (const id of battle.enemies) localHaunt.add(id);
      bosses++;
    }
    assert.deepEqual(slots.sort((a,b) => a-b), Array.from({ length:node.battles }, (_, i) => i + 1), node.id);
    const playable = data.worldRoutes.nodes.find(n => n.id === node.id);
    const expected = playable.habitat.map(entry => entry.id).filter(id => monsters[id].category !== 'bounty');
    assert.deepEqual(sorted(localHaunt), sorted(expected), node.id);
  }
  assert.deepEqual(sorted(seenReplacements), sorted(Object.keys(replacements)));
  return { base, seasonal, bosses, changes };
}

function verifyBounties() {
  let contexts = 0, orderedCandidates = 0;
  const lowest = {};
  for (const node of nodes) {
    for (const bounty of node.bounties ?? []) {
      const sections = new Set(bounty.floors.map(floor => node.sections.find(s => s.floorNumbers.includes(floor))));
      for (const section of sections) {
        const { strong, lowSupport } = section.formation;
        for (const season of seasons) {
          const pool = section.pool.filter(id => {
            const sp = data.monsters.get(id);
            return monsters[id].category === 'normal' && !strong.includes(id)
              && (sp.season === 'all' || sp.season === season)
              && !(tags.get(bounty.id).heals && tags.get(id).heals);
          });
          for (const size of Object.keys(bounty.escortCounts).map(Number)) {
            let valid = 0, weightSum = 0;
            const visit = (ids, weight) => {
              if (ids.length === size + 1) {
                if (validFormation(ids, [bounty.id], lowSupport, 2)) {
                  valid++;
                  weightSum += weight;
                }
                return;
              }
              for (const id of pool) {
                const factor = data.monsters.get(id).season === season ? seasonalWeightMultiplier : 1;
                visit([...ids,id], weight * factor);
              }
            };
            visit([bounty.id], 1);
            assert.ok(valid > 0 && weightSum > 0, [bounty.id,section.id,season,size].join('/'));
            if (size > 0) {
              const key = bounty.id + '/' + section.id + '/' + size;
              lowest[key] = Math.min(lowest[key] ?? Infinity, valid);
            }
            contexts++;
            orderedCandidates += valid;
          }
        }
      }
    }
  }
  return { contexts, orderedCandidates, lowest };
}

const openingEligible = (action, team) => {
  const when = action.when ?? {};
  if (when.fromRound > 1 || when.selfHpAtMost < 100 || when.targetHpAtMost < 100 || when.targetHasAny) return false;
  if (when.minOtherEnemies >= team.length) return false;
  if (action.targets === 'otherEnemy' && team.length <= 1) return false;
  return action.kind !== 'heal';
};

function damageAt(game, battle, enemy, action, target, random) {
  const stats = battleStats(data, game, battle, target);
  const magical = action.type === 'magic';
  const formula = data.balance.battle_formulas?.enemy_damage ?? BATTLE_FORMULAS.enemy_damage;
  const atk = (magical ? enemy.mag : enemy.str) * action.power;
  const base = evaluate(formula, { atk, df:magical ? stats.res : stats.def, r:random });
  return Math.round(base * allyElementMultiplier(data, game, battle, target, action.element, magical));
}

const comparisonLevels = [2,3,3,4,4,5,5,8,26];
function pressureChecks() {
  const stages = [];
  const specials = [];
  for (const [index, node] of nodes.entries()) {
    const level = comparisonLevels[index];
    const game = createNewGame(data, defaultPartySpecs(data));
    for (const member of game.party) {
      member.lv = level;
      member.hp = maxHp(data, member);
      member.mp = maxMp(data, member);
    }
    const battle = createBattle(data, game, { enemies:[], seed:37 });
    const ordinary = data.balance.world_combat?.ordinary?.[1];
    const expected = (enemy, ids) => {
      const design = monsters[enemy.monsterId];
      const actions = [design.basic, ...design.skills].filter(action => openingEligible(action, ids));
      const weights = actions.reduce((sum, action) => sum + action.weight, 0);
      return actions.reduce((sum, action) => {
        if (action.kind !== 'attack') return sum;
        const targets = action.targets === 'all' ? game.party.length : Number(action.targets);
        const average = game.party.reduce((total, _, i) => total + damageAt(game,battle,enemy,action,i,1), 0) / game.party.length;
        return sum + average * targets * action.weight / weights;
      }, 0);
    };
    for (const section of node.sections) {
      let highest;
      for (const original of section.formation.patterns) {
        const pattern = patternWithReplacements(original);
        const variants = [[pattern.id, pattern.enemies], ...Object.entries(pattern.seasonal_variants).map(([season,v]) => {
          const ids = [...pattern.enemies];
          ids[v.slot] = v.to;
          return [pattern.id + '/' + season, ids];
        })];
        for (const [id,ids] of variants) {
          const damage = ids.reduce((sum, monsterId) => {
            const enemy = makeEnemy(data, monsterId, { dungeonId:node.id });
            enemy.str = Math.round(enemy.str * (ordinary?.power ?? 1) * 100) / 100;
            enemy.mag = Math.round(enemy.mag * (ordinary?.magicPower ?? ordinary?.power ?? 1) * 100) / 100;
            return sum + expected(enemy, ids);
          }, 0);
          if (!highest || damage > highest.damage) highest = { id, damage:round(damage) };
        }
      }
      stages.push({ section:section.id, level, ...highest,
        percentOfFullParty:round(highest.damage / game.party.reduce((sum, member) => sum + member.hp, 0) * 100) });
    }
    for (const [floor, entry] of Object.entries(node.fixedBattles ?? {})) {
      const enemies = makeEncounter(data, node.id, +floor, rngFor(32), { boss:true, season:'spring' });
      const boss = enemies.find(enemy => enemy.monsterId === entry.boss);
      const bossDesign = monsters[entry.boss];
      for (const action of [bossDesign.basic, ...bossDesign.skills.filter(move => move.kind === 'charge')]) {
        const damages = game.party.map((member, i) => ({ hp:member.hp,
          min:damageAt(game,battle,boss,action,i,.9), max:damageAt(game,battle,boss,action,i,1.1) }));
        const targetCount = action.targets === 'all' ? game.party.length : action.targets;
        const range = [damages.map(row => row.min).sort((a,b) => a-b).slice(0,targetCount).reduce((a,b) => a+b,0),
          damages.map(row => row.max).sort((a,b) => b-a).slice(0,targetCount).reduce((a,b) => a+b,0)];
        specials.push({ enemy:boss.name, action:action.name, level, range,
          maxHpPct:round(Math.max(...damages.map(row => row.max / row.hp * 100))) });
      }
    }
  }
  return { stages, specials };
}

verifySkillCatalog();
const formations = verifyFormationCatalog();
const bounties = verifyBounties();
const affinitiesOutside = Object.keys(monsters).flatMap(id => {
  const elsewhere = data.worldRoutes.nodes.filter(node => node.region > 1 && node.habitat.some(h => h.id === id));
  return elsewhere.length ? [{ id, areas:elsewhere.map(node => node.id) }] : [];
});
console.log(JSON.stringify({
  species:Object.keys(monsters).length,
  basics:Object.keys(monsters).length,
  extra:Object.values(monsters).reduce((sum, profile) => sum + profile.skills.length, 0),
  extraDistribution:Object.fromEntries(Array.from({length:6}, (_, i) => [i,count(Object.values(monsters),p=>p.skills.length===i)])),
  formations, bounties, affinitiesOutside, pressure:pressureChecks(),
}, null, 2));
