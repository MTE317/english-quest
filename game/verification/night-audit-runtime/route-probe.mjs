import assert from 'node:assert/strict';
import {loadLiveData} from '../../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
// Controlled settlement integrity probe, not a difficulty simulation. All sites
// are marked discovered and battles are resolved as forced wins. It checks
// public engine departure, save/reload, rewards, advancement and return only.
// --bounty takes one seed whose opening draw is below the base bounty rate.
const bountyMode=process.argv.includes('--bounty');
const repeats=bountyMode?1:3;
const d=await loadLiveData(), sites=d.worldRoutes.nodes.filter(x=>!x.pending&&(!bountyMode||x.bounties.length));
for(let n of sites) {
 let g=createNewGame(d,defaultPartySpecs(d)), storage=new MemoryStorage(), s=new GameSession({storage,now:()=>1234567});
 let st=d.worldRoutes.stones.find(x=>(x.region??1)===(n.region??1));
 if(!g.worldJourney.stones.includes(st.id))g.worldJourney.stones.push(st.id);
 if(!g.worldJourney.seen.includes(n.key))g.worldJourney.seen.push(n.key);
 s.startNew(g);
 let fights=0,bounties=0,gear=0,rolls=0;
 try {
   for(let seed=1;seed<=repeats;seed++){
      let ctx=adventureContextV4(d,s.game,n.id),select=[],q=quoteAdventureEffectsV4(s.game,ctx,select);
      startRun(d,s,{dungeonId:n.id,stoneId:'00',worldStoneId:st.id,seed:bountyMode?1972:10000+seed,adventureSelection:select,adventureQuote:q});
      let steps=0;
      for(;s.run&&steps<50;steps++) {
         s=new GameSession({storage,now:()=>1234567}); normalizeSessionGame(d,s); assert(s.save());
         flushPendingLoot(d,s);
         if(s.run.state==='cleared'){returnToTown(d,s);break;}
         if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,'challenge',s.run.bountyEncounter.instanceId);bounties++;}
         else if(!s.run.battle)startNextBattle(d,s);
         if(!s.run.battle)continue;
         s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';assert(s.save());
         s=new GameSession({storage,now:()=>1234567}); normalizeSessionGame(d,s);
         let r=afterBattle(d,s); fights++;gear+=r.loot.gear.length;rolls+=r.loot.materials.length;
         assert(r.loot.gear.every(x=>d.equipment.has(x.id)));
         assert(r.loot.materials.every(x=>d.materials.has(x.id)&&Number.isSafeInteger(x.count)&&x.count>0));
         assert.throws(()=>afterBattle(d,s),/戦闘はまだ/);
      }
      assert.equal(s.run,null);
      assert.equal(s.game.cleared[n.id],seed);
      assert(Object.entries(s.game.storage.materials).every(([id,q])=>d.materials.has(id)&&Number.isSafeInteger(q)&&q>0));
      let ids=[...s.game.storage.gear,...s.game.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean))].map(x=>x.uid);
      assert.equal(new Set(ids).size,ids.length);
      assert( Number.isSafeInteger(s.game.gold)&&s.game.gold>=0);
      s=new GameSession({storage,now:()=>1234567}); normalizeSessionGame(d,s);
   }
   if(bountyMode)assert.equal(bounties,1);
   console.log(JSON.stringify({site:n.id,star:n.rank,ok:true,fights,bounties,gear,rolls}));
 }catch(e){console.log(JSON.stringify({site:n.id,star:n.rank,ok:false,fights,bounties,error:e.stack}));process.exitCode=1;}
}
