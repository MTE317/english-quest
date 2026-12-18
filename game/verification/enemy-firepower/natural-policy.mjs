// Add firepower diagnostics without changing the historical enemy-concepts suite.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { arms, snapshot, arenaSample as sample, studyData as baseline } from '../enemy-concepts-step2/natural-policy.mjs';
import { gearDef } from '../../js/character.js';
import { JOB_ARENA_TIERS } from '../../js/arena-jobs.js';
import { withFirepower } from './candidate.mjs';
export {arms,snapshot};
export function studyData(input,arm){
 const file=process.env.EQ_CAMPAIGN_DUNGEON_OVERLAY;
 if(file)input=withFirepower(input,JSON.parse(readFileSync(file,'utf8'))).data;
 const slots=process.env.EQ_CAMPAIGN_MASTER_OVERLAY;
 if(slots){
  const monsters=new Map(input.monsters), seen=new Set();
  const rows=JSON.parse(readFileSync(slots,'utf8'));
  assert(Array.isArray(rows)&&rows.length);
  for(const {id,...fields} of rows){
   const m=monsters.get(id);
   assert(m?.arenaOnly&&!seen.has(id));
   seen.add(id);
   assert(Object.keys(fields).length&&Object.entries(fields).every(([k,v])=>['str','mag'].includes(k)&&Number.isSafeInteger(v)&&v>0));
   monsters.set(id,{...m,fixedStats:{...m.fixedStats,...fields}});
  }
  input={...input,monsters};
 }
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

