import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {weaponHands,DUAL_WIELD_TYPES} from '../../js/dual-wield.js';
import {goldJobUnlockFee} from '../../js/temple.js';
import {armorWeights,shieldWeights,weaponWeights,caps} from './policy.mjs';

const dir=new URL('./',import.meta.url), data=await loadLiveData();
const label={25:'S',21:'A',18:'B',15:'C',12:'D'};
const category={L:'light',M:'medium',H:'heavy'};
const armorJP={L:'軽',M:'中',H:'重'};
const slots=['head','body','arm'];
const initial=new Map([['knight',24],['paladin',24],['monk',16],['demon_lord',17],['gunner',17]]);
const pool=Array.from({length:7},(_,i)=>dropRefreshPool(data,i+1).flatMap(row=>row.defs).sort((a,b)=>a.id.localeCompare(b.id)));
const source=readFileSync(new URL('jobs.seed.tsv',dir),'utf8').trim().split('\n').slice(1);
const weaponName=kind=>data.weaponTypes.get(kind)?.name;
function firstPiece(predicate) {
  for (const [i,defs] of pool.entries()) {
    const def=defs.find(predicate);
    if (def) return {id:def.id,name:def.name,sourceStar:i+1,itemStar:def.star};
  }
  return null;
}
function profile(raw, preferredHands) {
  const [main,offhand,armor]=raw.split(','); const off=offhand==='-'?null:offhand;
  assert(weaponName(main)&&armor.length===3,raw);
  const armorNames=[...armor].map(x=>category[x]);
  const amp=armorNames.reduce((n,cat,i)=>n+armorWeights[cat][slots[i]],0);
  const sh=Object.hasOwn(shieldWeights,off);
  if(off&&!sh) assert(DUAL_WIELD_TYPES.includes(main)&&DUAL_WIELD_TYPES.includes(off),raw);
  const minHands=off?1:preferredHands;
  const primary=firstPiece(d=>d.slot==='weapon'&&d.kind===main&&(!minHands||weaponHands(data,d)===minHands));
  const secondary=off?firstPiece(d=>sh?d.slot==='shield'&&d.kind===off:d.slot==='weapon'&&d.kind===off&&weaponHands(data,d)===1):null;
  const armorSources=armorNames.map((cat,i)=>firstPiece(d=>d.slot===slots[i]&&d.armorWeight===cat));
  assert(primary && (!off || secondary) && armorSources.every(Boolean),raw);
  return {main,offhand:off,armor,hands:weaponHands(data,data.equipment.get(primary.id)??data.individualEquipment.definitions.get(primary.id)),total:weaponWeights[main]+amp+(off?(sh?shieldWeights[off]:weaponWeights[off]):0),
    earliestCommonPoolStar:Math.max(primary.sourceStar,secondary?.sourceStar??0,...armorSources.map(x=>x.sourceStar)),
    sampleEquipmentIds:[primary.id,secondary?.id,...armorSources.map(x=>x.id)].filter(Boolean),
    name:weaponName(main)+(off?'＋'+(sh?data.shieldTypes.get(off).name:weaponName(off)):'')+' / '+[...armor].map(x=>armorJP[x]).join(''),
    ...(off&&!sh?{requiresLearnedEquippedDualWieldFor:[...new Set([main,off])]}:{})};
}
function findBlocked(jobId, cap, standard, alt) {
  const opts=[standard.main,alt.main,'gun','sword','dagger','greatsword'];
  for(const raw of opts.flatMap(w=>['great_shield','shield','small_shield','-'].map(o=>[w,o,'HHH'].join(',')))) {
    const [w,o]=raw.split(',');
    if(o!=='-'&&!pool.some(row=>row.some(d=>d.slot==='weapon'&&d.kind===w&&weaponHands(data,d)===1))) continue;
    const build=profile(raw);
    if(build.total>cap) return build;
  }
  assert.equal(cap,25,jobId);
  return null;
}
const crossBuilds = {
  black_mage: [
    ['sword,small_shield,LML','剣＋盾。魔導書を外すことで失う魔法補助と、継承した武器条件技を別計測。'],
    ['gun,-,LLL','銃を持つ術者。通常火力・命中と攻撃魔法／回復補助の不利益を確認。'],
    ['fan,great_shield,LML','大盾防御と支援／術火力の両立を狙う境界。合計13で上限12を超える。'],
  ],
  warrior: [
    ['tome,-,HHH','魔導書を持つ戦士。MAG成長と武器条件を維持したまま、継承魔法との差を確認。'],
  ],
  monk: [
    ['staff,small_shield,MMM','杖を持つ物理職。拳条件の連撃を失うことと、回復・引継ぎ気功を別評価。'],
  ],
  gunner: [
    ['gun,great_shield,LLL','片手銃＋盾と二丁を比較。盾で手数を買えるか。'],
    ['gun,gun,HMM','銃二丁＋重頭は上限18を2超過。軽頭腕と重胴なら19で1超過。'],
  ],
  spellblade: [
    ['sword,small_shield,LHM','物理と魔法を両立。現行の専用付与と検証C50を独立に測り、無条件の50:50合成はしない。'],
  ],
};
const jobs=source.map(line=>{
  const [id,standardRaw,altRaw,secondaryRole,alternativeFocus,reason]=line.split('\t');
  const j=data.jobsById.get(id);
  assert(j,id);
  const cap=caps[id], fee=goldJobUnlockFee(data,id);
  const standard=profile(standardRaw,['dragoon','bard','jester'].includes(id)?2:undefined);
  const alternative=profile(altRaw);
  assert(standard.total<=cap,`${id} standard ${standard.total}/${cap}`);
  assert(alternative.total<=cap,`${id} alternative ${alternative.total}/${cap}`);
  const grades={...data.combatRulebook.jobGrades.get(id),mnd:data.combatRulebook.healing.jobGrades.get(id)};
  const strengths=Object.entries(grades).filter(([,v])=>v==='A').map(([k])=>k.toUpperCase());
  const unlock=j.tier==='base'?'開始時から選択可':`神殿で ${fee.toLocaleString('en-US')}Gで解放、初回転職500G`;
  const blocked=findBlocked(id,cap,standard,alternative);
  const specialBuilds=(crossBuilds[id]??[]).map(([raw,question])=>{
    const build=profile(raw); return {...build,admissible:build.total<=cap,question};
  });
  return {id,name:j.name,tier:j.tier,unlock,jobUnlockGold:fee??0,primaryRole:j.role,secondaryRole,strengths,style:j.style,
    cap,bracket:label[cap],sensitivityCap:initial.get(id)??cap,reason,standard,alternative,alternativeFocus,blockedByWeight:blocked,specialBuilds};
});
assert.equal(jobs.length,50);
assert.deepEqual(jobs.map(j=>j.id).sort(),data.jobs.map(j=>j.id).sort());
writeFileSync(new URL('jobs.json',dir),JSON.stringify(jobs,null,2)+'\n');
const by=W=>Object.entries(W).map(([k,v])=>`${weaponName(k)} ${v}`).join('、');
const build=b=>b?`${b.name}＝${b.total}`:'なし（現行設定の理論最大が25）';
const rows=jobs.map(j=>`| ${j.name} / \`${j.id}\` | ${j.unlock} | ${j.primaryRole}／${j.secondaryRole} | ${j.strengths.join('・')||'Aなし'} | ${j.style.replaceAll('|','／')} | ${j.bracket} ${j.cap} | ${build(j.standard)} | ${build(j.alternative)}：${j.alternativeFocus} | ${build(j.blockedByWeight)} | ${j.reason} |`);
const text=[
'# 全50職の重量上限・ビルド案',
'',
'基準は main `1cf5dc6217bbdfb1a0d527a6de89daf8b6ff77ad`。ゲームの公開設定で読み込んだジョブ・能力成長、神殿の解放処理、通常ドロップのデータに照合した設計候補。ゲーム本体は変更しない。',
'',
'## 重量設定（初期比較用）',
'',
'- 16武器種：'+by(weaponWeights)+'。',
'- 防具の頭・胴・腕の順に、軽装 1/2/1（計4）、中装 2/4/2（計8）、重装 4/7/4（計15）。混成可。盾は小盾2、盾3、大盾5。マント・装飾品は0。',
'- 片手・両手の重量には初期比較で差を付けない。両手武器は副手を使えないこと自体が代償。主副手の条件は公開中の個別装備定義に従う（例：通常の杖・槍・楽器は片手品あり、魔導書は両手）。二刀流には対応パッシブの習得とセットが必要。上限でこれらの条件を上書きしない。',
'- 個別例外は初期比較で未採用。軽量な重防具は、重装のDEF・HPを維持したまま重量だけ落とすと支配的。例外を作るなら防御・固定効果・入手時点のどれかで具体的な代償とセットにし、★違いの乗り換えで重量が勝手に増えないようにする。',
'',
'## 読み方と限界',
'',
'- 上限は職固定。解放は基本8職が開始時、追加36職が3,000G、伝説6職が12,000G。追加職・伝説職は別途、初回転職500G。旧 `job_unlocks.csv` の神殿Lvは現行のゴールド解放に適用されない。現在の公開ゲームで装備を揃えるのはドロップが中心であり、旧製作解放を前提にしない。',
'- 軽/中/重は頭・胴・腕の順。標準は役割を使いやすい構成、代替は違う手口の構成候補。重量だけで弾かれる例は、持ち方は合法な構成から選ぶ。',
'- `jobs.json` の装備IDは実際の通常ドロッププールで最初に候補になる各部位を示す。★はプールの初出で、揃う時期、入手保証、スキルの使用可否、全て同じ★で組めることを意味しない。継承前提の二刀流には必要武器種データを残した。数表から解放直後の最適装備は断定しない。',
'',
'## 上限の感度と見送り事項',
'',
'- 初期案は5区分（S25/A21/B18/C15/D12）。職ごとに強さの序列を設けず、役割に応じて基本職と伝説職も同区分に置く。例：騎士25、勇者21、黒魔道士12、賢者12、白魔道士15、聖者15。',
'- S25は現行の標準重量で物理的に組める理論最大（片手銃または片手槍5＋大盾5＋全重装15）。S24はこの一組を弾くが、騎士の剣＋大盾＋全重装23と聖騎士の鎚＋大盾＋全重装24を維持。S23は後者まで弾く。',
'- B18の拳＋全重装は17、銃二丁＋全中装は18、魔導書＋全重装は18。個別値は武闘家16（重装拳不可）、銃士17（両銃は腕/頭を軽くして可）、魔王17（書は全重装を断念）を感度候補とし、初期A〜Eの結果には混ぜない。',
'- D12の重胴＋軽い頭腕＋魔導書は12。C15の白魔道士は片手杖＋大盾＋軽頭腕・中胴が14。B/Aより軽い枠に別の能力ボーナスは足さず、装備固有RES・MAG・MP、手番と武器条件を利点にする。',
'- 重装SPDの維持とゼロ案は別比較。重量%パッシブ・最大重量増加・軽量化エンチャントは初期案に入れない。実戦データなしで個別値を採用しない。',
'',
'## 一覧',
'',
'| 職 / ID | 解放時点 | 主役割／副役割 | 成長A | 現行の戦術 | 上限 | 標準 | 代替・固有の狙い | 重量超過の例 | 理由 |',
'|---|---|---|---|---|---:|---|---|---|---|',
...rows,
'',
'## 通常と異なるビルドの追加対照',
'',
'| 職 | 対照構成 | 重量判定 | 実戦で切り分ける点 |',
'|---|---|---|---|',
...jobs.flatMap(j=>j.specialBuilds.map(b=>`| ${j.name} | ${build(b)} | ${b.total}/${j.cap}・${b.admissible?'可':'超過'} | ${b.question} |`)),
'',
'同じ武器種でも片手・両手は装備IDに従う。重装によるSPD補正は現行DEX世代では各部位－15%を3で平均し（全重装－15%）、軽装各部位＋5%・盾武器の補正と合成する。重量上限の影響だけを見る試験では残す。完全撤廃は軽装のRES・MAG・MP等の価値とあわせて別の性能変更として検証する。',
'',
'再生成：リポジトリ直下で `node game/verification/equipment-weight/job-profiles.mjs`。生成時に50職のID完全一致、各構成の上限、各武器・盾・防具の通常ドロップ実在、片手条件と二刀流対応武器種を検査する。個別技能の実戦結果はこの表と区別する。',
].join('\n')+'\n';
writeFileSync(new URL('jobs.md',dir),text);
console.log(`${jobs.length} profiles; ${jobs.filter(j=>j.blockedByWeight).length} with example excluded by cap`);
