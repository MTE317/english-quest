import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { fixture, profiles } from '../star-winrate/measure.mjs';
import { gearDef, equipmentPerformance } from '../../js/character.js';
import { definitionWeight } from '../../js/equipment-weight.js';

const data=await loadLiveData();
const gear=star=>fixture(data,profiles.find(x=>x.star===star&&x.id==='S1'),{supplies:'starter'}).game.party;
const med=xs=>{
  const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);
  return a.length ? ((a[i]+a[Math.floor((a.length-1)/2)])/2).toFixed(1) : '—';
};
const ratio=(b,a)=>a>0 ? (b/a-1)*100 : null;
for(let star=2;star<=7;star++){
  const previous=gear(star-1),current=gear(star);
  const out=[];
  for(const [i,m] of current.entries()){
    for(const [slot,g] of Object.entries(m.equip)){
      const old=previous[i].equip[slot];
      if(!old||!g)continue;
      const df=gearDef(data,g),og=gearDef(data,old);
      if(df.kind!==og.kind||df.armorWeight!==og.armorWeight||definitionWeight(data,df)!==definitionWeight(data,og))continue;
      const type=slot.startsWith('accessory')?'accessory':slot;
      for(const enh of [3,5]){
        const a=equipmentPerformance(data,m,{...old,enh}).base,
          b=equipmentPerformance(data,m,g).base;
        for(const stat of ['weapon','def','res','mag','hp','mp','str','dex','mnd','spd','luk']){
          if(!Object.hasOwn(a,stat)||!Object.hasOwn(b,stat))continue;
          const delta=ratio(b[stat],a[stat]);
          if(delta!=null)out.push({type,stat,enh,delta});
        }
      }
    }
  }
  const summarize=(enh,types,stats)=>{
    const ds=out.filter(r=>r.enh===enh&&types.includes(r.type)&&stats.includes(r.stat)).map(r=>r.delta);
    return `${med(ds)}% (${ds.filter(x=>x>0).length}/${ds.length})`;
  };
  console.log('| '+[star,summarize(3,['weapon'],['weapon']),summarize(5,['weapon'],['weapon']),summarize(3,['head','body','arm'],['def','res']),summarize(5,['head','body','arm'],['def','res']),summarize(5,['cloak','accessory'],['def','res','mag','hp','mp','str','dex','mnd','spd','luk'])].join(' | ')+' |');
}
