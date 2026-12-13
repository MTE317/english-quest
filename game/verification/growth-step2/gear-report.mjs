import {readFileSync} from 'node:fs';
const input=JSON.parse(readFileSync(process.argv[2]??0,'utf8'));
const {coverage,metrics,battles}=input;
const index=new Map();
for(const row of metrics){
  const k=row.slice(0,8).join('/');
  if(!index.has(k))index.set(k,[]);
  index.get(k).push(row);
}
const cats=['weapon','head','body','arm','shield','cloak','accessory'];
const labels={weapon:'武器',head:'頭防具',body:'胴防具',arm:'腕防具',shield:'盾',cloak:'マント',accessory:'装飾'};
const rarities=['コモン','アンコモン','レア','エピック','レジェンド','アーティファクト','オリジン'];
const col=Object.fromEntries(input.schema.map((key,i)=>[key,i]));
const key=(row,name)=>row[col[name]];
const table=(h,rows)=>['| '+h.join(' | ')+' |','| '+h.map(()=> '---').join(' | ')+' |',...rows.map(r=>'| '+r.join(' | ')+' |')].join('\n');
const body=[];
body.push('### 公開通常枠での同系列比較の範囲','',
 table(['到達★','新銘柄数','ペア数','武器','頭防具','胴防具','腕防具','盾','マント','装飾','前★同系列なし'],coverage.map(r=>[
 r.star,r.nextDropBrands,r.brandPairs,...cats.map(c=>r.categories[c].pairs),r.unmatchedNext.length
 ])),'');
const headline={weapon:'base:weapon',head:'base:def',body:'base:def',arm:'base:def',shield:'base:def',cloak:'base:res',accessory:null};
const statLabels={hp:'HP',mp:'MP',mnd:'MND',str:'STR',dex:'DEX',mag:'MAG',def:'DEF',res:'RES',spd:'SPD',luk:'LUK'};
const format=m=>m?`${key(m,'up')}/${key(m,'n')}（${key(m,'pairedMedianPercent')===null?'—':key(m,'pairedMedianPercent')+'%'}）`:'—';
function found(star,cat,oldRarity,newRarity,oldEnh,newEnh,affixes,stat,gen='1:1'){
 return (index.get([star,gen,cat,oldRarity,newRarity,oldEnh,newEnh,affixes].join('/'))??[])
  .filter(m=>stat?key(m,'metric')===stat:key(m,'metric').startsWith('base:'));
}
function headlineRow(star,ra,rb,la,lb,affixes){
 return cats.map(cat=>{
   const rows=found(star,cat,ra,rb,la,lb,affixes,headline[cat]);
   return headline[cat]?format(rows[0]):rows.map(m=>statLabels[key(m,'metric').slice(5)]+':'+format(m)).join('<br>')||'—';
 });
}
for(const [ra,rb,la,lb] of [[0,0,5,0],[2,0,5,0],[2,2,5,3]]){
 body.push(`### ${rarities[ra]}+${la} → ${rarities[rb]}+${lb}：基礎値が上がる組合せ / 比較組合せ（ペア差中央値%）`,'',
   table(['到達★',...cats.map(c=>labels[c])],coverage.filter(x=>x.star>=2).map(x=>[x.star,...headlineRow(x.star,ra,rb,la,lb,'no_affixes')])),'');
}
body.push('### 武器の品質差：前★+5 → 現★コモン+0（基礎威力が上がる組合せ / 比較組合せ）','',
 table(['到達★','旧レア','旧エピック','旧レジェンド'],coverage.filter(x=>x.star>=2).map(x=>[x.star,
  ...[2,3,4].map(ra=>format(found(x.star,'weapon',ra,0,5,0,'no_affixes','base:weapon')[0]))
 ])),'');
body.push('### 重量・固定効果の差：同系列、コモン+0→コモン+0','',
 table(['到達★','重量減/同じ/増','固定効果のあるキーまたは実値が変化した組合せ'],
 coverage.filter(x=>x.star>=2).map(x=>{
   const weight=cats.flatMap(c=>found(x.star,c,0,0,0,0,'no_affixes','weight'));
   const fixed=cats.flatMap(c=>found(x.star,c,0,0,0,0,'no_affixes','changedFixedEffectKeys'));
   const count=(rows,k)=>rows.reduce((n,r)=>n+key(r,k),0);
   return [x.star,['down','same','up'].map(k=>count(weight,k)).join('/'),count(fixed,'up')+'/'+count(fixed,'n')];
 })),'');
body.push('### 付与込みの武器：旧レア+5→新コモン+0で付与・固定能力が下がった件数','',
 table(['到達★','STR','DEX','MAG','MND','その他の効果数'],
 ['2','3','4','5','6','7'].map(Number).filter(star=>coverage.some(x=>x.star===star)).map(star=>[star,
   ...['str','dex','mag','mnd','conditionalEffectCount'].map(stat=>{
     const [r]=found(star,'weapon',2,0,5,0,'actual_rolls',stat);
     return r?key(r,'down')+'/'+key(r,'n'):'—';
   })
 ])), '', '各銘柄ペアは3回の抽選。能力別の母数は両方0を除いた数。効果数は回避や耐性等の有用性・倍率を表さない。','');
const battleCases=battles;
if(battleCases.length)body.push('### 固定ペアでの実戦：旧+5からの乗り換え', '',
 table(['到達★','旧→新装備','敵','試行','同時更新枠','勝利 旧→新','出題数 旧→新','巡数 旧→新','HP/MP残割合 旧→新','上限停止 旧→新'],
 battleCases.map(r=>[r.star,rarities[r.from.rarity]+'+'+r.from.enh+' → '+rarities[r.to.rarity]+'+'+r.to.enh,r.role==='normal'?'道中':'ボス',r.n,r.swapped,
 r.before.wins+'→'+r.after.wins,r.before.questions+'→'+r.after.questions,r.before.rounds+'→'+r.after.rounds,r.before.hp+'/'+r.before.mp+' → '+r.after.hp+'/'+r.after.mp,r.before.timeout+'→'+r.after.timeout])), '');
console.log(body.join('\n').trimEnd());
