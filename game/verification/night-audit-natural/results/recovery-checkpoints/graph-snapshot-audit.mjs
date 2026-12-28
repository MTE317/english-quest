// Diagnostic only: existing accessible sites and native discovery conditions.
// Does not modify the synthetic checkpoint or game data; no enemy spoilers.
import fs from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {worldEntries} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
const d=await loadLiveData();
for (const file of process.argv.slice(2)) {
 const s=JSON.parse(fs.readFileSync(file)),g=s.game;
 const entries=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone));
 const paths=entries.flatMap(node=>discoveryCandidates(d,{...g,cleared:{...g.cleared,[node.id]:Math.max(1,g.cleared?.[node.id]??0)}},node,{bossDefeated:true}).map(c=>({kind:c.kind,conditions:c.conditions,rank:node.rank,cleared:!!g.cleared?.[node.id],source:node.id})));
 const result={file,trip:s.trip,entries:entries.length,eligible:{},blocked:{},mainBySourceRank:{},lastProgress:s.discoveryProgress};
 for(const p of paths){const k=p.conditions?'eligible':'blocked';result[k][p.kind]=(result[k][p.kind]??0)+1;if(p.conditions&&['main','region'].includes(p.kind))result.mainBySourceRank[p.rank]=(result.mainBySourceRank[p.rank]??0)+1;}
 result.uniqueSources=new Set(paths.filter(p=>p.conditions&&['main','region'].includes(p.kind)).map(p=>p.source)).size;
 result.unclearedSources=new Set(paths.filter(p=>p.conditions&&!p.cleared&&['main','region'].includes(p.kind)).map(p=>p.source)).size;
 result.finalSiteDiscovered=d.worldRoutes.nodes.some(n=>n.id==='map20_void_core'&&g.worldJourney.seen.includes(n.key));
 console.log(JSON.stringify(result));
}
