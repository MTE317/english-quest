import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const jobs=['witch','apothecary','onmyoji','summoner'];
const elements={氷:'ice',闇:'dark',光:'light',炎:'fire',土:'earth',水:'water',風:'wind'};
const poison=['poison','toxic'];
const control=['sleep','paralysis','freeze','stun','bind','fear','silence','seal','blind','confusion','taunt','weaken'];
function payload(s,l){
 const key=s.designId.slice(-3),t=l.effectText,e=s.effectCandidate;
 const n=(i=0)=>{const v=[...t.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)][i];assert(v,s.designId);return +v[1]/100;};
 const f=()=>{const v=t.match(/(?:×(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)倍)/);assert(v,s.designId);return +(v[1]??v[2]);};
 const rule=rules=>({rules});
 const tags=(...extra)=>['active','magic',...extra];
 const attack=(els=Object.entries(elements).filter(([jp])=>e.attribute?.includes(jp)).map(([,id])=>id),extra={})=>
   ({kind:'attack',base:'mag',m:l.multiplier,tgt:e.target==='敵全体'?'all':'single',elements:els,tags:tags(),...extra});
 const status=(id,turns=3,magic=true)=>({kind:'status',st:[id,n()],status_turns:turns,tags:magic?tags():['active','support']});
 const support=(type,rules={},extra={})=>({kind:type,tags:tags('support'),...extra,...rule(rules)});
 const heal=(all,rules={},extra={})=>({kind:all?'heal_all':'heal',base:'mnd',m:l.multiplier,tags:tags('support','healing'),...extra,...rule(rules)});
 const rates=(statuses,rate=n(),magic=false)=>rule({arcana_status_rate:{statuses,rate,magic}});
 const part=(elements,rate=n(),magic=false)=>rule({arcana_part:{elements,rate,magic}});
 const slayer=type=>rule({condition_damage:[{when:'target_type',types:[type],rate:n(),scope:'all'}]});
 const mp=tag=>rule({mp_save:[{tag,rate:n()}]});
 const witch={
  A01:()=>attack(),A02:()=>support('self_buff',{familiar:{charges:3,turns:3,power:.3,refresh:true}}),
  A03:()=>attack(undefined,{st:['blind',n()],status_turns:3}),A04:()=>status('freeze',2),
  A05:()=>attack(['none'],{m:.8,st:['poison',.4],status_turns:3,...rule({refresh_familiar_command:true})}),
  A06:()=>attack(undefined,{st:['toxic',n()],status_turns:3}),
  A07:()=>support('ally_buff',{refresh_requires_familiar:true,arcana_barrier:{m:l.multiplier,turns:3}}),
  A08:()=>attack(),A09:()=>attack(undefined,rule({refresh_spend_familiar:true})),
  P01:()=>rule({refresh_familiar_power:n()}),P02:()=>({mod:{mag:n()}}),P03:()=>part(['dark']),
  P04:()=>rule({refresh_familiar_cut:n()}),P05:()=>rates(null,n(),true),P06:()=>rates(poison,n(),true),
  P07:()=>rule({arcana_status_rate:{rate:n()},arcana_magic_penalty:.25}),P08:()=>slayer('fairy'),
  U01:()=>support('self_buff',{familiar:{charges:3,turns:3,power:.6,refresh:true,elements:['ice','dark'],damage:.4,status:.5}}),
 };
 const apothecary={
  A01:()=>heal(false),A02:()=>support('cure',{arcana_cure:{ids:poison,limit:2}}),
  A03:()=>support('cure',{arcana_cure:{ids:control,limit:+t.match(/異常(\d+)/)[1]}}),
  A04:()=>support('ally_buff',{arcana_prevent:{rate:n(),turns:3}}),
  A05:()=>({kind:'attack',base:'weapon',m:l.multiplier,elements:['pierce'],weapons:['dagger'],st:['poison',n()],status_turns:3,tags:['active','physical','weapon']}),
  A06:()=>status('toxic',3,false),A07:()=>support('ally_buff',{regen:{m:l.multiplier,trigger:'end',turns:3}}),
  A08:()=>heal(false,{arcana_low_heal:1.25}),A09:()=>support('self_buff',{arcana_prep:{kind:'prescription',m:1+n()}}),
  A10:()=>support('debuff',{arcana_poison_amp:n()}),P01:()=>rule({arcana_cure_speed:n()}),P02:()=>rule({arcana_poison_dot:n()}),
  P03:()=>rule({arcana_low_target_healing:n()}),P04:()=>mp('prescription'),P05:()=>rule({arcana_prevent_power:n()}),
  P06:()=>rates(poison),P07:()=>slayer('insect'),
  U01:()=>heal(true,{arcana_cure:{limit:99},arcana_prevent:{rate:.4,turns:3}},{m:2.2}),
 };
 const onmyoji={
  A01:()=>attack(),A02:()=>attack(),A03:()=>support('ally_buff',{}, {buff:{res:n()},turns:3}),
  A04:()=>attack(undefined,rule({cleanse_buffs:{count:1,requires_damage:true}})),A05:()=>status('seal'),
  A06:()=>attack(),A07:()=>attack([],rule({choose_element:['light','dark'],arcana_alternate:f()})),
  A08:()=>status('silence'),A09:()=>attack(),A10:()=>status('weaken'),
  P01:()=>rule({arcana_alternate_damage:n()}),P02:()=>part(['light','dark'],n(),true),P03:()=>rule({arcana_protection:n()}),
  P04:()=>mp('talisman'),P05:()=>rule({arcana_resist:{elements:['light','dark'],rate:n()}}),
  P06:()=>rates(['silence','seal']),P07:()=>part(['light']),P08:()=>slayer('ghost'),
  U01:()=>attack(['light','dark'],{m:2.5,tgt:'all',...rule({arcana_banish:true,cleanse_buffs:{count:1,requires_damage:false}})}),
 };
 const summoner={
  A01:()=>attack([],rule({choose_element:['fire','earth','water']})),A02:()=>attack(),
  A03:()=>attack(undefined,rule({arcana_barrier:{m:.4,turns:3,all:true}})),A04:()=>heal(true),
  A05:()=>support('party_buff',{arcana_barrier:{m:l.multiplier,turns:3,all:true}}),
  A06:()=>support('self_buff',{arcana_prep:{kind:'summon',m:f()}}),
  A07:()=>attack([],rule({choose_element:['fire','earth','water']})),A08:()=>attack(),
  A09:()=>attack(undefined,rule({attack_after:{rate:n(1),debuff:{spd:n()},turns:3}})),
  P01:()=>rule({arcana_summon_power:n()}),P02:()=>({mod:{mag:n(),mp:n()}}),P03:()=>mp('summon'),
  P04:()=>rule({arcana_summon_cut:n()}),P05:()=>rule({arcana_costly_summon:n()}),
  P06:()=>rule({arcana_overcast:{power:n(),cost:.4}}),P07:()=>slayer('divine_beast'),
  U01:()=>attack([],{tgt:'all',m:2.8,...rule({choose_mode:['fire','earth','water'],arcana_trinity:true})}),
 };
 const pattern={witch,apothecary,onmyoji,summoner}[s.jobId][key];assert(pattern,s.designId);const out=pattern();
 if(key.startsWith('A')){
  const category=s.jobId==='apothecary'&&key!=='A09'?'prescription':s.jobId==='onmyoji'?'talisman':s.jobId==='summoner'&&key!=='A06'?'summon':null;
  if(category)out.tags=[...(out.tags??tags()),category];
 }
 return out;
}
const notes={'V2-apothecary-P01':'試遊では治療成功後、次の行動までSPDに反映（行動順は遡及しない）',
 'V2-summoner-U01':'炎＝敵全体攻撃、土＝味方全体障壁、水＝味方全体回復','V2-witch-A05':'使い魔の反応枠と残回数を1回消費'};
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
 const ranks=s.levels.map(l=>{
  const {kind,elements,...effect}=payload(s,l),e=s.effectCandidate;
  const description=[e.target,e.attribute,e.tradeoff,l.multiplier&&'係数'+l.multiplier,notes[s.designId],
    !/^(基本攻撃／)?追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
  assert(Object.values(effect).every(x=>x!==undefined),s.designId);
  return {kind,elements,effect,ap:l.ap,description};
 });
 const first=ranks[0];
 return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,
  apToLearn:s.ap.learn,description:first.description,...(first.elements&&{elements:first.elements}),effect:{additional:true,...first.effect},
  levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.effect,description:r.description}}))};
});
assert.equal(skills.length,72);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 6,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
