import assert from 'node:assert/strict';
import {data,master,arms,fit,member,csv} from './fixture.mjs';
import {createBattle,makeEnemy,resolvePending,setPending,skillMp,allyElementMultiplier} from '../../../game/js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {computeStats,maxHp,maxMp,affixSum} from '../../../game/js/character.js';
import {effectiveSkill} from '../../../game/js/growth.js';
import {commonAffixV2Candidates,affixV2CommonBasis,affixV2UniqueBasis,derivedAffixV2Value} from '../../../game/js/affix-rulebook-v2.js';

const measures=[],bounds=[],low=[];
const game=createNewGame(data,defaultPartySpecs(data));game.affixRulesGeneration=2;
for(const hand of ['small_shield','shield','great_shield'])for(const weight of ['heavy','medium','light'])for(const version of ['first','final']){
  const m=member('knight',35,hand);
  const s=fit(m,{star:7,weight,hand,quality:'legendary',enh:5,shop:6,seed:911,version,withRolls:false});
  if(!m.learned.includes('knight_A03'))throw Error('盾打ち未習得');
  game.party=[m];let total=0,hits=0,mp=0;
  for(let seed=0;seed<64;seed++){
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    const e=makeEnemy(data,'map5_null_orthez',{lv:44,boss:true});
    const b=createBattle(data,game,{enemies:[e],seed:87931+seed*911});
    b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
    const hp=e.hp,start=m.mp;
    setPending(b,{type:'skill',skillId:'knight_A03',target:0},{});
    const result=resolvePending(data,game,b,true);assert(!result.blocked);
    total+=hp-e.hp;hits+=+(hp>e.hp);mp+=start-m.mp;
  }
  measures.push({scenario:'shield_bash',hand,weight,version,def:s.def,meanDamage:total/64,hits,meanMp:mp/64});
}
csv('shield-bash.csv',measures);
// Compare a low-star fixed resistance to a higher-star drop in the same full outfit.
for(const g of master.filter(g=>g.status==='public'&&g.star<7&&Object.keys(g.fixed).length)){
  const hand='shield',m=member('knight',5*(g.star+1),hand),slot=g.slot==='accessory'?'accessory2':g.slot;
  const options={star:g.star+1,weight:['head','body','arm'].includes(g.slot)?g.category:'medium',hand,quality:'legendary',enh:0,shop:1,withRolls:false};
  game.party=[m];
  const row={id:g.id,lowStar:g.star,highStar:g.star+1};
  for(const variant of ['next','low']){
    const s=fit(m,{...options,special:variant==='low'?{[slot]:g.id}:{}});
    const b=createBattle(data,game,{enemies:[makeEnemy(data,'slime',{lv:1})],seed:1});
    for(const [el,v] of Object.entries(g.fixed)){
      const element=el.split(':')[1],magic=!['slash','blunt','pierce'].includes(element);
      const incoming=allyElementMultiplier(data,game,b,0,element,magic)*100/(100+(magic?s.res:s.def));
      row[(v>0?'favored':'weak')+'Element']=element;
      row[variant+(v>0?'FavoredEhp':'WeakEhp')]=Math.round(s.hp/incoming);
    }
  }
  low.push(row);
}
csv('low-star.csv',low);
// Maximum single EFFECT on a legal full loadout. Other effects are never credited at their own maxima.
const maxes=new Map();
function maximum(def,q,key,hand){
  const rarity=def.unique||def.recipeId?'unique':q;
  const k=[def.id,rarity,key,hand].join('/');
  if(maxes.has(k))return maxes.get(k);
  let value=def.intrinsicEffects?.[key];
  if(value===undefined){
    const c=commonAffixV2Candidates(data,def).find(x=>x.id===key),u=affixV2UniqueBasis(data,def,key);
    const bases=[u,c&&affixV2CommonBasis(data,def,c,rarity)].filter(Boolean);
    const raw=Math.max(0,...bases.map(b=>Math.round(b.max*b.scale*b.rarity*(b.workshopScale?1.3:1)*10)/10));
    value=derivedAffixV2Value(data,{enh:10},def,{equipmentRulesGeneration:1},key,raw);
  }
  maxes.set(k,value);return value;
}
const gear=master.filter(g=>g.status==='public').map(g=>data.equipment.get(g.id));
const options=arms.filter(g=>g.status==='public'&&g.star<=7).map(g=>data.equipment.get(g.id));
const keys=['ELEM_RES:fire','ELEM_RES:dark','EVA','SPD','CRT','CRIT_DMG','DEF','LIFESTEAL','HEAL_POWER','MP_SAVE','MP_ON_HIT','CRIT_MP','STATUS_RATE:poison','DOT_POWER:poison','ALL_STATUS_RES','PHYS_CUT','MAGIC_CUT','EXTRA_HIT','TYPE_BONUS:dragon','HIT','SHIELD_POWER','HEAL_RECEIVED'];
for(const hand of ['two','dual','great_shield'])for(const key of keys){
  const categories=['head','body','arm','cloak','accessory','accessory','weapon',...(hand==='two'?[]:[hand==='dual'?'weapon':'shield'])];
  const set=[];let raw=0;
  for(const slot of categories){
    const p=(slot==='weapon'||slot==='shield'?options:gear).filter(g=>g.slot===slot&&
      (slot!=='weapon'||(data.equipmentRules.handsGenerations[1][g.id]??data.weaponTypes.get(g.kind).hands)===(hand==='two'?2:1))&&
      (slot!=='weapon'||hand!=='dual'||g.kind==='dagger')&&(slot!=='shield'||g.kind==='great_shield'));
    const best=p.map(g=>[g,maximum(g,'origin',key,hand)]).sort((a,b)=>b[1]-a[1])[0];
    set.push(best[0].id);raw+=best[1];
  }
  const meta=data.affixV2.registry.get(key);
  bounds.push({hand,key,raw:Math.round(raw*100)/100,registryCap:meta.cap,scope:meta.scope,bestItems:set,unit:meta.unit});
}
csv('extreme-loadouts.csv',bounds);
