// Write a candidate revision to a separate output file only. Review and test
// before replacing the published balance master.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {applyCandidates} from './profiles.mjs';

export function renderRevision(source,configs,decisions){
  const old=JSON.parse(source.replace(/^\uFEFF/,''));
  const stars=new Set(decisions.map(x=>x.star));
  assert(stars.size===1,'Release exactly one star in a PR');
  const [star]=stars;
  const next=configs.find(c=>c.star===star&&c.enabled);
  const active=old.encounter_stat_preview.find(c=>c.star===star&&c.enabled);
  assert(next&&active&&next.revision>active.revision);
  assert.deepEqual(configs.filter(c=>c!==next),old.encounter_stat_preview.map(c=>c===active?{...c,enabled:false}:c));
  const anchor=[...source.matchAll(new RegExp(`("star": ${star}, "revision": ${active.revision}, "enabled": )true`,'g'))];
  assert.equal(anchor.length,1,'Expected one exact active revision anchor; review the input formatting');
  const i=anchor[0].index+anchor[0][1].length;
  let output=source.slice(0,i)+'false'+source.slice(i+4);
  const start=output.indexOf('  "encounter_stat_preview": [');
  assert(start>=0);
  const end=output.indexOf('\n  ],',start);
  assert(end>start,'Expected a formatted list of revisions');
  const profileLines=Object.entries(next.profiles).sort(([a],[b])=>a.localeCompare(b))
    .map(([id,stats])=>`        ${JSON.stringify(id)}: ${JSON.stringify(stats)}`).join(',\n');
  const row=`,\n    {\n      "star": ${star}, "revision": ${next.revision}, "enabled": true,\n      "profiles": {\n${profileLines}\n      }\n    }`;
  output=output.slice(0,end)+row+output.slice(end);
  const after=JSON.parse(output.replace(/^\uFEFF/,''));
  assert.deepEqual(after,{...old,encounter_stat_preview:configs});
  return output;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const [candidate,output]=process.argv.slice(2);
 assert(candidate&&output,'Usage: author-release.mjs candidate.json output.json');
 const current=new URL('../../../data/balance.json',import.meta.url);
 const {configs,decisions}=applyCandidates(await loadLiveData(),JSON.parse(readFileSync(candidate,'utf8')));
 writeFileSync(output,renderRevision(readFileSync(current,'utf8'),configs,decisions),{flag:'wx'});
 console.log(JSON.stringify(decisions,null,2));
}
