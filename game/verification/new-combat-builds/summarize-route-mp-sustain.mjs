import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const avg=xs=>xs.length?sum(xs)/xs.length:null;
const min=xs=>xs.length?Math.min(...xs):null;
const arms=['0-three','.5-three','1-three','0-single','.5-single','1-live'];
const rates=[65,80,95];
const threshold='map2_stoneguard_pass';
const initialByJob = () => ({ paid:0,calls:0,normals:0,mpBlockedNormal:0,healShortage:0 });

function reduceBattles(battles){
  const wins=battles.filter(b=>b.outcome==='win');
  const jobs={};
  for(const b of battles)for(const [id,detail] of Object.entries(b.byJob)){
    const job=jobs[id]??=initialByJob();
    for(const k of Object.keys(job))job[k]+=detail[k];
  }
  const first=battles.find(b=>b.firstMpStop);
  return {battles:battles.length,wins:wins.length,questions:sum(battles.map(b=>b.questions)),actualCorrect:sum(battles.map(b=>b.correct)),
    skillMpPaid:sum(battles.map(b=>b.skillPaid)),normal:sum(battles.map(b=>b.normal)),
    normalsWithMpBlockedOption:sum(battles.map(b=>b.mpBlockedNormal)),healShortageTurns:sum(battles.map(b=>b.healShortage)),
    normalMpNet:sum(battles.map(b=>b.normalNet)),itemMpNet:sum(battles.map(b=>b.itemNet)),
    meanWinEndMpFraction:avg(wins.map(b=>b.endMpBeforeReward/b.startMaxMp)),
    minWinEndMpFraction:min(wins.map(b=>b.endMpBeforeReward/b.startMaxMp)),
    firstMpStop:first?{battle:first.battle,site:first.site,...first.firstMpStop}:null,
    byMap:Object.fromEntries([...new Set(battles.map(b=>b.site.split('_')[0]))].map(map=>{
      const matches=battles.filter(b=>b.site.startsWith(map+'_'));
      return [map,{battles:matches.length,questions:sum(matches.map(b=>b.questions)),skillMpPaid:sum(matches.map(b=>b.skillPaid)),
        mpBlockedNormal:sum(matches.map(b=>b.mpBlockedNormal)),healShortage:sum(matches.map(b=>b.healShortage))}];
    })),
    jobs};
}

export function harvestSustain(dir){
  const found=new Map();
  for(const f of readdirSync(dir)){
    const match=f.match(/^route-(0|\.5|1)-(three|single|live)-(65|80|95)\.json$/);
    if(!match)continue;
    const [,scale,mode,r]=match,rate=Number(r);
    const raw=JSON.parse(readFileSync(join(dir,f),'utf8'));
    const [[profile,result]]=Object.entries(raw.results);
    assert.equal(result.rate,rate/100);assert.equal(result.hours,0);
    assert.equal(raw.limit,140);assert.equal(raw.perCase,1);
    const seed={65:2,80:1,95:3}[rate];assert.equal(raw.seedStart,seed);
    const [run]=result.runs;
    assert.equal(run.stage7.mode,mode);
    const battles=run.stage7.sustain;
    assert(Array.isArray(battles)&&battles.length<=run.battles);
    assert(battles.every((b,i)=>b.battle===i+1&&b.correct<=b.questions&&b.questions>=0&&b.startMaxMp>0));
    const clears=Object.values(run.milestones).map(m=>({site:m.node,battle:m.battle}));
    const grondel=clears.find(x=>x.site===threshold)?.battle??null;
    const after=grondel===null?[]:battles.filter(b=>b.battle>grondel);
    const gateEvidence=foe=>{
      const relevant=battles.filter(b=>b.site==='map2_forest_king_gate'&&b.foes.includes(foe));
      const defeat=relevant.filter(b=>b.outcome==='lose');
      return {attempts:relevant.length,wins:relevant.filter(b=>b.outcome==='win').length,
        defeats:defeat.map(b=>({battle:b.battle,endMp:b.endMpBeforeReward,maxMp:b.startMaxMp,
          questions:b.questions,constraintNormals:b.mpBlockedNormal,healingShortage:b.healShortage,skillMpPaid:b.skillPaid}))};
    };
    const lead=run.stage7.purchases.filter(p=>p.member===0);
    const firstCast={};
    for(const c of run.stage7.casts)firstCast[c.id]??={battle:c.battle,star:c.star,trip:c.trip};
    found.set([scale,mode,rate].join('-'),{scale:Number(scale),mode,rate,seed,profile,battles:run.battles,trips:run.trips,
      wins:run.wins,wipes:run.wipes,retreats:run.retreats,halt:run.halt,clears,grondel,
      firstMaps:Object.fromEntries([...new Set(battles.map(b=>b.site.split('_')[0]))].map(m=>
        [m,battles.find(b=>b.site.startsWith(m+'_')).battle])),
      leadSkillAp:mode==='live'?null:sum(lead.filter(p=>['learn','upgrade'].includes(p.kind)).map(p=>p.cost)),
      leadVisitGold:mode==='live'?null:sum(lead.filter(p=>p.kind==='visit').map(p=>p.cost)),
      firstCast,forestGate:{bulk:gateEvidence('map2_gate_bulk'),sylvan:gateEvidence('map2_gate_sylvan')},all:reduceBattles(battles),afterGrondel:reduceBattles(after),
      finalGold:run.final.gold,finalAp:run.final.ap,shopSpending:run.economy.buyItems?.gold??0});
  }
  const rows=arms.flatMap(arm=>rates.map(rate=>{
    const key=arm+'-'+rate;assert(found.has(key),'missing '+key);return found.get(key);
  }));
  return {baseline:'bef82a42b43534e1edf4f28b7329d09426772127',
    notes:'Fixed Stage 7 partial bridge natural route: starts new; no study diary; current enemies; ordinary support policy; 140-battle timeout.',
    cases:rows,
    aggregates:arms.map(arm=>{
      const matches=rows.filter(x=>`${x.scale===.5?'.5':x.scale}-${x.mode}`===arm);
      const after=matches.map(x=>x.afterGrondel);
      const turns=sum(after.map(x=>x.questions));
      return {arm,attempts:matches.length,battles:sum(matches.map(x=>x.battles)),
        grondel:matches.filter(x=>x.grondel!=null).length,map3:matches.filter(x=>x.firstMaps.map3!=null).length,map5:matches.filter(x=>x.firstMaps.map5!=null).length,
        finalBoss:matches.filter(x=>x.clears.some(c=>c.site==='map5_sector_zero')).length,
        postGrondelBattles:sum(after.map(x=>x.battles)),postGrondelQuestions:turns,
        skillMpPer100Questions:turns?sum(after.map(x=>x.skillMpPaid))*100/turns:null,
        mpBlockedNormalPer100Questions:turns?sum(after.map(x=>x.normalsWithMpBlockedOption))*100/turns:null,
        healShortagePer100Questions:turns?sum(after.map(x=>x.healShortageTurns))*100/turns:null,
        meanWipes:avg(matches.map(x=>x.wipes))};
    })};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  process.stdout.write(JSON.stringify(harvestSustain(process.argv[2]),null,2)+'\n');
}
