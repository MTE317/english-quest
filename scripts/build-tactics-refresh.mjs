import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['gladiator','assassin','gunner','strategist'];
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const live=await loadLiveData();
const el={打撃:'blunt',刺突:'pierce',闇:'dark',炎:'fire',雷:'thunder'};
function payload(s,l,old) {
 const key=s.designId.slice(-3), e=s.effectCandidate,t=l.effectText;
 const values=Array.from(t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g),m=>Number(m[1])/100);
 const n=(i=0)=>{assert(Number.isFinite(values[i]),s.designId+': '+t);return values[i]};
 const f=()=>{const x=Number(t.match(/(\d+(?:\.\d+)?)倍/)?.[1]);assert(Number.isFinite(x),s.designId);return x};
 const rule=rules=>({rules});
 const a=(extra={})=>{
   const element=el[e.attribute?.match(/固定(打撃|刺突|闇|炎|雷)/)?.[1]];
   const weapons=s.jobId==='gunner'?['gun']:e.equipment==='弓'?['bow']:(old?.effect.weapons??[]);
   return {kind:'attack',base:'weapon',m:l.multiplier,tags:[key==='U01'?'ultimate':'active','physical','weapon',...(s.jobId==='gunner'?['gunshot']:[])],weapons,...(element?{element}:{}),...extra};
 };
 const st=(id,rate=n(),turns=3)=>({st:[id,rate],status_turns:turns});
 const cond=(when,options={})=>({when,rate:n(),...options});
 const help=(kind='self_buff',extra={})=>({kind,tags:[key==='U01'?'ultimate':'active','support','physical'],...extra});
 const order=(kind,type,extra={})=>help(kind,{...rule({tactics_order:{type,rate:n(),...extra}}),tags:[key==='U01'?'ultimate':'active','support','physical','tactics_order']});
 const patterns={
 gladiator:{
 A01:()=>help('debuff',rule({tactics_designate:{turns:2,taunt:n()}})),
 A02:()=>a(), A03:()=>help('self_buff',{buff:{eva:n()},turns:3,...rule({tactics_evasion_counter:f()})}),
 A04:()=>a({defign:n()}), A05:()=>a(st('stun',n(),1)), A06:()=>help('self_buff',{buff:{cut:n()},turns:3}),
 A07:()=>help('self_buff',rule({tactics_target_edges:{rate:n(),turns:3}})),
 A08:()=>a(rule({skill_multiplier_when:{when:'designated_target',m:f()}})),
 A09:()=>help('self_buff',rule({requires_shield:true,tactics_shield_counter:f()})),
 P01:()=>rule({tactics_designated_damage:n(),tactics_designated_cut:n(1)}), P02:()=>({mod:{hp:n(),def:n()}}),
 P03:()=>({mod:{counter_power:n()},...rule({weapon_counter_bonus:n()})}), P04:()=>rule({tactics_outside_cut:n()}),
 P05:()=>rule({evasion_counter:f()}), P06:()=>({mod:{counter_power:n()},...rule({weapon_counter_bonus:n()})}),
 P07:()=>({dual_wield_types:['sword']}), P08:()=>rule({condition_damage:[cond('target_type',{types:['humanoid']})]}),
 U01:()=>a({m:3.2,...rule({tactics_designate:{damage:.45,cut:.30,turns:3}})}),
 },
 assassin:{
 A01:()=>a(),A02:()=>a(st('poison')),A03:()=>help('self_buff',rule({tactics_status_crit:n()})),
 A04:()=>a(st('bleed')),A05:()=>a(),A06:()=>a({defign:n()}),A07:()=>help('self_buff',{buff:{eva:n()},turns:3}),
 A08:()=>a(rule({skill_multiplier_when:{when:'target_status',m:f()}})),
 P01:()=>rule({condition_damage:[cond('target_status')]}),P02:()=>({mod:{dex:n(),spd:n()}}),
 P03:()=>rule({tactics_unacted_crit:n()}),P04:()=>rule({condition_damage:[cond('target_status',{statuses:['poison','bleed']})]}),
 P05:()=>rule({tactics_status_rate:n()}),P06:()=>rule({condition_damage:[cond('target_status',{statuses:['poison','toxic']})]}),
 U01:()=>a({m:3,...rule({skill_multiplier_when:{when:'target_status_or_down',m:1.7}})}),
 },
 gunner:{
 A01:()=>a({accuracy:n()}),A02:()=>a(st('burn')),A03:()=>a(st('paralysis')),
 A04:()=>a(rule({attack_after:{rate:n(1),debuff:{str:n()},turns:3}})),A05:()=>a({defign:n()}),
 A06:()=>help('self_buff',rule({tactics_aim:n()})),A07:()=>a({tgt:'all'}),A08:()=>a({hits:[1/3,1/3,1/3]}),
 A09:()=>a(rule({skill_multiplier_when:{when:'target_unacted',m:f()}})),P01:()=>rule({tactics_gun_accuracy:n()}),
 P02:()=>({mod:{dex:n()}}),P03:()=>rule({mp_save:[{tag:'gunshot',rate:n()}]}),P04:()=>rule({tactics_gun_penetrate:n()}),
 P05:()=>rule({condition_damage:[cond('target_unacted',{scope:'gunshot'})]}),P06:()=>({dual_wield_types:['gun']}),
 P07:()=>rule({tactics_gun_normal_paralysis:n()}),
 U01:()=>a({m:3.8,element:'thunder',hits:[.25,.25,.25,.25],defign:.30,...st('paralysis',.40)}),
 },
 strategist:{
 A01:()=>order('ally_buff','damage'),A02:()=>order('ally_buff','guard'),A03:()=>order('ally_buff','speed'),
 A04:()=>({kind:'attack',base:'weapon',m:f(),tags:['active','support','physical','tactics_order'],...rule({proxy_attack:true,tactics_proxy:true})}),
 A05:()=>order('ally_buff','exploit'), A06:()=>order('party_buff','partyDamage',{turns:3}),
 A07:()=>order('party_buff','partyGuard',{turns:3}),
 A08:()=>help('debuff',rule({attack_after:{debuff:{def:n(),res:n()},turns:3,rate:n(1)}})),
 A09:()=>order('ally_buff','decisive'),A10:()=>order('ally_buff','dex',{turns:3}),
 P01:()=>rule({tactics_order_bonus:n()}),P02:()=>({mod:{mp:n()}}),P03:()=>rule({tactics_guard_bonus:n()}),
 P04:()=>rule({mp_save:[{tag:'tactics_order',rate:n()}]}),P05:()=>rule({tactics_first_speed:n()}),
 P06:()=>rule({tactics_unacted_order_bonus:n()}),
 U01:()=>help('party_buff',{...rule({tactics_order:{type:'ultimate',rate:.60,speed:1}}),tags:['ultimate','support','physical','tactics_order']}),
 },
 };
 assert(patterns[s.jobId]?.[key],s.designId);return patterns[s.jobId][key]();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old);
  const description=[s.effectCandidate.target,s.effectCandidate.attribute,l.multiplier&&'係数'+l.multiplier,
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—').join('。')+'。';
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);return {kind,effect,ap:l.ap,description};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.description,effect:{additional:true,...first.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,67);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 7,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
