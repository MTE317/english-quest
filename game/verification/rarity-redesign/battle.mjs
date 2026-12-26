// Design-only fixture. Nothing in this file is loaded by the game.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { canEquip, computeStats, gearDef, makeGear, maxHp, maxMp, spellPower } from '../../js/character.js';
import { learnAndEquipSkill } from '../../js/growth.js';
import { createBattle, collectBattleHits, makeEnemy, nextTurn, prepareQuizAction, actionOptions, setPending,
  resolvePending, skillMp } from '../../js/battle.js';
import { makeEncounter } from '../../js/encounter.js';
import { chooseAction, rngFor } from '../../../sim/balance.mjs';
import { rollAffixV2 } from '../../js/affix-rulebook-v2.js';

const input = () => ({ ...loadRaw(), materialCraftRecipes:readJson('material_craft_recipes_v2.json'), recipeUnlocks:readJson('legacy/recipe_unlocks.json') });
const baseline = buildGameData(input());
const jobs = ['warrior','knight','white_mage','thief','hunter','black_mage'];
const weapon = ['sword','sword','staff','dagger','bow','tome'];
const weight = ['heavy','heavy','light','medium','medium','light'];
const rarities = { common:[0,0], legendary:[.85,4], origin:[1.2,6] };
const rngSeed = i => Math.imul(0x9e3779b9,i+1) >>> 0;
const tiers = baseline.equipmentTiers;
const baseWeapon = (star, star1) => star===1 ? star1 : tiers.get(star).weaponBase;
const limit = Number(process.argv[2] ?? 24);
assert(Number.isSafeInteger(limit) && limit > 0);
const avg = xs => xs.length ? Math.round(xs.reduce((a,b)=>a+b,0)/xs.length*100)/100 : null;
const tierId = (kind, star) => kind+'_t'+2*star;
const levels = [0,3,12,19,27,33,42,48];
const healingStaves = ['cr1_staff','cr2_staff','w3_staff_heal','craft_staff_s4','w5_staff_heal','mnd_staff_s6','mnd_staff_s7'];
const rank = ['E','E','E+','D','D+','C','C+','B'];
const early = ['map1_grassland','map1_well'];
const map = new Map(baseline.worldRoutes.nodes.map(n=>[n.id,n]));
const floors = (site,d = baseline) => d.dungeonFloors.filter(r=>r.dungeonId===site);
const scenario = (id, boss=false) => {
  const row = boss ? floors(id).find(r=>r.worldFixedEncounter?.boss===map.get(id).bossId) : floors(id)[0];
  assert(row && (!boss||row.worldFixedEncounter?.enemies?.length));
  return {id,boss,floor:row.floor,level:levels[map.get(id).rank]??3,star:map.get(id).rank};
};
function withFixture({star=0, rar='common', mode='B8', enh=0, affixes=false, star1=30, party=false, healingStaff=false, scale='full'}) {
  const d = {...baseline,equipment:new Map(baseline.equipment), equipmentTiers:new Map(tiers),
    healingStaffMnd:new Map(baseline.healingStaffMnd), armorEquipment:{...baseline.armorEquipment,definitions:new Map(baseline.armorEquipment.definitions)},
    balance:{...baseline.balance,accessory_enhancement:structuredClone(baseline.balance.accessory_enhancement)}};
  const g = createNewGame(d,defaultPartySpecs(d).map((spec,i)=>({...spec,job:jobs[i]})));
  const [rarityRate, slots] = rarities[rar];
  const step = mode.startsWith('B') ? Number(mode.slice(1))/100 : 0;
  const e = rarityRate + step * enh;
  const rescale = (base,next) => (base + Math.max(0,next-base)*e) * (mode==='A' ? 1+enh*.1 : 1);
  // Actual game performs aptitude, type and hand multiplication and rounding.
  // Spell/armor profiles are changed only for the isolated fixture.
  function prepareGear(m, slot, id, useAffix) {
    const gear = makeGear(g,id,{armorRulesGeneration:!d.armorEquipment.definitions.has(id)?undefined:g.armorRulesGeneration,
      effectSchema:g.affixRulesGeneration,affixGeneration:g.affixRulesGeneration});
    gear.dropRefresh = true; // no legacy recipe/rarity multiplier
    const def = gearDef(d,gear);
    assert.equal(def.star,star,id);
    if (slot==='weapon') {
      const modelBase = baseWeapon(star,star1);
      // Preserve authored offsets where present; absent overrides stay standard.
      const individualOffset = (def.weaponBase ?? tiers.get(star).weaponBase)-tiers.get(star).weaponBase;
      const sameStar = modelBase+individualOffset;
      gear.craftWeaponBase = rescale(sameStar,baseWeapon(star+1,star1)*sameStar/modelBase);
      if (mode==='legacy') {
        const recipe=d.individualEquipment.recipes.get(id);
        if (recipe?.weaponBase!=null) gear.craftWeaponBase=recipe.weaponBase;
        else delete gear.craftWeaponBase;
        delete gear.dropRefresh;
        gear.crafted=true;
      }
    } else if (scale==='full' && mode!=='legacy') {
      const existing = d.armorEquipment.definitions.get(id);
      const next = d.armorEquipment.definitions.get(tierId(id.replace(/_t\d+$/,''),star+1));
      // ★8 endpoint uses the observed armor tier ratio if no same-family individual definition exists.
      if (existing?.armorBaseStatsV1 && !prepared.has(id)) {
        const ratio=tiers.get(star+1).armorBase/tiers.get(star).armorBase;
        const scaled = Object.fromEntries(Object.entries(existing.armorBaseStatsV1).map(([k,v])=>[k,rescale(v,next?.armorBaseStatsV1?.[k]??v*ratio)]));
        d.armorEquipment.definitions.set(id,{...existing,armorBaseStatsV1:scaled});
        prepared.add(id);
      }
    }
    if (healingStaff && m.job==='white_mage' && slot==='weapon' && mode!=='legacy') {
      const mnd = d.healingStaffMnd.get(id);
      if (mnd) {
        // Do not compound fixed MND with rarity. Keep existing own enhancement progression.
        d.healingStaffMnd.set(id,[0,0,0].map(()=>Math.round(enh<=5 ? mnd[0]+(mnd[1]-mnd[0])*enh/5 : mnd[1]+(mnd[2]-mnd[1])*(enh-5)/5)));
      }
    }
    if (affixes && useAffix) {
      const r = rollAffixV2(d,gearDef(d,gear),'common',rngFor(0x21fcb01d + gear.uid*4783),{source:'drop',craftSlots:slots});
      gear.affixes=r.affixes;
      gear.affixContext=r.context;
      assert.equal(Object.keys(r.affixes).length,slots);
    }
    assert(canEquip(d,m,slot,gear).ok,m.job+': '+id);
    m.equip[slot]=gear;
  }
  const prepared = new Set();
  if (star && mode!=='legacy' && (party || healingStaff)) {
    const t=d.equipmentTiers.get(star), n=tiers.get(star+1), p=d.basicJobRules.spell_equipment;
    const a=p.base??3, b=p.per_level??1.8;
    d.equipmentTiers.set(star,{...t,spellLevelBase:(rescale(a+b*t.spellLevelBase,a+b*n.spellLevelBase)-a)/b,
      armorBase:rescale(t.armorBase,n.armorBase)});
    if (party) for (const key of ['ring','necklace']) {
      const profile=d.balance.accessory_enhancement[key];
      if (profile?.base[star-1]!=null && profile.base[star]!=null) profile.base[star-1]=Math.ceil(rescale(profile.base[star-1],profile.base[star]));
    }
  }
  for (const [i,m] of g.party.entries()) if (star && (party || i===0 || (healingStaff && i===2))) {
    const staffName = healingStaff && m.job==='white_mage' && healingStaves[star-1];
    const id=staffName || tierId(weapon[i],star);
    prepareGear(m,'weapon',id,true);
    if (m.equip.offhand && !canEquip(d,m,'offhand',m.equip.offhand).ok) m.equip.offhand=null;
    if (party) {
      for (const slot of ['head','body','arm','cloak']) prepareGear(m,slot,tierId(slot==='cloak'?'cloak':weight[i]+'_'+slot,star),true);
      for (const [slot,kind] of [['accessory1','ring'],['accessory2','necklace']]) prepareGear(m,slot,tierId(kind,star),true);
      if (m.job==='knight') prepareGear(m,'offhand','shield_t'+star,true);
    }
  }
  return {d,g};
}
const healIds=['white_mage_A01','white_mage_A02','white_mage_A05'];
function partyReady(d,g,s,larger) {
  g.rank=rank[Math.min(s.star,7)];
  for (const m of g.party) {
    m.lv=s.level;
    if (m.job==='white_mage') {
      if(!larger) learnAndEquipSkill(d,m,healIds[0]);
      else {m.learned=[...healIds];m.skillLevels=Object.fromEntries(healIds.map(id=>[id,2]));m.loadout={actions:[...healIds],passives:[],ultimate:null};}
    } else if (larger) {
      const id=m.job+'_A01';m.learned=[id];m.skillLevels={[id]:2};m.loadout={actions:[id],passives:[],ultimate:null};
    }
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
}
function fight(d, template, s, seed, accuracy) {
  const g=structuredClone(template);
  const enemies=makeEncounter(d,s.id,s.floor,rngFor(seed^0xb9170b86),{boss:s.boss,season:'spring',elites:false});
  const b=createBattle(d,g,{enemies,seed,firstBattle:true,canFlee:false});
  const answers=rngFor(seed^0x5f3759df);
  let asked=0, incoming=0, healHp=0, healMp=0, actions=[0,0,0,0,0,0];
  const observe = fn => {
    for (const h of collectBattleHits(b,fn,{recoveries:true})) if(h.target.side==='ally') {
      incoming+=h.damage??0;
      if(h.resource==='HP') healHp+=h.recovery??0;
    }
  };
  while (!b.result && asked<300) {
    let turn,ready;
    observe(()=>{turn=nextTurn(d,g,b)});
    if(!turn)break;
    observe(()=>{ready=prepareQuizAction(d,g,b)});
    if(!ready)continue;
    const i=b.turn.i, m=g.party[i], opts=actionOptions(d,g,b,i);
    const action=chooseAction(d,g,b,opts);
    const skill=d.skills.get(action.skillId);
    const before=m.mp;
    setPending(b,action,{wordId:'rarity-design'});
    observe(()=>resolvePending(d,g,b,answers()<accuracy));
    if(skill && ['heal','heal_all','regen','heal_regen','heal_delayed'].includes(skill.kind)) healMp+=Math.max(0,before-m.mp);
    asked++;actions[i]++;
  }
  return {win:b.result==='win',timeout:!b.result,asked,incoming,healHp,healMp,ko:g.party.filter(m=>m.hp<=0).length,actions};
}
function summarize(fights) {
  const win=fights.filter(f=>f.win);
  return { trials:fights.length, wins:win.length, timeouts:fights.filter(f=>f.timeout).length,
    questions:avg(fights.map(f=>f.asked)), winQuestions:avg(win.map(f=>f.asked)), hpDamage:avg(fights.map(f=>f.incoming)),
    healed:avg(fights.map(f=>f.healHp)), healingMp:avg(fights.map(f=>f.healMp)), ko:avg(fights.map(f=>f.ko)),
    actions:jobs.map((_,i)=>avg(fights.map(f=>f.actions[i]))) };
}
function fixtureStats(d,g) {
  return g.party.map(m=>{
    const st=computeStats(d,m);
    return {job:m.job, weapon:m.equip.weapon.id, atk:st.attack, spell:spellPower(d,m), mnd:st.mnd, hp:st.hp, mp:st.mp, def:st.def, res:st.res,
      affixSlots:Object.values(m.equip).filter(Boolean).reduce((n,gear)=>n+Object.keys(gear.affixes??{}).length,0)};
  });
}
const output={method:'paired encounters and answers, fixed gear, spring, no elite, independent single-battle trials', jobs, cases:[], healing:[]};
function record(group,label,s,knobs,accuracy) {
  const {d,g}=withFixture(knobs);
  partyReady(d,g,s,Boolean(knobs.party));
  const fights=Array.from({length:limit},(_,i)=>fight(d,g,s,rngSeed(i),accuracy));
  output.cases.push({group,label,s,knobs,accuracy,stats:fixtureStats(d,g),...summarize(fights)});
}
const profiles= [
  ['starter',{}],['current iron',{star:1,mode:'legacy'}],
  ...[20,25,30,35].map(star1=>['common basis '+star1,{star:1,star1}]),
  ['legendary +0',{star:1,rar:'legendary',affixes:true}], ['origin +0',{star:1,rar:'origin',affixes:true}],
  ['legendary, base only',{star:1,rar:'legendary'}],['origin, base only',{star:1,rar:'origin'}],
  ['next common',{star:2}],['two ahead common',{star:3}],
  ...['A','B5','B6','B8','B10'].map(mode=>['origin +10 '+mode,{star:1,enh:10,rar:'origin',mode,affixes:true}]),
];
for (const id of early) for(const accuracy of [.65,.8,.95]){
  const s=scenario(id,id===early[1]);
  if(id===early[0])s.level=1;
  for(const [lab,k] of profiles) record('early',lab,s,k,accuracy);
}
// Compare equivalent six-player packages at fixed boss and level; no item acquisition assumed.
for (const s0 of [1,3,5,7]) {
  const candidates = baseline.worldRoutes.nodes.filter(n=>n.rank===s0 && n.bossId &&
    floors(n.id).some(f=>f.worldFixedEncounter?.boss===n.bossId));
  if(!candidates.length) continue;
  const site = {1:early[1],3:'map2_forest_king_gate',5:'map4_thundercrest',7:'map5_sector_zero'}[s0];
  const s=scenario(site,true);
  for(const [lab,k] of [
    ['same common',{star:s0}],['same legendary, base only',{star:s0,rar:'legendary'}],
    ['same legendary',{star:s0,rar:'legendary',affixes:true}],['same origin, base only',{star:s0,rar:'origin'}],
    ['same origin',{star:s0,rar:'origin',affixes:true}],['next common',{star:s0+1}],['two ahead common',{star:s0+2}],
    ['origin +10 A',{star:s0,rar:'origin',affixes:true,mode:'A',enh:10}],
    ['origin +10 B5',{star:s0,rar:'origin',affixes:true,mode:'B5',enh:10}],
    ['origin +10 B8',{star:s0,rar:'origin',affixes:true,mode:'B8',enh:10}]
  ]) {
    // Some unreleased stars may lack a representative all-slot fixture.
    if(!jobs.every((_,i)=>baseline.equipment.has(tierId(weapon[i],k.star)) &&
      ['head','body','arm'].every(slot=>baseline.armorEquipment.definitions.has(tierId(weight[i]+'_'+slot,k.star)))) ||
      !baseline.armorEquipment.definitions.has(tierId('cloak',k.star))) continue;
    record('party',lab,s,{...k,party:true},.8);
  }
}
// Isolated engine recovery; equal staff/aptitude policy plus an independent job-only arm.
function heal(star,rar,enh,isBlack=false,neutral=false) {
  const {d,g}=withFixture({star,rar,enh,healingStaff:true});
  const m=g.party[2];
  if(isBlack) {
    m.job='black_mage';
    if(!neutral) {
      const gear=makeGear(g,tierId('tome',star),{effectSchema:g.affixRulesGeneration});
      gear.dropRefresh=true;
      m.equip.weapon=gear;
    }
  }
  m.lv=levels[star];m.learned=[healIds[0]];m.skillLevels={[healIds[0]]:1};m.loadout={actions:[healIds[0]],passives:[],ultimate:null};
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  const target=g.party[1];target.lv=88;target.hp=1;
  const b=createBattle(d,g,{enemies:[makeEnemy(d,'goblin')],seed:17,healingRulesGeneration:g.healingRulesGeneration});
  b.round=2;b.turn={side:'ally',i:2,bleedProcessed:true};
  const cost=skillMp(d,m,d.skills.get(healIds[0]),{battle:b,actor:2});
  setPending(b,{type:'skill',skillId:healIds[0],target:1},{});
  assert.equal(resolvePending(d,g,b,true).blocked,undefined);
  return {healed:target.hp-1,cost,...fixtureStats(d,g)[2]};
}
for(let star=1;star<=7;star++)for(const rar of ['common','origin'])for(const enh of [0,10]){
  const white=heal(star,rar,enh), blackSameStaff=heal(star,rar,enh,true,true), blackTome=heal(star,rar,enh,true);
  output.healing.push({star,rar,enh,white,blackSameStaff,blackTome});
}
const serialized=JSON.stringify(output,null,2)+'\n';
if(process.argv[3])writeFileSync(process.argv[3],serialized);
else process.stdout.write(serialized);
