// Verification only; AP portfolio proposals never change the live skill catalog.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {parseCsvRecords} from '../../js/csv.js';

const dir=new URL('../../../docs/design/ap-progression/',import.meta.url);
const [head,...records]=parseCsvRecords(readFileSync(new URL('skill-ap-ledger.csv',dir),'utf8'));
const history=records.map(v=>Object.fromEntries(head.map((x,i)=>[x,v[i]??''])));
assert.equal(history.filter(r=>r.design_id==='V2-common-P01').length,1);
const rows=history.filter(r=>r.design_id!=='V2-common-P01');
assert.equal(rows.length,849);
assert.equal(new Set(rows.map(r=>r.design_id)).size,849);
for (const row of rows) {
  const max=+row.max_lv; assert([1,3,5].includes(max),row.design_id);
  for(const band of ['A','B','C']) {
    const ups=[2,3,4,5].map(lv=>+row['up'+lv+'_'+band]);
    assert(ups.every((x,i)=>x>=0&&(i<max-1||x===0)),row.design_id);
    assert.equal(+row['total_'+band],+row['learn_'+band]+ups.reduce((a,b)=>a+b,0));
  }
  if(row.kind==='共通'||row.kind==='奥義')assert(row.ultimate_eligible==='0'&&row.master_eligible==='0',row.design_id);
}
const BANDS=['A','B','C'];
const isActive=r=>r.kind==='アクティブ';
const isPassive=r=>r.kind==='パッシブ';
const byId=new Map(rows.map(r=>[r.design_id,r]));
const jobs=new Map();
for(const row of rows) {
  if(row.kind==='共通')continue;
  const set=jobs.get(row.job_id)??[];
  set.push(row);jobs.set(row.job_id,set);
}
assert.equal(jobs.size,50);
const learn=(r,band)=>+r['learn_'+band];
const price=(r,band,lv)=>learn(r,band)+Array.from({length:lv-1},(_,i)=>+r['up'+(i+2)+'_'+band]).reduce((a,b)=>a+b,0);
const sizeMap=m=>[...m.keys()];
function rawPrereqs(r) {
  if(!r.prereq_proposed)return [];
  const x=JSON.parse(r.prereq_proposed);
  assert(Array.isArray(x),r.design_id);
  return x;
}
const checked = new Map(rows.map(r=>[r.design_id,rawPrereqs(r)]));
function add(m,r,lv=1,trail=new Set()) {
  if(!r||!Number.isInteger(+r.max_lv)||+(r.max_lv)<1)return false;
  const id=r.design_id;
  if(trail.has(id))throw Error('cycle '+[...trail,id].join(' -> '));
  lv=Math.min(lv,+r.max_lv);
  if((m.get(id)??0)>=lv)return true;
  for(const p of checked.get(id)) {
    if(!add(m,byId.get(p.id),p.level??1,new Set([...trail,id])))return false;
  }
  m.set(id,lv);return true;
}
function investment(m,b,job=null) {
  return [...m].reduce((s,[id,lv])=>s+(!job||byId.get(id).job_id===job ? price(byId.get(id),b,lv):0),0);
}
const eligible=(job,type='ultimate')=>jobs.get(job).filter(r=>r[type+'_eligible']==='1');
function primary(job,band) {
  const r=eligible(job);
  const sorted=[...r].sort((a,b)=>Number(b.core)-Number(a.core)||learn(a,band)-learn(b,band)||a.design_id.localeCompare(b.design_id));
  const chosen=[];
  for(const k of [isActive,isPassive]) {
    const row=sorted.find(k);
    if(row)chosen.push(row);
  }
  for(const row of sorted)if(chosen.length<3&&!chosen.includes(row))chosen.push(row);
  assert.equal(chosen.length,3,job);
  return chosen;
}
const buy=(rs,lv=1,start=new Map())=>{
  const m=new Map(start);
  for(const r of rs)if(!add(m,r,lv))throw Error('unresolved proposed dependency '+r.design_id);
  return m;
};
function broad(job,band,pct,initial=new Map(),targetType='ultimate') {
  const es=eligible(job,targetType);
  const n=Math.ceil(es.length*pct);
  const m=new Map(initial);
  const nLearned=()=>es.filter(r=>m.has(r.design_id)).length;
  while(nLearned()<n){
    const options=es.filter(r=>!m.has(r.design_id)).flatMap(r=>{
      const next=new Map(m);if(!add(next,r))return [];
      const added=es.filter(rr=>next.has(rr.design_id)&&!m.has(rr.design_id)).length;
      return [{r,next,delta:investment(next,band)-investment(m,band),added}];
    }).sort((a,b)=>a.delta/a.added-b.delta/b.added||a.delta-b.delta||a.r.design_id.localeCompare(b.r.design_id));
    assert(options.length,job);
    for(const [id,lv] of options[0].next)m.set(id,lv);
  }
  return m;
}
function fromInvestment(job,band,budget,preferDeep) {
  let m=buy(primary(job,band));
  const es=eligible(job);
  while(investment(m,band,job)<budget) {
    const options=es.flatMap(r=>{
      const now=m.get(r.design_id)??0;
      if(now>=+r.max_lv)return [];
      const next=new Map(m);if(!add(next,r,now+1))return [];
      if(investment(next,band,job)<=investment(m,band,job))return [];
      return [{next,delta:investment(next,band)-investment(m,band),now,id:r.design_id,core:r.core==='1'}];
    });
    const current=investment(m,band,job);
    options.sort((a,b)=>Math.max(0,current+a.delta-budget)-Math.max(0,current+b.delta-budget)
      || (preferDeep ? (b.core-a.core||Boolean(b.now)-Boolean(a.now)) : Boolean(a.now)-Boolean(b.now))
      || a.delta-b.delta||a.id.localeCompare(b.id));
    if(!options.length)return null;
    m=options[0].next;
  }
  return m;
}
function chooseInvestment(job,band,budget) {
  const options=[fromInvestment(job,band,budget,false),fromInvestment(job,band,budget,true)].filter(Boolean);
  if(!options.length)return null;
  return options.sort((a,b)=>investment(a,band)-investment(b,band))[0];
}
function mastery(job,band,type) {
  const es=eligible(job,'master');
  const pc=primary(job,band);
  const growable=[...new Set([...pc,...es])].filter(r=>+r.max_lv>=3).slice(0,2);
  assert.equal(growable.length,2,job);
  if(type==='all')return buy(es);
  if(type==='allMax')return buy(es,5);
  if(type==='spent250')return chooseInvestment(job,band,250);
  if(type==='allTwoMax')return buy(growable,5,buy(es));
  if(type==='staged')return broad(job,band,.75,buy(growable,3),'master');
  throw Error(type);
}
function ultimate(job,band,kind='invest80') {
  const skill=jobs.get(job).find(r=>r.kind==='奥義');
  assert(skill,job);
  let m;
  if(kind.startsWith('rate'))m=broad(job,band,Number(kind.slice(4))/100);
  else if(kind.startsWith('invest'))m=chooseInvestment(job,band,+kind.slice(6));
  else if(kind==='core')m=buy(primary(job,band));
  else if(kind==='hybrid')m=broad(job,band,.5,buy(primary(job,band).slice(0,1),3,buy(primary(job,band))));
  else if(kind==='master')m=mastery(job,band,'all');
  else throw Error(kind);
  if(!m)return null;
  assert(add(m,skill),job);
  return m;
}
function val(m,b) {return m?{ap:investment(m,b),learned:m.size}:null;}
const ultimateModes=['rate50','rate60','rate70','rate80','invest60','invest80','invest90','invest120','core','hybrid','master'];
const masteryModes=['all','allMax','spent250','allTwoMax','staged'];
const gates=[];
for(const band of BANDS)for(const job of jobs.keys()){
  const u=Object.fromEntries(ultimateModes.map(mode=>[mode,val(ultimate(job,band,mode),band)]));
  const m=Object.fromEntries(masteryModes.map(mode=>[mode,val(mastery(job,band,mode),band)]));
  gates.push({job,band,ultimate:u,mastery:m});
}
const merge=(...ms)=>new Map(ms.filter(Boolean).flatMap(m=>[...m]).sort((a,b)=>a[1]-b[1]));
const legends=new Set(parseCsvRecords(readFileSync(new URL('../../../data/jobs_advanced.csv',import.meta.url),'utf8')).slice(1).filter(r=>r[3]==='legendary').map(r=>r[0]));
assert.equal(legends.size,6);
const names=['warrior','thief','black_mage','knight','white_mage','hunter','monk','bard','samurai','ninja'];
const plans=[];
for(const band of BANDS){
  const j=names[0], t=primary(j,band), u=id=>ultimate(id,band), core=(id,lv=1)=>buy(primary(id,band),lv);
  const masteryOf=id=>mastery(id,band,'staged');
  const addPlan=(id,name,js,m)=>{
    assert(m?.size,id);
    const known=new Set(js);
    assert([...m.keys()].every(x=>known.has(byId.get(x).job_id)||byId.get(x).kind==='共通'),id);
    const legacyBasic=new Set(names.slice(0,8));
    const gold=js.filter(id=>id!==j).reduce((sum,id)=>sum+500+(legacyBasic.has(id)?0:legends.has(id)?12000:3000),0);
    const available=[...m.keys()].map(key=>byId.get(key));
    const thenCore=rs=>[...rs].sort((a,b)=>Number(b.core)-Number(a.core)||a.design_id.localeCompare(b.design_id));
    const slotPreview=(test)=>{
      let used=0;
      const gear=[];
      const choices=thenCore(available.filter(test));
      const order=[...new Set([...js.map(job=>choices.find(x=>x.job_id===job)).filter(Boolean),...choices])];
      for(const skill of order){
        const cost=+skill.capacity;
        assert(Number.isSafeInteger(cost)&&cost>0,skill.design_id);
        if(used+cost>15)continue;
        used+=cost;
        gear.push(skill.design_id);
      }
      return {used,skills:gear};
    };
    const slots={actions:slotPreview(isActive),passives:slotPreview(isPassive),
      ultimates:available.filter(r=>r.kind==='奥義').slice(0,3).map(r=>r.design_id)};
    plans.push({id,name,band,ap:investment(m,band),skills:m.size,gold,jobIds:js,sample:sizeMap(m).slice(0,9),slots});
  };
  addPlan(1,'1職の主要技能', [j], buy(t));
  addPlan(2,'1職の主要技能を最大', [j], buy(t,5));
  addPlan(3,'1職の奥義', [j],u(j));
  addPlan(4,'1職の段階マスター候補', [j],masteryOf(j));
  addPlan(5,'2職の継承', names.slice(0,2),merge(...names.slice(0,2).map(id=>core(id,3))));
  addPlan(6,'3職の奥義', names.slice(0,3),merge(...names.slice(0,3).map(u)));
  for(const x of [3,5])addPlan('7-'+x,'特化'+x+'職', names.slice(0,x),merge(...names.slice(0,x).map(id=>core(id,3))));
  addPlan(8,'5職の段階マスター候補', names.slice(0,5),merge(...names.slice(0,5).map(masteryOf)));
  addPlan(9,'10職の主要技能を最大', names,merge(...names.map(id=>core(id,5))));
  addPlan(10,'全50職・全849件最大',[...jobs.keys()],buy(rows,5));
}
const write=(name,value)=>writeFileSync(new URL(name,dir),JSON.stringify(value,null,2)+'\n');
write('portfolio-costs.json',{plans,
  methodology:'Rate mastery and logical prerequisites included for each selected portfolio. Greedy breadth, depth and acquisition frontiers are feasible examples, not optimality guarantees; provisional prerequisites only. No AP grants from mastery.'});
const csv=(lines)=>lines.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
const gateHeader=['job','band',...ultimateModes.map(x=>'ultimate_total_'+x),...masteryModes.map(x=>'master_'+x)];
writeFileSync(new URL('gate-alternatives.csv',dir),csv([gateHeader,...gates.map(g=>[g.job,g.band,...ultimateModes.map(x=>g.ultimate[x]?.ap),...masteryModes.map(x=>g.mastery[x]?.ap)])]));
console.log({rows:rows.length,jobs:jobs.size,gateRows:gates.length,plans:plans.length,
  bandB:plans.filter(p=>p.band==='B').map(({id,ap})=>[id,ap])});
