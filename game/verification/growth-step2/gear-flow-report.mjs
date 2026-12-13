import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {collect} from './report.mjs';
const less=(event,battle)=>event&&event.battle<battle;
const tick=(record,key,cut)=>Boolean(less(record[key],cut));
const ready=r=>r.onBank?.options?.some(x=>x.legal)??false;
const useful=r=>r.onBank?.options?.some(x=>x.useful)??false;
const vsPrevious=r=>r.onBank?.options?.some(x=>x.legal&&!x.skillBlocks?.length&&x.deltaVsEnhancedLowerStar>0)??false;
const aggregate=rs=>Object.fromEntries(Object.keys(rs[0]??{}).map(k=>[k,rs.reduce((sum,x)=>sum+Number(x[k]??0),0)]));
export function gearFlowReport(groups){
 return Object.fromEntries([...groups].map(([k,g])=>{
  const all=[...g.rows].map(([seed,{run:r}])=>{
   const boss=r.publicAudit.bosses.find(x=>x.id==='map5_null_azravel');
   const recs=Object.values(r.gearFlow?.items??{});
   const window=cut=>{
    const items=recs.filter(x=>tick(x,'rewardRolled',cut)), banked=items.filter(x=>tick(x,'banked',cut));
    return {roll:items.length, accepted:items.filter(x=>tick(x,'accepted',cut)).length,
     wiped:items.filter(x=>x.loss?.cause==='wipe'&&tick(x,'loss',cut)).length,
     banked:banked.length, legal:banked.filter(ready).length, useful:banked.filter(useful).length,
     strongerThanEnhancedPrior:banked.filter(vsPrevious).length,
     blockedAllByWeight:banked.filter(x=>x.onBank.options.length&&x.onBank.options.every(o=>!o.legal)&&
      x.onBank.options.some(o=>o.weight?.excess>0)).length,
     legalButSkillBlocked:banked.filter(x=>ready(x)&&x.onBank.options.filter(o=>o.legal).every(o=>o.skillBlocks?.length)).length,
     lackingStones:banked.filter(x=>x.onBank?.nextEnhancement?.stone?.count>x.onBank?.nextEnhancement?.stone?.available).length,
     equipped:banked.filter(x=>tick(x,'equipped',cut)).length};
   };
   const gear=boss?.loadout?.flatMap(x=>Object.values(x.equipment??{})).filter(x=>x?.star===7)??[];
   return {seed,firstBoss:perBoss(boss),firstBossPieces:gear.length,
    firstBossWin:boss?.outcome==='win',everBossWin:r.publicAudit.bosses.some(x=>x.id==='map5_null_azravel'&&x.outcome==='win'),
    earlyFeather:r.gearFlow?.earlyFeather??null,preparedFeather:r.gearFlow?.preparedFeather??null,noLegalFeather:r.gearFlow?.noLegalFeather??null,
    star7Ordinary:r.step2.byStar[7]?.ordinary.length??0,
    star7OrdinaryWins:r.step2.byStar[7]?.ordinary.filter(x=>x.win).length??0,
    preBoss:boss?window(boss.battle):null,horizon:window(Infinity)};
  });
  const pre=all.map(r=>r.preBoss).filter(Boolean);
  return [k,{n:all.length,bossAttempts:pre.length,
   featherPrepared:all.filter(x=>x.preparedFeather).length,wearingBeforeFirst:all.filter(x=>x.firstBossPieces>0).length,featherUsed:all.filter(x=>x.earlyFeather).length,
   ordinaries:all.reduce((s,x)=>s+x.star7Ordinary,0),ordinaryWins:all.reduce((s,x)=>s+x.star7OrdinaryWins,0),
   preBoss:aggregate(pre),horizon:aggregate(all.map(r=>r.horizon)),
   campaignsWithPreBossRoll:pre.filter(x=>x.roll>0).length,campaignsWithPreBossBank:pre.filter(x=>x.banked>0).length, detail:all}];
 }));
}
function perBoss(boss){return boss?{battle:boss.battle,trip:boss.trip,questionsBefore:boss.questionsBefore,floor:boss.floor}:null;}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const files=Object.fromEntries(process.argv.slice(2).map(p=>[p,JSON.parse(readFileSync(p,'utf8'))]));
 console.log(JSON.stringify(gearFlowReport(collect(files)),null,2));
}
