import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['alchemist','machinist','archaeologist'], master=JSON.parse(readFileSync(process.argv[2],'utf8')), live=await loadLiveData();
const choices=['fire','ice','thunder','earth'];
const attributes=[...live.elements.keys()].filter(id=>id!=='none');
function payload(s,l,old){
 const job=s.jobId,key=s.designId.slice(-3),t=l.effectText;
 const nums=[...t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)].map(m=>Number(m[1])/100);
 const n=(i=0)=>{assert(Number.isFinite(nums[i]),s.designId+': '+t);return nums[i];};
 const x=()=>{const num=Number(t.match(/×(\d+(?:\.\d+)?)/)?.[1]);assert(Number.isFinite(num),s.designId);return num};
 const rules=(industry)=>({rules:{industry}});
 const pick=(kind,entries,industry)=>({kind,tags:['active','support',job==='machinist'?'physical':'magic'],
   ...rules(industry),rules:{industry,[kind==='mode'?'choose_mode':'choose_element']:entries}});
 const support=(kind='self_buff',industry={},extra={})=>({kind,tags:[key==='U01'?'ultimate':'active','support',job==='machinist'?'physical':'magic'],...rules(industry),...extra});
 const attack=(base,els,extra={},industry={})=>({kind:'attack',base,m:l.multiplier,
  tags:[key==='U01'?'ultimate':'active',base==='mag'?'magic':'physical',...(base==='weapon'?['weapon']:[]),...(job==='machinist'&&base==='phys'?['machine']:[])],
  weapons:base==='weapon'?(old?.effect.weapons??[]):[],...(els.length===1?{element:els[0]}:{}),
  ...extra,rules:{industry:{formula:true,elements:els,...industry},
    ...(base==='mag'?{attack_reference:{weights:{mag:1},equipment:['spell',1]}}:base==='phys'?{attack_reference:{weights:{str:1},equipment:['common',0]}}:{})}});
 const cond=(types)=>({rules:{condition_damage:[{when:'target_type',types,rate:n()}]}});
 const defs={
 alchemist:{
 A01:()=>support('self_buff',{prepare:x()}),
 A02:()=>({...attack('mag',['fire']),rules:{industry:{formula:true,dynamic:true},choose_element:['fire','ice','thunder'],attack_reference:{weights:{mag:1},equipment:['spell',1]}}}),
 A03:()=>attack('mag',['fire','ice']),A04:()=>attack('mag',['thunder','earth'],{tgt:'all',select_targets:true,target_limit:4}),
 A05:()=>support('status',{noBoss:true},{st:['petrify',n()],status_turns:99}),
 A06:()=>pick('ally_buff',attributes,{shield:l.multiplier,turns:3}),
 A07:()=>pick('self_buff',choices,{replace:true}),
 A08:()=>attack('mag',['fire','ice','thunder'],{tgt:'all'}),
 A09:()=>({kind:'debuff',tags:['active','magic','support'],rules:{attack_after:{rate:n(1),debuff:{def:n(),res:n()},turns:3}}}),
 P01:()=>({rules:{industry_compound:n()}}),P02:()=>({rules:{industry_magic_accuracy:n()}}),P03:()=>({rules:{industry_prepared_damage:n()}}),
 P04:()=>({rules:{industry_refund:n()}}),P05:()=>({rules:{industry_status_rate:n()}}),P06:()=>cond(['amorphous']),
 U01:()=>attack('mag',['fire','water','thunder'],{m:2.6,tgt:'all'},{erosion:.2,rate:.85,turns:3}),
 },
 machinist:{
 A01:()=>support('self_buff',{deploy:true,turns:3}),
 A02:()=>attack('phys',['blunt'],{},{needsMachine:true}),
 A03:()=>support('ally_buff',{needsMachine:true,guard:true,turns:3}),
 A04:()=>support('self_buff',{needsMachine:true,mode:n(),turns:3},{rules:{industry:{needsMachine:true,mode:n(),turns:3},choose_mode:['attack','durability']}}),
 A05:()=>attack('weapon',['blunt'],{st:['stun',n(1)],status_turns:1},{repairHit:n()}),
 A06:()=>attack('phys',['fire'],{tgt:'all'},{needsMachine:true}),
 A07:()=>support('ally_buff',{repair:l.multiplier}),
 A08:()=>support('self_buff',{needsMachine:true,overload:n(),cost:.20,turns:2}),
 A09:()=>attack('phys',['fire'],{tgt:'all'},{needsMachine:true,consume:true}),
 P01:()=>({rules:{industry_repair_bonus:n()}}),P02:()=>({rules:{industry_stun_rate:n()}}),
 P03:()=>({rules:{mp_save:[{tag:'machine',rate:n()}]}}),
 P04:()=>({rules:{industry_machine_followup:n()}}),P05:()=>({rules:{industry_machine_weak:n()}}),P06:()=>({rules:{industry_machine_cost:n()}}),P07:()=>cond(['machine','golem']),
 U01:()=>({...attack('phys',['blunt','thunder'],{m:2.5,tgt:'all'},{deploy:true,overload:.4,turns:3}),
    rules:{industry:{formula:true,elements:['blunt','thunder'],deploy:true,overload:.4,turns:3},
      attack_reference:{weights:{str:.5,dex:.5},equipment:['common',.5]}}}),
 },
 archaeologist:{
 A01:()=>support('debuff',{scan:'elemental'}),
 A02:()=>support('debuff',{scan:'statuses'}),
 A03:()=>attack('mag',['light']),
 A04:()=>pick('ally_buff',attributes,{shield:l.multiplier,turns:3}),
 A05:()=>support('debuff',{requiresAnalysis:true,partySpecies:n(),turns:3}),
 A06:()=>attack('weapon',['earth']),
 A07:()=>support('party_buff',{partyWeak:n(),turns:3}),
 A08:()=>pick('debuff',attributes,{erosion:n(),rate:n(1),turns:3}),
 A09:()=>support('party_buff',{partyAccuracy:n(),turns:3}),
 P01:()=>({rules:{industry_analysis_support:n()}}),P02:()=>cond(['golem','giant','aberration']),
 P03:()=>({rules:{industry_known_weak:n()}}),P04:()=>({rules:{industry_mark_cut:n()}}),P05:()=>({rules:{industry_knowledge:n()}}),
 U01:()=>support('party_buff',{scan:'both',scanAll:true,partyWeak:.4,partySpecies:.3,turns:3}),
 }};
 assert(defs[job]?.[key],s.designId);const out=defs[job][key]();
 if(job==='machinist' && key!=='A05' && !key.startsWith('P') && !out.tags.includes('machine'))out.tags.push('machine');
 return out;
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old);
  const description=[s.effectCandidate.target,s.effectCandidate.attribute,s.effectCandidate.tradeoff,l.multiplier&&'係数'+l.multiplier,
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);return {kind,effect,ap:l.ap,description};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.description,effect:{additional:true,...first.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,48);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 13,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
