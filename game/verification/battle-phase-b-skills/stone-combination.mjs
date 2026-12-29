// Conservative deterministic component-cap search, not native winning rates.
import {magicStoneCatalog as c,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {stoneComponentBonus,stonePenetration,stoneCritical,stoneLimitedDamage} from '../../js/magic-stone-combat.js';
const effects=new Set(['phys_slash','race_dragon','pursuit_dot','pursuit_lock','pursuit_limit','pursuit_weak','atk_normal','atk_weak','atk_def_pierce','atk_crit']);
const all=c.listItems().filter(i=>['all','blade'].includes(i.group)&&effects.has(i.effectId));
const ctx={el:'slash',enemyTypes:['dragon','beast'],weak:true,base:'weapon',kind:'phys',selectedNormal:true,targetStableId:'enemy:1'};
const states={'enemy:1':['poison','sleep','bind','curse']};
for(let star=1;star<=12;star++){
 const cap=magicStoneCapacity(star),items=all.filter(i=>i.unlockStar<=star),legal=[];
 function enumerate(i,remaining,chosen){
  if(chosen.length)legal.push(chosen);
  if(!remaining)return;
  for(let j=i;j<items.length;j++){
   const x=items[j];
   if(x.cost>remaining||chosen.some(y=>y.effectId===x.effectId||x.exclusive&&y.exclusive===x.exclusive))continue;
   enumerate(j+1,remaining-x.cost,[...chosen,x]);
  }
 }enumerate(0,cap,[]);
 let max={bonus:0,uncapped:0,capped:0},support=[];
 for(const kit of legal){
  validateMagicStoneLoadout(kit.map((s,i)=>({uid:'ms:'+(i+1),itemId:s.itemId,slotIndex:i})),{star,group:'blade',knownRaces:new Set(['dragon'])});
  const root={originSkillId:'NORMAL',stones:kit,startStatusesByTarget:states};
  const bonus=stoneComponentBonus(root,{},ctx);
  if(bonus>max.bonus){max.bonus=bonus;max.bonusKit=kit.map(x=>x.itemId);}
  for(const [def,innate,crit] of [[450,0,1.5],[5000,0,1.5],[5000,.50,1.5],[5000,.65,2.95]]){
   const d0=crit*100/(100+def*(1-innate));
   const d1=(1+bonus)*stoneCritical(root,true,crit)*100/(100+def*(1-stonePenetration(root,true,innate)));
   const capped=stoneLimitedDamage(d0,d1)/d0, uncapped=d1/d0;
   if(uncapped>max.uncapped){max.uncapped=uncapped;max.uncappedKit=kit.map(x=>x.itemId);max.scenario={def,innate,crit};}
   if(capped>max.capped)max.capped=capped;
  }
 }
 console.log(JSON.stringify({star,legal:legal.length,...max}));
}
