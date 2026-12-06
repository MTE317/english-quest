import assert from 'node:assert/strict';
import {csv,data,member,fit} from './fixture.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {maxMp,maxHp,gearEffects} from '../../../game/js/character.js';
import {makeEnemy,createBattle,setPending,resolvePending,skillMp} from '../../../game/js/battle.js';
import {effectiveSkill} from '../../../game/js/growth.js';
import {rngFor} from '../../../sim/balance.mjs';
import {rollAffixV2} from '../../../game/js/affix-rulebook-v2.js';

const probes=[];
for(const plan of [
  {id:'dual_absorb',job:'thief',hand:'dual',special:{accessory1:'craft_ring_7_s6',accessory2:'craft_ring_7_s6'},keys:['LIFESTEAL','HEAL_POWER','CRT']},
  {id:'mp_skill',job:'knight',hand:'great_shield',special:{accessory1:'craft_charm_6_s4',accessory2:'cr_map3_moon_earring'},keys:['MP_SAVE','CRIT_MP','CRT'],skill:'knight_A03'},
  {id:'poison_skill',job:'thief',hand:'dual',special:{arm:'cr_venom_cuff'},keys:['STATUS_RATE:poison','DOT_POWER:poison','DEX'],skill:[...data.skills.values()].find(s=>s.job==='thief'&&s.kind==='attack'&&s.name.includes('毒'))?.id},
]){
  const m=member(plan.job,35,plan.hand);
  const game=createNewGame(data,defaultPartySpecs(data));game.party=[m];game.affixRulesGeneration=2;
  for(const mode of ['ordinary','targeted']){
    fit(m,{star:7,weight:plan.job==='thief'?'medium':'heavy',hand:plan.hand,quality:'origin',shop:11,enh:10,special:plan.special});
    if(mode==='targeted'){
      for(const [j,g] of Object.values(m.equip).filter(Boolean).entries()){
        const def=data.equipment.get(g.id);let best=-1;
        const r=rngFor(8511+j*317);
        for(let i=0;i<128;i++){
          const roll=rollAffixV2(data,def,g.rarity,r,{mul:1.3});
          const e=gearEffects({...g,affixes:roll.affixes},def,data,m);
          const score=plan.keys.reduce((v,k,idx)=>v+(e[k]??0)/(idx+1),0);
          if(score>best){best=score;g.affixes=roll.affixes;g.affixOrigins=roll.origins;}
        }
      }
    }
    const sk=plan.skill&&data.skills.get(plan.skill);
    if(sk&&!m.learned.includes(sk.id))m.learned.push(sk.id);
    if(sk&&!m.loadout.actions.includes(sk.id))m.loadout.actions=[sk.id];
    let inflicted=0,netMp=0,heal=0,damage=0,hit=0,noCost=0;
    for(let i=0;i<128;i++){
      const e=makeEnemy(data,'map5_null_orthez',{lv:44,boss:true});
      // Same instrumented target for per-action resource accounting; no intervening enemy turns.
      e.hp=e.maxHp=99999;
      m.hp=Math.ceil(maxHp(data,m)*.4);m.mp=Math.floor(maxMp(data,m)*.5);
      const b=createBattle(data,game,{enemies:[e],seed:112233+i*527});
      b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
      const hp=m.hp,mp=m.mp,start=e.hp;
      setPending(b,sk?{type:'skill',skillId:sk.id,target:0}:{type:'attack',target:0},{});
      const outcome=resolvePending(data,game,b,true);assert(!outcome.blocked);
      netMp+=m.mp-mp;noCost+=+(m.mp>=mp);heal+=m.hp-hp;damage+=start-e.hp;hit+=+(start>e.hp);
      inflicted+=+Boolean(e.statuses.poison||e.statuses.toxic);
    }
    probes.push({plan:plan.id,mode,skill:sk?.id??'normal',samples:128,hits:hit,poisoned:inflicted,
      cost:sk?skillMp(data,m,effectiveSkill(data,m,sk)):0,meanNetMp:netMp/128,mpNondecreasing:noCost,meanHpRestored:heal/128,maxHp:maxHp(data,m),meanDamage:damage/128});
  }
}
csv('resource-probes.csv',probes);
