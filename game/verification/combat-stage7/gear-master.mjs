import { readFileSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';

const EQ = 'docs/design/equipment-redesign-20261212/';
const AFF = 'docs/design/combat-integration/affix-effect-ledger.csv';
const REF = 'game/verification/equipment-weight/equipment.csv';
const POW = [1, 1.08, 1.16, 1.24, 1.32, 1.4, 1.5];
const FLAT = [1, 1.5, 2, 2.5, 3, 3.5, 4];
const no = '—';
function csv(s) {
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (quoted && s[i+1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === ',') { row.push(value); value = ''; }
    else if (!quoted && c === '\n') { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (quoted) throw Error('Unterminated CSV quote');
  if (row.length || value) rows.push([...row, value]);
  const header = rows.shift();
  return rows.filter(r => r.length > 1 || r[0]).map(r => {
    if (r.length !== header.length) throw Error('CSV column drift: ' + r[0]);
    return Object.fromEntries(header.map((v,i) => [v,r[i]]));
  });
}
function tables(s) {
  let star, source;
  return s.split(/\r?\n/).flatMap((line,i) => {
    const h = line.match(/^## ★([1-7])/);
    if (h) { star = +h[1]; return []; }
    if (line.startsWith('### ')) { source = line.slice(4); return []; }
    if (!/^\| [\w-]+／/.test(line) || line.startsWith('| ID／')) return [];
    return [{star, source, line: i + 1, cells: line.split('|').slice(1,-1).map(v=>v.trim())}];
  });
}
const parseTokens = (s, owner) => !s || s === no ? [] : s.split(/[;、]/).map(token => {
  const m = token.trim().match(/^([A-Z_]+(?::[a-z_]+)?)([+-]\d+(?:\.\d+)?)(%|pt)?$/);
  if (!m) throw Error('Unrecognized fixed/base token ' + owner + ': ' + token);
  return {id:m[1], amount:Number(m[2])};
});
const plist = s => s ? s.split('|') : [];
const numeric = (s, owner) => {
  if (!/^\d+(?:\.\d+)?$/.test(s)) throw Error('Unrecognized numeric token ' + owner + ': ' + s);
  return +s;
};
const nameParts = s => s.split('／', 2);
function stats(s, slot, owner) {
  if (slot === 'weapon') return {weaponPower: numeric(s,owner)};
  const vals = s.split('/');
  if (vals.length !== 4) throw Error('Expected DEF/RES/HP/MP: ' + owner);
  return Object.fromEntries(['DEF','RES','HP','MP'].map((x,i)=>[x,numeric(vals[i],owner)]));
}

export function compileGearMaster({star1, star2to7, accessories, proposal, effectLedger, equipmentReference}) {
  const unresolved = [];
  const runtime = new Map(csv(equipmentReference).map(r=>[r.id,r]));
  const affixFamilies = csv(proposal).map(r => {
    const growth = r.growth_mode;
    const widths = POW.map((p,i) => {
      if (!r.new_star1_min || !r.new_star1_max) return null;
      const factor = ['flat','mnd'].includes(growth) ? FLAT[i] : growth === 'pct' ? p : 1;
      return [+(+r.new_star1_min * factor).toFixed(6),+(+r.new_star1_max * factor).toFixed(6)];
    });
    return {id:r.id, unit:r.unit, growth, widths, twoHandMultiplier:Number(r.twohand_scale),
      workshopScaled:r.workshop_scale === 'yes', currentCommon:r.current_common === 'true',
      currentFamilyWeight:Number(r.current_weight), currentCap:r.cap_existing || null,
      slotWeights:Object.fromEntries(['weapon','armor','shield','cloak','accessory'].map(k=>[k,Number(r[k+'_weight'])])),
      targets:plist(r.targets),fixedOnlyTargets:plist(r.fixed_only_targets),
      ...(growth === 'onhit' ? {randomTargets:['poison','burn','bleed','blind','weaken'],
        slotWidths:{weapon:[5,8],accessory:[3,5]},
        ruleSource:EQ+'enchantments.md#状態異常付与'} : {})};
  });
  const familiesById = new Map(affixFamilies.map(r=>[r.id,r]));
  const effectIds = csv(effectLedger).map(r=>({id:r.effect_id, label:r.name, family:r.family,
    in507:r.coverage === '#507設計対象', compatibilityAlias:r.coverage === '旧集約別名',
    linked:r.connected === 'true', fixedOnly:r.fixed_only === 'true', acquisition:r.acquisition,
    runtimePath:r.runtime_path || null, stacking:r.stacking,
    phase4Policy:r.phase4_cap_or_policy, requiredDelta:r.required_delta}));
  const effectsById = new Map(effectIds.map(r=>[r.id,r]));
  function resolve(owner, fx) {
    const linked = effectsById.get(fx.id);
    if (!linked?.linked) unresolved.push({kind:'fixed-effect',id:owner,effectId:fx.id,reason:'No connected #509 effect row; do not silently discard.'});
    return {...fx, registryStatus:linked?.compatibilityAlias ? 'compatibility-alias' : linked?.linked ? 'linked' : 'unresolved'};
  }
  const equipment = [];
  function add(row) {
    const base = runtime.get(row.id);
    if (!base) throw Error('Missing #505 equipment ID: ' + row.id);
    if (Number(base.star) !== row.star || (row.slot && base.slot !== row.slot) ||
      Number(base.common_drop_pool) !== Number(row.poolCandidate)) throw Error('Reference column mismatch: ' + row.id);
    equipment.push({...row,slot:base.slot,category:base.category,hands:base.hands_current ? Number(base.hands_current) : null,
      runtimeReference:{source:base.source,masterStatus:base.master_status},
      fixedEffects:parseTokens(row.fixedEffects,row.id).map(fx=>resolve(row.id,fx))});
    if (!row.poolCandidate) unresolved.push({kind:'acquisition-verification',id:row.id,
      reason:'Separate-public design entry; actual encounter/drop eligibility depends on generation and flags.'});
  }
  csv(star1).forEach((r,i)=>add({id:r.id,name:r.name,star:+r.star,slot:r.slot,poolCandidate:r.pool_candidate === '1',
    oldWeight:+r.old_weight,weight:+r.new_weight,base:stats(r.weapon_power_or_DEF_RES_HP_MP,r.slot,r.id),
    spellSupport:r.spell_support && !r.spell_support.startsWith('鎌術') ? numeric(r.spell_support,r.id):null,
    scytheSupport:r.spell_support.startsWith('鎌術') ? numeric(r.spell_support.slice(2).trim(),r.id):null,
    addedElement:r.added_element || null,fixedEffects:r.fixed_effects,notes:null,source:{path:EQ+'star1-equipment.csv',line:i+2}}));
  for (const {star,line,cells:c} of tables(star2to7)) {
    if (c.length !== 7) throw Error('Unexpected equipment columns at line ' + line);
    const [id,name] = nameParts(c[0]), slot = runtime.get(id)?.slot;
    const [oldWeight,weight] = c[2].split('→').map(n=>numeric(n,id));
    const [support,element] = nameParts(c[4]), scythe = support.startsWith('鎌術 ');
    add({id,name,star,slot,poolCandidate:!c[1].includes('別枠'),oldWeight,weight,base:stats(c[3],slot,id),
      spellSupport:support === no || scythe ? null : numeric(support,id),scytheSupport:scythe ? numeric(support.slice(3),id):null,
      addedElement:element === no ? null : element,fixedEffects:c[5],notes:c[6],source:{path:EQ+'star2-7-equipment.md',line}});
  }
  for (const {star,line,cells:c} of tables(accessories)) {
    if (c.length !== 5) throw Error('Unexpected accessory columns at line ' + line);
    const [id,authorName] = nameParts(c[0]);
    add({id,name:authorName.replace(/（別枠）$/,''),star,poolCandidate:!authorName.endsWith('（別枠）'),
      oldWeight:0,weight:0,base:Object.fromEntries(parseTokens(c[1],id).map(v=>[v.id,v.amount])),spellSupport:null,
      scytheSupport:null,addedElement:null,fixedEffects:c[2],notes:[c[3],c[4]].join('；'),source:{path:EQ+'accessories.md',line}});
  }
  for (const [name,rows,count] of [['equipment',equipment,758],['families',affixFamilies,56],['#507 effects',effectIds.filter(r=>r.in507),181]]) {
    if (rows.length !== count || new Set(rows.map(r=>r.id)).size !== count) throw Error('Unexpected or duplicate ' + name + ': ' + rows.length);
  }
  if (equipment.filter(r=>r.poolCandidate).length !== 689) throw Error('Expected 689 pool candidates.');
  for (const e of effectIds.filter(e=>e.in507)) {
    if (!familiesById.has(e.family)) unresolved.push({kind:'effect-family',id:e.id,effectId:e.id,reason:'Missing authored family in #507.'});
    if (!e.linked) unresolved.push({kind:'effect-runtime-link',id:e.id,effectId:e.id,reason:'Not connected in #509.'});
  }
  const proposedFixedAccessoryStatus = equipment.filter(e=>e.slot==='accessory' && e.fixedEffects.some(f=>f.id.startsWith('STATUS_ON_HIT:')));
  for (const e of proposedFixedAccessoryStatus) unresolved.push({kind:'fixed-accessory-status-routing',id:e.id,
    reason:'Effect ID is known, but collection of fixed accessory on-hit effects must be verified in the trial engine.'});
  return {equipment,affixFamilies,effectIds,unresolved};
}

export function readGearMaster(repoRoot) {
  const read = p => readFileSync(join(repoRoot,p),'utf8');
  return compileGearMaster({star1:read(EQ+'star1-equipment.csv'),star2to7:read(EQ+'star2-7-equipment.md'),
    accessories:read(EQ+'accessories.md'),proposal:read(EQ+'affix-proposal.csv'),
    effectLedger:read(AFF),equipmentReference:read(REF)});
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolvePath(process.argv[1])).href) {
  const root = resolvePath(process.argv[2] || '.');
  process.stdout.write(JSON.stringify(readGearMaster(root)) + '\n');
}
