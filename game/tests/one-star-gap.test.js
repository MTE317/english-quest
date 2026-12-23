import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, collectBattleHits, nextTurn, prepareQuizAction, setPending, resolvePending } from '../js/battle.js';
import { dropRefreshRole } from '../js/drop-refresh.js';
import { armorStarFactor, weaponStarFactor } from '../js/early-encounter-balance.js';

const data = await loadLiveData();

test('更新途中の防具は1★差まで等倍。どの部位を更新しても被ダメージが増えない', () => {
  for (let star = 2; star <= 12; star++) {
    const gear = Array.from({ length: star + 1 }, (_, i) => i + 1);
    for (const body of gear) for (const head of gear) for (const arm of gear) {
      const slots = [body,head,arm];
      const original = armorStarFactor(star,...slots);
      if (slots.every(x => x >= star-1)) assert.equal(original,1);
      for (let i = 0; i < 3; i++) {
        const updated = slots.slice();
        updated[i]++;
        assert.ok(armorStarFactor(star,...updated) <= original);
      }
    }
  }
  // 胴が1★、頭が2★不足なら加重平均はちょうど1。胴と頭の重みを区別する。
  assert.equal(armorStarFactor(3,2,1,3),1);
  assert.ok(armorStarFactor(3,1,2,3) > 1);
  assert.equal(weaponStarFactor(2,undefined),1);
  assert.equal(armorStarFactor(2,undefined,undefined,undefined),1);
});

test('通常・強敵・中ボス・ボス・賞金首の編成で旧補正区分を記録しない', () => {
  const game = createNewGame(data,defaultPartySpecs(data));
  for (const role of ['normal','strong','midboss','boss','bounty']) {
    const id = [...data.monsterMaterialDrops.drops.keys()].find(monsterId => dropRefreshRole(data,{monsterId}) === role);
    assert.ok(id,role);
    const foes = [makeEnemy(data,'marsh_frog'),makeEnemy(data,id)];
    assert.equal(dropRefreshRole(data,foes[1]),role);
    for (const e of foes) e.gearGapStar = 2;
    const b = createBattle(data,game,{enemies:foes,seed:11});
    assert.equal(Object.hasOwn(b,'oneStarBand'),false);
    assert.deepEqual(b.enemies.map(e => e.gearGapStar),[2,2]);
  }
});

test('旧セーブの編成区分にかかわらず1★差の攻撃・被弾は同★と一致し、2★差は旧区分に依存しない', () => {
  function exchange(star,band) {
    const game = createNewGame(data,defaultPartySpecs(data));
    game.party.length = 1;
    game.party[0].lv = 30;
    const foe = makeEnemy(data,'job_trial_v2_3',{boss:true,lv:25});
    foe.gearGapStar = star;
    const b = createBattle(data,game,{enemies:[foe],seed:11,firstBattle:true});
    assert.equal(Object.hasOwn(b,'oneStarBand'),false);
    // 能力と行動順を固定して保存済みの戦闘区分だけを差し替える。
    if (band) b.oneStarBand = band;
    b.round = 1;
    b.queue = [{side:'ally',i:0},{side:'enemy',i:0},{side:'ally',i:0}];
    const hits = collectBattleHits(b,()=>{
      nextTurn(data,game,b);
      prepareQuizAction(data,game,b);
      setPending(b,{type:'attack',target:0},{wordId:'test'});
      resolvePending(data,game,b,true);
      nextTurn(data,game,b);
    });
    assert.deepEqual(hits.map(h=>h.target.side),['enemy','ally']);
    return hits.map(h=>h.damage);
  }
  const same = exchange(1);
  const twoBelow = exchange(3);
  assert.ok(twoBelow[0] < same[0] && twoBelow[1] > same[1]);
  for (const band of [undefined,'ordinary','tough','standard']) {
    assert.deepEqual(exchange(2,band),same);
    assert.deepEqual(exchange(3,band),twoBelow);
  }
});
