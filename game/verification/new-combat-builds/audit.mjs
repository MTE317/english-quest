import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseCsv } from '../../js/csv.js';

const path = '../../../docs/design/';
const buildBase = 'integrated-builds-v3-20261212/';
const growthBase = 'job-growth-capacity-ultimate-20261212/';
const equipmentBase = 'equipment-redesign-20261212/';
const read = file => readFileSync(new URL(path + file, import.meta.url), 'utf8');
const csv = file => {
  const parsed = parseCsv(read(file));
  assert.deepEqual(parsed.errors, [], file);
  return parsed.rows;
};
const select = id => id.startsWith('V2-') ? id : 'V2-' + id;
function index(rows, key) {
  const out = new Map();
  for (const row of rows) {
    assert(row[key] && !out.has(row[key]), `duplicate/missing ${key}: ${row[key]}`);
    out.set(row[key], row);
  }
  return out;
}
const slots = {main:'weapon',off:'offhand',head:'head',body:'body',arm:'arm',cloak:'cloak',acc1:'accessory',acc2:'accessory'};
const bodySlots = ['head','body','arm'];
const kindLabel = {sword:'剣',greatsword:'大剣',dagger:'短剣',bow:'弓',katana:'刀',tome:'魔導書',staff:'杖',scythe:'鎌',fan:'扇'};
const shieldLabel = {small_shield:'小盾',shield:'中盾',great_shield:'大盾'};
const armorLabel = {l:'軽',m:'中',h:'重'};
const accessoryLabel = {ring:'指輪',bracelet:'腕輪',necklace:'首飾り',charm:'お守り'};
const supportedMappings = new Set(['same_id_name','unique_same_job_name']);
function equipmentIndex() {
  // The only data needed here are identities, category, hands and weight.
  const rows = csv(equipmentBase + 'star1-equipment.csv').map(r => ({
    id:r.id, star:+r.star, label:kindLabel[r.category] ?? shieldLabel[r.category]
      ?? armorLabel[r.category?.[0]] ?? r.category, slot:r.slot, weight:+r.new_weight, hands:+r.hands
  }));
  // ★1 CSV does not use the same vocabulary for armor as the later Markdown tables.
  for (const row of rows) if (row.slot === 'accessory') {
    const source = row.label;
    row.label = accessoryLabel[source] ?? source;
  }
  let star = null;
  for (const line of read(equipmentBase + 'star2-7-equipment.md').split(/\r?\n/)) {
    const heading = line.match(/^## ★([2-7])\b/u);
    if (heading) star = +heading[1];
    // Explicit ID, not table header; preserve slot class in the Japanese label.
    const m = line.match(/^\| ([a-z][a-z0-9_]+)／[^|]+ \| ([^|]+?) \| \d+→(\d+) \|/u);
    if (m && star) rows.push({id:m[1],star,label:m[2],weight:+m[3],hands:m[2].includes('両手')?2:m[2].includes('片手')?1:0});
  }
  let group=null;star=null;
  for (const line of read(equipmentBase + 'accessories.md').split(/\r?\n/)) {
    const heading = line.match(/^## ★([1-7])\b/u);
    if (heading) {star=+heading[1];group=null;}
    const sub=line.match(/^### (マント|指輪|首飾り|腕輪|お守り)\s*$/u);
    if(sub)group=sub[1];
    const m=line.match(/^\| ([a-z][a-z0-9_]+)／[^|]+ \|/u);
    if (m && star && group)rows.push({id:m[1],star,label:group,weight:0,hands:0});
  }
  return index(rows,'id');
}
const val = x => Number(x ?? 0);
export function audit() {
  const profiles = index(JSON.parse(read(buildBase + 'build-profiles.json')), 'id');
  const jobs = index(csv(growthBase + 'job-growth.csv'), 'job_id');
  const currentJobs=index(csv('ap-progression/live-jobs.csv'),'job_id');
  const active = index(csv('active-v3-performance-20261212/active-v3-proposal.csv'),'design_id');
  const passive = index(csv(growthBase + 'passive-v3-proposal.csv'),'design_id');
  const ult = index(csv(growthBase + 'ultimate-v3.csv'),'design_id');
  const ap = index(csv('ap-progression/skill-ap-ledger.csv'),'design_id');
  const gatePortfolios = index(csv(buildBase + 'ap-gate-portfolios.csv'),'build_id');
  const equipment = equipmentIndex();
  const evidence = [];
  for (const [id, profile] of profiles) {
    const p = profile; const notes = [], mappings=[], selectedRows=[];
    const caps = [0,0,0]; const jobsInvolved = new Set([p.job]);
    for(const [i, [names, design]] of [[p.active,active],[p.passive,passive],[p.ultimate,ult]].entries()) {
      for(const sid of names.map(select)) {
        const row = design.get(sid), cost=ap.get(sid);
        assert(row && cost, sid);
        jobsInvolved.add(cost.job_id);
        selectedRows.push(cost);
        caps[i] += i===2?1:val(row.v3_cost_candidate);
        if(i===2) assert.equal(+row.ex,100,sid);
        mappings.push([sid,supportedMappings.has(cost.mapping)?cost.current_id:null,cost.mapping]);
        const cond = row.equipment_condition;
        if (!cond || cond.startsWith('なし')) continue;
        if (cond.includes('要照合')) notes.push(['design_gear_condition_unresolved',sid,cond]);
        else if ((Object.values(kindLabel).includes(cond) && kindLabel[p.kind]!==cond)
          || (cond==='両手武器' && p.hands!==2)
          || (cond==='盾' && !shieldLabel[p.off])
          || (Object.values(shieldLabel).includes(cond) && shieldLabel[p.off]!==cond))
          notes.push(['design_gear_conflict',sid,cond]);
      }
    }
    assert.equal(new Set(selectedRows.map(s=>s.design_id)).size,selectedRows.length,id);
    const sum = (rows, key) => rows.reduce((s,r)=>s+val(r[key]),0);
    assert.deepEqual([...jobsInvolved].sort(), [...p.jobsUsed].sort(), id);
    assert.deepEqual(caps.slice(0,2),[p.activeCost,p.passiveCost], id);
    assert(caps.every((x,i)=>x<=[15,15,3][i]), id);
    const gate = gatePortfolios.get(id);
    const extra = (gate.extra_ids_not_equipped||'').split(';').filter(Boolean).map(select).map(s=>{
      const row=ap.get(s); assert(row,s); return row;
    });
    const allRows = [...selectedRows,...extra];
    const allIds = new Set(allRows.map(r=>r.design_id));
    assert.equal(allIds.size,allRows.length,id+' purchased duplications');
    for (const row of allRows) {
      for (const pre of JSON.parse(row.prereq_proposed||'[]')) {
        const source=ap.get(pre.id);
        assert(source && +source.max_lv>=pre.level, `invalid prerequisite ${row.design_id} -> ${pre.id}`);
        if (!(allIds.has(pre.id) && (!extra.includes(source)||pre.level===1))) {
          notes.push(['unfunded_proposed_prerequisite',row.design_id,pre.id,pre.level]);
        }
      }
    }
    const totals={learn:sum(selectedRows,'learn_B'),max:sum(selectedRows,'total_B'),gate:sum(extra,'learn_B')};
    // #514's fixture totals are authoring snapshots; let differences surface as audit findings.
    for (const [k,v] of Object.entries({learn:p.apLearnSelected,max:p.apMaxSelected,gate:+gate.illustrative_gate_extra_learn_B})) {
      if (totals[k]!==v) notes.push(['ap_total_difference',k,v,totals[k]]);
    }
    for(const row of selectedRows.filter(r=>ult.has(r.design_id))) {
      const eligible=allRows.filter(r=>r.job_id===row.job_id && r.ultimate_eligible==='1');
      const invested=eligible.reduce((s,r)=>s+val(extra.includes(r)?r.learn_B:r.total_B),0);
      if(eligible.length<3||invested<80||!eligible.some(r=>active.has(r.design_id))||!eligible.some(r=>passive.has(r.design_id))) {
        notes.push(['ultimate_gate_not_met',row.design_id,eligible.length,invested]);
      }
    }
    evidence.push({id,job:p.job,tier:p.jobTiers[0],caps,weightCap:+jobs.get(p.job).weight_cap,
      currentGoldFixtureLowerBounds:{ifMainAlreadyVisited:[...jobsInvolved].filter(j=>j!==p.job)
        .reduce((n,j)=>n+val(currentJobs.get(j).current_first_switch_gold),0),
        partyUnlockAllFromLocked:[...jobsInvolved].reduce((n,j)=>n+val(currentJobs.get(j).current_party_unlock_gold),0)},
      mappings,notes,totals});
  }
  const unique = new Set(), gearCases=[];
  for(const row of csv(buildBase+'equipment-cases.csv')) {
    const p=profiles.get(row.build_id), star=+row.star; assert(p && star>=1 && star<=7);
    const key=`${p.id}:${star}`;assert(!unique.has(key),key);unique.add(key);
    let sum=0;const notes=[];
    for(const slot of Object.keys(slots)) {
      const id = row[slot+'_id']; if (!id) {assert(slot==='off'&&p.off==='none',key+':'+slot);continue;}
      const found=equipment.get(id);assert(found,key+':'+slot+':'+id);assert.equal(found.star,star,key+':'+id);
      const base = found.label.split('・')[0];
      if(slot==='main'){assert.equal(base,kindLabel[p.kind],key+':'+id);assert.equal(found.hands,p.hands,key+':'+id);}
      else if(slot==='off' && p.off==='same'){assert.equal(id,row.main_id,key);assert.equal(found.hands,1,key);}
      else if(slot==='off') {assert.equal(p.hands,1,key);assert(base===shieldLabel[p.off]||(p.off==='shield'&&base==='盾'),key+':'+id+':'+base);}
      else if(bodySlots.includes(slot)){assert(base.startsWith(armorLabel[p.armor[bodySlots.indexOf(slot)]]),key+':'+id+':'+base);}
      else if(slot.startsWith('acc')){assert(base.startsWith(accessoryLabel[p.accessories[+slot.at(-1)-1]]),key+':'+id+':'+base);}
      sum+=found.weight;
    }
    const cap=+jobs.get(p.job).weight_cap;
    if(sum!==+row.weight || cap!==+row.weight_cap) notes.push(['weight_diff',+row.weight,+row.weight_cap,sum,cap]);
    if(sum>cap) notes.push(['overweight',sum,cap]);
    gearCases.push({buildId:p.id,star,weight:sum,cap,headroom:cap-sum,notes});
  }
  assert.equal(profiles.size,18);
  assert.equal(gearCases.length,126);
  return {scope:'static-proposal audit; no combat, live ownership, or acquisition assertions',
    counts:{profiles:profiles.size,gearCases:gearCases.length,distinctSelectedDesigns:new Set(evidence.flatMap(x=>x.mappings.map(m=>m[0]))).size,
    unmappedSelectedOccurrences:evidence.flatMap(x=>x.mappings.filter(m=>!m[1])).length},evidence,gearCases};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) console.log(JSON.stringify(audit(),null,2));
