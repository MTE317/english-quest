// Synthetic save benchmark. No player save access. Run with
// EQ_BASELINE_ROOT=/path/to/untouched-main node .../normalization-benchmark.mjs
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {makeGear} from '../../js/character.js';
import {startRun,startNextBattle} from '../../js/dungeon.js';
if(!process.env.EQ_BASELINE_ROOT)throw Error('EQ_BASELINE_ROOT required');
const {normalizeSessionGame:baseline}=await import(pathToFileURL(resolve(process.env.EQ_BASELINE_ROOT,'game/js/game-state.js')));
const data=await loadLiveData();
const def=[...data.equipment.values()].find(e=>e.star===1&&e.slot==='weapon'&&!e.unique);
const quantile=(values,q)=>[...values].sort((a,b)=>a-b)[Math.floor(q*(values.length-1))];
for(const items of [50,500,2000])for(const mode of ['town','expedition']){
 const game=createNewGame(data,defaultPartySpecs(data));
 for(let i=0;i<items;i++)game.storage.gear.push(makeGear(game,def.id,{rarity:'epic',affixes:{STR:2,DEX:2,MAG:2}}));
 const storage=new MemoryStorage(), original=new GameSession({storage,now:()=>123});
 original.startNew(game);
 if(mode==='expedition'){
  startRun(data,original,{dungeonId:'map1_grassland',stoneId:'00',seed:198});
  startNextBattle(data,original);
 }
 const bytes=JSON.stringify(original.state).length;
 const measurements={baseline:[],fixed:[],clone:[]};
 for(let i=0;i<23;i++){
  for(const [key,fn] of (i%2?[['fixed',normalizeSessionGame],['baseline',baseline]]:[['baseline',baseline],['fixed',normalizeSessionGame]])){
   const session=new GameSession({storage,now:()=>123});
   const start=performance.now();fn(data,session);const duration=performance.now()-start;
   if(i>=3)measurements[key].push(duration);
  }
  const before=performance.now();structuredClone(original.state);const duration=performance.now()-before;
  if(i>=3)measurements.clone.push(duration);
 }
 const stats=Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,{p50:quantile(v,.5),p90:quantile(v,.9)}]));
 console.log(JSON.stringify({items,mode,bytes,iterations:20,...stats}));
}
