import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { summarize } from './curve.mjs';

const [destination,...inputs]=process.argv.slice(2);
assert(destination && inputs.length, 'usage: node campaign-report.mjs report-base input.json ...');
const data=await loadLiveData();
const sites=new Map(data.worldRoutes.nodes.map(n=>[n.id,n]));
const groups=new Map();
const med=x=>summarize((x??[]).filter(Number.isFinite))?.median;
const countGear=(weapons,rank)=>weapons?.filter(x=>x?.star>=rank).length;
const first=(x,rank)=>x && ({
  battle:x.battle,questions:x.questions,trips:x.trips,lv:med(x.party.map(m=>m.lv)),
  unspentAp:med(x.party.map(m=>m.ap)),earnedAp:med(x.earnedAp),spentAp:x.spentAp,
  gold:x.gold,pendingGold:x.pendingGold,stock:x.stock,
  onTierWeapon:countGear(x.party.map(m=>m.equipment.weapon),rank),
  weaponEnhance:med(x.party.map(m=>m.equipment.weapon?.enh)),
});
const collection=(x,rank)=>x && ({
  battle:x.battle,questions:x.questions,trips:x.trips,lv:med(x.levels),
  unspentAp:med(x.availableAp),earnedAp:med(x.earnedAp),spentAp:x.spentAp,
  gold:x.gold,pendingGold:x.pendingGold,stock:x.stock,
  onTierWeapon:countGear(x.weapons,rank),weaponEnhance:med(x.weapons?.map(w=>w?.enh))
});
const boss=(x,rank)=>x && ({
  battle:x.battle,questions:x.questionsBefore,trips:x.trip,lv:med(x.levels),
  unspentAp:med(x.ap),earnedAp:med(x.earnedAp),spentAp:x.spentAp,
  gold:x.gold,pendingGold:x.pendingGold,stock:x.stock,
  onTierWeapon:countGear(x.loadout?.map(m=>m.equipment?.weapon)??x.weapons,rank),
  weaponEnhance:med(x.loadout?.map(m=>m.equipment?.weapon?.enh)??x.weapons?.map(w=>w?.enh))
});
for(const path of inputs){
  const r=JSON.parse(readFileSync(path,'utf8'));
  for(const [policy,c] of Object.entries(r.results)){
    const bucket=groups.get(policy)??new Map();
    for(const [i,run] of c.runs.entries()){
      const seed=r.seedStart+i;
      assert.ok(!bucket.has(seed), 'duplicate seed '+policy+'/'+seed);
      bucket.set(seed, {seed,run,limit:r.limit});
    }
    groups.set(policy,bucket);
  }
}
const percentile=x=>summarize(x.filter(Number.isFinite));
const metrics=x=>Object.fromEntries(['battle','questions','trips','lv','earnedAp','unspentAp','spentAp','gold','pendingGold','onTierWeapon','weaponEnhance'].map(k=>[k,percentile(x.map(y=>y[k]))]));
const summarizeShots=xs=>{
  const valid=xs.filter(Boolean);
  return {observed:valid.length, total:xs.length, metrics:metrics(valid),
    stock:Object.fromEntries([...new Set(valid.flatMap(x=>Object.keys(x.stock??{})))].sort()
      .map(k=>[k,percentile(valid.map(x=>x.stock?.[k]))]))};
};
const cfg={};
for(const [policy,bucket] of groups){
  const runs=[...bucket.values()];
  const totals=k=>percentile(runs.map(x=>x.run[k]));
  const summary={n:runs.length,seeds:runs.map(x=>x.seed),limits:[...new Set(runs.map(x=>x.limit))],
    fights:totals('battles'),questions:totals('asked'),wipes:totals('wipes'),retreats:totals('retreats'),
    quizCorrect:percentile(runs.map(x=>x.run.asked?x.run.correct/x.run.asked:null)),
    finalUnspent:percentile(runs.map(x=>med(x.run.final?.ap))),
    finalApSpent:percentile(runs.map(x=>x.run.policy?.apSpent)),
    finalApEarned:percentile(runs.map(x=>med(x.run.growth?.earnedAp))),
    brewed:percentile(runs.map(x=>x.run.policy?.brewed)), stars:{}};
  for(let star=1;star<=7;star++){
    const vals=runs.map(({run})=>{
      const events=(run.publicAudit?.bosses??[]).filter(e=>sites.get(e.site)?.rank===star && sites.get(e.site)?.bossId===e.id);
      return {entry:first(run.firstByStar?.[star],star),next:first(run.firstByStar?.[star+1],star+1),
        c25:collection(run.growth?.catalog?.[star]?.milestones?.[25],star),
        c50:collection(run.growth?.catalog?.[star]?.milestones?.[50],star),
        c75:collection(run.growth?.catalog?.[star]?.milestones?.[75],star),
        c100:collection(run.growth?.catalog?.[star]?.milestones?.[100],star),
        bossEntry:boss(events[0],star),bossWin:boss(events.find(e=>e.outcome==='win'),star),
        count:run.growth?.catalog?.[star]?.completed, catalogTotal:run.growth?.catalog?.[star]?.total};
    });
    summary.stars[star]={...Object.fromEntries(['entry','c25','c50','c75','c100','bossEntry','bossWin','next'].map(k=>[k,summarizeShots(vals.map(v=>v[k]))])),
      finishedIds:percentile(vals.map(v=>v.count)), catalogTotal:percentile(vals.map(v=>v.catalogTotal))};
  }
  cfg[policy]=summary;
}
if(process.env.GROWTH_EXPECT_SEEDS){
  const count=Number(process.env.GROWTH_EXPECT_SEEDS);
  assert.deepEqual(Object.keys(cfg).sort(),['beginner','expert','standard']);
  for(const [policy,x] of Object.entries(cfg)){
    assert.equal(x.n,count,policy);
    assert.deepEqual([...x.seeds].sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i+1));
    assert.deepEqual(x.limits,[Number(process.env.GROWTH_EXPECT_LIMIT??300)]);
  }
}
writeFileSync(destination+'.json',JSON.stringify(cfg,null,2)+'\n');
const fmt=x=>x==null?'—':Number.isInteger(x)?String(x):x.toFixed(1);
const format=m=>!m.observed?'—':`${m.observed}/${m.total}｜${fmt(m.metrics.lv?.median)}｜${fmt(m.metrics.battle?.median)}`;
let md='# 自然進行：公開ルールによる到達台帳\n\n'
  +'各セルは到達系列数／全系列数｜Lv中央値｜戦闘番号中央値。空欄は打ち切りを含む未観測で、0戦・0%の意味ではない。'
  +' 図鑑の％はその★の対象IDのうち5討伐で全開示したIDの比率。討伐は別★と共有。数値は場面直前（図鑑は達成直後）、攻略時は最初に勝利した戦闘の開始状態。'
  +' AP/G/素材/装備とP10・P50・P90は同名JSONに収録。\n';
for(const [name,o] of Object.entries(cfg)){
 md+=`\n## ${name}（${o.n}系列、上限${o.limits.join('/')}戦）\n\n`
   +`質問中央値 ${fmt(o.questions?.median)}、全滅中央値 ${fmt(o.wipes?.median)}、最終未使用AP中央値/人 ${fmt(o.finalUnspent?.median)}、総消費AP中央値/組 ${fmt(o.finalApSpent?.median)}。\n\n`
   +'| ★ | 初入場 | 図鑑25% | 50% | 75% | 100% | ボス初到達 | 初勝利 | 次★ |\n|---:|---|---|---|---|---|---|---|---|\n';
 for(const [star,s] of Object.entries(o.stars))md+='| '+[star,...['entry','c25','c50','c75','c100','bossEntry','bossWin','next'].map(k=>format(s[k]))].join(' | ')+' |\n';
}
writeFileSync(destination+'.md',md);
