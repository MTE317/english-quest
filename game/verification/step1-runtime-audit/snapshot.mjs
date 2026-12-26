// Run against baseline and revised code with the same seed; compare all public
// route/floor/drop-table records and all common pools in existing generations.
import {createHash} from 'node:crypto';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool,dropRefreshPreview,rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {seededRng} from '../../tests/helpers.js';
const data=await loadLiveData();
const ids=new Set(data.worldRoutes.nodes.map(n=>n.id));
const routes=[...data.dungeons].filter(([id])=>ids.has(id));
const floors=data.dungeonFloors.filter(row=>ids.has(row.dungeonId));
const tables=[...data.dropTables].filter(([id])=>ids.has(id));
const pool=[],preview=[],rolls=[];
for(const generation of [0,2,data.dropRefreshRoleIdentityVersion]) {
  for(let star=1;star<=12;star++){
    const rows=dropRefreshPool(data,star,generation);
    pool.push([generation,star,rows.map(r=>[r.category,r.kind,r.weight,r.defs.map(d=>d.id)])]);
    for(const row of rows)for(const def of row.defs) {
      for(const trial of [false,true]){
        preview.push([generation,trial,dropRefreshPreview(data,def,{lineupGeneration:generation,introEquipmentTrial:trial,cloakAccessoryTrial:trial})]);
      }
    }
    const game=createNewGame(data,defaultPartySpecs(data));
    const rng=seededRng(9231+star);
    for(const trial of [false,true]) rolls.push([generation,star,trial,rollOrdinaryBattleGear(data,game,star,rng,()=>1,{lineupGeneration:generation,introEquipmentTrial:trial,cloakAccessoryTrial:trial},40)]);
  }
}
const result={routes,floors,tables,pool,preview,rolls};
for(const [key,value] of Object.entries(result)) console.log(key,value.length,createHash('sha256').update(JSON.stringify(value)).digest('hex'));
if(process.env.SNAPSHOT_JSON) console.log(JSON.stringify(result));
