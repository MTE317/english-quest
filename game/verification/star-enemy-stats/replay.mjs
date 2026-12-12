import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {MemoryStorage} from '../../tests/helpers.js';
import {GameSession} from '../../js/save.js';
import {afterBattle,chooseWorldBounty,continueRun,flushPendingLoot,seededRng,startNextBattle,useItemOutsideBattle} from '../../js/dungeon.js';
import {planWorldBounty} from '../../js/encounter.js';
import {actionOptions,collectBattleHits,nextTurn,prepareQuizAction,resolvePending,setPending} from '../../js/battle.js';
import {gearDef,maxHp,maxMp} from '../../js/character.js';
import {buyItem} from '../../js/town.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';

const [path, starText, ...flags] = process.argv.slice(2);
const star = Number(starText);
assert(path && Number.isInteger(star) && star >= 3 && star <= 7,'usage: replay.mjs snapshot.json 3..7 [--updated] [--control-only]');
const kind = flags.includes('--updated') ? 'updated' : 'entry';
const runs = JSON.parse(readFileSync(path,'utf8')).results.public80.runs;
const live = await loadLiveData();
// Preserve the pre-rollout control arm after publication.
delete live.encounterStatPreview;
const fallback=flags.find(flag=>flag.startsWith('--updated-from='))?.slice(15);
assert(fallback===undefined || (kind==='updated'&&Number.isInteger(Number(fallback))&&Number(fallback)>star&&Number(fallback)<=7),
  '--updated-from requires --updated and a later ★');
const etherStockText=flags.find(flag=>flag.startsWith('--ether-stock='))?.slice(14);
const etherStock=etherStockText===undefined?null:Number(etherStockText);
assert(etherStock===null||(Number.isSafeInteger(etherStock)&&etherStock>=1&&etherStock<=10),'invalid ether stock');
const fixtures = runs.map(run => {
  const captures=run.starEntrySnapshots;
  const primary=captures?.[star]?.[kind];
  if(primary||fallback===undefined)return primary;
  const later=captures?.[fallback]?.entry;
  if(!later?.game.party.some(m=>Object.values(m.equip??{}).some(g=>g&&gearDef(live,g)?.star===star)))return undefined;
  return later;
}).filter(Boolean).map(snapshot=>{
  if(etherStock===null)return snapshot;
  const copy=structuredClone(snapshot);
  const before=copy.game.items.ether??0, gold=copy.game.gold;
  if(before<etherStock)buyItem(live,copy.game,'ether',etherStock-before);
  copy.provision={before,after:copy.game.items.ether??0,goldSpent:gold-copy.game.gold};
  return copy;
});
const only=flags.find(flag=>flag.startsWith('--only='))?.slice(7);
const sites = live.worldRoutes.nodes.filter(node => node.rank === star && (only===undefined||node.id===only));
assert(sites.length,'no site for the requested ★');
const controlOnly = flags.includes('--control-only');
const trial = !controlOnly && await import('./pilot.mjs');
const runtime = !controlOnly && await import('../../js/encounter-stat-preview.js');
const version = flags.find(flag=>flag.startsWith('--revision='))?.slice(11);
assert(version===undefined||/^[1-9][0-9]*$/.test(version),'invalid archived revision');
const pilot = !controlOnly && trial.withEnemyStatPreview(live,[star],version===undefined?{}:{[star]:Number(version)});
const add = (o,k,v=1) => { o[k]=(o[k]??0)+v; };
const roleVitals = (data,game) => game.party.map(m => ({
  hp:m.hp,mp:m.mp,maxHp:maxHp(data,m),maxMp:maxMp(data,m),level:m.lv,job:m.job,ap:m.ap,
}));
const stats = e => ({id:e.monsterId,lv:e.lv,hp:e.maxHp,mp:e.maxMp,str:e.str,mag:e.mag,def:e.def,res:e.res,spd:e.spd,
  boss:!!e.boss,bounty:!!e.bounty,elite:e.eliteId??null,abilities:e.skillProfile?.skills?.map(s=>s.id)??[]});
const medicines = ['revive_salts','potion','hi_potion','ether','hi_ether'];
function prepare(data, game) {
  for (const [i,m] of game.party.entries()) {
    if (m.hp<=0 && game.items.revive_salts) useItemOutsideBattle(data,game,'revive_salts',i);
    if (m.hp>0 && m.hp < maxHp(data,m)*.65 && game.items.potion) useItemOutsideBattle(data,game,'potion',i);
    if (m.hp>0 && m.mp < maxMp(data,m)*.4 && game.items.ether) useItemOutsideBattle(data,game,'ether',i);
  }
}
function nameSeed(id) {return [...id].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),0x01000193)>>>0,2166136261);}
function replay(data,node,fixture,adjusted,{singleBattle=false}={}) {
  const session = new GameSession({storage:new MemoryStorage()});
  assert.ok(session.startNew(structuredClone(fixture.game)));
  const run = session.state.run = structuredClone(fixture.run);
  const nativeEntry = node.id===fixture.site;
  assert.equal(run.state,'ready');
  if (!singleBattle) { assert.equal(run.floor,1); assert.equal(run.battleIndex,0); }
  if (!nativeEntry) {
    run.dungeonId = node.id;
    run.route = structuredClone(data.dungeonFloors.filter(row=>row.dungeonId===node.id));
    run.rng = (fixture.seed ^ nameSeed(node.id))>>>0;
    delete run.bountyEncounter;
    delete run.bossEncounter;
    delete run.worldEntryNotice;
    const offer = planWorldBounty(data,session.game,node,seededRng(run),{presented:run.presentedBounties??[]});
    run.bounty = offer?.optional ? {...offer,visit:run.worldVisit,escortRuleVersion:'local-section-season-v1',lure:false,state:'planned'} : offer;
  }
  if (adjusted) runtime.pinEnemyStatPreview(data,run);
  const rows=[], bossStates=[];
  let failed=false;
  let first=true;
  while(session.run && session.run.state!=='cleared'){
    if(session.run.state==='loot'){flushPendingLoot(data,session);continue;}
    if(session.run.state==='return_point'){continueRun(session);continue;}
    assert.equal(session.run.state,'ready');
    const {floor,battleIndex}=session.run;
    const encounterSeed=(fixture.seed ^ nameSeed(node.id) ^ Math.imul(floor,0x45d9f3b) ^ Math.imul(battleIndex+1,0x9e3779b9))>>>0;
    if(!first)session.run.rng=encounterSeed;
    const itemsBefore=Object.fromEntries(medicines.map(id=>[id,session.game.items[id]??0]));
    const beforePrep=roleVitals(data,session.game);
    if(!first || (fixture.provision&&!singleBattle))prepare(data,session.game);
    first=false;
    const preFight=!adjusted&&!singleBattle ? {game:structuredClone(session.game),run:structuredClone(session.run)} : null;
    startNextBattle(data,session);
    if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
    const b=session.run.battle, game=session.game;
    const answers=rngFor(encounterSeed ^ 0x31a981c2);
    const foes=b.enemies.map(stats), before=roleVitals(data,game);
    if(preFight&&foes.some(e=>e.boss&&!e.bounty)) bossStates.push({...fixture,...preFight,site:node.id});
    const row={floor,battleIndex,foes,beforePrep,before,questions:0,correct:0,actions:{},incoming:{},enemyMoves:{}};
    let ticks=0;
    while(!b.result && ticks++<1500){
      let ready=false;
      const announced=new Map();
      const hits=collectBattleHits(b,()=>{
        ready=nextTurn(data,game,b,{onEnemyAction:(i,name)=>{
          add(row.enemyMoves,`${b.enemies[i].monsterId}:${name}`);
          if(!announced.has(i))announced.set(i,new Set());
          announced.get(i).add(name);
        }});
      });
      for(const hit of hits.filter(h=>h.target.side==='ally' && h.damage>0)){
        const source=hit.source;
        const names=source?.side==='enemy'&&source.direct?announced.get(source.i):null;
        const enemyId=names&&b.enemies[source.i]?.monsterId;
        const name=names?.size===1 ? `${enemyId}:${[...names][0]}` : enemyId ? `${enemyId}:(ambiguous move)` : '(unattributed)';
        const cell=row.incoming[name]??={hits:0,damage:0,max:0};
        cell.hits++; cell.damage+=hit.damage; cell.max=Math.max(cell.max,hit.damage);
      }
      if(!ready)break;
      if(!prepareQuizAction(data,game,b))continue;
      const i=b.turn.i;
      const warned=b.enemies.some(e=>e.redesignCharge?.round===b.round && e.redesignCharge.targets.includes(i));
      const action=warned?{type:'redesignGuard'}:chooseAction(data,game,b,actionOptions(data,game,b,i));
      add(row.actions,action.skillId??action.type);
      setPending(b,action,{wordId:'verification'});
      const correct=answers()<.8;
      resolvePending(data,game,b,correct);
      row.questions++;
      row.correct+=Number(correct);
    }
    assert.ok(['win','lose'].includes(b.result),node.id+' unresolved battle '+floor);
    row.outcome=b.result;
    row.rounds=b.round;
    row.after=roleVitals(data,game);
    row.medicine=Object.fromEntries(medicines.map(id=>[id,itemsBefore[id]-(game.items[id]??0)]));
    const settled=afterBattle(data,session);
    row.exp=settled.growth.map(g=>g.xp);
    row.ap=settled.growth.map(g=>g.ap);
    const drops=settled.loot??{};
    row.gear=(drops.gear??[]).map(g=>({id:g.id,star:gearDef(data,g)?.star}));
    row.mana=(drops.materials??[]).filter(m=>/^mana_star_\d+$/.test(m.id));
    assert.ok(row.gear.every(g=>g.star===node.rank),`${node.id}: gear dropped at an unexpected ★`);
    assert.ok(row.mana.every(m=>m.id===`mana_star_${node.rank}`),`${node.id}: mana dropped at an unexpected ★`);
    rows.push(row);
    if(b.result==='lose'){failed=true;break;}
    if(singleBattle)break;
  }
  return {nativeEntry,enemyStatRevisions:run.enemyStatRevisions??null,cleared:session.run?.state==='cleared'&&!failed,rows,bossStates};
}

const results=[];
for(const node of sites) for(const fixture of fixtures){
  const baseline=replay(live,node,fixture,false);
  const adjusted=pilot?replay(pilot,node,fixture,true):null;
  for(let i=0;adjusted&&i<Math.min(baseline.rows.length,adjusted.rows.length);i++){
    const blueprint = row => [row.floor,row.battleIndex,row.foes.map(e=>[e.id,e.boss,e.bounty,e.elite,e.abilities])];
    assert.deepEqual(blueprint(adjusted.rows[i]),blueprint(baseline.rows[i]),`${node.id} ${fixture.seed} paired formation changed`);
  }
  const bossOnly = pilot ? baseline.bossStates.map(snap=>{
    const control=replay(live,node,snap,false,{singleBattle:true}).rows[0];
    const candidate=replay(pilot,node,snap,true,{singleBattle:true}).rows[0];
    assert.deepEqual(candidate.before, control.before, node.id+' equal boss entry vitals');
    assert.deepEqual(candidate.foes.map(e=>[e.id,e.elite,e.abilities]),control.foes.map(e=>[e.id,e.elite,e.abilities]),node.id+' equal boss formation');
    return {control,candidate};
  }) : [];
  delete baseline.bossStates;
  if(adjusted)delete adjusted.bossStates;
  results.push({site:node.id,name:node.name,seed:fixture.seed,sourceSite:fixture.site,sourceBattle:fixture.battleNumber,season:fixture.season,provision:fixture.provision??null,baseline,adjusted,bossOnly});
}
console.log(JSON.stringify({star,kind,requestedSeeds:runs.length,capturedSeeds:fixtures.length,results},null,2));
