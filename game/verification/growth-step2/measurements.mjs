import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const [summaryFile,lifecycleFile]=process.argv.slice(2);
assert(summaryFile&&lifecycleFile,'Usage: node measurements.mjs summary.json gear-flow.json');
const summary=JSON.parse(readFileSync(summaryFile,'utf8')), life=JSON.parse(readFileSync(lifecycleFile,'utf8'));
const fmt=v=>Number.isFinite(v)?Intl.NumberFormat('ja-JP',{maximumFractionDigits:2}).format(v):'—';
const md=x=>fmt(x?.median);
const ordered=Object.entries(summary).sort(([a],[b])=>a.localeCompare(b));
const audit=(key,a)=>life[key]??life[a.profile+'/'+a.key]??life[a.key];
function table(headers,rows){
 console.log('| '+headers.join(' | ')+' |\n|'+headers.map(()=>':---').join('|')+'|');
 for(const r of rows)console.log('| '+r.join(' | ')+' |');
 console.log();
}
console.log('# 自然進行の実測台帳\n');
console.log('各群12シード、上限300戦、正答率80%・学習日誌なし。同じプロフィール内でシード対応。到達値は到達した系列の中央値。撃破・装着の分母には未到達・打ち切りを含む。通常戦は非固定の強敵も含む。実測の定義は[比較条件](criteria.md)を参照。\n');
table(['条件','★7初入場 Lv','★7初入場 戦目','初回最終ボス着用','最終ボス到達','最終ボス撃破','合計出題 中央','全滅 中央','遠征 中央','羽調合/使用'],
 ordered.map(([k,a])=>{
  const l=audit(k,a);assert(l,'missing lifecycle: '+k);
  return [k,md(a.byStar[7].entryStats.lv),md(a.byStar[7].entryBattle),
   a.wornAtFirstFinals+'/'+a.finalBossReached,a.finalBossReached+'/'+a.n,a.finalBossWon+'/'+a.n,
   md(a.questions),md(a.wipes),md(a.expeditions),(l.featherPrepared??0)+' / '+(l.featherUsed??0)];
 }));
console.log('## ★別：Lvと戦闘テンポ\n');
table(['条件','★','初入場 系列数','初入場 Lv','HP','MP','STR','MAG','MND','終盤のLv増分/10戦','ボス初戦Lv','ボス撃破Lv','通常 勝/戦','通常 問/巡','通常 XP/人','ボス 勝/戦','ボス 問/巡','同★新装着'],
 ordered.flatMap(([k,a])=>Object.entries(a.byStar).map(([i,x])=>[k,i,x.entry,md(x.entryStats.lv),
  ...['hp','mp','str','mag','mnd'].map(q=>md(x.entryStats[q])),
  md(a.levelPer10ByStar[i]),md(x.firstBossLv),md(x.victoryLv),
  ...['ordinary','boss'].flatMap(c=>{
   const t=x.stages[c];
   return [t.wins+'/'+t.fights,md(t.questions)+' / '+md(t.rounds),...(c==='ordinary'?[md(t.xpPerMember)]:[])];
  }),x.equipped+'/'+a.n])));
console.log('## ★7装備の通過段階\n');
console.log('個体数の合計。最終ボス初戦より前の集計は、実際に初戦へ到達した系列のみ。比率を比較する際は到達数・通常戦数が条件によって異なる点に注意。装着は一度でも着用した個体で、上表のボス当日着用とは別。重量・技能は倉庫に確定した個体のスナップショット。\n');
const stageKeys=['roll','accepted','wiped','banked','legal','useful','strongerThanEnhancedPrior','blockedAllByWeight','legalButSkillBlocked','lackingStones','equipped'];
table(['条件','期間','抽選','受取','全滅喪失','精算','合法','実用候補','旧強化より高い','重量不可','技能のみ不可','石不足','着用'],
 ordered.flatMap(([key,a])=>{
  const l=audit(key,a);
  return ['preBoss','horizon'].map(name=>[key,name==='preBoss'?'最終ボス前':'測定全体',...stageKeys.map(s=>l?.[name]?.[s]??0)]);
 }));

console.log('## 次の★へ到達した後、ひとつ下の★へ戻った戦闘数\n');
console.log('それぞれ、当★より上の★へ初めて到達した後に当★で行った戦闘数の中央値。全滅後の再挑戦・通過戦闘も含み、任意の稼ぎだけを表す値ではない。\n');
const middle=arr=>{const x=arr.filter(Number.isFinite).sort((a,b)=>a-b);return x.length?(x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2:null;};
table(['条件','★1','★2','★3','★4','★5','★6'],
 ordered.map(([key,a])=>[key,...[1,2,3,4,5,6].map(i=>fmt(middle(a.lowStarReturns.map(x=>x.fightsAfterFirstAtNextStar[i]))))]));
