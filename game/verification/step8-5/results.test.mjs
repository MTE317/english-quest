// Verification artifacts themselves must not imply completion from a partial run.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {validateCases} from '../step8-natural/summarize.mjs';
const cases=[['1-standard',1,'standard'],['.9-standard',.9,'standard'],['.8-standard',.8,'standard'],['1-none',1,'none']];
const gz=async file=>gunzipSync(await readFile(new URL('./results/'+file,import.meta.url))).toString('utf8');
const json=async file=>JSON.parse(await gz(file));
const rows=async file=>(await gz(file)).trim().split('\n').map(JSON.parse);
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const town=cp=>JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']);
test('all four complete natural campaigns carry resources, correct counts and actual town saves',async()=>{
  const report=await json('summary.json.gz');
  assert.equal(report.cases.length,4);
  assert.equal(report.stages.length,48);
  for(const [id,accuracy,incenseMode] of cases){
    const fileId=id.startsWith('.')?'0'+id:id;
    const all=validateCases(await rows(fileId+'.jsonl.gz'),{accuracy,incenseMode});
    assert.equal(all.length,12);
    for(const r of all){assert(r.bossDone);assert(r.endLevel>=r.star*10);}
    const start=await json(fileId+'-star2.state.gz'),end=await json(fileId+'-star12.state.gz');
    for(const [cp,next,level] of [[start,3,20],[end,13,120]]){
      const t=town(cp),r=all[next-2];assert.equal(cp.star,next);assert.equal(cp.row,null);assert.equal(t.run,null);
      assert.equal(Math.min(...t.game.party.map(m=>m.lv)),level);
      assert.equal(cp.totalQuestions,r.totalQuestions);assert.equal(cp.totalCorrect,r.totalCorrect);
      assert.equal(t.game.gold,r.end.gold);
    }
    const c=report.cases.find(x=>x.id===id);assert.equal(c.current.completed,12);
    assert.equal(c.current.questions,sum(all,r=>r.questions));assert.equal(c.current.wipes,sum(all,r=>r.wipes));
    assert.equal(c.current.end.gold,all.at(-1).end.gold);assert.equal(c.boundaries.length,11);
    for(const b of c.boundaries){const r=all[b.star-1];assert.equal(b.totalQuestions,r.totalQuestions);assert.equal(b.gold,r.end.gold);}
    if(incenseMode==='none'){assert.equal(c.current.spend.alchemy,0);assert.deepEqual(c.current.incense,{});}
  }
});
test('isolating AI decisions and budget retains the complete independent observations',async()=>{
  const d=await json('diagnostics.json.gz');
  assert.equal(d.noIncense.length,5);
  for(const r of d.noIncense){assert.equal(r.completed,2);assert.equal(r.questions,sum(d.raw[r.file],x=>x.questions));assert.equal(r.wipes,sum(d.raw[r.file],x=>x.wipes));}
  const [control,defaultEquip,both]=d.noIncense;
  assert.deepEqual([control.questions,control.wipes,control.gold],[1922,7,36735]);
  assert.deepEqual([defaultEquip.questions,defaultEquip.wipes,defaultEquip.gold],[1922,7,36735]);
  assert.deepEqual([both.questions,both.wipes,both.gold],[1773,3,75865]);
  assert.deepEqual(d.lifePurchase.map(x=>[x.questions,x.wipes,x.revive100,x.gold]),[[1235,2,26,34970],[1240,2,9,175285]]);
});
test('late actual-save purchase, AP and arena diagnostics preserve case and actual accuracy',async()=>{
  for(const [id,accuracy] of cases){
    const fileId=id.startsWith('.')?'0'+id:id;
    const arena=await rows(fileId+'-arena.jsonl.gz');
    assert.equal(arena.length,18);
    for(const mode of ['natural','supplies','trained']){
      const subset=arena.filter(r=>r.mode===mode);assert.equal(subset.length,6);assert.equal(new Set(subset.map(r=>r.seed)).size,6);assert(subset.every(r=>r.case===id&&r.accuracy===accuracy&&r.questions>0));
    }
    const [tx]=await json(fileId+'-transactions.json.gz');
    assert.equal(tx.case,id);assert.equal(tx.enchant.weapons.length,6);assert.equal(tx.multiJob.members.length,6);
    for(const obj of [tx.enchant,tx.multiJob])for(const [k,v] of Object.entries(obj.spend)){assert.equal(obj.start[k]-v,obj.end[k]);assert(obj.end[k]>=0);}
    for(const m of tx.multiJob.members){assert(m.apEnd>=0&&m.apEnd<=m.ap0);assert(m.changes.length<=3);}
  }
});
test('fresh target-star recommendation comparisons cover observed town boundaries',async()=>{
  const {stats,all}=await json('gear-check.json.gz');
  assert.equal(stats.checkpoints,44);assert.equal(all.length,44);
  const seen=new Set();
  for(const r of all){
    seen.add(r.case+':'+r.star);assert.equal(r.targetStar,Math.min(12,r.star+1));
    for(const phase of ['before','default','target']){
      assert.equal(r[phase].length,6);assert(r[phase].every(m=>m.attack>0&&m.attack<=1&&m.armor>=1));
    }
  }
  assert.equal(seen.size,44);
  for(const [phase,k] of [['before','weaponGapBefore'],['default','weaponGapDefault'],['target','weaponGapTarget']]){
    assert.equal(stats[k],sum(all,r=>r[phase].filter(m=>m.attack<1).length));
  }
});
test('visible warning guard counterfactual contains two independent six-seed comparisons',async()=>{
  const a=await rows('arena-guard.jsonl.gz');assert.equal(a.length,12);
  for(const [id,accuracy] of [['.9-standard',.9],['1-none',1]]){
    const group=a.filter(r=>r.case===id);assert.equal(group.length,6);
    assert.equal(new Set(group.map(r=>r.seed)).size,6);
    assert(group.every(r=>r.accuracy===accuracy&&r.mode==='supplies'&&r.visibleWarningInputs>=r.warningGuardReplacements));
  }
});
test('late upper-supply policy compares the same real ★10 state without modifying production',async()=>{
  const report=await json('upper-comparison.json.gz');assert.equal(report.length,2);
  for(const r of report){
    const fileId='0'+r.id,start=await json(fileId+'-star10.state.gz'),end=await json(fileId+'-upper-star12.state.gz');
    assert.equal(start.star,11);assert.equal(start.row,null);assert.equal(end.star,13);assert.equal(end.row,null);
    assert.equal(start.totalQuestions,r.source.totalQuestions);assert.equal(town(start).game.gold,r.source.gold);
    assert.equal(end.totalQuestions,start.totalQuestions+r.upper.questions);assert.equal(town(end).game.gold,r.upper.endGold);
    for(const kind of ['main','upper']){assert.equal(r[kind].completed,2);assert.equal(r.raw[kind].length,2);assert.equal(r[kind].questions,sum(r.raw[kind],x=>x.questions));}
  }
});
