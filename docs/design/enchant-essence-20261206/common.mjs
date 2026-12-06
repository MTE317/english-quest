import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {loadData,rngFor} from '../../../sim/balance.mjs';
export {rngFor};
export const HERE=fileURLToPath(new URL('.',import.meta.url)),ROOT=resolve(HERE,'../../..');
export const OUT=process.env.EQ_OUTPUT?resolve(process.env.EQ_OUTPUT):resolve(HERE,'results');mkdirSync(OUT,{recursive:true});
export const data=loadData({worldLayout:'map5'}), nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
export const read=p=>readFileSync(resolve(ROOT,p),'utf8').replace(/^\uFEFF/,'');
export const json=p=>JSON.parse(read(p));
export const put=(name,obj)=>writeFileSync(resolve(OUT,name),JSON.stringify(obj,null,2)+'\n');
export const write=(name,obj)=>writeFileSync(resolve(HERE,name),JSON.stringify(obj,null,2)+'\n');
export function csv(name,rows,base=OUT){if(!rows.length)throw Error(name);const keys=[...new Set(rows.flatMap(Object.keys))];const cell=v=>'"'+String(v==null?'':typeof v==='object'?JSON.stringify(v):v).replaceAll('"','""')+'"';writeFileSync(resolve(base,name),[keys,...rows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(',')).join('\n')+'\n');}
export const sum=a=>a.reduce((x,y)=>x+y,0),mean=a=>a.length?sum(a)/a.length:0;
export function stats(a){const s=[...a].sort((x,y)=>x-y),m=mean(s);return {n:s.length,mean:m,p05:s[Math.floor((s.length-1)*.05)],p50:s[Math.floor((s.length-1)*.5)],p95:s[Math.floor((s.length-1)*.95)],min:s[0],max:s.at(-1),se:s.length>1?Math.sqrt(sum(s.map(x=>(x-m)**2))/(s.length-1)/s.length):0};}
export const family=k=>k.split(':')[0];
export const canonical=k=>k.startsWith('特効:')?k.replace('特効:','TYPE_BONUS:'):k;
export function fingerprint(){const files=[];function walk(d){for(const e of readdirSync(resolve(ROOT,d),{withFileTypes:true})){const p=d+'/'+e.name;if(e.isDirectory())walk(p);else if(/\.(csv|json|js|mjs)$/.test(p))files.push(p);}}walk('data');walk('game/js');files.push('sim/balance.mjs','sim/party-fixtures.mjs','docs/design/dex-job-rebalance/proposal.json','docs/design/equipment-balance-20261206/proposal.json');return Object.fromEntries(files.sort().map(p=>[p,createHash('sha256').update(readFileSync(resolve(ROOT,p))).digest('hex')]));}
