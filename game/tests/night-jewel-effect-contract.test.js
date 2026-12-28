import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {jewelPayment} from '../js/material-economy-a.js';
import {allyStatusChance} from '../js/battle.js';
import {offensiveIncenseMultiplier} from '../js/alchemy-v2.js';
const data=await loadLiveData();
function fixture(selection){
 const g=createNewGame(data,defaultPartySpecs(data));g.gold=10000;
 const node=data.worldRoutes.nodes.find(n=>n.id==='map1_highway');
 const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
 if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
 if(!g.worldJourney.seen.includes(node.key))g.worldJourney.seen.push(node.key);
 // Isolated unit fixture with a current real charge count, not a natural run.
 for(const p of selection){const c=jewelPayment(1,p.key,p.target);g.storage.materials[c.id]=c.count;}
 const session=new GameSession({storage:new MemoryStorage()});session.startNew(g);
 const quote=quoteAdventureEffectsV4(g,adventureContextV4(data,g,node.id),selection);
 startRun(data,session,{dungeonId:node.id,worldStoneId:stone.id,seed:112,adventureSelection:selection,adventureQuote:quote});
 if(!session.run.battle)startNextBattle(data,session);
 return session;
}
test('current paid jewel effects feed the real status chance and offense multiplier independently',()=>{
 const bare=fixture([]),paid=fixture([{key:'offense',target:'magic'},{key:'status_guard',target:'limit'}]);
 const b=bare.run.battle,p=paid.run.battle;
 const selected=Object.keys(p.incenseBuffs).find(k=>k.startsWith('sresv4:')).slice(7);
 const rate=(s,id)=>allyStatusChance(data,s.game,s.run.battle,0,id,.8);
 assert(rate(paid,selected)<rate(bare,selected));
 assert.equal(rate(paid,'poison'),rate(bare,'poison'));
 assert.equal(offensiveIncenseMultiplier(b,false,false),1);
 assert.equal(offensiveIncenseMultiplier(p,false,false),1.15);
 assert.equal(offensiveIncenseMultiplier(p,true,false),1);
});
