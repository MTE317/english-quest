import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const jobs=['astrologer','beastmaster','merchant'];
function effect(skill,level){
  const key=skill.designId.slice(-3),t=level.effectText;
  const n=(i=0)=>{const v=[...t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)][i];assert(v,skill.designId);return +v[1]/100;};
  const m=level.multiplier;
  const rule=rules=>({rules});
  const utility=(target,payload,tags=['active','support'])=>({kind:target==='self'?'self_buff':target==='enemy'?'utility':target==='allies'?'party_buff':'ally_buff',
    tags,rules:{horizon:{target,...payload}}});
  const star=(target,payload)=>utility(target,payload,['active','magic','support']);
  const attack=(base,element,other={})=>({kind:'attack',base,m,tags:['active',base==='mag'?'magic':'physical',...(base==='weapon'?['weapon']:[])],
    ...(element?{element,elements:[element]}:{}),...other});
  const companion=(element)=>attack('phys',element,{rules:{horizon_pet_strike:true,requires_companion:true,no_weapon_power:true,sea_formula:true,attack_reference:{weights:{str:1},equipment:['common',0]}}});
  const astrologer={
    A01:()=>star('enemy',{forecast:'attack',m}),
    A02:()=>star('ally',{forecast:'shield',m,turns:3}),
    A03:()=>attack('mag','none'),A04:()=>star('ally',{forecast:'heal',m}),A05:()=>attack('mag','light'),
    A06:()=>star('resource',{accelerate:true}),A07:()=>star('resource',{redirect:true}),
    A08:()=>star('ally',{guide:n()}),A09:()=>star('enemies',{forecast:'attack_all',m}),
    P01:()=>rule({first_spd:n()}),P02:()=>({mod:{mag:n()}}),P03:()=>rule({horizon_forecast_attack:n()}),
    P04:()=>rule({horizon_forecast_support:n()}),P05:()=>rule({horizon_forecast_cut:n()}),
    P06:()=>rule({horizon_telegraphed_damage:n()}),
    U01:()=>star('self',{starUltimate:true}),
  };
  const beastmaster={
    A01:()=>utility('self',{pet:true}),A02:()=>attack('weapon',null,{weapons:['whip'],rules:{sea_fixed:['blunt']},elements:['blunt']}),
    A03:()=>companion('blunt'),A04:()=>companion('wind'),
    A05:()=>utility('ally',{petGuard:true}),A06:()=>utility('pet',{petHeal:m},['active','magic','support']),
    A07:()=>attack('weapon',null,{weapons:['whip'],rules:{horizon_pet_follow:.5}}),
    A08:()=>({kind:'status',tgt:'all',target_limit:4,select_targets:true,tags:['active','physical'],st:['fear',n()],status_turns:3}),
    A09:()=>companion('blunt'),
    P01:()=>rule({horizon_pet_damage:n()}),P02:()=>({mod:{str:n()}}),
    P03:()=>rule({horizon_pet_hp:n()}),P04:()=>rule({horizon_pet_guard_cut:n()}),
    P05:()=>rule({horizon_pet_fear:n()}),P06:()=>rule({horizon_pet_normal_follow:+t.match(/(\d+(?:\.\d+)?)倍/)[1]}),
    P07:()=>({weapons:['whip'],...rule({horizon_multi_damage:n()})}),
    U01:()=>attack('weapon',null,{m:3,weapons:['sword','greatsword','katana','dagger','axe','spear','bow','hammer','fist','gun','whip','scythe'],
      rules:{horizon_pet_follow:2,horizon_pet_restore:true}}),
  };
  const merchant={
    A01:()=>utility('ally',{mp:'generate',rate:n()},['active','support','supply']),
    A02:()=>utility('ally',{mp:'transfer',rate:n()},['active','support','supply']),
    A03:()=>utility('ally',{mp:'discount',rate:n(),turns:3}),A04:()=>utility('allies',{mp:'discount',rate:n(),turns:3}),
    A05:()=>utility('ally',{mp:'ticket',rate:n()}),A06:()=>attack('weapon',null,{weapons:['sword','dagger','hammer']}),
    A07:()=>utility('allies',{mp:'generate',rate:n()},['active','support','supply']),
    P01:()=>rule({horizon_supply_boost:n()}),P02:()=>({mod:{mp:n()}}),P03:()=>rule({mp_save:[{tag:'supply',rate:n()}]}),
    P04:()=>rule({horizon_low_mp_save:n()}),P05:()=>rule({horizon_party_mp_save:n()}),
    P06:()=>rule({horizon_thrift:{rate:n(),penalty:.2}}),
    U01:()=>utility('allies',{mp:'generate',rate:.35},['ultimate','support','supply']),
  };
  const f={astrologer,beastmaster,merchant}[skill.jobId][key];assert(f,skill.designId);return f();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
  const ranks=s.levels.map(l=>{
    const {kind,elements,...payload}=effect(s,l),e=s.effectCandidate;
    assert(Object.values(payload).every(x=>x!==undefined),s.designId);
    const description=[e.target,e.attribute,e.tradeoff,l.multiplier&&'係数'+l.multiplier,
      !/^基本攻撃／追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
    return {kind,elements,payload,ap:l.ap,description};
  });
  const first=ranks[0];
  return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,apToLearn:s.ap.learn,
    description:first.description,...(first.elements&&{elements:first.elements}),effect:{additional:true,...first.payload},
    levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.payload,description:r.description}}))};
});
assert.equal(skills.length,47);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 11,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
