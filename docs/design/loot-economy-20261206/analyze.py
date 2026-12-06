"""Derive review tables from measured CSV. Python standard library only."""
import csv, json, math, statistics
from pathlib import Path

ROOT=Path(__file__).resolve().parent
R=ROOT/'results'
P=json.loads((ROOT/'proposal.json').read_text())
def read(name):
    return list(csv.DictReader((R/name).open()))
def write(name,rows):
    with (R/name).open('w') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
def val(key,metric,version='recommended',source=None):
    return float(next(x['mean'] for x in (source or D) if x['key']==key and x['metric']==metric and x['version']==version))
def fmt(x):
    if isinstance(x,str):return x
    if isinstance(x,int):return str(x)
    return f'{x:,.2f}' if abs(x)<100 else f'{x:,.0f}'
def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |']+['| '+' | '.join(map(fmt,r))+' |' for r in rows])

D=read('dungeon-results.csv');I=read('dungeon-inputs.csv');C=read('combat-summary.csv');F=read('profile-results.csv');M=read('map-summary.csv');E=read('enhancement-targets.csv')
def pv(style,policy,version,map,metric,stat='mean'):
    return float(next(x[stat] for x in F if x['style']==style and x['policy']==policy and x['version']==version and x['map']==str(map) and x['metric']==metric))
initial=read('initial-C-dungeon-results.csv')
farming=[]; learning=[]; budget=[]; salvage=[]
for n in I:
    k=n['key'];b=val(k,'battles');gold=val(k,'battleGold');powder=val(k,'powder')*.9
    for fixture in ['local','overlevel']:
        c=next(x for x in C if x['key']==k and x['fixture']==fixture)
        seconds=float(c['meanSecondsOnWin'])
        if not seconds:continue
        farming.append(dict(key=k,map=n['map'],star=n['star'],fixture=fixture,wins=int(c['wins']),trials=int(c['trials']),assumedSeconds=seconds,
            battleGPerMinute=gold*60/seconds,bountyGPerMinute=val(k,'bountyGold')*60/seconds,equipmentSaleGPerMinute=val(k,'allGearSale')*60/seconds,
            stoneVPerMinuteBeforeStarCap=val(k,'stoneEquivalent5',source=initial)*.9*60/seconds,
            stoneVPerMinuteAfterStarCap=val(k,'stoneEquivalent5')*.9*60/seconds,powderPerMinute=powder*60/seconds,
            method='ratio_of_means; 90% of all-drop resources approximation; no stock/skill growth; only winning combat fixtures'))
        learning.append(dict(key=k,fixture=fixture,questionsPerRun=float(c['meanQuestionsOnWin']),powderPerBattleQuestion=powder/float(c['meanQuestionsOnWin']),powderPerMinute=powder*60/seconds,compositionCurrentPowderPerMinute=60/(15*18),compositionCandidate3Per5PowderPerMinute=9*60/(15*18),compositionRecommendedPowderPerMinute=15*60/(15*18),compositionSelectedStonePerMinute=3*60/(15*18)))
    star=int(n['star']);income=gold+val(k,'bountyGold')-val(k,'fee');full=next(x for x in read('recommended-enchant.csv') if x['star']==n['star'])
    for version in ['current','mass_only','recommended']:
        p=val(k,'powder',version)*.9;g=income+val(k,'allGearSale',version)*.02
        fullG=float(full['fullG'] if version=='recommended' else full['currentFullG']);valueG=float(full['valueG'] if version=='recommended' else full['currentValueG']);valueP=5 if version=='recommended' else 10
        budget.append(dict(key=k,map=n['map'],star=star,version=version,approxPowder90pct=p,fullPowderOnlyBattles=10/(p/b),fullGoldOnlyBattles=fullG/(g/b),fullBothBattles=max(10/(p/b),fullG/(g/b)),valueBothBattles=max(valueP/(p/b),valueG/(g/b)),fullCapacityIfSoleSink=min(p/10,g/fullG),valueCapacityIfSoleSink=min(p/valueP,g/valueG),mutuallyExclusiveCapacities=True))
    old=val(k,'powder','mass_only')*20+sum(val(k,'fragments'+str(i),'mass_only')*x for i,x in enumerate([20,30,50,90,160],1))
    new=val(k,'powder')+sum(val(k,'fragments'+str(i)) for i in range(1,6))
    salvage.append(dict(key=k,oldMassSalvageThenSellG=old,recommendedSalvageThenSellG=new,recommendedWholeSaleG=val(k,'allGearSale'),comparison='disassembly resource resale only; direct monster materials excluded'))
write('farming-time.csv',farming);write('learning-comparison.csv',learning);write('enchant-capacity.csv',budget);write('salvage-resale.csv',salvage)

arrival=[]
for row in read('upgrade-first-passage.csv'):
    if row['metric']!='runs':continue
    c=next(x for x in C if x['key']==row['key'] and x['fixture']=='local')
    seconds=float(c['meanSecondsOnWin'])
    arrival.append(dict(key=row['key'],version=row['version'],target=row['target'],players=row['players'],censored=row['censored'],completed=row['n'],meanMinutes=float(row['mean'])*seconds/60 if int(row['n']) and seconds else '',medianMinutes=float(row['p50'])*seconds/60 if row['p50'] and seconds else '',p95Minutes=float(row['p95'])*seconds/60 if row['p95'] and seconds else '',basis='completed-only upgrade runs * mean winning local-fixture time; excludes unlock time; blank if no completion or no combat win'))
write('upgrade-time-estimates.csv',arrival)

long=[]
current=json.loads((R/'current-snapshot.json').read_text())
econ={int(r['dungeon_rank']):float(r['run_income']) for r in current['economy']}
for star in range(8,13):
    for battles in [3,6,10]:
        for enemies in [1,3,5]:
            for strong in [0,.1,.25]:
                # Assumed compositions only, not unimplemented MAP6+ engine results.
                normalDrops=battles*enemies*(1-strong)*2.5;strongDrops=battles*enemies*strong*6.5
                counts=[normalDrops*p/100+strongDrops*q/100 for p,q in zip(P['drop']['normalRarity'],P['drop']['strongRarity'])]
                s=sum(n*P['sale']['baseGoldByStar'][star-1]*m for n,m in zip(counts,P['sale']['rarityMultipliers']))
                f5=sum(counts[i]*P['dismantle']['fragmentCounts'][i] for i in [4,5,6])/3
                long.append(dict(star=star,battles=battles,enemiesPerBattle=enemies,strongEnemyFraction=strong,expectedGear=sum(counts),approxSaleBefore5GRounding=s,assumedBattleG=econ[star]*1.2,saleRatio=s/(econ[star]*1.2),stoneVEquivalent=f5,fixture='hypothetical; no region routes or rewards asserted'))
write('future-sensitivity.csv',long)

# Retention/time/failure sensitivities, separate from bootstrap ledgers.
sensitivity=[]
for n in I:
    k=n['key'];c=next(x for x in C if x['key']==k and x['fixture']=='local')
    questions=float(c['meanQuestionsOnWin'])
    if not questions:continue
    for retain in [.05,.1,.25,.5]:
        for questionSeconds in [4,7,12]:
            for success in [.6,.8,1]:
                seconds=questions*questionSeconds+val(k,'battles')*4+40
                sensitivity.append(dict(key=k,retention=retain,questionSeconds=questionSeconds,success=success,expectedKeptGear=val(k,'gear')*retain,expectedPowderOnAttempt=val(k,'powder')*(1-retain)*success,powderPerMinute=val(k,'powder')*(1-retain)*success*60/seconds,netGPerAttempt=(val(k,'battleGold')+val(k,'bountyGold'))*success-val(k,'fee')-econ[int(n['star'])]*.12,model='analytical independent loss rate; not measured defeat frequency; fee charged conservatively'))
write('retention-time-loss.csv',sensitivity)

ideal=[]
for strong,p in [('normal',.05),('strong',.12)]:
    for categories in [16,22]:
        for hand in [1,.5]:
            for affix in [.01,.05,.2]:
                probability=p*.35/categories*hand*affix
                ideal.append(dict(enemyTable=strong,weaponPoolAssumption=categories,handMatch=hand,affixMatchAssumption=affix,probabilityPerDrop=probability,medianDrops=math.ceil(math.log(.5)/math.log1p(-probability)),p95Drops=math.ceil(math.log(.05)/math.log1p(-probability)),assumption='hypothetical desired >=legendary category/hand/effects; actual affix acceptance not specified'))
write('ideal-item-sensitivity.csv',ideal)

report=['# 数値検証レポート','',f'基準main `{P["baseCommit"]}`。全45地点×四季×256 seed＝46,080遠征。通常の装備抽選・敵編成・G・素材・固有品は現行エンジンを使用。大量ドロップと経済案は設計用アダプター。供給表は全勝・帰還できた場合であり、実際の踏破率ではない。','',
'## 1. 地域平均（9地点を等重み、1地点踏破＝1遠征単位）','',
table(['MAP','現行装備','新装備','戦闘G','現行価格の大量売却G','推奨売却G','新・全分解粉'],[[m]+[float(next(x['equalDungeonMean'] for x in M if x['map']==str(m) and x['version']==v and x['metric']==metric)) for v,metric in [('current','gear'),('recommended','gear'),('recommended','battleGold'),('mass_only','allGearSale'),('recommended','allGearSale'),('recommended','powder')]] for m in range(1,6)]),
'','MAP1平均は★3の谷・★5の古城を含む。MAP間は同じ難度ではない。以下の地点別表を優先する。売却・分解は別々の全処分上限で、同時に獲得できない。粉には敵からの直接報酬を含む。','',
'## 2. 全45地点の実配置に基づく比較','',
table(['地点','MAP/★','戦闘','装備 現→新','新装備 P05–P95','戦闘G','賞金G期待値','新売却G','売却/戦闘'],[[n['key']+' '+n['name'],n['map']+'/'+n['star'],int(n['battles']),f'{val(n["key"],"gear","current"):.1f} → {val(n["key"],"gear"):.1f}',next(f'{float(x["p05"]):.0f}–{float(x["p95"]):.0f}' for x in D if x['key']==n['key'] and x['version']=='recommended' and x['metric']=='gear'),val(n['key'],'battleGold'),val(n['key'],'bountyGold'),val(n['key'],'allGearSale'),f'{val(n["key"],"allGearSale")/val(n["key"],"battleGold"):.1%}'] for n in I]),
'','個別の通常素材売却・石I〜V・レアリティ別・各四季・標準誤差は `dungeon-results.csv` / `season-results.csv`。1戦は当該遠征合計÷戦闘数。10遠征の期待値は×10、分位点は×10しない。','',
'## 3. 売却方式の比較','',
table(['MAP','現行価格','現行5%','現行10%','現行20%','★固定','★＋小レア差'],[[m]+[statistics.mean(float(r['mean']) for r in read('sale-comparison.csv') if r['map']==str(m) and r['scheme']==s) for s in ['current','percent5','percent10','percent20','fixed','recommended']] for m in range(1,6)]),
'','単位G/大量ドロップ遠征、全装備売却。5/10/20%案は1G切捨て下限1で比較し、現行10G丸めを適用しない。採用案は独立した5G丸め。装備売価と分解資源売価を同時に改定する。','',
'## 4. 強化の期待費用（失敗＋5ポイント救済込み）','',
table(['★','目標','現行 武器G','推奨 武器G','推奨石 I / II / III / IV / V'],[[s,t]+[float(next(r['expectedGold'] for r in E if r['star']==str(s) and r['target']==str(t) and r['version']==v and r['loadout']=='one_weapon')) for v in ['current','recommended']]+[' / '.join(f'{float(next(r["stone"+str(i)] for r in E if r["star"]==str(s) and r["target"]==str(t) and r["version"]=="recommended" and r["loadout"]=="one_weapon")):.2f}' for i in range(1,6))] for s in [1,3,5,7] for t in [3,5,7,10]]),
'','全12★・全段階・部位係数・42点/48点パーティーは `enhancement-targets.csv` と `enhancement-steps.csv`。3石で1強化だった低段階を1石へ変更する。1石＝欠片3個は維持。','',
'## 5. 6人・42装備の経済台帳（MAP5までの累積）','',
'各条件256人。新規10,000G、1地点単位で帰還。実敵編成の供給標本を再抽出し、現金・石・粉・実材料を消費する。攻略・装備適性を再現する通し実戦ではない。通常は不要候補の10%と固有品を保管、mixedは残りの20%を売却。','',
table(['遊び方','条件','残G P05 / 中央 / P95','平均＋値','＋3以上/42','＋7以上/42','再付与回数','粉残','工房Lv','専用制作'],[[s,v,' / '.join(fmt(pv(s,'mixed',v,5,'gold',q)) for q in ['p05','p50','p95']),pv(s,'mixed',v,5,'averagePlus'),pv(s,'mixed',v,5,'plus3'),pv(s,'mixed',v,5,'plus7'),pv(s,'mixed',v,5,'full'),pv(s,'mixed',v,5,'powder'),pv(s,'mixed',v,5,'workshop'),pv(s,'mixed',v,5,'crafted')] for s in ['main','standard','hunter','bounty','learning','gold'] for v in ['current','mass_only','recommended']]),
'','`main`: 各通常地点1回、任意高難度5地点除外。standard/learning各3周、hunter/gold各8周、bountyは初回全地点後、賞金首/ボス地点を追加4周。学習型は各遠征後15問。全5処分方針×3経済×5段階の分位点は `profile-results.csv`。','',
'## 6. 処分方針による差（標準型・推奨案）','',
table(['処分方針','残G中央値','平均＋値','＋3以上','＋7以上','粉残','保管数'],[[p,pv('standard',p,'recommended',5,'gold','p50'),pv('standard',p,'recommended',5,'averagePlus'),pv('standard',p,'recommended',5,'plus3'),pv('standard',p,'recommended',5,'plus7'),pv('standard',p,'recommended',5,'powder'),pv('standard',p,'recommended',5,'retained')] for p in ['dismantle','sell','keep_epic','mixed','upgrade_first']]),
'','全売却では分解育成が進まないのが自然な機会費用。keep_epicではエピック以上を全保管する。upgrade_firstは通常の保管率を25%にする。現行・大量化のみでも同方針を比較済み。','',
'### 標準型・mixed・推奨案の進行段階別在庫','',
table(['MAPまで','残G中央値','平均＋値','粉在庫','石相当 I / II / III / IV / V','工房Lv','専用制作数'],[[m,pv('standard','mixed','recommended',m,'gold','p50'),pv('standard','mixed','recommended',m,'averagePlus'),pv('standard','mixed','recommended',m,'powder'),' / '.join(f'{pv("standard","mixed","recommended",m,"remainingFragment"+str(i))/3:.1f}' for i in range(1,6)),pv('standard','mixed','recommended',m,'workshop'),pv('standard','mixed','recommended',m,'crafted')] for m in range(1,6)]),
'','石相当は完成石と欠片を合算した在庫÷3。実際に強化へ使える個数はfloorで処理。端数を完成石として使っていない。','',
'## 7. 低★周回の問題と追加案D2','',
table(['地点','★','初案C 石V/分','D2 石V/分','粉/分','戦闘G/分'],[[x['key'],x['star'],x['stoneVPerMinuteBeforeStarCap'],x['stoneVPerMinuteAfterStarCap'],x['powderPerMinute'],x['battleGPerMinute']] for x in farming if x['fixture']=='overlevel' and x['key'] in ['01','02','14','15','18','28','37','45']]),
'','Lv50・★7固定装備、正答率65/80/95%×四季。時間は回答7秒＋戦闘4秒＋遠征40秒の仮定。D2は低★からの上位欠片を抑えるが、粉や石I/IIの序盤周回効率は高いまま。高★品・専用材料・Gの獲得と役割を分ける。全ての素材で後半地域が最速になる設計ではない。','',
'## 8. 学習とエンチャント','',
table(['問題数','現行石（選択）','現行粉','比較案粉','推奨粉','18秒/問の推定分'],[[n,n/5,1,n/5*3,n,n*18/60] for n in [5,10,15]]),
'','石は冒険者ランクのfacilityCapでI〜Vを解禁し、選択できる点が強い。推奨粉は1問1個、学習コードは未変更。現在の粉1個/セットでは長いセットほど粉/分が下がる。学習5/10/15問の完了条件を実APIで検証済み。自己評価による正誤で素材報酬は減らない。','',
'粉だけを取り出した序盤高速周回より学習が必ず高効率になるわけではない。戦闘1回答4/7/12秒、保管5/10/25/50%、帰還成功60/80/100%を感度表に収録。学習のみはGを直接生まない。推奨素材売価なら15問＝石3×3G＋粉15×1G＝24G（素材を全売却した場合）。','',
'## 9. 到達時間・ばらつき','',
'`upgrade-first-passage.csv`: 45地点×3条件×＋3/5/7/10、各128試行。初期G/素材ゼロ、工房解禁済み、単一武器へ集中、実供給標本を再抽出、失敗救済込み。2,000遠征で未達はcensoredとして区別。成功者だけの分位点を全員到達の保証として読まない。D2の低★周回では高段階の石が供給されず未達になる。学習や高★冒険への移動が必要。時間換算は `upgrade-time-estimates.csv`（固定キットの成功時所要時間を使用し、工房解禁時間は除く）。','',
'`enchant-capacity.csv`は保管10%を比例控除した概算。金と粉の両方を考慮した単独用途の上限で、強化・投資・制作と同時に最大回数を使える意味ではない。','',
'## 10. 未実装地域と理想装備','',
'★8〜12の既存価格帯を使い、戦闘数3/6/10・敵数1/3/5・強敵比率0/10/25%の135条件を試算した（`future-sensitivity.csv`）。MAP6以降の実配置・勝率ではない。理想品はレジェンダリー以上×武器枠×16/22候補×持ち方一致×良効果率1/5/20%の感度分析（`ideal-item-sensitivity.csv`）。DEX・16種の性能・両手倍率は変更しない。','',
'## 11. 結論と限界','',
'少額売却＋D2分解＋低段階強化の緩和＋安価な数値再抽選を推奨。通常戦・賞金首Gと施設・専用制作Gは一旦維持する。高段階は好みの装備へ集中投資する設計。新規42装備すべてを早期に＋10へする目標ではない。','',
'粉を消費しない遊び方では在庫が増え続ける。これを「余剰ゼロ」とは扱わない。消費を一律に上げると厳選型を妨げるため、需要別の残高・使用可能回数を報告する。供給の対数増加や自動変換は追加していない。UI整備と実装後の需要測定が必要。','',
'台帳は任意の戦略を全て再現しない。図鑑名声を計上しない保守的な施設解禁、12%の補給費仮定、1地点1遠征、全勝、装備更新は部位一致だけの資金モデル。実ルートの連結遠征・適性・DEX/盾スキル・正答率による新経済の勝率は別検証。これらの範囲を超えて「バランス保証済み」としない。','']
(ROOT/'REPORT.md').write_text('\n'.join(report))
print('Wrote derived sensitivity CSV and REPORT.md')
