import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const jobs=['executioner','pirate','spellblade'];
const melee=['sword','greatsword','katana','dagger','axe','spear','bow','hammer','fist','gun','whip','scythe'];
const sourceWeapons={executioner:['axe','scythe'],pirate:['axe','sword'],spellblade:['sword','katana']};
function payload(s,l){
  const key=s.designId.slice(-3),t=l.effectText,job=s.jobId;
  const values=[...t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)].map(x=>+x[1]/100);
  const n=(i=0)=>{assert(Number.isFinite(values[i]),s.designId);return values[i];};
  const x=()=>{const m=t.match(/(?:×(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)倍)/);assert(m,s.designId);return +(m[1]??m[2]);};
  const rule=rules=>({rules});
  const atk=(fixed=[],rules={},extra={})=>({kind:'attack',base:'weapon',m:l.multiplier,
    tags:['active','physical','weapon'],weapons:sourceWeapons[job],...(fixed.length?{elements:fixed}:{}),
    rules:{...rules,...(fixed.length?{sea_fixed:fixed}:{})},...extra});
  const buff=(rules={},extra={})=>({kind:'self_buff',tags:['active','physical','support'],...extra,...rule(rules)});
  const status=(multi=false)=>({kind:'status',tags:['active','physical'],st:['fear',n()],status_turns:3,
    ...(multi?{tgt:'all',target_limit:4,select_targets:true,weapons:['gun']}:{})});
  const limit4={tgt:'all',target_limit:4,select_targets:true};
  const cond=(when,extra={},scope='all')=>rule({condition_damage:[{when,rate:n(),scope,...extra}]});
  const slayer=type=>cond('target_type',{types:[type]});
  const seaParty=(weapon,turns)=>buff({sea_party_weapon:{rate:weapon,turns}},{kind:'party_buff'});
  const enchant=element=>({kind:'self_buff',tags:['active','magic','support','enchant'],weapons:melee,
    rules:{enchant:{element,turns:3},sea_enchant:true}});
  const rune=(rules={},extra={})=>atk([],{adaptive_enchant:true,...rules},extra);
  const executioner={
    A01:()=>atk(),A02:()=>atk(['slash'],{},{st:['bleed',n()],status_turns:3}),
    A03:()=>buff({sea_preparation:{crit:n(),m:x()}}),A04:()=>atk([],{},limit4),A05:()=>atk(['dark']),
    A06:()=>status(),A07:()=>atk(['slash'],{sea_hp_power:[{threshold:.3,m:1.5},{threshold:.5,m:1.25}]}),
    A08:()=>atk([],{kill_followup:{m:x(),inheritElements:true}}),
    P01:()=>cond('target_hp_below',{threshold:.3}),P02:()=>rule({sea_single_weapon:n()}),
    P03:()=>cond('target_status',{statuses:['bleed']}),P04:()=>rule({sea_own_next_attack:n()}),
    P05:()=>({weapons:['scythe'],...rule({status_rate:[{statuses:['bleed'],rate:n()}]})}),
    P06:()=>rule({sea_bleed_follow:x()}),P07:()=>slayer('giant'),
    U01:()=>atk([],{sea_hp_power:[{threshold:.3,m:1.8}]},{m:3,weapons:melee}),
  };
  const pirate={
    A01:()=>atk([],{sea_opening_power:x()}),A02:()=>seaParty(n(),1),
    A03:()=>atk(['water']),A04:()=>status(true),
    A05:()=>atk([],{attack_after:{rate:n(1),debuff:{def:n()},turns:3}}),
    A06:()=>buff({}, {buff:{spd:n()},turns:3}),A07:()=>atk([],{cleanse_buffs:{count:1,requires_damage:true}}),
    A08:()=>atk(['water'],{sea_own_kill_power:x()},{tgt:'all'}),
    A09:()=>atk(['ice'],{attack_after:{rate:n(1),debuff:{spd:n()},turns:3}}),
    P01:()=>rule({sea_kill_str:n()}),P02:()=>({mod:{str:n(),hp:n()}}),P03:()=>rule({sea_opening_damage:n()}),
    P04:()=>rule({sea_resist:{elements:['water','wind'],rate:n()}}),
    P05:()=>rule({sea_ally_next_attack:n()}),P06:()=>slayer('aquatic'),
    U01:()=>atk(['water'],{sea_party_weapon:{rate:.25,turns:3}},{m:2.5,tgt:'all',weapons:melee}),
  };
  const spellblade={
    A01:()=>enchant('fire'),A02:()=>enchant('ice'),A03:()=>enchant('thunder'),
    A04:()=>rune(),A05:()=>rune({weak_damage:n(),sea_formula:true}),
    A06:()=>buff({enchant_guard:{rate:n(),turns:3,attributeResistance:true}}),
    A07:()=>rune({sea_release_enchant:true}),A08:()=>rune({},{hits:[.5,.5]}),
    A09:()=>atk(['fire','ice','thunder'],{},limit4),A10:()=>enchant('water'),
    P01:()=>rule({sea_enchanted_weapon:n()}),P02:()=>rule({sea_rune_damage:n()}),
    P03:()=>({mod:{str:n(),mag:n()}}),P04:()=>rule({mp_save:[{tag:'enchant',rate:n()}]}),
    P05:()=>rule({sea_enchant_extend:+t.match(/\+(\d+)行動/)[1]}),
    P06:()=>rule({sea_matched_part:n()}),P07:()=>rule({sea_mixed_damage:n()}),
    U01:()=>rune({sea_formula:true,sea_enchanted_power:1.4,
      attack_reference:{weights:{weaponAbility:.5,mag:.5},equipment:['weapon',1]}},{m:3.6,weapons:melee}),
  };
  const handler={executioner,pirate,spellblade}[job][key];assert(handler,s.designId);
  const out=handler();
  if(job==='pirate'&&key==='A02')out.rules.sea_first_round=true;
  if(job==='spellblade'&&out.kind==='attack')out.tags.push('spellblade');
  return out;
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
  const ranks=s.levels.map(l=>{
    const {kind,elements,...effect}=payload(s,l);
    assert(Object.values(effect).every(x=>x!==undefined),s.designId);
    const e=s.effectCandidate, parts=[e.target,e.attribute,l.multiplier&&'係数'+l.multiplier,
      !/^基本攻撃／追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—');
    return {kind,elements,effect,ap:l.ap,description:parts.join('。')+'。'};
  });
  const first=ranks[0];
  return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,
    mp:s.baseMp??0,apToLearn:s.ap.learn,description:first.description,...(first.elements&&{elements:first.elements}),
    effect:{additional:true,...first.effect},levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,50);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 8,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
