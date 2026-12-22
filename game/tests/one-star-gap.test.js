import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, collectBattleHits, nextTurn, prepareQuizAction, setPending, resolvePending } from '../js/battle.js';
import { armorStarFactor, weaponStarFactor, oneStarBand } from '../js/early-encounter-balance.js';

const data = await loadLiveData();
const bands = [
  ['ordinary', .55, 2.20],
  ['tough', .90, 1.09],
  ['standard', .96, 1.05],
];

test('戦闘開始時の強敵・中ボス・賞金首・ボスを優先し、並び順に依存しない', () => {
  assert.equal(oneStarBand(['normal','normal']), 'ordinary');
  for (const role of ['strong','midboss']) {
    assert.equal(oneStarBand([role,'normal']), 'tough');
    assert.equal(oneStarBand(['normal',role]), 'tough');
  }
  for (const role of ['bounty','boss']) {
    assert.equal(oneStarBand([role,'normal','strong']), 'standard');
    assert.equal(oneStarBand(['midboss','normal',role]), 'standard');
  }
});

test('同★以上と2★以上不足の端点を維持し、全防具の更新で補正が悪化しない', () => {
  for (const [band,w,a] of bands) {
    for (let star=2; star<=12; star++) {
      const expectedWeapon = star > 7 ? .96 : w;
      const expectedArmor = star > 7 ? 1.05 : band === 'ordinary' ? [2.2,1.95,1.4,1.5,2.2,1.7][star-2] : a;
      const gear = [star-2,star-1,star,star+1];
      assert.deepEqual(gear.map(x=>weaponStarFactor(star,x,band)), [.02,expectedWeapon,1,1]);
      assert.deepEqual(gear.map(x=>armorStarFactor(star,x,x,x,band)), [4.5,expectedArmor,1,1]);
      for (const body of gear) for (const head of gear) for (const arm of gear) {
        const slots = [body,head,arm];
        const original = armorStarFactor(star,...slots,band);
        for (let i=0;i<3;i++) {
          const updated = slots.slice();
          updated[i]++;
          assert.ok(armorStarFactor(star,...updated,band) <= original);
        }
      }
    }
    const starThree = band === 'ordinary' ? 1.95 : a;
    assert.equal(armorStarFactor(3,2,3,3,band), starThree ** .6);
    assert.equal(armorStarFactor(3,3,2,2,band), starThree ** .4);
    assert.equal(weaponStarFactor(2,undefined,band), w);
    assert.equal(armorStarFactor(2,undefined,undefined,undefined,band), a);
    assert.equal(weaponStarFactor(1,1,band), 1);
    assert.equal(armorStarFactor(1,1,1,1,band), 1);
  }
});

test('取り巻きを残して主敵を倒した後も戦闘の保存・復元で区分が変わらない', () => {
  const game = createNewGame(data,defaultPartySpecs(data));
  const foes = [makeEnemy(data,'marsh_frog'),makeEnemy(data,'map2_catacombs_verm')];
  for (const e of foes) e.gearGapStar = 2;
  const b = createBattle(data,game,{enemies:foes,seed:11});
  assert.equal(b.oneStarBand,'tough');
  b.enemies[1].hp = 0;
  const restored = JSON.parse(JSON.stringify(b));
  assert.equal(restored.oneStarBand,'tough');
  assert.equal(weaponStarFactor(2,1,restored.oneStarBand),.90);
});

test('実際の武器攻撃と被弾に1★補正を一度だけ適用し、旧戦闘の係数は維持する', () => {
  function exchange(star,band) {
    const game = createNewGame(data,defaultPartySpecs(data));
    game.party.length = 1;
    game.party[0].lv = 30;
    const foe = makeEnemy(data,'job_trial_v2_3',{boss:true,lv:25});
    foe.gearGapStar = star;
    const b = createBattle(data,game,{enemies:[foe],seed:11,firstBattle:true});
    if (star === 2) assert.equal(b.oneStarBand,'standard');
    // 能力と行動順を固定して保存済みの戦闘区分だけを差し替える。
    if (band) b.oneStarBand = band;
    else delete b.oneStarBand;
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
  const [outgoing,incoming] = exchange(1);
  assert.ok(outgoing > 100 && incoming > 100);
  for (const [band,w,a] of [...bands,[undefined,.96,1.05]]) {
    const [dealt,taken] = exchange(2,band);
    assert.ok(Math.abs(dealt-outgoing*w) <= 1);
    assert.ok(Math.abs(taken-incoming*a) <= (1+a)/2);
  }
});
