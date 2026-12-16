// Exact retirement IDs only. This archive is inert and never restores effects or unlocks.
export const RETIRED_AFTERGLOW_SKILL='common_mana_afterglow';
export const RETIRED_AFTERGLOW_TREE='mana_afterglow';

const skillIsRetired=data=>data.skills && !data.skills.has(RETIRED_AFTERGLOW_SKILL);
const treeIsRetired=data=>data.commonTree && !data.commonTree.some(node=>node.id===RETIRED_AFTERGLOW_TREE);

export function archiveManaAfterglow(data,member) {
  const skillRetired=skillIsRetired(data);
  const treeRetired=treeIsRetired(data);
  const hadSkill=skillRetired && (member.learned??[]).includes(RETIRED_AFTERGLOW_SKILL);
  const hadTree=treeRetired && (member.common??[]).includes(RETIRED_AFTERGLOW_TREE);
  if(hadSkill || hadTree) {
    const prior=member.retiredManaAfterglow;
    member.retiredManaAfterglow={
      learned: Boolean(prior?.learned || hadSkill),
      commonTree: Boolean(prior?.commonTree || hadTree),
    };
  }
}

export function retireManaAfterglow(data,member) {
  archiveManaAfterglow(data,member);
  if(skillIsRetired(data)) {
    if(Array.isArray(member.learned))member.learned=member.learned.filter(id=>id!==RETIRED_AFTERGLOW_SKILL);
    if(member.skillLevels)delete member.skillLevels[RETIRED_AFTERGLOW_SKILL];
    for(const key of ['actions','passives']) {
      if(Array.isArray(member.loadout?.[key]))member.loadout[key]=member.loadout[key].filter(id=>id!==RETIRED_AFTERGLOW_SKILL);
    }
    if(Array.isArray(member.loadout?.ultimate))member.loadout.ultimate=member.loadout.ultimate.filter(id=>id!==RETIRED_AFTERGLOW_SKILL);
    else if(member.loadout?.ultimate===RETIRED_AFTERGLOW_SKILL)member.loadout.ultimate=null;
  }
  if(treeIsRetired(data) && Array.isArray(member.common))member.common=member.common.filter(id=>id!==RETIRED_AFTERGLOW_TREE);
}
