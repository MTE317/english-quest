// Current equipment audit + provisional design preview. No runtime import of proposals.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildLineupAuditData,namedPlacements} from '../drop-refresh/lineup-audit.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {aptitudeGrade,aptitudeMul,equipmentPerformance} from '../../js/character.js';
import {craftAccess} from '../../js/craft-access.js';
import {armorAcquisitionDefinition,definitionForInstance,individualDefinition} from '../../js/individual-equipment.js';
import {weaponHandsForGeneration} from '../../js/equipment-rulebook.js';
import {IDENTITY,NAMED,NEW,REISSUE,TWO_HAND} from './lineup-proposals.mjs';

const cmp=(a,b)=>a.localeCompare(b,'en');
const stable=effects=>JSON.stringify(Object.fromEntries(Object.entries(effects).sort(([a],[b])=>cmp(a,b))));
const definition=(data,id)=>armorAcquisitionDefinition(data,id)??individualDefinition(data,id);
const groupType=def=>def.armorWeight?`${def.armorWeight}:${def.slot}`:def.kind??def.slot;
const profileSamples = [['common',0],['rare',0],['origin',0],['common',5],['common',10]];
const generationDefault={equipmentRulesGeneration:1};
const resistance=/^(ELEM_RES:|STATUS_RES:|ALL_STATUS_RES)/;
const theme={
  STR:'武器能力',DEX:'命中・DEX武器',MAG:'攻撃魔法',DEF:'物理耐久',RES:'魔法耐久',HP:'耐久',
  MP:'MP効率',CRT:'会心',CRIT_DMG:'会心',HIT:'命中',EVA:'回避',PHYS_CUT:'物理耐久',
  MAGIC_CUT:'魔法耐久',DEF_PIERCE:'物理貫通',RES_PIERCE:'魔法貫通',FIRST_SPD:'先手',SPD:'行動速度',
  NORMAL_DMG:'通常攻撃',NORMAL_SKILL:'通常攻撃',WEAPON_SKILL_DMG:'武器技能',MAGIC_DMG:'攻撃魔法',
  STATUS_RATE:'状態異常',DOT_POWER:'継続ダメージ',COUNTER:'反撃',EVA_COUNTER:'回避反撃',
  EXTRA_HIT:'追撃',HEAL_POWER:'回復量',HEAL_RECEIVED:'被回復量',MND:'回復量',OVERHEAL_SHIELD:'余剰回復',
  PARTY_BUFF_POWER:'支援',SHIELD_POWER:'障壁',MP_SAVE:'MP効率',LIFESTEAL:'自己回復',REGEN:'自己回復',
  FLEE:'撤退',EXP:'育成',DROP:'素材周回',BOUNTY_CHANCE:'賞金首',ALL_STATUS_RES:'状態耐性',
  WEAK_DMG:'弱点特化',VS_DEBUFFED:'弱体特効',ELEM_RES:'属性耐性',STATUS_RES:'状態耐性',
  STATUS_ON_HIT:'状態異常',ELEM_DMG:'属性特化',TYPE_BONUS:'種族特効',VS_STATUS:'状態異常特効',
};
const conditional=/^(ELEM_|TYPE_BONUS:|VS_STATUS:|VS_DEBUFFED|STATUS_RES:|STATUS_ON_HIT:|ALL_STATUS_RES|WEAK_DMG)/;
const summarizeRole=(fixed,element,named)=>Object.keys(fixed).length||element?
  [...new Set([...(element?['属性通常攻撃']:[]),...Object.keys(fixed).map(k=>theme[k.split(':')[0]]??k.split(':')[0])])].join('／')
  :named?'報酬：固定個性なし':'標準基礎';
const className=(fixed,element,named)=>named?'固有':element||Object.keys(fixed).some(k=>conditional.test(k))?'特殊':
  Object.keys(fixed).length?'特化':'標準';
const standardId=(id)=>/^(?!resist_).+_t\d+$/.test(id);
const compareMissing=(a,b)=>Math.max(0,a-b);

function makeDropPreview(data,def,rarity,enh) {
  const rule=data.balance.loot_refresh.rarityFirst;
  const recipe=craftAccess(data,def)?.recipe;
  const identity=data.dropRefreshFixedIdentity?.get(def.id);
  const fixed=identity?{...identity,...recipe?.fixedEffects}:recipe?.fixedEffects;
  return {
    id:def.id,rarity,enh,effectSchema:2,dropRefresh:true,dropRarityGeneration:1,
    dropRarityFill:rule.gapFill[['common','uncommon','rare','epic','legendary','artifact','origin'].indexOf(rarity)],
    dropRarityEnhance:rule.enhanceGapPerLevel,dropRarityStarOneBase:rule.starOneWeaponBase,
    ...(def.armorStatus?{armorRulesGeneration:1}:{}),
    ...(fixed?{craftFixedEffects:fixed}:{}),
    ...(recipe?.weaponBase!=null?{craftWeaponBase:recipe.weaponBase}:{}),
    ...(def.dropBaseMultiplier!=null?{dropBaseMultiplier:def.dropBaseMultiplier}:{})};
}
function readProfile(data,def,rarity,enh,proposal) {
  const gear=makeDropPreview(data,def,rarity,enh);
  let resolved=definitionForInstance(data,gear);
  const accessory=def.slot==='accessory';
  if(proposal) {
    const missingResistance=accessory&&Object.keys(resolved.intrinsicEffects??{}).some(k=>resistance.test(k))
      &&!Object.keys(proposal.fixed??{}).some(k=>resistance.test(k));
    assert(!missingResistance,'model expected to preserve accessory resistance shape');
    resolved={...resolved,addedElement:proposal.element??resolved.addedElement,intrinsicEffects:proposal.fixed??resolved.intrinsicEffects};
    if(proposal.mul!=null)gear.dropBaseMultiplier=(gear.dropBaseMultiplier??1)*proposal.mul;
  }
  const report=equipmentPerformance(data,generationDefault,gear,undefined,{includeAptitude:false,def:resolved});
  // Upstream rarityFirstPerformance recomputes the accessory main value after
  // the instance multiplier. Preview the requested per-mintage multiplier on
  // that live result; it is a delivery prerequisite, not an existing hook.
  if(proposal?.mul!=null&&accessory) {
    const key=data.balance.accessory_enhancement?.[def.kind]?.stat;
    if (key in report.base)report.base[key]=Math.ceil(report.base[key]*proposal.mul);
  }
  return {...report,hands:weaponHandsForGeneration(data,resolved,1),element:resolved.addedElement??null};
}
function usedTypes(data,star) {
  const types=new Set();
  for(const node of data.worldRoutes.nodes.filter(x=>x.rank===star))
    for(const habitat of node.habitat){
      const raw=data.monsters.get(habitat.id);
      for(const t of raw?.types??[])types.add(t);
    }
  return types;
}
const label=(data,key)=>{
  const [type,target]=key.split(':');
  if(type==='ELEM_RES'&&target==='none')return '無属性';
  if(type==='ELEM_RES')return data.elements.get(target)?.name??target;
  const aliases={poison:'毒',silence:'沈黙',curse:'呪い'};
  if(type==='STATUS_RES')return aliases[target]??target;
  return theme[type]??type;
};
const newIdentity=(data,def,base,proposal)=>{
  if (!proposal?.fixed) return;
  for(const key of Object.keys(proposal.fixed)) assert(data.affixV2.registry.get(key)?.supported,key+' not supported: '+def.id);
  if(proposal.element) assert(data.elements.has(proposal.element),def.id);
  if(base&&Object.keys(base.fixed).some(k=>k==='MND')) assert(proposal.fixed.MND===base.fixed.MND,'do not overwrite scaling MND');
};

export function buildLineupDesign() {
  const data=buildLineupAuditData(), rows=[], available=new Set(), named=new Map();
  const namedSource=namedPlacements(data);
  for(const {node,id,role,candidates} of namedSource)for(const {def,weight} of candidates) {
    const rec=named.get(def.id)??{def,sources:[]};
    rec.sources.push({site:node.id,monster:id,name:data.monsters.get(id)?.name??id,role,weight});
    named.set(def.id,rec);
  }
  const record=(def,namedSources=[],candidate=null,id=def.id)=>{
    const newlyAvailable=candidate!==null;
    const sourceAvailable=!newlyAvailable;
    assert(!available.has(id),'duplicate row '+id);
    available.add(id);
    const read=(rarity,enh)=>{
      const result=readProfile(data,def,rarity,enh);
      return result;
    };
    const old=read('common',0), named=!!namedSources.length;
    const canTune=!named&&!newlyAvailable&&!Object.keys(old.fixed).length&&!old.element;
    let proposal=candidate?.proposal??(named?NAMED[id]:canTune?IDENTITY[id]:undefined);
    if(!proposal&&canTune&&def.slot==='weapon'&&def.star>=6&&/_2h_s[67]$/.test(id))proposal=TWO_HAND(def.star)[def.kind];
    if(proposal?.fixed&&!candidate&&named)proposal={...proposal,fixed:{...old.fixed,...proposal.fixed}};
    newIdentity(data,def,old,proposal);
    let flags=[];
    if(!newlyAvailable&&!named&&!old.element&&!Object.keys(old.fixed).length&&!standardId(id))flags.push('非標準名・固定0');
    if(def.slot==='weapon'&&def.star>=6&&!old.element&&!Object.keys(old.fixed).length)flags.push('高★武器・固定0');
    if(named&&Object.keys(old.fixed).length===1)flags.push('固有・固定1系統'); // candidate, not by itself defect
    if(named&&!Object.keys(old.fixed).length)flags.push('固有・固定0');
    const after=(proposal?readProfile(data,def,'common',0,proposal):old);
    const currentName= candidate?.existing===false?'':def.name;
    const category=def.armorWeight?'armor':def.slot, kind=groupType(def);
    const profiles=Object.fromEntries(profileSamples.map(([rarity,enh])=>{
      const key=(rarity==='common'?'C':rarity==='rare'?'R':'O')+'+'+enh;
      return [key,{before:sourceAvailable?read(rarity,enh).base:null,
        after:proposal?readProfile(data,def,rarity,enh,proposal).base:read(rarity,enh).base}];
    }));
    if (named && proposal) flags.push('固定案と同一IDはランダム枠から除外');
    if(def.slot==='accessory'&&proposal?.mul!=null)flags.push('装飾主能力の版別係数対応が前提');
    return {id,sourceId:def.id,star:def.star,category,kind,hands:old.hands,
      accessBefore:named?'強敵':sourceAvailable?'通常':candidate.existing?'旧装備・現行入手なし':'未定義',
      accessAfter:named?'強敵':'通常',namedSources,
      oldName:currentName,newName:candidate?.name??currentName,
      classBefore:sourceAvailable?className(old.fixed,old.element,named):'非取得',
      classAfter:className(after.fixed,after.element,named),
      roleBefore:sourceAvailable?summarizeRole(old.fixed,old.element,named):'非取得',
      roleAfter:summarizeRole(after.fixed,after.element,named),
      fixedBefore:sourceAvailable?old.fixed:null,fixedAfter:after.fixed,
      elementBefore:sourceAvailable?old.element:null,elementAfter:after.element,
      before:sourceAvailable?old.base:null,after:after.base,profiles,ppMul:proposal?.mul??1,
      decision:candidate?.existing===false?'追加候補':candidate?'取得候補に再配置':proposal?'固定効果・基礎を変更':'維持',
      reason:proposal?.why??(named?'固有枠・固定テーマを維持。レア保証と別枠':'現行同種内の役割を維持。変更品と組み合わせて評価'),
      flags,comparison:[],fixedCountAfter:Object.keys(after.fixed).length, proposedOverride:proposal,
      sameNameIds:[], poolWeight:null, proposedPoolWeight:null };
  };
  for(let star=1;star<=7;star++){
    const pool=dropRefreshPool(data,star,0);
    const totalWeight=pool.reduce((n,x)=>n+x.weight,0);
    for(const g of pool)for(const def of g.defs){
      const r=record(def); r.poolWeight=g.weight/totalWeight/g.defs.length;
      rows.push(r);
    }
  }
  for(const {def,sources} of named.values())rows.push(record(def,sources));
  for(const [id,[name,proposal]] of Object.entries(REISSUE)){
    const d=definition(data,id);
    assert(d&&!d.unique&&!d.starterIssued&&(d.individualStatus==='legacy_only'||d.armorStatus==='legacy_only'||d.armorStatus==='deferred'), id+' cannot safely reissue as existing candidate');
    rows.push(record(d,[],{existing:true,name,proposal}));
  }
  for(const [id,[template,name,proposal]] of Object.entries(NEW)){
    assert(!dropRefreshPool(data,definition(data,template).star,0).some(g=>g.defs.some(x=>x.id===id)),'candidate already in baseline pool: '+id);
    rows.push(record(definition(data,template),[],{existing:false,name,proposal},id));
  }
  for(const patch of Object.keys({...IDENTITY,...NAMED}))assert(rows.some(x=>x.id===patch&&x.proposedOverride?.fixed), 'unused manual patch: '+patch);
  const index=new Map(), nameIndex=new Map(), bucket=(row)=>`${row.star}:${row.category}:${row.kind}`;
  for(const row of rows){
    if(!row.namedSources.length)index.set(bucket(row),[...(index.get(bucket(row))??[]),row]);
    if(row.before)nameIndex.set(row.oldName,[...(nameIndex.get(row.oldName)??[]),row]);
  }
  for(const namedRows of nameIndex.values())if(namedRows.length>1){
    // Keep the normal original as the main label; expose mechanical suffixes for variant IDs.
    namedRows.sort((a,b)=>Number(a.id.startsWith('affinity_'))-Number(b.id.startsWith('affinity_'))
      ||Number(/^(craft_)?resist_/.test(a.id))-Number(/^(craft_)?resist_/.test(b.id))||a.star-b.star||cmp(a.id,b.id));
    for(const row of namedRows){
      row.sameNameIds=namedRows.filter(x=>x!==row).map(x=>x.id);
      row.flags.push('同名別ID');
    }
    for(const [i,row] of namedRows.slice(1).entries()){
      const fixedKey=Object.keys(row.fixedAfter).filter(key=>row.fixedAfter[key]>0).find(key=>resistance.test(key));
      const suffix=row.elementAfter?data.elements.get(row.elementAfter)?.name??row.elementAfter:
        fixedKey?label(data,fixedKey):row.hands===2?'両手':row.roleAfter.split('／')[0];
      const tried=`${row.oldName}・${suffix}`;
      row.newName=i===0?tried:`${tried}★${row.star}`;
      if(row.decision==='維持')row.decision='名称のみ変更';
      row.reason+='。同名の別IDと一覧上で判別できる末尾名を新世代に表示する。';
    }
  }
  // Strict signature: hands, element, and exact fixed key/value vector are
  // identical. Never call situational resistances or capacity an unconditional improvement.
  const signs=(a,b,state)=>{
    if(a.hands!==b.hands||a['element'+state]!==b['element'+state]||stable(a['fixed'+state])!==stable(b['fixed'+state]))return null;
    const aa=a[state.toLowerCase()], bb=b[state.toLowerCase()];
    const deltas=[...new Set([...Object.keys(aa),...Object.keys(bb)])].map(k=>(aa[k]??0)-(bb[k]??0));
    return deltas.every(x=>x===0)?'同じ':deltas.every(x=>x>=0)?'下位':null;
  };
  const comparisons={beforeEqual:0,beforeDominated:0,afterEqual:0,afterDominated:0};
  const warnings=[];
  for(const group of index.values()){
    for(const row of group)for(const other of group){
      if(row===other)continue;
      for(const state of ['Before','After']){
        if(state==='Before'&&(!row.before||!other.before))continue;
        const relation=signs(row,other,state);
        if(relation==='同じ'&&cmp(row.id,other.id)>0)continue;
        if(relation){
          comparisons[state.toLowerCase()+(relation==='同じ'?'Equal':'Dominated')]++;
          row.comparison.push(`${state}:${relation}比較先=${other.id}`);
        }
      }
    }
  }
  // Exact copies unresolved by role profiling become duplicate-pool candidates
  // only when input records are ordinary. Never add/remove a named source or ID.
  for(const row of rows) {
    const same = row.comparison.find(x=>x.startsWith('After:同じ'));
    if(same&&row.decision==='維持'&&!row.namedSources.length) {
      const other=rows.find(x=>x.id===same.split('=')[1]);
      if(other&&other.decision==='維持'&&(row.oldName===other.oldName||row.kind==='cloak')){
        const retired=standardId(row.id)?other:row;
        const kept=retired===row?other:row;
        retired.decision='通常候補の統合案'; retired.accessAfter='新世代で候補除外';
        retired.reason=`現在の純基礎性能・固定・追加属性が ${kept.id} と一致。一方だけ新ドロップ対象に残し、保存済みIDは保持。`;
      }
    }
    const targets=Object.keys(row.proposedOverride?.fixed??{}).filter(k=>k.startsWith('TYPE_BONUS:')).map(k=>k.split(':')[1]);
    for(const target of targets)if(!usedTypes(data,row.star).has(target)){
      warnings.push(`${row.id}:★${row.star}公開地点で種族${target}を確認できない`);
      row.flags.push('対応種族が公開地点にいない：公開保留');
    }
  }
  const weights = data.balance.loot_refresh.categoryWeights;
  for(let star=1;star<=7;star++){
    const active=rows.filter(r=>r.star===star&&r.accessAfter==='通常');
    const group=(items,key)=>items.reduce((out,r)=>((out[key(r)]??=[]).push(r),out),Object.create(null));
    const byCategory=group(active,r=>r.category);
    const total=Object.keys(byCategory).reduce((n,c)=>n+weights[c],0);
    for(const [category,list] of Object.entries(byCategory)){
      const byKind=Object.values(group(list,r=>r.kind));
      for (const equalWeight of byKind) for(const row of equalWeight)
        row.proposedPoolWeight=weights[category]/total/byKind.length/equalWeight.length;
    }
    assert(Math.abs(active.reduce((n,r)=>n+r.proposedPoolWeight,0)-1)<1e-8,'bad pool probability');
  }
  const stars=Array.from({length:7},(_,i)=>{
    const star=i+1, ss=rows.filter(x=>x.star===star);
    const old=ss.filter(x=>x.accessBefore==='通常'), proposed=ss.filter(x=>x.accessAfter==='通常'), named=ss.filter(x=>x.accessAfter==='強敵');
    const weaponKinds=[...new Set(old.filter(x=>x.category==='weapon').map(x=>x.kind))];
    const coverage=(items,set)=>set.filter(k=>items.some(row=>row.kind===k&&row.category==='weapon'
      &&(items===old? row.classBefore:row.classAfter)!=='標準')).length;
    return {star,ordinaryBefore:old.length,ordinaryAfter:proposed.length,named:named.length,
      weaponKindsWithThemeBefore:coverage(old,weaponKinds),weaponKindsWithThemeAfter:coverage(proposed,weaponKinds),
      kinds: [...index.entries()].filter(([key])=>key.startsWith(star+':')).map(([,items])=>{
        const x=items[0], allowed=items.filter(y=>y.accessAfter==='通常').length;
        const current=items.filter(y=>y.accessBefore==='通常').length;
        return { category:x.category,kind:x.kind,before:current,after:allowed,
          atLeast: x.category==='weapon'||x.category==='accessory'||x.category==='cloak'?2:1,
          themesBefore:new Set(items.filter(y=>y.before&&y.classBefore!=='標準').map(y=>y.roleBefore)).size,
          themesAfter:new Set(items.filter(y=>y.accessAfter==='通常'&&y.classAfter!=='標準').map(y=>y.roleAfter)).size,
          named:named.filter(y=>y.category===x.category&&y.kind===x.kind).length };
      })};
  });
  const decisionCounts=Object.fromEntries([...new Set(rows.map(x=>x.decision))].map(d=>[d,rows.filter(x=>x.decision===d).length]));
  const oldTotal=stars.reduce((s,x)=>s+x.ordinaryBefore+x.named,0);
  assert(oldTotal===731,'baseline count changed: '+oldTotal);
  assert(rows.length===available.size,'ID coverage');
  assert(new Set(rows.filter(x=>x.accessAfter==='通常'||x.accessAfter==='強敵').map(x=>x.newName)).size
    ===rows.filter(x=>x.accessAfter==='通常'||x.accessAfter==='強敵').length,'proposed name collision');
  const retained=rows.filter(x=>x.before);
  const elements=Array.from({length:7},(_,i)=>{
    const weap=rows.filter(r=>r.star===i+1&&r.category==='weapon'&&!r.namedSources.length);
    const count=key=>Object.fromEntries([...new Set(weap.map(r=>r[key]).filter(Boolean))].sort(cmp)
      .map(el=>[el,weap.filter(r=>r[key]===el).length]));
    return {star:i+1,before:count('elementBefore'),after:count('elementAfter')};
  });
  const hasResistance=(r,prop)=>Object.keys(r[prop]??{}).some(k=>resistance.test(k));
  const countResistance=(items,which)=>items.filter(r=>hasResistance(r,which)).length;
  const covered={normal:retained.filter(x=>x.accessBefore==='通常').length,named:named.size,placements:namedSource.length,
    duplicateNames:[...nameIndex.values()].filter(g=>g.length>1).length,
    namedZero:retained.filter(x=>x.namedSources.length&&!Object.keys(x.fixedBefore).length).length,
    namedOne:retained.filter(x=>x.namedSources.length&&Object.keys(x.fixedBefore).length===1).length,
    namedLow:retained.filter(x=>x.namedSources.length&&Object.values(x.fixedBefore).every(v=>Math.abs(v)<=8)).length,
    armorResist:retained.filter(x=>x.category==='armor'&&Object.keys(x.fixedBefore).some(k=>resistance.test(k))).length,
    armorTotal:retained.filter(x=>x.category==='armor').length,
    accessoryResist:retained.filter(x=>x.category==='accessory'&&Object.keys(x.fixedBefore).some(k=>resistance.test(k))).length,
    accessoryTotal:retained.filter(x=>x.category==='accessory').length,
    armorResistAfter:countResistance(rows.filter(x=>x.category==='armor'&&x.accessAfter!=='新世代で候補除外'),'fixedAfter'),
    armorTotalAfter:rows.filter(x=>x.category==='armor'&&x.accessAfter!=='新世代で候補除外').length,
    accessoryResistAfter:countResistance(rows.filter(x=>x.category==='accessory'&&x.accessAfter!=='新世代で候補除外'),'fixedAfter'),
    accessoryTotalAfter:rows.filter(x=>x.category==='accessory'&&x.accessAfter!=='新世代で候補除外').length};
  const jobCoverage=data.jobs.flatMap(job=>stars.map(({star})=>{
    const eligible=row=>{
      const d=definition(data,row.sourceId);
      return d.slot==='weapon'?['B','A','S'].includes(aptitudeGrade(data,job.id,d)):
        aptitudeMul(data,job.id,d)!=null;
    };
    const current=rows.filter(x=>x.star===star&&x.accessBefore==='通常'&&eligible(x));
    const proposed=rows.filter(x=>x.star===star&&x.accessAfter==='通常'&&eligible(x));
    const named=rows.filter(x=>x.star===star&&x.accessAfter==='強敵'&&eligible(x));
    const types=all=>[...new Set(all.filter(x=>x.category==='weapon').map(r=>r.kind))].sort(cmp).join(' / ');
    const jobs=all=>[...new Set(all.filter(r=>r.category==='weapon'&&r.classAfter!=='標準').map(r=>r.kind))].sort(cmp).join(' / ');
    const roles=(all,field)=>[...new Set(all.flatMap(r=>r[field].split('／')).filter(x=>x!=='標準基礎'))].sort(cmp).join(' / ');
    const before=current.filter(x=>x.category==='weapon'&&x.classBefore!=='標準');
    const after=proposed.filter(x=>x.category==='weapon'&&x.classAfter!=='標準');
    const shields=(all)=>all.some(r=>r.category==='weapon'&&r.hands===1)?
      all.filter(r=>r.category==='shield').length:0;
    return {job:job.id,name:job.name,star,types:types(current),themedKindsBefore:types(before),themedKindsAfter:jobs(after),
      weaponsBefore:current.filter(r=>r.category==='weapon').length,weaponsAfter:proposed.filter(r=>r.category==='weapon').length,
      shieldsBefore:shields(current),shieldsAfter:shields(proposed),
      armorBefore:current.filter(r=>r.category==='armor').length,armorAfter:proposed.filter(r=>r.category==='armor').length,
      rolesBefore:roles(current,'roleBefore'),rolesAfter:roles(proposed,'roleAfter'),named:named.length};
  }));
  assert(jobCoverage.length===350,'job x star coverage');
  return {rows:rows.sort((a,b)=>a.star-b.star||cmp(a.category,b.category)||cmp(a.kind,b.kind)||cmp(a.id,b.id)),
    covered,stars,elements,comparisons,decisionCounts,warnings,jobCoverage};
}
function csvCell(value) {
  if(value==null)return '';
  const string=typeof value==='object'?JSON.stringify(value):String(value);
  return /[",\r\n]/.test(string)?'"'+string.replaceAll('"','""')+'"':string;
}
const writeCsv=(file,columns,rows)=>writeFileSync(new URL(file,import.meta.url),'\uFEFF'+[
  columns.map(([title])=>title).join(','),
  ...rows.map(row=>columns.map(([,get])=>csvCell(typeof get==='function'?get(row):row[get])).join(',')),
].join('\n')+'\n');
const pct=v=>v==null?'':+(100*v).toFixed(4);
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const result=buildLineupDesign(),{rows,stars,jobCoverage,...rest}=result;
  const sample=['C+0','R+0','O+0','C+5','C+10'];
  if(process.argv.includes('--write')){
    writeCsv('lineup-equipment.csv',[
      ['装備ID','id'],['参照元ID','sourceId'],['★','star'],['部位','category'],['種別','kind'],['持ち手','hands'],
      ['現行名称','oldName'],['提案名称','newName'],['判定','decision'],['理由','reason'],
      ['現行入手','accessBefore'],['提案入手','accessAfter'],['現行分類','classBefore'],['提案分類','classAfter'],
      ['現行用途','roleBefore'],['提案用途','roleAfter'],['現行通常1枠選出率%（香なし）',x=>pct(x.poolWeight)],['提案通常1枠選出率%（香なし）',x=>pct(x.proposedPoolWeight)],['現行固有供給元と重み','namedSources'],
      ['現行固定','fixedBefore'],['提案固定','fixedAfter'],['現行追加属性','elementBefore'],['提案追加属性','elementAfter'],
      ['提案基礎係数（現行×）','ppMul'],
      ...sample.flatMap(k=>[[`現行基礎 ${k}`,x=>x.profiles[k].before],[`提案基礎 ${k}`,x=>x.profiles[k].after]]),
      ['同名の別ID',x=>x.sameNameIds.join(' | ')],['単純比較',x=>x.comparison.join(' | ')],['注意',x=>x.flags.join(' | ')],
    ],rows);
    writeCsv('lineup-coverage.csv', [['★','star'],['部位','category'],['種別','kind'],
      ['現行通常','before'],['提案通常','after'],['固有','named'],['現行テーマ数','themesBefore'],
      ['提案テーマ数','themesAfter'],['本設計の候補下限','atLeast'],
      ['現行下限不足',x=>compareMissing(x.atLeast,x.before)],['提案下限不足',x=>compareMissing(x.atLeast,x.after)]],
      stars.flatMap(({star,kinds})=>kinds.map(group=>({star,...group}))));
    writeCsv('lineup-decisions.csv',[
      ['装備ID','id'],['★','star'],['種別','kind'],['現行名称','oldName'],['提案名称','newName'],
      ['判定','decision'],['理由','reason'],['現行固定','fixedBefore'],['提案固定','fixedAfter'],
      ['提案追加属性','elementAfter'],['提案基礎係数（現行×）','ppMul'],['注意',x=>x.flags.join(' | ')],
    ],rows.filter(x=>x.decision!=='維持'));
    writeCsv('lineup-job-coverage.csv',[
      ['ジョブID','job'],['ジョブ','name'],['★','star'],['B以上武器種','types'],
      ['現行B以上テーマ武器種','themedKindsBefore'],['提案B以上テーマ武器種','themedKindsAfter'],
      ['現行B以上武器数','weaponsBefore'],['提案B以上武器数','weaponsAfter'],
      ['現行適性内盾数（B以上片手持ちあり）','shieldsBefore'],['提案適性内盾数（B以上片手持ちあり）','shieldsAfter'],
      ['現行適性内防具数','armorBefore'],['提案適性内防具数','armorAfter'],
      ['現行役割','rolesBefore'],['提案役割','rolesAfter'],['適性内固有数','named'],
    ],jobCoverage);
    writeFileSync(new URL('lineup-summary.json',import.meta.url),JSON.stringify({...rest,stars:stars.map(({kinds,...s})=>({
      ...s,kinds:kinds.length,pulledBelowMinimum:kinds.filter(x=>x.after<x.atLeast).map(x=>x.kind)
    }))},null,2)+'\n');
    console.log(JSON.stringify(rest,null,2));
  }else console.log(JSON.stringify(result,null,2));
}
