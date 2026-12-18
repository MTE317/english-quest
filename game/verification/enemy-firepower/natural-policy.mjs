// Add firepower diagnostics without changing the historical enemy-concepts suite.
import {readFileSync} from 'node:fs';
import { arms, snapshot, arenaSample as sample, studyData as baseline } from '../enemy-concepts-step2/natural-policy.mjs';
import { gearDef } from '../../js/character.js';
import { JOB_ARENA_TIERS } from '../../js/arena-jobs.js';
import { withFirepower } from './candidate.mjs';
export {arms,snapshot};
export function studyData(input,arm){
 const file=process.env.EQ_CAMPAIGN_DUNGEON_OVERLAY;
 if(file)input=withFirepower(input,JSON.parse(readFileSync(file,'utf8'))).data;
 return baseline(input,arm);
}
export function arenaSample(data,session,campaign,settings){
 const attempts=campaign.eq683.arena;
 const count=attempts.length;
 const gear=session.game.party.map(m=>Object.fromEntries(Object.entries(m.equip??{}).filter(([,x])=>x).map(([k,x])=>[k,{id:x.id,star:gearDef(data,x).star,rarity:x.rarity,enh:x.enh}])));
 sample(data,session,campaign,settings);
 if(attempts.length===count)return;
 const attempt=attempts.at(-1);
 const tier=JOB_ARENA_TIERS[attempt.tier-1];
 const stats=data.monsters.get(tier.enemyId).fixedStats;
 Object.assign(attempt,{gear,attackStats:{str:stats.str,mag:stats.mag}});
}
