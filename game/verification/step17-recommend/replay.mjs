import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { canEquip,computeStats,equipmentAttackPreview,equipFromStorage,equipRecommended,gearDef,SLOTS,unequip } from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {skillWeaponBlock} from '../../js/growth.js';
import {formations} from '../star-winrate/measure.mjs';
import {expedition,legalRoute,standalone} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';

const [directory, oldModule, count='12']=process.argv.slice(2);
assert(directory&&oldModule&&Number(count)>0);
const {equipRecommended:oldRecommend}=await import(oldModule);
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin), hands=new Set(['weapon','offhand']);
const equips=g=>g.party.map(m=>Object.fromEntries(SLOTS.map(s=>[s,m.equip[s]?.uid??null])));
const ids=g=>g.party.flatMap(m=>Object.values(m.equip)).filter(Boolean).concat(g.storage.gear).map(x=>x.uid).sort((a,b)=>a-b);
const scores=(m)=>{
  const s=computeStats(data,m),p=equipmentAttackPreview(data,m,s);
  return {hp:s.hp,mp:s.mp,def:s.def,res:s.res,spd:s.spd,normal:(p.normal??0)+(p.subNormal??0),spell:p.spell??0,heal:p.heal??0};
};
const blocked=m=>[...new Set([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),m.loadout?.ultimate].filter(Boolean))]
 .filter(id=>data.skills.has(id)&&skillWeaponBlock(data,m,data.skills.get(id)));
const roleScore=(job,s)=> (job==='white_mage' ? 2.2*s.heal+.50*s.mp+.50*s.res+.18*s.hp :
 job==='black_mage' ? 1.65*s.spell+.42*s.mp+.55*s.res+.15*s.hp :
 job==='knight' ? .25*s.normal+.42*s.hp+.80*s.def+.70*s.res+.75*s.mp :
 1.3*s.normal+.20*s.hp+.25*s.mp+.26*s.def+.24*s.res+.45*s.spd);
function valid(old,g){
  assert.deepEqual(ids(g),ids(old),'equipment must be conserved');
  assert.equal(new Set(ids(g)).size,ids(g).length,'duplicate equipment');
  assert.equal(g.gold,old.gold);assert.deepEqual(g.items,old.items);
  assert.ok(g.party.every(m=>equipmentWeight(data,m)?.ok));
  for(const [i,m] of g.party.entries()) assert.ok(blocked(m).every(id=>blocked(old.party[i]).includes(id)),'must not disable a currently enabled equipped skill');
}
function recommend(g,fn){const x=structuredClone(g);for(const m of x.party)fn(data,x,m);return x;}
function layout(old,targets) {
  const x=structuredClone(old);
  for(const [i,m] of x.party.entries())for(const s of ['offhand',...SLOTS.filter(s=>s!=='offhand')])if((m.equip[s]?.uid??null)!==targets[i][s])unequip(data,x,m,s);
  for(const [i,m] of x.party.entries())for(const s of ['weapon',...SLOTS.filter(s=>s!=='weapon')]){
    const uid=targets[i][s];
    if(uid==null||m.equip[s]?.uid===uid)continue;
    const item=x.storage.gear.find(x=>x.uid===uid);
    if(!item||!canEquip(data,m,s,item).ok)return null;
    equipFromStorage(data,x,m,s,uid);
  }
  if(JSON.stringify(equips(x))!==JSON.stringify(targets))return null;
  try {valid(old,x)} catch{return null;}
  return x;
}
function manual(old,roleAware) {
  // Policy proxy, not observed human input. Two bounded passes over the existing warehouse.
  const x=structuredClone(old),order=roleAware?['white_mage','knight','black_mage','warrior','hunter','thief']:[];
  for(let pass=0;pass<2;pass++)for(const m of [...x.party].sort((a,b)=>order.indexOf(a.job)-order.indexOf(b.job)))for(const slot of SLOTS){
    const before=scores(m),originalBlocked=blocked(m);
    let best=null,bestScore=0;
    for(const item of x.storage.gear){
      const check=canEquip(data,m,slot,item);if(!check.ok)continue;
      const shadow=structuredClone(m);shadow.equip[slot]=item;if(check.returned)shadow.equip.offhand=null;
      if(blocked(shadow).some(id=>!originalBlocked.includes(id)))continue;
      const after=scores(shadow);
      const evalScore=roleAware ? roleScore(m.job,after)-roleScore(m.job,before) :
        // Manual retention: no categorical weapon switch; require visible gain without sacrificing max MP, RES or HP.
        (slot==='weapon'&&m.equip.weapon&&gearDef(data,m.equip.weapon).kind!==gearDef(data,item).kind)||
        after.mp<before.mp||after.res<before.res||after.hp<before.hp ? -Infinity :
        after.normal-before.normal+after.spell-before.spell+after.heal-before.heal+
        (after.hp-before.hp)*.2+(after.mp-before.mp)*.3+after.def-before.def+after.res-before.res;
      if(evalScore>bestScore+1e-8){best=item;bestScore=evalScore;}
    }
    if(best)equipFromStorage(data,x,m,slot,best.uid);
  }
  valid(old,x);
  return x;
}
const input=process.env.EQ17_LATE
  ? [[1,Number(process.env.EQ17_LATE),['map5_sealed_corridor'],'late']]
  : [[1,29,['map1_grassland','map2_white_quarry','map2_sluice_ruins']],[401,15,['map2_sluice_ruins','map1_old_road']]];
for(const [source,battle,sites,label=source] of input){
  const base=readFileSync(directory+'/town-'+label+'.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x)).find(x=>x.battle===battle)?.game;
  assert(base,'missing selected town checkpoint');
  const prior=recommend(base,oldRecommend), current=recommend(base,equipRecommended), p=equips(prior),n=equips(current);
  const mix=weapon=>layout(base,p.map((row,i)=>Object.fromEntries(SLOTS.map(s=>[s,hands.has(s)===weapon?n[i][s]:row[s]]))));
  const arms={prior,current,weaponOnly:mix(true),nonWeaponOnly:mix(false),unchanged:base,manual:manual(base,false),roleAware:manual(base,true)};
  for(const [arm,g] of Object.entries(arms)){
    if(!g){console.log(JSON.stringify({source,battle,arm,skip:'mixed layout violates ownership, weapon, weight or skill constraints'}));continue;}
    valid(base,g);
    const stats=g.party.map((m,i)=>({member:m.id,job:m.job,stats:scores(m),blocked:blocked(m),
      changes:Object.entries(m.equip).filter(([s,x])=>x?.uid!==base.party[i].equip[s]?.uid).map(([s,x])=>[s,base.party[i].equip[s]?.id??null,x?.id??null,x?.uid??null])}));
    console.log(JSON.stringify({source,battle,arm,stats}));
    const snapshot={game:g,partySeed:source,stage:'S1',profile:'standard',composition:'balanced'};
    for(const id of sites){
      const site=data.worldRoutes.nodes.find(n=>n.id===id);assert(site);
      const pool=formations(data,site,Number(count),1700);
      for(const role of ['normal','strong','midboss','boss'])for(const [i,f] of pool[role].slice(0,Number(count)).entries()){
        const seed=seedFor('step17',source,id,role,i);
        const r=standalone(data,snapshot,site,f,role,seed,80);
        console.log(JSON.stringify({source,battle,arm,kind:'battle',id,role,seed,result:r.outcome,questions:r.questions,rounds:r.rounds,
          hpSpent:r.hpSpent,mpSpent:r.mpSpent,initialDamagePct:r.initialDamagePct,knockouts:r.knockouts,endingKnockouts:r.endingKnockouts}));
      }
      // Native legal travel and settlement, at most the approximately early route length.
      const route=legalRoute(live,g,site);
      if(!route){console.log(JSON.stringify({source,battle,arm,kind:'expedition',id,skip:'no legal route'}));continue;}
      for(let i=0;i<Math.max(4,Math.ceil(Number(count)/2));i++){
        const seed=seedFor('step17-trip',source,id,i);
        const r=expedition(live,snapshot,site,seed,80,{route,maxBattles:25});
        console.log(JSON.stringify({source,battle,arm,kind:'expedition',id,seed,result:r.outcome,questions:r.questions,rounds:r.rounds,
          targetBattles:r.targetBattles,bossReached:r.bossReached,bossWon:r.bossWon,hpSpent:r.hpSpent,mpSpent:r.mpSpent,knockouts:r.knockouts,path:r.path}));
      }
    }
  }
}
