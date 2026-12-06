import {data,member,fit,csv} from './fixture.mjs';
import {equipmentAttackPreview} from '../../../game/js/character.js';

// Joint sweep: one deterministic legal roll per cell, separate from the distribution/upper-bound study.
const rows=[],hands=['two','dual','small_shield','shield','great_shield'];
for(const [i,j] of data.jobs.entries()){
  const weight=Object.entries(data.jobArmorApt.get(j.id)).filter(([key])=>['heavy','medium','light'].includes(key)).sort((a,b)=>data.aptitude.get(b[1])-data.aptitude.get(a[1]))[0][0];
  const hand=hands[i%hands.length];
  for(let star=1;star<=12;star++){
    const m=member(j.id,5*star,hand);
    for(const q of data.rarityTable){
      const values=[];
      for(const enh of [0,5,10])for(const shop of [1,6,11]){
        const stats=fit(m,{star,weight,hand,quality:q.id,enh,shop,seed:901+star*113+i*208});
        const atk=equipmentAttackPreview(data,m,stats);
        values.push([enh,shop,stats.hp,stats.mp,stats.def,stats.res,stats.spd,Math.round(atk.normal+atk.subNormal),Math.round(atk.spell),Math.round(atk.heal)]);
      }
      rows.push({job:j.id,star,rarity:q.id,hand,weight,observations:values});
    }
  }
}
csv('quality-grid.csv',rows);
