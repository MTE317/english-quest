// Fork a settled campaign checkpoint, legitimately challenge the next arena,
// and execute one affordable job change. Persist only a real town result.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {GameSession} from '../../js/save.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {challengeJobArena,affordableJobChange,nextArenaTier} from './campaign-jobs.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const [input,output]=process.argv.slice(2);assert(input&&output&&input!==output);
const saved=JSON.parse(readFileSync(input,'utf8')),data=await loadLiveData({adventureV4:false});
data.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(data);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const session=new GameSession({storage:new Storage(),now:()=>1700000000000});session.startNew(saved.game);
const tier=nextArenaTier(session.game);
const arena=tier?challengeJobArena(data,session,saved.accuracy,seedFor('campaign-job',saved.seedTag,saved.trip,tier.id),tier):null;
const result=affordableJobChange(data,session.game,process.env.CAMPAIGN_JOB_TARGET??null);
const next={...saved,game:session.game,jobProbe:{arena,...result}};
assert(!session.run);
writeFileSync(output+'.tmp',JSON.stringify(next));renameSync(output+'.tmp',output);
console.log(JSON.stringify({accuracy:saved.accuracy,trip:saved.trip,arena,...result,gold:session.game.gold,materials:session.game.storage.materials}));
