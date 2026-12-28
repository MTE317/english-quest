import assert from 'node:assert/strict';
import {createReadStream,writeFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {gearDef,computeStats,equipmentAttackPreview} from '../../js/character.js';
const oldWorkshop = await import('../../js/workshop.js');
const {enhanceQuote,enhance,enchant,enchantDefinition,enchantFamilies,reroll} = oldWorkshop.enchant ? oldWorkshop : await import('../legacy-adventure-v3/workshop.js');
import {enchantCost,numericEffect,rerollBlockReason} from '../../js/enchantment-roll.js';
import {stonePayment,ENCHANT_POWDER_ID,enchantPowderCost} from '../../js/workshop-materials.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {standalone} from '../difficulty-step5/replay.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
const [source,out]=process.argv.slice(2);assert(source&&out,'usage: paid-workshop.mjs SNAPSHOTS.jsonl.gz OUT.json');
const live=await loadLiveData(), pin={};pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin), lines=createInterface({input:createReadStream(source).pipe(createGunzip())});
const stats=m=>{
 const s=computeStats(data,m),a=equipmentAttackPreview(data,m,s);
 return Object.fromEntries(['hp','mp','str','dex','mag','mnd','def','res','spd','luk','normal','subNormal','spell','heal']
  .map(k=>[k,s[k]??a[k]??null]));
};
function resources(a,b){
 return Object.fromEntries(Object.entries(a).flatMap(([id,n])=>n>(b[id]??0)?[[id,n-(b[id]??0)]]:[]));
}
const seen=new Set(),rows=[],bySlot=new Map(),pools=new Map(),tested=new Set();
for await(const l of lines){
 const p=JSON.parse(l);
 if(p.diary||p.composition!=='balanced'||!['S1','S2','S3','S4'].includes(p.stage)||p.source?.kind==='supplemental-town')continue;
 for(const [member,m] of p.game.party.entries())for(const [slot,old] of Object.entries(m.equip)){
  if(!old||old.starterIssued)continue;
  const def=gearDef(data,old);
  if(def.star!==p.star)continue;
  const key=[p.star,p.stage,def.slot,old.rarity,p.partySeed].join('/');
  const bucket=[p.star,p.stage,def.slot,old.rarity].join('/');
  if(seen.has(key)||(bySlot.get(bucket)??0)>=3)continue;
  seen.add(key);bySlot.set(bucket,(bySlot.get(bucket)??0)+1);
  for(const mode of ['enhance','enchant','essence','value']){
   const game=structuredClone(p.game);assert(Number.isSafeInteger(p.goldSpendable)&&p.goldSpendable>=0&&p.goldSpendable<=game.gold);
   game.gold=p.goldSpendable;
   const wallet=game.gold,bo={...game.storage.materials}, actor=game.party[member],item=actor.equip[slot];
   const rng=rngFor(seedFor('paid',p.partySeed,p.star,slot,item.uid));
   const before=stats(actor);let quote=0,why='',desired='',material=null,used=null;
   if(mode==='enhance'){
    const q=enhanceQuote(data,game,item);quote=q?.price??null;
    if(!q?.unlocked)why='no-growth-or-workshop-cap';
    else if(game.gold<quote)why='gold';
    else if(q.basicMaterials&&!q.basicMaterials.options?.length)why='basic-materials';
    else{
     try{stonePayment(game,q.stone);}catch(e){if(!/足りません/.test(e.message))throw e;why='stones';}
     if(!why)used=enhance(data,game,item,rng);
    }
   }else{
    const base=enchantDefinition(data,item);
    const numeric=Object.keys(item.affixes??{}).filter(k=>item.affixOrigins?.[k]==='common'&&numericEffect(k)&&!rerollBlockReason(data,def,item,k)).sort();
    if(mode==='value')desired=numeric[0]??'';
    quote=enchantCost(data,base,mode==='value'?'value':'full');
    if(item.rarity==='common'||mode==='value'&&!desired)why='no-slots-or-eligible-effect';
    else if(game.gold<quote)why='gold';
    else if((bo[ENCHANT_POWDER_ID]??0)<enchantPowderCost(data,mode==='value'?'value':'full'))why='powder';
    else{
     if(mode==='essence'){
      const pool=Object.keys(bo).filter(k=>bo[k]>0&&data.materials.get(k)?.kind==='essence')
       .flatMap(id=>{const m=data.materials.get(id);const bias=enchantFamilies(data,base,m);return bias.length?[[id,bias]]:[];})
       .sort(([a],[b])=>a.localeCompare(b));
      if(!pool.length)why='no-owned-matching-essence';
      else [material,desired]=[pool[0][0],pool[0][1].join('|')];
     }
     if(!why)used=mode==='value'?reroll(data,game,item,desired,rng):enchant(data,game,item,material,rng);
    }
   }
   assert.equal(item.uid,old.uid);assert.equal(item.rarity,old.rarity);
   assert.equal(equipmentWeight(data,actor)?.ok,true);
   const after=stats(actor), spent=wallet-game.gold, mats=resources(bo,game.storage.materials);
   assert.equal(spent,why?0:quote);
   assert(why?Object.keys(mats).length===0:Object.keys(mats).length>0);
   const changes=Object.fromEntries(Object.keys(before).flatMap(k=>before[k]!=null&&after[k]!=null&&before[k]!==after[k]
     ?[[k,Number((after[k]-before[k]).toFixed(5))]]:[]));
   const nextKeys=Object.keys(item.affixes??{}).sort();
   const combat=[];
   const testKey=p.star+'|'+mode;
   if(process.env.EQ9_PAID_BATTLE==='1'&&!why&&def.slot==='weapon'&&!tested.has(testKey)){
    const node=data.worldRoutes.nodes.find(n=>n.id===p.siteId&&n.rank===p.star&&!n.pending);
    if(node){
     if(!pools.has(node.id))pools.set(node.id,formations(data,node,1,0));
     const fs=pools.get(node.id);
     for(const role of ['normal','boss']){
      const f=fs[role][0]; if(!f)continue;
      for(let i=0;i<2;i++){
       const seed=seedFor('paid-battle',p.partySeed,mode,node.id,role,i);
       const before=standalone(data,p,node,f,role,seed,80), after=standalone(data,{...p,game},node,f,role,seed,80);
       assert.deepEqual(before.enemyIds,after.enemyIds);
       const obs=r=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','knockouts','incapacitations'].map(k=>[k,r[k]]));
       combat.push({role,seed,enemies:before.enemyIds,before:obs(before),after:obs(after)});
      }
     }
     if(combat.length)tested.add(testKey);
    }
   }
   rows.push({star:p.star,stage:p.stage,partySeed:p.partySeed,member,uid:old.uid,job:m.job,slot:def.slot,id:old.id,name:def.name,rarity:old.rarity,combat,
    mode,why,price:quote,wallet,spent,materials:mats,oldEnh:old.enh,newEnh:item.enh,desired,onTarget:mode==='essence'&&desired?
      nextKeys.some(k=>desired.split('|').includes(k)):null,before,after,changes,oldAffixes:old.affixes??{},newAffixes:item.affixes??{},message:used});
  }
 }
}
assert(rows.length>0);
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
writeFileSync(out,JSON.stringify({commit,rows},null,2)+'\n');
console.log({commit,offers:rows.length,paid:rows.filter(r=>!r.why).length});
