// Derive the CSV views independently of the running campaign.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const [input,prefix='./game/verification/difficulty-design/campaign'] = process.argv.slice(2);
if(!input) throw new Error('Specify the JSON output of campaign-play.mjs.');
const doc=JSON.parse(readFileSync(input,'utf8'));
const cases=Object.entries(doc.results);
const cp=[15,20,30,40,50];
const q=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1]:null;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const print=(file,rows)=>{
 const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))];
 const quote=value=>value==null?'':String(value).includes(',')||String(value).includes('"') ? '"'+String(value).replaceAll('"','""')+'"' : String(value);
 writeFileSync(resolve(prefix+'-'+file+'.csv'),keys.join(',')+'\n'+rows.map(r=>keys.map(key=>quote(r[key])).join(',')).join('\n')+'\n');
};
const snapshots=[], milestones=[], trials=[], rates=[];
function flatten(x) {
 const v=Object.fromEntries(['level','rank','fame','gold','pendingGold','questions','enhanced','catalog','monsterCatalog','pendingGear','gearCarried','gearEquipped','diaryHours','diaryDraws','trips','wipes'].map(k=>[k,x[k]]));
 Object.assign(v,{xpMedian:q(x.xp,.5),apMedian:q(x.ap,.5),minWeaponStar:Math.min(...x.weapons.map(g=>g?.star??0)),
  numStar1Weapons:x.weapons.filter(g=>g?.star>=1).length,
  numWeaponsRare:x.weapons.filter(g=>['rare','epic','legendary','artifact','origin'].includes(g?.rarity)).length,
  numWeaponsPlus3:x.weapons.filter(g=>g?.enh>=3).length,
  otherGearCount:x.gearAboard.reduce((s,y)=>s+y,0)-x.weapons.filter(g=>g?.star>=1).length,
 });
 for(const [k,value] of Object.entries(x.stock))v[k]=value;
 for(const [source,record] of Object.entries(x.economy))for(const [key,n] of Object.entries(record))v[source+'_'+key]=n;
 return v;
}
for(const [name,group] of cases){
 for(const [i,run] of group.runs.entries()){
  const seed=Math.imul(i+1,0x9e3779b1)>>>0;
  trials.push({case:name,seed,battles:run.battles,trips:run.trips,wins:run.wins,wipes:run.wipes,retreats:run.retreats,
   censor:run.censor,firstStar2:run.firstStar2?.battles, gearFound:run.found,gearCarried:run.carries,earliestSixWeapons:run.firstSix?.battles,
   jobFirstUnlock:run.firstUnlock, gearSold:run.sold, gearDismantled:run.dismantled, finalRoute:run.route.at(-1)?.depart,
   starsCleared:Object.keys(run.milestones).length,...flatten(run.final)});
  for(const battle of cp)if(run.snapshots[battle])snapshots.push({case:name,seed,scope:'total',star:'',battle,...flatten(run.snapshots[battle])});
  for(let star=1;star<=7;star++){
   const node=doc.goalIds[star-1], st=run.byStar[star], clear=run.milestones[star], first=run.firstBoss[node];
   milestones.push({case:name,seed,star,bossNode:node,firstAttempt:first,clearedAt:clear?.battle,checkedStarBattles:run.starFights[star]??0,
    medianRounds:q(st?.rounds??[],.5),p90Rounds:q(st?.rounds??[],.9),medianQuestions:q(st?.questions??[],.5),p90Questions:q(st?.questions??[],.9),
    winCount:st?.wins??0,bossWins:st?.bossWins??0,bossAttempts:st?.bossAttempts??0,
    unseasonalDefeats1:run.final.conditions[star]?.[0],unseasonalDefeats3:run.final.conditions[star]?.[1],unseasonalDefeats5:run.final.conditions[star]?.[2],
    firstBattleLevel:run.firstBossStats?.[node]?.level,firstBattleAP:run.firstBossStats?.[node]?q(run.firstBossStats[node].ap,.5):null,
    clearGoldBeforeSettlement:clear?.beforeTown?.gold,censor:clear?'':run.censor});
   for(const battle of cp)if(st?.checkpoints[battle])snapshots.push({case:name,seed,scope:'star',star,battle,...flatten(st.checkpoints[battle])});
  }
 }
 for(let star=1;star<=7;star++){
  const rows=milestones.filter(r=>r.case===name&&r.star===star);
  const reached=rows.filter(r=>r.firstAttempt!=null);
  const won=rows.filter(r=>r.clearedAt!=null);
  rates.push({case:name,star,n:rows.length,fought:reached.length,won:won.length,
   firstFightP50:q(reached.map(r=>r.firstAttempt),.5),
   clearedP50:q(won.map(r=>r.clearedAt),.5),clearedP90:q(won.map(r=>r.clearedAt),.9),
   meanConditionalFirstLevel:mean(reached.map(r=>r.firstBattleLevel)),
   finalCoverage3P50:q(rows.map(r=>r.unseasonalDefeats3),.5)});
 }
}
print('checkpoints',snapshots); print('milestones',milestones); print('series',trials);print('rates',rates);
