// Apply after STEP7/8/12 and share the historical earned-stage rules.
import { snapshotHooks } from '../difficulty-step5/snapshot-hooks.mjs';

export function growthStageEdits(){
 const edits=[
  'body='+JSON.stringify("import {createSnapshotCollector} from '../difficulty-step5/snapshot-catalog.mjs';\n")+'+body;'
 ];
 for(const [i,pair] of snapshotHooks.entries()){
  if(i===0) continue; // STEP7 already verifies and builds the selected composition.
  let [before,after]=pair;
  if(i===3){
   const tail='nat6.town(s.game,a); wallet8[ledger.star]=s.game.gold; return true;';
   before=before.replace('return true;',tail);
   after=after.replace('return true;',tail);
  }
  edits.push('edit('+JSON.stringify(before)+','+JSON.stringify(after)+');');
 }
 return edits;
}
