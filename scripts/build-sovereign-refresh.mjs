import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const jobs=['sage','saint','overlord'];
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const live=await loadLiveData();
const elements=['fire','ice','wind','earth','thunder','water'];
function payload(s,l,old){
 const text=l.effectText??'',id=s.designId.slice(-3);
 const pct=(i=0)=>[...text.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)].map(x=>+x[1]/100)[i];
 const mul=()=>+/(\d+(?:\.\d+)?)倍/.exec(text)?.[1];
 const rr=(o,choose=false)=>({rules:{sovereign:o,...(choose?{choose_element:elements}:{})}});
 const p=o=>({kind:'passive',rules:{sovereign_passive:o}});
 const magic=(el, extra={},m=l.multiplier)=>({kind:'attack',base:'mag',m,element:el,tags:['active','magic'],...extra});
 const weapon=(extra={},m=l.multiplier)=>({kind:'attack',base:'weapon',m,weapons:s.effectCandidate.equipment==='斧'?['axe']:old?.effect.weapons??[],tags:['active','weapon','physical'],...extra});
 const support=(target,o,choose=false)=>({kind:target==='self'?'self_buff':target==='party'?'party_buff':'ally_buff',tags:['active','support','magic'],...rr({target,...o},choose)});
 const heal=(all=false)=>({kind:all?'heal_all':'heal',m:l.multiplier,base:'mnd',tags:['active','magic','heal']});
 const t={
 sage:{
 A01:()=>magic('none',rr({select:true},true)),A02:()=>magic('none'),
 A03:()=>magic('none',rr({select:true,alternating:mul()},true)),
 A04:()=>magic('none',rr({select:true,combine:true},true)),
 A05:()=>support('ally',{elementShield:l.multiplier},true),A06:()=>support('self',{magicMp:pct()}),
 A07:()=>support('self',{override:true},true),A08:()=>magic('none',{tgt:'all',...rr({select:true,combine:true},true)}),
 A09:()=>magic('none',rr({select:true,combine:true},true)),
 P01:()=>p({mixed:pct()}),P02:()=>({kind:'passive',mod:{mag:pct(),mp:pct()}}),
 P03:()=>p({magicMp:pct()}),P04:()=>p({historyResist:pct()}),P05:()=>p({paidMpRefund:pct()}),
 P06:()=>p({alternating:pct()}),P07:()=>p({magicWeaponMp:pct()}),P08:()=>p({mixed:pct(),singlePenalty:.30}),
 U01:()=>magic('none',{tgt:'all',...rr({select:true,combine:true,alternating:1.2},true)},3)
 },
 saint:{
 A01:()=>heal(),A02:()=>support('ally',{shield:l.multiplier}),A03:()=>magic('light'),
 A04:()=>support('ally',{cure:true}),A05:()=>heal(true),
 A06:()=>({kind:'revive',rate:pct(),...rr({revive:pct()})}),A07:()=>support('ally',{ward:pct()}),
 A08:()=>support('party',{healingReceived:pct(1)}),A09:()=>support('party',{revive:pct()}),
 P01:()=>p({heal:pct()}),P02:()=>({kind:'passive',mod:{mnd:pct(),res:pct()}}),P03:()=>p({healDown:pct()}),
 P04:()=>p({selfWard:pct()}),P05:()=>p({wardHp:pct()}),P06:()=>p({revive:pct(),healLow:pct(1)}),
 U01:()=>support('party',{revive:.50,healLiving:1.8,groupWard:true})
 },
 overlord:{
 A01:()=>weapon(),A02:()=>support('party',{weaponDamage:pct()}),
 A03:()=>weapon(rr({preceding:mul()})),A04:()=>({kind:'self_buff',buff:{cut:pct()},turns:3,tags:['active','support']}),
 A05:()=>support('ally',{nextWeapon:pct()}),
 A06:()=>weapon({element:'fire',tgt:'all',select_targets:true,target_limit:4}),
 A07:()=>weapon({element:'earth',tgt:'all'}),A08:()=>support('party',{physicalCut:pct()}),
 A09:()=>weapon(rr({formation:.10,limit:5})),
 P01:()=>({kind:'passive',mod:{str:pct(),hp:pct()}}),P02:()=>p({preceding:pct()}),
 P03:()=>p({partyPhysicalCut:pct()}),P04:()=>p({killRally:pct()}),P05:()=>p({partyFollowup:mul()}),
 P06:()=>p({partyWeapon:pct()}),
 U01:()=>weapon({tgt:'all',...rr({ultimateRally:.35,ultimatePen:.20})},2.6)
 }};
 assert(t[s.jobId]?.[id],s.designId);
 const o=t[s.jobId][id]();
 if(id==='U01')o.tags=['ultimate',...(o.tags??[]).filter(x=>x!=='active')];
 assert(!JSON.stringify(o).includes('null'),s.designId);
 if(o.kind==='attack')o.rules={...o.rules,sovereignFormula:true};
 return o;
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const old=live.skills.get(s.legacyEvidence.runtimeId);
 const ranks=s.levels.map(l=>{
  const {kind,...effect}=payload(s,l,old),e=s.effectCandidate;
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);
  const desc=[e.target,e.attribute,e.tradeoff,l.multiplier!=null?'係数'+l.multiplier:null,
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText??'')?l.effectText:null,
    effect.rules?.sovereign?.override?'試遊では次の自発攻撃魔法を選択した六元素に上書き':null
  ].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  return {kind,effect,ap:l.ap,desc};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind,cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.desc,effect:{additional:true,...first.effect},levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.desc}}))};
});
assert.equal(skills.length,50);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 15,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
