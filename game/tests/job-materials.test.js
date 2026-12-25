import {grantFixtureArenaJobs} from '../verification/job-arena/fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { JOB_ARENA_TIERS } from '../js/arena-jobs.js';
import { jobMaterials } from '../js/job-materials.js';
import { changeJobAndRecommend, changeJob, jobChangeFee } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const base = createNewGame(data, defaultPartySpecs(data));
base.gold = 10000;
for (const tier of JOB_ARENA_TIERS) grantFixtureArenaJobs(data, base, tier.id);
const fresh = () => structuredClone(base);

test('全42職の階級・素材・2系統を照合し、どちらを選んでも初回だけ徴収する', () => {
  let jobs = 0;
  for (const {rank, jobs: ids} of JOB_ARENA_TIERS) for (const id of ids) {
    jobs++;
    const quote = jobMaterials(data, base, base.party[0], id);
    const count = [2,3,4,4,5][rank-1];
    const essenceCount = rank <= 2 ? 1 : 2;
    assert.equal(quote.mana[0].id, 'mana_star_' + rank);
    assert.equal(quote.mana[0].need, count);
    assert.equal(quote.essences.length, 2);
    assert.notEqual(quote.essences[0].id, quote.essences[1].id);
    for (const essence of quote.essences) {
      assert.equal(essence.need, essenceCount);
      assert.equal(data.essenceDefs.get(essence.id).essenceStage, Math.ceil(rank/2));
      const g = fresh(), start = g.party[0].job;
      g.storage.materials = {['mana_star_' + rank]:count, [essence.id]:essenceCount};
      assert.equal(changeJobAndRecommend(data,g,0,id), 500);
      assert.deepEqual(g.storage.materials, {});
      assert.equal(g.gold, 9500);
      assert.equal(jobChangeFee(data,g.party[1],id), 500);
      assert.throws(() => changeJobAndRecommend(data,g,1,id), /魔素/);
      assert.equal(changeJobAndRecommend(data,g,0,start), 0);
      assert.equal(changeJobAndRecommend(data,g,0,id), 0);
      assert.equal(g.gold, 9500);
    }
  }
  assert.equal(jobs, 42);
});

test('同じ伝説職でも6人それぞれが初回分を支払い、残高ゼロで元の職と往復できる', () => {
  const g = fresh();
  const startingJobs = g.party.map(m => m.job);
  g.gold = 3000;
  g.storage.materials = {mana_star_5:30, essence_v2_light_3:12};
  for (let i = 0; i < 6; i++) {
    assert.equal(changeJobAndRecommend(data,g,i,'hero'), 500);
    assert.equal(g.gold, 500 * (5-i));
    assert.equal(g.storage.materials.mana_star_5 ?? 0, 5 * (5-i));
    assert.equal(g.storage.materials.essence_v2_light_3 ?? 0, 2 * (5-i));
  }
  normalizeGame(data,g);
  for (let i = 0; i < 6; i++) {
    assert.equal(changeJobAndRecommend(data,g,i,startingJobs[i]), 0);
    assert.equal(changeJobAndRecommend(data,g,i,'hero'), 0);
  }
  assert.deepEqual(g.storage.materials, {});
  assert.equal(g.gold, 0);
});

test('闘技場の未解放職は費用がそろっていても選べない', () => {
  const g = createNewGame(data, defaultPartySpecs(data));
  g.gold = 500;
  g.storage.materials = {mana_star_1:2, essence_v2_light_1:1};
  const before = structuredClone(g);
  assert.throws(() => changeJobAndRecommend(data,g,0,'paladin'), /まだ選べない/);
  assert.deepEqual(g,before);
});

test('基本職は初回500Gのみ。セーブの既得職も再転職無料', () => {
  const g = fresh();
  for (const j of data.jobs.filter(j => j.tier === 'base')) {
    assert.equal(jobMaterials(data,g,g.party[0],j.id), null);
  }
  assert.equal(changeJobAndRecommend(data,g,0,'knight'),500);
  g.party[0].visitedJobs.push('hero');
  g.gold = 0;
  normalizeGame(data,g);
  assert.equal(changeJobAndRecommend(data,g,0,'hero'),0);
});

test('同等級の多い方を優先し、選択した上位素材だけ代用する。自動昇格なし', () => {
  const g = fresh();
  g.storage.materials = {mana_star_1:2, mana_star_2:4, essence_v2_light_1:1, essence_v2_life_1:3, essence_v2_light_2:5};
  const q = jobMaterials(data,g,g.party[0],'paladin');
  assert.deepEqual(q.selected.map(x => x.id), ['mana_star_1','essence_v2_life_1']);
  changeJobAndRecommend(data,g,0,'paladin',{manaId:'mana_star_2',essenceId:'essence_v2_light_2'});
  assert.deepEqual(g.storage.materials,{mana_star_1:2,mana_star_2:2,essence_v2_light_1:1,essence_v2_life_1:3,essence_v2_light_2:4});
  delete g.storage.materials.mana_star_1;
  assert.throws(() => changeJobAndRecommend(data,g,1,'paladin'),/足りません/);
});

test('下位・別系統・在庫不足・所持金不足では転職履歴・装備・支払いを変更しない', () => {
  const g = fresh();
  g.storage.materials = {mana_star_4:20,mana_star_5:5,essence_v2_light_2:9,essence_v2_light_3:2,essence_v2_dark_3:9};
  function reject(choice) {
    const before = structuredClone(g);
    assert.throws(() => changeJobAndRecommend(data,g,0,'hero',choice), /素材|足りません/);
    assert.deepEqual(g,before);
    assert.throws(() => changeJob(data,g,0,'hero',{materials:choice}), /素材|足りません/);
    assert.deepEqual(g,before);
  }
  reject({manaId:'mana_star_4'});
  reject({essenceId:'essence_v2_light_2'});
  reject({essenceId:'essence_v2_dark_3'});
  g.gold = 499;
  reject();
  g.gold = 500;
  g.storage.materials.mana_star_4 = 4;
  g.storage.materials.mana_star_5 = 4;
  reject();
  g.storage.materials.mana_star_5 = 5;
  g.storage.materials.essence_v2_light_3 = 1;
  g.storage.materials.essence_v2_thunder_3 = 1;
  reject();
  delete g.storage.materials.essence_v2_light_3;
  reject({essenceId:'essence_v2_light_3'});
});

test('保存失敗で支払いと転職が取り消され、保存成功時だけ再読込後も維持される', () => {
  const storage = new MemoryStorage(), session = new GameSession({storage});
  const g = fresh();
  g.storage.materials = {mana_star_1:2,essence_v2_light_1:1};
  session.startNew(g);
  const before = structuredClone(session.game);
  const pay = () => session.transactTown(game => changeJobAndRecommend(data,game,0,'paladin'));
  storage.setItem = () => { throw Error('quota fixture'); };
  assert.throws(pay, /保存/);
  assert.deepEqual(session.game,before);
  delete storage.setItem;
  pay();
  const saved = new GameSession({storage}).game;
  assert.deepEqual(saved.storage.materials,{});
  assert.equal(saved.party[0].job,'paladin');
  assert.equal(saved.gold,9500);
});

test('初回転職は下級を合算して同級を補い、内訳変更・上位の自動消費を防ぐ', () => {
  const g = fresh();
  g.storage.materials = {mana_star_3:6, mana_star_4:4, mana_star_5:5, mana_star_6:9, essence_v2_light_3:2};
  const q = jobMaterials(data,g,g.party[0],'hero');
  assert.ok(q.ready);
  assert.deepEqual(q.manaPayment,{mana_star_3:5,mana_star_4:4,mana_star_5:4});
  const choice = {expectedManaPayment:q.manaPayment};
  g.storage.materials.mana_star_3 = 4;
  const before = structuredClone(g);
  assert.throws(() => changeJobAndRecommend(data,g,0,'hero',choice),/消費内容/);
  assert.deepEqual(g,before);
  g.storage.materials.mana_star_3 = 6;
  changeJobAndRecommend(data,g,0,'hero',choice);
  assert.deepEqual(g.storage.materials,{mana_star_3:1,mana_star_5:1,mana_star_6:9});
  g.storage.materials.essence_v2_light_3 = 2;
  assert.throws(() => changeJobAndRecommend(data,g,1,'hero'),/足りません/);
});
