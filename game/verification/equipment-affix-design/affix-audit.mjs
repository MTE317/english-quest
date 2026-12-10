import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadGameData} from '../../js/gamedata.js';
import {affixV2CommonBasis,affixV2Sample,affixWorkshopMultiplier,commonAffixV2Candidates,
  commonAffixV2Preview,affixV2Material,rollAffixV2,derivedAffixV2Value} from '../../js/affix-rulebook-v2.js';
import {essenceGradeId,refreshedEssenceWeight} from '../../js/essence-grades.js';
import {baseStat,computeStats,mndHealingBase,spellPower} from '../../js/character.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {enemyStatusChance} from '../../js/battle.js';

const base=new URL('../../../data/',import.meta.url);
const fetchOrig=globalThis.fetch;
globalThis.fetch=async path=>{
  const url=new URL(path); assert(url.href.startsWith(base.href));
  try{return new Response(await readFile(url));}
  catch(e){if(e.code==='ENOENT')return new Response(null,{status:404});throw e;}
};
const d=await loadGameData();
globalThis.fetch=fetchOrig;
assert(d.balance.loot_refresh.active);
const rule=d.affixV2, config=d.balance.loot_refresh, slots=['weapon','shield','armor','cloak','accessory'];
const stars=[1,2,3,4,5,6,7], grades=[1,2,3,4,5];
const soft=['poison','burn','bleed','blind','weaken'], control=['sleep','paralysis','freeze','stun','bind','fear','silence','seal'];
const openStatus=[...soft,...control];
const targetedStatus={fire:['burn'],ice:['freeze'],wind:['bleed'],earth:['bind'],thunder:['paralysis'],water:['weaken'],light:['blind'],dark:['fear'],beast_dragon:['bleed'],spirit:['silence'],machine:['stun'],soul:['seal'],wing_bug:['poison'],humanoid_demon:['sleep'],life:['poison']};
const proposals={MND:[1,4],STATUS_ON_HIT:[1,8]};
const mndWeapon={staff:1.7,tome:.65,fan:1.25,instrument:1.25};
const onsetWeapon={dagger:1.5,whip:1.25,scythe:1.25,hammer:1.1,instrument:.8,tome:.7};
const defaults={MND:{weapon:.6,shield:0,armor:.35,cloak:.55,accessory:.8},STATUS_ON_HIT:{weapon:1,shield:0,armor:0,cloak:0,accessory:.6}};
const rngFor=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
const scale=(star,family,strategy)=>
  strategy==='flat'||!['percent','pp'].includes(family.unit)||family.starScale?1:
  strategy==='slow_all'?1+.02*(star-1):
  ['NORMAL_DMG','WEAPON_SKILL_DMG','MAGIC_DMG','ELEM_DMG','TYPE_BONUS','VS_STATUS','HEAL_POWER','PARTY_BUFF_POWER','SHIELD_POWER','HEAL_RECEIVED'].includes(family.family)?1+.01*(star-1):
  ['ELEM_RES','STATUS_RES'].includes(family.family)?1+.025*(star-1):1;
const fmt=x=>typeof x==='number'?Math.round(x*1e6)/1e6:x;
const csv=async(name,rows)=>{
  assert(rows.length,name);const cols=Object.keys(rows[0]);
  const row=v=>'"'+String(fmt(v??'')).replaceAll('"','""')+'"';
  await writeFile(new URL(name,import.meta.url),cols.join(',')+'\n'+rows.map(r=>cols.map(c=>row(r[c])).join(',')).join('\n')+'\n');
};
const sample=(data, def, row, lv=1)=>[0,1].map(p=>affixV2Sample(affixV2CommonBasis(data,def,row,'common'),()=>p,affixWorkshopMultiplier(data,lv)??1));
const primary=f=>rule.registry.get(f.targets[0]?f.id+':'+f.targets[0]:f.id);
const synthesis=new Map(Object.entries({VS_DEBUFFED:'固有で維持。同時発動しやすいため通常抽選なし',REGEN:'固有で維持。長期戦で積みやすいので通常抽選なし',ENDURE:'固有で維持。連用・復活ループを許さない',NORMAL_ALL:'武器個性の固定専用。追加付与なし',ALL_STATUS_RES:'固有で維持。単一耐性との使い分けを保つ',ELEMENT:'付与は維持。既存属性と排他、状態付与とは別枠',DROP:'現行維持。エッセンス率への影響だけを明示',BOUNTY_CHANCE:'パーティー1つの有無で維持',STATUS_ON_HIT:'武器・装飾だけ解放。毒など5種、条件付き制御8種。残り固定専用'}));
const families=rule.families.map(f=>{
 const p=primary(f);assert(p?.supported);
 return {id:f.id,unit:f.unit,base_min:f.min,base_max:f.max,current_common:f.common,supported:p.supported,variants:f.targets.filter(Boolean).join('|'),fixed_only_variants:(f.fixedOnlyTargets??[]).join('|'),current_weight:f.weight,
  ...Object.fromEntries(slots.map(k=>['current_'+k,rule.slotWeights[f.id][k]])),
  star_scale:f.starScale,legacy_rarity_value_scale:f.rarityScale,workshop_scale:f.workshopScale,twohand_scale:f.twoHandScale,registry_cap:f.cap,cap_scope:f.scope,
  proposed_min:proposals[f.id]?.[0]??f.min,proposed_max:proposals[f.id]?.[1]??f.max,
  proposed_weight:f.id==='STATUS_ON_HIT'?3:f.weight,
  ...Object.fromEntries(slots.map(k=>['proposed_'+k,defaults[f.id]?.[k]??rule.slotWeights[f.id][k]])),
  decision:synthesis.get(f.id)??'現行維持。役割の重なりは複合検証で比較'};
});
families.push({...Object.fromEntries(Object.keys(families[0]).map(k=>[k,''])),id:'MND',unit:'flat',supported:false,current_common:false,proposed_min:1,proposed_max:4,proposed_weight:5,
 ...Object.fromEntries(slots.map(k=>['proposed_'+k,defaults.MND[k]])),decision:'比較候補。新規抽選のみ。本職Lv基礎MNDの20%でランダムMND合算を上限'});
const statusRows=[...rule.registry.values()].filter(r=>r.family==='STATUS_ON_HIT').map(r=>{
 const id=r.id.split(':')[1], a=soft.includes(id),b=control.includes(id);
 return {id:r.id,status:d.statusEffects.get(id)?.name,kind:d.statusEffects.get(id)?.kind,live_min:r.min,live_max:r.max,
  proposed_weapon_min:a?5:b?2:null,proposed_weapon_max:a?8:b?4:null,proposed_accessory_min:a?3:b?1:null,proposed_accessory_max:a?5:b?2:null,
  proposed_variant_weight:a?4:b?1:0,scope:a||b?'primary_target_only_normal_command':'fixed_only'};
});
const proposalFor=slot=>{
 const registry=new Map(rule.registry), prefs=structuredClone(rule.essencePreferences);
 const slots={...rule.slotWeights,...defaults};
 for(const r of statusRows){
  const row=registry.get(r.id);
  // commonAffixV2Candidates divides the configured family weight by the target count.
  // Normalize prototype variant masses to aggregate 3 before slot/weapon modifiers.
  registry.set(r.id,{...row, common:r.proposed_variant_weight>0, min:r['proposed_'+slot+'_min']??0,max:r['proposed_'+slot+'_max']??0,
    rarityScale:false,workshopScale:false,twoHandScale:false,
    weight:3*r.proposed_variant_weight*row.targets.length/statusRows.reduce((s,x)=>s+x.proposed_variant_weight,0)});
 }
 registry.set('MND',{...primary(rule.families.find(f=>f.id==='MAG')),id:'MND',family:'MND',common:true,min:1,max:4,weight:5,twoHandScale:false});
 for(const [k,v] of Object.entries(targetedStatus))prefs[k]=[...prefs[k],...v.map(x=>'STATUS_ON_HIT:'+x),...(['light','life'].includes(k)?['MND']:[])];
 const weaponWeights=Object.fromEntries(Object.entries(rule.weaponWeights).map(([w,rows])=>[w,{...rows,MND:mndWeapon[w]??1,STATUS_ON_HIT:onsetWeapon[w]??1}]));
 return {...d,affixV2:{...rule,registry,slotWeights:slots,weaponWeights,essencePreferences:prefs}};
};
const proposed=Object.fromEntries(slots.map(x=>[x,proposalFor(x)]));
const ranges=[];
for(const f of rule.families)for(const star of stars){
 const current=primary(f);
 // Generation-3 rarity selects slots and base equipment gap; current roll intentionally uses 'common'.
 for(const slot of f.id==='STATUS_ON_HIT'?['weapon','accessory']:['single_effect']){
  const def={star,slot,kind:'greatsword'};
  const [a,b]=sample(d,def,current),[c,e]=sample(d,def,current,11);
  const two=x=>current.twoHandScale?x*rule.twoHand:x;
  const status=f.id==='STATUS_ON_HIT';
  const u=status?statusRows.filter(row=>row.proposed_variant_weight>0).map(row=>row['proposed_'+slot+'_min']):[];
  const v=status?statusRows.filter(row=>row.proposed_variant_weight>0).map(row=>row['proposed_'+slot+'_max']):[];
  ranges.push({id:f.id,star,lane:slot,unit:f.unit,live_common:f.common,
   // For non-common effects these are registry reference bounds, NOT observed or guaranteed fixed effect ranges.
   live_drop_min:f.common?a:null,live_drop_max:f.common?b:null,live_workshop11_min:f.common?c:null,live_workshop11_max:f.common?e:null,
   live_workshop11_twohand_min:f.common?two(c):null,live_workshop11_twohand_max:f.common?two(e):null,
   proposed_drop_min:status?Math.min(...u):f.common?a:null,proposed_drop_max:status?Math.max(...v):f.common?b:null,
   slow_all_min:f.common?a*scale(star,current,'slow_all'):null,slow_all_max:f.common?b*scale(star,current,'slow_all'):null,
   targeted_min:f.common?a*scale(star,current,'targeted'):null,targeted_max:f.common?b*scale(star,current,'targeted'):null});
 }
}
for(const star of stars){
 const row=proposed.weapon.affixV2.registry.get('MND'), def={star};const [a,b]=sample(proposed.weapon,def,row);
 ranges.push({...Object.fromEntries(Object.keys(ranges[0]).map(k=>[k,''])), id:'MND',star,lane:'single_effect',unit:'flat',live_common:false,
 proposed_drop_min:a,proposed_drop_max:b,slow_all_min:a,slow_all_max:b,targeted_min:a,targeted_max:b});
}
const familySum=(pool,id)=>pool.filter(x=>x.family===id).reduce((a,x)=>a+x.weight,0);
const table=[];
for(const [slot,kinds] of Object.entries({weapon:[...d.weaponTypes.keys()],shield:['shield'],armor:['light','medium','heavy'],cloak:['cloak'],accessory:['ring','bracelet','necklace','charm']})){
 for(const kind of kinds){
  const def={slot,kind,star:4};
  const pb=commonAffixV2Preview(d,def),pa=commonAffixV2Preview(proposed[slot],def);
  for(const {id} of families){
   const probability=(rows)=>rows.filter(r=>r.family===id).reduce((a,b)=>a+b.probability,0);
   table.push({slot,kind,id,current_mass:familySum(pb,id),proposal_mass:familySum(pa,id),current_first_slot_p:probability(pb),proposal_first_slot_p:probability(pa),
    current_weapon_multiplier:rule.weaponWeights[kind]?.[id]??1,proposal_weapon_multiplier:proposed[slot].affixV2.weaponWeights[kind]?.[id]??1});
  }
 }
}
const guiding=[];
for(const {id:family,name} of d.essences.families)for(const grade of grades)for(const star of stars)for(const slot of slots){
 const material=d.materials.get(essenceGradeId(family,grade));
 const def={slot,kind:slot==='weapon'?'sword':slot,star};
 const a=affixV2Material(d,def,material),b=affixV2Material(proposed[slot],def,material);
 guiding.push({family,name,grade,star,slot,weight:refreshedEssenceWeight(d,def,material),current_ids:a.preferred.join('|'),proposed_ids:b.preferred.join('|'),proposed_added:(b.preferred.filter(id=>!a.preferred.includes(id))).join('|')});
}
const stats=[];
for(const star of stars)for(const slot of ['weapon','accessory']){
 const kind=slot==='weapon'?'dagger':'ring', def={slot,kind,star}, p=proposed[slot], n=2000;
 for(const [profile,data] of [['current',d],['proposal',p]])for(const slots of [2,6])for(const family of ['none','fire','machine','life']){
  const material=family==='none'?null:d.materials.get(essenceGradeId(family,Math.ceil(star/2)));
  let proc=0,mnd=0,desired=0,guided=0,mndAvg=0,poison=0,burn=0,stun=0;
  const preferred=affixV2Material(data,def,material).preferred;
  const rng=rngFor(0x02031210+star*1000+slots*77);
  for(let i=0;i<n;i++){
   const {affixes}=rollAffixV2(data,def,'common',rng,{source:'workshop',craftSlots:slots,material,mul:1});
   const keys=Object.keys(affixes);
   poison+=keys.includes('STATUS_ON_HIT:poison');burn+=keys.includes('STATUS_ON_HIT:burn');stun+=keys.includes('STATUS_ON_HIT:stun');
   proc+=keys.some(key=>key.startsWith('STATUS_ON_HIT:'));mnd+=Boolean(affixes.MND);mndAvg+=affixes.MND??0;
   desired+=keys.includes('STATUS_ON_HIT:'+(targetedStatus[family]?.[0]??'poison'));
   guided+=preferred.some(key=>keys.includes(key));
  }
  stats.push({star,slot,kind,profile,slots,essence:family,trials:n,any_proc_p:proc/n,desired_status_p:desired/n,desired_status_successes:desired,poison_p:poison/n,burn_p:burn/n,stun_p:stun/n,mnd_p:mnd/n,
    any_essence_favored_p:guided/n,average_mnd_if_rolled:mnd?mndAvg/mnd:0,
    workshop_rerolls_expected:desired?n/desired:null,powder_expected:desired?3*n/desired:null});
 }
}
const healing=[];
for(const star of stars)for(const job of ['white_mage','black_mage']){
 const g=createNewGame(d,defaultPartySpecs(d).map((x,i)=>i?x:{...x,job}));const m=g.party[0];m.lv=star*10;
 const def=dropRefreshPool(d,star).flatMap(row=>row.defs).find(def=>def.kind===(job==='white_mage'?'staff':'tome'));
 assert(def);
 m.equip.weapon={id:def.id,enh:0,rarity:'common',dropRefresh:true};
 const current=computeStats(d,m).mnd, base=baseStat(d,m,'mnd'), support=spellPower(d,m);
 for(const count of [1,3,6]){
  const med=affixV2Sample(affixV2CommonBasis(d,def,proposed.weapon.affixV2.registry.get('MND'),'common'),()=>.5,1);
  const uncapped=med*count, rawCap=Math.floor(base*.20), max=Math.min(uncapped,rawCap);
  const baseline=mndHealingBase(d,current,support);
  healing.push({star,level:m.lv,job,weapon:def.id,job_mnd:base,current_mnd:current,spell_support:support,items_with_mnd:count,single_mid_mnd:med,
   cap_mnd:rawCap,base_heal:baseline,candidate_heal:mndHealingBase(d,current+max,support),uncapped_heal:mndHealingBase(d,current+uncapped,support),heal_power_5:baseline*1.05,heal_power_12:baseline*1.12});
 }
}
const statusChance=[];
for(const id of ['poison','stun','sleep','paralysis'])for(const boss of [false,true])for(const affinity of ['◎','〇','△','×'])for(const statRate of [0,.5,1]) {
 const softTarget=soft.includes(id), isControl=['skip_until_hit','skip_once','skip_chance','petrify','random_target','charm'].includes(d.statusEffects.get(id)?.kind), enemy={boss,statusAffinity:{[id]:affinity},controlGuardUntil:0,statusHits:{},statuses:{},debuffs:{}};
 const chance=roll=>enemyStatusChance(d,enemy,3,id,roll*(1+statRate),isControl);
 const c=chance(softTarget?.08:.04);
 statusChance.push({id,boss,affinity,existing_status_rate_boost:statRate,one_primary_control:c,six_users_same_target_before_anti_repeat:1-(1-c)**6,naive_8_independent_targets_at_least_one:1-(1-c)**8,naive_8_expected_affected:c*8});
}
await Promise.all([
 csv('affix-families.csv',families),csv('affix-status.csv',statusRows),csv('affix-ranges.csv',ranges),csv('affix-weights.csv',table),
 ...grades.map(i=>csv('affix-essences-grade'+i+'.csv',guiding.filter(r=>r.grade===i))),csv('affix-rerolls.csv',stats),csv('affix-healing.csv',healing),csv('affix-status-chance.csv',statusChance),
]);
console.log({families:families.length,registry:rule.registry.size,stars:stars.length,weights:table.length,ranges:ranges.length,essences:guiding.length,draws:stats.length*2000});
