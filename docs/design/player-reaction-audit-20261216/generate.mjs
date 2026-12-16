import {writeFile} from 'node:fs/promises';
import {loadLiveData} from '../../../game/verification/difficulty-design/live-data.mjs';
import {jobSkills,effectiveSkill,skillMaxLevel} from '../../../game/js/growth.js';
import {dropRefreshPool} from '../../../game/js/drop-refresh.js';
const data=await loadLiveData();
const out=(file,rows)=>writeFile(new URL(file,import.meta.url),rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n');
const groups={
  'A:護衛・反撃の巡制限緩和': 'knight-A01 knight-P01 knight-U01 knight-A04 samurai-A02 gladiator-A03 gladiator-P05 ninja-P06 paladin-A03 beastmaster-A05 puppeteer-A04 puppeteer-P06 machinist-A03 hero-A02',
  'A:消費済み障壁・異常予防の回復制限解除': 'paladin-P01 paladin-U01 shrine_maiden-P06',
  'B:別枠調整（異常無効の消費回数）': 'shrine_maiden-A10',
  'B:一撃専用反撃の消費は維持・共有枠のみ変更': 'samurai-A05 gladiator-A09 sword_saint-A02',
  'B:護衛変更による間接影響': 'knight-P03 knight-P04 knight-A08 hero-P03 beastmaster-P04 puppeteer-A03 jester-A01 jester-A03 machinist-A04',
  'B:反撃強化による間接影響': 'samurai-P04 gladiator-P03 gladiator-P06',
  'C:戦闘単位の耐死は維持': 'knight-P05 hero-P04 saint-P04 saint-P05 saint-A07 saint-U01',
  'C:味方の攻撃追撃巡上限維持': 'overlord-P05',
  'C:自発行動・次行動・資源制限維持': 'monk-P09 hunter-P08 bard-P06 white_mage-P04 executioner-P04 pirate-P01 pirate-P05 ninja-A01 ninja-A02 ninja-A08 ninja-U01 witch-A02 witch-A05 witch-U01 necromancer-P01 strategist-A02 apothecary-A10 machinist-A01',
};
const classified=new Map(Object.entries(groups).flatMap(([g,x])=>x.split(' ').map(id=>['V2-'+id,g])));
const marker=/(?:^|\.)(?:limit|once|charges?|uses?|count|consume(?:_on_hit)?|untilHit|next\w*|first\w*|cap|cover|counter|evasion_counter|tactics_evasion_counter|tactics_shield_counter|guard|prevent|preventHeal|break_heal|endure|partyFollowup|selfWard|groupWard|ward|rescue|clones|max|stack\w*|regen|summon|deploy|target_limit|hit_weapon_next|on_cover|sea_\w*next\w*)(?:\.|$)/i;
const descMarker=/(?:1巡|一巡|毎巡|1戦|一戦|一度|一回|1回|2回|3回|初巡|初回|次の|最大\d|共有枠|上限|消費|段階|回数)/;
function scan(v,path='',set=new Set()) {
  if(v&&typeof v==='object') for(const [k,x] of Object.entries(v)) {if(k!=='levels')scan(x,path?path+'.'+k:k,set);}
  else if(marker.test(path))set.add(path);
  return set;
}
let rows=[['job_id','job','skill_id','skill','type','levels','assessment','rule_path_signals','description_signals']];
let totalLevels=0;
for(const j of data.jobs) {
  const m={job:j.id,skillRefreshVersion:data.skillRefresh.version,equip:{}};
  for(const skill of jobSkills(data,j.id,m)){
    const max=skillMaxLevel(skill), paths=new Set(), descriptions=new Set();
    totalLevels+=max;
    for(let level=1;level<=max;level++){
      const s=effectiveSkill(data,m,skill,{level});
      scan(s.effect,'',paths);
      if(descMarker.test(s.effect.description??''))descriptions.add((s.effect.description??'').replace(/\n/g,' '));
    }
    const type=skill.isFinal?'奥義':skill.kind==='passive'?'パッシブ':'アクティブ';
    rows.push([j.id,j.name,skill.id,skill.name,type,max,classified.get(skill.id)??(paths.size||descriptions.size?'C/参考: 巡上限以外の候補・要ルール参照':'巡制限の明示的シグナルなし'),[...paths].sort().join(';'),[...descriptions].join(' / ')]);
  }
}
if(rows.length!==850||totalLevels!==3697)throw Error('skill roster changed; re-review '+rows.length+' / '+totalLevels);
for(const id of classified.keys()) if(!rows.some(r=>r[2]===id))throw Error('unknown classification '+id);
await out('skills.csv',rows);
const poolIds=new Set(Array.from({length:7},(_,i)=>dropRefreshPool(data,i+1)).flatMap(x=>x.flatMap(y=>y.defs.map(z=>z.id))));
const gearEffects=new Map();
for(const x of data.equipment.values())for(const field of ['fixedEffects','intrinsicEffects','uniquePool'])for(const id of Object.keys(x[field]??{})){
  const e=gearEffects.get(id)??{all:new Set(),common:new Set(),fixed:new Set(),intrinsic:new Set(),uniquePool:new Set()};
  e.all.add(x.id);if(poolIds.has(x.id))e.common.add(x.id);
  e[field==='fixedEffects'?'fixed':field==='intrinsicEffects'?'intrinsic':'uniquePool'].add(x.id);
  gearEffects.set(id,e);
}
const ids=new Set([...data.affixV2.registry.keys(),...gearEffects.keys(),...data.dropRefreshFixedIdentity.values()].flatMap(x=>typeof x==='string'?[x]:Object.keys(x)));
const gearGroup=id=>['COUNTER','EVA_COUNTER'].includes(id)?'A:反撃共有枠緩和':id==='ENDURE'?'C:戦闘中一度維持':['FIRST_HIT','FIRST_SPD','NORMAL_SKILL','EXTRA_HIT','MP_ON_HIT','CRIT_MP','ATTACK_HEAL','LIFESTEAL','REGEN','NORMAL_ALL','NORMAL_DMG'].includes(id)?'C:自分の行動・初回・量の上限は維持':'巡制限変更なし（固定効果/数値上限等）';
await out('equipment-effects.csv',[
  ['effect_id','effect_name','registered_v2','supported','scope','numeric_cap','all_loaded_defs','ordinary_pool_defs','fixed_defs','intrinsic_defs','unique_pool_defs','fixed_identity_overrides','assessment'],
  ...[...ids].sort().map(id=>{const r=data.affixV2.registry.get(id),e=gearEffects.get(id);return [id,r?.name,Boolean(r),r?.supported,r?.scope,r?.cap,e?.all.size??0,e?.common.size??0,e?.fixed.size??0,e?.intrinsic.size??0,e?.uniquePool.size??0,[...data.dropRefreshFixedIdentity.values()].filter(v=>Object.hasOwn(v,id)).length,gearGroup(id)];})
]);
console.log(JSON.stringify({jobs:data.jobs.length,skills:rows.length-1,levels:totalLevels,manual:classified.size,loadedEquipment:data.equipment.size,ordinaryPool:poolIds.size,affixFamilies:data.affixV2.families.length,registry:data.affixV2.registry.size,gearEffectIds:ids.size,legacyAffixes:data.affixes.length}));
