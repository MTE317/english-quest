import {data,csv} from './fixture.mjs';
import {rngFor} from '../../../sim/balance.mjs';
import {rollAffixV2,affixV2UniqueBasis,affixV2CommonBasis} from '../../../game/js/affix-rulebook-v2.js';

const rows=[];
for(const [id,quality,keys] of [
  ['cr_venom_cuff','unique',['DEX','DOT_POWER:poison']],
  ['ring_t2','legendary',['CRT','DEX']],
  ['heavy_head_t14','origin',['DEF','HP']],
]){
  const def=data.equipment.get(id),N=32000,counters={paired:0,high:0,allFourHigh:0},r=rngFor(62319);
  const threshold=key=>{
    const b=def.recipeId?affixV2UniqueBasis(data,def,key):affixV2CommonBasis(data,def,data.affixV2.registry.get(key),quality);
    return (b.min+.8*(b.max-b.min))*b.scale*b.rarity;
  };
  for(let i=0;i<N;i++){
    const {affixes,origins}=rollAffixV2(data,def,quality,r);
    const eligible=k=>Object.hasOwn(affixes,k)&&(!def.recipeId||origins[k]==='unique');
    if(keys.every(eligible)){
      counters.paired++;if(keys.every(k=>affixes[k]+1e-9>=threshold(k)))counters.high++;
    }
    if(def.recipeId&&Object.keys(def.uniquePool).every(k=>eligible(k)&&affixes[k]+1e-9>=threshold(k)))counters.allFourHigh++;
  }
  rows.push({id,quality,keys,trials:N,paired:counters.paired,pairedHigh:counters.high,meanCopiesForPairHigh:counters.high?N/counters.high:null,allFourSignatureHigh:def.recipeId?counters.allFourHigh:null});
}
csv('ideal-rolls.csv',rows);
