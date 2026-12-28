// 2026-12-28 overnight audit: statistical loot experiments, not simulated combat.
// Use production draw/payment functions and current public data. No balances mutate.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {materialASite,rollBattleMaterialA,rollClearMaterialA,jewelPayment,MATERIAL_A_CONFIG as C} from '../../js/material-economy-a.js';
import {stoneEquipmentKind} from '../../js/adventure-stones-v3.js';
import {worldBattleGoldBudget} from '../../js/world-economy.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {chooseAuthoredFormation} from '../../js/encounter-shared.js';
import {rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {adventureSearchWeight} from '../../js/adventure-effects-v4.js';
import {dungeonProfileV4,dungeonGearWeightV4,AFFIX_DESIGN_V4,affixSlotCountV4} from '../../js/affix-design-v4.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef} from '../../js/character.js';
import {bulkDismantleYield,enhanceQuote} from '../../js/workshop.js';
import {sellPrice,itemShopStock} from '../../js/town.js';

const d=await loadLiveData();
const nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
const salt=Number(process.env.SALT??28122026);
const N={
 role:+(process.env.N_ROLE??10000),
 route:+(process.env.N_ROUTE??500),
 access:+(process.env.N_ACCESS??10000),
 gear:+(process.env.N_GEAR??1500),
};
const mode=process.argv[2]??'material';
const baseSha=process.env.BASE_SHA??'e0b3ab77a3144aa5bc10478431086e456a0f8592';
const srcSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
function seed(...values){return createHash('sha256').update(JSON.stringify([salt,...values])).digest().readUInt32LE(0);}
function random(initial){let x=initial; return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
const quant=(a,p)=>{const v=a.slice().sort((a,b)=>a-b);return v[Math.min(v.length-1,Math.ceil(p*v.length)-1)];};
function stats(a){return {mean:avg(a),p50:quant(a,.5),p90:quant(a,.9),p95:quant(a,.95),min:Math.min(...a),max:Math.max(...a)};}
function ci(k,n){const p=k/n,z=1.95996398454,q=1+z*z/n,c=(p+z*z/(2*n))/q,w=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/q;return [Math.max(0,c-w),Math.min(1,c+w)];}
const add=(m,id,c)=>{m[id]=(m[id]??0)+c;};
const count=(m,pre)=>Object.entries(m).filter(([id])=>id.startsWith(pre)).reduce((s,[,x])=>s+x,0);
const combine=(m,o)=>Object.entries(o).forEach(([id,c])=>add(m,id,c));
function emit(kind,row){console.log(JSON.stringify({kind,...row}));}
emit('meta',{repoSha:srcSha,baseSha,salt,mode,N,nodes:nodes.length,jobs:d.jobsById.size,materials:d.materials.size,materialVersion:d.materialCleanupVersion,command:'node game/verification/night-audit-economy/measure.mjs '+mode,sourceHash:createHash('sha256').update(JSON.stringify({config:d.balance.loot_refresh,worldRoutes:d.worldRoutes.version,materialVersion:d.materialCleanupVersion})).digest('hex')});

if(mode==='material'){
  const slots=new Map(nodes.map(n=>[n.id,d.dungeonFloors.filter(r=>r.dungeonId===n.id).flatMap(r=>Array.from({length:r.battles},()=>r))]));
  function encounter(row,rng){
    const ids=row.worldFixedEncounter?.enemies??chooseAuthoredFormation(row.worldEncounter.formation,rng,d).enemies;
    return ids.map(monsterId=>({monsterId,role:currentMonsterRole(d,monsterId)}));
  }
  function expedition(n,rng,{first=false,multiplier=1}={}){
    const out={};let gold=0;let battles=0;const roles={};
    for(const row of slots.get(n.id)){
      const enemies=encounter(row,rng);
      combine(out,rollBattleMaterialA(n.id,n.rank,enemies,rng,{multiplier}));
      gold+=worldBattleGoldBudget(d,n.rank,enemies);
      const role=C.roleOrder[Math.max(...enemies.map(e=>C.roleOrder.indexOf(e.role)))];
      add(roles,role,1);battles++;
    }
    combine(out,rollClearMaterialA(n.id,n.rank,first,rng,undefined,multiplier));
    return {out,gold,battles,roles};
  }
  const accessible={equip:{},imprint:{},jewel:{}};
  function source(cat,key,n){const list=accessible[cat][key]??=[];list.push({rank:n.rank,site:n.id});}
  const siteRows=[];
  for(const [i,n] of nodes.entries()){
    const p=materialASite(n.id);
    p.equip.forEach(([k])=>source('equip',k,n));p.imprint.forEach(([k])=>source('imprint',k,n));source('jewel',p.jewel,n);
    const totals={},values={equip:[],imprint:[],jewel:[],luck:[],gold:[]},roles={};
    for(let j=0;j<N.route;j++){
      const run=expedition(n,random(seed('route',i,j)));
      for(const k of Object.keys(values)) values[k].push(k==='gold'?run.gold:count(run.out,({equip:'equipment_stone_',imprint:'imprint_stone_',jewel:'adventure_jewel_',luck:'star_luck_'})[k]));
      combine(totals,run.out); combine(roles,run.roles);
    }
    const battles=slots.get(n.id).length,renewals=Math.ceil(battles/3),mult= C.jewelCosts[n.rank-1],fee=C.jewelFeeByStar[n.rank-1];
    const row={site:n.id,star:n.rank,battles,samples:N.route,siteJewel:p.jewel,goldBudget:stats(values.gold),
      distributions:Object.fromEntries(['equip','imprint','jewel','luck'].map(k=>[k,stats(values[k])])),zeroJewel:values.jewel.filter(x=>x===0).length/N.route,materialMeans:Object.fromEntries(Object.entries(totals).map(([id,v])=>[id,v/N.route])),roles,
      slotUpperBound:[0,1,2,3].map(k=>({slots:k,jewelsOneUse:k*mult,jewelsContinuous:k*mult*renewals,feeOneUse:k*fee,feeContinuous:k*fee*renewals,totalJewelNetOneUse:avg(values.jewel)-k*mult,totalJewelNetContinuous:avg(values.jewel)-k*mult*renewals,goldNetBeforeOtherCosts:avg(values.gold)-k*fee*renewals}))};
    siteRows.push(row);emit('route-all-win',row);
  }
  emit('sources',Object.fromEntries(Object.entries(accessible).map(([k,o])=>[k,Object.fromEntries(Object.entries(o).map(([id,v])=>[id,{earliestRank:Math.min(...v.map(x=>x.rank)),sourcesBefore7:v.filter(x=>x.rank<=6).length,allSources:v.length}]))])));
  // Conditional chances: direct battle draws, guaranteed highest role represented.
  // Include bounty self-funding exclusion via a site whose jewel is bounty.
  for(let star=1;star<=12;star++)for(const [r,role] of C.roleOrder.entries()){
    const n=nodes.find(n=>n.rank===star&&materialASite(n.id).jewel==='bounty')??nodes.find(n=>n.rank===star);
    const totals={},success={equip:0,imprint:0,jewel:0,luck:0};
    const rng=random(seed('role',star,r));
    for(let i=0;i<N.role;i++){
      const o=rollBattleMaterialA(n.id,star,[{role}],rng);
      combine(totals,o);
      for(const [k,p] of Object.entries({equip:'equipment_stone_',imprint:'imprint_stone_',jewel:'adventure_jewel_',luck:'star_luck_'}))success[k]+=Number(count(o,p)>0);
    }
    emit('battle-conditional',{star,role,site:n.id,siteJewel:materialASite(n.id).jewel,samples:N.role,success,rates:Object.fromEntries(Object.entries(success).map(([k,n])=>[k,{rate:n/N.role,ci95:ci(n,N.role)}])),materialMeans:Object.fromEntries(Object.entries(totals).map(([k,n])=>[k,n/N.role]))});
  }
  // Earliest source, tie choose highest conditional yield per battle. A lower
  // bound for obtaining enough of the exact family; all successful clears, no
  // optional bounty or rare encounters, no actual unlock/combat constraints.
  if(process.env.DIRECT_ACCESS==='1')for(const [family,sites] of Object.entries(accessible.jewel)){
    const earliest=Math.min(...sites.map(s=>s.rank));
    const row=siteRows.filter(r=>r.siteJewel===family&&r.star===earliest).sort((a,b)=>b.distributions.jewel.mean/b.battles-a.distributions.jewel.mean/a.battles||a.site.localeCompare(b.site))[0];
    const n=nodes.find(x=>x.id===row.site);
    const [prefix,target]=family.split(':'),key={off:'offense',ward:'element_guard',status:'status_guard',bounty:'bounty'}[prefix];
    const costs=jewelPayment(n.rank,key,target);
    for(const [condition,multiplier] of [['equal-tier',1],['old-tier-current',.25],['old-tier-alt',.5]]){
      const runCounts=[],battleCounts=[];let capped=0;
      for(let t=0;t<N.access;t++){
        let earned=0,repeats=0,battles=0;
        const rng=random(seed('access',family,t));
        while(earned<costs.count&&repeats<500){
          const out=expedition(n,rng,{multiplier,first:false});
          earned+=out.out[costs.id]??0;repeats++;battles+=out.battles;
        }
        if(earned<costs.count)capped++;
        runCounts.push(repeats);battleCounts.push(battles);
      }
      emit('jewel-access',{family,site:n.id,sourceStar:n.rank,condition,multiplier,required:costs.count,fee:costs.gold,samples:N.access,capped,clearCounts:stats(runCounts),battleCounts:stats(battleCounts)});
    }
  }
}
if(mode==='gear'){
  // Real ordinary reward minting, one item per trial. Equal independent seed
  // for each arm; later RNG order may diverge after focus.
  const game=createNewGame(d,defaultPartySpecs(d));
  const conditions=[['none',false,null,null],['equip',true,null,null],['focus',false,0,null],['equip-focus',true,0,null],['equip-focus-low-luck',true,0,0],['equip-focus-mid-luck',true,1,1],['equip-focus-high-luck',true,2,2],['equip-focus-mid',true,1,null],['equip-focus-high',true,2,null],['equip-focus-low-mid-luck',true,0,1],['equip-focus-low-high-luck',true,0,2]];
  const arms=process.env.GEAR_ARMS?new Set(process.env.GEAR_ARMS.split(',')):new Set(conditions.slice(0,7).map(a=>a[0]));
  for(let star=1;star<=12;star++){
    const n=nodes.filter(n=>n.rank===star).sort((a,b)=>Number(dungeonProfileV4(b.id).theme==='P')-Number(dungeonProfileV4(a.id).theme==='P')||Number(dungeonProfileV4(b.id).category==='weapon')-Number(dungeonProfileV4(a.id).category==='weapon')||a.id.localeCompare(b.id))[0];
    const profile=dungeonProfileV4(n.id),focus='STR',target={category:'weapon',kind:'sword'};
    for(const [condition,search,grade,rarityBoost] of conditions.filter(a=>arms.has(a[0]))){
      const searchInfo= search ? {key:'precise',target}:undefined;
      const generations={affixDesignVersion:AFFIX_DESIGN_V4,dungeonProfileV4:profile,focusId:grade!==null?focus:undefined,focusGrade:grade??undefined,rarityBoost:rarityBoost??false,cloakAccessoryTrial:true,introEquipmentTrial:true,lineupGeneration:d.dropRefreshRoleIdentityVersion,namedGeneration:3};
      const golden={},rarities={},affixes={},targetRarity={};let swords=0,hit=0,both=0,epic=0,triple=0,sale=0,stones=0,errors=0,sumSlots=0,illegal=0;
      for(let t=0;t<N.gear;t++){
        const [gear]=rollOrdinaryBattleGear(d,game,star,random(seed('gear',star,t)),row=>dungeonGearWeightV4(profile,row.category)*adventureSearchWeight(row,searchInfo),generations,1);
        if(!gear){errors++;continue;}
        const def=gearDef(d,gear),isSword=def.slot==='weapon'&&def.kind==='sword',hasFocus=Object.hasOwn(gear.affixes,focus),high=['epic','legendary','artifact','origin'].includes(gear.rarity);
        swords+=Number(isSword);hit+=Number(hasFocus);both+=Number(isSword&&hasFocus);epic+=Number(high);triple+=Number(high&&isSword&&hasFocus);
        add(golden,stoneEquipmentKind(def),1);add(rarities,gear.rarity,1);if(isSword)add(targetRarity,gear.rarity,1);
        for(const id of Object.keys(gear.affixes))add(affixes,id,1);
        sumSlots+=Object.keys(gear.affixes).length;
        illegal+=Number(affixSlotCountV4(gear.rarity)!==Object.keys(gear.affixes).length||gear.affixContext?.designVersion!==4||def.star!==star||def.unique);
        sale+=sellPrice(d,gear);
        stones+=bulkDismantleYield(d,[gear]).stones?.['enhancement_stone_star_'+star]??0;
      }
      emit('gear-focus',{star,site:n.id,theme:profile.theme,condition,samples:N.gear,swords,hit,both,epic,triple,errors,illegal,probability:{target: {rate:swords/N.gear,ci95:ci(swords,N.gear)},targetAndFocus:{rate:both/N.gear,ci95:ci(both,N.gear)},epic:{rate:epic/N.gear,ci95:ci(epic,N.gear)},targetFocusEpic:{rate:triple/N.gear,ci95:ci(triple,N.gear)}},kinds:golden,rarities,affixes,targetRarity,meanSlots:sumSlots/N.gear,meanSale:sale/N.gear,meanSalvageStones:stones/N.gear});
    }
    // Look at public actual costs using synthetic catalog gear (not purchases).
    const costs=[];
    for(const slot of ['weapon','body','shield','cloak','accessory']){
      let sample;
      for(let t=0;t<100&&!sample;t++){
        const [gear]=rollOrdinaryBattleGear(d,game,star,random(seed('cost',star,slot,t)),r=>r.category===(slot==='body'?'armor':slot)?1:0,{affixDesignVersion:4,introEquipmentTrial:true,cloakAccessoryTrial:true,lineupGeneration:d.dropRefreshRoleIdentityVersion},1);
        if(gearDef(d,gear).slot===slot)sample=gear;
      }
      if(!sample){costs.push({slot,unavailable:true});continue;}
      const steps=[];
      for(let enh=0;enh<10;enh++){
        sample.enh=enh;
        const q=enhanceQuote(d,game,sample);
        if(!q?.stone)break;
        steps.push({enh:enh+1,gold:q.price,stones:q.stone.count,odds:q.odds,unlocked:q.unlocked,mana:q.mana?.count??0});
      }
      costs.push({slot,steps});
    }
    emit('enhancement',{star,costs});
  }
  emit('shop',{stock:itemShopStock(d,game).map(x=>({id:x.item.id,price:x.price,effect:x.item.effect})),gold:game.gold});
}
