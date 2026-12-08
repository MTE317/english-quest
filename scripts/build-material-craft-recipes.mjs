import { readFileSync,writeFileSync } from 'node:fs';
import { buildGameData } from '../game/js/gamedata.js';
import { craftAccess } from '../game/js/craft-access.js?v=crafting-followup-1';
import { effectiveAlchemyRecipe } from '../game/js/individual-equipment.js?v=individual-weapon-rules-1';
import { parseAmounts,parseCsv } from '../game/js/csv.js';
import { loadRaw,measureSupply } from '../game/verification/monster-materials-v2/supply.mjs';

const raw=loadRaw(), legacy=buildGameData({...raw,monsterMaterialDrops:null}), data=buildGameData(raw);
const config=data.monsterMaterialDrops;
const original=Object.fromEntries(parseCsv(readFileSync(new URL('../docs/design/monster-drop-redesign-20261208/monster-drops.csv',import.meta.url),'utf8')).rows.map(r=>[r.monster_id,r]));
const supply=measureSupply(data);
const available=new Set(supply.flatMap(row=>[...Object.keys(row.supply),...Object.keys(row.bountySupply)]));
const typicalCache=new Map(), firstCache=new Map();
function typical(id,cap=7) {
  const key=id+'|'+cap;
  if (!typicalCache.has(key)) {
    const totals={};
    for (const row of supply) if(row.star<=cap) totals[row.id]=(totals[row.id]??0)+(row.supply[id]??0)/data.seasons.length;
    typicalCache.set(key,Math.max(0,...Object.values(totals)));
  }
  return typicalCache.get(key);
}
const firstRank=id=>{if(!firstCache.has(id))firstCache.set(id,Math.min(...supply.filter(row=>row.supply[id]>0).map(row=>row.star)));return firstCache.get(id);};
const neverBounty = ['normal','strong','seasonal'];
const materialRows = [...config.drops.entries()].map(([id,r])=>({...r,id,...{old:original[id]}}));
const family=id=>id?.replace(/_\d$/,'');
const targetElements = {poison:'life',toxic:'life',burn:'fire',freeze:'ice',paralysis:'thunder',bind:'earth',confusion:'spirit',blind:'soul',silence:'spirit',seal:'light',curse:'dark',doom:'dark',lull:'life',sleep:'life',stun:'earth'};
const categories = {sword:'humanoid_demon',greatsword:'earth',katana:'humanoid_demon',dagger:'wing_bug',axe:'beast_dragon',hammer:'earth',bow:'wing_bug',spear:'beast_dragon',staff:'spirit',tome:'spirit',instrument:'wind',gun:'machine',scythe:'soul',fan:'wind',fist:'beast_dragon',whip:'beast_dragon',head:'machine',body:'earth',arm:'beast_dragon',cloak:'wing_bug',shield:'earth',accessory:'spirit'};
const exactBasic=(star,count)=>`basic_any_${star}:${count}`;
const anyEssence=(star,count=1)=>`essence_any_${Math.ceil(star/3)}:${count}`;
const byId = (a,b)=>a.id.localeCompare(b.id,'en');
const preferable=(a,b)=>Number(b.role==='normal'||b.role==='strong')-Number(a.role==='normal'||a.role==='strong')||typical(b.common,b.star)-typical(a.common,a.star)||byId(a,b);
const matchesOld=(row,id)=>[row.common,row.rare,row.old.previous_common_id,row.old.previous_rare_or_signature_id,row.old.previous_monster_rare_id].includes(id);
const bossOf=(def,old)=>{
  if (def.id.startsWith('u_bounty_')) {
    const suffix=def.id.slice(9,-4);
    const row=materialRows.find(r=>r.role==='bounty'&&r.id.endsWith('_bounty_'+suffix));
    if (!row) throw Error('missing bounty: '+def.id);
    return [row];
  }
  const result=[];
  for (const {id} of old) {
    const row=materialRows.find(r=>!neverBounty.includes(r.role)&&r.rare===id);
    if (row && !result.includes(row)) result.push(row);
  }
  return result;
};
function hasFeature(d,r) {
  return Boolean(d.addedElement || Object.values({...d.intrinsicEffects,...r?.fixedEffects}).some(n=>n>0));
}
const rows=[], overrides={}, assigned=new Map();
for (const d of legacy.equipment.values()) {
  const access=craftAccess(legacy,d);
  if (!access) continue;
  const r=access.recipe;
  const star=d.star;
  const old=r?.genericMaterials ? [] : parseAmounts(r?.materials ?? '');
  const price=Number(r?.gold ?? legacy.economy.get(star)?.craft_gold);
  const previous=r?.genericMaterials || !r ? anyEssence(star,legacy.essences.genericCraftCount) : r.materials??'';
  const draftDef=effectiveDef(legacy,d.id,d);
  const protects = draftDef.slot==='accessory' && (/^resist_|^cr1_necklace$|^cr_field_satchel$|^cr2_charm$|^cr2_charm_summer$/.test(d.id));
  const boss=bossOf(d,old);
  const lost = old.filter(x=>!available.has(x.id) && !legacy.essenceDefs.has(x.id));
  const missingEssenceStage = old.filter(x=>legacy.essenceDefs.has(x.id) && !supply.some(row=>Object.keys(row.supply).some(id=>data.essenceDefs.get(id)?.essenceStage===legacy.essenceDefs.get(x.id).essenceStage)));
  let mat, type, reason;
  if (star>=6) {
    if (d.id.startsWith('u_bounty_')) {
      mat=old.filter(r=>data.essenceDefs.has(r.id)).map(r=>r.id+':'+r.count);
      mat.unshift(boss[0].common+':1');
      reason='賞金首が旧共有素材を落とさなくなるため本人の基本素材へ';
    } else if (lost.length || missingEssenceStage.length) {
      mat=old.map(({id,count})=>{
        if (missingEssenceStage.some(x=>x.id===id)) return anyEssence(star,count);
        if (available.has(id)||legacy.essenceDefs.has(id)) return id+':'+count;
        const previousMat=legacy.materials.get(id);
        const list=materialRows.filter(row=>row.star>=Math.min(7,previousMat?.rank??star));
        const match=list.find(row=>matchesOld(row,id));
        if (match) return (previousMat?.kind==='common'?match.common:match.rare)+':'+count;
        if(previousMat?.kind==='common') return exactBasic(Math.min(star,7),count);
        throw Error(d.id+' missing compatible rare material '+id);
      });
      reason='供給が消える素材だけ置換';
    } else continue;
    type='compatibility';
  } else {
    const pool = materialRows.filter(row=>row.star===star && neverBounty.includes(row.role) && row.role!=='seasonal').sort(preferable);
    if (!pool.length) throw Error('no public ordinary monster for ★'+star);
    const themedEssence=old.find(x=>data.essenceDefs.has(x.id))?.id;
    const effects={...draftDef.intrinsicEffects,...r?.fixedEffects};
    const effectElement = Object.keys(effects).find(key=>key.startsWith('ELEM_DMG:') || key.startsWith('ELEM_RES:'))?.split(':')[1];
    const status = Object.keys(effects).find(key=>key.startsWith('STATUS_'))?.split(':')[1];
    const elements=new Set(data.essences.families.map(f=>f.id));
    const affinity = draftDef.addedElement ?? (elements.has(effectElement)?effectElement:null)
      ?? (themedEssence ? family(themedEssence).slice(8) : null) ?? targetElements[status] ?? categories[d.kind] ?? categories[d.slot];
    const exactEssence='essence_'+affinity+'_'+Math.ceil(star/3);
    const themedPool=pool.filter(row=>family(row.essence)==='essence_'+affinity);
    const source = old.filter(x=>!data.essenceDefs.has(x.id))
      .map(({id})=>pool.find(row=>row.common===id) ?? pool.find(row=>matchesOld(row,id)))
      .find(row=>row && typical(row.common,star)>=0.4)
      ?? themedPool.filter(row=>typical(row.common,star)>=0.5)
        .sort((a,b)=>typical(b.common,star)/(1+(assigned.get(b.common)??0)*.18)
          -typical(a.common,star)/(1+(assigned.get(a.common)??0)*.18)||byId(a,b))[0] ?? null;
    const high = !protects && old.some(({id})=>['rare','season_rare'].includes(legacy.materials.get(id)?.kind))
      && (source && typical(source.rare,star)>=0.25);
    if (protects) {
      type='counter'; reason='対策対象の討伐素材は不要。早期の同★通常素材と同段階エッセンスを使う';
      mat=[exactBasic(star,1),anyEssence(star)];
    } else if (boss.length) {
      type='boss'; reason='固有素材は各1個まで。低遭遇率の賞金首には基本素材を使用';
      const basics=boss.filter(row=>row.star===star && row.role==='bounty');
      mat=[...(!basics.length?[exactBasic(star,1)]:[]),...boss.map(row=>(row.role==='bounty'?row.common:row.rare)+':1'),available.has(exactEssence)?exactEssence+':1':anyEssence(star)];
    } else if (!hasFeature(draftDef,r) && !old.length) {
      type='plain'; reason='同★の基本素材で装備更新先を制限し、特定種周回は不要';
      mat=[exactBasic(star,star===1?1:2),anyEssence(star)];
    } else {
      type = high ? 'premium' : (draftDef.addedElement || effectElement || status ? 'specialist':'featured');
      reason = source ? '旧由来・属性・種族を優先し、無理な季節固定を避ける' : '同★に十分な関連固有素材がないため基本素材のみ種類不問';
      const localEssence = !available.has(exactEssence) || firstRank(exactEssence)>star ? anyEssence(star) : exactEssence+':1';
      if(source)assigned.set(source.common,(assigned.get(source.common)??0)+1);
      mat=[source?source.common+':'+(typical(source.common,star)>=1.4&&star>1?2:1):exactBasic(star,2),localEssence,...(high?[source.rare+':1']:[])];
    }
  }
  overrides[d.id]=[type,mat.join('|'),price];
  rows.push([d.id,d.name,star,d.slot,type,previous,mat.join('|'),price,reason]);
}

function effectiveDef(legacy,id,def) {
  return legacy.armorEquipment?.definitions?.get(id) ?? legacy.individualEquipment?.definitions?.get(id) ?? def;
}
const quote=x=>/[,"\n]/.test(String(x))?'"'+String(x).replaceAll('"','""')+'"':x;
const csv=[['id','name','star','slot','class','before','after','gold','reason'],...rows].map(row=>row.map(quote).join(',')).join('\n')+'\n';
const alchemy={};
for (const rawRecipe of legacy.alchemyRecipes) {
  const r=effectiveAlchemyRecipe(legacy,rawRecipe);
  if (!r) continue;
  // 設備Lv上限を変更せず、既に閉じた将来品には手を加えない。
  if(+r.workshop_rank>7) continue;
  const next=String(r.materials).split('|').map(part=>{
    const [id,n]=part.split(':');
    return legacy.essenceDefs.has(id)&&!available.has(id)?`essence_any_${legacy.essenceDefs.get(id).essenceStage}:${n}`:part;
  }).join('|');
  if(next!==r.materials)alchemy[r.id]=next;
}
writeFileSync(new URL('../data/material_craft_recipes_v2.json',import.meta.url),
  '{\n  "version":1,\n  "recipes":{\n'+Object.entries(overrides).map(([id,row])=>'    '+JSON.stringify(id)+':'+JSON.stringify(row)).join(',\n')+'\n  },\n  "alchemy":'+JSON.stringify(alchemy)+'\n}\n');
writeFileSync(new URL('../game/verification/monster-materials-v2/recipe-changes.csv',import.meta.url),csv);
console.log('recipe updates',rows.length,Object.fromEntries([...new Set(rows.map(x=>x[4]))].map(k=>[k,rows.filter(x=>x[4]===k).length])),'alchemy:',alchemy);
