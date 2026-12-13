import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(process.argv[2],'utf8'));
const names={beginner:'初心者',standard:'標準',expert:'熟練者'};
const points={entry:'初挑戦',c25:'図鑑25%',c50:'図鑑50%',c75:'図鑑75%',c100:'図鑑100%',bossEntry:'ボス初戦',bossWin:'ボス初勝利',next:'次★初挑戦'};
const metrics=['battle','questions','trips','lv','earnedAp','spentAp','unspentAp','gold','pendingGold','onTierWeapon','weaponEnhance'];
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1}).format(v):'—';
console.log('# 自然進行：成長・資産の詳細台帳\n');
console.log('公開相当・初期6人・正答率80%・学習日誌なし。各方策12シード、上限300戦。以下は到達系列のみの中央値。未観測の場面は表から省くが試行の分母に残す。詳細なP10/P90、資産、全系列は[計測の成果物](https://github.com/MTE317/english-quest/actions/runs/49070586988)を参照。\n');
console.log('戦・問・遠征は開始からの累計。獲得APは初期20を除く戦闘分の1人あたり、消費APは6人合計。装備は当★以上の武器を持つ人数と武器強化中央値。次★初挑戦は前★や図鑑の完了を意味しない。ボスは走行ルート上で地点マスターに割り当てられたボス（中ボスの井守のグラムを含む）。\n');
for(const [key,title] of Object.entries(names)){
 const profile=data[key];
 assert.equal(profile.n,12);
 assert.deepEqual([...profile.seeds].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1));
 assert.deepEqual(profile.limits,[300]);
 console.log('## '+title+'\n');
 console.log('| ★ | 時点 | 到達 | 戦 | 問 | 遠征 | Lv | 獲得AP/人 | 消費AP/組 | 残AP/人 | 所持G | 未精算G | 当★武器 | 武器強化 |');
 console.log('|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
 for(const [star,stages] of Object.entries(profile.stars)){
  for(const [id,label] of Object.entries(points)){
   const s=stages[id];
   if(s.observed===0)continue;
   console.log('| '+[star,label,`${s.observed}/${s.total}`,...metrics.map(k=>fmt(s.metrics[k]?.median))].join(' | ')+' |');
  }
 }
 console.log();
}
