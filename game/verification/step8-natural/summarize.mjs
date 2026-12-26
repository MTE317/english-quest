// STEP8-2: aggregate actual natural campaign rows; never infer missing stars.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {weaponStarFactor,armorStarFactor} from '../../js/early-encounter-balance.js';
import {enchantCost} from '../../js/enchantment-roll.js';
import {enchantPowderCost} from '../../js/workshop-materials.js';
export const CASES=[['adaptive-1','100% お香あり'],['adaptive-0.9','90% お香あり（★11終了準備から変更）'],['adaptive-0.8','80% お香あり（★11途中から変更）'],['adaptive-none','100% お香なし']];
const sum=(items,fn)=>items.reduce((s,x)=>s+fn(x),0);
const by=(row,kind,field)=>row.flow[kind]?.[field]??0;
const metric=(row,kind)=>row.battleKinds[kind]??{battles:0,wins:0,questions:0,winQuestions:0,lossQuestions:0,mp:0,hp:0,ko:0};
const fixed=(n,d=1)=>Number(n.toFixed(d));
const ratio=(a,b)=>b?fixed(100*a/b,1):null;
const average=(a,b)=>b?fixed(a/b,1):null;
export function validateCases(rows,config){
  let prior=null,q=0,correct=0;
  for(const row of rows){
    assert.equal(row.star,(prior?.star??0)+1,'consecutive stars');
    if(config){assert.equal(row.accuracy,config.accuracy);assert.equal(row.incenseMode,config.incenseMode);}
    if(prior){assert.equal(prior.stop,'stage-complete','did not progress through incomplete stage');assert.deepEqual(row.start,prior.end,'cross-stage resource carry');assert.equal(row.startLevel,prior.endLevel,'cross-stage level carry');}
    for(const [key,start] of Object.entries(row.start)){
      assert.equal(row.end[key],start+sum(Object.values(row.flow),f=>f[key]??0),`star ${row.star} ledger ${key}`);
      assert(row.end[key]>=0,`negative ${key}`);
    }
    const field=Object.entries(row.battleKinds).filter(([k])=>k!=='arena').map(([,v])=>v);
    assert.equal(sum(field,b=>b.battles),row.battles,'field battles');
    assert.equal(sum(field,b=>b.wins),row.wins,'field wins');
    assert.equal(sum(Object.values(row.battleKinds),b=>b.questions),row.questions,'battle question ledger');
    assert.equal(sum(Object.values(row.learningReasons),n=>n),row.questions,'learning reason ledger');
    assert.equal(row.expHistory.length,row.runs,'expedition history');
    assert.equal(sum(row.expHistory,e=>Number(e.wipe)),row.wipes,'wipe ledger');
    assert.equal(sum(row.expHistory,e=>Number(e.retreated)),row.retreats,'retreat ledger');
    assert.equal(sum(row.expHistory,e=>e.cleared),row.clears,'clear ledger');
    assert(row.correct>=0&&row.correct<=row.questions);
    q+=row.questions;correct+=row.correct;
    assert.equal(row.totalQuestions,q,'cumulative questions');assert.equal(row.totalCorrect,correct,'cumulative correct');
    if(row.stop==='stage-complete'){assert(row.bossDone&&row.endLevel>=row.star*10);assert(row.gear.every(m=>m.lv>=row.star*10));}
    prior=row;
  }
  return rows;
}
export function stageSummary(row,caseName){
  const {star,battles,wins,wipes,retreats,runs,questions,correct,clears,stop,startLevel,endLevel,gear}=row;
  const normal=metric(row,'normal'),strong=metric(row,'strong'),boss=metric(row,'boss'),midboss=metric(row,'midboss'),bounty=metric(row,'bounty'),arena=metric(row,'arena');
  return {case:caseName,star,stop,startLevel,endLevel,runs,clears,battles,wins,fieldWinPct:ratio(wins,battles),wipes,retreats,timeouts:row.timeouts,questions,correct,actualCorrectPct:ratio(correct,questions),questionsPerWin:average(sum([normal,strong,boss,midboss,bounty],x=>x.winQuestions),wins),roadWins:normal.wins+strong.wins,roadBattles:normal.battles+strong.battles,roadWinQuestions:average(normal.winQuestions+strong.winQuestions,normal.wins+strong.wins),normalWins:normal.wins,normalBattles:normal.battles,normalWinQuestions:average(normal.winQuestions,normal.wins),strongWins:strong.wins,strongBattles:strong.battles,strongWinQuestions:average(strong.winQuestions,strong.wins),bossWins:boss.wins,bossBattles:boss.battles,bossWinQuestions:average(boss.winQuestions,boss.wins),midbossWins:midboss.wins,midbossBattles:midboss.battles,bountyWins:bounty.wins,bountyBattles:bounty.battles,bountyOffers:row.bountyOffers,bountyAccepted:row.bounties,arenaWins:arena.wins,arenaBattles:arena.battles,arenaQuestions:arena.questions,mpSpent:sum(Object.values(row.battleKinds),b=>b.mp),hpSpent:sum(Object.values(row.battleKinds),b=>b.hp),knockouts:sum(Object.values(row.battleKinds),b=>b.ko),startGold:row.start.gold,endGold:row.end.gold,netGold:row.end.gold-row.start.gold,expeditionGrossLoot:row.gross,expeditionGoldNet:by(row,'expedition','gold'),salvageGold:by(row,'salvage','gold'),shopGold:-by(row,'shop','gold'),workshopGold:-by(row,'enhance','gold'),alchemyGold:-by(row,'alchemy','gold'),jobsGold:-by(row,'jobs','gold'),guildGoldNet:by(row,'guild','gold'),arenaGoldNet:by(row,'arena','gold'),startMana:row.start.mana,endMana:row.end.mana,expeditionManaNet:by(row,'expedition','mana'),workshopMana:-by(row,'enhance','mana'),alchemyMana:-by(row,'alchemy','mana'),jobMana:-by(row,'jobs','mana'),startStone:row.start.stone,endStone:row.end.stone,salvageStoneNet:by(row,'salvage','stone'),workshopStone:-by(row,'enhance','stone'),endEssence:row.end.essence,endPowder:row.end.powder,endCrystals:row.end.crystals,endFeather:row.end.feather,weaponSameStar:gear.filter(m=>m.weapon===star).length,weaponBelowStar:gear.filter(m=>m.weapon<star).length,weaponAverageStar:average(sum(gear,m=>m.weapon),gear.length),weaponAverageEnh:average(sum(gear,m=>m.enh),gear.length),equipSameStar:sum(gear,m=>m.equip.filter(x=>x.star===star).length),equipTotal:sum(gear,m=>m.equip.length),upgrades:row.upgrades,reforges:row.reforges,promotions:row.promotions,blockGold:row.blockGold,blockMana:row.blockMana,blockStone:row.blockStone,sold:row.sold,dismantled:row.dismantled,brewCount:row.brewCount,brewBlocked:row.brewBlocked,apSpent:row.apSpent,remainingAP:sum(gear,m=>m.ap),skillsLearned:row.skillsLearned,skillUpgrades:row.skillUpgrades,jobChanges:row.jobChanges.join('|'),jobBlocked:row.jobBlocked,worldStones:row.stones,uniqueClears:row.uniqueClears,answeredVocabulary:row.learnedWords,everMasteredVocabulary:row.masteredWords,learningNew:row.learningReasons.new??0,learningDue:row.learningReasons.due??0,learningPractice:row.learningReasons.practice??0,learningRetry:row.learningReasons.retry??0};
}
export function validateBoundary(row,boundary){
  assert.equal(boundary.nextStar,row.star+1,'boundary star');assert.equal(boundary.questions,row.totalQuestions,'boundary questions');assert.equal(boundary.correct,row.totalCorrect,'boundary correct');assert.equal(boundary.gold,row.end.gold,'boundary gold');
  const total=re=>sum(Object.entries(boundary.materials).filter(([k])=>re.test(k)),([,n])=>n);
  assert.equal(total(/^mana_star_/),row.end.mana,'boundary mana');assert.equal(total(/^essence_v2_/),row.end.essence,'boundary essence');assert.equal(total(/^enhancement_stone_star_/),row.end.stone,'boundary stones');assert.equal(boundary.materials.enchant_powder??0,row.end.powder,'boundary powder');assert.equal(total(/^rarity_/),row.end.crystals,'boundary crystals');assert.equal(boundary.items.return_feather??0,row.end.feather,'boundary return feather');
  assert.equal(boundary.stones.length,row.stones,'boundary transfer stones');assert.deepEqual(boundary.party.map(m=>({lv:m.lv,ap:m.ap,job:m.job})),row.gear.map(m=>({lv:m.lv,ap:m.ap,job:m.job})),'boundary party');
  return true;
}
// Checkpoint is the actual town save, not a synthetic final party.
export function validateCheckpoint(rows,checkpoint){
  assert(rows.length>0);
  const last=rows.at(-1);
  const game=JSON.parse(Object.fromEntries(checkpoint.gameStorage)['englishQuest.save.v5']).game;
  const learning=JSON.parse(Object.fromEntries(checkpoint.learningStorage)['englishQuest.learning.v2']);
  assert.equal(game.party.length,6,'six party members');
  assert.equal(checkpoint.config.accuracy,last.accuracy,'checkpoint accuracy');
  assert.equal(checkpoint.config.incenseMode,last.incenseMode,'checkpoint incense');
  assert(checkpoint.totalQuestions>=last.totalQuestions,'checkpoint cumulative questions');
  assert(checkpoint.totalCorrect>=last.totalCorrect,'checkpoint cumulative correct');
  if(checkpoint.row==null){
    assert.equal(last.stop,'stage-complete');
    assert.equal(checkpoint.star,last.star+1);
    assert.equal(checkpoint.totalQuestions,last.totalQuestions);
    assert.equal(checkpoint.totalCorrect,last.totalCorrect);
    assert.equal(game.gold,last.end.gold);
    assert.equal(game.party.reduce((n,m)=>Math.min(n,m.lv),Infinity),last.endLevel);
    assert.deepEqual(game.party.map(m=>({lv:m.lv,ap:m.ap,job:m.job})),last.gear.map(m=>({lv:m.lv,ap:m.ap,job:m.job})));
    if(checkpoint.star===13)assert(game.party.every(m=>m.lv===120),'final six Lv120');
  }else{
    assert.equal(checkpoint.star,last.star+1,'in-progress checkpoint follows completed rows');
    assert.equal(checkpoint.row.star,checkpoint.star);
    assert.deepEqual(checkpoint.row.start,last.end);
  }
  assert.equal(Object.values(learning.daily).reduce((n,d)=>n+d[0],0),checkpoint.totalQuestions,'checkpoint learning answers');
  assert.equal(Object.values(learning.daily).reduce((n,d)=>n+d[1],0),checkpoint.totalCorrect,'checkpoint learning correct');
  return checkpoint.star===13&&checkpoint.row==null;
}
// Attribution is at entered-site and terminal expedition outcome granularity,
// not an estimate of the individual battle win rate for the site.
export function siteSummary(row,caseName,nodes){
  const sites=new Map();
  const at=id=>{assert(nodes.has(id),`unknown site ${id}`);if(!sites.has(id)){const n=nodes.get(id);sites.set(id,{case:caseName,stageStar:row.star,region:n.region??1,site:id,siteStar:n.rank,entries:0,clears:0,terminalWipes:0,terminalRetreats:0});}return sites.get(id);};
  for(const e of row.expHistory){for(const id of e.path)at(id).entries++;const terminal=at(e.path.at(-1));if(e.wipe)terminal.terminalWipes++;if(e.retreated)terminal.terminalRetreats++;}
  for(const [id,n] of Object.entries(row.siteClears))at(id).clears+=n;
  const all=[...sites.values()];assert.equal(sum(all,x=>x.clears),row.clears,'site clears');assert.equal(sum(all,x=>x.terminalWipes),row.wipes,'terminal wipe count');assert.equal(sum(all,x=>x.terminalRetreats),row.retreats,'terminal retreat count');
  for(const x of all)assert(x.entries>=x.clears,'site clears exceed visits');return all.sort((a,b)=>a.region-b.region||a.site.localeCompare(b.site));
}
const csvCell=x=>x===null||x===undefined?'':typeof x==='string'?'"'+x.replaceAll('"','""')+'"':String(x);
const format=n=>n===null?'—':Number.isFinite(n)?n.toLocaleString('ja-JP'):String(n);
const mdRow=values=>'| '+values.map(format).join(' | ')+' |';
const mdHeader=x=>[mdRow(x),mdRow(x.map((_,i)=>i===0?'---':'---:'))].join('\n');
export function renderReport(cases,stamp){
  const lines=[`# STEP8-2 自然育成・4条件比較（${stamp}）`,'','基準：PR #900 マージ後の main、seed 317、現在配置敵レベル優先の経路、標準戦闘AI。お香なしは正答率100%。★1〜10は同じ回復・購入・強化方針。後半は80%条件の★11第5遠征後から強回復道具方針を採用、80/90%の★12は合法なボス優先経路を併用（90%の★11地域ボス勝利は変更前）。詳細はSTEP8-2.md。記録された完了★だけを集計。ゲーム数値は変更していない。単一シード・異なる探索経路であり、各勝率を独立試行の厳密な推定とは扱わない。遠征戦数は闘技場を除き、問題数は闘技場を含む。','','## 全体集計','',mdHeader(['条件','完了★','Lv','遠征','勝/戦','全滅','撤退','回答','実正答率','残高G','魔素','石','粉','闘技場勝/戦'])];
  for(const c of cases){const a=c.summary.filter(x=>x.stop==='stage-complete'),last=a.at(-1);if(!last)continue;lines.push(mdRow([c.label,last.star,last.endLevel,sum(a,r=>r.runs),`${sum(a,r=>r.wins)}/${sum(a,r=>r.battles)}`,sum(a,r=>r.wipes),sum(a,r=>r.retreats),sum(a,r=>r.questions),`${ratio(sum(a,r=>r.correct),sum(a,r=>r.questions))}%`,last.endGold,last.endMana,last.endStone,last.endPowder,`${sum(a,r=>r.arenaWins)}/${sum(a,r=>r.arenaBattles)}`]));}
  for(const c of cases){
    lines.push('',`## ${c.label}`,'','### 難易度と育成','',mdHeader(['★','遠征','勝/戦','全滅','撤退','回答','道中勝/戦','道中勝利問数','ボス勝/戦','ボス勝利問数','闘技場勝/戦','同★武器/6','武器平均+','未使用AP']));
    for(const r of c.summary)lines.push(mdRow([r.stop==='stage-complete'?r.star:`${r.star}（未完）`,r.runs,`${r.wins}/${r.battles}`,r.wipes,r.retreats,r.questions,`${r.roadWins}/${r.roadBattles}`,r.roadWinQuestions,`${r.bossWins}/${r.bossBattles}`,r.bossWinQuestions,`${r.arenaWins}/${r.arenaBattles}`,`${r.weaponSameStar}/6`,r.weaponAverageEnh,r.remainingAP]));
    lines.push('','### 経済（G）','',mdHeader(['★','開始','遠征純増','売却','店','工房','調合','転職','ギルド純増','闘技場純増','終了','純増']));
    for(const r of c.summary)lines.push(mdRow([r.stop==='stage-complete'?r.star:`${r.star}（未完）`,r.startGold,r.expeditionGoldNet,r.salvageGold,r.shopGold,r.workshopGold,r.alchemyGold,r.jobsGold,r.guildGoldNet,r.arenaGoldNet,r.endGold,r.netGold]));
    lines.push('','### 素材・装備強化・転職','',mdHeader(['★','取得魔素(遠征純増)','工房魔素','調合魔素','転職魔素','残魔素','残石','残精髄','残粉','強化回数','素材不足(魔素/石)','転職']));
    for(const r of c.summary)lines.push(mdRow([r.stop==='stage-complete'?r.star:`${r.star}（未完）`,r.expeditionManaNet,r.workshopMana,r.alchemyMana,r.jobMana,r.endMana,r.endStone,r.endEssence,r.endPowder,r.upgrades,`${r.blockMana}/${r.blockStone}`,r.jobChanges.replaceAll('|','、')||'—']));
    lines.push('','継承・覇者初勝利（ネタバレを避けて等級IDのみ）: '+c.rows.flatMap(r=>r.arenas.filter(a=>a.outcome==='win').map(a=>`${a.tier}: Lv${a.lv} / ${a.questions}問`)).join('、')+'。');
  }
  lines.push('','## 読み方','','- ゴールドの遠征純増は全滅損失等を含む残高差。勝利時のロールされたグロス報酬や売却収入と区別。店・工房・調合・転職は支出額（正の値）。','- 道中戦はログの通常・強敵を合算する。検証用カテゴリは旧monster.roleを参照していたため、現行配置の強敵14種は★1〜7の通常欄に含まれ得る（実戦エンジン、勝敗、報酬は現行で影響なし）。個別の通常/強敵勝率の判断には再分類を伴う追加計測が必要。ボス勝利問題数は勝った戦闘のみ、失敗問数は総回答数に含まれる。','- 素材不足は強化候補を再評価した延べ回数で、必要不足個数ではない。素材数は全等級合計。現行の購入・調合・装備おすすめ・スキル習得の一定方針による結果であり、全てのプレイスタイルを代表しない。','- 「完了★」は全員がLv(★×10)以上+その★の地域ボス等1体以上の突破。全地点・全ての闘技場・全スキルの網羅を意味しない。','- すべての★の所持資源増減、前★からの残高/レベル引継ぎ、戦闘・問題数・学習理由の集計一致を検証。');
  return lines.join('\n')+'\n';
}
async function main(){
  const input=resolve(process.argv[2]??new URL('results',import.meta.url).pathname),output=resolve(process.argv[3]??input);
  const cases=[];
  for(const [key,label] of CASES){const txt=await readFile(resolve(input,key+'.jsonl'),'utf8');const rows=txt.trim().split('\n').filter(Boolean).map(JSON.parse);validateCases(rows,{accuracy:key==='adaptive-0.8'?.8:key==='adaptive-0.9'?.9:1,incenseMode:key==='adaptive-none'?'none':'standard'});cases.push({key,label,rows,summary:rows.map(row=>stageSummary(row,key))});}
  await mkdir(output,{recursive:true});
  const all=cases.flatMap(c=>c.summary),headers=Object.keys(all[0]);await writeFile(resolve(output,'step8-2-stages.csv'),headers.join(',')+'\n'+all.map(r=>headers.map(k=>csvCell(r[k])).join(',')).join('\n')+'\n');
  let boundaries=null;try{boundaries=JSON.parse(await readFile(resolve(input,'phase-boundaries.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(boundaries){
    const records=[];
    for(const c of cases){for(const row of c.rows){const b=boundaries[c.key.replace('adaptive-','')]?.[String(row.star)];if(!b)continue;validateBoundary(row,b);for(const [item,n] of Object.entries(b.materials))if(n)records.push([c.key,row.star,item,n]);}}
    await writeFile(resolve(output,'step8-2-material-boundaries.csv'),'case,star,material,quantity\n'+records.map(r=>r.map(csvCell).join(',')).join('\n')+'\n');
  }
  const live=await loadLiveData(),nodes=new Map(live.worldRoutes.nodes.map(n=>[n.id,n]));
  if(boundaries){
    const gaps=[];
    for(const c of cases)for(const row of c.rows){
      const b=boundaries[c.key.replace('adaptive-','')]?.[String(row.star)];
      if(!b)continue;
      for(const [i,m] of b.party.entries()){
        const star=k=>{const id=m.equipment[k]?.id;if(!id)return 1;const d=live.equipment.get(id);assert(d,'unknown gear '+id);return d.star;};
        const w=star('weapon'),body=star('body'),head=star('head'),arm=star('arm'),next=Math.min(12,row.star+1);
        gaps.push([c.key,row.star,i+1,m.job,w,body,head,arm,weaponStarFactor(row.star,w),armorStarFactor(row.star,body,head,arm),next,weaponStarFactor(next,w),armorStarFactor(next,body,head,arm)]);
      }
    }
    await writeFile(resolve(output,'step8-2-gap-boundaries.csv'),'case,star,member,job,weaponStar,bodyStar,headStar,armStar,currentWeaponFactor,currentArmorFactor,nextStar,nextWeaponFactor,nextArmorFactor\n'+gaps.map(r=>r.map(csvCell).join(',')).join('\n')+'\n');
  }
  // Optional cost illustration, not spending recorded by the campaign.
  const optional=[];
  for(const c of cases)for(const r of c.summary){
    const full=enchantCost(live,{star:r.star},'full'),single=enchantCost(live,{star:r.star},'single'),value=enchantCost(live,{star:r.star},'value'),powder=enchantPowderCost(live,'single');
    optional.push([c.key,r.star,full,single,value,powder,r.endGold,r.endPowder,60*single,60*powder,Math.min(Math.floor(r.endGold/single),Math.floor(r.endPowder/powder))]);
  }
  await writeFile(resolve(output,'step8-2-enchant-budget.csv'),'case,star,fullGold,singleGold,valueGold,singlePowder,endGold,endPowder,sixtySingleGold,sixtySinglePowder,maxSingleByGoldAndPowder\n'+optional.map(r=>r.map(csvCell).join(',')).join('\n')+'\n');
  const visits=cases.flatMap(c=>c.rows.flatMap(row=>siteSummary(row,c.key,nodes)));
  const legacyMismatches=[...live.monsters].filter(([id,m])=>(currentMonsterRole(live,id)==='strong')!==(m.role==='strong')).map(([id,m])=>({id,legacyRole:m.role,currentRole:currentMonsterRole(live,id)}));
  const mismatchIds=new Set(legacyMismatches.map(m=>m.id));
  const affected=live.worldRoutes.nodes.map(n=>({site:n.id,star:n.rank,region:n.region??1,ids:[...new Set((n.sections??[]).flatMap(s=>s.pool))].filter(id=>mismatchIds.has(id))})).filter(n=>n.ids.length);
  await writeFile(resolve(output,'step8-2-role-classification.json'),JSON.stringify({legacyMismatches,affected,impact:'metrics normal/strong only; no combat or reward changes'},null,2)+'\n');
  if(visits.length){
    const keys=Object.keys(visits[0]);
    await writeFile(resolve(output,'step8-2-sites.csv'),keys.join(',')+'\n'+visits.map(r=>keys.map(k=>csvCell(r[k])).join(',')).join('\n')+'\n');
    const regions=new Map();
    for(const r of visits){
      const k=[r.case,r.stageStar,r.siteStar,r.region].join(':');
      if(!regions.has(k))regions.set(k,{case:r.case,stageStar:r.stageStar,siteStar:r.siteStar,region:r.region,sites:0,entries:0,clears:0,terminalWipes:0,terminalRetreats:0});
      const a=regions.get(k);a.sites++;for(const f of ['entries','clears','terminalWipes','terminalRetreats'])a[f]+=r[f];
    }
    const rows=[...regions.values()].sort((a,b)=>a.case.localeCompare(b.case)||a.stageStar-b.stageStar||a.siteStar-b.siteStar||a.region-b.region);
    const headers=Object.keys(rows[0]);
    await writeFile(resolve(output,'step8-2-regions.csv'),headers.join(',')+'\n'+rows.map(r=>headers.map(k=>csvCell(r[k])).join(',')).join('\n')+'\n');
  }
  const stamp=new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(new Date());
  await writeFile(resolve(output,'step8-2-generated.md'),renderReport(cases,stamp));
  for(const c of cases)console.log(c.key,c.rows.map(r=>`${r.star}:${r.stop}`).join(' '));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
