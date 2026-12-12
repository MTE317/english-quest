// Build the first additional-job refresh from #515 authored rows. Requires a
// master produced by game/verification/combat-stage7/master.py; no live writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';

const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const live=await loadLiveData();
const jobs=['paladin','berserker','samurai'];
const statuses=[...live.statusEffects.keys()];
const pct=t=>Number(/[-+×]?([0-9]+(?:\.[0-9]+)?)(?:%|pt)/.exec(t)?.[1])/100;
const factor=t=>Number(/([0-9]+(?:\.[0-9]+)?)倍/.exec(t)?.[1]);
const checked=x=>{assert(Number.isFinite(x));return x;};
const buff=(extras={})=>({kind:'self_buff',tgt:'self',...extras});
const rule=rules=>({rules});
const blessing=(level,extras={})=>rule({blessing:{m:checked(level.multiplier),turns:3,...extras}});
function payload(s,l,old){
  const id=s.designId.slice(3), [job,suffix]=id.split('-'), e=s.effectCandidate, t=l.effectText;
  const n=()=>checked(pct(t));
  const f=()=>checked(factor(t));
  const W=()=>({kind:'attack',base:'weapon',m:checked(l.multiplier),weapons:
    {'鎚':['hammer'],'刀':['katana'],'斧・大剣':['axe','greatsword']}[e.equipment]??old.effect.weapons,
    ...(e.attribute!=='武器100%'?{element:{光:'light',打撃:'blunt',土:'earth',炎:'fire',斬撃:'slash',雷:'thunder'}[e.attribute.match(/固定(.+?)50%/)?.[1]]}:{}),
  });
  const patterns={
    paladin:{
      A01:W,
      A02:()=>({kind:'ally_buff',tags:['active','magic','blessing'],...blessing(l)}),
      A03:()=>({kind:'ally_buff',tags:['active','magic','blessing'],...blessing(l,{counter:{m:f(),element:'light',base:'phys'}})}),
      A04:()=>({...W(),...rule({cleanse_buffs:{count:1,requires_damage:false}})}),
      A05:()=>({kind:'ally_buff',tags:['active','magic','blessing'],...blessing(l,{refresh:true})}),
      A06:()=>({kind:'party_buff',tags:['active','magic'],...rule({status_resist:{statuses,rate:n(),turns:3}})}),
      A07:()=>({kind:'party_buff',tags:['active','magic','blessing'],...blessing(l)}),
      A08:()=>({kind:'heal',base:'mnd',m:checked(l.multiplier),tags:['active','magic','healing'],
        buff:{cut:n()},turns:3}),
      A09:()=>({...W(),...rule({blessed_multiplier:f()})}),
      P01:()=>rule({blessing_break_heal:n()}),
      P02:()=>rule({protection_power:n()}),
      P03:()=>rule({status_resist:{statuses,rate:n()}}),
      P04:()=>rule({entry_barrier:{rate:n(),turns:3}}),
      P05:()=>({offhand_types:['small_shield','shield','great_shield'],...rule({condition_cut:[{scope:'magic',rate:n()}]})}),
      P06:()=>rule({condition_damage:[{when:'target_type',types:['undead'],scope:'all',rate:n()}]}),
      U01:()=>({kind:'party_buff',tags:['ultimate','magic','blessing'],...rule({blessing:{m:2,turns:3,break_heal:.15}})}),
    },
    berserker:{
      A01:W,
      A02:()=>({...W(),tgt:'all'}),
      A03:()=>buff({buff:{str:n(),'down:def':.3},turns:3,...rule({calm_removable:true})}),
      A04:()=>({...W(),...rule({spend_anger_multiplier:n()})}),
      A05:()=>buff(rule({refresh_calm:true})),
      A06:()=>({...W(),st:['burn',n()],status_turns:3}),
      A07:()=>({...W(),defign:n()}),
      A08:()=>({...W(),tgt:'all',select_targets:true,target_limit:4}),
      P01:()=>rule({anger:{max:3,damage:n(),refresh:true}}),
      P02:()=>({mod:{str:n()}}),
      P03:()=>rule({two_handed_single:n()}),
      P04:()=>rule({hit_weapon_next:n()}),
      P05:()=>({mod:{str:n(),def:-.3}}),
      P06:()=>({dual_wield_types:['axe']}),
      U01:()=>buff({buff:{str:.25,cut:-.2},turns:3,...rule({after_weapon_buff:{damage:.8,received:0,turns:3}})}),
    },
    samurai:{
      A01:()=>buff(rule({stance:{mode:'attack',values:{crt:.1},weaponDamage:n(),turns:3}})),
      A02:()=>buff(rule({stance:{mode:'guard',values:{cut:n()},turns:3,counter:{m:f(),element:'slash',direct:true}}})),
      A03:()=>({...W(),crt:n(),st:['bleed',.2],status_turns:3}),
      A04:W,
      A05:()=>buff(rule({counter:{m:f(),element:'slash',direct:true,turns:1,once:true,untilHit:true}})),
      A06:()=>({...W(),tgt:'all',select_targets:true,target_limit:2}),
      A07:()=>buff(rule({next_accuracy:{rate:n(),nextDirect:true}})),
      A08:()=>({...W(),...rule({stance_multiplier:f()})}),
      P01:()=>rule({stance_switch:{minimum_actions:0,rate:n(),nextDirect:true}}),
      P02:()=>({weapons:['katana'],mod:{crt:n()}}),
      P03:()=>rule({condition_damage:[{elements:['thunder'],scope:'all',rate:n()}]}),
      P04:()=>rule({guard_counter_bonus:n()}),
      P05:()=>({mod:{crit_dmg:n()},...rule({refresh_accuracy_penalty:.1})}),
      P06:()=>({dual_wield_types:['katana']}),
      P07:()=>rule({selected_normal_crit:n()}),
      U01:()=>({kind:'attack',base:'weapon',m:3.5,element:'slash',weapons:old.effect.weapons,
        ...rule({attack_stance_multiplier:1.5,guard_party_buff:{values:{cut:.4},turns:3}})}),
    }
  };
  assert(patterns[job]?.[suffix],s.designId);
  return patterns[job][suffix]();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
  const old=live.skills.get(s.legacyEvidence.runtimeId);
  const ranks=s.levels.map(l=>{
    const {kind,...effect}=payload(s,l,old);
    if(effect.rules?.after_weapon_buff && kind==='self_buff'){
      // Single effect row owns both the weapon buff and signed damage modifier.
      effect.rules.after_weapon_buff.values=effect.buff;
      delete effect.buff;
    }
    assert(Object.values(effect).every(x=>x!==undefined),s.designId);
    return {kind,description:l.effectText,ap:l.ap,effect};
  });
  const first=ranks[0];
  const target=s.effectCandidate.target??'';
  const notes=[target,s.effectCandidate.attribute,s.effectCandidate.tradeoff]
    .filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）');
  const description=r=>[...notes,r.effect.m!=null?`威力${r.effect.m}倍`:null,
    r.description==='基本攻撃／追加効果なし'?null:r.description].filter(Boolean).join('。')+'。';
  return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',
    cost:s.capacity??0,mp:s.baseMp??0,apToLearn:s.ap.learn,description:description(first),effect:{additional:true,...first.effect},
    levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:description(r)}}))};
});
assert.equal(skills.length,47);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 3,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'
  +skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
