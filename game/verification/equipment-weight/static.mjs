import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canEquip,computeStats,equipmentAttackPreview,gearDef,makeGear,SLOTS} from '../../js/character.js';
import {armorDefinitionActive} from '../../js/individual-equipment.js';
import {weaponHands} from '../../js/dual-wield.js';
import {aptitudeNeutral,performanceTrial,weight,loadWeight,caps} from './policy.mjs';

const data=await loadLiveData(), neutral=aptitudeNeutral(data), tuned=performanceTrial(neutral);
const noHeavyPenalty=performanceTrial(neutral,{heavyRate:0});
const reducedGreatsword=performanceTrial(neutral,{greatswordFactor:.85});
assert.equal(data.weaponTypes.size,16);
assert.equal(data.jobs.length,50);
assert.deepEqual(Object.keys(caps).sort(),data.jobs.map(j=>j.id).sort());
const dir=new URL('.',import.meta.url);
const write=(file,s)=>writeFileSync(new URL(file,dir),s);
const csv=(rows)=>rows.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
const tiers=new Map(Array.from({length:7},(_,i)=>[i+1,dropRefreshPool(data,i+1).flatMap(x=>x.defs)]));
const pools=new Set([...tiers.values()].flat().map(d=>d.id));
const game=createNewGame(data,defaultPartySpecs(data));
const byId=new Map([...data.equipment,...data.individualEquipment.definitions,...data.armorEquipment.definitions,
  ...[...tiers.values()].flat().map(d=>[d.id,d])]);
const baseRows=[...byId.values()].sort((a,b)=>a.star-b.star||a.id.localeCompare(b.id));
const bySlot={};
for(const d of baseRows){
  assert(Number.isInteger(weight(d))&&weight(d)>=0,d.id);
  bySlot[d.slot]=(bySlot[d.slot]??0)+1;
}
write('equipment.csv',csv([['id','name','star','slot','category','hands_current','weight','common_drop_pool','master_status','source'],
 ...baseRows.map(d=>[d.id,d.name,d.star,d.slot,d.kind??d.armorWeight,weaponHands(data,d,game.equipmentRulesGeneration),weight(d),+pools.has(d.id),d.armorStatus??d.individualStatus,d.source])]));
const baseJobs=data.jobs.filter(j=>j.tier==='base').map(j=>j.id);
const starters=baseJobs.map(job=>{
  const member=createNewGame(data,defaultPartySpecs(data).map(x=>({...x,job}))).party[0];
  const total=loadWeight(data,member.equip);
  assert(total<=caps[job],job);
  return {job,total,cap:caps[job],gear:Object.values(member.equip).filter(Boolean).map(g=>g.id)};
});

const rarities={uncommon:1,legendary:4};
const rules=data.balance.loot_refresh.rarityFirst;
function fixtureGear(def,rarity,enh) {
  if(!def)return null;
  const gear=makeGear(game,def.id,{rarity,enh,armorRulesGeneration:def.armorStatus&&armorDefinitionActive(data)?1:0});
  Object.assign(gear,{dropRefresh:true,dropRarityGeneration:1,dropRarityFill:rules.gapFill[rarities[rarity]],
    dropRarityEnhance:rules.enhanceGapPerLevel,dropRarityStarOneBase:rules.starOneWeaponBase});
  const fixed=data.dropRefreshFixedIdentity?.get(def.id);
  if(fixed)gear.craftFixedEffects={...fixed};
  if(def.dropBaseMultiplier!=null)gear.dropBaseMultiplier=def.dropBaseMultiplier;
  return gear;
}
const formats=[
  ['LLL','light','light','light'],['MMM','medium','medium','medium'],['HHH','heavy','heavy','heavy'],
  ['LHL','light','heavy','light'],['MLM','medium','light','medium'],['HMH','heavy','medium','heavy'],
];
function getFixtures(star,enh,rarity) {
  const defs=tiers.get(star);
  const pick=pred=>fixtureGear(defs.find(pred),rarity,enh);
  const mains=new Map();
  for (const kind of data.weaponTypes.keys()) for(const hand of [1,2]) {
    const g=pick(d=>d.slot==='weapon'&&d.kind===kind&&weaponHands(data,d,game.equipmentRulesGeneration)===hand);
    if(g)mains.set(kind+':'+hand,g);
  }
  const shieldIds=['small_shield','shield','great_shield'];
  return {mains,armor:formats.map(([name,...kinds])=>[name,Object.fromEntries(['head','body','arm'].map((slot,i)=>[slot,pick(d=>d.slot===slot&&d.armorWeight===kinds[i])]))]),
    shields:new Map(shieldIds.map(k=>[k,pick(d=>d.slot==='shield'&&d.kind===k)])),
    cloak:pick(d=>d.slot==='cloak'),accessory1:pick(d=>d.slot==='accessory'&&d.kind==='ring'),accessory2:pick(d=>d.slot==='accessory'&&d.kind==='necklace')};
}
const optics=(d,m)=>{
  const s=computeStats(d,m),x=equipmentAttackPreview(d,m,s);
  return [x.normal+x.subNormal,x.spell,x.heal,s.def,s.res,s.hp,s.spd,s.evasion,s.mp].map(n=>Math.round(n*1000)/1000);
};
const scenarios=[];
const starter=game.party[0];
const mk=(j,star,equip,dual=false)=>{
  const skill=dual&&[...data.skills.values()].find(s=>s.kind==='passive'&&s.effect?.dual_wield_types?.includes('dagger')&&s.effect?.dual_wield_types?.includes('sword')&&s.effect?.dual_wield_types?.includes('gun'));
  if(dual)assert(skill,'dual-wield mastery missing');
  const learned=skill?[skill.id]:[];
  return {...starter,job:j.id,lv:[6,10,15,20,25,30,40][star-1],learned,common:[],loadout:{actions:[],passives:learned},equip};
};
const isAllowed=(d,m)=>SLOTS.every(k=>!m.equip[k]||canEquip(d,m,k,m.equip[k]).ok);
const mainType=(j,f)=>[...f.mains].find(([k])=>k.startsWith(j.startWeapon+':'))?.[1];
const getCases=(j,star,f)=>{
  const main=mainType(j,f);
  assert(main,'native weapon missing '+j.id);
  const extras={cloak:f.cloak,accessory1:f.accessory1,accessory2:f.accessory2};
  const add=(tag,weapon,armor,offhand,dual=false)=>{
    if(!weapon)return;
    const arm=f.armor.find(([name])=>name===armor)[1];
    const sub=weaponHands(data,gearDef(data,weapon),starter.equipmentRulesGeneration)===1
      ?offhand:null;
    assert(!dual||sub,tag);
    scenarios.push({j,star,tag,m:mk(j,star,{...extras,...arm,weapon,offhand:sub},dual)});
  };
  const ownArmor=({light:'LLL',medium:'MMM',heavy:'HHH'})[j.startArmorWeight]??'MMM';
  add('native',main,ownArmor,null);
  for(const [key,weapon] of f.mains) add('weapon:'+key,weapon,'LLL',null);
  for(const [format] of f.armor) add('armor:'+format,main,format,null);
  const hand1=[...f.mains].find(([k])=>k===j.startWeapon+':1')?.[1]??f.mains.get('sword:1');
  for(const [id,shield] of f.shields) add('shield:'+id,hand1,'MMM',shield);
  add('heavy+large',hand1,'HHH',f.shields.get('great_shield'));
  add('mage-hybrid-heavypiece',f.mains.get('staff:1'),'LHL',f.shields.get('small_shield'));
  add('fast-knight',f.mains.get('dagger:1'),'LLL',null);
  add('two-daggers',f.mains.get('dagger:1'),'MMM',f.mains.get('dagger:1')?{...f.mains.get('dagger:1'),uid:game.nextUid++}:null,true);
  add('two-guns',f.mains.get('gun:1'),'LLL',f.mains.get('gun:1')?{...f.mains.get('gun:1'),uid:game.nextUid++}:null,true);
  add('sword-then-dagger',f.mains.get('sword:1'),'MMM',f.mains.get('dagger:1'),true);
};
const full=process.argv.includes('--full');
const all=[];
for(let star=1;star<=7;star++){
  // Every job × star × enhancement × rarity. Exact drops and enforced rank
  // availability belong to the encounter runner, not arbitrary stress kits.
  for(const enh of [0,5,10])for(const rarity of ['uncommon','legendary']){
    const f=getFixtures(star,enh,rarity);
    for(const j of data.jobs)getCases(j,star,f);
    for(const {j,tag,m} of scenarios.splice(0)){
      const base=isAllowed(data,m), allFit=isAllowed(neutral,m);
      assert(allFit,'Bad test layout '+j.id+' '+tag+': '+JSON.stringify(SLOTS.filter(k=>m.equip[k]).map(k=>[k,m.equip[k].id,canEquip(neutral,m,k,m.equip[k])])));
      const w=loadWeight(data,m.equip);
      const c=w<=caps[j.id];
      // A-C are paired on exactly the same layout. We never treat an illegal
      // layout's stats as a legal baseline and never alter runtime files.
      const A=base?optics(data,m):null,B=optics(neutral,m);
      const D=c?optics(tuned,m):null;
      const spd0=c&&tag==='armor:HHH'?optics(noHeavyPenalty,m)[6]:null;
      const gs85=c&&star===7&&enh===10&&rarity==='legendary'&&tag==='weapon:greatsword:2'
        ?optics(reducedGreatsword,m)[0]:null;
      all.push({job:j.id,star,enh,rarity,tag,w,cap:caps[j.id],A,B,C:c?B:null,D,spd0,gs85});
    }
  }
}
const scenariosCount=all.length, summarize=rows=>({
  layouts:rows.length,A:rows.filter(x=>x.A).length,B:rows.length,C:rows.filter(x=>x.C).length,
  byStar:Object.fromEntries([...new Set(rows.map(x=>x.star))].map(s=>[s,rows.filter(x=>x.star===s).length])),
});
const rowsForCap=(cap,jobs)=>[...new Set(jobs)].map(j=>{
  const rows=all.filter(r=>r.job===j&&r.star===3&&r.enh===5&&r.rarity==='uncommon');
  return [j,rows.filter(x=>x.w<=cap(j)).length,rows.filter(x=>x.w<=caps[j]).length];
});
const core=all.filter(r=>r.star===3&&r.enh===5&&r.rarity==='uncommon');
const adversarial=core.filter(r=>['knight','warrior','hunter','thief','monk','black_mage','white_mage','spellblade','gunner'].includes(r.job)
  && ['native','armor:LLL','armor:MMM','armor:HHH','heavy+large','mage-hybrid-heavypiece','fast-knight','two-daggers','two-guns','sword-then-dagger','weapon:gun:1','weapon:greatsword:2','weapon:sword:1','weapon:tome:2','weapon:staff:1'].includes(r.tag));
const peak=Object.fromEntries([1,3,5,7].map(star=>[star,all.filter(r=>r.star===star&&r.rarity==='legendary'&&r.enh===10&&r.tag.startsWith('weapon:')&&r.C).reduce((acc,r)=>{
  const old=acc[r.job]; if(!old||r.C[0]>old.C[0])acc[r.job]=r;
  return acc;
}, {})]));
const dominance=Object.fromEntries(Object.entries(peak).map(([s,p])=>[s,Object.values(p).reduce((acc,r)=>{acc[r.tag]=(acc[r.tag]??0)+1;return acc;},{})]));
// All 27 head/body/arm family combinations, shown as budget counts, not battle outcomes
const burdenCounts=(cap,handWeight)=>{
  const vals=Object.values({light:{head:1,body:2,arm:1},medium:{head:2,body:4,arm:2},heavy:{head:4,body:7,arm:4}});
  return vals.flatMap(h=>vals.flatMap(b=>vals.map(a=>h.head+b.body+a.arm+handWeight))).filter(w=>w<=cap).length;
};
const boundaries=[[12,3,'魔導書'],[15,8,'片手杖＋大盾'],[18,2,'拳'],[16,2,'拳'],
  [25,10,'片手槍＋大盾'],[24,10,'片手槍＋大盾'],[18,10,'銃二刀流'],[17,10,'銃二刀流']]
  .map(([cap,handWeight,loadout])=>({loadout,cap,handWeight,armorLayouts:burdenCounts(cap,handWeight)}));
const gsAfter=all.filter(r=>r.star===7&&r.rarity==='legendary'&&r.enh===10&&r.tag.startsWith('weapon:')&&r.D).reduce((acc,r)=>{
  const old=acc[r.job], power=r.gs85??r.D[0];
  if(!old||power>old.power)acc[r.job]={tag:r.tag,power};
  return acc;
},{});
const greatswordSensitivity=Object.values(gsAfter).reduce((a,r)=>{a[r.tag]=(a[r.tag]??0)+1;return a},{});
const deltaCaps={bard:13,black_mage:11,white_mage:16,monk:16,hunter:17,knight:24,gunner:17,demon_lord:17};
const specialPairs=all.filter(r=>['black_mage','white_mage'].includes(r.job)&&r.tag.startsWith('weapon:staff:')&&r.rarity==='uncommon'&&r.enh===0)
  .map(({job,star,tag,A,B,D})=>({job,star,tag,A:A?.[2],B:B[2],D:D?.[2]}));
const alternatives=rowsForCap(j=>deltaCaps[j]??caps[j],Object.keys(deltaCaps));
const output={basis:'1cf5dc6217bbdfb1a0d527a6de89daf8b6ff77ad',coverage:{equipment:baseRows.length,bySlot,publicCommon:pools.size,
  tiers:[...new Set(baseRows.map(d=>d.star))].sort((a,b)=>a-b),jobs:data.jobs.length,weaponTypes:data.weaponTypes.size,
  scenarios:scenariosCount},starters,metrics:['neutral raw normal+offhand','spell base','heal base with passive/affix','DEF','RES','HP','SPD','evasion','MP'],
  all:summarize(all),byJob:Object.fromEntries(data.jobs.map(j=>[j.id,summarize(all.filter(r=>r.job===j.id))])),
  core:summarize(core),alternatives,boundaries,adversarial,dominance,greatswordSensitivity,specialPairs};
write('static-results.json',JSON.stringify(output,null,2)+'\n');
if(full) write('static-all.csv',csv([['job','star','enh','rarity','build','weight','cap',...['A','B','C','D'].flatMap(c=>output.metrics.map(m=>c+':'+m))],
  ...all.map(r=>[r.job,r.star,r.enh,r.rarity,r.tag,r.w,r.cap,...['A','B','C','D'].flatMap(k=>r[k]??Array(output.metrics.length).fill(''))])]));
console.log(JSON.stringify({coverage:output.coverage,all:output.all,core:output.core,dominance,greatswordSensitivity,boundaries,alternatives,starters},null,2));
