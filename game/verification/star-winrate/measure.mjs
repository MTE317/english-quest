// Verification only. Never imported by browser gameplay.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canEquip,gearDef,makeGear,maxHp,maxMp,computeStats,gainXp} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,learnedSkillLevel,skillMaxLevel,commonBlock,learnCommon,capacity,usedCapacity,changeJob} from '../../js/growth.js';
import {gainAp} from '../../js/ap.js';
import {itemShopStock,buyItem} from '../../js/town.js';
import {workshopEnhanceCap} from '../../js/facilities.js';
import {dropRefreshPool,dropRefreshRole} from '../../js/drop-refresh.js';
import {introTrialRow,introTrialDefinition,INTRO_EQUIPMENT_V1} from '../../js/intro-equipment-trial.js';
import {withCraftFixedEffects} from '../../js/individual-equipment.js';
import {dropMintDefinition} from '../../js/drop-refresh-lineup.js';
import {craftAccess} from '../../js/craft-access.js';
import {commonAffixV2Candidates,affixV2CommonBasis,affixV2Sample,AFFIX_V2,MND_AFFIX_GENERATION,ON_HIT_AFFIX_GENERATION} from '../../js/affix-rulebook-v2.js';
import {RARITY_FIRST,RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,finishBattle,battleRewards,targetKind} from '../../js/battle.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks,recoverAfterBattle} from '../../js/dungeon.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {chooseAction,prepareNextBattle,rngFor} from '../../../sim/balance.mjs';

export const spec=JSON.parse(readFileSync(new URL('spec.json',import.meta.url),'utf8'));
export const profiles=spec.levels.flatMap((levels,i)=>levels.map((lv,s)=>({star:i+1,stage:s,id:'S'+s,lv,ap:spec.ap[i][s],...spec.stages[s]})));
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
const seedFor=(...v)=>hash(v.join(':'));
const seasons=['spring','summer','autumn','winter'];
const order=['weapon','body','offhand','head','arm','cloak','accessory1','accessory2'];
const preferredKinds={bard:['party_buff','ally_buff','cure','attack','passive'],warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],thief:['attack','status','debuff','passive'],hunter:['attack','debuff','status','passive'],black_mage:['attack','passive','debuff']};
const useful={bard:['SPD','MP','MP_SAVE','ALL_STATUS_RES','HP'],warrior:['STR','CRT','HP','DEF','SPD'],knight:['DEF','HP','RES','STR','ALL_STATUS_RES'],white_mage:['MND','HEAL_POWER','MP','MP_SAVE','RES','HP'],thief:['DEX','SPD','CRT','LUK','HP'],hunter:['DEX','STR','CRT','SPD','HP'],black_mage:['MAG','MP','MP_SAVE','CRT','RES','HP']};
function learnSkills(d,m,budget){
  m.ap=budget;
  const pref=preferredKinds[m.job]??['attack','heal','heal_all','status','cure','cure_all','party_buff','passive'];
  const priority=s=>s.isFinal?100:(pref.includes(s.kind)?pref.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
  const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
  // Learn available skills, then buy upgrades (also unlocking prerequisites), then common passives.
  for(let guard=0;guard<500;guard++){
    const learn=skills.find(s=>!learnBlock(d,m,s));
    if(learn){learnAndEquipSkill(d,m,learn.id);continue;}
    const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));
    if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}
    break;
  }
  if(skills.every(s=>learnedSkillLevel(m,s)>=skillMaxLevel(s))){
    for(const node of d.commonTree??[])if(!commonBlock(d,m,node))learnCommon(d,m,node.id);
  }
  assert(m.ap>=0);
  const used=usedCapacity(d,m),cap=capacity(d,m);
  assert(used.actions<=cap.actions&&used.passives<=cap.passives);
}
function rarityAt(p,index,count){
  const q=((index+.5)/Math.max(count,1))*100;
  let n=0;return p.rarities.find(x=>q<(n+=x[1]))?.[0]??p.rarities.at(-1)[0];
}
export function makeFixtureGear(d,g,m,def,r,enh,p,seed){
  const config=d.balance.loot_refresh.rarityFirst, gen=d.dropRefreshRoleIdentityVersion;
  const recipe=craftAccess(d,def)?.recipe, identity=d.dropRefreshFixedIdentity?.get(def.id),role=d.dropRefreshLineups?.get(gen)?.get(def.id);
  const fixed={...identity,...recipe?.fixedEffects,...role?.fixed};
  const row=introTrialRow(d,def.id);
  let selected=withCraftFixedEffects(dropMintDefinition(d,def,gen),fixed);
  if(row)selected=introTrialDefinition(selected,row);
  if(d.affixV2?.randomMnd)selected={...selected,mndAffixGeneration:MND_AFFIX_GENERATION};
  if(d.affixV2?.randomOnHit)selected={...selected,onHitAffixGeneration:ON_HIT_AFFIX_GENERATION};
  const affixes={},origins={},positions={};
  let pool=commonAffixV2Candidates(d,selected);
  const rng=rngFor(seed), wanted=Math.round(r*p.useful);
  const good=x=>(useful[m.job]??['HP','MP','STR','MAG','DEX','MND','RES','DEF','SPD','ALL_STATUS_RES','STATUS_RATE']).includes(x.id);
  if(new Set(pool.map(x=>x.family)).size<r)return null;
  for(let i=0;i<r;i++){
    const candidates=pool.filter(x=>i<wanted?good(x):!good(x));
    const list=candidates.length?candidates:pool;
    const a=list[Math.floor(rng()*list.length)];
    if(a.numeric){
      const position=.35+.4*rng(),basis=affixV2CommonBasis(d,selected,a,'common');
      affixes[a.id]=affixV2Sample(basis,()=>position,d.balance.loot_refresh.affixMultiplier);
      if(basis.max>basis.min)positions[a.id]=position;
    }else affixes[a.id]=a.min;
    origins[a.id]='common';pool=pool.filter(x=>x.family!==a.family);
  }
  const gear=makeGear(g,def.id,{rarity:RARITY_FIRST_IDS[r],enh,affixes,affixOrigins:origins,affixGeneration:AFFIX_V2,effectSchema:AFFIX_V2,
    armorRulesGeneration:def.armorStatus?1:undefined,affixContext:{source:'drop',workshopMultiplier:d.balance.loot_refresh.affixMultiplier,rawIncludes:['star','rarity','workshop'],
      ...(selected.mndAffixGeneration?{mndAffixGeneration:selected.mndAffixGeneration}:{}),...(selected.onHitAffixGeneration?{onHitAffixGeneration:selected.onHitAffixGeneration}:{})}});
  Object.assign(gear,{dropRefresh:true,dropRarityGeneration:RARITY_FIRST,dropRarityFill:config.gapFill[r],dropRarityEnhance:config.enhanceGapPerLevel,dropRarityStarOneBase:config.starOneWeaponBase,affixPositions:positions});
  if(row)gear.introEquipmentTrial=INTRO_EQUIPMENT_V1;
  else{
    if(recipe?.weaponBase!=null)gear.craftWeaponBase=recipe.weaponBase;
    if(Object.keys(fixed).length)gear.craftFixedEffects=fixed;
    const mul=(def.dropBaseMultiplier??1)*(role?.baseMultiplier??1);
    if(mul!==1)gear.dropBaseMultiplier=mul;
    if(role?.name)gear.dropLineupName=role.name;
    if(role?.element)gear.dropLineupElement=role.element;
    if(def.slot==='accessory'&&role?.baseMultiplier!==undefined&&role.baseMultiplier!==1)gear.dropLineupAccessoryMultiplier=role.baseMultiplier;
  }
  return gear;
}
function stock(d,g){
  const shop=itemShopStock(d,g).map(x=>x.item);
  g.items={};
  for(const [effect,count] of [['heal_hp',6],['heal_mp',6],['revive_pct',2]]){
    const it=shop.filter(x=>x.effect===effect).sort((a,b)=>Number(b.value)-Number(a.value)||a.id.localeCompare(b.id))[0];
    if(it)g.items[it.id]=count;
  }
  for(const it of shop.filter(x=>x.effect==='cure_status'))g.items[it.id]=1;
}
export function fixture(d,p,{fixedGrowth=false,supplies="shop"}={}){
  const s=profiles.find(x=>x.star===p.star&&x.stage===2);
  const growth=fixedGrowth?s:p;
  const specs = defaultPartySpecs(d).map((member, i) => ({ ...member, job: spec.jobs[i] }));
  const g = createNewGame(d, specs.map((m,i)=>d.jobsById.get(m.job)?.tier==='base'?m:defaultPartySpecs(d)[i]));
  if(specs.some((s,i)=>s.job!==g.party[i].job)){
    for(const tier of JOB_ARENA_TIERS)grantArenaJobs(d,g,tier.id);
    for(const [i,s] of specs.entries())if(s.job!==g.party[i].job){
      g.party[i].equip=Object.fromEntries(Object.keys(g.party[i].equip).map(slot=>[slot,null]));
      g.gold=1e9;changeJob(d,g,i,s.job);
    }
  }
  if(d.ranks?.length) g.rank=d.ranks.find(r=>r.facilityCap>=p.star)?.id??d.ranks.at(-1).id;
  const entry=p.star===1&&p.stage===0, gearStar=Math.max(1,p.star+p.offset);
  const defs=entry?[]:dropRefreshPool(d,gearStar).flatMap(x=>x.defs).sort((a,b)=>Number(!introTrialRow(d,a.id))-Number(!introTrialRow(d,b.id))||Number(!!a.recipeId)-Number(!!b.recipeId)||a.id.localeCompare(b.id));
  const picks=[];
  for(const m of g.party){
    m.lv=growth.lv;m.xp=0;learnSkills(d,m,growth.ap);
    if(!entry){
      const weaponKind=m.equip.weapon?gearDef(d,m.equip.weapon).kind:d.jobsById.get(m.job).startWeapon;
      const armorWeight=d.jobsById.get(m.job).startArmorWeight;
      for(const slot of order)m.equip[slot]=null;
      for(const slot of order){
        if(slot==='offhand'&&m.job!=='knight')continue;
        const type=slot==='offhand'?'shield':slot.startsWith('accessory')?'accessory':slot;
        const candidates=defs.filter(a=>a.slot===type&&(type!=='weapon'||a.kind===weaponKind)&&(!['body','head','arm'].includes(slot)||a.armorWeight===armorWeight))
          .filter(a=>!a.unique&&!(slot==='accessory2'&&a.id===m.equip.accessory1?.id));
        // Choose the same legal brand at every rarity; low weight can leave slots empty.
        for(const def of candidates){
          const probe=makeFixtureGear(d,g,m,def,0,0,p,0);
          if(probe&&canEquip(d,m,slot,probe).ok){m.equip[slot]=probe;picks.push({m,slot,def});break;}
        }
        if(slot==='weapon'||slot==='body')assert(m.equip[slot],m.job+' '+slot+' missing at star '+gearStar);
      }
    }
  }
  // A deterministic permutation distributes the rarity mix across all occupied slots.
  const permutation=picks.map((_,i)=>i).sort((a,b)=>seedFor('mix',p.star,a)-seedFor('mix',p.star,b));
  permutation.forEach((idx,i)=>{
    const {m,slot,def}=picks[idx],r=rarityAt(p,i,picks.length),enh=p.enh[i%p.enh.length];
    const gear=makeFixtureGear(d,g,m,def,r,enh,p,seedFor('affix',p.star,p.stage,m.id,slot));
    assert(gear&&canEquip(d,m,slot,gear).ok,'illegal gear: '+def.id);
    m.equip[slot]=gear;
  });
  for(const m of g.party){
    assert(equipmentWeight(d,m)?.ok!==false,'overweight: '+m.job);
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  assert(["shop","starter","starter-budget"].includes(supplies),"unknown supplies policy");
  if(supplies==="shop")stock(d,g);
  const beforeShop=g.gold;
  if(supplies==="starter-budget"){
    const shop=itemShopStock(d,g);
    for(const [effect,count] of [['heal_hp',6],['heal_mp',6],['revive_pct',2]]){
      const choice=shop.filter(x=>x.item.effect===effect).sort((a,b)=>a.price-b.price||a.item.id.localeCompare(b.item.id))[0];
      if(choice&&g.gold>=choice.price) buyItem(d,g,choice.item.id,count);
    }
    for(const {item,price} of shop.filter(x=>x.item.effect==='cure_status').sort((a,b)=>a.price-b.price||a.item.id.localeCompare(b.item.id)))
      if(g.gold>=price) buyItem(d,g,item.id,1);
  }
  return {game:g,profile:p,fixedGrowth,supplies,items:{...g.items},goldSpent:beforeShop-g.gold,workshopCap:workshopEnhanceCap(d,g),snapshot:g.party.map(m=>({job:m.job,lv:m.lv,apSpent:growth.ap-m.ap,apLeft:m.ap,skills:m.learned.map(id=>[id,learnedSkillLevel(m,d.skills.get(id))]),loadout:m.loadout,common:m.common,stats:computeStats(d,m),weight:equipmentWeight(d,m),gear:Object.fromEntries(Object.entries(m.equip).filter(([,a])=>a).map(([k,a])=>[k,{id:a.id,star:gearDef(d,a).star,rarity:a.rarity,enh:a.enh,affixes:a.affixes}]))}))};
}
const roleOrder=['normal','strong','midboss','boss','bounty'];
const classify=(d,foes)=>roleOrder[Math.max(...foes.map(e=>roleOrder.indexOf(dropRefreshRole(d,e))))];
export function formations(d,node,n,salt=0){
  const rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id);
  const ordinary=rows.filter(x=>x.worldEncounter?.formation);
  const fixed=rows.filter(x=>x.worldFixedEncounter);
  const pools=Object.fromEntries(roleOrder.map(r=>[r,[]]));
  const take=(foes,row,seed,season)=>{const r=classify(d,foes);if(pools[r])pools[r].push({foes,seed,season,floor:row.floor});};
  for(let i=0;i<n*12&&ordinary.length&&(pools.normal.length<n||pools.strong.length<n);i++){
    const seed=seedFor(node.id,'ordinary',salt,i),rng=rngFor(seed),row=ordinary[i%ordinary.length],season=seasons[i%4];
    const foes=makeEncounter(d,node.id,row.floor,rng,{season,elites:true});
    const r=classify(d,foes);if(pools[r]?.length<n)take(foes,row,seed,season);
  }
  for(const row of fixed)for(let i=0;i<n;i++){
    const seed=seedFor(node.id,'fixed',salt,row.floor,i);
    take(makeEncounter(d,node.id,row.floor,rngFor(seed),{boss:true,season:seasons[i%4]}),row,seed,seasons[i%4]);
  }
  for(const option of node.bounties??[])for(let i=0;i<n;i++){
    const seed=seedFor(node.id,option.id,salt,i),season=seasons[i%4],row=rows.find(x=>x.floor===option.floors[i%option.floors.length]);
    assert(row,'bounty floor missing');
    take(makeWorldBountyOffer(d,node.id,row,option,season,rngFor(seed)).enemies,row,seed,season);
  }
  return pools;
}
export function prepareBenchmarkEnemies(foes,combat){
  const enemies=structuredClone(foes);
  if(combat) {
    applyEnemyTacticsForRun(combat,enemies);
    applyScopedBossBasicAttacks(combat,enemies);
  }
  return enemies;
}
function battle(d,g,foes,seed,first=true,combat=null){
  const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(foes,combat),seed,firstBattle:first,canFlee:false});
  const answer=rngFor(seed^0x5f3759df);let ticks=0,questions=0,correct=0,blocked=0;
  while(!b.result&&ticks++<1500&&questions<400){
    if(!nextTurn(d,g,b))break;
    if(!prepareQuizAction(d,g,b))continue;
    const i=b.turn.i,o=actionOptions(d,g,b,i);
    let action=chooseAction(d,g,b,o,{supportAware:true});
    if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))action={type:'redesignGuard'};
    else if(o.ultimate&&!o.ultimate.reason&&o.ultimate.skill.kind==='attack'&&['attack','skill'].includes(action.type)){
      const u={type:'skill',skillId:o.ultimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0)};
      if(['enemy','enemies'].includes(targetKind(d,u,g.party[i],b)))action=u;
    }
    setPending(b,action,{wordId:'winrate-verification'});
    const ok=answer()<spec.accuracy;correct+=Number(ok);questions++;
    const result=resolvePending(d,g,b,ok);if(result?.blocked)blocked++;
  }
  const win=b.result==='win';
  if(win)finishBattle(d,g,b);
  return {win,timeout:!['win','lose'].includes(b.result),rounds:b.round,questions,correct,blocked,ko:g.party.filter(m=>m.hp<=0).length,
    hp:g.party.reduce((a,m)=>a+Math.max(0,m.hp),0)/g.party.reduce((a,m)=>a+maxHp(d,m),0),
    mp:g.party.reduce((a,m)=>a+Math.max(0,m.mp),0)/g.party.reduce((a,m)=>a+maxMp(d,m),0),b};
}
function summarize(a,target){
  if(!a.length)return {n:0,wins:null,winPct:null,target,delta:null};
  const wins=a.filter(x=>x.win),n=a.length,p=wins.length/n,z=1.96,mid=(p+z*z/(2*n))/(1+z*z/n),half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n);
  return {n,wins:wins.length,winPct:p*100,target,delta:target==null?null:p*100-target,ci95:[Math.max(0,mid-half)*100,Math.min(1,mid+half)*100],
    timeouts:a.filter(x=>x.timeout).length,blocked:a.reduce((v,x)=>v+(x.blocked??0),0),rounds:mean(a.map(x=>x.rounds)),winRounds:mean(wins.map(x=>x.rounds)),questions:mean(a.map(x=>x.questions)),
    hp:mean(a.map(x=>x.hp)),mp:mean(a.map(x=>x.mp)),ko:mean(a.map(x=>x.ko)),medicine:mean(a.map(x=>x.medicine))};
}
const usedItems=(a,b)=>Object.entries(a).reduce((n,[k,v])=>n+Math.max(0,v-(b[k]??0)),0);
function adjusted(foes,patch,role){
  if(!patch)return foes;
  const m=patch[role]??{};
  return foes.map(e=>{
    const out=structuredClone(e);
    for(const k of ['str','mag','def','res','spd'])if(m[k]!=null)out[k]=Math.max(1,Math.round(e[k]*m[k]));
    if(m.hp!=null)out.hp=out.maxHp=Math.max(1,Math.round(e.maxHp*m.hp));
    return out;
  });
}
export function routeEliteAllowance(data,seen) {
  return Math.max(0,(data.monsterElites?.maxPerExpedition??data.balance.dungeon?.elite_max_per_run??Infinity)-seen);
}
function isNamedStrong(data,enemy){
  return data.monsterMaterialDrops?.drops.get(enemy.monsterId)?.role==='strong';
}
function expedition(d,setup,node,seed,patch,rules){
  const g=structuredClone(setup.game),initial={...g.items},rows=d.dungeonFloors.filter(r=>r.dungeonId===node.id);
  const rng=rngFor(seed),season=seasons[seed%4];let result=null,rounds=0,questions=0,blocked=0,battles=0,bossReached=false,bossEntry=null,midbossEntry=null,elitesSeen=0;
  for(const row of rows)for(let i=0;i<row.battles;i++){
    if(result&&!result.win)break;
    if(result)prepareNextBattle(d,g);
    const boss=Boolean(row.lastBattleIsBoss&&i===row.battles-1);
    const foes=makeEncounter(d,node.id,row.floor,rng,{boss,season,elites:!boss,maxElites:routeEliteAllowance(d,elitesSeen)});
    elitesSeen+=foes.filter(e=>e.eliteId).length;
    const role=classify(d,foes);
    if(role==='boss'||role==='midboss'){
      const entry={hp:g.party.reduce((a,m)=>a+Math.max(0,m.hp),0)/g.party.reduce((a,m)=>a+maxHp(d,m),0),mp:g.party.reduce((a,m)=>a+Math.max(0,m.mp),0)/g.party.reduce((a,m)=>a+maxMp(d,m),0)};
      if(role==='boss'){bossReached=true;bossEntry??=entry;}else midbossEntry??=entry;
    }
    result=battle(d,g,adjusted(foes,patch,role),seedFor(seed,row.floor,i),!battles++,{...rules,dungeonId:node.id,floor:row.floor});
    rounds+=result.rounds;questions+=result.questions;blocked+=result.blocked;
    if(result.win){
      const rewards=battleRewards(d,g,result.b,{dungeonId:node.id});
      g.party.forEach((m,j)=>{gainXp(d,m,rewards.xp[j]);gainAp(d,m,rewards.ap[j]);});
      recoverAfterBattle(d,g);
    }
  }
  assert(result,'empty route '+node.id);
  return {...result,b:undefined,rounds,questions,blocked,medicine:usedItems(initial,g.items),battles,bossReached,bossEntry,midbossEntry,elitesSeen};
}
export async function run({stars=[1,2,3,4,5,6,7,8],n=12,routes=3,fixedGrowth=false,patch=null,salt=0,overrides=null,stages=[0,1,2,3,4],supplies="shop",roles=roleOrder,sites=null}={}){
  const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
  const d=encounterStatsForRun(live,pin);
  if(overrides) {
    const map=new Map(d.encounterStatsByStar);
    for(const [star,rows] of Object.entries(overrides)) map.set(Number(star),new Map([...map.get(Number(star))??[],...Object.entries(rows)]));
    d.encounterStatsByStar=map;
  }
  const rules=activeWorldEnemyCombatRules(d);

  const report={spec,supplies,stages,enemyStatRevisions:pin.enemyStatRevisions,fixtures:[],sites:[],summary:[],future:[]};
  for(const star of stars){
    const nodes=d.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending&&(!sites||sites.includes(x.id))&&d.dungeonFloors.some(r=>r.dungeonId===x.id));
    if(!nodes.length||star===8){report.future.push({star,reason:'未実測・将来用'});continue;}
    const setups=profiles.filter(p=>p.star===star&&stages.includes(p.stage)).map(p=>fixture(d,p,{fixedGrowth,supplies}));
    report.fixtures.push(...setups.map(({game,...x})=>x));
    const bags=new Map();
    const targets=spec.targets[star<=3?'early':'late'];
    for(const node of nodes){
      const pools=roles.length?formations(d,node,n,salt):{};
      for(const setup of setups){
        const stage=setup.profile.stage;
        for(const role of roles){
          const samples=pools[role].map(({foes,seed,floor})=>{
            const g=structuredClone(setup.game),r=battle(d,g,adjusted(foes,patch,role),seed,true,{...rules,dungeonId:node.id,floor});
            return {...r,b:undefined,medicine:usedItems(setup.game.items,g.items),namedStrong:role==='strong'&&foes.some(e=>isNamedStrong(d,e))};
          });
          const key=stage+':'+role;
          if(!bags.has(key))bags.set(key,[]);
          bags.get(key).push(...samples);
          report.sites.push({star,site:node.id,stage,role,...summarize(samples,targets[role][stage]),...(role==='strong'?{strongBreakdown:{named:summarize(samples.filter(x=>x.namedStrong),null),eliteOnly:summarize(samples.filter(x=>!x.namedStrong),null)}}:{})});
        }
        if(routes){
          const xs=Array.from({length:routes},(_,i)=>expedition(d,setup,node,seedFor(node.id,'route',salt,i),patch,rules));
          report.sites.push({star,site:node.id,stage,role:'route',...summarize(xs,null),bossReached:xs.filter(x=>x.bossReached).length,
            bossEntryHp:mean(xs.filter(x=>x.bossEntry).map(x=>x.bossEntry.hp)),bossEntryMp:mean(xs.filter(x=>x.bossEntry).map(x=>x.bossEntry.mp)),
            midbossReached:xs.filter(x=>x.midbossEntry).length,midbossEntryHp:mean(xs.filter(x=>x.midbossEntry).map(x=>x.midbossEntry.hp)),
            midbossEntryMp:mean(xs.filter(x=>x.midbossEntry).map(x=>x.midbossEntry.mp)),maxElitesSeen:Math.max(...xs.map(x=>x.elitesSeen))});
        }
      }
    }
    for(const [key,a] of bags){const [stage,role]=key.split(':');report.summary.push({star,stage:Number(stage),role,...summarize(a,targets[role][stage]),...(role==='strong'?{strongBreakdown:{named:summarize(a.filter(x=>x.namedStrong),null),eliteOnly:summarize(a.filter(x=>!x.namedStrong),null)}}:{})});}
  }
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const get=(name,fallback)=>process.argv.slice(2).find(s=>s.startsWith('--'+name+'='))?.split('=').slice(1).join('=')??fallback;
  const stars=get('stars','1,2,3,4,5,6,7,8').split(',').map(Number),n=Number(get('n','12')),routes=Number(get('routes','3'));
  assert(stars.every(x=>Number.isInteger(x)&&x>=1&&x<=8)&&Number.isInteger(n)&&n>0&&Number.isInteger(routes)&&routes>=0);
  const patchPath=get('patch',''),patch=patchPath?JSON.parse(readFileSync(patchPath,'utf8')):null;
  const stages=get("stages","0,1,2,3,4").split(",").map(Number);
  assert(stages.length&&stages.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=4));
  const supplies=get("supplies","shop");
  if(patch)for(const [role,row] of Object.entries(patch)){assert(roleOrder.includes(role));for(const [k,v] of Object.entries(row))assert(['hp','str','mag','def','res','spd'].includes(k)&&Number.isFinite(v)&&v>0);}
  const salt=Number(get('salt','0')); assert(Number.isSafeInteger(salt));
  const overridesFile=get('overrides',''); const overrides=overridesFile?JSON.parse(readFileSync(overridesFile,'utf8')):null;
  const roles=process.argv.includes('--routes-only')?[]:roleOrder;
  const result=await run({stars,n,routes,salt,overrides,stages,supplies,roles,fixedGrowth:process.argv.includes('--fixed-growth'),patch});
  writeFileSync(get('out','star-winrate.json'),JSON.stringify(result,null,2)+'\n');
  console.log('star,stage,role,n,wins,winPct,target,delta,timeouts,blocked');
  for(const r of result.summary)console.log([r.star,r.stage,r.role,r.n,r.wins,r.winPct,r.target,r.delta,r.timeouts,r.blocked].join(','));
  console.log('future',JSON.stringify(result.future));
}
