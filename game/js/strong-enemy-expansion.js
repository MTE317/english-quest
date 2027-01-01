import {strongEnemyDesigns} from './strong-enemy-expansion-data.js';
import {applyFormationChanges} from './enemy-profile-v1.js';
import {currentMonsterRole} from './enemy-placement-role.js';

const icons={bird:'🐦',beast:'🐺',humanoid:'⚔️',insect:'🪲',plant:'🌿',amorphous:'🟢',aquatic:'🐟',undead:'💀',ghost:'👻',spirit:'✨',fairy:'🧚',golem:'🗿',giant:'🪨',machine:'⚙️',dragon:'🐉',demon:'👿',aberration:'🌀',divine_beast:'🦄'};
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const unique=values=>[...new Set(values)];

function applyFloor(row,plan,design) {
  const old=row.worldEncounter;
  const prior=old?.formation?.patterns??[];
  const replacements=new Map((plan.replacePatterns??[]).map(p=>[p.patternId,p.enemies]));
  const patterns=[...prior,...structuredClone(plan.addedPatterns??[])].map(p=>{
    if(!Object.hasOwn(plan.finalPatternWeights,p.id))throw Error('強敵追加: 未設計編成 '+design.site+' '+p.id);
    return {...p,weight:plan.finalPatternWeights[p.id],enemies:replacements.get(p.id)??p.enemies};
  });
  if(patterns.length!==Object.keys(plan.finalPatternWeights).length)throw Error('強敵追加: 編成不足 '+design.site);
  const counts=plan.finalCounts;
  const pool=unique(patterns.flatMap(p=>p.enemies));
  const section={...old,id:old?.id??plan.sectionId,battles:1,floorNumbers:[row.floor],
    pool,counts:[Math.min(...Object.keys(counts).map(Number)),Math.max(...Object.keys(counts).map(Number))],
    formation:{...old?.formation,counts,patterns}};
  if(section.weights)delete section.weights;
  if(section.soloMonsters)section.soloMonsters=section.soloMonsters.filter(id=>pool.includes(id));
  row.worldEncounter=section;
  row.enemiesPerBattle=Object.entries(counts).reduce((sum,[n,w])=>sum+Number(n)*w/100,0);
  row.strongExpansionRevision=1;
}

export function installStrongEnemyExpansion(data) {
  const preview=data.encounterStatPreview;
  const nodes=new Map(data.worldRoutes.nodes.map(n=>[n.id,n]));
  // Snapshot reference rewards before inserting new entries, never modify original rewards.
  const strong=[...data.monsters.values()].filter(m=>currentMonsterRole(data,m.id)==='strong'&&m.baseExp>0&&m.baseAp>0);
  const actionCounts={...data.balance.enemy_action_counts};
  for(const d of strongEnemyDesigns){
    if(data.monsters.has(d.id)||!nodes.has(d.site))throw Error('強敵追加: ID不正 '+d.id);
    const reference=strong.filter(m=>m.rank===d.star);
    const nearest=reference.length?reference:strong.filter(m=>Math.abs(m.rank-d.star)===Math.min(...strong.map(s=>Math.abs(s.rank-d.star))));
    const stats=Object.freeze({...d.stats});
    const key=d.star+':'+preview.active[d.star];
    // Append only new IDs; all previously pinned IDs retain the same values.
    preview.revisions.get(key).set(d.id,stats);
    preview.combat.get(key).actions.set(d.id,d.actions);
    actionCounts[d.id]=d.actions;
    data.rewardProfiles[d.id]={role:'strong'};
    data.monsters.set(d.id,{id:d.id,name:d.name,rank:d.star,role:'strong',types:[d.type],
      ...Object.fromEntries(Object.entries(d.affinity).map(([k,v])=>[k,v.filter(element=>element!=='none')])),statusAffinity:{...d.statusAffinity},fixedStats:stats,
      baseExp:median(nearest.map(m=>m.baseExp)),baseAp:median(nearest.map(m=>m.baseAp)),
      dungeons:[d.site],season:'all',isBoss:false,icon:icons[d.type],appearance:d.appearance,
      hpMul:1,atkMul:1,defMul:1,resMul:1,spdMul:1,attackElement:d.skills[0].element,
      magicRate:d.skills[0].magic?1:0,status:null,statusRate:0,tactics:null,actionCount:d.actions,
      strongExpansionEvade:d.evade,skillProfile:{version:2,level:stats.level,role:'strong',
        strongExpansion:true,special:structuredClone(d.special),skills:structuredClone(d.skills)}});
    const node=nodes.get(d.site);
    let rows=data.dungeonFloors.filter(r=>r.dungeonId===d.site);
    if(d.extraFloor){
      for(const row of rows)row.floor++;
      node.fixedBattles=Object.fromEntries(Object.entries(node.fixedBattles).map(([f,v])=>[Number(f)+1,v]));
      node.battles++;
      node.strongExpansionBossRush=true;
      data.dungeons.get(d.site).floors++;
      const row={dungeonId:d.site,floor:1,enemyLevel:node.level,battles:1,
        enemiesPerBattle:1,lastBattleIsBoss:false,returnPointAfter:false,bossEscorts:0};
      const first=data.dungeonFloors.indexOf(rows[0]);
      data.dungeonFloors.splice(first,0,row);
      rows=[row,...rows];
    }
    for(const row of rows){
      if(row.worldFixedEncounter)continue;
      applyFormationChanges(row);
      const plan=d.floors.find(p=>p.floor===row.floor);
      if(plan)applyFloor(row,plan,d);
      else if(row.worldEncounter){
        row.worldEncounter={...row.worldEncounter,battles:1,floorNumbers:[row.floor]};
        row.strongExpansionRevision=1;
      }
    }
    node.sections=rows.filter(r=>r.worldEncounter).map(r=>structuredClone(r.worldEncounter));
    node.pool=unique(node.sections.flatMap(s=>s.pool));
    node.counts=node.sections[0]?.counts;
    node.habitat=unique([...node.pool,...Object.values(node.fixedBattles??{}).flatMap(f=>f.enemies),
      ...(node.bounties??[]).map(b=>b.id)]).map(id=>({id,season:data.monsters.get(id).season||'all'}));
    if(d.floors.some(p=>p.replacePatterns)){
      const volk=data.monsters.get('map4_melt_volk');
      volk.dungeons=volk.dungeons.filter(id=>id!==d.site);
    }
  }
  data.balance={...data.balance,enemy_action_counts:actionCounts};
  return data;
}
