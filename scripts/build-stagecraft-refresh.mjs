import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['puppeteer','jester','gambler'];
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const live=await loadLiveData();
const rules=stagecraft=>({rules:{stagecraft}});
const pass=stagecraft_passive=>({kind:'passive',rules:{stagecraft_passive}});
const self=e=>({kind:'self_buff',tags:['active','magic','support'],...rules({target:'self',...e})});
const ally=e=>({kind:'ally_buff',tags:['active','magic','support'],...rules({target:'ally',...e})});
const party=e=>({kind:'party_buff',tags:['active','magic','support'],...rules({target:'party',...e})});
function payload(s,l,old){
 const t=l.effectText??'',key=s.designId.slice(-3);
 const n=(i=0)=>{const v=Array.from(t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g),m=>Number(m[1])/100)[i];assert(Number.isFinite(v),s.designId);return v;};
 const k=(re=/(\d+(?:\.\d+)?)倍/)=>{const v=Number(re.exec(t)?.[1]);assert(Number.isFinite(v),s.designId);return v;};
 const status=(id,rate,turns,all=false)=>({kind:'status',tgt:all?'all':'single',tags:['active','magic'],st:[id,rate],status_turns:turns});
 const mag=(element,extra={})=>({kind:'attack',base:'mag',m:l.multiplier,element,tags:['active','magic'],...extra});
 const W=(extra={})=>({kind:'attack',base:'weapon',m:l.multiplier,weapons:old?.effect.weapons??[],tags:['active','weapon','physical'],...extra});
 const gamble=(chance,win,fail,extra={})=>W({...extra,...rules({gamble:{chance,win,fail,cap:.65}})});
 const options={
 puppeteer:{
 A01:()=>self({summon:'puppet',hp:.50,turns:3}),
 A02:()=>mag('none',rules({puppetAttack:true})),
 A03:()=>self({stance:'guard',stanceTurns:3}),
 A04:()=>ally({guard:3}),
 A05:()=>self({repair:'puppet',repairM:l.multiplier}),
 A06:()=>mag('blunt',{tgt:'all',select_targets:true,target_limit:4,...rules({puppetAttack:true})}),
 A07:()=>status('bind',n(),2),
 A08:()=>party({puppetShield:l.multiplier,shieldTurns:3}),
 A09:()=>self({toggle:true}),
 P01:()=>pass({puppetHp:n()}),P02:()=>({kind:'passive',mod:{mag:n()}}),P03:()=>pass({puppetPhysicalCut:n()}),
 P04:()=>pass({puppetDamage:n()}),P05:()=>pass({repair:n()}),P06:()=>pass({rescue:.3}),
 U01:()=>self({ultimatePuppet:{hp:.50,turns:3,attack:.6,guardCut:.40}}),
 },
 jester:{
 A01:()=>self({summon:'decoy',hp:.40,turns:3}),
 A02:()=>mag('wind'),A03:()=>ally({decoyMove:true}),
 A04:()=>status('blind',n(),3),A05:()=>status('confusion',n(),2),A06:()=>status('blind',n(),3,true),
 A07:()=>self({repair:'decoy',repairM:l.multiplier}),
 A08:()=>mag('dark',{tgt:'all',st:['confusion',n()],status_turns:2,...rules({decoyBurst:true})}),
 A09:()=>({kind:'utility',tags:['active','magic'],...rules({target:'enemy',lure:{rate:n(),turns:2}})}),
 P01:()=>pass({decoyHp:n()}),P02:()=>({kind:'passive',mod:{spd:n(),eva:n(1)}}),
 P03:()=>pass({trickRate:n()}),P04:()=>pass({lureRate:n()}),P05:()=>pass({trickEvasion:n()}),
 U01:()=>party({statusAll:[{id:'blind',rate:.9,turns:2},{id:'confusion',rate:.5,turns:2}],shield:1,shieldTurns:3}),
 },
 gambler:{
 A01:()=>W({accuracy:n()}),
 A02:()=>gamble(.5,2,.5),
 A03:()=>self({insurance:n()}),
 A04:()=>gamble(.5,2,.5,{element:'thunder'}),
 A05:()=>({kind:'self_buff',tags:['active','support'],buff:{cut:n()},turns:3}),
 A06:()=>gamble(.3,3.5,.4),
 A07:()=>W(rules({afterFailure:k()})),A08:()=>W({crt:n()}),
 A09:()=>({kind:'ally_buff',tags:['active','support'],buff:{luk:n()},turns:3}),
 P01:()=>pass({gambleChance:n()}),P02:()=>({kind:'passive',mod:{luk:n()}}),P03:()=>pass({failureMp:n()}),
 P04:()=>pass({failureDamage:n()}),P05:()=>pass({winMomentum:n()}),P06:()=>pass({criticalDamage:n(),nonCriticalCut:.25}),
 U01:()=>gamble(.4,2.2,.7,{m:3}),
 }};
 assert(options[s.jobId]?.[key],s.designId);
 const item=options[s.jobId][key]();
 if(key==='U01')item.tags=['ultimate',...(item.tags??[]).filter(x=>x!=='active')];
 return item;
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old),e=s.effectCandidate;
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);
  const desc=[e.target,e.attribute,e.tradeoff,l.multiplier!=null?'係数'+l.multiplier:null,
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText??'')?l.effectText:null,
    effect.rules?.stagecraft?.repair==='puppet'?'試遊では自分の展開中の人形を修復':null,
    effect.rules?.stagecraft?.repair==='decoy'?'試遊では自分の展開中の囮を修復':null
  ].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  return {kind,effect,ap:l.ap,desc};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind,cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.desc,effect:{additional:true,...first.effect},levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.desc}}))};
});
assert.equal(skills.length,47);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 12,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
