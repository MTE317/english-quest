import assert from 'node:assert/strict';
import {data,master,arms,fit,getGeneric,member,csv} from './fixture.mjs';
import {equipmentAttackPreview,affixSum,gearEffects} from '../../../game/js/character.js';
import {rollAffixV2,commonAffixV2Candidates,affixV2CommonBasis,affixV2UniqueBasis} from '../../../game/js/affix-rulebook-v2.js';
import {effectiveSkill} from '../../../game/js/growth.js';
import {skillMp} from '../../../game/js/battle.js';
import {rngFor} from '../../../sim/balance.mjs';

const hands=['two','dual','small_shield','shield','great_shield'], weights=['heavy','medium','light'];
const summary=[], extremes=[], jobs=[], gearComparisons=[],elementRows=[],speciesRows=[];
const round=n=>Math.round(n*1000)/1000;
const PEHP=s=>s.hp*(100+s.def)/100/(1-s.evasion);
const MEHP=s=>s.hp*(100+s.res)/100;
for(const job of data.jobs){
  const pref=[];let best=null;
  for(let star=1;star<=12;star++)for(const hand of hands){
    const m=member(job.id,star*5,hand);
    for(const weight of weights){
      const options={star,weight,hand,quality:'legendary',enh:5,shop:6,seed:1729+star,withRolls:false};
      const initial=fit(m,{...options,version:'first'});
      const s=fit(m,options),off=equipmentAttackPreview(data,m,s);
      const row={job:job.id,name:job.name,star,hand,weight,aptitude:data.jobArmorApt.get(job.id)[weight],weapon:m.equip.weapon.id,offhand:m.equip.offhand?.id??'',
        hp:s.hp,mp:s.mp,str:s.str,dex:s.dex,mag:s.mag,def:s.def,res:s.res,spd:s.spd,evasion:round(s.evasion),crit:round(s.crit),
        physicalEhp:round(PEHP(s)),magicEhp:round(MEHP(s)),normalBase:round(off.normal+off.subNormal),spell:round(off.spell),heal:round(off.heal),
        shieldBashBase:hand.includes('shield')?round(.75*s.def):null,initialDEF:initial.def,initialMAG:initial.mag,
        skills:m.loadout.actions.map(id=>[id,skillMp(data,m,effectiveSkill(data,m,data.skills.get(id)))]),passives:m.loadout.passives};
      if(star===5)pref.push(row);
      if(star===1||star===5||star===12)summary.push(row);
      if(weight==='heavy'&&hand==='great_shield'||weight==='light'&&hand==='two')extremes.push({job:job.id,star,hand,weight,initialDEF:initial.def,finalDEF:s.def,initialMAG:initial.mag,finalMAG:s.mag});
    }
  }
  const leaders={};
  for(const metric of ['physicalEhp','magicEhp','normalBase','heal','spd','shieldBashBase']){
    const all=pref.filter(r=>r[metric]!=null),max=Math.max(...all.map(r=>r[metric]));
    leaders[metric]={value:max,configs:all.filter(r=>r[metric]===max).map(r=>r.weight+'/'+r.hand)};
  }
  jobs.push({job:job.id,name:job.name,role:job.role,armorGrades:data.jobArmorApt.get(job.id),...leaders});
}
csv('loadouts.csv',summary);csv('job-compatibility.csv',jobs);csv('initial-vs-final.csv',extremes);
const rarity=data.rarityTable.map(r=>r.id);
const rawBound=(b,mul)=>Math.round(b.max*b.scale*b.rarity*(b.workshopScale?mul:1)*10)/10;
// Exact individual-ID marginal upper bound; fixed effects and signature/common exclusions matter.
function maxFor(def,key,q,enh,shop){
  const meta=data.affixV2.registry.get(key);
  const fixed=def.intrinsicEffects?.[key]??0;
  if(fixed || !meta)return fixed;
  const mul=data.affixV2.workshop[shop-1],u=affixV2UniqueBasis(data,def,key);
  const c=commonAffixV2Candidates(data,def).find(x=>x.id===key);
  const value=Math.max(u?rawBound(u,mul):0,c?rawBound(affixV2CommonBasis(data,def,c,q),mul):0);
  return value*(meta.enhanceScale?data.affixV2.enhance[enh]:1);
}
const selected=['DEF','MAG','CRT','CRIT_DMG','EVA','MP_SAVE','MP_ON_HIT','LIFESTEAL','HEAL_POWER','ALL_STATUS_RES','DOT_POWER:poison','STATUS_RATE:toxic','ELEM_RES:fire','TYPE_BONUS:dragon'];
const distro=[];
for(let star=1;star<=12;star++){
  const defs=['head','body','arm','cloak','accessory1','accessory2'].map(slot=>data.equipment.get(getGeneric(star,slot.startsWith('accessory')?'accessory':slot,slot==='cloak'?'cloak':slot==='accessory1'?'ring':slot==='accessory2'?'charm':'heavy').id));
  for(const q of rarity)for(const shop of [1,6,11]){
    const factors={0:1,5:1.05,10:1.10},draws=Array.from({length:64},(_,i)=>{
      const out={};const r=rngFor(1129+i*7411+star);
      for(const def of defs){
        const rolled=rollAffixV2(data,def,q,r,{mul:data.affixV2.workshop[shop-1]});
        for(const [k,v] of Object.entries(rolled.affixes))out[k]=(out[k]??0)+v;
      }
      return out;
    });
    for(const key of selected){
      const vals=draws.map(x=>x[key]??0).sort((a,b)=>a-b);
      const raw=defs.reduce((v,d)=>v+maxFor(d,key,q,0,shop),0);
      for(const enh of [0,5,10]){
        const factor=data.affixV2.registry.get(key).enhanceScale?factors[enh]:1;
        distro.push({star,quality:q,workshop:shop,enh,key,mean:round(vals.reduce((a,b)=>a+b)/vals.length*factor),p95:round(vals[60]*factor),max:round(raw*factor)});
      }
    }
  }
}
csv('roll-sweep.csv',distro);
// Separate actual specimen vs same-slot legendary and origin on a fixed full outfit.
for(const g of master.filter(g=>g.status==='public'&&g.group!=='generic')){
  const slot=g.slot==='accessory'?'accessory1':g.slot;
  const jobs=['knight','thief','black_mage','white_mage'];
  for(const j of jobs){
    const m=member(j,5*g.star,'shield'),weight=['head','body','arm'].includes(g.slot)?g.category:'medium';
    const cat=slot==='cloak'?'cloak':g.category;
    const gid=getGeneric(g.star,g.slot,cat).id;
    const records=[];
    for(let i=0;i<16;i++){
      const options={star:g.star,weight,hand:'shield',seed:7711+i*291,enh:5,quality:'legendary',shop:6};
      const spec=fit(m,{...options,special:{[slot]:g.id}}),chosen=equipmentAttackPreview(data,m,spec),baseGear=m.equip[slot];
      const fx=gearEffects(baseGear,data.equipment.get(g.id),data,m);
      for(const quality of ['legendary','origin']){
        // Only the compared piece changes quality. Refit with identical RNG for the other seven slots.
        fit(m,{...options,special:{[slot]:gid},quality});
        const compare=m.equip[slot];
        fit(m,{...options,special:{[slot]:g.id}});
        m.equip[slot]=compare;
        const other=compute(data,m),preview=equipmentAttackPreview(data,m,other);
        records.push({quality,physical:PEHP(spec)/PEHP(other),magic:MEHP(spec)/MEHP(other),attack:(chosen.normal+chosen.subNormal)/(preview.normal+preview.subNormal),heal:chosen.heal/preview.heal});
      }
      if(i===0&&j==='knight'){
        fit(m,{...options,special:{[slot]:g.id}});
        for(const el of data.elements.keys()){
          const resist=affixSum(m,'ELEM_RES:'+el,data)/100,cut=affixSum(m,['slash','pierce','blunt'].includes(el)?'PHYS_CUT':'MAGIC_CUT',data)/100;
          elementRows.push({item:g.id,element:el,resist:round(resist),landedDamageShare:round(Math.max(.08,(1-Math.min(.8,resist))*(1-Math.min(.7,cut))))});
        }
        for(const type of data.monsterTypes.keys())speciesRows.push({item:g.id,type,equipmentBonus:Math.min(60,affixSum(m,'TYPE_BONUS:'+type,data)),signaturePotential:Object.hasOwn(g.uniquePool,'TYPE_BONUS:'+type)});
      }
    }
    for(const quality of ['legendary','origin']){
      const a=records.filter(x=>x.quality===quality);const avg=key=>round(a.reduce((v,x)=>v+x[key],0)/a.length);
      gearComparisons.push({item:g.id,job:j,quality,physical:avg('physical'),magic:avg('magic'),attack:avg('attack'),heal:avg('heal')});
    }
  }
}
csv('special-vs-generic.csv',gearComparisons);csv('elements.csv',elementRows);csv('species.csv',speciesRows);
import {computeStats as compute} from '../../../game/js/character.js';
