import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
function combineStarInputs(inputs){
 const grouped=new Map();
 const seen=new Set();
 for(const {mode,arm,seed,data} of inputs){
  const runKey=[mode,data.supplies,arm,seed].join("|");
  if(seen.has(runKey))throw Error("duplicate "+runKey);seen.add(runKey);
  const add=(row,site,sub="all")=>{
    const group=[mode,data.supplies,arm,seed===0?"calibration-seed":"held-out",site,row.stage,row.role,sub];
    const key=JSON.stringify(group); if(!grouped.has(key))grouped.set(key,{group,samples:[]});
    grouped.get(key).samples.push([seed,row]);
  };
  for(const r of data.summary??[])add(r,"all-sites");
  for(const r of data.sites??[]){
    add(r,r.site);
    for(const [sub,v] of Object.entries(r.strongBreakdown??{}))add({...v,stage:r.stage,role:r.role},r.site,sub);
  }
 }
 const mean=(a,key)=>{
  const related={winRounds:"wins",bossEntryHp:"bossReached",bossEntryMp:"bossReached",midbossEntryHp:"midbossReached",midbossEntryMp:"midbossReached"};
  const terms=a.filter(x=>Number.isFinite(x[key])&&x[related[key]??"n"]>0);
  const total=terms.reduce((s,x)=>s+x[related[key]??"n"],0);
  return total?terms.reduce((sum,x)=>sum+x[key]*x[related[key]??"n"],0)/total:null;
 };
 const stats=([...rows])=>{
  const n=rows.reduce((sum,s)=>sum+s.n,0), wins=rows.reduce((sum,s)=>sum+(s.wins??0),0),t=rows.find(s=>s.target!=null)?.target??null;
  const p=n?wins/n:null,z=1.95996398454;
  const mid=n?(p+z*z/(2*n))/(1+z*z/n):null, half=n?z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/(1+z*z/n):null;
  const cumulative=Object.fromEntries(["bossReached","midbossReached","timeouts","blocked"].map(k=>[k,rows.some(x=>k in x)?rows.reduce((s,x)=>s+(x[k]??0),0):null]));
  return {n,wins:n?wins:null,percent:n?100*p:null,target:t,deltaPP:n&&t!=null?100*p-t:null,ci95:n?[100*Math.max(0,mid-half),100*Math.min(1,mid+half)]:null,
    ...Object.fromEntries(["rounds","winRounds","questions","ko","medicine","hp","mp","bossEntryHp","bossEntryMp","midbossEntryHp","midbossEntryMp"].map(k=>[k,mean(rows,k)])),
    ...cumulative};
 };
 const compiled=[];const pair=new Map();
 for(const {group,samples} of grouped.values()){
  const [mode,supplies,arm,cohort,site,stage,role,subset]=group;
  const k=JSON.stringify([mode,supplies,cohort,site,stage,role,subset]);
  if(!pair.has(k))pair.set(k,new Map());
  const bySeed=new Map(samples);
  if(bySeed.size!==samples.length)throw Error("duplicate site data "+k);
  pair.get(k).set(arm,bySeed);
 }
 for(const [k,arms] of pair){
  const b=arms.get("baseline"),a=arms.get("candidate");
  if(!b||!a||b.size!==a.size||[...b].some(([seed,x])=>!a.has(seed)||a.get(seed).n!==x.n))throw Error("unmatched condition "+k);
  compiled.push({condition:JSON.parse(k),seeds:[...b.keys()],baseline:stats(b.values()),candidate:stats(a.values())});
 }
 return compiled;
}
const [source,out,star]=process.argv.slice(2);
const inputs=[];
const files=readdirSync(source).filter(x=>x.startsWith('star'+star+'-'));
for(const dir of files.filter(x=>x.includes('-singles-')||x.includes('-route-'))){
 const mode=dir.includes('-singles-')?'single':'route';
 for(const f of readdirSync(source+'/'+dir)){
  const m=/^(baseline|candidate)-(\d+)\.json$/.exec(f);if(!m) continue;
  inputs.push({mode,arm:m[1],seed:Number(m[2]),data:JSON.parse(readFileSync(source+'/'+dir+'/'+f,'utf8'))});
 }
}
if(inputs.length!==24)throw Error('Expected 24 matched before/after files; got '+inputs.length);
const d=combineStarInputs(inputs), c=JSON.parse(readFileSync(source+'/star'+star+'-candidate/search.json','utf8'));
writeFileSync(out+'/results.json',JSON.stringify(d,null,2)+'\n');
writeFileSync(out+'/candidates.json',JSON.stringify({star,changed:c.changed},null,2)+'\n');
const lines=['# ★'+star+' 独立シード集計','','候補: '+Object.keys(c.changed).length+'体。','',
 '| 段階 | 役割 | 目標 | 現行 | 候補 | 現行→候補の出題 |',
 '|---|---|---:|---:|---:|---:|'];
for(const {condition:k,baseline:b,candidate:a} of d){
 if(k[0]!=='single'||k[2]!=='held-out'||k[3]!=='all-sites'||!b.n)continue;
 lines.push('| S'+k[4]+' | '+k[5]+' | '+b.target+'% | '+b.wins+'/'+b.n+' | '+a.wins+'/'+a.n+' | '+b.questions.toFixed(2)+' → '+a.questions.toFixed(2)+' |');
}
writeFileSync(out+'/summary.md',lines.join('\n')+'\n');
