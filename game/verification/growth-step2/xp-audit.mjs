// Verification-only audit: authored habitat, then native new-run stats and fixed XP.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {makeEnemy} from '../../js/battle.js';
import {worldDataForRun} from '../../js/world-journey.js';
import {pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {fixedBattleRewards} from '../../js/monster-rewards.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {xpToNext,levelCap} from '../../js/character.js';
import {XP_VARIANTS,xpVariantData,xpVariantRewardData} from './xp-variants.mjs';

const median=xs=>{
  const v=[...xs].sort((a,b)=>a-b), k=(v.length-1)/2;
  return v.length?(v[Math.floor(k)]+v[Math.ceil(k)])/2:null;
};
const loaded=await loadLiveData();
const run={worldVersion:loaded.worldRoutes.version,worldLayout:loaded.worldRoutes.layout,worldEncounterRevision:loaded.worldRoutes.encounterRevision,...activeWorldEnemyCombatRules(loaded)};
pinEnemyStatPreview(loaded,run);
const data=worldDataForRun(loaded,run);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank<=7);
const all=[];
for(const n of nodes){
  const route=data.dungeonFloors.filter(row=>row.dungeonId===n.id);
  const add=(id,source,row)=>{
    const index=all.findIndex(x=>x.site===n.id&&x.id===id&&x.source===source);
    if(index>=0){
      if(row&&!all[index].floors.includes(row.floor))all[index].floors.push(row.floor);
      return;
    }
    const enemy=makeEnemy(data,id,{dungeonId:n.id,boss:source==='fixedMain'});
    if(source==='bounty')enemy.bounty=true;
    const role=dropRefreshRole(data,enemy);
    const [reward]=fixedBattleRewards(data,[enemy],n.id)??[];
    assert(reward,n.id+':'+id);
    const stat=data.monsters.get(id);
    const scopedRatio=run.forestGateApproach?.experienceSites?.includes(n.id)&&!enemy.bounty ? run.forestGateApproach.experienceMultiplier : 1;
    const dEligible=(source==='ordinary'||source==='seasonal')&&n.rank>1&&['normal','strong'].includes(role);
    const dData=dEligible?xpVariantRewardData(data,{variant:'D',dungeonId:n.id,star:n.rank,enemies:[enemy]}):data;
    const [d]=fixedBattleRewards(dData,[enemy],n.id);
    all.push({star:n.rank,site:n.id,id,name:stat.name,source,role,floors:row?[row.floor]:[],lv:enemy.lv,masterRank:stat.rank,baseXP:reward.exp,expWithoutOverlevel:Math.round(reward.exp*scopedRatio),dWithoutOverlevel:Math.round(d.exp*scopedRatio),baseAP:reward.ap,dXP:d.exp,dEligible});
  };
  for(const row of route){
    const fix=row.worldFixedEncounter;
    if(fix){
      for(const id of fix.enemies){add(id,id===fix.boss?'fixedMain':'fixedEscort',row);}
      continue;
    }
    const formation=row.worldEncounter?.formation;
    assert(formation,n.id+' '+row.floor);
    for(const p of formation.patterns.filter(p=>p.weight>0&&Number(formation.counts[p.count])>0)){
      for(const id of p.enemies)add(id,'ordinary',row);
      for(const swap of Object.values(p.seasonal_variants??{})){
        if(swap.chance>0)add(swap.to,'seasonal',row);
      }
    }
  }
  for(const b of n.bounties??[]){
    add(b.id,'bounty');
    const allRows=data.worldEnemyRedesign.bountyEscorts;
    for(const [key,options] of Object.entries(allRows)){
      if(!key.startsWith(n.key+'|'+b.id+'|'))continue;
      for(const [ids,w] of options.filter(x=>x[1]>0))for(const id of ids)add(id,'bountyEscort');
    }
  }
}
const pairOnce=rows=>[...new Map(rows.map(x=>[x.star+'|'+x.id+'|'+x.role,x])).values()];
const ordinaryOnly=pairOnce(all.filter(x=>['ordinary','seasonal'].includes(x.source)));
const groups=Object.fromEntries(Array.from({length:7},(_,i)=>i+1).map(star=>[star,Object.fromEntries(['normal','strong'].map(role=>{
  const rows=ordinaryOnly.filter(x=>x.star===star&&x.role===role);
  return [role,{n:rows.length,median:median(rows.map(x=>x.baseXP)),min:rows.length?Math.min(...rows.map(x=>x.baseXP)):null,max:rows.length?Math.max(...rows.map(x=>x.baseXP)):null}];
}))]));
const occurrences={};
for(const x of ordinaryOnly)(occurrences[x.id]??=[]).push(x);
const shared=Object.entries(occurrences).filter(([,rows])=>new Set(rows.map(x=>x.star)).size>1).map(([id,rows])=>{
  const lowest=Math.min(...rows.map(x=>x.star));
  const detail=rows.map(x=>{
    const peer=groups[x.star][x.role];
    const ratio=peer.median?+(x.baseXP/peer.median).toFixed(3):null;
    // Conservative local proposal, separately from D (do not combine in A-E).
    // Require 3 same-role peers and an XP deficit >25%. Preserve the original
    // identity by closing half the gap, with at most +25% per individual.
    const probe=x.star>lowest&&peer.n>=3&&ratio<.75;
    const candidate= probe?Math.min(Math.floor(x.baseXP*1.25),Math.round((x.baseXP+peer.median)/2)):null;
    return {star:x.star,lv:x.lv,role:x.role,baseXP:x.baseXP,starRoleMedian:peer.median,ratio,candidate};
  });
  const sites=all.filter(x=>x.id===id&&['ordinary','seasonal'].includes(x.source)).map(x=>({star:x.star,site:x.site,source:x.source,expWithoutOverlevel:x.expWithoutOverlevel,dWithoutOverlevel:x.dWithoutOverlevel}));
  return {id,name:rows[0].name,detail,sites};
});
const curves=Object.fromEntries(XP_VARIANTS.map(v=>{
  const d=xpVariantData(data,v);
  let cum=0;
  return [v,Array.from({length:levelCap(d)},(_,i)=>{
    const lv=i+1, next=lv===levelCap(d)?null:xpToNext(d,lv);
    const item={lv,next,cumulative:cum};cum+=next??0;return item;
  })];
}));
assert.equal(nodes.length,45);
assert(all.some(x=>x.source==='bountyEscort'));
assert(all.some(x=>x.dXP>x.baseXP));
assert(!all.some(x=>x.dXP!==x.baseXP&&!x.dEligible));
const report={sourceCommit:execFileSync('git',['log','-1','--format=%H','--','data','game/js'],{encoding:'utf8'}).trim(),
  enemyStatRevisions:run.enemyStatRevisions,siteCount:nodes.length,statCurve:curves,starRoleBaselines:groups,shared,locations:all};
const json=JSON.stringify(report,null,2)+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('./xp-audit.json',import.meta.url),json);
else process.stdout.write(json);
