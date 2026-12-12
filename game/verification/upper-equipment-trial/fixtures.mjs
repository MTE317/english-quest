import {existsSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readJson,seededRng} from '../../tests/helpers.js';
import {introTrialActive,installIntroEquipmentTrial} from '../../js/intro-equipment-trial.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {rollBattleLoot} from '../../js/loot.js';
import {dropRefreshPool,dropRefreshNamed} from '../../js/drop-refresh.js';

export const supportedStars=Array.from({length:6},(_,i)=>i+2)
  .filter(star=>existsSync(new URL(`../../../data/star${star}_equipment_trial.json`,import.meta.url)));
const loaded=await loadLiveData({publishEquipment:false});
if(introTrialActive(loaded))throw Error('Preview must be disabled in checked-in release');
export const data=loaded;
export function enable(maxStar=supportedStars.at(-1)??1){
  installIntroEquipmentTrial(data,{...readJson('intro_equipment_trial.json'),enabled:true},
    supportedStars.filter(star=>star<=maxStar).map(star=>({...readJson(`star${star}_equipment_trial.json`),enabled:true})));
}
export const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const slots=new Set(['weapon','head','body','arm','shield']);
export function acquisition(star){
  const nodes=data.worldRoutes.nodes.filter(n=>n.rank===star);
  const ordinary=dropRefreshPool(data,star).flatMap(r=>r.defs).filter(d=>slots.has(d.slot));
  const named=nodes.flatMap(n=>[...new Set([...(n.habitat??[]).map(e=>e.id),n.bossId,
    ...Object.values(n.fixedBattles??{}).map(b=>b.boss)].filter(Boolean))]
    .flatMap(id=>dropRefreshNamed(data,id,star).map(row=>row.def)).filter(d=>slots.has(d.slot)));
  const extras=[...data.extraNamedDrops].filter(([key])=>key.endsWith(':'+star)).map(([,row])=>row.def).filter(d=>slots.has(d.slot));
  return {ordinary,named:new Map([...named,...extras].map(d=>[d.id,d])),nodes};
}
export function mint(game,site,ids){
  const node=data.worldRoutes.nodes.find(n=>n.id===site), monsterId=node?.pool[0];
  if(!monsterId)throw Error('No ordinary monster at '+site);
  const wanted=new Set(ids), items=new Map();
  for(let i=1;i<=3000&&wanted.size;i++){
    for(const gear of rollBattleLoot(data,game,site,1,[{monsterId}],seededRng(Math.imul(i,0x9e3779b9))).gear){
      if(wanted.delete(gear.id))items.set(gear.id,gear);
    }
  }
  if(wanted.size)throw Error('Could not roll: '+[...wanted].join(', '));
  return items;
}
