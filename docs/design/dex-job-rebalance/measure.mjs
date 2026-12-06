// Design-only analytical harness. Never patches or writes game/ or data/.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { parseCsv } from '../../../game/js/csv.js';
import { buildGameData, GAME_FILES } from '../../../game/js/gamedata.js';
import { baseStat, computeStats, weaponPower, spellPower, scytheSpellPower, SLOTS } from '../../../game/js/character.js';
import { makeEnemy, elementMul, createBattle, setPending, resolvePending } from '../../../game/js/battle.js';
import { createNewGame } from '../../../game/js/game-state.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../..');
const out = resolve(here, 'results');
const read = path => readFileSync(resolve(root, path), 'utf8').replace(/^\uFEFF/, '');
const json = path => JSON.parse(read(path));
const proposal = json(relative(root, resolve(here, 'proposal.json')));
const levels = [1, 10, 25, 50, 75, 99];
const statKeys = proposal.stat_order;
const round = x => Math.round(x * 10000) / 10000;
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (a, b) => round((b / a - 1) * 100);
const csvCell = x => '"' + String(x ?? '').replaceAll('"', '""') + '"';
function csv(name, rows) {
  assert(rows.length > 0, name);
  const keys = Object.keys(rows[0]);
  writeFileSync(resolve(out, name), [keys, ...rows.map(r => keys.map(k => r[k]))].map(r => r.map(csvCell).join(',')).join('\n') + '\n');
}
function table(keys, rows) {
  return ['| ' + keys.join(' | ') + ' |', '| ' + keys.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + r.map(v => String(v).replaceAll('|','／')).join(' | ') + ' |')].join('\n');
}
const inputs = Object.entries(GAME_FILES).map(([key,file])=>[null,key,file]);
const raw = Object.fromEntries(inputs.map(([, key, file]) => [key, file.endsWith('.json') ? json('data/' + file) : parseCsv(read('data/' + file)).rows]));
const before = buildGameData(raw);
const after = structuredClone(before);
assert.equal(before.jobs.length, 50);
assert.equal(proposal.jobs.length, 50);
assert.equal(new Set(proposal.jobs.map(j => j.id)).size, 50);
assert.deepEqual(Object.keys(proposal.weapon_weights).sort(), [...before.weaponTypes.keys()].sort());
for (const [id, weights] of Object.entries(proposal.weapon_weights)) {
  assert(Math.abs(Object.values(weights).reduce((a,b)=>a+b,0) - (id === 'gun' ? .5 : 1)) < 1e-10);
}
for (const job of proposal.jobs) {
  assert(before.jobsById.has(job.id));
  assert.deepEqual(Object.keys(job.grades), statKeys);
  assert(Object.values(job.grades).every(g => /^[ABCD]$/.test(g)));
  after.jobsById.get(job.id).grades = { ...job.grades };
}
assert.deepEqual(before.jobs.map(j => j.id).sort(), proposal.jobs.map(j => j.id).sort());
assert.equal(before.jobs.filter(j => j.tier === 'base').length, 8);
assert.equal(before.jobs.filter(j => j.tier === 'additional').length, 36);
assert.equal(before.jobs.filter(j => j.tier === 'legendary').length, 6);
// All runtime JS and data inputs are pinned, including generated runtime dispatch.
function walk(dir) {
  return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir+'/'+e.name) : [dir+'/'+e.name]);
}
const sourcePaths = [...new Set([...inputs.map(([, , f]) => 'data/'+f), ...walk('game/js').filter(p => p.endsWith('.js'))])].sort();
const manifest = Object.fromEntries(sourcePaths.map(path => [path, createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex')]));
if (!process.argv.includes('--record-sources')) {
  assert.deepEqual(manifest, json(relative(root, resolve(here,'source-manifest.json'))), 'Source drift: rebase/review before recording new sources');
} else writeFileSync(resolve(here,'source-manifest.json'), JSON.stringify(manifest,null,2)+'\n');
mkdirSync(out, { recursive: true });
function member(job, lv, kind, star, { rarity='common', enh=0, armor=true }={}) {
  const equip = Object.fromEntries(SLOTS.map(k => [k,null]));
  const gear = def => ({ id:def.id, uid:1, enh, rarity, affixes:{}, enchants:[] });
  if (kind) {
    const def = [...before.equipment.values()].find(e => e.slot==='weapon' && e.kind===kind && e.star===star && !e.recipeId && !e.unique);
    assert(def, `${kind} ★${star}`); equip.weapon=gear(def);
  }
  if (armor) for (const slot of ['head','body','arm']) {
    const weight = before.jobsById.get(job).startArmorWeight;
    const def = [...before.equipment.values()].find(e => e.slot===slot && e.armorWeight===weight && e.star===star && !e.recipeId && !e.unique);
    assert(def, `${slot} ${weight} ★${star}`); equip[slot]=gear(def);
  }
  return {job,lv,equip,hp:1,mp:0,learned:[],skillLevels:{},loadout:{actions:[],passives:[]},common:[],mastery:{},persist:[]};
}
function stats(data, m, dex=false) {
  const st = computeStats(data,m);
  if (dex) st.dex = Math.round(baseStat(data,m,'dex'));
  return st;
}
function attack(data, m, st, modern=false, powerFactor=1) {
  const wt = data.weaponTypes.get(data.equipment.get(m.equip.weapon.id).kind);
  const wp = weaponPower(data,m,m.equip.weapon) * powerFactor;
  const contribution = modern
    ? Object.entries(proposal.weapon_weights[wt.id]).reduce((sum,[s,w])=>sum+st[s]*w,0)
    : wt.attackStat==='mag' ? st.mag : st.str*(wt.traits.str_mul??1);
  // Preserve current category trait separately from the agreed coefficients.
  const trait = wt.attackStat==='mag' ? st.mag*((wt.traits.mag_mul??1)-1) : 0;
  return {w:contribution+wp+trait, raw:contribution+wp, wp, contribution, trait};
}
const statRows=[], weaponRows=[], supportRows=[], jobRows=[], comparison=[];
const scenarios=[{id:'common+0',rarity:'common',enh:0},{id:'rare+5',rarity:'rare',enh:5},{id:'origin+10',rarity:'origin',enh:10}];
for (const proposalJob of proposal.jobs) {
  const job = before.jobsById.get(proposalJob.id), grades=proposalJob.grades;
  jobRows.push({id:job.id,name:job.name,tier:job.tier,...grades,archetype:proposalJob.archetype,intent:proposalJob.intent,strength:proposalJob.strength,weakness:proposalJob.weakness});
  comparison.push({id:job.id,name:job.name,...Object.fromEntries(statKeys.map(k=>[k,`${job.grades[k]??'—'}→${grades[k]}`]))});
  for (const lv of levels) {
    const star=Math.min(10,Math.ceil(lv/10));
    for (const [variant,data] of [['current',before],['proposed',after]]) {
      const m=member(job.id,lv,null,star,{armor:false}), st=stats(data,m,variant==='proposed');
      for (const key of statKeys.filter(k=>k!=='dex'||variant==='proposed')) {
        const g=data.balance.player.grade_points[data.jobsById.get(job.id).grades[key]];
        const expected=key==='hp'?70+g*30+(lv-1)*g*9:key==='mp'?12+g*6+(lv-1)*2:8+g*6+(lv-1)*g*1.6;
        assert.equal(st[key],Math.round(expected),`${variant} ${job.id} ${key} ${lv}`);
      }
      statRows.push({id:job.id,name:job.name,lv,variant,...Object.fromEntries(statKeys.map(k=>[k,st[k]??''])),crit:round(st.crit),evasion:round(st.evasion)});
    }
    const aptitude=before.jobWeaponApt.get(job.id);
    for (const kind of Object.keys(proposal.weapon_weights).filter(k=>['S','A'].includes(aptitude[k]))) {
      for (const scenario of scenarios) {
        const m=member(job.id,lv,kind,star,scenario), a=stats(before,m), b=stats(after,m,true), wa=attack(before,m,a), wb=attack(after,m,b,true);
        weaponRows.push({id:job.id,name:job.name,lv,star,weapon:kind,aptitude:aptitude[kind],equipment_id:m.equip.weapon.id,scenario:scenario.id,
          old_contribution:round(wa.contribution),new_contribution:round(wb.contribution),weapon_power:round(wb.wp),new_raw_base:round(wb.raw),old_trait_base:round(wa.w),new_trait_base:round(wb.w),change_pct:pct(wa.w,wb.w),
          new_weapon_power_80pct:round(attack(after,m,b,true,.8).w),new_weapon_power_120pct:round(attack(after,m,b,true,1.2).w),
          old_hp:a.hp,new_hp:b.hp,old_physical_ehp:round(a.hp*(1+a.def/100)),new_physical_ehp:round(b.hp*(1+b.def/100)),old_magic_ehp:round(a.hp*(1+a.res/100)),new_magic_ehp:round(b.hp*(1+b.res/100)),
          old_spd:a.spd,new_spd:b.spd,new_spd_minus10pct:round(b.spd*.9),new_spd_minus20pct:round(b.spd*.8)});
      }
    }
    const m=member(job.id,lv,job.startWeapon,star), a=stats(before,m), b=stats(after,m,true);
    const wt=before.weaponTypes.get(job.startWeapon), sp=spellPower(before,m), sc=scytheSpellPower(before,m);
    supportRows.push({id:job.id,name:job.name,lv,star,weapon:job.startWeapon,
      old_magic_base:round(a.mag+sp),new_magic_base:round(b.mag+sp),old_scythe_spell_base:round(a.mag+sp+sc),new_scythe_spell_base:round(b.mag+sp+sc),
      old_heal_base:round((a.mag+sp)*(wt.traits.heal_mul??1)),new_heal_base:round((b.mag+sp)*(wt.traits.heal_mul??1)),
      old_res_protection:Math.floor(10+.5*lv+a.res),new_res_protection:Math.floor(10+.5*lv+b.res),
      old_def_protection:Math.floor(10+.5*lv+a.def),new_def_protection:Math.floor(10+.5*lv+b.def),
      old_song_mag_bonus:round(.2*a.mag/(a.mag+100)),new_song_mag_bonus:round(.2*b.mag/(b.mag+100)),old_mp:a.mp,new_mp:b.mp,
      old_companion_base:a.str+Math.floor(a.hp*.08),new_companion_base:b.str+Math.floor(b.hp*.08)});
  }
}
csv('jobs.csv',jobRows); csv('comparison.csv',comparison); csv('stats.csv',statRows); csv('weapons.csv',weaponRows); csv('support.csv',supportRows);

// Equipment-dependent gun crossover; equal A stats isolates the weapon formula.
const gunRows=[];
for (const lv of levels) for (let star=1;star<=12;star++) for (const scenario of scenarios) {
  const s=Math.round(8+4*6+(lv-1)*4*1.6);
  const b=before.equipmentTiers.get(star).weaponBase*(1+.1*scenario.enh)*(before.rarityTable.find(r=>r.id===scenario.rarity).baseMul)*1.2;
  gunRows.push({lv,star,scenario:scenario.id,stat_A:s,aptitude:'S',sword_base:round(s+b),bow_base:round(s+b),gun_base:round(.5*s+2.5*b),gun_vs_bow_pct:pct(s+b,.5*s+2.5*b),gun_weapon_share:round(2.5*b/(.5*s+2.5*b)),minimum_unmultiplied_power_for_parity:round(s/3)});
}
csv('gun-growth.csv',gunRows);
// Sensitivity only: no category coefficient is selected or applied to the proposal.
const gunSensitivity=[];
for(const r of gunRows) for(const powerMul of [1.75,2,2.25,2.5,2.75]) {
  const sc=scenarios.find(x=>x.id===r.scenario);
  const power=before.equipmentTiers.get(r.star).weaponBase*(1+.1*sc.enh)*before.rarityTable.find(x=>x.id===sc.rarity).baseMul*1.2;
  const bow=r.stat_A+power,gun=.5*r.stat_A+powerMul*power;
  gunSensitivity.push({lv:r.lv,star:r.star,scenario:r.scenario,power_mul:powerMul,bow_base:round(bow),gun_base:round(gun),gun_vs_bow_pct:pct(bow,gun)});
}
csv('gun-power-sensitivity.csv',gunSensitivity);

// Formula-level probes of changed/retained skill paths and cross-job inheritance.
// These are not executions of a DEX-aware combat engine.
const probeSpecs=[
  ['hunter','bow','hunter_A07','trap'],['ninja','katana','ninja_A06','trap'],
  ['monk','fist','monk_A03','qigong'],['ascetic','fist','ascetic_A02','qigong'],
  ['paladin','hammer','paladin_A03','qigong'],['warrior_monk','spear','warrior_monk_A04','qigong'],
  ['witch','scythe','witch_A01','MS'],['necromancer','scythe','necromancer_A03','MS'],
  ['druid','staff','druid_A08','M'],['alchemist','gun','alchemist_A02','M'],
  ['beastmaster','whip','beastmaster_A03','C'],['beastmaster','whip','beastmaster_A07','W+C'],
  ['spellblade','sword','spellblade_A04','WB'],['spellblade','katana','spellblade_A04','WB'],
  ['machinist','hammer','machinist_A02','W'],['machinist','gun','machinist_A02','W'],
  ['dancer','dagger','thief_A07','W'],['dancer','fan','dancer_A01','M'],
  ['thief','dagger','warrior_A01','W'],['hunter','bow','monk_A03','qigong'],
  ['ninja','katana','black_mage_A01','M'],['sword_saint','katana','samurai_A03','W'],
  ['white_mage','staff','white_mage_A01','H'],['apothecary','dagger','apothecary_A01','H'],
  ['cook','dagger','cook_A02','H'],['merchant','dagger','merchant_A02','H'],
];
const probes=[];
for(const [job,weapon,skill,formula] of probeSpecs) for(const lv of levels) {
  assert(before.skills.has(skill),skill);
  const m=member(job,lv,weapon,Math.min(10,Math.ceil(lv/10))),a=stats(before,m),b=stats(after,m,true);
  const value=(data,st,modern)=>{
    const w=attack(data,m,st,modern).w, sp=spellPower(data,m), c=st.str+Math.floor(st.hp*.08);
    return ({W:w,WB:w+.35*st.mag,'W+C':w+c,C:c,M:st.mag+sp,MS:st.mag+sp+scytheSpellPower(data,m),H:(st.mag+sp)*(data.weaponTypes.get(weapon).traits.heal_mul??1),trap:modern?st.dex:st.str,qigong:st.str})[formula];
  };
  const old=value(before,a,false),next=value(after,b,true);
  probes.push({job,weapon,skill,lv,formula,old_base:round(old),new_base:round(next),change_pct:pct(old,next),inherited:before.skills.get(skill).job!==job});
  if(['qigong','M','MS','H'].includes(formula)&&a[formula==='qigong'?'str':'mag']===b[formula==='qigong'?'str':'mag'])assert.equal(old,next);
}
csv('skill-formula-probes.csv',probes);

// Midpoint quadrature for uniform turn speed [0.9,1.1], no random seed required.
function firstProbability(a,b) {
  let total=0; const n=1000;
  for(let i=0;i<n;i++) total+=Math.max(0,Math.min(1,(a*(.9+(i+.5)*.2/n)/b-.9)/.2));
  return total/n;
}
function normalExpected(data,m,st,enemy,modern) {
  const wt=data.weaponTypes.get(data.equipment.get(m.equip.weapon.id).kind);
  const magic=wt.attackStat==='mag';
  let em=Math.max(...wt.elements.map(el=>elementMul(data,enemy,el)));
  if(em>1)em*=wt.traits.weak_damage_mul??1;
  const df=magic?enemy.res:enemy.def*(1-wt.defPierce);
  const hits=wt.hits.reduce((a,b)=>a+b,0), targetFactor=wt.traits.normal_all_mul??1;
  return attack(data,m,st,modern).w*100/(100+df)*em*hits*targetFactor*(1+st.crit*(data.balance.battle.crit_mult-1))*(1-(enemy.evasion??0));
}
// Check the old analytical equation against actual engine executions, no DEX overlay.
const engineChecks=[];
for(const weapon of before.weaponTypes.keys()) {
  const damages=[]; let expected;
  for(let seed=1;seed<=64;seed++) {
    const game=createNewGame(before,Array.from({length:6},(_,i)=>({name:'probe'+i,job:'warrior',icon:'x'})));
    Object.assign(game.party[0],member('warrior',25,weapon,3));
    game.party[0].equip.weapon.affixes.CRT=-100; // isolate the damage formula from crit Bernoulli noise
    const st=stats(before,game.party[0]);game.party[0].hp=st.hp;game.party[0].mp=st.mp;
    const enemy=makeEnemy(before,'slime',{lv:1});
    Object.assign(enemy,{hp:1000000,maxHp:1000000,def:50,res:50,evasion:0,weak:[],resist:[],strongWeak:[],immune:[]});
    expected=normalExpected(before,game.party[0],st,enemy,false);
    const battle=createBattle(before,game,{enemies:[enemy],seed});
    const hp=battle.enemies[0].hp;
    battle.turn={side:'ally',i:0};setPending(battle,{type:'attack',target:0},{});
    resolvePending(before,game,battle,true);
    const damage=hp-battle.enemies[0].hp;
    assert(Math.abs(damage-expected)<=expected*.1+2,`${weapon}: engine=${damage}, analytical=${expected}`);
    damages.push(damage);
  }
  assert(Math.abs(mean(damages)-expected)/expected<.04,weapon+' mean error');
  engineChecks.push({weapon,seeds:64,expected:round(expected),observed_mean:round(mean(damages)),relative_error_pct:pct(expected,mean(damages))});
}
csv('baseline-engine-check.csv',engineChecks);
const mapRows=[];
for(const node of before.worldRoutes.nodes) {
  const ids=[...new Set(node.habitat.map(x=>x.id))];
  assert(ids.length>0,node.id);
  const enemies=ids.map(id=>makeEnemy(before,id,{dungeonId:node.id,lv:node.level}));
  for(const job of before.jobs) {
    const m=member(job.id,node.level,job.startWeapon,node.rank), a=stats(before,m), b=stats(after,m,true);
    const oldDamage=enemies.map(e=>normalExpected(before,m,a,e,false)), newDamage=enemies.map(e=>normalExpected(after,m,b,e,true));
    const firstA=enemies.map(e=>firstProbability(a.spd,e.spd)),firstB=enemies.map(e=>firstProbability(b.spd,e.spd));
    mapRows.push({map:Math.ceil(Number(node.key)/9),node:node.id,name:node.name,job:job.id,player_lv:node.level,star:node.rank,enemies:ids.length,bosses:enemies.filter(e=>e.boss).length,enemy_lv_min:Math.min(...enemies.map(e=>e.lv)),enemy_lv_max:Math.max(...enemies.map(e=>e.lv)),old_mean_normal:round(mean(oldDamage)),new_mean_normal:round(mean(newDamage)),normal_change_pct:pct(mean(oldDamage),mean(newDamage)),
      old_first_probability:round(mean(firstA)),new_first_probability:round(mean(firstB)),new_first_minus10pct:round(mean(enemies.map(e=>firstProbability(b.spd*.9,e.spd)))),new_first_minus20pct:round(mean(enemies.map(e=>firstProbability(b.spd*.8,e.spd)))),
      old_expected_physical_hits_survived:round(mean(enemies.map(e=>a.hp/(e.str*1.62*100/(100+a.def))))),new_expected_physical_hits_survived:round(mean(enemies.map(e=>b.hp/(e.str*1.62*100/(100+b.def))))),
      old_expected_magic_hits_survived:round(mean(enemies.map(e=>a.hp/(e.mag*1.62*100/(100+a.res))))),new_expected_magic_hits_survived:round(mean(enemies.map(e=>b.hp/(e.mag*1.62*100/(100+b.res)))))});
  }
}
assert.equal(before.worldRoutes.nodes.length,45);
assert.equal(mapRows.length,2250);
// Review iteration: every alternative starts from the same v1 proposal.
const initial=json(relative(root,resolve(here,'initial-proposal.json')));
const candidateSets=json(relative(root,resolve(here,'retuning-candidates.json')));
const v1=structuredClone(before);
for(const j of initial.jobs) v1.jobsById.get(j.id).grades={...j.grades};
const candidateRows=[],mapRetuning=[];
for(const group of candidateSets) {
  const original=v1.jobsById.get(group.id), live=after.jobsById.get(group.id);
  assert.deepEqual(live.grades,{...original.grades,...group.selected});
  for(const key of ['hp','mp','str','mag','def','res'])assert.equal(live.grades[key],original.grades[key],group.id+' core role preserved');
  const matches=v=>statKeys.every(k=>({...original.grades,...v})[k]===live.grades[k]);
  assert.equal(group.variants.filter(matches).length,1,group.id+' selected candidate exists exactly once');
  for(const [i,patch] of group.variants.entries()) {
    const candidate=structuredClone(v1);candidate.jobsById.get(group.id).grades={...original.grades,...patch};
    const selected=matches(patch);
    const kinds=Object.keys(proposal.weapon_weights).filter(k=>['S','A'].includes(before.jobWeaponApt.get(group.id)[k]));
    for(const lv of levels) for(const sc of scenarios) for(const kind of kinds) {
      const m=member(group.id,lv,kind,Math.min(10,Math.ceil(lv/10)),sc);
      const a=stats(before,m),b=stats(v1,m,true),c=stats(candidate,m,true);
      const wa=attack(before,m,a).w,wb=attack(v1,m,b,true).w,wc=attack(candidate,m,c,true).w;
      const heal=(data,s)=>(s.mag+spellPower(data,m))*(data.weaponTypes.get(kind).traits.heal_mul??1);
      const neutral={def:100,res:100,weak:[],resist:[],strongWeak:[],immune:[],evasion:0};
      candidateRows.push({job:group.id,name:group.name,candidate:i+1,selected,patch:JSON.stringify(patch),lv,star:Math.min(10,Math.ceil(lv/10)),scenario:sc.id,weapon:kind,
        current_w:round(wa),v1_w:round(wb),candidate_w:round(wc),v1_vs_current_pct:pct(wa,wb),candidate_vs_current_pct:pct(wa,wc),
        current_spd:a.spd,v1_spd:b.spd,candidate_spd:c.spd,current_crit:round(a.crit),v1_crit:round(b.crit),candidate_crit:round(c.crit),
        current_normal:round(normalExpected(before,m,a,neutral,false)),v1_normal:round(normalExpected(v1,m,b,neutral,true)),candidate_normal:round(normalExpected(candidate,m,c,neutral,true)),
        current_magic:round(a.mag+spellPower(before,m)),v1_magic:round(b.mag+spellPower(v1,m)),candidate_magic:round(c.mag+spellPower(candidate,m)),
        v1_heal:round(heal(v1,b)),candidate_heal:round(heal(candidate,c)),v1_companion:b.str+Math.floor(b.hp*.08),candidate_companion:c.str+Math.floor(c.hp*.08),
        v1_physical_ehp:round(b.hp*(1+b.def/100)),candidate_physical_ehp:round(c.hp*(1+c.def/100)),v1_magic_ehp:round(b.hp*(1+b.res/100)),candidate_magic_ehp:round(c.hp*(1+c.res/100))});
      assert.equal(heal(v1,b),heal(candidate,c));
    }
  }
  for(const node of before.worldRoutes.nodes) {
    const m=member(group.id,node.level,live.startWeapon,node.rank);
    const a=stats(before,m),b=stats(v1,m,true),c=stats(after,m,true);
    const enemies=[...new Set(node.habitat.map(x=>x.id))].map(id=>makeEnemy(before,id,{dungeonId:node.id,lv:node.level}));
    const damage=(data,st,modern)=>mean(enemies.map(e=>normalExpected(data,m,st,e,modern)));
    const first=st=>mean(enemies.map(e=>firstProbability(st.spd,e.spd)));
    mapRetuning.push({job:group.id,name:group.name,node:node.id,lv:node.level,star:node.rank,current_normal:round(damage(before,a,false)),v1_normal:round(damage(v1,b,true)),v2_normal:round(damage(after,c,true)),current_first:round(first(a)),v1_first:round(first(b)),v2_first:round(first(c))});
  }
}
csv('retuning-candidates.csv',candidateRows);csv('retuning-map.csv',mapRetuning);
assert.equal(mapRetuning.length,45*candidateSets.length);
// Map number comes from the raw map files, not assumptions about node-key ranges.
const nodeMaps=new Map([1,2,3,4,5].flatMap(n=>raw['worldMap'+n].nodes.map(node=>[node.id,n])));
for(const row of mapRows){row.map=nodeMaps.get(row.node);assert(row.map>=1&&row.map<=5);}
csv('map-pressure.csv',mapRows);

// Marginal-stat and buff checks. Weighted sum: never add full STR and full DEX.
for(const [kind,w] of Object.entries(proposal.weapon_weights)) {
  const base={str:100,dex:100,mag:100};
  const f=s=>Object.entries(w).reduce((sum,[k,v])=>sum+s[k]*v,0);
  for(const k of ['str','dex','mag']) assert(Math.abs(f({...base,[k]:110})-f(base)-10*w[k])<1e-9);
  assert(Math.abs(f({str:120,dex:120,mag:120})-f(base)*1.2)<1e-9);
}
const starter = weaponRows.filter(r=>r.lv===50&&r.scenario==='common+0'&&r.weapon===before.jobsById.get(r.id).startWeapon);
const mapSummary=[1,2,3,4,5].map(map=>{
  const entries=mapRows.filter(r=>r.map===map&&before.jobsById.get(r.job).tier==='base');
  return {map,nodes:new Set(entries.map(r=>r.node)).size,level_min:Math.min(...entries.map(r=>r.player_lv)),level_max:Math.max(...entries.map(r=>r.player_lv)),min_normal_change:Math.min(...entries.map(r=>r.normal_change_pct)),max_normal_change:Math.max(...entries.map(r=>r.normal_change_pct)),mean_first_change:round(mean(entries.map(r=>r.new_first_probability-r.old_first_probability))*100)};
});
const summary={baseline_commit:proposal.baseline_commit,model:'analytical; not full combat simulation; no clear-rate claims',levels,counts:{jobs:50,stats:statRows.length,weapons:weaponRows.length,support:supportRows.length,gun:gunRows.length,skill_formula_probes:probes.length,baseline_engine_actions:engineChecks.length*64,map_pressure:mapRows.length,source_files:sourcePaths.length,retuning_candidates:candidateRows.length,retuning_maps:mapRetuning.length,gun_power_sensitivity:gunSensitivity.length},map_summary:mapSummary,starter_lv50:starter.map(r=>({id:r.id,name:r.name,weapon:r.weapon,before:r.old_trait_base,after:r.new_trait_base,change_pct:r.change_pct}))};
writeFileSync(resolve(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
writeFileSync(resolve(here,'job-tables.md'), '# 全50ジョブ能力値案・比較・設計意図\n\n未承認の設計案。順番は HP / MP / STR / DEX / MAG / DEF / RES / SPD / LUK。現行DEXは未定義。\n\n## 新能力値\n\n'+table(['ジョブ','区分',...statKeys.map(x=>x.toUpperCase())],jobRows.map(r=>[r.name,r.tier,...statKeys.map(k=>r[k])]))+'\n\n## 現行 → 提案\n\n'+table(['ジョブ',...statKeys.map(x=>x.toUpperCase())],comparison.map(r=>[r.name,...statKeys.map(k=>r[k])]))+'\n\n## 意図・強み・弱み\n\n'+table(['ジョブ','育成軸','意図','強み','弱み'],jobRows.map(r=>[r.name,r.archetype,r.intent,r.strength,r.weakness]))+'\n');
const aptRows=before.jobs.map(j=>{const p=proposal.jobs.find(p=>p.id===j.id);const apt=before.jobWeaponApt.get(j.id);return[j.name,...['S','A'].map(g=>[...before.weaponTypes.values()].filter(w=>apt[w.id]===g).map(w=>`${w.name}(${Object.entries(proposal.weapon_weights[w.id]).filter(([,v])=>v).map(([s,v])=>`${s.toUpperCase()}${p.grades[s]}×${v}`).join('+')})`).join('／')),JSON.stringify(before.jobArmorApt.get(j.id)),j.style,j.ultimateConcept??'個別技能台帳参照'];});
writeFileSync(resolve(here,'aptitude-review.md'),'# 武器・防具適性の整合性\n\n適性は変更しない。S/A全候補を測定し、主武器だけで評価しない。S/Aは装備威力倍率であり、本人能力のAとは別。\n\n'+table(['ジョブ','S武器と能力配分','A武器と能力配分','防具適性','固有戦術','奥義'],aptRows)+'\n\n数値は results/weapons.csv。現物ID・★・適性・装備条件を記録。回復/魔法/鎌術は results/support.csv を併読する。盾適性・手数の再設計はこの表の管轄外。\n');
console.log(JSON.stringify(summary.counts));
