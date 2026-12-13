// Focused STEP6 diagnostics only. Reads published main and real STEP5 trajectories, never edits game values.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { expedition,readSnapshots } from '../difficulty-step5/replay.mjs';
import { runBattle,seedFor } from '../difficulty-step5/replay-combat.mjs';
import { formations,prepareBenchmarkEnemies } from '../star-winrate/measure.mjs';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';
import { encounterStatsForRun,pinEnemyStatPreview } from '../../js/encounter-stat-preview.js';
import { createBattle } from '../../js/battle.js';
import { maxHp,maxMp,canEquip,computeStats,equipFromStorage,gearDef } from '../../js/character.js';
import { itemShopStock,buyItem } from '../../js/town.js';

export const PRIORITY_SITES=Object.freeze({
  5:{site:'map5_sealed_corridor',targets:{midboss:'map5_seal_gramus'}},
  6:{site:'map5_central_elevator',targets:{boss:'map5_tower_arkon'}},
  7:{site:'map5_sector_zero',targets:{midboss:'map5_null_orthez',boss:'map5_null_azravel'}},
});
export const TESTED_STATS=Object.freeze(['str','mag','spd']);
const baseline={arm:'current'};
const prepArms=[{arm:'opening-guard',guardOpening:true},{arm:'boss-first',prioritizeBoss:true},{arm:'paid-supplies',supplies:true}];
export function matchedLineages(input,star,maxLineages=Infinity) {
  const eligible=input.filter(s=>s.star===star&&s.profile==='standard'&&s.composition==='balanced'&&!s.diary&&
    s.source?.policy==='main'&&s.source?.kind==='natural-town'&&!s.source?.synthetic);
  return [...new Set(eligible.map(s=>s.partySeed))]
    .map(seed=>{
      const group=eligible.filter(s=>s.partySeed===seed).sort((a,b)=>a.metrics.battles-b.metrics.battles);
      return {seed,seedIndex:group[0].source.seedIndex,S1:group.find(s=>s.stage==='S1'),S2:group.find(s=>s.stage==='S2')};
    })
    .filter(p=>p.S1&&p.S2&&p.S2.metrics.battles>=p.S1.metrics.battles)
    .sort((a,b)=>a.seedIndex-b.seedIndex||a.seed-b.seed).slice(0,maxLineages);
}
export function applyPriorityStat(enemies,id,field,ratio) {
  assert(TESTED_STATS.includes(field)&&ratio>0&&ratio<=1);
  const enemy=enemies.find(x=>x.monsterId===id&&x.boss&&!x.bounty);
  if(!enemy)return null;
  const before=enemy[field];
  assert(Number.isFinite(before)&&before>0);
  const after=Math.max(1,Math.round(before*ratio));
  enemy[field]=after;
  if(enemy.baseStats)enemy.baseStats={...enemy.baseStats,[field]:after};
  return {field,id,before,after};
}
const sum=(xs)=>xs.reduce((a,b)=>a+b,0);
export function ownedDefenseArms(data,group){
  const out=[];
  for(const [i,old] of group.S1.game.party.entries()) {
    const now=group.S2.game.party[i];
    if(now.job!==old.job)continue;
    for(const slot of ['body','offhand','head','arm','cloak','accessory1','accessory2']){
      const before=old.equip[slot],after=now.equip[slot];
      if(!before||!after||before.uid===after.uid)continue;
      const held=group.S2.game.storage.gear.find(x=>x.uid===before.uid);
      if(!held||gearDef(data,held).slot==='weapon'||!canEquip(data,now,slot,held).ok)continue;
      out.push({arm:'s1-defense-'+i+'-'+slot,defense:{i,slot,uid:held.uid},stage:'S2'});
    }
  }
  return out;
}
function swapOwnedDefense(data,g,{i,slot,uid}){
  const member=g.party[i],before=member.equip[slot],after=g.storage.gear.find(x=>x.uid===uid);
  const stat=m=>{const q=computeStats(data,m);return {def:q.def,res:q.res,hp:q.hp,mp:q.mp};};
  const gear=x=>({id:x.id,uid:x.uid,name:gearDef(data,x).name,enh:x.enh,affixes:x.affixes});
  const from=stat(member);
  equipFromStorage(data,g,member,slot,uid);
  return {i,slot,before:gear(before),after:gear(after),from,to:stat(member)};
}
export function paidRestock(data,g,departureFee=0) {
  const stock=new Map(itemShopStock(data,g).map(x=>[x.item.id,x]));
  const paid=[],initial=g.gold;
  // Fixed, affordable policy; increases existing stock up to these limits, never grants items.
  for(const [id,target] of [['potion',10],['ether',10],['revive_salts',6]]) {
    const item=stock.get(id),had=g.items[id]??0;
    if(!item)continue;
    const n=Math.max(0,Math.min(target-had,Math.floor((g.gold-departureFee)/item.price)));
    if(n<1)continue;
    const bought=buyItem(data,g,id,n);
    paid.push({item:id,count:bought,gold:bought*item.price});
  }
  assert.equal(initial-g.gold,sum(paid.map(x=>x.gold)));
  return paid;
}
function restoreParty(data,g,clearAilments) {
  for(const m of g.party) {
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    if(clearAilments){m.persist=[];m.persistState={};}
  }
}
function meta(s,role,id,seed,check,arm,accuracy) {
  return {star:s.star,stage:s.stage,partySeed:s.partySeed,seedIndex:s.source.seedIndex,battleCount:s.metrics.battles,
    jobIds:s.game.party.map(x=>x.job),role,targetEnemy:id,siteId:PRIORITY_SITES[s.star].site,seed,check,arm,accuracy};
}
function moddedArms(target,ratio) {return TESTED_STATS.map(field=>({arm:field+'-'+Math.round((1-ratio)*100),field,ratio,target}));}
function flags(x) {return {priorityDiagnostic:{guardOpening:x.guardOpening??false,prioritizeBoss:x.prioritizeBoss??false}};}
function standalone(data,s,node,formation,role,id,seed,arm,accuracy) {
  const g=structuredClone(s.game); g.gold=s.goldSpendable??g.gold;
  const paid=arm.supplies?paidRestock(data,g):[];
  const defenseSwap=arm.defense?swapOwnedDefense(data,g,arm.defense):null;
  restoreParty(data,g,true);
  const enemies=prepareBenchmarkEnemies(formation.foes,{...activeWorldEnemyCombatRules(data),dungeonId:node.id,floor:formation.floor});
  const changed=arm.field?applyPriorityStat(enemies,id,arm.field,arm.ratio):null;
  assert(!arm.field||changed,'target stat candidate did not hit authored encounter');
  const battle=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false});
  const op=runBattle(data,g,battle,seed,accuracy/100,'standard',flags(arm));
  return {...meta(s,role,id,seed,'full',arm.arm,accuracy),floor:formation.floor,season:formation.season,changed,paid,defenseSwap,
    opponentHpRemainingPct:100*sum(battle.enemies.map(e=>Math.max(0,e.hp)))/sum(enemies.map(e=>e.maxHp)),
    ...op};
}
function routeProbe(data,s,node,seed,arm,accuracy) {
  const probes=[],paid=[],changedRows=[],targetConfig=PRIORITY_SITES[s.star].targets;
  const result=expedition(data,s,node,seed,accuracy,{diagnostic:{
    prepareTown(g,fee){if(arm.supplies)paid.push(...paidRestock(data,g,fee));},
    before(c){
      if(!c.here||!targetConfig[c.role])return undefined;
      if(arm.field&&targetConfig[c.role]===arm.target){
        const change=applyPriorityStat(c.battle.enemies,arm.target,arm.field,arm.ratio);
        assert(change,'target stat candidate did not match native route floor');changedRows.push(change);
      }
      // Counterfactual: apply HP/MP repair only, keeping incoming battle engine and remaining stock.
      if(arm.arm==='current')probes.push({role:c.role,input:structuredClone(c.game),battle:structuredClone(c.battle),
         answerSeed:c.battleAnswerSeed,data:c.data,floor:c.run.floor,season:c.run.worldSeason});
      return flags(arm);
    },
    after(c,obs){
      if(arm.arm==='current'&&c.here&&targetConfig[c.role]){
        const p=probes.at(-1);assert.equal(p.role,c.role);p.obs=obs;
      }
    },
  }});
  const row={...meta(s,'route',arm.target??null,seed,'expedition',arm.arm,accuracy),...result,paid,changedRows};
  const probesOut=probes.map(p=>{
    const id=targetConfig[p.role];
    const g=p.input;
    restoreParty(p.data,g,false);
    const healed=runBattle(p.data,g,p.battle,p.answerSeed,accuracy/100,'standard',flags(baseline));
    return [
      {...meta(s,p.role,id,seed,'observed-arrival','current',accuracy),floor:p.floor,season:p.season,...p.obs},
      {...meta(s,p.role,id,seed,'observed-arrival','hp-mp-restored',accuracy),floor:p.floor,season:p.season,...healed},
    ];
  }).flat();
  return [row,...probesOut];
}
async function cli(){
  const {values:v,positionals}=parseArgs({allowPositionals:true,options:{
    out:{type:'string'},stars:{type:'string',default:'5,6,7'},seeds:{type:'string',default:'12'},'route-seeds':{type:'string',default:'2'},salt:{type:'string',default:'6226'},
    lineages:{type:'string',default:'4'},ratio:{type:'string',default:'0.85'},accuracy:{type:'string',default:'80'},
    arms:{type:'string',default:'all'},
    mode:{type:'string',default:'both'}, 'route-arms':{type:'string',default:'current,opening-guard,boss-first,paid-supplies'},
  }});
  const [snapshots]=positionals;assert(snapshots&&v.out,'usage: priority.mjs ALL.jsonl[.gz] --out TRIALS.jsonl [--stars 5,6,7]');
  const stars=v.stars.split(',').map(Number),n=Number(v.seeds),r=Number(v['route-seeds']),max=Number(v.lineages),ratio=Number(v.ratio),accuracy=Number(v.accuracy),salt=Number(v.salt);
  assert(stars.every(s=>PRIORITY_SITES[s])&&[n,r,max].every(x=>Number.isSafeInteger(x)&&x>0)&&ratio>0&&ratio<=1&&[60,80,100].includes(accuracy)&&Number.isSafeInteger(salt)&&salt>=0);
  assert(['both','battle','expedition'].includes(v.mode));
  const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);const data=encounterStatsForRun(live,pin);
  const allowArm=x=>v.arms==='all'?!x.defense:v.arms.split(',').includes(x.arm)||(v.arms.split(',').includes('s1-defense')&&Boolean(x.defense));
  const states=readSnapshots(snapshots),stream=createWriteStream(v.out);
  let rows=0;
  const out=async row=>{rows++;if(!stream.write(JSON.stringify({...row,salt})+'\n'))await once(stream,'drain');};
  try {
    for(const star of stars){
      const cfg=PRIORITY_SITES[star],node=live.worldRoutes.nodes.find(n=>n.id===cfg.site),groups=matchedLineages(states,star,max);
      assert(node&&!node.pending&&node.rank===star&&groups.length,'missing priority site or matched S1/S2 lines '+star);
      const pools=formations(data,node,n,salt===6226?0x26:salt);
      for(const group of groups){
        for(const s of [group.S1,group.S2]){
          if(v.mode!=='expedition')for(const [role,id] of Object.entries(cfg.targets)){
            const sample=pools[role].filter(f=>f.foes.some(e=>e.monsterId===id&&e.boss&&!e.bounty));
            assert.equal(sample.length,n,'replay failed to locate expected native fixed battle samples: '+id);
            for(const [i,f] of sample.entries()) for(const arm of [baseline,...prepArms,...moddedArms(id,ratio),...(star===7&&s.stage==='S2'?ownedDefenseArms(data,group):[])].filter(allowArm))
              await out(standalone(data,s,node,f,role,id,seedFor(salt,siteId(node),role,i),arm,accuracy));
          }
          if(v.mode!=='battle')for(let i=0;i<r;i++){
            const routeArms=[baseline,...prepArms,...Object.values(cfg.targets).flatMap(t=>moddedArms(t,ratio))]
              .filter(x=>v['route-arms'].split(',').includes(x.arm));
            for(const arm of routeArms)
              for(const row of routeProbe(live,s,node,seedFor(salt,siteId(node),'route',i),arm,accuracy))await out(row);
          }
        }
        console.error(JSON.stringify({star,partySeed:group.seed,s1:group.S1.metrics.battles,s2:group.S2.metrics.battles,rows}));
      }
    }
  } finally {stream.end();await once(stream,'finish');}
}
const siteId=node=>node.id;
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await cli();
