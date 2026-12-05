import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, seededRng } from './helpers.js';
import { makeEnemy } from '../js/battle.js';
import { makeEncounter, floorRow } from '../js/encounter.js';
import { fixedBattleRewards } from '../js/monster-rewards.js';

const data = realGameData({world:2});

test('石守りの峠だけボスのHPと攻撃を調整し、同じ個体の標準値と報酬は維持', () => {
  const id = 'region1_g';
  const row = floorRow(data,id,6);
  assert.equal(row.lastBattleIsBoss,true);
  const [boss] = makeEncounter(data,id,6,seededRng(5),{boss:true,season:'spring'});
  const canonical = makeEnemy(data,'stone_giant',{boss:true,dungeonId:id});
  assert.equal(boss.monsterId,canonical.monsterId);
  assert.deepEqual(boss.baseStats,canonical.baseStats);
  assert.equal(boss.maxHp,Math.round(canonical.maxHp*row.worldCombatScale.hp));
  assert.equal(boss.str,Math.round(canonical.str*row.worldCombatScale.power*100)/100);
  assert.equal(boss.hp,boss.maxHp);
  assert.deepEqual(fixedBattleRewards(data,[{...boss,hp:0}],id),
    fixedBattleRewards(data,[{...canonical,hp:0}],id));
  assert.equal(floorRow(data,'world_g',3).worldCombatScale,undefined);
});

test('墓地と峠は通常敵を1体、丘の強敵は単独で出す', () => {
  for (const id of ['region1_e','region1_g']) for (let f=1;f<=5;f++) {
    for (const season of data.seasons) assert.equal(makeEncounter(data,id,f,seededRng(f),{season:season.id}).length,1);
  }
  const strong = new Set(['marsh_frog','mud_slime','wisp_dragonfly']);
  const observed = new Set();
  for (const season of data.seasons) {
    const rng = seededRng(77);
    for (let i=0;i<120;i++) {
      const enemies = makeEncounter(data,'region1_f',1,rng,{season:season.id});
      assert.ok(enemies.length >= 1 && enemies.length <= 2);
      for (const e of enemies) if (strong.has(e.monsterId)) {
        observed.add(e.monsterId); assert.equal(enemies.length,1);
      }
    }
  }
  assert.deepEqual(observed,strong);
});
