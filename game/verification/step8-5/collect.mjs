// STEP8-5: join the actual STEP8-4 ★1–2 rows and STEP8-5 continuation.
// Resumed game/learning records are verified against each observed boundary.
// Usage: node collect.mjs /path/to/working-dir /path/to/output [--complete]
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {validateCases} from '../step8-natural/summarize.mjs';
import {manaPlan} from '../../js/mana.js';
import {tierPayment} from '../../js/material-payment.js';
import {starStoneId} from '../../js/workshop-materials.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {gearDef} from '../../js/character.js';
import {weaponStarFactor,armorStarFactor} from '../../js/early-encounter-balance.js';
const data=await loadLiveData();

const workspace=resolve(process.argv[2]??'.');
const out=resolve(process.argv[3]??'.');
const complete=process.argv.includes('--complete');
const cases=[['1-standard','adaptive-1',1,'standard'],['.9-standard','adaptive-0.9',.9,'standard'],['.8-standard','adaptive-0.8',.8,'standard'],['1-none','adaptive-none',1,'none']];
const step8=resolve(new URL('../step8-natural/results',import.meta.url).pathname);
const readRows=async path=>(await readFile(path,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0);
const sumBy=(list,fn)=>{const result={};for(const r of list)for(const [k,v] of Object.entries(fn(r)))result[k]=(result[k]??0)+v;return result;};
const used=(r,id)=>r.itemsUsed?.[id]??0;
const flow=(r,k,id='gold')=>r.flow[k]?.[id]??0;
const cps=new Map();
function boundary(cp,row){
  const record=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']);
  const g=record.game,materials=g.storage.materials;
  assert.equal(cp.star,row.star+1);assert.equal(cp.row,null);assert.equal(record.run,null);
  assert.equal(cp.totalQuestions,row.totalQuestions);assert.equal(cp.totalCorrect,row.totalCorrect);
  assert.equal(g.gold,row.end.gold);assert.equal(Math.min(...g.party.map(m=>m.lv)),row.endLevel);
  for(const [k,re] of [['mana',/^mana_star_/],['essence',/^essence_v2_/],['stone',/^enhancement_stone_star_/],['crystals',/^rarity_/]])assert.equal(sum(Object.entries(materials).filter(([id])=>re.test(id)),([,n])=>n),row.end[k]);
  assert.equal(materials.enchant_powder??0,row.end.powder);
  assert.equal(g.items.return_feather??0,row.end.feather);
  const forStar=star=>({mana:manaPlan(materials,star,1).available,stone:tierPayment(materials,starStoneId,star,1,3,'lower').available});
  const next=Math.min(12,row.star+1);
  const gearGap=g.party.map(m=>{const star=slot=>m.equip[slot]?gearDef(data,m.equip[slot]).star:1;
    const weapon=star('weapon'),body=star('body'),head=star('head'),arm=star('arm');
    return {job:m.job,weapon,body,head,arm,nextWeaponFactor:weaponStarFactor(next,weapon),nextArmorFactor:armorStarFactor(next,body,head,arm)};});
  const learning=JSON.parse(Object.fromEntries(cp.learningStorage)['englishQuest.learning.v2']);
  return {star:row.star,totalQuestions:cp.totalQuestions,totalCorrect:cp.totalCorrect,level:row.endLevel,gold:g.gold,materials,items:g.items,availableCurrent:forStar(row.star),availableNext:forStar(next),gearGap,ap:sum(g.party,m=>m.ap),party:g.party.map(m=>({lv:m.lv,job:m.job,ap:m.ap,equipment:Object.fromEntries(Object.entries(m.equip).filter(([,x])=>x).map(([slot,x])=>[slot,{uid:x.uid,id:x.id,enh:x.enh,rarity:x.rarity,star:gearDef(data,x).star}]))})),unlockedJobs:g.unlockedJobs.length,championClears:Object.keys(g.championArenaClears??{}).filter(k=>g.championArenaClears[k]).length,inheritanceClears:Object.keys(g.jobArenaClears??{}).filter(k=>g.jobArenaClears[k]).length,knownSites:g.worldJourney.visited.length,stones:g.worldJourney.stones.length,learningDays:Object.keys(learning.daily??{}).length};
}
function totals(rows) {
  if(!rows.length)return null;
  const last=rows.at(-1);
  const completed=rows.filter(r=>r.bossDone&&r.endLevel>=r.star*10).length;
  const spend=Object.fromEntries(['shop','enhance','alchemy','jobs'].map(k=>[k,-sum(rows,r=>flow(r,k))]));
  const flowGold=sumBy(rows,r=>Object.fromEntries(Object.entries(r.flow).map(([k,v])=>[k,v.gold??0])));
  const items=sumBy(rows,r=>r.itemsUsed);
  const siteClears=sumBy(rows,r=>r.siteClears);
  const maps=[...new Set(Object.keys(siteClears).map(id=>/^map(\d+)_/.exec(id)?.[1]).filter(Boolean).map(Number))].sort((a,b)=>a-b);
  return {completed,questions:sum(rows,r=>r.questions),correct:sum(rows,r=>r.correct),runs:sum(rows,r=>r.runs),battles:sum(rows,r=>r.battles),wins:sum(rows,r=>r.wins),wipes:sum(rows,r=>r.wipes),retreats:sum(rows,r=>r.retreats),timeouts:sum(rows,r=>r.timeouts),startGold:rows[0].start.gold,end:last.end,spend,flowGold,items,nominalReviveReplacementCostAtCurrentPrices:300*(items.revive_salts??0)+1000*(items.hi_revive_salts??0)+5000*(items.life_drop??0),upgrades:sum(rows,r=>r.upgrades),blockMana:sum(rows,r=>r.blockMana),blockStone:sum(rows,r=>r.blockStone),blockGold:sum(rows,r=>r.blockGold),brewCount:sum(rows,r=>r.brewCount),brewBlocked:sum(rows,r=>r.brewBlocked),incense:sumBy(rows,r=>r.incense),apSpent:sum(rows,r=>r.apSpent),jobChanges:rows.flatMap(r=>r.jobChanges),uniqueSites:Object.keys(siteClears).length,clearedMaps:maps,adjustedBossSites:{map6:siteClears.map6_ice_arena??0,map19:siteClears.map19_last_arena??0}};
}
const result={schema:1,cases:[]};
await mkdir(out,{recursive:true});
const stages=[];
for(const [id,oldId,accuracy,incenseMode] of cases){
  const old=await readRows(resolve(step8,oldId+'.jsonl'));
  const early=await readRows(resolve(workspace,'step84-final-'+id+'.jsonl'));
  const later=await readRows(resolve(workspace,'step85-'+id+'.jsonl'));
  assert.equal(early.length,2);assert.equal(early.at(-1).star,2);
  const rows=validateCases([...early,...later],{accuracy,incenseMode});
  const boundaries=[];
  for(const r of rows.filter(x=>x.star>=2&&x.bossDone&&x.endLevel>=x.star*10)){
    const p=resolve(workspace,'step85-boundaries',id,'star'+r.star+'.state');
    let cp;
    try{cp=JSON.parse(await readFile(p,'utf8'));}catch(error){if(!complete&&error.code==='ENOENT')continue;throw error}
    if(r.star===2)assert.deepEqual(cp,JSON.parse(await readFile(resolve(workspace,'step84-final-'+id+'.state'),'utf8')),'original checkpoint not changed');
    boundaries.push(boundary(cp,r));cps.set(id+':'+r.star,cp);
  }
  const summary=totals(rows);
  if(complete){assert.equal(summary.completed,12);assert.equal(boundaries.length,11);assert.equal(boundaries.at(-1).level,120);}
  const oldComparable=totals(old.slice(0,rows.length));
  for(const r of rows){
    const previous=old.find(x=>x.star===r.star);
    const b=boundaries.find(x=>x.star===r.star);
    const road=['normal','strong'].map(k=>r.battleKinds[k]??{wins:0,battles:0});
    const boss=r.battleKinds.boss??{wins:0,battles:0};
    stages.push({case:id,star:r.star,completed:r.bossDone&&r.endLevel>=r.star*10,level:r.endLevel,questions:r.questions,oldQuestions:previous?.questions??null,wipes:r.wipes,oldWipes:previous?.wipes??null,runs:r.runs,retreats:r.retreats,roadWins:sum(road,x=>x.wins),roadBattles:sum(road,x=>x.battles),bossWins:boss.wins,bossBattles:boss.battles,endGold:r.end.gold,oldEndGold:previous?.end.gold??null,expeditionGold:flow(r,'expedition'),shopGold:-flow(r,'shop'),workshopGold:-flow(r,'enhance'),alchemyGold:-flow(r,'alchemy'),mana:r.end.mana,targetMana:b?.availableCurrent.mana??null,nextMana:b?.availableNext.mana??null,stone:r.end.stone,targetStone:b?.availableCurrent.stone??null,nextStone:b?.availableNext.stone??null,nextWeaponGapCount:b?b.gearGap.filter(m=>m.nextWeaponFactor<1).length:null,maxNextArmorFactor:b?Math.max(...b.gearGap.map(m=>m.nextArmorFactor)):null,blockMana:r.blockMana,blockStone:r.blockStone,blockGold:r.blockGold,revive10:used(r,'revive_salts'),revive30:used(r,'hi_revive_salts'),revive100:used(r,'life_drop'),brew:r.brewCount,brewBlocked:r.brewBlocked,ap:b?.ap??null});
  }
  result.cases.push({id,accuracy,incenseMode,current:summary,oldComparable,oldFull:totals(old),boundaries});
  if(complete){
    const cp=cps.get(id+':12'),start=cps.get(id+':2');
    assert(cp&&start);
    const fileId=id.startsWith('.')?'0'+id:id;
    for(const [file,data] of [[fileId+'.jsonl.gz',rows.map(r=>JSON.stringify(r)).join('\n')+'\n'],[fileId+'-star2.state.gz',JSON.stringify(start)],[fileId+'-star12.state.gz',JSON.stringify(cp)]])await writeFile(resolve(out,file),gzipSync(data));
  }
}
result.stages=stages;
await writeFile(resolve(out,'summary.json'),JSON.stringify(result,null,2)+'\n');
const fields=Object.keys(stages[0]);
await writeFile(resolve(out,'stages.csv'),fields.join(',')+'\n'+stages.map(r=>fields.map(k=>r[k]??'').join(',')).join('\n')+'\n');
console.log(JSON.stringify(result.cases.map(c=>({id:c.id,completed:c.current.completed,questions:c.current.questions,wipes:c.current.wipes,end:c.current.end,items:c.current.items,available:c.boundaries.at(-1)?.availableCurrent})),null,2));
