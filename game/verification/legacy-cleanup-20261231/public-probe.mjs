import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
// Run against a checkout of the baseline or candidate. No real browser save is touched.
const base=process.argv[2]??process.cwd();
const get=path=>import(pathToFileURL(resolve(base,path)));
const {loadPublicGameData}=await get('game/verification/difficulty-design/live-data.mjs');
const {createNewGame,defaultPartySpecs}=await get('game/js/game-state.js');
const {MemoryStorage}=await get('game/tests/helpers.js');
const {GameSession}=await get('game/js/save.js');
const {startRun,startNextBattle}=await get('game/js/dungeon.js');
const {nextTurn,setPending,resolvePending}=await get('game/js/battle.js');
const data=await loadPublicGameData(), trials=[];
for(const seed of [101,102,103,104]){
 const game=createNewGame(data,defaultPartySpecs(data));
 const storage=new MemoryStorage(),session=new GameSession({storage});session.startNew(game);
 startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});startNextBattle(data,session);
 const b=session.run.battle,g=session.game;
 let actions=0;
 while(!b.result&&actions<60){
  if(!b.turn)nextTurn(data,g,b);
  if(b.result)break;
  if(b.turn?.side==='ally'){
   const target=b.enemies.findIndex(e=>e.hp>0&&!e.fled&&!e.statuses?.petrify);
   if(target<0)break;
   setPending(b,{type:'attack',target},{});
   const r=resolvePending(data,g,b,true);
   if(r.blocked)throw Error('blocked '+JSON.stringify(r));
   actions++;
  }
 }
 trials.push({seed,actions,result:b.result,round:b.round,rng:b.rng,hp:g.party.map(x=>x.hp),mp:g.party.map(x=>x.mp),enemies:b.enemies.map(e=>[e.monsterId,e.hp]),log:b.log});
}
console.log(JSON.stringify({jobs:data.jobs.length,skills:data.skills.size,gear:data.fixedEquipmentCatalog.size,materials:data.materials.size,dungeons:data.dungeons.size,trials}));
