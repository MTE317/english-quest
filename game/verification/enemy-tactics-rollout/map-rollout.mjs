import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {jobSkills,learnAndEquipSkill,learnBlock} from '../../js/growth.js';
import {planWorldBounty} from '../../js/encounter.js';
import {seededRng,afterBattle,chooseWorldBounty,flushPendingLoot,startNextBattle,startRun,returnToTown} from '../../js/dungeon.js';
import {nextTurn,setPending,resolvePending} from '../../js/battle.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {maxHp,maxMp,makeGear,canEquip,equipFromStorage,gearDef} from '../../js/character.js';

const data=await loadLiveData();
const rolloutRevision=Number(process.env.TACTICS_REVISION??3);
const sites=(process.env.TACTICS_SITES??'map1_highway,map1_field,map1_valley,map1_castle').split(',');
const source=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
const startFloor=Number(process.env.TACTICS_FLOOR??1), floorOnly=process.env.TACTICS_ONE_BATTLE==='1';
const seasons=['spring','summer','autumn','winter'];
const n=Number(process.argv[2]??8), siteOffset=Number(process.env.TACTICS_SITE_SEED_OFFSET??0);
const bounties=process.argv.includes('--bounty');
const mean=a=>a.length?Math.round(100*a.reduce((s,x)=>s+x,0)/a.length)/100:null;
function run(site,season,accuracy,seed,revision){
  const session=new GameSession({storage:new MemoryStorage()});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  const node=data.worldRoutes.nodes.find(x=>x.id===site);
  const route=data.dungeonFloors.filter(f=>f.dungeonId===site);
  const endLevel=route.at(-1).enemyLevel;
  if(node.rank>=2) for(const m of session.game.party){
    m.lv=Number(process.env.TACTICS_LEVEL??Math.max(node.level,Math.round((node.level+endLevel)/2)));
    const pool=dropRefreshPool(data,Number(process.env.TACTICS_GEAR_STAR??node.rank-1)).flatMap(row=>row.defs);
    for(const slot of ['weapon','body','head','arm','offhand']){
      const starter=m.equip[slot] && gearDef(data,m.equip[slot]);
      const candidates=pool.filter(def=>slot==='weapon'?def.slot===slot&&def.kind===starter?.kind:
        slot==='offhand'?def.slot==='shield'&&['warrior','knight'].includes(m.job):def.slot===slot&&
          (!def.armorWeight||def.armorWeight===gearDef(data,m.equip.body).armorWeight));
      const candidate=candidates.find(def=>canEquip(data,m,slot,{id:def.id,enh:3,rarity:'rare',affixes:{}}).ok);
      if(candidate){const gear=makeGear(session.game,candidate.id,{enh:3,rarity:'rare'});session.game.storage.gear.push(gear);equipFromStorage(data,session.game,m,slot,gear.uid);}
    }
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const gear=session.game.party.map(m=>({job:m.job,lv:m.lv,equip:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([s,g])=>[s,g.id]))}));
  for(const m of session.game.party){
    const s=jobSkills(data,m.job,m).find(s=>s.kind!=='passive'&&!s.isFinal&&!learnBlock(data,m,s));
    if(s)learnAndEquipSkill(data,m,s.id);
  }
  startRun(data,session,{dungeonId:source.id,stoneId:'00',seed,quizState:{asked:0}});
  // 地点単体比較: 新規パーティーの育成・装備を変えず、実際の地点入場後の状態を指定する。
  // 道順や自然到達・資源の実測ではない。
  session.updateRun(r=>{
    Object.assign(r,{dungeonId:site,floor:startFloor,battleIndex:0,route:structuredClone(route),
      state:'ready',worldSeason:season,enemyTacticsRevision:revision});
    delete r.bounty;
    if(bounties){
      const node=data.worldRoutes.nodes.find(n=>n.id===site);
      const plan=planWorldBounty(data,session.game,node,seededRng(r));
      if(plan) r.bounty={...plan,visit:r.worldVisit,escortRuleVersion:'local-section-season-v1',state:'planned'};
    }
  });
  const answer=rngFor(seed^0x9e3779b9);
  const rows=[];
  let clear=false, blocked=0, maxBlock=0;
  while(session.run){
    if(session.run.state==='cleared'){returnToTown(data,session);clear=true;break;}
    if(session.run.state==='loot'){flushPendingLoot(data,session);continue;}
    const r=session.run;
    if(r.state==='ready')startNextBattle(data,session);
    if(r.state==='bounty_choice')chooseWorldBounty(data,session,'challenge',r.bountyEncounter.instanceId);
    const b=session.run.battle, g=session.game;
    const ratio=key=>100*g.party.reduce((v,m)=>v+m[key],0)/g.party.reduce((v,m)=>v+(key==='hp'?maxHp: maxMp)(data,m),0);
    const startHp=ratio('hp'), startMp=ratio('mp');

    if(!b)throw Error(r.state);
    const actions={}, streak=new Map();
    const onEnemyAction=(_,name)=>{actions[name]=(actions[name]??0)+1;};
    const normalPush=b.log.push.bind(b.log);
    Object.defineProperty(b.log,'push',{value:(...lines)=>{
      for(const line of lines){
        const name=line.match(/^(.+)は.+で動けない$/)?.[1];
        if(!name||!g.party.some(m=>m.name===name))continue;
        blocked++;
        streak.set(name,(streak.get(name)??0)+1);maxBlock=Math.max(maxBlock,streak.get(name));
      }
      return normalPush(...lines);
    }});
    let questions=0;
    for(let turn;(turn=nextTurn(data,g,b,{onEnemyAction}));){
      streak.delete(g.party[turn.i].name);
      setPending(b,chooseAction(data,g,b),{wordId:'verification',reason:'neutral'});
      resolvePending(data,g,b,answer()<accuracy);
      questions++;
    }
    rows.push({boss:b.enemies.find(e=>e.boss&&!e.bounty)?.monsterId??null,startHp,startMp,floor:r.floor,ids:b.enemies.map(e=>e.monsterId),questions,rounds:b.round,result:b.result,hp:ratio('hp'),mp:ratio('mp'),actions});
    afterBattle(data,session);
    if(floorOnly){clear=b.result==='win';break;}
  }
  return {site,season,accuracy,seed,revision,clear,maxBlock,blocked,rows,gear};
}
const results=[];
for(const [location,site] of sites.entries())for(const accuracy of [.65,.8,.95])for(const [k,season] of seasons.entries())for(let i=0;i<n;i++)for(const revision of [rolloutRevision-1,rolloutRevision]){
  results.push(run(site,season,accuracy,180131+i*3947+k*31+(location+siteOffset)*71,revision));
}
const summary=[];
for(const site of sites)for(const accuracy of [.65,.8,.95])for(const revision of [rolloutRevision-1,rolloutRevision]){
 const runs=results.filter(r=>r.site===site&&r.accuracy===accuracy&&r.revision===revision), battles=runs.flatMap(r=>r.rows);
 summary.push({site,accuracy,revision,trials:runs.length,clears:runs.filter(r=>r.clear).length,rounds:mean(battles.map(r=>r.rounds)),
   bosses:Object.fromEntries([...new Set(battles.map(b=>b.boss).filter(Boolean))].map(id=>{const matches=battles.filter(b=>b.boss===id);return [id,{reached:matches.length,wins:matches.filter(b=>b.result==='win').length,hp:mean(matches.map(b=>b.startHp)),mp:mean(matches.map(b=>b.startMp))}];})),
   hp:mean(runs.map(r=>r.rows.at(-1).hp)),mp:mean(runs.map(r=>r.rows.at(-1).mp)),maxBlock:Math.max(...runs.map(r=>r.maxBlock))});
}
console.log(JSON.stringify({bounties,summary,...(process.argv.includes('--raw')?{results}:{})},null,2));
