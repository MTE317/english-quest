import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {diff,add,sum,mandatorySlots} from '../verification/economy-repeat/model.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const defaultEnv={...process.env,ROUTE:'single',BOUNTY:'skip',SNAPSHOT_ANALYSIS:'1',SITE:'map1_grassland',TRIALS:'1',MODES:'none,loot-search',CHECKPOINTS:'1,2',SEED:'41411'};
delete defaultEnv.BASELINE_SHA;
const run=(override={})=>execFileSync(process.execPath,['game/verification/economy-repeat/run.mjs','1'],{
  cwd:root,env:{...defaultEnv,...override},encoding:'utf8',timeout:120000,
}).trim().split('\n').map(JSON.parse);

test('台帳の素材増減とゼロ残高・装備枠算定',()=>{
  const ledger=add({stone:2},diff({stone:2,gem:1},{stone:3}));
  assert.deepEqual(ledger,{stone:3,gem:-1});
  assert.equal(sum(ledger),2);assert.equal(mandatorySlots.length,7);
});
test('実遠征の条件付き連続精算は同seed再現・初回報酬1回・未購入効果を無料配布しない',()=>{
  const rows=run(),repeat=run();assert.deepEqual(rows,repeat);assert.equal(rows.length,4);
  for(const r of rows){
    assert.equal(r.kind,'conditional-repeat');assert.match(r.baselineSHA,/^[a-f0-9]{40}$/);
    assert.equal(r.materialsEarnedCount-r.materialsSpentCount,r.materialsBalanceCount);
    assert.equal(r.gold-r.initialGold,r.netGold);assert.equal(r.grossEarnedGold-r.departureGold,r.netGold);
    assert.equal(r.coverage.mandatoryCount,42);assert(r.coverage.rate<=1);
    assert.equal(r.gearDistribution.count,sum(r.gearDistribution.stars));
    assert.equal(r.gearDistribution.count,sum(r.gearDistribution.qualities));
    assert.equal(r.skills.length,6);assert(r.craft.minted>=0);
  }
  const none=rows.filter(r=>r.mode==='none'),loot=rows.filter(r=>r.mode==='loot-search');
  assert(none[1].experience>=none[0].experience);
  assert(none[1].gearDistribution.count>=none[0].gearDistribution.count);
  assert.equal(loot[0].lootSearchUses,0);assert.equal(loot[0].lootSearchUnavailable,1);
  assert.deepEqual(loot[0].gearDistribution,none[0].gearDistribution);
  assert.deepEqual(loot[0].materialsBalance,none[0].materialsBalance);
});

test('★別ローテーションは同一町の資源を引き継ぎ初回踏破を地点別に数える',()=>{
  const rows=run({SITE:'',ROUTE:'rotate',MODES:'none',CHECKPOINTS:'2'});
  assert.equal(rows.length,1);const [r]=rows;assert.equal(r.routeMode,'rotate');
  assert.equal(Object.keys(r.siteVisits).length,2);assert.equal(sum(r.siteVisits),2);
  assert.equal(r.baselineSHA,r.checkoutSHA);assert.match(r.engineTrees['game/js'],/^[a-f0-9]{40}$/);
  assert.match(r.runnerSHA,/^[a-f0-9]{64}$/);assert.equal(r.materialsEarnedCount,r.materialsBalanceCount);
});
