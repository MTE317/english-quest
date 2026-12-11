import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const fileArgs=process.argv.slice(2);
const byCase=new Map();
const recordKey=r=>[r.star,r.variant,r.kind,r.fixtureProfile,r.enhancement,r.accuracy,r.mode].join('/');
for(const path of fileArgs.length?fileArgs:['/dev/stdin']){
  const source=JSON.parse(readFileSync(path,'utf8')).rows;
  assert.equal(new Set(source.map(recordKey)).size,source.length,'duplicate case within '+path);
  for(const r of source)byCase.set(recordKey(r),r); // an explicit later rerun replaces the same exact case.
}
const rows=[...byCase.values()];
const key=r=>[r.star,r.variant,r.kind,r.fixtureProfile,r.enhancement,r.accuracy].join('/');
assert.equal(new Set(rows.map(r=>key(r)+'/'+r.mode)).size,rows.length,'duplicate scenario');
const anchors=new Map(rows.filter(r=>r.mode==='A').map(r=>[key(r),r]));
const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const columns=['star','site','floor','encounter','variant','case','stage','rank','enhance','accuracy','n','wins','timeouts','win_gain_vs_A','win_loss_vs_A','rounds','questions','damage','damageTaken','healed','spentMp',
  'remainingMp','ko','enemyActions','enemySpecialActions','weakHits','trimCount','unavailableCount','outcomes'];
console.log(columns.join(','));
for(const r of rows.sort((a,b)=>a.star-b.star||a.variant.localeCompare(b.variant)||a.kind.localeCompare(b.kind)||a.fixtureProfile-b.fixtureProfile||a.mode.localeCompare(b.mode))){
  const a=anchors.get(key(r));
  assert(a&&JSON.stringify(a.opponents)===JSON.stringify(r.opponents), 'unpaired encounter');
  const outcomes=[...r.outcomes].map((x,i)=>[x,a.outcomes[i]]);
  const m=r.metrics;
  const csv=[r.star,r.site,r.floor,r.kind,r.variant,r.mode,r.stage,r.rank,r.enhancement,r.accuracy,r.n,m.wins,m.timeouts,
    outcomes.filter(([x,y])=>x==='W'&&y!=='W').length,outcomes.filter(([x,y])=>x!=='W'&&y==='W').length,
    m.round,m.count,m.damage,m.hpDamage,m.healed,m.spent,m.remainingMp,m.ko,m.enemyActions,m.abilityHits,m.weakHits,
    r.trims.length,r.unavailable.length,r.outcomes];
  console.log(csv.map(quote).join(','));
}
