// In-memory Phase 7 actual-engine runner. The default mode is the live comparator.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { configs, fixture, seedAt } from '../difficulty-design/fixed.mjs';
import { actionOptions, collectBattleHits, createBattle, finishBattle, makeEnemy, nextTurn,
  prepareQuizAction, resolvePending, setPending, skillMp } from '../../js/battle.js';
import { makeEncounter, makeWorldBountyOffer } from '../../js/encounter.js';
import { recoverAfterBattle } from '../../js/dungeon.js';
import { chooseAction, rngFor } from '../../../sim/balance.mjs';

const engine = { skillMp, actionOptions, collectBattleHits, createBattle, finishBattle, nextTurn,
  prepareQuizAction, resolvePending, setPending, recoverAfterBattle, chooseAction };
const modes = ['normal','count1','count2','count4','count8','midboss','boss','bounty','expedition'];
const CONTROL = new Set(['sleep','paralysis','stun','freeze','petrify','confusion','fear']);
const sum = xs => xs.reduce((s,x)=>s+x,0);
const hp = g => sum(g.party.map(m=>m.hp));
const mp = g => sum(g.party.map(m=>m.mp));
const ex = g => g.party.map(m=>m.ultimateGauge??0);
const positive = (old,now)=>sum(now.map((value,i)=>Math.max(0,value-old[i])));
function scopes(data,enemies,site,floor) {
  const {forest_gate_approach:f,thundercrest_basic_scope:r,orion_basic_scope:o,late_boss_basic_scopes:l}=data.balance;
  for(const rule of [f?.enabled?{...f,targets:1}:null,r?.enabled?r:null,o?.enabled?o:null,...(l?.enabled?l.encounters:[])]) {
    if(rule?.site!==site || (rule.floor && rule.floor!==floor)) continue;
    const e=enemies.find(enemy=>enemy.monsterId===rule.enemy&&enemy.boss&&!enemy.bounty);
    if(e?.skillProfile)e.skillProfile.skills=e.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:rule.targets}:s);
  }
  return enemies;
}
function sample(data, scope, star, seed) {
  const [site]=configs[star-1];
  const node=data.worldRoutes.nodes.find(x=>x.id===site);
  const floors=data.dungeonFloors.filter(x=>x.dungeonId===site);
  const bossFloor=floors.find(x=>x.worldFixedEncounter?.boss===node.bossId);
  const normalFloors=floors.filter(x=>x.worldEncounter?.formation&&!x.worldFixedEncounter);
  assert(bossFloor&&normalFloors.length,site);
  const e=(row, number, boss=false)=>scopes(data,
    makeEncounter(data,site,row.floor,rngFor((seed+number)^0x388911),{boss,season:'spring'}),site,row.floor);
  const first=e(normalFloors[0],0);
  assert(first.length,site);
  const boss=e(bossFloor,1,true);
  const referenceBoss=makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  if(scope==='midboss'){
    const sites=data.worldRoutes.nodes.filter(n=>n.rank===star);
    const mid=data.dungeonFloors.find(f=>sites.some(n=>n.id===f.dungeonId)&&f.worldFixedEncounter?.label==='中ボス');
    return mid?{site:mid.dungeonId,boss:referenceBoss,encounters:[scopes(data,makeEncounter(data,mid.dungeonId,mid.floor,
      rngFor(seed^0x7410),{boss:true,season:'spring'}),mid.dungeonId,mid.floor)],synthetic:false}:null;
  }
  if(scope==='bounty'){
    const bountySite=data.worldRoutes.nodes.find(n=>n.rank===star&&n.bounties?.length);
    if(!bountySite)return null;
    const option=bountySite.bounties[0],row=data.dungeonFloors.find(f=>f.dungeonId===bountySite.id&&f.floor===option.floors[0]);
    assert(row,bountySite.id);
    const offer=makeWorldBountyOffer(data,bountySite.id,row,option,'spring',rngFor(seed^0x810a3));
    return {site:bountySite.id,boss:referenceBoss,encounters:[offer.enemies],synthetic:false};
  }
  const encounters=scope==='expedition'?[first,e(normalFloors.at(-1),2),boss]:scope==='boss'?[boss]:
    scope==='normal'?[first]:[Array.from({length:+scope.slice(5)},(_,i)=>structuredClone(first[i%first.length]))];
  return {encounters,site,boss:referenceBoss,synthetic:scope.startsWith('count')};
}
const rank = Object.freeze({common:1,rare:4,epic:5});
function liveFixture(base,{star,boss,quality,enhancement,buildId}) {
  assert(!buildId,'#514 design build requires an explicit integrated adapter; live uses the fixed comparator');
  assert(Object.hasOwn(rank,quality), 'live comparator supports common, rare, epic only');
  // These are existing prepared/counter fixtures, not earned-arrival snapshots. All quality comparisons
  // must share a policy; do not compare differing selectors under the same quality label.
  const g=fixture(base,star,boss,rank[quality]).g;
  for (const m of g.party) for(const gear of Object.values(m.equip)) if (gear) gear.enh=enhancement;
  return {data:base,g,applied:'existing fixed-party fixture tiers; requested quality labels describe the request, not guaranteed all slots'};
}
function step(h,g,b,stats,advance) {
  const abilities=b.enemies.map(e=>new Set(Object.keys(e.statuses??{})));
  const x=ex(g);
  let value;
  for(const hit of h.collectBattleHits(b,()=>{value=advance();},{recoveries:true})) {
    if(hit.target.side==='enemy') {
      stats.damage+=hit.damage??0;
      if(hit.damage>0&&['weak','strongWeak'].includes(hit.effectiveness))stats.weakHits++;
    } else {
      stats.damageTaken+=hit.damage??0;
      if(hit.resource==='HP')stats.healed+=hit.recovery??0;
      if(hit.resource==='MP')stats.recoveredMp+=hit.recovery??0;
    }
  }
  stats.exNetGains+=positive(x,ex(g));
  b.enemies.forEach((e,i)=>{
    for(const status of Object.keys(e.statuses??{})) {
      if(abilities[i]?.has(status))continue;
      stats.statusNew[status]=(stats.statusNew[status]??0)+1;
      if(CONTROL.has(status))stats.controlNew++;
    }
  });
  return value;
}
// The live engine deletes advancedAction at action-end. In this opt-in
// harness, retain the newly created object by reference without changing its
// fields, or restoring it after the engine deletes it.
function observeCommand(b,actor,advance){
  const unit=b.allies[actor];
  const prop='advancedAction';
  const prior=Object.getOwnPropertyDescriptor(unit,prop);
  assert(!prior||('value' in prior && prior.configurable),'unexpected action object descriptor');
  let state=unit[prop], captured=null;
  const get=()=>state;
  Object.defineProperty(unit,prop,{configurable:true,enumerable:prior?.enumerable??true,get,
    set(value){state=value;captured=value;}});
  try{return {result:advance(),record:captured};}
  finally{
    if(Object.getOwnPropertyDescriptor(unit,prop)?.get===get){
      if(prior||captured)Object.defineProperty(unit,prop,{configurable:true,enumerable:prior?.enumerable??true,writable:true,value:state});
      else delete unit[prop];
    }
  }
}
function replay(fixtureInfo, scenario, {seed,accuracy,adapter,hooks=engine,mpDetail=false}) {
  const {data,g:source}=fixtureInfo, g=structuredClone(source);
  assert.equal(g.party.length,6,'expected six members');
  const battleRows=[], mpStart=mp(g), hpStart=hp(g);
  let end='clear';
  for(const [bi,foes] of scenario.encounters.entries()) {
    const subSeed=(seed+Math.imul(bi,0x7f4a7c15))>>>0;
    const quiz=rngFor(subSeed^0x6cafda81);
    const b=hooks.createBattle(data,g,{enemies:structuredClone(foes),seed:subSeed,
      firstBattle:bi===0,canFlee:false});
    if (adapter) assert(adapter.isIntegratedBattle({data,g,b}),
      'adapter did not enter the new combat generation; refusing to label results integrated');
    const s={foes:foes.map(e=>e.monsterId),questions:0,correct:0,actions:0,enemyActions:0,
      damage:0,damageFirstTenQuizActions:0,damageTaken:0,weakHits:0,healed:0,recoveredMp:0,spentMpNet:0,exNetGains:0,
      controlNew:0,statusNew:{},skills:{},ultimateCasts:{},commandBlocks:{},blocked:null};
    if(mpDetail)s.mpDetail={battleStart:mp(g), normalActions:0, correctNormals:0, nonSkillActions:0,
      normalCommandNetMp:0, otherCommandNetMp:0, skillCommandNetMp:0, turnBoundaryNetMp:0,
      postWinNetMp:0, skill:Object.create(null)};
    let ticks=0;
    while(!b.result && s.questions<240 && ticks++<1600) {
      const phaseBefore=mpDetail?mp(g):0;
      const advanced=step(hooks,g,b,s,()=>hooks.nextTurn(data,g,b,{onEnemyAction:()=>s.enemyActions++}));
      const ready=advanced&&step(hooks,g,b,s,()=>hooks.prepareQuizAction(data,g,b));
      if(mpDetail)s.mpDetail.turnBoundaryNetMp+=mp(g)-phaseBefore;
      if(!advanced)break;
      if(!ready)continue;
      const actor=b.turn.i, options=hooks.actionOptions(data,g,b,actor);
      for (const opt of [...options.skills,...(options.ultimates??(options.ultimate?[options.ultimate]:[]))]) {
        if(opt.reason) s.commandBlocks[opt.reason]=(s.commandBlocks[opt.reason]??0)+1;
      }
      const move=hooks.chooseAction(data,g,b,options,{supportAware:true});
      const before=g.party[actor].mp, d=s.damage, correct=quiz()<accuracy;
      const cmdBefore=mpDetail?mp(g):0, clockBefore=b.actionClock;
      const quote=mpDetail&&move.skillId?hooks.skillMp(data,g.party[actor],data.skills.get(move.skillId),{battle:b,actor}):0;
      const question={wordId:'phase7-replay'};
      const resolve=()=>step(hooks,g,b,s,()=>hooks.resolveAction
        ? hooks.resolveAction(data,g,b,move,question,correct)
        : (hooks.setPending(b,move,question),hooks.resolvePending(data,g,b,correct)));
      const {result,record}=mpDetail&&move.skillId
        ? observeCommand(b,actor,resolve) : {result:resolve()};
      if(mpDetail){
        const net=mp(g)-cmdBefore, ledger=s.mpDetail;
        if(move.skillId){
          const x=ledger.skill[move.skillId]??={quotes:0,attempts:0,uses:0,actorNetSpent:0,grossPaid:0,paidEvents:0};
          x.attempts++; x.quotes+=quote; x.actorNetSpent+=Math.max(0,before-g.party[actor].mp);
          if(!result?.blocked)x.uses++;
          if(b.actionClock!==clockBefore&&record?.skillId===move.skillId&&Number.isFinite(record.mpPaid)){
            x.grossPaid+=record.mpPaid;
            x.paidEvents++;
          }
          ledger.skillCommandNetMp+=net;
        }else if(move.type==='attack'){
          ledger.normalActions++;ledger.correctNormals+=Number(correct);ledger.normalCommandNetMp+=net;
        }else{ledger.nonSkillActions++;ledger.otherCommandNetMp+=net;}
      }
      if(result?.blocked){s.blocked=String(result.reason??result.blocked);break;}
      s.questions++;s.correct+=Number(correct);s.actions++;
      if(s.actions<=10)s.damageFirstTenQuizActions+=s.damage-d;
      if(move.skillId){
        s.skills[move.skillId]=(s.skills[move.skillId]??0)+1;
        if(data.skills.get(move.skillId)?.isFinal)s.ultimateCasts[move.skillId]=(s.ultimateCasts[move.skillId]??0)+1;
        s.spentMpNet+=Math.max(0,before-g.party[actor].mp);
      }
    }
    const status=b.result??(s.blocked?'blocked':'timeout');
    if(status==='win'){
      const prev=mpDetail?mp(g):0;
      hooks.finishBattle(data,g,b);hooks.recoverAfterBattle(data,g);
      if(mpDetail)s.mpDetail.postWinNetMp=mp(g)-prev;
    }
    else end=status;
    battleRows.push({...s,result:status,rounds:b.round,hpEnd:hp(g),mpEnd:mp(g),exEnd:ex(g)});
    if(end!=='clear')break;
  }
  return {outcome:end,start:{hp:hpStart,mp:mpStart},end:{hp:hp(g),mp:mp(g),ex:ex(g)},battles:battleRows};
}
export async function run({stars=[1],scopes:sc=['normal','boss','expedition'],accuracy=[1],quality='rare',
  enhancement=0,samples=1,baseSeed=0x39f71189,adapter=null,buildId=null,mpDetail=false,encounterTransform=null}={}) {
  assert(stars.every(x=>Number.isInteger(x)&&x>=1&&x<=7));
  assert(sc.every(x=>modes.includes(x)));
  assert(accuracy.every(x=>x>=0&&x<=1) && [0,5,10].includes(enhancement));
  assert(Number.isInteger(samples)&&samples>0);
  assert(!adapter || (typeof adapter.fixture==='function'&&typeof adapter.isIntegratedBattle==='function'));
  assert(encounterTransform===null||typeof encounterTransform==='function');
  if(buildId)assert(adapter,'requested design build must use an integrated adapter');
  const data = await loadLiveData();
  const flagsBefore=JSON.stringify(data.balance);
  const result=[], missing=[];
  for(const star of stars)for(const scope of sc)for(const acc of accuracy)for(let i=0;i<samples;i++) {
    const seed=seedAt(i,baseSeed);
    const scenario=sample(data,scope,star,seed);
    if(!scenario){missing.push({star,scope,seed,accuracy:acc,reason:'no authored encounter at this ★'});continue;}
    // Always draw opponents from the unchanged live snapshot, never from the adapter.
    const params={star,seed,boss:structuredClone(scenario.boss),quality,enhancement,buildId,liveFixture};
    const setup=await (adapter?.fixture??liveFixture)(data,params);
    // Let a verification arm vary only the selected foes, after matching
    // equipment and formation. The unmodified input is kept for the comparison.
    const battleScenario=encounterTransform
      ? {...scenario,encounters:scenario.encounters.map((foes,i)=>encounterTransform(structuredClone(foes),data,i))} : scenario;
    assert.deepEqual(battleScenario.encounters.map(foes=>foes.map(x=>x.monsterId)),scenario.encounters.map(foes=>foes.map(x=>x.monsterId)),
      'A fixed-encounter comparison may not change the foes or order');
    const play=replay(setup,battleScenario,{seed,accuracy:acc,adapter,mpDetail,hooks:{...engine,...adapter?.engine}});
    result.push({star,scope,site:scenario.site,syntheticCount:scenario.synthetic,seed,accuracy:acc,
      requestedQuality:quality,enhancement,buildId,applied:setup.applied,loadout:setup.loadout??null,
      enemies:scenario.encounters.map(es=>es.map(e=>e.monsterId)),...play});
  }
  assert.equal(JSON.stringify(data.balance),flagsBefore,'published balance mutated');
  return {generation:adapter?(adapter.label??'explicit-experimental'):'live-comparator',
    scope:'in-memory battle/HP/MP carry; not earned equipment, not natural playthrough',
    telemetry:'net command MP, EX gains per engine call; status transitions (not proc rates or turns actually stopped); no extra-attack or overheal attribution without engine events',
    missing,rows:result};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=Object.fromEntries(process.argv.slice(2).map(s=>s.slice(2).split('=')));
  const split=(x,f)=>x?.split(',')??f;
  const result=await run({stars:split(args.stars,['1']).map(Number),scopes:split(args.scopes,['normal','boss','expedition']),
    accuracy:split(args.accuracy,['1']).map(Number),quality:args.quality,enhancement:Number(args.enhancement??0),
    samples:Number(args.samples??1),buildId:args.build,
    adapter:args.adapter?(await import(pathToFileURL(args.adapter))).default:null});
  console.log(JSON.stringify(result));
}
