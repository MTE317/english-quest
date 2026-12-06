// Real current battle engine. Fixed fixtures, not an acquisition-constrained campaign.
import {data,nodes,proposal,sample,csv,mean,stats} from './model.mjs';
import {fight,prepareNextBattle} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {makeGear,maxHp,maxMp} from '../../../game/js/character.js';
import {learnBlock,learnSkill,equipBlock,equipSkill} from '../../../game/js/growth.js';
import {recoverAfterBattle} from '../../../game/js/dungeon.js';
const rows=[];
for(const node of nodes)for(const fixture of ['local','overlevel']){
  const map=node.region??1,star=fixture==='overlevel'?7:[1,2,3,5,6][map-1],level=fixture==='overlevel'?50:[6,12,18,24,28][map-1];
  const template=createNewGame(data,defaultPartySpecs(data));
  Object.assign(template.items,{potion:5,ether:3,revive_salts:2,antidote:2});
  for(const m of template.party){
    m.lv=level;m.ap=100;
    for(const slot of ['weapon','head','body','arm']){
      const old=data.equipment.get(m.equip[slot].id),def=[...data.equipment.values()].find(d=>d.star===star&&d.slot===slot&&!d.unique&&!d.recipeId&&(slot==='weapon'?d.kind===old.kind:d.armorWeight===old.armorWeight));
      m.equip[slot]=makeGear(template,def.id);
    }
    for(const sk of data.skills.values())if(sk.job===m.job&&!sk.isFinal){if(!learnBlock(data,m,sk))learnSkill(data,m,sk.id);if(!equipBlock(data,m,sk))equipSkill(data,m,sk.id);}
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  for(const [si,season] of data.seasons.entries())for(const accuracy of [.65,.8,.95]){
    const seed=proposal.simulation.seed+Number(node.key)*100003+si*2000003,game=structuredClone(template),initial={...game.items};
    let win=true,questions=0,fought=0;
    const r=sample(node,season.id,seed,{combat(enemies,row){
      if(!win)return;
      if(fought)prepareNextBattle(data,game);
      const result=fight(data,game,structuredClone(enemies),seed+fought*9176,accuracy,!fought);
      fought++;questions+=result.questions;win=result.win;if(win)recoverAfterBattle(data,game);
    }});
    const consumables=sum(Object.entries(initial).map(([id,n])=>(n-(game.items[id]??0))*data.items.get(id).price));
    const seconds=questions*proposal.simulation.secondsPerQuestion+fought*proposal.simulation.secondsPerBattleOverhead+proposal.simulation.secondsPerExpeditionOverhead;
    rows.push({key:node.key,map,star:data.dungeons.get(node.id).rank,fixture,partyLevel:level,gearStar:star,season:season.id,accuracy,seed,win,questions,fought,questionsPerBattle:questions/fought,secondsAssumed:seconds,consumableReplacementG:consumables,battleAndBountyGoldOnSuccess:win?r.battleGold+r.bountyGold:0,newGearOnSuccess:win?r.mass.length:0});
  }
  console.log(`combat ${node.key}/${fixture}`);
}
function sum(a){return a.reduce((x,y)=>x+y,0);}
csv('combat-results.csv',rows);
const summary=[];
for(const node of nodes)for(const fixture of ['local','overlevel']){
  const group=rows.filter(r=>r.key===node.key&&r.fixture===fixture),wins=group.filter(r=>r.win);
  summary.push({key:node.key,fixture,trials:group.length,wins:wins.length,meanQuestionsOnWin:mean(wins.map(r=>r.questions)),medianQuestionsOnWin:stats(wins.map(r=>r.questions)).p50,meanSecondsOnWin:mean(wins.map(r=>r.secondsAssumed)),meanConsumableGOnWin:mean(wins.map(r=>r.consumableReplacementG))});
}
csv('combat-summary.csv',summary);
