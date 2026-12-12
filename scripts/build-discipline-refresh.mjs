import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../game/verification/difficulty-design/live-data.mjs';

const jobs=['dark_knight','warrior_monk','ninja','dragoon'];
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const live=await loadLiveData();
const elements={闇:'dark',光:'light',土:'earth',斬撃:'slash',刺突:'pierce',風:'wind',雷:'thunder'};
function payload(s,l,old){
 const [job,key]=s.designId.slice(3).split('-'), e=s.effectCandidate,t=l.effectText;
 const n=(i=0)=>{const x=Array.from(t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g),m=>Number(m[1])/100)[i]; assert(Number.isFinite(x),s.designId); return x;};
 const f=(regex=/(\d+(?:\.\d+)?)倍/)=>{const x=Number(regex.exec(t)?.[1]);assert(Number.isFinite(x),s.designId);return x;};
 const rule=rules=>({rules});
 const a=(base='weapon',extra={})=>{
  const element=elements[e.attribute?.match(/(闇|光|土|斬撃|刺突|風|雷)(?:50%|100%)/)?.[1]];
  return {kind:'attack',base,m:l.multiplier,tags:base==='weapon'?['active','physical','weapon']:['active',base==='mag'?'magic':'physical'],
   ...(base==='weapon'?{weapons:e.equipment==='槍'?['spear']:(old?.effect.weapons??[])}:{}),...(element?{element}:{}),...extra};
 };
 const buff=(buff,kind='self_buff',extra={})=>({kind,buff,turns:3,tags:['active','support',kind==='ally_buff'?'magic':'physical'],...extra});
 const heal=(tgt)=>({kind:'heal',base:'mnd',m:l.multiplier,tgt,tags:['active','magic','support','healing']});
 const condition=(scope,when,extra={})=>({scope,when,rate:n(),...extra});
 const type=(id,rate=n(),scope='all')=>({when:'target_type',types:[id],rate,scope});
 const jump=(m,element,extra={})=>({kind:'jump',weapons:['spear'],tags:[key==='U01'?'ultimate':'active','physical','jump_prepare','attack_prepare'],...rule({jump:{m,element,...extra}})});
 const clone=count=>({count,turns:3,max:3,evasion:0,explicitDefense:true});
 const patterns={
 dark_knight:{
 A01:()=>a('weapon',rule({hp_cost:.10})),
 A02:()=>a('weapon',rule({lifesteal:n()})),
 A03:()=>a('weapon',{st:['fear',n()],status_turns:3}),
 A04:()=>buff({cut:n()},'self_buff',rule({hp_cost:.08})),
 A05:()=>a('weapon',rule({skill_multiplier_when:{when:'hp_below',threshold:.5,m:f()}})),
 A06:()=>({...heal('self'),...rule({heal_frac:l.multiplier})}),
 A07:()=>a('weapon',rule({attack_after:{rate:n(1),debuff:{str:n()},turns:3}})),
 A08:()=>a('weapon',rule({hp_cost:.2})),
 P01:()=>rule({paid_hp_skill_damage:n()}), P02:()=>({mod:{hp:n()}}),
 P03:()=>rule({lifesteal_bonus:n()}), P04:()=>rule({condition_damage:[condition('all','hp_below',{threshold:.3})]}),
 P05:()=>rule({weapon_element_damage:{element:'dark',rate:n()}}),
 P06:()=>rule({voluntary_weapon_hp_power:{cost:.05,rate:n()}}),
 P07:()=>rule({normal_lifesteal:n()}), P08:()=>rule({condition_damage:[condition('all','target_status',{statuses:['fear']})]}),
 U01:()=>({kind:'attack',base:'weapon',weapons:old.effect.weapons,m:4,element:'dark',...rule({instant_lifesteal:{rate:.4,cap:.5}})}),
 },
 warrior_monk:{
 A01:()=>heal('self'), A02:()=>a(), A03:()=>a(), A04:()=>a('phys',rule({no_weapon_power:true})),
 A05:()=>buff({mcut:n()},'ally_buff'), A06:()=>a('weapon',rule({cleanse_buffs:{count:1,requires_damage:false}})),
 A07:()=>heal('single'), A08:()=>a('weapon',rule({previous_support_multiplier:f()})),
 A09:()=>a('weapon',rule({heal_ally_after_attack:f(/H×(\d+(?:\.\d+)?)/)})),
 P01:()=>rule({alternate_attack_heal:n()}), P02:()=>({mod:{str:n(),mnd:n()}}),
 P03:()=>rule({successful_heal_cut:n()}), P04:()=>rule({mp_save:[{tag:'support',rate:n()}]}),
 P05:()=>rule({previous_support_weapon_damage:n()}), P06:()=>rule({condition_damage:[type('demon')]}),
 U01:()=>({kind:'attack',base:'weapon',weapons:['spear'],m:3.2,element:'light',...rule({discipline_party_barrier:{m:1,turns:3}})}),
 },
 ninja:{
 A01:()=>({kind:'self_buff',tags:['active','magic','clone'],...rule({clones:clone(Number(t.match(/分身(\d+)/)?.[1]))})}),
 A02:()=>({kind:'self_buff',tags:['active','magic','clone'],...rule({requires_clone:true,substitute:{expire:'start',consume_on_hit:true}})}),
 A03:()=>a('weapon',rule({skill_multiplier_when:{when:'target_unacted',m:f()}})),
 A04:()=>a('mag',{tags:['active','magic','ninjutsu']}),
 A05:()=>a('mag',{tags:['active','magic','ninjutsu'],st:['blind',n()],status_turns:3}),
 A06:()=>a('dex',{tgt:'all',target_limit:4,select_targets:true,...rule({attack_after:{rate:n(1),debuff:{spd:n()},turns:3}})}),
 A07:()=>buff({spd:n()}),
 A08:()=>a('weapon',rule({optional_clone:true,clone_followup:f()})),
 P01:()=>rule({clone_followup_damage:n()}), P02:()=>({mod:{spd:n(),eva:n(1)}}),
 P03:()=>rule({condition_damage:[condition('ninjutsu')]}), P04:()=>rule({condition_cut:[condition('all','has_clone')]}),
 P05:()=>rule({unacted_followup:f()}), P06:()=>rule({evasion_counter:f()}),
 U01:()=>({kind:'attack',base:'weapon',weapons:old.effect.weapons,m:.8,hits:[1,1,1,1],element:'dark',...rule({clones:clone(2)})}),
 },
 dragoon:{
 A01:()=>a(), A02:()=>jump(l.multiplier,'pierce'), A03:()=>a(),
 A04:()=>a('weapon',{tgt:'all',target_limit:4,select_targets:true}),
 A05:()=>a('weapon',{defign:n(1),...rule({condition_damage:[type('dragon',n(),'weapon')]})}),
 A06:()=>({kind:'self_buff',tags:['active','physical','support'],...rule({prepare_next_jump:f(/×(\d+(?:\.\d+)?)/)})}),
 A07:()=>buff({pcut:n()},'self_buff',{weapons:['spear']}),
 A08:()=>a('weapon',{st:['seal',n(1)],status_turns:3,...rule({condition_damage:[type('dragon',n(),'weapon')]})}),
 A09:()=>a(), P01:()=>rule({landing_heal:n()}),
 P02:()=>({weapons:['spear'],...rule({condition_damage:[condition('weapon','weapon_type',{weapons:['spear']})]})}),
 P03:()=>rule({type_source_cut:{type:'dragon',rate:n()}}), P04:()=>rule({mp_save:[{tag:'jump_prepare',rate:n()}]}),
 P05:()=>rule({landing_damage:n()}), P06:()=>rule({condition_damage:[type('dragon')]}),
 U01:()=>jump(6,'thunder',{cut:.3,turns:3}),
 }};
 assert(patterns[job]?.[key],s.designId);return patterns[job][key]();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old);
  const description=[s.effectCandidate.target,s.effectCandidate.attribute,s.effectCandidate.tradeoff,l.multiplier&&'係数'+l.multiplier,
   s.designId==='V2-warrior_monk-A09'?'試遊では、回復可能な味方のうち残りHP割合が最も低い1人（同率は並び順）を回復':null,
   !/^(基本攻撃／)?追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);return {kind,effect,ap:l.ap,description};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.description,effect:{additional:true,...first.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,64);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 5,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
