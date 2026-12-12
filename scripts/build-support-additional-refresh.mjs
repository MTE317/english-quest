import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const jobs={elementalist:21,shrine_maiden:19,dancer:16};
const terrain=['wind','earth','water'], attributes=['slash','pierce','blunt','fire','ice','wind','earth','thunder','water','light','dark','none'];
function compile(s,l) {
  const [,job,id]=/^V2-(\w+)-([APU]\d+)$/.exec(s.designId),t=l.effectText;
  const all=['味方全体','敵全体','個別対象全体'].includes(s.effectCandidate.target);
  const tgt=s.effectCandidate.target==='自身'?'self':all?'all':'single';
  const match=(regex,i=1)=>{const n=Number(regex.exec(t)?.[i]);assert(Number.isFinite(n),s.designId);return n;};
  const n=(i=0)=>{const v=[...t.matchAll(/([0-9]+(?:\.[0-9]+)?)(%|pt)/g)][i]?.[1];assert(v!=null,s.designId);return Number(v)/100;};
  const m=()=>{assert(Number.isFinite(l.multiplier),s.designId);return l.multiplier;};
  const d=()=>match(/(\d+)(?:対象)?行動/);
  const pack=(kind,rules={},more={})=>({kind,tgt,tags:[id[0]==='U'?'ultimate':id[0]==='P'?'passive':'active','magic',
    ...(job==='dancer'&&id[0]!=='P'?['support_dance']:[]),...(kind==='heal'?['healing']:[])],
    ...more,rules:{...more.rules,support_refresh:rules}});
  const attack=(element,r={},power=m(),more={})=>pack('attack',r,{base:'mag',m:power,
    ...(Array.isArray(element)?{authoredElements:element}:element?{element}:{}),...more});
  const buff=r=>pack(tgt==='self'?'self_buff':all?'party_buff':'ally_buff',r);
  const pass=(r,extra)=>pack('passive',r,extra);
  if(job==='elementalist'){
    if(['A01','A02','A03'].includes(id))return buff({field:{element:terrain[+id.slice(1)-1],rate:n(),resist:n(1),turns:d()}});
    if(['A04','A05','A06'].includes(id))return attack(terrain[+id.slice(1)-4]);
    if(id==='A07')return buff({fieldResist:n(),turns:d()});
    if(id==='A08')return attack(null,{releaseField:true});
    if(id==='A09')return attack(terrain);
    if(id==='A10')return pack('debuff',{erosion:n(),chance:n(1),turns:d()},{rules:{choose_element:attributes.filter(el=>el!=='none')}});
    if(id==='A11')return attack('water');
    if(id==='A12')return pack('party_buff',{barrier:{m:m(),scope:'element',turns:d()}},{rules:{choose_element:attributes}});
    if(id==='P01')return pass({fieldDamage:n()});
    if(id==='P02')return pass({terrainMagic:n()});
    if(id==='P03')return pass({fieldTurns:d()});
    if(id==='P04')return pass({elementMp:n()});
    if(['P05','P06','P07'].includes(id))return pass({elementDamage:{element:terrain[+id.slice(1)-5],rate:n()}});
    if(id==='P08')return pass({}, {rules:{condition_damage:[{when:'target_type',types:['spirit'],scope:'all',rate:n()}]}});
    if(id==='U01'){
      assert.equal(t,'M×2.8、風土水から選択、場と同属性×1.25、全体該当属性耐性+40pt・3行動');
      return attack(null,{fieldMatchMultiplier:1.25,elementResist:.4,turns:3},2.8,{rules:{choose_element:terrain}});
    }
  }
  if(job==='shrine_maiden'){
    if(id==='A01')return buff({statusResist:n(),turns:d(),kagura:true});
    if(id==='A02')return buff({cure:'general',count:1,elementResist:n(),element:'water',turns:d(),shrineSupport:true});
    if(id==='A03')return attack('light');
    if(id==='A04')return buff({regen:m(),turns:d(),kagura:true});
    if(id==='A05')return buff({values:{res:n()},turns:d(),kagura:true});
    if(id==='A06')return buff({cure:'general',count:match(/(\d+)種/),shrineSupport:true});
    if(id==='A07')return buff({barrier:{m:m(),scope:'magic',turns:d()}});
    if(id==='A08')return attack('light',{},m(),{st:['silence',n()],status_turns:d()});
    if(id==='A09')return pack('revive',{}, {frac:n()});
    if(id==='A10')return buff({prevent:true,turns:d(),shrineSupport:true});
    if(id==='A11')return buff({values:{mnd:n()},turns:d()});
    if(id==='A12')return buff({cure:'doom',count:1,shrineSupport:true});
    if(id==='P01')return pass({cureHeal:n()});
    if(id==='P02')return pass({}, {mod:{mnd:n(),res:n()}});
    if(id==='P03')return pass({shrinePower:n()});
    if(id==='P04')return pass({entryRes:{rate:n(),turns:d()}});
    if(id==='P05')return pass({statusTurns:d()});
    if(id==='P06')return pass({preventHeal:n()});
    if(id==='U01'){
      assert.equal(t,'一般異常・石化・死の宣告解除、異常耐性+60pt、H×0.5継続3回');
      return buff({cure:'all',statusResist:.6,regen:.5,turns:3,shrineSupport:true});
    }
  }
  if(job==='dancer'){
    if(id==='A01'||id==='A08')return attack(id==='A01'?'wind':'water',{dance:'attack'});
    if(id==='A02'||id==='A06')return buff({nextDamage:n(),previousDance:id==='A06',dance:'attack'});
    if(id==='A03')return pack('status',{dance:'attack'},{st:['charm',n()],status_turns:d()});
    if(id==='A04')return pack('heal',{dance:'guard'},{base:'mnd',m:m()});
    if(id==='A05')return buff({values:{spd:n()},turns:d(),dance:'speed'});
    if(id==='A07')return buff({values:{eva:n()},turns:d(),dance:'guard'});
    if(id==='A09')return buff({danceFinish:true,previousDance:true,turns:d()});
    if(id==='P01')return pass({dancePower:n()});
    if(id==='P02')return pass({}, {mod:{spd:n()}});
    if(id==='P03')return pass({danceVariety:n()});
    if(id==='P04')return pass({charmRate:n()});
    if(id==='P05')return pass({}, {rules:{mp_save:[{tag:'support_dance',rate:n()}]}});
    if(id==='P06')return pass({}, {weapons:['fan'],mod:{spd:n(),eva:n(1)}});
    if(id==='U01'){
      assert.equal(t,'SPD+50%、回避+20pt、与ダメージ+25%・3行動');
      return buff({values:{spd:.5,eva:.2,dmg:.25},turns:3,dance:'speed'});
    }
  }
  throw new Error(s.designId);
}
const skills=master.skills.filter(s=>Object.hasOwn(jobs,s.jobId)).map(s=>{
  assert.equal(s.ap.prerequisites.length,0);
  const ranks=s.levels.map(l=>{const {kind,authoredElements,...effect}=compile(s,l);return {kind,authoredElements,effect,l};});
  assert(ranks.every(r=>r.kind===ranks[0].kind),s.designId);
  const description=r=>[s.effectCandidate.target,s.effectCandidate.attribute,
    r.l.multiplier!=null?`倍率${r.l.multiplier}`:null,r.l.effectText==='基本攻撃／追加効果なし'?null:r.l.effectText]
    .filter(x=>x&&x!=='—').join('。')+'。';
  const f=ranks[0];
  return {id:s.designId,name:s.name,stage:+s.designId.slice(-2),kind:f.kind,elements:f.authoredElements??[],cost:s.capacity??0,
    mp:s.baseMp??0,apToLearn:s.ap.learn,description:description(f),effect:{additional:true,...f.effect},
    levels:ranks.slice(1).map(r=>({ap:r.l.ap,effect:{...r.effect,description:description(r)}}))};
});
for(const [id,count] of Object.entries(jobs))assert.equal(skills.filter(s=>s.id.startsWith(`V2-${id}-`)).length,count);
const grades=Object.fromEntries(Object.keys(jobs).map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 4,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
