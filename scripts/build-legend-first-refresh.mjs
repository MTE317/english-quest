import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const master=JSON.parse(readFileSync(process.argv[2],'utf8'));
const jobs=['hero','demon_lord','sword_saint'];
function effect(skill,level){
  const k=skill.designId.slice(-3),text=level.effectText,m=level.multiplier;
  const pct=(i=0)=>{const hit=[...text.matchAll(/(\d+(?:\.\d+)?)(?:%|pt)/g)][i];assert(hit,skill.designId);return +hit[1]/100;};
  const times=(i=0)=>{const hit=[...text.matchAll(/(\d+(?:\.\d+)?)倍/g)][i];assert(hit,skill.designId);return +hit[1];};
  const rule=legendFirst=>({rules:{legendFirst}});
  const W=(options={},m2=m,fixed=null,weapons)=>({kind:'attack',base:'weapon',m:m2,tags:['active','weapon','physical'],
    ...(weapons&&{weapons}),...(fixed&&{elements:[fixed]}),rules:{...(fixed&&{sea_fixed:[fixed]}),legendFirst:options}});
  const M=(elements,options={})=>({kind:'attack',base:'mag',m,elements,tags:['active','magic'],...rule(options)});
  const utility=(target,options={},magic=true)=>({kind:target==='enemies'?'utility':target==='enemy'?'utility':target==='ko_ally'?'revive':target==='self'?'self_buff':target==='allies'?'party_buff':'ally_buff',
    tags:['active','support',...(magic?['magic']:[])],...rule({target,...options})});
  const mod=mod=>({mod});
  const blades=['sword','katana'];
  const hero={
    A01:()=>W({},m,'light'),A02:()=>utility('ally',{cover:true},false),
    A03:()=>({...utility('ally',{heal:m}),kind:'heal'}),A04:()=>({...W({lowMultiplier:times()}),hits:[.5,.5]}),
    A05:()=>utility('allies',{shield:m}),A06:()=>({...W({},m,'thunder'),tgt:'all',target_limit:4,select_targets:true}),
    A07:()=>utility('ko_ally',{revive:pct()}),A08:()=>W({criticalPartyMultiplier:times()}),
    A09:()=>utility('ally',{shield:m,allyLowMultiplier:times()}),
    P01:()=>rule({first:pct()}),P02:()=>mod({str:pct(),hp:pct()}),
    P03:()=>rule({coverStrike:pct()}),P04:()=>({rules:{endure:{hp_frac:pct()}}}),
    P05:()=>rule({whenKo:pct()}),P06:()=>rule({whenLow:pct()}),
    U01:()=>W({criticalPartyMultiplier:1.4,afterPartyHeal:1.5},3.5,'light'),
  };
  const demon_lord={
    A01:()=>M(['fire','dark']),A02:()=>W({},m,'dark'),A03:()=>utility('allies',{magicShield:m}),
    A04:()=>M(['dark']),A05:()=>M(['dark'],{drain:pct()}),
    A06:()=>utility('enemy',{fear:pct(),doom:pct(1)}),
    A07:()=>utility('self',{form:{attack:pct(),mp:.30}}),
    A08:()=>({...M(['fire','dark']),tgt:'all'}),A09:()=>M(['dark']),
    P01:()=>rule({darkMagic:pct()}),P02:()=>mod({mp:pct()}),P03:()=>rule({magicCut:pct()}),
    P04:()=>rule({costlyMagic:pct()}),P05:()=>rule({darkFireResist:pct()}),
    P06:()=>rule({paidMagic:pct(),paidSurcharge:.30}),
    U01:()=>utility('self',{form:{attack:.8,mp:.4,mag:.25}}),
  };
  const sword_saint={
    A01:()=>W({},m,'slash',blades),A02:()=>({...utility('self',{counter:times()},false),weapons:blades}),
    A03:()=>W({unactedMultiplier:times()},m,null,blades),
    A04:()=>({...utility('self',{prepare:+text.match(/×(\d+(?:\.\d+)?)/)[1]},false),weapons:blades}),
    A05:()=>({...W({},m,null,blades),defign:pct()}),
    A06:()=>({...utility('self',{focus:pct()},false),weapons:blades}),
    A07:()=>({...W({},m,null,blades),hits:[.5,.5]}),
    A08:()=>({...utility('self',{cut:pct()},false),weapons:blades}),
    A09:()=>W({sameRank:pct()},m,'slash',blades),
    P01:()=>rule({sameDamage:pct()}),P02:()=>rule({swordDamage:pct()}),
    P03:()=>rule({sameSave:pct()}),P04:()=>rule({accuracy:pct()}),
    P05:()=>rule({sameCut:pct()}),P06:()=>rule({dualDamage:pct()}),P07:()=>rule({normal:pct(),activePenalty:.40}),
    U01:()=>W({anyRank:.25},3.5,'slash',blades),
  };
  const f={hero,demon_lord,sword_saint}[skill.jobId][k];assert(f,skill.designId);return f();
}
const skills=master.skills.filter(s=>jobs.includes(s.jobId)).map(s=>{
  const ranks=s.levels.map(l=>{
    const {kind,elements,...payload}=effect(s,l),e=s.effectCandidate;
    assert(Object.values(payload).every(x=>x!==undefined),s.designId);
    const description=[e.target,e.attribute,e.trigger,e.tradeoff,l.multiplier&&'係数'+l.multiplier,
      !/^基本攻撃／追加効果なし$/.test(l.effectText)&&l.effectText].filter(x=>x&&x!=='—'&&x!=='なし（MP/EX別欄）').join('。')+'。';
    return {kind,elements,payload,ap:l.ap,description};
  });
  const first=ranks[0];
  return {id:s.designId,name:s.name,stage:Number(s.designId.slice(-2)),kind:first.kind??'passive',cost:s.capacity??0,mp:s.baseMp??0,apToLearn:s.ap.learn,
    description:first.description,...(first.elements&&{elements:first.elements}),effect:{additional:true,...first.payload},
    levels:ranks.slice(1).map(r=>({ap:r.ap,effect:{...r.payload,description:r.description}}))};
});
assert.equal(skills.length,49);
const grades=Object.fromEntries(jobs.map(j=>[j,master.jobs[j].grades]));
console.log('{\n  "version": 14,\n  "grades": '+JSON.stringify(grades)+',\n  "skills": [\n'+skills.map(s=>'    '+JSON.stringify(s)).join(',\n')+'\n  ]\n}');
