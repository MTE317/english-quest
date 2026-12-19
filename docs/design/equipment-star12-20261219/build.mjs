// Design-only: run from repository checkout. No runtime/master files are written.
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {loadGameData} from '../../../game/js/gamedata.js';
import {dropRefreshPool,dropRefreshBrandWeight,rollOrdinaryBattleGear} from '../../../game/js/drop-refresh.js';
import {dropIncenseWeight} from '../../../game/js/drop-refresh-incense.js';
import {armorAcquisitionDefinition,individualDefinition} from '../../../game/js/individual-equipment.js';
import {introTrialRow,introTrialDefinition} from '../../../game/js/intro-equipment-trial.js';
import {equipmentPerformance,equipmentRequiredLevel,gearDef,makeGear} from '../../../game/js/character.js';
import {DEX_COMBAT} from '../../../game/js/combat-rulebook.js';
import {equipmentTier} from '../../../game/js/equipment-scaling.js';
import {commonAffixV2Candidates, rollAffixV2, AFFIX_V2} from '../../../game/js/affix-rulebook-v2.js';
import {rarityFirstTier} from '../../../game/js/rarity-first.js';
import {equipmentWeight} from '../../../game/js/equipment-weight.js';
globalThis.fetch=async url=>{try{return new Response(await fs.readFile(fileURLToPath(url)),{status:200})}catch(e){if(e.code==='ENOENT')return new Response('',{status:404});throw e}};
const d=await loadGameData();
const out=(name,data)=>fs.writeFile(new URL(name,import.meta.url),data);
const json=(name,data)=>out(name,JSON.stringify(data,null,2)+'\n');
const csv=(name,rows)=>{const keys=Object.keys(rows[0]);const cell=x=>'"'+(x==null?'':typeof x==='object'?JSON.stringify(x):String(x)).replaceAll('"','""')+'"';return out(name,[keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\n')+'\n')};
const active=id=>armorAcquisitionDefinition(d,id)??individualDefinition(d,id);
const cats=['weapon','armor','shield','cloak','accessory'];
const rarities=['common','uncommon','rare','epic','legendary','artifact','origin'];
const rule=d.balance.loot_refresh.rarityFirst;
const rounded=n=>Math.max(n>0?1:0,Math.round(n));
const group=def=>['head','body','arm'].includes(def.slot)?def.armorWeight+':'+def.slot:def.kind??def.slot;
const cat=def=>['head','body','arm'].includes(def.slot)?'armor':def.slot;
const current=[];
const currentCounts=[];
for(let star=1;star<=12;star++){
 const rows=dropRefreshPool(d,star);
 currentCounts.push({star,...Object.fromEntries(cats.map(c=>[c,rows.filter(r=>r.category===c).reduce((n,r)=>n+r.defs.length,0)]))});
 for(const leaf of rows) for(const def of leaf.defs){
  const r=introTrialRow(d,def.id);
  assert(r,'missing cohort '+def.id);
  current.push({star,id:def.id,name:r.name??d.dropRefreshLineups.get(2)?.get(def.id)?.name??def.name,slot:def.slot,category:leaf.category,kind:leaf.kind,weight:r.weight,hands:r.hands,base:r.base,fixed:r.fixed,element:r.addedElement??null,brandWeight:dropRefreshBrandWeight(d,def,2),action:'KEEP (dot検証待ち)'});
 }
}
const liveIds=new Set(current.map(x=>x.id));
const audit=[...d.equipment.values()].map(b=>{
 const def=active(b.id), r=introTrialRow(d,b.id);
 return {id:b.id,name:r?.name??def.name,star:def.star,slot:def.slot,kind:group(def),status:def.armorStatus??def.individualStatus??'base',unique:Boolean(def.unique),publicCommon:liveIds.has(b.id),cohort:Boolean(r),classification:liveIds.has(b.id)?'維持':def.unique?'固有・別工程':def.starterIssued||def.individualStatus==='starter_only'||def.armorStatus==='starter_only'?'初期専用':def.star>7?'未公開・採否検討':'旧候補・別用途（削除対象とはしない）'};
}).sort((a,b)=>a.star-b.star||a.id.localeCompare(b.id));
const prefix={8:'天鋼',9:'暁鋼',10:'冥鉄',11:'神鉄',12:'永劫'};
const weaponName=Object.fromEntries([...d.weaponTypes].map(([id,w])=>[id,w.name]));
const armorName={heavy:{head:'兜',body:'鎧',arm:'籠手'},medium:{head:'革帽',body:'革鎧',arm:'手甲'},light:{head:'帽子',body:'長衣',arm:'手袋'}};
const shieldName={small_shield:'小盾',shield:'盾',great_shield:'大盾'};
const accName={ring:'指輪',bracelet:'腕輪',necklace:'首飾り',charm:'護符'};
const accStat={ring:'str',bracelet:'dex',necklace:'hp',charm:'mp'};
const accessoryBase={ring:[52,64,78,94,112,130],bracelet:[52,64,78,94,112,130],necklace:[156,188,224,265,310,355],charm:[63,76,91,108,127,146]};
const accessoryStep={ring:[18,21,25,29,34],bracelet:[18,21,25,29,34],necklace:[33,39,45,52,60],charm:[8,10,12,14,16]};
const hand2Kinds=new Set(['axe','hammer','instrument','katana','spear','staff']);
const weaponRole={sword:['護衛',{WEAPON_SKILL_DMG:9}],greatsword:['破陣',{TYPE_BONUS:'giant'}],dagger:['疾影',{FIRST_SPD:17}],bow:['照準',{HIT:8}],fist:['連撃',{NORMAL_DMG:9}],tome:['魔導',{MAGIC_DMG:9}],gun:['精射',{HIT:8}],whip:['掃討',{NORMAL_DMG:8}],scythe:['幽刃',{ELEM_DMG:9}],fan:['奏風',{PARTY_BUFF_POWER:9}]};
const hand2Role={axe:'大斧',hammer:'大鎚',instrument:'大楽器',katana:'野太刀',spear:'長槍',staff:'長杖'};
const armorRoles={heavy:{head:['鉄壁','PHYS_CUT',5],body:['守護','HEAL_RECEIVED',10],arm:['返撃','COUNTER',6]},medium:{head:['先駆','FIRST_SPD',20],body:['疾歩','EVA',5],arm:['精密','HIT',8]},light:{head:['静唱','MP_SAVE',6],body:['癒光','HEAL_POWER',8],arm:['祈祷','PARTY_BUFF_POWER',8]}};
const affinityPairs={8:[['slash','thunder'],['ice','fire'],['blunt','earth'],['pierce','ice'],['water','earth'],['wind','fire'],['light','dark'],['ice','fire'],['dark','light']],9:[['blunt','earth'],['earth','wind'],['thunder','water'],['pierce','slash'],['wind','ice'],['fire','water'],['dark','light'],['water','thunder'],['light','dark']],10:[['slash','blunt'],['pierce','thunder'],['blunt','slash'],['thunder','water'],['earth','wind'],['ice','fire'],['none','dark'],['light','dark'],['dark','light']],11:[['blunt','pierce'],['ice','fire'],['slash','thunder'],['pierce','blunt'],['earth','wind'],['water','thunder'],['dark','light'],['light','dark'],['none','ice']],12:[['slash','blunt'],['pierce','slash'],['blunt','pierce'],['thunder','water'],['earth','wind'],['wind','earth'],['none','light'],['light','dark'],['dark','none']]};
// Repeated high-impact effects are intentional; prioritize #722's encounter themes. Other 20 statuses remain rollable under the existing registry.
const statusGroups={8:['petrify','silence','seal','freeze'],9:['burn','weaken','poison','toxic'],10:['fear','confusion','curse','doom'],11:['curse','doom','sleep','petrify'],12:['fear','confusion','weaken','doom']};
const elementGroups={8:['ice','earth','water','wind'],9:['fire','thunder','dark','light'],10:['slash','pierce','blunt','none'],11:['fire','ice','light','dark'],12:['slash','pierce','blunt','none']};
const statusNames=Object.fromEntries([...d.statusEffects].map(([id,v])=>[id,v.name]));
const elementNames=Object.fromEntries([...d.elements].map(([id,v])=>[id,v.name]));
const draft=[];
function add(star,id,name,slot,kind,weight,hands,base,fixed={},element=null,role='standard',template){
 const old=active(id);
 assert(!old?.unique, 'named collision '+id);
 if(old)assert(old.star===star&&old.slot===slot&&group(old)===kind,'classification collision '+id);
 assert(!draft.some(x=>x.id===id),'duplicate '+id);
 for(const [key,v] of Object.entries(fixed)){assert(d.affixV2.registry.get(key)?.supported,key);assert(Number.isFinite(v));}
 if(element) assert(d.elements.has(element),element);
 const speedRate=slot==='weapon'?(hands===2&&hand2Kinds.has(kind)?baseline(kind+'_2h_s7').spd:baseline(kind+'_t14').spd)??0:slot==='shield'?baseline(kind+'_t7').spd??0:0;
 draft.push({star,id,name,slot,category:cat({slot}),kind,weight,hands,base,fixed,element,speedRate,role,template:template??id,action:old?'reuse':'new',requiredLv:(star-1)*10,brandWeight:role==='standard'?1:.5});
}
const baseline=id=>{const r=introTrialRow(d,id);assert(r,'missing '+id);return r;};
function scaleBase(base,star,factor=1){const w=equipmentTier(d,star),p=equipmentTier(d,7);return Object.fromEntries(Object.entries(base).map(([k,v])=>[k,rounded(v*factor*(k==='weapon'?w.weaponBase/p.weaponBase:['spell','scytheSpell'].includes(k)?(3+1.8*w.spellLevelBase)/(3+1.8*p.spellLevelBase):k==='spd'?1+(star-7)*.10:w.armorBase/p.armorBase))]));}
for(let star=8;star<=12;star++){
 const t=star*2,pre=prefix[star];
 const boost=star>=11?1.15:1; // fixed percentage effects modest; no exponential scaling.
 for(const kind of Object.keys(weaponName)){
  const std=baseline(kind+'_t14'),stdId=kind+'_t'+t;
  const vals=scaleBase(std.base,star);
  add(star,stdId,pre+'の'+weaponName[kind],'weapon',kind,std.weight,std.hands,vals);
  if(hand2Kinds.has(kind)){
   const ref=baseline(kind+'_2h_s7'), id=kind+'_2h_s'+star;
   const fixed=kind==='staff'?{HEAL_POWER:rounded(10*boost),MND:8+star-7}:Object.fromEntries(Object.entries(ref.fixed).map(([k,v])=>[k,rounded(v*boost)]));
   add(star,id,pre+'の'+hand2Role[kind],'weapon',kind,ref.weight,2,scaleBase(ref.base,star,kind==='staff'?.95:1),fixed,null,'twoHand',stdId);
  }else{
   const [label,raw]=weaponRole[kind];
   const elem=kind==='scythe'?['ice','fire','dark','light','thunder'][star-8]:null;
   const fixed=Object.fromEntries(Object.entries(raw).map(([k,v])=>k==='TYPE_BONUS'?['TYPE_BONUS:'+v,rounded(14*boost)]:k==='ELEM_DMG'?['ELEM_DMG:'+elem,rounded(v*boost)]:[k,rounded(v*boost)]));
   add(star,kind+'_t'+(t-1),pre+'・'+label+'の'+weaponName[kind],'weapon',kind,std.weight,std.hands,scaleBase(std.base,star,.94),fixed,elem,'role',stdId);
  }
 }
 let k=0;
 for(const aw of ['heavy','medium','light'])for(const slot of ['head','body','arm']){
  const std=baseline(aw+'_'+slot+'_t14'), id=aw+'_'+slot+'_t'+t, kind=aw+':'+slot;
  add(star,id,pre+'の'+armorName[aw][slot],slot,kind,std.weight,null,scaleBase(std.base,star));
  const [label,key,value]=armorRoles[aw][slot];
  add(star,aw+'_'+slot+'_t'+(t-1),pre+'・'+label+'の'+armorName[aw][slot],slot,kind,std.weight,null,scaleBase(std.base,star,.94),{[key]:rounded(value*boost)},null,'role',id);
  const [good,bad]=affinityPairs[star][k++];const val=slot==='body'?32:22,weak=slot==='body'?26:20;
  add(star,'eq12_s'+star+'_'+aw+'_'+slot+'_affinity',pre+'・'+elementNames[good]+'護の'+armorName[aw][slot],slot,kind,std.weight,null,scaleBase(std.base,star),{['ELEM_RES:'+good]:val,['ELEM_RES:'+bad]:-weak},null,'affinity',id);
 }
 for(const kind of Object.keys(shieldName)){
  const std=baseline(kind+'_t7'),id=kind+'_t'+star;
  add(star,id,pre+'の'+shieldName[kind],'shield',kind,std.weight,null,scaleBase(std.base,star));
  const [name,key,value,weight,factor]=kind==='small_shield'?['回避','EVA',5,std.weight,.90]:kind==='shield'?['回生','HEAL_RECEIVED',10,std.weight,.94]:['城塞','PHYS_CUT',5,std.weight+1,1.08];
  add(star,'eq12_s'+star+'_'+kind+'_role',pre+'・'+name+'の'+shieldName[kind],'shield',kind,weight,null,scaleBase(std.base,star,factor),{[key]:rounded(value*boost)},null,'role',id);
 }
 const cloak=baseline('cloak_t14'), cid='cloak_t'+t; const cloth=scaleBase(cloak.base,star);
 // SPD is deliberately held below 5; avoid additive speed inflation on 8 slots.
 cloth.spd=Math.min(4,cloth.spd);
 add(star,cid,pre+'のマント','cloak','cloak',0,null,cloth);
 add(star,'cloak_t'+(t-1),pre+'・疾風の外套','cloak','cloak',0,null,{res:rounded(cloth.res*.87),spd:Math.max(1,cloth.spd-1)},{EVA:5},null,'role',cid);
 const [good,bad]=affinityPairs[star][6];
 add(star,'eq12_s'+star+'_cloak_affinity',pre+'・'+elementNames[good]+'護の外套','cloak','cloak',0,null,{res:rounded(cloth.res*.91),spd:Math.max(1,cloth.spd-1)},{['ELEM_RES:'+good]:18,['ELEM_RES:'+bad]:-14},null,'affinity',cid);
 const accRole={ring:['猛攻','NORMAL_DMG',8],bracelet:['精度','HIT',8],necklace:['魔泉','MP_SAVE',7],charm:['戦陣','PARTY_BUFF_POWER',8]};
 for(const kind of Object.keys(accName)){
  const id=kind+'_t'+t,v=accessoryBase[kind][star-8],prop=accStat[kind];
  add(star,id,pre+'の'+accName[kind],'accessory',kind,0,null,{[prop]:v});
  const [label,key,value]=accRole[kind];
  add(star,kind+'_t'+(t-1),pre+'・'+label+'の'+accName[kind],'accessory',kind,0,null,{[prop]:rounded(v*.85)},{[key]:rounded(value*boost)},null,'role',id);
  const index=Object.keys(accName).indexOf(kind), elem=elementGroups[star][index],status=statusGroups[star][index];
  add(star,'eq12_s'+star+'_'+kind+'_res_'+elem,pre+'・'+elementNames[elem]+'護の'+accName[kind],'accessory',kind,0,null,{[prop]:Math.floor(v*.75)},{['ELEM_RES:'+elem]:star>=11?28:24},null,'resistance',id);
  add(star,'eq12_s'+star+'_'+kind+'_res_'+status,pre+'・'+statusNames[status]+'除けの'+accName[kind],'accessory',kind,0,null,{[prop]:Math.floor(v*.75)},{['STATUS_RES:'+status]:star>=11?40:35},null,'resistance',id);
 }
}
assert.equal(draft.length,420);
assert.equal(new Set(draft.map(x=>x.id)).size,draft.length);
const draftCounts=[];
for(let star=8;star<=12;star++)draftCounts.push({star,...Object.fromEntries(cats.map(c=>[c,draft.filter(r=>r.star===star&&r.category===c).length]))});
const adopt=new Set(draft.map(x=>x.id));for(const r of audit)if(adopt.has(r.id))r.classification='候補再利用（未公開）';
await csv('current-common.csv',current);
await csv('master-audit.csv',audit);
await csv('future-common.csv',draft);
await json('future-common.json',{status:'design-only',accessoryBase,accessoryStep,virtualReference:13,rows:draft});
await json('counts.json',{master:d.equipment.size,allPublicCohort:d.introEquipmentTrial.rows.size,currentCounts,draftCounts,existingIds:draft.filter(x=>x.action==='reuse').length,newIds:draft.filter(x=>x.action==='new').length});
console.log('audit',audit.length,'public common',current.length,'draft',draft.length,'existing',draft.filter(x=>x.action==='reuse').length);
// In-memory fixture: do not change any live files or publish flags.
const test={...d,equipment:new Map(d.equipment),individualEquipment:{...d.individualEquipment,definitions:new Map(d.individualEquipment.definitions)},armorEquipment:{...d.armorEquipment,definitions:new Map(d.armorEquipment.definitions)},introEquipmentTrial:{...d.introEquipmentTrial,rows:new Map(d.introEquipmentTrial.rows),maxStar:12},dropRefreshLineupAdditions:new Set(d.dropRefreshLineupAdditions),dropRefreshLineupAdditionStars:new Set([...d.dropRefreshLineupAdditionStars,8,9,10,11,12]),balance:structuredClone(d.balance)};
for(const [kind,vals] of Object.entries(accessoryBase)){test.balance.accessory_enhancement[kind].base.push(...vals.slice(0,5));test.balance.accessory_enhancement[kind].step.push(...accessoryStep[kind]);}
const recById=new Map(draft.map(r=>[r.id,r]));
for(const r of draft){
 const orig=active(r.id)??active(r.template);
 const {recipeId,uniquePool,affixV2Unavailable,starterIssued,dropBaseMultiplier,...defBase}=orig??{};
 const kind=r.category==='armor'?null:r.kind;
 const def={...defBase,id:r.id,name:r.name,star:r.star,slot:r.slot,kind,armorWeight:r.category==='armor'?r.kind.split(':')[0]:null,source:'ドロップ',unique:false,recipeId:undefined,individualHands:r.hands,addedElement:r.element,intrinsicEffects:r.fixed,excludedCommonIds:[...Object.keys(r.fixed),...(r.element?['ELEMENT:'+r.element]:[])],...(r.category==='armor'||['cloak','accessory'].includes(r.category)?{armorStatus:'public',armorClassification:'generic',armorBaseStatsV1:Object.fromEntries(Object.entries(r.base).map(([k,v])=>[k.toUpperCase(),v]))}:{individualStatus:'public',individualDrop:true})};
 test.equipment.set(r.id,def);
 const dest=def.armorStatus?test.armorEquipment.definitions:test.individualEquipment.definitions;
 dest.set(r.id,def);
 if(r.brandWeight===.5)test.dropRefreshLineupAdditions.add(r.id);
 
 test.introEquipmentTrial.rows.set(r.id,{star:r.star,name:r.name,weight:r.weight,hands:r.hands,base:r.base,fixed:r.fixed,addedElement:r.element,decor:['cloak','accessory'].includes(r.category),spd:r.speedRate});
}
const fixtureGear=(r,rarity=0,enh=0)=>({...makeGear({},r.id,{enh,rarity:rarities[rarity],effectSchema:AFFIX_V2,armorRulesGeneration:['armor','cloak','accessory'].includes(r.category)?1:undefined}),dropRefresh:true,dropRarityGeneration:1,dropRarityFill:rule.gapFill[rarity],dropRarityEnhance:rule.enhanceGapPerLevel,introEquipmentTrial:1});
const member={job:'warrior',lv:120,equipmentWeightGeneration:1,equipmentRulesGeneration:1,equip:{}};
function projected(r,rarity,enh){
 const star=r.star, t=equipmentTier(test,star),a=equipmentTier(test,star-1),n=equipmentTier(test,star+1);
 const ref=key=>star===12?n[key]+(t[key]-a[key]):n[key];
 const ratio=(from,to)=>Math.max(0,to-from)/from;
 const fill=rule.gapFill[rarity]+enh*rule.enhanceGapPerLevel;
 const spell=x=>3+1.8*x;
 return Object.fromEntries(Object.entries(r.base).map(([key,value])=>{
  let change;
  if(key==='weapon')change=ratio(t.weaponBase,ref('weaponBase'));
  else if(['spell','scytheSpell'].includes(key))change=ratio(spell(t.spellLevelBase),spell(ref('spellLevelBase')));
  else if(r.category==='accessory')change=ratio(accessoryBase[r.kind][star-8],accessoryBase[r.kind][star-7]);
  else if(r.category==='armor'){const std=s=>draft.find(x=>x.star===s&&x.kind===r.kind&&x.role==='standard').base[key];const from=std(star),to=star===12?from+(from-std(star-1)):std(star+1);change=from>0?ratio(from,to):0;}
  else change=ratio(t.armorBase,ref('armorBase'));
  const v=value*(1+fill*change);return [key,Math.ceil(v-Number.EPSILON*Math.abs(v)*4)];
 }));
}
let engineCases=0,virtualCases=0,ceilingFlat=0,capDiffs=0,rollChecks=0,availableFamiliesMin=999;
const powerRows=[];
const rngFor=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
const rng=rngFor(20261219);
for(const r of draft){
 const def=gearDef(test,fixtureGear(r));
 assert.equal(equipmentRequiredLevel(def,test),r.requiredLv);
 assert.deepEqual(def.intrinsicEffects,r.fixed);
 assert.equal(def.introEquipmentDefinition.weight,r.weight);
 const fam=new Set(commonAffixV2Candidates(test,def).map(x=>x.family)).size;
 assert(fam>=6, r.id+' affix shortage');availableFamiliesMin=Math.min(availableFamiliesMin,fam);
 // Long-run quality and +10 are evaluated separately, not short-circuited with nominal level.
 let prev=null;
 for(let q=0;q<7;q++) for(const enh of [0,3,5,10]){
  const g=fixtureGear(r,q,enh),p=equipmentPerformance(test,member,g,DEX_COMBAT,{includeAptitude:false}).base;
  const target=projected(r,q,enh);
  const fixable=r.star===12;
  if(!fixable){assert.deepEqual(p,target,r.id+' '+q+' +'+enh);engineCases++}
  else {virtualCases++;if(JSON.stringify(p)!==JSON.stringify(target))capDiffs++;}
  if(q===0&&enh===0)assert.deepEqual(p,r.base,'common '+r.id);
  if(q===6&&enh===10&&fixable&&JSON.stringify(p)===JSON.stringify(r.base))ceilingFlat++;
  if(q===6&&enh===10)for(const key of Object.keys(r.base))assert(target[key]>=r.base[key]);
  const rolled=rollAffixV2(test,def,'common',rng,{craftSlots:q,mul:1,captureQuality:true,source:'drop'});
  assert.equal(Object.keys(rolled.affixes).length,q);assert(!Object.keys(rolled.affixes).some(k=>Object.hasOwn(r.fixed,k)));rollChecks++;
  if(q===0&&enh===0||q===6&&enh===10||q===4&&enh===5)powerRows.push({star:r.star,id:r.id,quality:rarities[q],enh,actual:p,projected:target});
 }
}
const poolChecks=[],waitRows=[];
for(let star=8;star<=12;star++){
 const pool=dropRefreshPool(test,star);
 assert.equal(pool.reduce((n,g)=>n+g.defs.length,0),84);
 for(const c of cats)assert(Math.abs(pool.filter(g=>g.category===c).reduce((a,b)=>a+b.weight,0)-d.balance.loot_refresh.categoryWeights[c])<1e-8);
 const totals={};let drops=0;const rng=rngFor(20261219+star), game={};
 for(let i=0;i<10000;i++){
  const items=rollOrdinaryBattleGear(test,game,star,rng,undefined,{lineupGeneration:2,introEquipmentTrial:true,cloakAccessoryTrial:true,onHitGeneration:1,mndGeneration:1});
  for(const gear of items){const r=recById.get(gear.id);assert(r?.star===star);assert.equal(gear.introEquipmentTrial,1);const def=gearDef(test,gear);assert.equal(def.introEquipmentDefinition.star,star);assert(!Object.keys(gear.affixes).some(k=>Object.hasOwn(r.fixed,k)));totals[r.category]=(totals[r.category]??0)+1;drops++}
 }
 assert(Math.abs(drops/10000-3)<.025);
 for(const c of cats)assert(Math.abs(totals[c]/drops-d.balance.loot_refresh.categoryWeights[c]/100)<.012);
 poolChecks.push({star,battles:10000,drops,mean:drops/10000,categoryTotals:totals});
 const targeted=[['standard_sword','weapon','sword','standard'],['twohand_axe','weapon','axe','twoHand'],['heavy_body','armor','heavy:body','standard'],['large_shield','shield','great_shield','standard'],['resistance_ring','accessory','ring','resistance'],['cloak','cloak','cloak','standard']];
 for(const [label,category,kind,role] of targeted){
  const leaf=pool.find(r=>r.category===category&&r.kind===kind);
  const item=leaf.defs.find(x=>recById.get(x.id).role===role);
  const brand=dropRefreshBrandWeight(test,item,2),brandTotal=leaf.defs.reduce((n,x)=>n+dropRefreshBrandWeight(test,x,2),0);
  const r=recById.get(item.id);const incenseKind=category==='armor'?kind.split(':')[0]:['shield','cloak'].includes(category)?null:kind;
  const mul=category==='armor'?5:category==='shield'||category==='cloak'?5:10;
  const condition={dropIncense:{star,category,kind:incenseKind,multiplier:mul}};
  for(const [mode,w] of [['none',()=>1],['incense',g=>dropIncenseWeight(condition,star,g.category,g.kind)]]){
   const p=leaf.weight*w(leaf)/pool.reduce((n,g)=>n+g.weight*w(g),0)*brand/brandTotal;
   // K = 2/3/4 with weights .25/.5/.25. Retention is scenario, not independent runtime wipe simulation.
   for(const retained of [.4,.7,1]){
    const success=1-(.25*(1-p*retained)**2+.5*(1-p*retained)**3+.25*(1-p*retained)**4);
    waitRows.push({star,label,item:item.id,mode,retained,pPerItem:p,pPerBattle:success,meanFirstBattle:1/success,p90Battle:Math.ceil(Math.log(.1)/Math.log(1-success)),expectedBattlesSixCopies:6/(3*p*retained)});
   }
  }
 }
}
const jobs=[];
for(const job of test.jobs)for(let star=8;star<=12;star++){
 const cap=test.balance.equipment_weight.caps[job.id];
 const weapons=draft.filter(r=>r.star===star&&r.category==='weapon'&&r.role==='standard'&&[job.startWeapon,...job.sWeapons,...job.aWeapons].includes(r.kind));
 assert(weapons.length,job.id);
 let best=null;
 for(const w of weapons)for(const armor of ['heavy','medium','light']){
  const selected=[w,...draft.filter(r=>r.star===star&&r.role==='standard'&&r.category==='armor'&&r.kind.startsWith(armor+':')),draft.find(r=>r.star===star&&r.role==='standard'&&r.category==='cloak'),...['ring','charm'].map(kind=>draft.find(r=>r.star===star&&r.role==='standard'&&r.kind===kind))];
  if(w.hands===1){const sh=draft.find(r=>r.star===star&&r.kind==='small_shield'&&r.role==='standard');if(selected.reduce((sum,r)=>sum+r.weight,0)+sh.weight<=cap)selected.push(sh);}
  const equip=Object.fromEntries(selected.map((r,i)=>[String(i),fixtureGear(r)]));
  const result=equipmentWeight(test,{job:job.id,equipmentWeightGeneration:1},equip);
  if(result.ok&&(!best||selected.length>best.slots||selected.length===best.slots&&result.total>best.total))best={weapon:w.kind,armor,slots:selected.length,total:result.total,cap};
 }
 assert(best,job.id+' cannot equip standard preferred weapon and full armor');jobs.push({job:job.id,star,...best});
}
const powerMetrics=[];
const metrics=['sword','greatsword','gun','tome','staff','heavy:body','medium:body','light:body','great_shield','ring','necklace','charm','cloak'];
for(const kind of metrics){
 const series=draft.filter(r=>r.role==='standard'&&r.kind===kind).sort((a,b)=>a.star-b.star);
 assert.equal(series.length,5);
 for(const r of series){const end=projected(r,6,10),up2=series.find(x=>x.star===r.star+2);
  const primary=r.category==='weapon'?r.base.spell?'spell':'weapon':r.category==='armor'?r.kind.startsWith('light')?'res':'def':r.category==='shield'?'def':r.category==='cloak'?'res':accStat[r.kind];
  powerMetrics.push({kind,star:r.star,primary,common:r.base[primary],origin10:end[primary],twoStarsAbove:up2?.base[primary]??null,exceedsTwoAbove:up2?end[primary]>=up2.base[primary]:null});
 }
}
await csv('performance-samples.csv',powerRows);
await csv('farming-scenarios.csv',waitRows);
await csv('job-weight-check.csv',jobs);
await csv('growth-check.csv',powerMetrics);
await json('validation.json',{engineCases,virtualCases,capDiffs,ceilingFlat,rollChecks,availableFamiliesMin,poolChecks,jobWeightChecks:jobs.length,overlapChecks:powerMetrics.filter(x=>x.twoStarsAbove!==null).length,overlapViolations:powerMetrics.filter(x=>x.exceedsTwoAbove),notes:['★12 projected values are analytical, a virtual ceiling reference does not yet exist in production','Coverage checks use an in-memory fixture registering future draft rows, not a merged or browser-released build','No MAP6–20 enemies are implemented; no actual combat win-rate or wipe-return claims']});
console.log('verification',engineCases,virtualCases,rollChecks,jobs.length,poolChecks.map(x=>x.drops),'overlap',powerMetrics.filter(x=>x.exceedsTwoAbove));
// Explicit guard: adding a public next-star armor cohort can alter prior rarity gaps.
const boundary=[];
for(const r of current.filter(x=>x.star===7)){
 for(const [q,enh] of [[0,0],[4,5],[6,10]]){
  const g=fixtureGear(r,q,enh);
  const old=equipmentPerformance(d,member,g,DEX_COMBAT,{includeAptitude:false}).base;
  const withFuture=equipmentPerformance(test,member,g,DEX_COMBAT,{includeAptitude:false}).base;
  boundary.push({id:r.id,quality:rarities[q],enh,old,withFuture,changed:JSON.stringify(old)!==JSON.stringify(withFuture)});
 }
}
await csv('star7-boundary.csv',boundary);
const coverage=[];
for(const r of draft.filter(x=>x.role==='standard'&&x.star<=10)){
 const high=draft.find(x=>x.role==='standard'&&x.star===r.star+2&&x.kind===r.kind&&x.category===r.category);
 assert(high);
 const highPower=projected(r,6,10);
 for(const stat of Object.keys(r.base).filter(k=>r.base[k]>0))coverage.push({id:r.id,star:r.star,stat,origin10:highPower[stat],twoStarsAbove:high.base[stat],comparison:Math.sign(highPower[stat]-high.base[stat])});
}
await csv('all-standard-overlap.csv',coverage);
const ties=coverage.filter(x=>x.comparison===0),higher=coverage.filter(x=>x.comparison>0);
console.log('boundary differences',boundary.filter(x=>x.changed).length,'/',boundary.length,'overlap stats',coverage.length,'tie',ties.length,'higher',higher.length);
await json('boundary-summary.json',{checks:boundary.length,changed:boundary.filter(x=>x.changed).length,allStandardStatComparisons:coverage.length,ties:ties.length,higher:higher.length,higherExamples:higher.slice(0,25)});

await csv('current-map-common-drop-plan.csv',d.worldRoutes.nodes.map(n=>({map:parseInt(n.id.match(/^map(\d+)_/)?.[1]??'0'),id:n.id,name:n.name,star:n.rank,battles:n.battles,normalBattles:n.battles-Object.keys(n.fixedBattles??{}).length,fixedBattles:Object.keys(n.fixedBattles??{}).length,pool:'common_s'+n.rank,policy:'unchanged; live shared pool'})));
