// Phase 4 isolated arithmetic and action-scope prototype, NOT imported by the game.
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
export const defaultRules=Object.freeze({
  offensive:{normal:1,weaponSkill:.4,magic:.4,weaponType:.6,generic:.6},
  elemental:{element:1.5},
  conditional:{species:.6,status:.6,weak:.6,preempt:1,lowHP:1,other:1},
  groups:{offensive:1,elemental:1.5,conditional:1},
  status:{poison:[.2,.6],burn:[.2,.6],bleed:[.25,.6],blind:[.2,.6],bind:[.15,.5],weaken:[.2,.5],
    silence:[0,.4],seal:[0,.4],toxic:[.15,.3],paralysis:[.1,.25],stun:[.1,.25],freeze:[.1,.25],sleep:[0,.25]},
});
const plus=xs=>xs.reduce((sum,x)=>sum+x,0);
const physical=new Set(['slash','pierce','blunt']);
function distinct(elements) {
  const ids=[...new Set(elements??[])];
  const typed=ids.filter(id=>id!=='none');
  return typed.length?typed:['none'];
}
export function affinityShares({kind, weapon=[], skill=[], spellblade=null}) {
  let sides=kind==='fixedWeapon' ? [[weapon,.5],[skill,.5]]
    : [['normal','weapon'].includes(kind)?[weapon,1]:[skill,1]];
  // This represents the resolved dedicated replacement, not a generic imbue rule.
  if(spellblade) sides=[[spellblade,1]];
  const out={};
  for(const [xs,portion] of sides) {
    const ids=distinct(xs);
    for(const id of ids)out[id]=(out[id]??0)+portion/ids.length;
  }
  if(Object.keys(out).length>1&&out.none) {
    delete out.none; const sum=plus(Object.values(out));
    for(const id of Object.keys(out))out[id]/=sum;
  }
  return out;
}
export function grouped(group, rows, rules=defaultRules) {
  const buckets=new Map();
  // source key should identify one physical contribution, not display labels.
  for(const row of rows) {
    if(!Object.hasOwn(rules[group],row.key))throw Error('Unknown effect category: '+row.key);
    const old=buckets.get(row.key)??{pos:0,neg:0,ids:new Set()};
    if(row.source!=null&&old.ids.has(row.source))continue;
    if(row.source!=null)old.ids.add(row.source);
    if(row.rate>0)old.pos+=row.rate;
    else old.neg+=row.rate;
    buckets.set(row.key,old);
  }
  let pos=0,neg=0;
  for(const [key,b] of buckets){pos+=Math.min(rules[group][key],b.pos);neg+=b.neg;}
  return Math.max(0,1+Math.min(rules.groups[group],pos)+neg);
}
export function ability({base,flat=0,permanent=0,buff=0,debuff=0,boss=false}) {
  const permanentStat=Math.max(0,(base+flat)*(1+Math.min(1,permanent)));
  return {permanent:permanentStat,battle:permanentStat*(1+clamp(buff,0,1)-clamp(debuff,0,boss?.3:.5))};
}
export function componentDamage({power,shares,kind='physical',target={},hit=true,crit=1,offensive=[],elemental=[],conditional=[],rules=defaultRules}) {
  if(!hit)return {raw:0,damage:0,parts:{}};
  if(Math.abs(plus(Object.values(shares))-1)>1e-8)throw Error('Shares must sum to one');
  const attack=grouped('offensive',offensive,rules);
  const parts={};
  for(const [id,share] of Object.entries(shares)) {
    const isPhysical=id==='none'?kind==='physical':physical.has(id);
    const key=isPhysical?'def':'res';
    const affinity=target.affinity?.[id]??1;
    const defense=Math.max(0,(target[key]??0)*(1-clamp(target.pierce?.[key]??0,0,isPhysical?.7:.5)));
    const selected=(rows)=>rows.filter(row=>!row.element||row.element===id);
    const dmg=power*share*affinity*100/(100+defense)
      *attack*grouped('elemental',selected(elemental),rules)
      *grouped('conditional',selected(conditional).filter(r=>r.key!=='weak'||affinity>=1.5),rules)
      *clamp(crit,1,3);
    parts[id]=dmg;
  }
  const raw=plus(Object.values(parts));
  return {raw,damage:Math.round(raw),parts};
}
export function incoming({amount, direct=true, resistance=0, physicalCut=0, magicCut=0, genericCut=0, kind='physical', guard=0, barrier=0, immune=false, floorBeforeGuard=true}) {
  if(immune)return {beforeBarrier:0,hp:0,absorbed:0};
  // In this probe amount is the effective component before resistance, cuts and guard.
  const reducedBase=amount*(1-clamp(resistance,-1,.8))
    *(1-clamp((kind==='physical'?physicalCut:magicCut)+genericCut,0,.7));
  const guardFactor=1-clamp(guard,0,1);
  const reduced=direct ? (floorBeforeGuard ? Math.max(amount*.08,reducedBase)*guardFactor
    : Math.max(amount*.08,reducedBase*guardFactor)) : amount;
  const beforeBarrier=Math.round(reduced);
  const absorbed=direct?Math.min(Math.max(0,barrier),beforeBarrier):0;
  return {beforeBarrier,hp:beforeBarrier-absorbed,absorbed};
}
export function heal({mnd, spell=0, power=1, current, maxHP, permanent=0, conditional=0, received=0, overflow=0, barrier=0, overhealBarrier=0, blocked=false}) {
  const H=mnd+Math.min(spell*.5,mnd*.35);
  if(blocked||current<=0)return {H,healed:0,barrier:0};
  const total=Math.max(0,Math.round(H*power*(1+clamp(permanent,0,1)+clamp(conditional,0,.5))*(1+clamp(received,0,.5))));
  const healed=Math.min(total,maxHP-current);
  return {H,healed,barrier:Math.max(0,Math.min(Math.floor((total-healed)*overflow),
    Math.floor(maxHP*.5)-barrier,Math.floor(maxHP*.2)-overhealBarrier))};
}
export function statusChance({id, equipment=[],passive=[],resistance=1,boss=false,control=false,guarded=false,hits=0,immune=false,rules=defaultRules}) {
  if(immune || (boss&&control&&guarded))return 0;
  const [gearCap,totalCap]=rules.status[id]??[0,0];
  const initial=clamp(Math.min(plus(equipment),gearCap)+plus(passive),0,totalCap);
  return clamp(initial*resistance*(boss?(control?.45*.5**hits:.75):1),0,.95);
}
export function actionGate() {
  const used=new Set();
  return ({type,actor,rootAction,round,target,status,depth=0})=>{
    if(depth!==0)return false;
    const key= type==='follow'?JSON.stringify([type,actor,rootAction])
      : type==='status'?JSON.stringify([type,actor,rootAction,target,status])
      : JSON.stringify([type==='evasionCounter'?'counter':type,actor,round]);
    if(used.has(key))return false;
    used.add(key); return true;
  };
}
export function resourceBudget(maximum, coefficient=.5) {
  let remaining=Math.floor(maximum*coefficient);
  const used=new Set(), autoUsed=new Map();
  return {
    normal(missing,actorMax,correct=true){return correct?Math.min(missing,Math.ceil(actorMax*.1)):0;},
    auto(requested,missing,actorMax,{actor,action}){
      const key=JSON.stringify([actor,action]);
      const already=autoUsed.get(key)??0;
      const restored=Math.min(requested,missing,Math.max(0,Math.floor(actorMax*.05)-already));
      autoUsed.set(key,already+restored);
      return restored;
    },
    transfer(debited,missing){return Math.min(debited,missing);},
    generate(requested,missing){const paid=Math.min(requested,missing,remaining);remaining-=paid;return paid;},
    get remaining(){return remaining;},
    ex(amount,{source,root,fromUltimate=false}) {
      const key=JSON.stringify([source,root]);
      if(fromUltimate||used.has(key))return 0;
      used.add(key);return amount;
    },
  };
}
