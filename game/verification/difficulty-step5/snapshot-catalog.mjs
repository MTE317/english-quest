import assert from 'node:assert/strict';
import { baseStat, computeStats, gearDef } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { availableJobs, changeJobAndRecommend, equipBlock, equipSkill, jobChangeFee, jobSkills, learnBlock, learnSkill, unequipSkill } from '../../js/growth.js';
import { availableStones, ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js';
import { rerollBlockReason, enchantCost } from '../../js/enchantment-roll.js';
import { availableAlchemyRecipes, canBrew, brew, enhance, enhanceQuote, reroll } from '../legacy-adventure-v3/workshop.js';
import { defaultPartySpecs } from '../../js/game-state.js';

const compositions={
 physical:['warrior','knight','white_mage','thief','hunter','monk'],
 magic:['black_mage','black_mage','white_mage','knight','white_mage','hunter'],
 defense:['knight','knight','white_mage','white_mage','warrior','black_mage'],
 control:['thief','thief','hunter','black_mage','white_mage','knight'],
};
export function compositionSpecs(data,name='balanced') {
 const defaults=defaultPartySpecs(data);
 if(name==='balanced')return defaults;
 assert.equal(compositions[name]?.length,6);
 const jobs=new Set(data.jobs.filter(j=>j.tier==='base').map(j=>j.id));
 return defaults.map((p,i)=>{
  const job=compositions[name][i];
  assert(jobs.has(job),'cannot start in non-base job: '+job);
  return {...p,job};
 });
}
const valuable = new Set(['legendary','artifact','origin']);
const usefulCore = new Set(['weapon','offhand','head','body','arm','arms','hands']);
const statNames=['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
const sum = a=>a.reduce((s,n)=>s+n,0);
function currentCore(data,g,star,exclude) {
 return g.party.flatMap((m,i)=>Object.entries(m.equip??{}).filter(([slot,item])=>item&&usefulCore.has(slot)&&!exclude.has(item.uid)&&gearDef(data,item).star===star).map(([slot,item])=>({member:i,slot,uid:item.uid,rarity:item.rarity,enh:item.enh??0,id:item.id})));
}
export function packParty(data,g) {
 return g.party.map(m=>{
  const stats=computeStats(data,m);
  const slots=Object.fromEntries(Object.entries(m.equip??{}).flatMap(([slot,item])=>{
   if(!item)return [];
   const def=gearDef(data,item);
   return [[slot,{id:item.id,name:def.name,star:def.star,quality:item.rarity,enh:item.enh??0,
    uid:item.uid,affixes:item.affixes??{},fixed:def.intrinsicEffects??def.fixedAffixes??{},equipment:item}]];
  }));
  const skills=(m.learned??[]).map(id=>{
   const def=data.skills.get(id);
   return [id,{levels:m.skillLevels?.[id]??1,job:def?.job??def?.jobId??null,
    inherited:Boolean((def?.job??def?.jobId)&&(def.job??def.jobId)!==m.job)}];
  });
  return {job:m.job,lv:m.lv,base:Object.fromEntries(statNames.filter(key=>Object.hasOwn(stats,key)).map(key=>[key,baseStat(data,m,key)])),
   stats,weight:equipmentWeight(data,m),hp:m.hp,mp:m.mp,skills:Object.fromEntries(skills),loadout:m.loadout,equip:slots};
 });
}
export function detectCandidate({star,stage,core,skillUpgrades,support,prepared,rerolls,inherited,skillSlots,priorEnhanced=false}) {
 assert(Number.isInteger(star)&&star>=1&&star<=7);
 if(stage==='S1')return core.some(r=>['weapon','offhand','body','head'].includes(r.slot));
 const sane=core.length>=2&&new Set(core.map(r=>r.member)).size>=2&&
   (core.some(r=>r.enh>0)||priorEnhanced)&&skillUpgrades>=2&&skillSlots>=4&&support;
 if(stage==='S2')return sane;
 if(stage==='S3')return sane&&prepared.length>0;
 if(stage==='S4')return sane&&prepared.length>0&&core.filter(r=>valuable.has(r.rarity)).length>=2&&
   core.some(r=>r.enh>=5)&&rerolls>=2&&inherited>=2;
 throw Error(stage);
}
export function createSnapshotCollector(data, initial, profile, campaignSeed, env) {
 const rows=new Map(), captured=[], winsByStar={}, composition=env.EQ5_COMPOSITION??'balanced',
  diary=env.EQ5_POLICY==='diary', policy=env.EQ5_POLICY??'main';
 const earned=initial.party.map(()=>0), spent=initial.party.map(()=>0), starting=initial.party.map(m=>m.ap);
 let rerolls=0, townVisits=0, lastSite='map1_grassland';
 const prep=env.EQ5_PREP==='1', deepPrep=prep&&env.EQ5_DEEP_PREP==='1', spentPreparation=[], detours={};
 const donorsTried=new Set();
 const focus=Number(env.EQ5_FOCUS_STAR)||null;
 assert(focus==null||(deepPrep&&Number.isInteger(focus)&&focus>=1&&focus<=7),'EQ5_FOCUS_STAR requires deep prep, star 1–7');
 const initialUids=new Set(initial.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(i=>i.uid)));
 function emit(s, stage, siteId, g, r, a, qualifiers={}) {
   const pending={gold:r?.earned?.gold??0, gear:r?.backpack?.gear?.length??0, materials:{...r?.backpack?.materials}};
  const game=JSON.parse(JSON.stringify(g));
  // Mid-expedition entry rewards are not spendable in a new departure: remove
  // only the tracked unbanked G from the replay shadow; preserve the raw save.
  const wallet = Math.max(0,g.gold-pending.gold);
  assert.equal(g.party.length,6);
  for(const [i,m] of g.party.entries())assert.equal(starting[i]+earned[i]-spent[i],m.ap,'AP snapshot reconciliation');
  const snap={star:s.star,stage,profile,partySeed:campaignSeed,composition,diary,siteId,
   seedIndex:(Math.imul(campaignSeed,0xe8b2f51)>>>0),
   game, metrics:{battles:a.battles,questions:a.asked,trips:a.trips,apEarned:[...earned],apSpent:[...spent],apRemaining:g.party.map(m=>m.ap),apStarting:[...starting]},
   members:packParty(data,game),goldSpendable:wallet,
   source:{policy,prep,deepPrep,focus,kind:stage==='S0'?'first-actual-entry':prep?'supplemental-town':'natural-town',siteId,season:r?.worldSeason??null,
    arrivalBattle:stage==='S0'?a.battles+1:null, trainingDetours:{...detours}, prepPayments:structuredClone(spentPreparation),
    arrivalClass:s.arrivalClass,priorStarWins:s.priorStarWins,townVisits,pending,
    campaignCommit:env.EQ_CAMPAIGN_COMMIT??null,qualifiers}};
  captured.push(snap);
  return snap;
 }
 return {
  transaction(kind,old,g) {
   for(const [i,m] of g.party.entries()) {
    const diff=(m.ap??0)-(old.ap?.[i]??0);
    // Current release has no spending outside measured transaction/battle hooks.
    if(diff<0)spent[i]-=diff;
    else if(diff>0)earned[i]+=diff;
   }
   if((kind==='reroll'||kind==='enchant')&&g.gold<old.gold)rerolls++;
  },
  battle(star,old,g,result) {
   if(result==='win')winsByStar[star]=(winsByStar[star]??0)+1;
   for(const [i,m] of g.party.entries()) {
    const diff=m.ap-old.ap[i];
    if(diff<0)spent[i]-=diff;
    else earned[i]+=diff;
   }
  },
  arrive(star,siteId,g,r,a) {
   lastSite=siteId;
   if(!Number.isInteger(star)||star<1||star>7||rows.has(star))return;
   const priorStarWins=winsByStar[star-1]??0;
   const arrivalClass=star===1?'initial':priorStarWins>=24?'prior-star-trained':'early-route';
   const used=new Set([...initialUids,...g.party.flatMap(m=>Object.values(m.equip??{})).filter(Boolean).map(i=>i.uid)]);
   const next={star,siteId,priorStarWins,arrivalClass,used,step:0};
   rows.set(star,next);
   emit(next,'S0',siteId,g,r,a);
  },
  town(g,a,siteId) {
   townVisits++;
   for(const s of rows.values()){
    const {star}=s;
    if(s.step>=4||!(winsByStar[star]>0)||star<Math.max(...rows.keys()))continue;
    const stage='S'+(s.step+1);
    const core=currentCore(data,g,star,s.used);
    const skillSlots=sum(g.party.map(m=>(m.loadout?.actions?.length??0)+(m.loadout?.passives?.length??0)));
    const skillUpgrades=a.policy?.skillUpgrades??0;
    const support=(g.items?.potion??0)+(g.items?.hi_potion??0)>0&&(g.items?.ether??0)+(g.items?.hi_ether??0)>0;
    const prepared=Object.entries(g.items??{}).filter(([k,v])=>v>0&&/^(resist_|ward_|buff_def_|debuff_mag_)/.test(k)&&data.items.get(k)?.alchemyV2?.star>=Math.max(1,star-2)).map(([k])=>k);
    const inherited=sum(g.party.map(m=>[...(m.loadout?.actions??[]),...(m.loadout?.passives??[])]
      .map(id=>data.skills.get(id)).filter(def=>def&&(def.job??def.jobId)&&(def.job??def.jobId)!==m.job).length));
    const priorEnhanced=g.party.some(m=>Object.values(m.equip??{}).some(item=>item&&item.enh>=3&&gearDef(data,item).star<star));
    const q={star,stage,core,skillUpgrades,support,prepared,rerolls,inherited,skillSlots,priorEnhanced};
    s.lastCriteria=q;
    if(!detectCandidate(q))continue;
    emit(s,stage,s.siteId,g,null,a,{...q,lastTownSite:siteId});s.step++;
   }
  },
  prepare(g,track,rng) {
   if(!prep||!rows.size)return;
   // This supplemental branch spends actual returned stock. No initial grant,
   // wallet cloning, or guaranteed dropped item. Native workshop checks access.
   const star=Math.max(...rows.keys());
   const state=rows.get(star);
   if(focus&&focus!==star)return;
   const snapshotPayment=(kind, fields, fn)=>{
    const before={gold:g.gold,materials:{...g.storage.materials},ap:g.party.map(m=>m.ap)};
    const value=fn();
    const ap=g.party.map((m,i)=>before.ap[i]-m.ap), gold=before.gold-g.gold;
    const materials=Object.fromEntries(Object.entries(before.materials).filter(([k,v])=>v>(g.storage.materials[k]??0)).map(([k,v])=>[k,v-(g.storage.materials[k]??0)]));
    if(gold||Object.keys(materials).length||ap.some(Boolean))spentPreparation.push({star,kind,...fields,gold,materials,ap});
    return value;
   };
   if(state.step===3&&deepPrep){
    // Upgrade only earned, currently equipped high-quality gear from this ★.
    // A bounded branch, every execution rechecking production costs and cap.
    const gear=g.party.flatMap(m=>Object.values(m.equip??{})).filter(i=>
     i&&gearDef(data,i).star===star&&valuable.has(i.rarity)&&!state.used.has(i.uid))
     .sort((a,b)=>Number(gearDef(data,b).slot==='weapon')-Number(gearDef(data,a).slot==='weapon')||b.enh-a.enh||a.uid-b.uid);
    const recipient=gear.find(i=>i.enh>=5)??gear.find(i=>i.enh<5);
    if(recipient){
     while(recipient.enh<5){
      const q=enhanceQuote(data,g,recipient);
      if(!q?.unlocked||q.price>g.gold-500||availableStones(g,q.stone)<q.stone.count||
       (q.basicMaterials&&!q.basicMaterials.options.length))break;
      const before=recipient.enh;
      snapshotPayment('enhance',{id:recipient.id,uid:recipient.uid,from:before,to:before+1},()=>
       track('enhance',()=>enhance(data,g,recipient,rng)));
      if(recipient.enh<=before)break;
     }
     let attempts=spentPreparation.filter(x=>x.kind==='reroll'&&x.star===star).length;
     while(attempts<2&&g.gold>=1000){
      const def=gearDef(data,recipient);
      const effect=Object.keys(recipient.affixes??{}).find(k=>!rerollBlockReason(data,def,recipient,k));
      if(!effect||g.gold<500+enchantCost(data,def,'value')||
       (g.storage.materials[ENCHANT_POWDER_ID]??0)<enchantPowderCost(data,'value'))break;
      const p=spentPreparation.length;
      snapshotPayment('reroll',{id:recipient.id,uid:recipient.uid,effect},()=>track('reroll',()=>reroll(data,g,recipient,effect,rng)));
      if(p===spentPreparation.length)break;
      attempts++;
     }
    }
    for(const [main,donor] of [['warrior','monk'],['white_mage','bard']]){
     const i=g.party.findIndex(m=>m.job===main), member=g.party[i];
     if(!member||donorsTried.has(main))continue;
     if(!availableJobs(data,g).some(j=>j.id===donor))continue;
     const fees=jobChangeFee(data,member,donor);
     const skill=jobSkills(data,donor,member).find(x=>x.kind==='passive'&&!x.effect?.prerequisites?.length&&x.apToLearn<=member.ap);
     if(!skill||g.gold<fees+500||!Number.isFinite(fees))continue;
     donorsTried.add(main);
     snapshotPayment('changeJob',{member:i,id:donor},()=>track('changeJob',()=>changeJobAndRecommend(data,g,i,donor)));
     if(!g.party[i].learned.includes(skill.id)&&!learnBlock(data,g.party[i],skill))
      snapshotPayment('learn',{member:i,id:skill.id},()=>track('inheritLearn',()=>learnSkill(data,g.party[i],skill.id)));
     snapshotPayment('changeJob',{member:i,id:main},()=>track('changeJob',()=>changeJobAndRecommend(data,g,i,main)));
     const m=g.party[i];
     if(!m.learned.includes(skill.id)||m.loadout.passives.includes(skill.id))continue;
     if(equipBlock(data,m,skill)){
      const displaced=m.loadout.passives.at(-1);
      if(!displaced)continue;
      const copy=structuredClone(g);
      unequipSkill(data,copy,copy.party[i],displaced);
      if(equipBlock(data,copy.party[i],skill))continue;
      track('inheritEquip',()=>unequipSkill(data,g,m,displaced));
     }
     if(!equipBlock(data,m,skill))track('inheritEquip',()=>equipSkill(data,m,skill.id));
    }
    return;
   }
   if(state.step!==2)return;
   const candidate=r=>/^(resist_|buff_def_|debuff_mag_)/.test(r.result);
   const rank=r=>data.items.get(r.result)?.alchemyV2?.star??0;
   const recipes=availableAlchemyRecipes(data,g)
    .filter(r=>candidate(r)&&rank(r)<=star&&rank(r)>=Math.max(1,star-2))
    .sort((a,b)=>rank(b)-rank(a)||a.result.localeCompare(b.result));
   if(recipes.some(r=>g.items[r.result]>0))return;
   const recipe=recipes.find(r=>canBrew(data,g,r));
   if(!recipe)return;
   const gold=g.gold, before={...g.storage.materials}, prior=g.items[recipe.result]??0;
   track('step5Preparation',()=>brew(data,g,recipe));
   if((g.items[recipe.result]??0)>prior){
    spentPreparation.push({star,id:recipe.result,quantity:g.items[recipe.result]-prior,gold:gold-g.gold,
     materials:Object.fromEntries(Object.entries(before).filter(([k,v])=>v>(g.storage.materials[k]??0)).map(([k,v])=>[k,v-(g.storage.materials[k]??0)]))});
   }
  },
  trainingSite(g, fallback, plan, firstGrass) {
   if(!prep||!firstGrass||!rows.size)return fallback;
   const star=Math.max(...rows.keys()), s=rows.get(star), max=deepPrep?9:5;
   if((focus&&focus!==star)||s.step>=4||(detours[star]??0)>=max)return fallback;
   // Observe a site reached in play and never bypass normal departure/path
   // availability. Continue main if no accessible normal same-star site.
   const nodes=data.worldRoutes.nodes.filter(n=>n.rank===star&&!n.bossId&&g.worldJourney.visited.includes(n.key))
    .sort((a,b)=>Number(b.id===lastSite)-Number(a.id===lastSite)||a.id.localeCompare(b.id));
   const selected=nodes.find(n=>{const path=plan(g,n.id)?.path;return path?.length&&path.length<=3});
   if(!selected)return fallback;
   detours[star]=(detours[star]??0)+1;
   return selected.id;
  },
  finish() { return captured; },
  coverage() { return {prep,deepPrep,focus,stages:[...rows.values()].map(r=>({star:r.star,highest:'S'+r.step,wins:winsByStar[r.star]??0,lastCriteria:r.lastCriteria??null})),trainingDetours:{...detours},prepPayments:structuredClone(spentPreparation)}; }
 };
}
