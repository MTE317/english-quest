// Check the reused snapshots do not silently fall back to old combat rules.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { readSnapshots } from '../difficulty-step5/replay.mjs';
import { playerSupportSnapshot } from '../../js/player-support-rules.js';
const data=await loadLiveData();
const cells={};
for(const row of readSnapshots(process.argv[2])){
  if(row.diary||row.game.party.length!==6)continue;
  const key=[row.star,row.stage,row.profile,row.composition??'balanced'].join(':');
  const cell=cells[key]??={eligible:0,legacy:0};
  cell[playerSupportSnapshot(data,row.game).playerSupportRules?'eligible':'legacy']++;
}
assert(Object.keys(cells).length);
const aggregate=Object.values(cells).reduce((a,b)=>({eligible:a.eligible+b.eligible,legacy:a.legacy+b.legacy}),{eligible:0,legacy:0});
console.log(JSON.stringify({ruleRevision:data.basicJobRules.player_support.version,aggregate,cells}));
