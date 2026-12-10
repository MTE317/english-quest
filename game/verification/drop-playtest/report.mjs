import {readFileSync} from 'node:fs';
const files=process.argv.slice(2);
if(!files.length)throw Error('Usage: node report.mjs run1.json [run2.json]');
for(const path of files){
 const pack=JSON.parse(readFileSync(path,'utf8'));
 const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'–';
 const q=(xs,p)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]:'–';
 const med=xs=>q(xs,.5);
 const range=x=>[x.p10,x.p50,x.p90].map(y=>y??'–').join('/');
 console.log('## '+pack.limit+'戦上限・各'+pack.perCase+'系列\n');
 console.log('|条件|草原初回|獲得点 p10/50/90|装備可能|実採用|6武器 p10/50/90（成立数）|★2 p10/50/90（到達数）|グラム|全滅／遠征|通常 問／巡|グラム 問／巡|');
 console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
 for(const [name,{summary:s}] of Object.entries(pack.results)){
  console.log('|'+[name,s.firstGrass.successful+'/'+s.firstGrass.attempts,range(s.firstGrass.gearOnSuccess),pct(s.eligible,s.carried),pct(s.used,s.carried),
   range(s.firstSix)+' ('+s.firstSix.n+')',range(s.firstStar2)+' ('+s.firstStar2.n+')',s.gram.wins+'/'+s.gram.attempts,
   s.wipes+'/'+Math.round(s.trips.mean*pack.perCase),s.ordinary.questions.mean+'/'+s.ordinary.rounds.mean,s.gram.questions.mean+'/'+s.gram.rounds.mean].join('|')+'|');
 }
 console.log('\n|条件|戦闘|標本|G p10/50/90|魔素|石|欠片|粉|エッセンス|装備枠中央値（6人）|図鑑敵/装備|');
 console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
 for(const [name,row] of Object.entries(pack.results))for(const marker of [10,30,50,100,300]){
  const xs=row.runs.flatMap(x=>x.snapshots[marker]?[x.snapshots[marker]]:[]);if(!xs.length)continue;
  const g=xs.map(x=>x.gold);
  console.log('|'+[name,marker,xs.length,[.1,.5,.9].map(p=>q(g,p)).join('/'),
   ...['mana','stone','fragment','powder','essence'].map(k=>med(xs.map(x=>x.stock[k]))),[0,1,2,3,4,5].map(i=>med(xs.map(x=>x.gearAboard[i]))).join('/'),
   med(xs.map(x=>x.monsterCatalog))+'/'+med(xs.map(x=>x.catalog))].join('|')+'|');
 }
 console.log('\n|条件|結果ランク|G戦闘|G売却|G宿|G蘇生|G解放|G転職|G強化|G全再|G数値|学習石|分解欠片|');
 console.log('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
 for(const [name,{summary:s,runs}] of Object.entries(pack.results)){
   const e=(kind,key='gold')=>med(runs.map(x=>x.final.economy[kind]?.[key]??0));
   console.log('|'+[name,Object.entries(s.rank).map(row=>row.join(':')).join(' '),...['battleRewards','sellGear','inn','revive','unlock','changeJob','enhance','enchant','reroll'].map(k=>e(k)),
      e('study','stone'),e('dismantle','fragment')].join('|')+'|');
 }
}
