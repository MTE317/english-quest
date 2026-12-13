// Encounter/supply model: five recorded defeats per monster ID, all fights won.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { measureSupply } from '../monster-materials-v2/supply.mjs';
import { seededRng } from '../../tests/helpers.js';
import { calendarOf, daysPerMonth } from '../../js/town.js';
import { makeEncounter, makeWorldBountyOffer, planWorldBounty } from '../../js/encounter.js';
import { MONSTER_UNLOCK_THRESHOLDS, catalogMonsters } from '../../js/monster-catalog.js';
import { battleRewards } from '../../js/battle.js';
import { gainXp } from '../../js/character.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { roundGold } from '../../js/gold.js';
import { activeRewardProfile } from '../../js/monster-rewards.js';
import { dropRefreshActive, dropRefreshRole } from '../../js/drop-refresh.js';
import { essenceRefreshActive } from '../../js/essence-grades.js';
import { refreshBattlePowder } from '../../js/drop-refresh-materials.js';
import { goldForEnemy, materialsForEnemy } from '../../js/loot.js';

const cap=MONSTER_UNLOCK_THRESHOLDS.drops;
const inc=(obj,key,n=1)=>obj[key]=(obj[key]??0)+n;
const add=(...objs)=>{const a={};for(const o of objs)for(const [k,v] of Object.entries(o))inc(a,k,v);return a;};
const entries=o=>Object.entries(o);
const sum=vals=>vals.reduce((a,b)=>a+b,0);
const need=(kills,id)=>Math.max(0,cap-(kills[id]??0));
const cumulativeKeys=['battles','trips','questions5','questions8','xp','ap','gold','materials','mana','essence','fragments','powder'];
const zero=()=>({...Object.fromEntries(cumulativeKeys.map(k=>[k,0])),waitDays:0,bountyBattles:0,byMaterial:{}});
export function summary(values) {
  if (!values.length) return null;
  const s=[...values].sort((a,b)=>a-b);
  return {mean:Number((sum(s)/s.length).toFixed(2)),median:(s[(s.length-1)>>1]+s[s.length>>1])/2,
    p90:s[Math.ceil(.9*s.length)-1]};
}
export function setup(data) {
  const nodes=data.worldRoutes.nodes.filter(n=>!n.pending && n.rank>=1 && n.rank<=7);
  const rows=measureSupply(data);
  const catalog=new Set(catalogMonsters(data).map(m=>m.id));
  const sites=nodes.map(node=>({node, route:data.dungeonFloors.filter(r=>r.dungeonId===node.id).sort((a,b)=>a.floor-b.floor),
    seasons:rows.filter(r=>r.id===node.id&&(!node.seasons?.length||node.seasons.includes(r.season))).map(r=>({...r, yields:add(r.foes,r.bountyFoes)}))}));
  const profile=data.balance.forest_gate_approach;
  assert(dropRefreshActive(data)&&essenceRefreshActive(data),'material-only ledger matches current drop-refresh and essence generations');
  const starter=createNewGame(data,defaultPartySpecs(data));
  starter.party=starter.party.slice(0,1);
  return {data,sites,catalog,starter,forestXp:profile?.enabled===true&&profile?.revision===1?profile:null};
}
function record(ctx,site,enemies,bounty,rewardRng,s,game) {
  const {data,forestXp}=ctx;
  const dungeonId=site.node.id;
  const b={enemies,allies:[{statuses:{}}],...(forestXp?.experienceSites.includes(dungeonId)&&{forestGateExperienceMultiplier:forestXp.experienceMultiplier})};
  const rewards=battleRewards(data,game,b,{dungeonId});
  s.xp+=rewards.xp[0]; s.ap+=rewards.ap[0];
  gainXp(data,game.party[0],rewards.xp[0]);
  const drops={};
  let gold=0;
  for(const e of enemies) {
    gold+=goldForEnemy(data,dungeonId,e,rewardRng,site.route);
    for(const m of materialsForEnemy(data,dungeonId,e,rewardRng,0))inc(drops,m.id,m.count);
  }
  // drop-refresh rolls only battle materials here; equipment RNG is deliberately separate.
  drops.enchant_powder=refreshBattlePowder(data,enemies.map(e=>dropRefreshRole(data,e)));
  s.gold+=roundGold(data,gold)+(bounty?(activeRewardProfile(enemies.find(e=>e.bounty))?.gold??bounty.rewardGold):0);
  for(const [id,n] of entries(drops)) if(n){
    s.materials+=n;inc(s.byMaterial,id,n);
    if(data.materials.get(id)?.kind==='mana')s.mana+=n;
    if(data.materials.get(id)?.kind==='essence')s.essence+=n;
    if(id.startsWith('enhancement_stone_fragment_'))s.fragments+=n;
    if(id==='enchant_powder')s.powder+=n;
  }
  s.battles++;s.questions5+=5;s.questions8+=8;
  if(bounty)s.bountyBattles++;
}
function trip(ctx,site,season,kills,targets,encRng,rewardRng,s,game,accepts) {
  const {data}=ctx,{node,route}=site;
  const plan=planWorldBounty(data,{party:[]},node,encRng);
  let elitesSeen=0;
  for(const row of route) for(let i=0;i<row.battles;i++) {
    const scheduled=plan?.floor===row.floor&&plan.battle===i?plan:null;
    // Even a skipped optional offer consumes the escort RNG at display time.
    const offered=scheduled?.optional?makeWorldBountyOffer(data,node.id,row,scheduled,season,encRng):null;
    const bounty=offered&&accepts&&targets.has(scheduled.id)&&need(kills,scheduled.id)>0;
    const enemies=bounty?offered.enemies:makeEncounter(data,node.id,row.floor,encRng,{
      boss:row.lastBattleIsBoss&&i===row.battles-1,season,elites:true,
      bountyId:scheduled&&!scheduled.optional?scheduled.monsterId:null,
      maxElites:Math.max(0,(data.monsterElites?.maxPerExpedition??0)-elitesSeen),rowOverride:row});
    if(!bounty)elitesSeen+=enemies.filter(e=>e.eliteId).length;
    for(const e of enemies)inc(kills,e.monsterId);
    record(ctx,site,enemies,bounty?scheduled:null,rewardRng,s,game);
  }
  s.trips++;
}
export function campaign(ctx,seed,{maxTrips=2500,includesBounty=true}={}) {
  const {data,sites,catalog}=ctx;
  const encRng=seededRng(seed),rewardRng=seededRng(seed^0x54f13d9a);
  const kills={}, output=[], cumulative=zero();
  const game=structuredClone(ctx.starter);
  let day=game.day;
  for(let star=1;star<=7;star++) {
    const s=zero(), group=sites.filter(site=>site.node.rank===star);
    const all=new Set(group.flatMap(({node})=>node.habitat.map(h=>h.id)).filter(id=>catalog.has(id)));
    const targets=new Set([...all].filter(id=>includesBounty||data.monsters.get(id).role!=='bounty'));
    function effectiveYields(row,id) {return (row.foes[id]??0)+(includesBounty?(row.bountyFoes[id]??0):0);}
    const best=Object.fromEntries([...targets].map(id=>[id,Math.max(0,...group.flatMap(site=>site.seasons.map(y=>effectiveYields(y,id))))]));
    const unattainable=[...targets].filter(id=>!best[id]&&need(kills,id));
    const attainable=[...targets].filter(id=>best[id]);
    const startLv=game.party[0].lv, prior=[...targets].filter(id=>!need(kills,id)).length;
    const priorKills=sum([...targets].map(id=>cap-need(kills,id)));
    const milestone={};
    const checkpoint=()=>{
      const count=[...targets].filter(id=>!need(kills,id)).length;
      for(const p of [25,50,75,100]) if(count*100>=p*targets.size&&!Object.hasOwn(milestone,p))
        milestone[p]={lv:game.party[0].lv,...Object.fromEntries(cumulativeKeys.map(k=>[k,s[k]])),
          cumulative:Object.fromEntries(cumulativeKeys.map(k=>[k,cumulative[k]+s[k]]))};
    };
    checkpoint();
    while(s.trips<maxTrips && attainable.some(id=>need(kills,id))) {
      const season=calendarOf(data,day+data.worldRoutes.expeditionDays).season.id;
      const remaining=attainable.filter(id=>need(kills,id));
      // Prioritize scarce opportunities (relative yield); higher total progress breaks ties.
      const ranked=group.flatMap(site=>site.seasons.filter(y=>y.season===season).map(y=>({site,
        score:sum(remaining.map(id=>Math.min(need(kills,id),effectiveYields(y,id))/Math.sqrt(best[id])))/Math.sqrt(Math.max(1,y.battles))})))
        .filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.site.node.id.localeCompare(b.site.node.id));
      if(!ranked.length) {
        const wait=calendarOf(data,day+data.worldRoutes.expeditionDays).daysLeft;
        s.waitDays+=wait;day+=wait;
        assert(wait>0&&wait<=daysPerMonth(data));
        continue;
      }
      day+=data.worldRoutes.expeditionDays;
      trip(ctx,ranked[0].site,season,kills,targets,encRng,rewardRng,s,game,includesBounty);
      checkpoint();
    }
    const remaining=[...targets].filter(id=>need(kills,id)).map(id=>[id,need(kills,id)]);
    for(const k of cumulativeKeys)cumulative[k]+=s[k];
    output.push({star,sites:group.length,targets:targets.size,unattainable,complete:remaining.length===0,
      censored:s.trips>=maxTrips&&attainable.some(id=>need(kills,id)),remaining,startLv,prior,priorKills,endLv:game.party[0].lv,milestone,...s});
  }
  return output;
}
function summarize(rows) {
  const metrics=[...cumulativeKeys,'waitDays','bountyBattles','startLv','endLv','prior','priorKills'];
  return Array.from({length:7},(_,i)=>{
    const group=rows.map(r=>r[i]), success=group.filter(r=>r.complete), observed=success.length?success:group;
    const last={};for(const row of group)for(const[id,n] of row.remaining)inc(last,id,n);
    const materialIds=[...new Set(observed.flatMap(r=>Object.keys(r.byMaterial)))].sort();
    return {star:i+1,sites:group[0].sites,targets:group[0].targets,trials:group.length,completed:success.length,
      censored:group.filter(r=>r.censored).length,unattainable:[...new Set(group.flatMap(r=>r.unattainable))],
      observed:success.length?'complete only':'observed only; not completion costs',
      remaining:Object.fromEntries(entries(last).sort(([,a],[,b])=>b-a)),
      metrics:Object.fromEntries(metrics.map(k=>[k,summary(observed.map(r=>r[k]))])),
      milestones:Object.fromEntries([25,50,75,100].map(p=>{
        const reached=group.map(r=>r.milestone[p]).filter(Boolean);
        return [p,{reached:reached.length,atEntry:reached.filter(r=>r.trips===0).length,
          ...Object.fromEntries(['lv',...cumulativeKeys].map(k=>[k,summary(reached.map(r=>r[k]))])),
          cumulative:Object.fromEntries(cumulativeKeys.map(k=>[k,summary(reached.map(r=>r.cumulative[k]))]))}];
      })),materials:Object.fromEntries(materialIds.map(id=>[id,summary(observed.map(r=>r.byMaterial[id]??0))]))};
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const trials=Number(process.argv[2]??100), maxTrips=Number(process.argv[3]??2500);
  assert(Number.isInteger(trials)&&trials>=1&&Number.isInteger(maxTrips)&&maxTrips>=1);
  const ctx=setup(await loadLiveData());
  const seeds=Array.from({length:trials},(_,i)=>Math.imul(i+1,0x9e3779b9)>>>0);
  const o={trials,maxTrips,defeatsPerId:cap,bountyChance:ctx.data.worldRoutes.bountyChance,seedSequence:'imul(i+1,0x9e3779b9) >>> 0',
    catalogSize:ctx.catalog.size,all:summarize(seeds.map(seed=>campaign(ctx,seed,{maxTrips}))),
    excludingBounties:summarize(seeds.map(seed=>campaign(ctx,seed,{maxTrips,includesBounty:false})))};
  const result=JSON.stringify(o,null,2)+'\n';
  if(process.argv[4])writeFileSync(process.argv[4],result);
  else process.stdout.write(result);
}
