import assert from 'node:assert/strict';
import {createWriteStream,readFileSync} from 'node:fs';
import {createGzip} from 'node:zlib';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';

// Rank whole, native party states by several named axes. No stats or items
// are copied across seeds. For a ★ retain the S0 anchors whenever a later
// stage was actually reached in the same series.
function lex(a,b){for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;}
const natural=s=>!s.source?.synthetic;
// Rank only the detached raw native save, not older projected UI objects.
const balances=s=>s.game?.party?.some(m=>m.equip)?s.game.party.map(m=>({
  lv:m.lv,equip:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>[slot,{
    star:s.members?.find((_,i)=>s.game.party[i]===m)?.equip?.[slot]?.uid===g.uid
      ?s.members.find((_,i)=>s.game.party[i]===m).equip[slot].star:0,enh:g.enh,
  }])),skills:Object.fromEntries(m.learned.map(id=>[id,{levels:m.skillLevels?.[id]??1}])),
})):s.members??[];
const axes=s=>[
  balances(s).map(m=>m.lv).sort((a,b)=>a-b)[2]??0,
  balances(s).flatMap(m=>Object.values(m.equip??{})).reduce((a,g)=>a+(g.star??0),0),
  balances(s).flatMap(m=>Object.values(m.equip??{})).reduce((a,g)=>a+(g.enh??0),0),
  balances(s).reduce((a,m)=>a+Object.values(m.skills??{}).reduce((b,k)=>b+(k.levels??0),0),0),
  s.partySeed,
];
const sorted=rs=>rs.slice().sort((a,b)=>lex(axes(a),axes(b)));
const cells=(rows,star,stage)=>rows.filter(s=>s.star===star&&s.stage===stage);
const series=s=>[s.profile,s.composition,s.diary,s.source?.policy,s.source?.route,s.partySeed].join('/');
function unique(rows){
  return [...new Map(rows.map(s=>[series(s)+'/'+s.star+'/'+s.stage,s])).values()];
}
function stratify(rows,n){
  const r=sorted(rows);
  return Array.from({length:Math.min(n,r.length)},(_,i)=>r[Math.round(i*(r.length-1)/Math.max(1,Math.min(n,r.length)-1))])
    .map((s,i,a)=>({...s,selection:a.length===1?'single-observation':i===0?'low':i===a.length-1?'high':'middle'}));
}
export function selectStates(input){
  const all=unique(input).filter(s=>natural(s)&&(!s.source?.focus||s.source.focus===s.star)), chosen=[];
  for(let star=1;star<=7;star++){
    const standard=all.filter(s=>s.star===star && s.profile==='standard' && s.composition==='balanced' && !s.diary && s.source?.policy==='main');
    const anchors=stratify(cells(standard,star,'S0'),3);
    for(let n=0;n<=4;n++){
      const stage='S'+n, own=cells(standard,star,stage);
      if(n===0)chosen.push(...anchors);
      else {
        const same=anchors.flatMap(a=>own.filter(s=>series(s)===series(a)).map(s=>({...s,selection:a.selection,pairedToS0:true})));
        const used=new Set(same.map(series));
        chosen.push(...same,...stratify(own.filter(s=>!used.has(series(s))),3-same.length).map(s=>({...s,selection:'replacement-'+s.selection,pairedToS0:false})));
      }
      const other=cells(all,star,stage).filter(s=>!standard.some(t=>series(t)===series(s)));
      const groups=new Map();
      for(const s of other){
        const k=[s.profile,s.composition,s.diary,s.source?.policy,s.source?.route,s.source?.arrivalClass].join('/');
        if(!groups.has(k))groups.set(k,[]);
        groups.get(k).push(s);
      }
      for(const group of groups.values())chosen.push(...stratify(group,3));
      if(n===0){
        const mainAlternative=own.filter(s=>!anchors.some(a=>series(a)===series(s))&&s.source?.arrivalClass!==anchors[1]?.source?.arrivalClass);
        chosen.push(...stratify(mainAlternative,2).map(s=>({...s,selection:'alternate-arrival'})));
      }
    }
  }
  return unique(chosen);
}
export function validateSeries(input){
  for(const s of input){
    assert.ok(Number.isSafeInteger(s.partySeed)&&s.game?.party?.length===6);
    assert.ok(Number.isInteger(s.star)&&s.star>=1&&s.star<=7);
    assert.match(s.stage,/^S[0-4]$/);
    assert.ok(Number.isSafeInteger(s.metrics.battles)&&s.metrics.battles>=0);
  }
  const groups=Map.groupBy(input,s=>series(s)+'/'+s.star);
  for(const [key,rows] of groups){
    if(rows.some(s=>s.source?.synthetic))continue;
    const sorted=rows.slice().sort((a,b)=>a.stage.localeCompare(b.stage));
    for(const [i,s] of sorted.entries()){
      assert.equal(s.stage,'S'+i,'same-series stage gap '+key);
      if(i)assert.ok(s.metrics.battles>=sorted[i-1].metrics.battles,'series chronology '+key);
    }
  }
}
async function writeGzip(path,rows){
  const zip=createGzip({level:3}), stream=createWriteStream(path);
  zip.pipe(stream);
  for(const row of rows)if(!zip.write(JSON.stringify(row)+'\n'))await once(zip,'drain');
  zip.end();
  await once(stream,'finish');
}
async function main(){
  const [catalog,subset,...files]=process.argv.slice(2);
  assert.ok(catalog&&subset&&files.length,'usage: select.mjs ALL.jsonl.gz REPLAY.jsonl.gz campaign.json ...');
  const allowed=process.env.STEP5_SOURCE_SHAS?.split(',').filter(Boolean);
  const input=files.flatMap(path=>{
    const run=JSON.parse(readFileSync(path));
    if(allowed)assert.ok(allowed.includes(run.commit),'unexpected campaign commit in '+path);
    assert.equal(run.economyStep4?.arm,'A','only unchanged public economy generates fixtures');
    assert.equal(run.publicAudit,true,'public game data required');
    return Object.values(run.results).flatMap(r=>r.runs.flatMap(x=>x.step5Snapshots.map(s=>({
      ...s,source:{...s.source,seedIndex:x.seedIndex,route:(s.source?.prep?'prepared'+(s.source?.focus??'')+':':'')+(s.source?.policy==='optional'?run.goalIds.at(-1):s.source?.policy)},
    }))));
  });
  validateSeries(input);
  const selected=selectStates(input);
  const comparison=input.filter(s=>s.profile==='standard'&&!s.diary&&s.source.policy==='main'&&[1,2,3].includes(s.source.seedIndex));
  await Promise.all([writeGzip(catalog,input),writeGzip(subset,selected),writeGzip(subset+'.compositions.gz',comparison)]);
  console.log(JSON.stringify({states:input.length,selected:selected.length,
    cells:new Set(selected.map(s=>s.star+'/'+s.stage)).size,
    missing:Array.from({length:35},(_,i)=>[1+Math.floor(i/5),'S'+i%5]).filter(([a,b])=>!selected.some(s=>s.star===a&&s.stage===b)),
  },null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
