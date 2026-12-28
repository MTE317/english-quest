import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,runFloorCount,runFloorRow} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {materialASite,MATERIAL_A_CONFIG,jewelId} from '../../js/material-economy-a.js';
import {equipStone,imprintStone} from '../../js/adventure-stones-v3.js';
const d=await loadLiveData(),id='map1_grassland',site=materialASite(id);
const firstStoneChoice={kind:site.equip.at(-1)[0],family:site.imprint.at(-1)[0]};
class Flaky extends MemoryStorage{fail=false;setItem(k,v){if(this.fail)throw Error('simulated audit quota');super.setItem(k,v);}}
const storage=new Flaky();let s=new GameSession({storage,now:()=>1234567});
assert(s.startNew(createNewGame(d,defaultPartySpecs(d))));
function reload(){s=new GameSession({storage,now:()=>1234567});normalizeSessionGame(d,s);}
function depart(first){ const q=quoteAdventureEffectsV4(s.game,adventureContextV4(d,s.game,id),[]);if(first)q.firstStoneChoice=firstStoneChoice;startRun(d,s,{dungeonId:id,seed:112,adventureSelection:[],adventureQuote:q});}
function battle(){
 for(let step=0;step<40;step++){reload();flushPendingLoot(d,s);if(s.run.state==='cleared')return false;
 if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);continue;}
 if(!s.run.battle)startNextBattle(d,s);if(s.run.battle)return true;}
 throw Error('battle missing');
}
depart(true);assert(battle());s.run.battle.result='lose';for(const m of s.game.party)m.hp=0;assert(s.save());reload();afterBattle(d,s);reload();assert.equal(s.run,null);assert.equal(s.game.cleared[id]??0,0);
console.log(JSON.stringify({case:'defeat-before-first',clears:s.game.cleared[id]??0,firstChoiceAvailable:!adventureContextV4(d,s.game,id).cleared}));
for(let repeat=0;repeat<2;repeat++){
 const wallet=structuredClone(s.game.storage.materials), earned={}, bonuses={};depart(!repeat);
 let testedFailure=false;
 while(battle()){
   s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';assert(s.save());reload();
   if(!repeat&&!testedFailure&&s.run.floor===runFloorCount(d,s.run)&&s.run.battleIndex+1>=runFloorRow(d,s.run).battles){
      const raw=JSON.stringify(s.state);storage.fail=true;assert.throws(()=>afterBattle(d,s),/保存できません/);storage.fail=false;
      assert.equal(JSON.stringify(s.state),raw);
      reload();assert.equal(JSON.stringify(s.state),raw);testedFailure=true;
   }
   const result=afterBattle(d,s);for(const {id,count} of result.loot.materials)earned[id]=(earned[id]??0)+count;
   const award=result.loot.clearMaterials;
   if(award)for(const {id,count} of award)bonuses[id]=(bonuses[id]??0)+count;
 }
 reload();assert.equal(s.game.cleared[id],repeat+1);assert.throws(()=>afterBattle(d,s),/戦闘はまだ/);
 returnToTown(d,s);reload();assert.equal(s.run,null);
 for(const [key,count] of Object.entries(earned))assert.equal((s.game.storage.materials[key]??0)-(wallet[key]??0),count,key);
 const tutorial=MATERIAL_A_CONFIG.clear.tutorialOnly;
 if(!repeat){assert(testedFailure);assert.ok(bonuses[equipStone(firstStoneChoice.kind)]>=1);assert.ok(bonuses[imprintStone(firstStoneChoice.family,0)]>=1);assert.ok(bonuses[jewelId(tutorial.jewel)]>=tutorial.count);}
 else assert.ok((bonuses[jewelId(tutorial.jewel)]??0)<=1);
 console.log(JSON.stringify({case:repeat?'repeat-clear':'first-clear-after-defeat',clears:s.game.cleared[id],firstChoiceAvailable:!adventureContextV4(d,s.game,id).cleared,settlementFailureRolledBack:testedFailure,clearBonuses:bonuses,walletVerified:true}));
}
