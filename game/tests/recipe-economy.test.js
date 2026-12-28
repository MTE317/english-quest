import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { brew, canBrew, canCraft, craft } from '../verification/legacy-adventure-v3/workshop.js';
import { parseAmounts } from '../js/csv.js';
import { realGameData, seededRng } from './helpers.js';
import { loadData } from '../../sim/balance.mjs';
import { auditRecipes } from '../verification/recipe-economy/audit.mjs';

const data = realGameData({ world: 'map2' });
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const normalII = data.alchemyRecipes.filter(r => /^(buff|resist|sres)_/.test(r.result) && /_2$/.test(r.result) && !r.id.endsWith('_batch'));

test('既存II薬・香は対応する段階2エッセンス2個。Iの完成数とIII・IVの希少条件は維持', () => {
  assert.equal(normalII.length, 18);
  for (const recipe of normalII) {
    assert.match(recipe.materials, /^essence_\w+_2:2$/);
    assert.equal(Number(recipe.qty), recipe.result.startsWith('buff_') ? 2 : 3);
  }
  const recipe = id => data.alchemyRecipes.find(r => r.id === id);
  for (const [id, qty] of [['rc_buff_str_1',2],['rc_life_tonic',2],['rc_resist_fire_1',3],['rc_sres_dot_1',3]]) {
    assert.match(recipe(id).materials, /^essence_\w+_1:1$/);
    assert.equal(Number(recipe(id).qty),qty);
  }
  assert.match(recipe('rc_buff_str_3').materials,/★7以上のまれな素材/);
  assert.match(recipe('rc_buff_str_4').materials,/★10以上のボス素材/);
  assert.match(recipe('rc_incense_grand_batch').materials,/★10以上のまれな素材/);
});

test('IIの通常・まとめ調合は10個上限・所持G・素材段階を同じ実行判定で検査', () => {
  const cases = ['rc_buff_str_2','rc_resist_fire_2','rc_sres_dot_2','rc_buff_str_2_batch'];
  for (const id of cases) {
    const recipe = data.alchemyRecipes.find(r => r.id === id);
    const batch = id.endsWith('_batch');
    const [{id:essence,count}] = parseAmounts(recipe.materials);
    const game = fresh(), target = recipe.result, limit = Number(recipe.workshop_rank);
    const qty = Number(recipe.qty), price = Number(recipe.gold);
    assert.equal(count, batch ? 4 : 2);
    game.facilities.workshop = 11;
    game.facilities.alchemy = limit - 1;
    game.gold = price;
    game.items[target] = 10 - qty;
    game.storage.materials = { [essence]:count, [essence.replace(/_2$/,'_1')]:10, stone_giant_rare:3 };
    const failure = (error) => {
      const saved = structuredClone(game);
      assert.ok(!canBrew(data, game, recipe), id);
      assert.throws(() => brew(data, game, recipe), error);
      assert.deepEqual(game, saved, id);
    };
    assert.ok(canBrew(data, game, recipe), id);
    game.items[target]++;
    failure(/10個/);
    game.items[target]--;
    game.gold--;
    failure(/お金/);
    game.gold++;
    game.storage.materials[essence]--;
    failure(/素材/);
    game.storage.materials[essence]++;
    assert.ok(canBrew(data, game, recipe), id);
    brew(data, game, recipe);
    assert.equal(game.gold,0);
    assert.equal(game.items[target],10);
    assert.equal(game.storage.materials[essence],undefined);
    assert.equal(game.storage.materials[essence.replace(/_2$/,'_1')],10);
    assert.equal(game.storage.materials.stone_giant_rare,3);
  }
  const str = data.alchemyRecipes.find(r => r.id === 'rc_buff_str_2');
  const batch = data.alchemyRecipes.find(r => r.id === 'rc_buff_str_2_batch');
  assert.equal(Number(batch.qty), 2*Number(str.qty)+1);
  assert.ok(Number(batch.gold)<2*Number(str.gold));
});

test('既存の低★特色装備は専用レア1個と対応エッセンス1個。旧ボス例外はそのまま', () => {
  const ordinary = data.recipes.filter(r => r.slot !== 'shield' && data.equipment.get(r.id).star <= 3 &&
    !parseAmounts(r.materials).some(({id}) => data.materials.get(id)?.kind === 'boss'));
  assert.equal(ordinary.length,85);
  for (const r of ordinary) {
    const needs=parseAmounts(r.materials);
    assert.equal(needs.length,2,r.id);
    assert.ok(needs.every(req => req.count===1),r.id);
    const [rare,essence]=needs;
    assert.ok(['rare','season_rare'].includes(data.materials.get(rare.id).kind),r.id);
    assert.equal(data.essenceDefs.get(essence.id).essenceStage,1,r.id);
  }
  const special = id => data.recipes.find(r => r.id === id);
  assert.equal(special('cr2_greatsword_boss').materials,'stone_giant_rare:1|stone_giant_mat:2|essence_earth_1:1');
  assert.equal(special('cr3_charm_boss').materials,'storm_eagle_rare:1|storm_eagle_mat:2');
  const game = fresh();
  const def = data.equipment.get('cr1_dagger');
  game.gold = Number(special(def.id).gold);
  game.storage.materials={poison_cap_rare:1,essence_life_1:1};
  assert.ok(canCraft(data,game,def));
  craft(data,game,def,seededRng(61));
  assert.equal(game.gold,0);
  assert.deepEqual(game.storage.materials,{});
  assert.equal(game.storage.gear.at(-1).id,def.id);
  assert.equal(game.storage.gear.at(-1).rarity,'unique');
});


test('MAP3で通常II全18件とまとめIIに通年・通常討伐の供給源がある。III・IVの供給は未整備',()=>{
  const {rows,summary}=auditRecipes(loadData({worldLayout:'map3'}));
  assert.equal(summary.dungeons.length,27);
  assert.ok(summary.dungeons.includes('23'));
  const ii=rows.filter(r=>r.kind==='alchemy'&&(/^rc_(buff|resist|sres)_.+_2$/.test(r.id)||r.id==='rc_buff_str_2_batch'));
  assert.equal(ii.length,19);
  for(const recipe of ii){
    assert.deepEqual(recipe.noSource,[],recipe.id);
    for(const need of recipe.needs) {
      assert.ok(need.sources.some(s=>s.role==='normal'&&s.season==='all'&&!s.optional&&
        Number(s.node)>=19&&Number(s.node)<=26),recipe.id);
    }
  }
  const deferred=rows.filter(r=>r.kind==='alchemy'&&/^rc_buff_.+_[34]$/.test(r.id));
  assert.equal(deferred.length,12);
  assert.ok(deferred.every(r=>r.noSource.length>0));
});


test('MAP4の製作品4件は予定したボスから取れ、基礎I・通常とまとめIIの入手先を狭めない',()=>{
  const {rows,summary}=auditRecipes(loadData({worldLayout:'map4'}));
  assert.equal(summary.dungeons.length,36);
  assert.ok(summary.dungeons.includes('32'));
  const map4=rows.filter(r=>r.id.startsWith('cr_map4_'));
  assert.equal(map4.length,4);
  for(const recipe of map4) {
    assert.deepEqual(recipe.noSource,[],recipe.id);
    const [boss,essence]=recipe.needs;
    assert.ok(boss.sources.every(s=>s.role==='boss'),recipe.id);
    assert.ok(essence.sources.some(s=>s.role==='normal'&&s.season==='all'&&!s.optional),recipe.id);
    assert.equal(Boolean(boss.sources.every(s=>s.optional)),recipe.id==='cr_map4_primordial_mail',recipe.id);
  }
  // この試算は旧ドロップで草案当時の調合を検証する。羽の調合は現行データの読込テストで検証する。
  const commonAlchemy=rows.filter(r=>r.kind==='alchemy'&&r.id!=='rc_return_feather'&&(
    [1,2,3,5].includes(r.lockedUntil.level)||/^rc_(buff|resist|sres)_.+_2$/.test(r.id)||r.id==='rc_buff_str_2_batch'));
  assert.equal(commonAlchemy.length,57);
  for(const recipe of commonAlchemy) {
    assert.deepEqual(recipe.noSource,[],recipe.id);
    assert.deepEqual(recipe.seasonalOrOptional,[],recipe.id);
  }
  const high=rows.filter(r=>r.kind==='alchemy'&&[7,9,10,11].includes(r.lockedUntil.level));
  assert.equal(high.length,26);
  assert.ok(high.every(r=>r.noSource.length>0));
});


test('MAP5の新製作品4件は予定のボスが供給し、42→44を43や任意45で迂回できない',()=>{
  const final=loadData({worldLayout:'map5'});
  const {rows,summary}=auditRecipes(final);
  assert.equal(summary.dungeons.length,45);
  const nodes=new Map(final.worldRoutes.nodes.map(n=>[n.key,n]));
  const sourcesTo=key=>[...nodes.values()].filter(n=>n.exits.some(e=>e.to===key)).map(n=>n.key);
  assert.deepEqual(sourcesTo('44'),['42']);
  assert.deepEqual(sourcesTo('45'),['43']);
  assert.ok(Object.values(nodes.get('42').fixedBattles).some(encounter=>encounter.boss==='map5_tower_arkon'));
  assert.ok(nodes.get('45').exits.every(e=>!e.to));
  const map5=rows.filter(r=>r.id.startsWith('cr_map5_'));
  assert.equal(map5.length,4);
  for(const recipe of map5) {
    assert.deepEqual(recipe.noSource,[],recipe.id);
    assert.ok(recipe.needs[0].sources.every(source=>source.role==='boss'),recipe.id);
    if(recipe.id==='cr_map5_nullcloak') {
      assert.ok(recipe.needs[0].sources.every(source=>source.node==='45'&&source.optional));
    } else {
      assert.deepEqual(recipe.seasonalOrOptional,[],recipe.id);
      assert.ok(recipe.needs[1].sources.some(source=>source.role==='normal'&&source.season==='all'&&!source.optional&&
        Number(source.node)<=41),recipe.id);
    }
  }
  // 同名の素材や報酬だけでなく、通常ルート外の45を一切使わずに基礎の準備ができることを確認。
  const dependable=rows.filter(r=>r.kind==='alchemy'&&r.id!=='rc_return_feather'&&(
    [1,2,3,5].includes(r.lockedUntil.level)||/^rc_(buff|resist|sres)_.+_2$/.test(r.id)||r.id==='rc_buff_str_2_batch'));
  assert.equal(dependable.length,57);
  for(const recipe of dependable) {
    assert.deepEqual(recipe.noSource,[],recipe.id);
    assert.deepEqual(recipe.seasonalOrOptional,[],recipe.id);
  }
});
