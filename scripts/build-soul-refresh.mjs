import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['ascetic','bounty_hunter','necromancer'], master=JSON.parse(readFileSync(process.argv[2],'utf8')), live=await loadLiveData();
const el={打撃:'blunt',土:'earth',無:'none',刺突:'pierce',氷:'ice',闇:'dark'};
const status=[...live.statusEffects.keys()], ordinary=status.filter(id=>!['taunt','statdown','petrify','doom'].includes(id));
const dots=[...live.statusEffects].filter(([,s])=>s.kind.startsWith('dot')).map(([id])=>id);
function payload(s,l,old) {
 const key=s.designId.slice(-3), job=s.jobId, e=s.effectCandidate,t=l.effectText;
 const v=[...t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)].map(m=>Number(m[1])/100);
 const n=(i=0)=>{assert(Number.isFinite(v[i]),s.designId+': '+t);return v[i]};
 const f=()=>{const x=Number((t.match(/(\d+(?:\.\d+)?)倍/)??t.match(/×(\d+(?:\.\d+)?)/))?.[1]);assert(Number.isFinite(x),s.designId);return x};
 const ref={weights:{str:1},equipment:['common',.4]};
 const r=rules=>({rules});
 const a=(extra={})=>{
  const element=el[e.attribute?.match(/(打撃|土|無|刺突|氷|闇)(?:100%|50%)/)?.[1]];
  const base=job==='ascetic'?'phys':job==='necromancer'?'mag':'weapon';
  return {kind:'attack',base,m:l.multiplier,tags:[key==='U01'?'ultimate':'active',base==='mag'?'magic':'physical',
    ...(base==='weapon'?['weapon','bounty_shot']:base==='phys'?['qigong']:[])],
    weapons:base==='weapon'?(old?.effect.weapons??['bow','gun']):[], ...(element?{element}:{}),
    ...(base==='phys'?r({attack_reference:ref}):{}),...extra};
 };
 const st=(id,rate=n(),turns=2)=>({st:[id,rate],status_turns:turns});
 const h=(kind='self_buff',extra={})=>({kind,tags:[key==='U01'?'ultimate':'active','support',job==='necromancer'?'magic':'physical'],...extra});
 const definitions={
 ascetic:{
 A01:()=>h('heal',{tgt:'self',...r({heal_frac:l.multiplier,soul_self_heal:true})}),
 A02:()=>a(),A03:()=>a(),A04:()=>h('self_buff',{buff:{cut:n()},turns:3}),A05:()=>h('cure',{tgt:'self',...r({cure_statuses:ordinary})}),A06:()=>a(),
 A07:()=>h('self_buff',r({status_resist:{statuses:status,rate:n(),turns:3}})),
 A08:()=>a(r({attack_reference:ref,skill_multiplier_when:{when:'preceded_self_heal',m:f()}})),
 A09:()=>h('self_buff',r({qigong_damage:{rate:n(),turns:3},soul_self_poison:true})),
 P01:()=>r({soul_cycle:n()}),P02:()=>({mod:{hp:n(),res:n()}}),P03:()=>r({condition_cut:[{when:'self_status',rate:n()}]}),
 P04:()=>r({soul_self_heal_power:n()}),P05:()=>r({condition_damage:[{when:'hp_below',threshold:.5,scope:'qigong',rate:n()}]}),
 P06:()=>r({condition_damage:[{scope:'qigong',rate:n()}]}),P07:()=>r({soul_neutral_damage:n()}),
 P08:()=>r({condition_damage:[{when:'self_status',statuses:dots,scope:'qigong',rate:n()}]}),
 U01:()=>h('heal',{tgt:'self',...r({heal_frac:.60,soul_self_heal:true,soul_cleanse:ordinary,qigong_damage:{rate:.80,turns:3}})}),
 },
 bounty_hunter:{
 A01:()=>h('debuff',r({soul_bounty_mark:3})),
 A02:()=>a(r({skill_multiplier_when:{when:'bounty_mark',m:f()}})),A03:()=>a(st('bind')),A04:()=>a(st('freeze')),A05:()=>h('self_buff',r({soul_aim:f()})),
 A06:()=>h('status',{...st('bind'),tgt:'all',target_limit:4,select_targets:true}),
 A07:()=>h('party_buff',r({soul_bounty_party_accuracy:{rate:n(),turns:3}})),
 A08:()=>a(r({skill_multiplier_when:{when:'bounty_mark_or_bind',m:f()}})),
 P01:()=>r({soul_bounty_accuracy:n()}),P02:()=>({mod:{dex:n()}}),P03:()=>r({condition_damage:[{when:'bounty_mark',rate:n()}]}),
 P04:()=>r({soul_bounty_cut:n()}),P05:()=>r({soul_bind_rate:n(),condition_damage:[{when:'target_status',statuses:['bind'],rate:n(1)}]}),
 U01:()=>a({m:3.2,element:'ice',...st('bind',.90),...r({skill_multiplier_when:{when:'bounty_mark',m:1.40}})}),
 },
 necromancer:{
 A01:()=>a(r({soul_gain_attack:1})), A02:()=>h('self_buff',r({soul_ghost:{turns:3,bonus:n()},soul_cost:{max:1,require:1}})),
 A03:()=>a(r({mystic:{drainRate:n(),healCapMaxHp:1}})), A04:()=>a({tgt:'all'}),
 A05:()=>a(r({soul_cost:{max:1,flat:f()}})),A06:()=>h('status',st('bind')),A07:()=>h('status',st('curse',n(),3)),
 A08:()=>h('self_buff',{buff:{cut:n()},turns:3}),A09:()=>a({tgt:'all',...r({soul_cost:{max:3,require:1,each:n()}})}),
 A10:()=>h('status',{...st('doom',n(),3),...r({soul_doom:true})}),
 P01:()=>r({soul_on_kill:1}),P02:()=>({mod:{mag:n()}}),P03:()=>r({soul_dark_resist:n(),status_resist:{statuses:status,rate:n(1)}}),
 P04:()=>r({soul_ghost_damage:n()}),P05:()=>r({soul_paid_damage:n()}),P06:()=>r({soul_kill_mp:n()}),
 U01:()=>a({m:2.4,element:'dark',tgt:'all',...r({soul_cost:{max:3,each:.20},soul_ghost:{turns:3,bonus:0}})}),
 }};
 assert(definitions[job]?.[key],s.designId);return definitions[job][key]();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old);
  if (kind==='attack') effect.rules={...effect.rules,soul_formula:true,
    ...(effect.base==='mag'?{attack_reference:{weights:{mag:1},equipment:['spell',1]}}:{})};

  const description=[s.effectCandidate.target,s.effectCandidate.attribute,s.effectCandidate.tradeoff,l.multiplier&&'係数'+l.multiplier,
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);return {kind,effect,ap:l.ap,description};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.description,effect:{additional:true,...first.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,49);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 10,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
