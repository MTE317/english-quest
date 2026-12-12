import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [primary, qigong, command='summary']=process.argv.slice(2);
const load=file=>JSON.parse(readFileSync(file,'utf8'));
const data=load(primary), q=load(qigong);
const round=x=>+x.toFixed(2);
const num=['battleCount','wins','rounds','questions','correct','normalAttacks','skillCommands','damage','taken','healed',
  'spentMP','enemyActions','weakHits','windArrowDamage','windArrowCommands','mappedCommands','blocked','mpStart','mpEnd'];
const modes=[...new Set(data.rows.map(x=>x.mode))];
const kinds=[...new Set(data.rows.map(x=>x.kind))];
const key=r=>[r.star,r.site,r.kind,r.rarity,r.enhancement,r.seed].join('/');
assert.equal(new Set(data.rows.map(r=>key(r)+'/'+r.mode)).size,data.rows.length,'duplicate paired key');
if(modes.includes('live')) {
  const baseline=new Map(data.rows.filter(r=>r.mode==='live').map(r=>[key(r),r]));
  for(const r of data.rows)assert.deepEqual(r.foes,baseline.get(key(r))?.foes,'unpaired input');
}
const selection=['star','site','kind','mode','rarity','enhancement','seed','outcome','changedRolls','trims','opponentCount','foes',...num];
if(command==='rows'||command==='qigong'){
  const rows=command==='rows'?data.rows:q.rows;
  const keys=command==='rows'?selection:Object.keys(rows[0]);
  // CSV uses RFC4180 escaping; JSON values preserve lossless enemy groups and trimmed gear IDs.
  const escape=v=>v==null?'':typeof v==='number'?String(v):`"${String(Array.isArray(v)?JSON.stringify(v):v).replaceAll('"','""')}"`;
  console.log([keys.join(','),...rows.map(r=>keys.map(k=>escape(r[k])).join(','))].join('\n'));
}else{
  const summaries=[];
  for(const kind of kinds)for(const mode of modes){
    const rows=data.rows.filter(r=>r.kind===kind&&r.mode===mode), total=k=>rows.reduce((s,r)=>s+r[k],0);
    summaries.push({kind,mode,sessions:rows.length,clears:rows.filter(r=>r.outcome==='clear').length,
      attempts:total('battleCount'),wins:total('wins'),
      blocked:total('blocked'),timeouts:rows.filter(r=>r.outcome==='timeout').length,
      meanQuestions:round(total('questions')/rows.length),meanRounds:round(total('rounds')/rows.length),
      meanDamageTaken:round(total('taken')/rows.length),meanHeal:round(total('healed')/rows.length),
      meanSpentMP:round(total('spentMP')/rows.length),meanDeltaMP:round((total('mpEnd')-total('mpStart'))/rows.length),
      normalCommandShare:round(100*total('normalAttacks')/Math.max(1,total('questions'))),
      fixedCommands:total('windArrowCommands'),mappedCommands:total('mappedCommands')});
  }
  console.log(JSON.stringify({anchor:data.anchor,accuracy:data.accuracy,n:data.n,rows:data.rows.length,
    totalEncounters:data.rows.reduce((s,x)=>s+x.battleCount,0),summaries,qigongContexts:q.rows.length,
    qigongCasts:q.rows.length*q.n, qigongAt7p10:q.rows.filter(x=>x.star===7&&x.enh===10)},null,2));
}
