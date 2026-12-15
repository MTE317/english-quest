// Aggregate seed-paired standalone evidence. With only one set, output is provisional.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {wilson} from './difficulty-step5/report.mjs';
const [out,screen,holdout] = process.argv.slice(2);
assert(out&&screen,'usage: node <script> OUTPUT SCREEN.jsonl [HOLDOUT.jsonl]');
const read = file=>new Map(readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(l=>{const row=JSON.parse(l);return [row.id,row];}));
const a=read(screen), b=holdout?read(holdout):new Map();
const audit=JSON.parse(readFileSync(new URL('../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url)));
const div=(sum,n)=>n?sum/n:null;
function collapse(records,count){
  let n=0,wins=0,lost=0,gained=0,timeouts=0,questions=0,opening=0,mp=0,ko=0;
  for(const row of records){
    const x=row.totals.find(t=>t.count===count);
    if(!x)continue;
    n+=x.n;wins+=x.wins;lost+=x.winToLoss;gained+=x.lossToWin;timeouts+=x.timeouts;
    questions+=x.questions;opening+=x.initialDamagePct;mp+=x.mpSpent;ko+=x.knockouts;
  }
  return {n,wins,winRate:div(wins,n),ci95:wilson(wins,n),lost,gained,timeouts,meanQuestions:div(questions,n),meanOpeningDamagePct:div(opening,n),meanMpSpent:div(mp,n),meanKO:div(ko,n)};
}
function verdict(row,count){
  if(!row)return {pass:false,reason:'未測定'};
  const natural=row.records.filter(s=>!s.fixture&&s.accuracy===.8);
  const threshold=new Set(natural.map(s=>s.stage));
  const parties=new Set(natural.map(s=>[s.composition,s.partySeed].join(':')));
  if(!threshold.has('S2')||!threshold.has('S3')||parties.size<2)return {pass:false,reason:'実取得パーティーのS2・S3または独立系列不足'};
  for(const stage of ['S2','S3']){
    const records=natural.filter(s=>s.stage===stage);
    const old=collapse(records,1), next=collapse(records,count);
    if(next.n<16)return {pass:false,reason:'サンプル不足'};
    if(next.timeouts||next.winRate<old.winRate-.10||next.winRate<(records[0].target??0)-.10)
      return {pass:false,reason:'育成段階の勝率が悪化または目標に未達'};
    if(next.meanQuestions>old.meanQuestions*1.2+2||next.meanOpeningDamagePct>old.meanOpeningDamagePct+15)
      return {pass:false,reason:'出題数または初動被害が悪化'};
  }
  return {pass:true,reason:'単戦ゲート通過。遠征条件は別途'};
}
const decisions=audit.rows.map(x=>{
  const first=a.get(x.id), second=b.get(x.id);
  const stages=Object.fromEntries(['S0','S1','S2','S3','S4'].map(stage=>[stage,
    [.65,.8,.95].flatMap(accuracy=>[false,true].flatMap(fixture=>{
      const records=(first?.records??[]).filter(r=>r.stage===stage&&r.accuracy===accuracy&&r.fixture===fixture);
      return records.length?[{accuracy,fixture,arms:Array.from({length:x.candidate},(_,i)=>collapse(records,i+1))}]:[];
    }))]));
  const checks=Array.from({length:x.candidate-1},(_,i)=>({count:i+2,screen:verdict(first,i+2),holdout:verdict(second,i+2)}));
  const shortlisted=x.grade==='arena'?1:checks.filter(t=>t.screen.pass&&t.holdout.pass).at(-1)?.count??1;
  return {id:x.id,grade:x.grade,concept:x.reason,risk:x.risk,priority:Boolean(first?.priority),first:x.candidate,
    shortlisted,checks,stages};
});
const count=(rs,key)=>Object.fromEntries([1,2,3,4].map(n=>[n,rs.filter(r=>r[key]===n).length]));
writeFileSync(out,JSON.stringify({status:'単戦判定のみ。遠征の通過を別に確認する',total:decisions.length,
  screen:a.size,holdout:b.size,counts:{first:count(decisions,'first'),shortlisted:count(decisions,'shortlisted')},decisions},null,2)+'\n');
console.log(JSON.stringify({total:decisions.length,screen:a.size,holdout:b.size,shortlisted:count(decisions,'shortlisted')}));
