import assert from 'node:assert/strict';
import {changeJob, jobWeightPlan} from '../../js/growth.js';

// Same families as all50-loadout, indexed by the current default party.
const families = {
  warrior: 'warrior monk dark_knight berserker samurai ascetic executioner pirate hero demon_lord sword_saint overlord',
  knight: 'knight paladin gladiator dragoon puppeteer machinist',
  thief: 'hunter thief ninja assassin bounty_hunter gunner beastmaster jester gambler archaeologist',
  white_mage: 'white_mage warrior_monk shrine_maiden apothecary saint',
  bard: 'bard dancer strategist merchant cook',
  black_mage: 'black_mage spellblade elementalist witch hexer necromancer onmyoji summoner druid astrologer alchemist sage',
};
const replacement = new Map(Object.entries(families).flatMap(([base,ids]) =>
  ids.split(' ').map(id=>[id,base])));

export function substitutes(data, specs) {
  assert.deepEqual([...replacement.keys()].sort(),data.jobs.map(j=>j.id).sort());
  assert.deepEqual(specs.map(s=>s.job).sort(),Object.keys(families).sort());
  return [...replacement.keys()].filter(id=>id!==replacement.get(id));
}

export function substitute(data, game, id) {
  const index = game.party.findIndex(m=>m.job===replacement.get(id));
  assert(index>=0 && data.jobsById.has(id),id);
  // Only for synthetic single encounters. No arena completion or free AP
  // is written to the organic campaign.
  game.unlockedJobs = [...new Set([...(game.unlockedJobs??[]),id])];
  const plan = jobWeightPlan(data,game.party[index],id);
  changeJob(data,game,index,id,{removeUids:plan?.removed.map(x=>x.uid)??[]});
  assert.equal(game.party[index].job,id);
  return index;
}
