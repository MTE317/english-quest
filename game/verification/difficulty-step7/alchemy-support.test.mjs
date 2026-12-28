import assert from 'node:assert/strict';
import test from 'node:test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=pathToFileURL(resolve(process.env.EQ7_REPO??'.')+'/');
const load=rel=>import(new URL(rel,root));
const {loadLiveData}=await load('game/verification/difficulty-design/live-data.mjs');
const {createNewGame,defaultPartySpecs}=await load('game/js/game-state.js');
const {GameSession}=await load('game/js/save.js');
const {MemoryStorage}=await load('game/tests/helpers.js');
const workshop=await load('game/js/workshop.js');
const {brew,canBrew}=workshop.canBrew?workshop:await load('game/verification/legacy-adventure-v3/workshop.js');
const {createBattle,makeEnemy,resolvePending,setPending,battleStats,statModifier,allyElementMultiplier,allyStatusChance,enemyStatusChance}=await load('game/js/battle.js');
const {startRun,startNextBattle,useIncense,incenseLines}=await load('game/js/dungeon.js');
const {tickAlchemyEffects}=await load('game/js/alchemy-v2.js');
const data=await loadLiveData();
const fixture=()=>createNewGame(data,defaultPartySpecs(data));
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const recipe=id=>data.alchemyRecipes.find(x=>x.result===id);
const buyIngredients=(g,id)=>{
 // Synthetic unit-test inputs, not a claim of natural campaign affordability.
 const r=recipe(id);
 g.gold=Number(r.gold);
 for(const part of r.materials.split('|')){
   const [mat,qty]=part.split(':');g.storage.materials[mat]=Number(qty);
 }
 assert(canBrew(data,g,r));
 brew(data,g,r);
 assert.equal(g.items[id],Number(r.qty));assert.equal(g.gold,0);
 for(const part of r.materials.split('|')) assert(!g.storage.materials[part.split(':')[0]]);
 return g;
};
const battle=(g,seed=8)=>createBattle(data,g,{enemies:[makeEnemy(data,'map5_null_azravel',{dungeonId:'map5_sector_zero',boss:true})],seed});
function item(g,b,id,target){
 b.turn={side:'ally',i:0,bleedProcessed:true};
 setPending(b,{type:'item',itemId:id,target},{});
 return resolvePending(data,g,b,true);
}
test('published ability medicine: paid craft, no MP, shared skill cap, no lower-tier refresh',()=>{
 const g=buyIngredients(fixture(),'buff_str_7'),b=battle(g);
 const baseline=battleStats(data,g,b,0).str;
 const mp=g.party[0].mp;
 item(g,b,'buff_str_7');
 assert.equal(g.items.buff_str_7,1);assert.equal(g.party[0].mp,mp);
 assert(b.allies.every(a=>a.alchemyEffects?.str.turns===4));
 near(battleStats(data,g,b,0).str/baseline,statModifier(data,.4,0));
 b.partyBuffs.str=[.4,4];
 near(battleStats(data,g,b,0).str/baseline,statModifier(data,.8,0));
 tickAlchemyEffects(b.allies[0]);g.items.buff_str_1=1;
 item(g,b,'buff_str_1');
 assert.equal(b.allies[0].alchemyEffects.str.turns,2);
 assert.equal(b.allies[0].alchemyEffects.str.value,.4);
 item(g,b,'buff_str_7');
 assert.equal(b.allies[0].alchemyEffects.str.turns,4);
});
test('published debuff: native boss affinity, paid doses and capped with other skill debuffs',()=>{
 const id='debuff_mag_7';
 let successes=0;
 for(let seed=1;seed<=48;seed++){
  const g=buyIngredients(fixture(),id),b=battle(g,seed),e=b.enemies[0];
  const p=enemyStatusChance(data,e,b.round,'statdown',1);
  assert(p>=0&&p<=.95);
  item(g,b,id,0);
  assert.equal(g.items[id],1);
  if(e.alchemyEffects?.mag){
   successes++;
   near(e.alchemyEffects.mag.value,.28);assert.equal(e.alchemyEffects.mag.turns,4);
   near(statModifier(data,0,e.alchemyEffects.mag.value+.25,true),.7);
  }
 }
 assert(successes>0&&successes<48);
});
test('published incense: independent slots, overwrite, battle-only denial and aggregate resistance caps',()=>{
 const g=fixture();
 for(const id of ['eres_fire_7','eres_ice_1','sres_dot_7'])buyIngredients(g,id);
 g.gold=1e5; // expedition-fee fixture only
 const s=new GameSession({storage:new MemoryStorage()});s.startNew(g);
 startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:741});
 for(const id of ['eres_fire_7','sres_dot_7','eres_ice_1'])useIncense(data,s,id);
 assert.equal(incenseLines(data,s.run).length,2);
 assert.equal(s.run.incense.element.itemId,'eres_ice_1');
 assert.equal(s.run.incense.status.battles,3);
 startNextBattle(data,s);const b=s.run.battle;
 assert.throws(()=>useIncense(data,s,'eres_fire_7'),/戦闘の外/);
 const no={...b,incenseBuffs:{}};
 near(allyElementMultiplier(data,s.game,no,0,'ice')-allyElementMultiplier(data,s.game,b,0,'ice'),.15);
 assert(allyStatusChance(data,s.game,b,0,'poison',1)<allyStatusChance(data,s.game,no,0,'poison',1));
 b.partyBuffs['eres:ice']=[.79,1];
 near(allyElementMultiplier(data,s.game,b,0,'ice'),.2);
 b.partyBuffs['sres:継続ダメージ']=[.55,1];
 near(allyStatusChance(data,s.game,b,0,'poison',1),0);
});
