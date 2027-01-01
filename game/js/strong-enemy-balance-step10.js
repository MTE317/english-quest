// STEP10: targeted corrections from STEP9B combat diagnostics.
// The original STEP5 designs and previous placement revisions remain available.
import {applyFormationChanges} from './enemy-profile-v1.js';

const statChanges = [
  {id:'map1_hill_crown_florula',star:1,revision:8,hp:3073,actions:2},
  {id:'map1_field_great_mantis',star:1,revision:8,hp:2542,actions:2},
  {id:'map13_strong_087',star:8,revision:3,hp:11760,profile:p=>{p.special.prepareFromRound=1;}},
  {id:'map11_strong_079',star:10,revision:3,hp:24765,profile:p=>{p.special.hpThreshold=.8;}},
  {id:'map17_strong_109',star:12,revision:3,hp:19063,profile:p=>{
    p.special.afterSkillMaxUses=1;
    p.skills.find(s=>s.name==='雪蓮弾').maxUses=1;
  }},
];
const formations = new Map([
  ['map3_wave_shore',{id:'map3_strong_019',from:'map3_shore_kail',to:'map3_coral_momu'}],
  ['map3_pearl_cove',{id:'map3_pearl_klav',from:'map3_shore_kail',to:'map3_pearl_niad'}],
  ['map3_coral_shoals',{id:'map3_strong_020'}],
  ['map9_drift_beach',{id:'map9_strong_062'}],
  ['map4_primeval_dragon_den',{id:'map4_den_ohrun'}],
  ['map5_alloy_vault',{id:'map5_alloy_bruk'}],
]);
const unique=values=>[...new Set(values)];
const sum=values=>values.reduce((a,b)=>a+b,0);

// Express each pattern in joint probability units. Move only the target's
// mixed probability to its existing solo pattern; all other joint odds stay fixed.
function soloOnly(formation,id) {
  const {counts,patterns}=formation;
  const mixed=patterns.filter(p=>p.count>1&&p.enemies.includes(id));
  if(!mixed.length)return formation;
  const solo=patterns.find(p=>p.count===1&&p.enemies[0]===id);
  if(!solo)throw Error('STEP10: no solo formation '+id);
  const total=sum(Object.values(counts));
  const byCount=new Map(Object.keys(counts).map(n=>[+n,sum(patterns.filter(p=>p.count===+n).map(p=>p.weight))]));
  const joint=p=>100*counts[p.count]/total*p.weight/byCount.get(p.count);
  const transfer=sum(mixed.map(joint));
  const next=patterns.filter(p=>!mixed.includes(p)).map(p=>{
    const weight=joint(p)+(p===solo?transfer:0);
    return {...p,weight,...(Object.hasOwn(p,'jointProbabilityPercent')?{jointProbabilityPercent:weight}:{})};
  });
  const nextCounts={};
  for(const p of next)nextCounts[p.count]=(nextCounts[p.count]??0)+p.weight;
  return {...formation,counts:nextCounts,patterns:next};
}

function tuneFloor(row,change) {
  const old=row.worldEncounter?.formation;
  if(!old||row.worldFixedEncounter)return;
  // Existing sites have their original formation patches applied on departure.
  // Resolve them before editing and mark the result so they cannot apply twice.
  const patched={...row};
  applyFormationChanges(patched);
  const f=patched.worldEncounter.formation;
  const next=change.from
    ? {...f,patterns:f.patterns.map(p=>p.enemies.includes(change.id)&&p.enemies.includes(change.from)
      ? {...p,enemies:p.enemies.map(id=>id===change.from?change.to:id)}:p)}
    : soloOnly(f,change.id);
  if(change.from ? next.patterns.every((p,i)=>p===f.patterns[i]) : next===f)return;
  const pool=unique(next.patterns.flatMap(p=>p.enemies));
  const counts=Object.keys(next.counts).map(Number);
  const section={...patched.worldEncounter,battles:1,floorNumbers:[row.floor],pool,
    counts:[Math.min(...counts),Math.max(...counts)],formation:next};
  delete section.weights;
  if(section.soloMonsters)section.soloMonsters=section.soloMonsters.filter(id=>pool.includes(id));
  row.worldEncounter=section;
  row.enemiesPerBattle=sum(Object.entries(next.counts).map(([n,w])=>+n*w))/sum(Object.values(next.counts));
  row.strongExpansionRevision=1;
}

export function installStrongEnemyBalanceStep10(data) {
  const preview=data.encounterStatPreview, active={...preview.active};
  const prior=new Map(), actions={...data.balance.enemy_action_counts};
  for(const change of statChanges) {
    const {id,star,revision,hp,profile}=change;
    const key=star+':'+revision;
    if(active[star]!==revision) {
      const oldKey=star+':'+active[star];
      if(preview.revisions.has(key))throw Error('STEP10: duplicate stat revision '+key);
      preview.revisions.set(key,new Map(preview.revisions.get(oldKey)));
      const rules=preview.combat.get(oldKey);
      preview.combat.set(key,{...rules,actions:new Map(rules.actions)});
      active[star]=revision;
    }
    const rows=preview.revisions.get(key), original=rows.get(id), monster=data.monsters.get(id);
    if(!original||!monster)throw Error('STEP10: missing strong enemy '+id);
    const stats=Object.freeze({...original,hp});
    rows.set(id,stats);
    if(change.actions) {
      preview.combat.get(key).actions.set(id,change.actions);
      actions[id]=change.actions;
    }
    if(profile) {
      prior.set(id,{stats:monster.fixedStats,profile:monster.skillProfile,star,revision});
      const next=structuredClone(monster.skillProfile);
      profile(next);
      data.monsters.set(id,{...monster,fixedStats:stats,skillProfile:next});
    }
  }
  preview.active=Object.freeze(active);
  data.strongEnemyStep10Prior=prior;
  data.balance={...data.balance,enemy_action_counts:actions};

  for(const [site,change] of formations) {
    const node=data.worldRoutes.nodes.find(n=>n.id===site);
    const rows=data.dungeonFloors.filter(r=>r.dungeonId===site);
    for(const row of rows)tuneFloor(row,change);
    // Keep route metadata aligned with the actual per-floor authored draws.
    node.sections=rows.filter(r=>r.worldEncounter).map(r=>({...structuredClone(r.worldEncounter),battles:1,floorNumbers:[r.floor]}));
    node.pool=unique(node.sections.flatMap(s=>s.pool));
    node.counts=node.sections[0]?.counts;
    node.habitat=unique([...node.pool,...Object.values(node.fixedBattles??{}).flatMap(f=>f.enemies),
      ...(node.bounties??[]).map(b=>b.id)]).map(id=>({id,season:data.monsters.get(id).season||'all'}));
  }
  return data;
}

// Old expeditions use their pinned placement table, not the current global
// special profile. Already-materialized battles retain their own snapshots.
export function priorStrongEnemyStep10(data,id,star) {
  const prior=data.strongEnemyStep10Prior?.get(id);
  const pinned=data.encounterStatsByStar?.get(star);
  if(prior&&pinned&&pinned!==data.encounterStatPreview.revisions.get(star+':'+prior.revision))return prior;
  return undefined;
}
