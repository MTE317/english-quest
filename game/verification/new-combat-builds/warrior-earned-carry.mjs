// Paired contiguous replay. Only the first input of each actual trip supplies player state.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {replayCarry} from './warrior-earned-replay.mjs';

const isBoss=s=>s.battle.enemies.some(e=>e.boss&&!e.bounty);
const sum=(xs,fn)=>xs.reduce((a,x)=>a+fn(x),0);

export function contiguousRoutes(capture){
  const routes=[],missing=[];
  for(const cfg of Object.values(capture.results))for(const [i,trial] of cfg.runs.entries()){
    const naturalSeed=capture.seedStart+i;
    const sites=new Map();
    for(const s of trial.bossStates){
      const trips=sites.get(s.site)??new Map();
      trips.set(s.trip,[...(trips.get(s.trip)??[]),s]);sites.set(s.site,trips);
    }
    for(const [site,trips] of sites){
      const route=[...trips.entries()].map(([trip,snaps])=>{
        const sorted=[...snaps].sort((a,b)=>a.battleNumber-b.battleNumber);
        return {trip,stops:sorted.slice(0,sorted.findIndex(isBoss)+1)};
      }).find(({stops})=>stops.length>=2&&stops[0].floor===1&&!isBoss(stops[0])&&stops.every((x,j)=>j===0||
        x.battleNumber===stops[j-1].battleNumber+1&&x.floor>stops[j-1].floor));
      const metadata={site,naturalSeed,accuracy:cfg.rate};
      if(route)routes.push({...metadata,...route});
      else missing.push({...metadata,reason:'no consecutive ordinary→boss sequence in one captured natural trip'});
    }
  }
  return {routes,missing};
}

function view(run){
  const lead=run.start.lead, {rows}=run;
  const r=rows.at(-1), casts={};
  for(const battle of rows)for(const [id,n] of Object.entries(battle.leadActions))casts[id]=(casts[id]??0)+n;
  return {weapon:run.start.weapon,startingAP:run.prep.budget,trimmed:run.prep.trimmed,
    entryMP:rows[0].before.mp[lead],endMP:r.after.mp[lead],entryEX:rows[0].before.ex[lead],endEX:r.after.ex[lead],
    bossReached:run.bossReached,bossWon:run.bossWon,result:r.outcome,ko:sum(rows,x=>x.ko),
    questions:sum(rows,x=>x.questions),actualCorrect:sum(rows,x=>x.correct),casts,
    mp:Object.fromEntries(['normal','wrongNormalGain','actionOther','turn','turnLost','after','spent',
      'denied','correctNormal','wrongNormal'].map(k=>[k,sum(rows,x=>x.mpFlow[k])])),
    floors:rows.map(f=>({floor:f.floor,boss:f.boss,outcome:f.outcome,questions:f.questions,
      inMP:f.before.mp[lead],outMP:f.after.mp[lead],inEX:f.before.ex[lead],outEX:f.after.ex[lead],
      health:f.after.hp,KO:f.ko,denials:f.mpFlow.denials}))};
}

export async function carryReport(master,inputs){
  const data=await loadLiveData(), live=structuredClone(data.balance), rows=[],missing=[];
  for(const input of inputs){
    const captured=contiguousRoutes(input);missing.push(...captured.missing);
    for(const {stops,...route} of captured.routes){
      const c=replayCarry(data,master,stops,{...route,mode:'control'});
      const v=replayCarry(data,master,stops,{...route,mode:'candidate'});
      if(c.missing||v.missing){missing.push({...route,reason:c.missing??v.missing});continue;}
      assert.deepEqual(c.start,v.start);
      assert.deepEqual(c.prep.trimmed,v.prep.trimmed);
      rows.push({...route,targetFloors:stops.map(s=>({floor:s.floor,boss:isBoss(s),foes:s.battle.enemies.map(e=>e.monsterId)})),
        control:view(c),candidate:view(v)});
    }
  }
  assert(rows.length);
  assert.deepEqual(data.balance,live);
  return {rows,missing};
}

export async function reserveReport(master, inputs, reserveMp) {
  if (!Number.isSafeInteger(reserveMp) || reserveMp <= 0) throw new RangeError('Reserve MP must be a positive integer');
  const data = await loadLiveData();
  const rows = [];
  const missing = [];
  for (const input of inputs) {
    const captured = contiguousRoutes(input);
    missing.push(...captured.missing);
    for (const { stops, ...route } of captured.routes) {
      for (const replaySeed of [route.naturalSeed, route.naturalSeed + 100, route.naturalSeed + 200]) {
        const options = { ...route, mode: 'candidate', replaySeed };
        const normal = replayCarry(data, master, stops, options);
        const reserve = replayCarry(data, master, stops, { ...options, reserveMp });
        if (normal.missing || reserve.missing) {
          missing.push({ ...route, replaySeed, reason: normal.missing ?? reserve.missing });
          continue;
        }
        assert.deepEqual(normal.start, reserve.start);
        assert.deepEqual(normal.prep, reserve.prep);
        rows.push({ ...route, replaySeed, normal: view(normal), reserve: view(reserve) });
      }
    }
  }
  assert(rows.length);
  return { reserveMp, rows, missing };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [manifest,...paths]=process.argv.slice(2),read=p=>JSON.parse(readFileSync(p,'utf8'));
  const flag = paths[0]?.startsWith('--reserve-mp=') ? paths.shift() : null;
  const master = read(manifest);
  const inputs = paths.map(read);
  const report = flag ? await reserveReport(master, inputs, Number(flag.split('=')[1])) : await carryReport(master, inputs);
  console.log(JSON.stringify(report, null, 2));
}
