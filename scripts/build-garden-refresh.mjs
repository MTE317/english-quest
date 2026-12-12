import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['hexer','druid','cook'];
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const statuses=[...(await loadLiveData()).statusEffects.keys()];
const rule=(kind,garden,extra={})=>({kind,tags:['active','magic','support'],rules:{garden},...extra});
function payload(s,l) {
 const key=s.designId.slice(-3),t=l.effectText??'';
 const p=(i=0)=>{const x=Array.from(t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g),m=>Number(m[1])/100)[i];assert(Number.isFinite(x),s.designId);return x;};
 const number=regex=>{const x=Number(regex.exec(t)?.[1]);assert(Number.isFinite(x),s.designId);return x;};
 const attack=(elements,ex={})=>({kind:'attack',base:'mag',m:l.multiplier,tags:['active','magic'],elements,...ex});
 const debuff=(keys,all=false)=>rule('debuff',{target:all?'enemy_all':'enemy',debuff:{values:Object.fromEntries(keys.map(k=>[k,p()])),rate:p(1),turns:3}});
 const status=(id,rate,turns,target='enemy')=>rule('status',{target,status:{id,rate,turns}});
 const regen=(m,turns,target,ex={})=>rule(target==='party'?'party_buff':'ally_buff',{target,regen:{m,turns},...ex});
 const heal=(m,target,ex={})=>rule(target==='party'?'heal_all':'heal',{target,heal:m,...ex},{tags:['active','magic','support','healing']});
 const partyBuff=values=>rule('party_buff',{target:'party',buff:{values,turns:5},meal:true});
 const pass=garden_passive=>({kind:'passive',rules:{garden_passive}});
 const opts={
 hexer:{
 A01:()=>rule('utility',{target:'enemy',mark:{m:number(/MAG×(\d+(?:\.\d+)?)/),turns:3}}),
 A02:()=>attack(['dark','earth']), A03:()=>debuff(['str']), A04:()=>debuff(['mag']), A05:()=>debuff(['spd']),
 A06:()=>status('silence',p(),3), A07:()=>debuff(['def','res']), A08:()=>debuff(['str','mag'],true), A09:()=>status('curse',p(),3),
 P01:()=>pass({markPower:p()}), P02:()=>pass({debuffPower:p()}), P03:()=>pass({dotPower:p()}),
 P04:()=>pass({debuffTurns:number(/\+(\d+)行動/)}),
 P05:()=>({kind:'passive',rules:{status_resist:{statuses,rate:p()}}}),
 P06:()=>pass({debuffPower:p(),directDamage:-.25}),
 U01:()=>rule('utility',{target:'enemy_all',mark:{m:.5,turns:3},debuff:{values:{str:.3,mag:.3,def:.3,res:.3},rate:.85,turns:3}}),
 },
 druid:{
 A01:()=>regen(l.multiplier,3,'ally',{seed:{step:.15,extensions:3}}),
 A02:()=>attack(['earth']), A03:()=>attack(['water']),
 A04:()=>rule('ally_buff',{target:'ally',cultivate:{rate:p(),turns:3}}),
 A05:()=>({...status('bind',p(),2,'four_enemies'),tgt:'all',select_targets:true,target_limit:4}),
 A06:()=>regen(l.multiplier,3,'ally'),
 A07:()=>rule('self_buff',{target:'self',beast:{turns:3,def:p()}}),
 A08:()=>attack(['blunt'],{rules:{garden:{beastMultiplier:1.3}}}),
 A09:()=>attack(['blunt'],{tgt:'all',rules:{garden:{beastFear:{rate:p(),turns:3}}}}),
 A10:()=>regen(l.multiplier,3,'party'),
 P01:()=>pass({regenPower:p()}),P02:()=>pass({elementMagic:p()}),P03:()=>pass({beastCut:p()}),
 P04:()=>pass({regenTurns:number(/\+(\d+)回/)}),P05:()=>pass({beastDamage:p()}),P06:()=>pass({regenCut:p()}),
 P07:()=>pass({regenPower:p(),directHeal:-.3}),
 P08:()=>({kind:'passive',rules:{condition_damage:[{when:'target_type',types:['plant'],rate:p(),scope:'all'}]}}),
 U01:()=>regen(1.1,4,'party',{status:{id:'bind',rate:.9,turns:2,all:true}}),
 },
 cook:{
 A01:()=>rule('self_buff',{target:'self',prep:p()}),
 A02:()=>heal(l.multiplier,'ally',{meal:true}), A03:()=>partyBuff({str:p()}), A04:()=>partyBuff({def:p(),res:p()}),
 A05:()=>regen(l.multiplier,5,'party',{meal:true}),
 A06:()=>rule('party_buff',{target:'party',meal:true,extend:number(/\+(\d+(?:\.\d+)?)行動/)}),
 A07:()=>rule('party_buff',{target:'party',meal:true,resist:{rate:p(),turns:5,statuses}}),
 A08:()=>partyBuff({hp:p()}),
 A09:()=>rule('party_buff',{target:'party',meal:true,reserveHeal:l.multiplier}),
 P01:()=>pass({maxHpBuff:p()}),P02:()=>({kind:'passive',mod:{hp:p()}}),
 P03:()=>pass({mealTurns:number(/\+(\d+)行動/)}),P04:()=>pass({preparedMealPower:p()}),
 P05:()=>pass({healthyCut:p()}),P06:()=>pass({mealTurns:number(/\+(\d+(?:\.\d+)?)行動/),openingSpeed:-.3}),
 U01:()=>heal(2,'party',{meal:true,buff:{values:{str:.25,def:.25,res:.25},turns:5}}),
 }};
 assert(opts[s.jobId]?.[key],s.designId);
 const item=opts[s.jobId][key]();
 if(key==='U01')item.tags=[...new Set(['ultimate',...(item.tags??[]).filter(t=>t!=='active')])];
 return item;
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const ranks=s.levels.map(l=>{
  const {kind,elements,...effect}=payload(s,l),e=s.effectCandidate;
  const description=[e.target,e.attribute,e.tradeoff,l.multiplier!=null?'係数'+l.multiplier:null,
   !/^(基本攻撃／)?追加効果なし$/.test(l.effectText??'')?l.effectText:null].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  return {kind,elements,effect,description,ap:l.ap};
 });
 const a=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:a.kind,...(a.elements?{elements:a.elements}:{}),
  cost:s.capacity??0,mp:s.baseMp??0,apToLearn:s.ap.learn,description:a.description,effect:{additional:true,...a.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,51);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 9,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
