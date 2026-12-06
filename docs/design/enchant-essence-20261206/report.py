"""Render result tables from measured CSVs. Does not change runtime files."""
import csv,json
from pathlib import Path
D=Path(__file__).resolve().parent
R=D/'results'
def read(n):return list(csv.DictReader((R/n).open()))
def table(headers,rows):return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |']+['| '+' | '.join(str(x).replace('|','／') for x in r)+' |' for r in rows])
def pct(x):return f'{float(x)*100:.2f}%'
def num(x):return f'{float(x):.2f}' if x not in ('',None) else '供給なし'
rolls=read('roll-probabilities.csv')
rr=[r for r in rolls if r['slot']=='weapon' and r['rarity']=='rare' and r['target']=='ELEM_DMG:fire' and r['essence'] in ['none','fire','lower3','season_rare'] and r['N']=='100000']
# Retain the all-rarity experiment (last record) to avoid mixing two independently seeded sweeps.
rr=list({r['essence']:r for r in rr}.values())
first=read('first-slot.csv')
fs=[r for r in first if r.get('family') in ['STR','TYPE_BONUS','STATUS_RATE','VS_STATUS','ELEMENT'] and r['slot']=='weapon']
rare=read('rare-material-comparison.csv')
pressure=read('combat-pressure.csv')
pr=[]
for v in ['current','proposed_compatible_only']:
 for p in ['0.15','0.3']:
  rows=[r for r in pressure if r['variant']==v and r['pressure']==p]
  pr.append([v,p,len(rows),sum(r['win']=='true' for r in rows),num(sum(float(r['questions']) for r in rows)/len(rows))])
cover=read('supply-coverage.csv')
changes=read('conversion-changes.csv')
mats={r['id']:r for r in read('material-conversions.csv')}
es=json.loads((D/'proposal.json').read_text())['essences']
names={f'essence_{e["id"]}_{i}':e['name']+f' 第{i}段階' for e in es for i in range(1,5)}
supplyRows=[]
for eid in sorted(set(r['from'] for r in changes)|set(r['to'] for r in changes)):
 a=next(r for r in cover if r['version']=='current' and r['essence']==eid);b=next(r for r in cover if r['version']=='proposed' and r['essence']==eid)
 old=json.loads(a['best']);new=json.loads(b['best'])
 supplyRows.append([names[eid],a['sources']+'→'+b['sources'],num(old['rate']),num(new['rate']),new['dungeon'],num(1/new['rate']) if new['rate'] else '供給なし'])
report=f'''# 検証結果

測定条件と限界は[METHOD](METHOD.md)。確率は固定seedの試行値であり理論値ではない（初回抽選表だけは理論値）。

## 抽選構成の変更

武器の最初の1枠、素材なし。同じ系統の対象数に起因する偏りを除いた。

{table(['系統','現行','新案'],[[r['family'],pct(r['currentFirstSlotP']),pct(r['proposedFirstSlotP'])] for r in fs])}

新案のTYPE_BONUSは1対象あたり重み10/18、全18種族の合計10。種族を追加しても合計は10。現在の重み90をそのまま維持する案は不採用。MP・DEX等を加えた全体分母も変わるため、対象数補正だけの比較ではない。

## エッセンスの効果

★に依存しない効果種類抽選、レア武器2〜4枠、剣、各10万回。狙いは炎攻撃強化 `ELEM_DMG:fire`。pHighはその効果と上位20%の数値を同時に引く確率。

{table(['条件','指定IDが付く','同ID＋高数値','期待全再付与回数'],[[r['essence'],pct(r['pExact']),pct(r['pHigh']),num(r['expectedRerolls'])] for r in rr])}

同段階エッセンスは狙ったIDの確率を明確に改善するが、確定にはしない。欲しい数値まで同時に引くより、種類を確保してから数値再抽選を使う。連続一様分布の上位20%を値再抽選で狙う期待回数は5、中央値4、95%点14回。結果が現在値未満になることも許容する。

[347条件](results/roll-probabilities.csv)に5部位×15エッセンス×4段階補正、全7レアリティ、素材なし/特殊素材を収録。属性系は少数の特定ID、種族系は多数のビルド候補を狙うため、pAnyの絶対値は同等ではない。武器で炎系のどれかが付く確率は約6%に対し、精霊系は約60%。この差は対象の広さによるもので、両者を同じ「成功率」と見なさない。用途に応じたID別成功率で比較する。

**重み4と確率4倍は異なる。** 初回理論値では優遇対象の葉重みだけ4倍であり、系統と対象を16倍にする処理はない。排他抽選後の分母変化があるため、複数枠での確率は試行で評価した。比較対象が0観測の場合は期待回数を空欄にし、発生不能と断定しない。

## 季節レア・ボス素材

3つの炎IDだけを優遇する同条件で比較。budget=7は旧来の全枠65%優先という考え方を新プールへ適用した比較案、budget=1が推奨。現行実装には35%側の追加重み4もあり、ここは現行コード全体の完全再現ではない。

{table(['優先可能枠数','レアリティ','属性系1個以上','属性系2個以上','炎攻撃強化'],[[r['budget'],r['rarity'],pct(r['pAny']),pct(r['pTwo']),pct(r['pExact'])] for r in rare])}

全枠優先はオリジンで系統2個以上が約97%となり、通常エッセンスの価値を大きく押し下げる。1枠限定を推奨。実際の素材330件は[個別優遇データ案](material-preferences.json)で部位との交差を取る。上表は個々の素材のドロップコストを一致させた実験ではない。

## 値・工房・両手

全55系統×★1〜12×7レア×工房11Lv×強化0〜10＝559,020条件。CSVは各系統/★/レアについて121条件の最小・最大・平均に集約。元の全条件は式から再生成できる。非数値効果の全倍率無効、★成長は固定能力値だけを検査。

- 旧工房Lv1はドロップより30%弱く、Lv11は80%強い。新案はLv1同等、Lv11＋30%。工房最大/最小の差は約2.57倍→1.30倍。
- 両手1.3/1.4/1.5/1.6は手の効果量が2点装備の65/70/75/80%。固定/非数値には増幅しない。1.5を武器WORKの設計と揃える。
- 能力加算は既存★係数を維持。全50職の更新済みDEX案と16武器を使った11,232条件の解析を収録。職のS/A適性武器・両手対応・★1〜12・common/rare/originを比較する。
- 固有装備361件×1,000セットの枠/排他検証。別途3部位×方向付け3条件で90万セットを検証。全4候補の維持、固定とのID重複なし、共通2枠までを確認。

数値を揃えた全装備の比較は、同じ取得コストの装備比較ではない。G・粉の費用は#284へ期待回数を渡して統合する。

## 実エンジンと解析モデル

13構成、6人、★1/4/7、4seed、現行/新案の既存ハンドラー対応部分で312戦。MAPの初戦を使用し、正答率80%、同じ基準の装備・技能を使用した。装備は仮支給で、入手/成長過程を再現していない。大半が容易な戦闘なので、これを難易度調整の根拠にせず健全性検証とする。

追加の6敵・同程度の能力の圧力試験208戦:

{table(['入力案','敵攻撃圧力係数','試行数','勝利数','平均回答数'],pr)}

新案側は工房倍率が低く、未実装のDEX/命中/RES無視等を実エンジンで無効としている。したがってこの勝率差を「新エンチャントの完成形の弱体率」とは扱えない。敵能力は各条件の味方平均能力から作るため、同じ固定敵に対する絶対火力比較でもない。新ハンドラーと技能調整を統合してから同一敵・同一資源の比較を追加する必要がある。

[解析の極端値96条件](results/combat-extremes.csv)では高耐久装備とスキル25%軽減・固定耐性20%を合算。最終軽減/耐性/回避を制限し、命中時最低被害8%、追加MP5%を保持した。装備HP吸収10%と攻撃回復8%は自身を対象にすると計18%/行動まで回復できるため、弱敵相手の持久は成立し得る。全ビルドで不死にならないと証明したわけではない。

[状態異常1,152条件](results/status-comparison.csv)は実enemyStatusChanceを使用。低基礎率にポイントを足す方式は過剰な強化になるため、現行の基礎率乗算を維持。ボス免疫・拘束ガード中0%を確認。3回の独立成功確率は参考であり、ガードや同異常減衰がある実際の連続拘束率ではない。

[36件の行動予算境界](results/resource-loop-bounds.csv)で1/3/8対象、1/2/6ヒット、消費MP0/1/5/20を確認。新しい全ハンドラーの実行結果ではなく、採用する上限式の検査。技能の回収は支払MPを超えず、通常は基礎5%＋装備追加5%が可能。反撃/追撃の連鎖なしは既存コード確認と新設計の要件であり、未実装機能に対する全組合せテストではない。

## 供給調整結果

全45ダンジョン×4季節×256遠征＝46,080遠征。実際の遭遇/報酬関数を用い、全勝と賞金首への挑戦を仮定。既存の素材ドロップ率/個数をそのまま用いる。

{table(['系統','素材ID数 現→案','現:最良1遠征量','案:最良1遠征量','案:地点','案:1個まで長期期待遠征'],supplyRows)}

「最良1遠征量」は4季節を等比で平均したエッセンス換算数。個々の遠征でfloor(素材/5)した値とは異なる。端数を持ち越すため長期で素材平均/5。初回入手待ち時間の厳密な期待値ではない。

詳細と第3段階の未解決条件は[SUPPLY](SUPPLY.md)。高品質装備に特定属性を全再付与で揃える経路だけでは収集負担が残る。[対象ID別収集負担](results/target-farming.csv)を経済・ドロップ設計と合わせて見る。
'''
(D/'REPORT.md').write_text(report)
blocked=[r for r in read('recipe-demand.csv') if r['version']=='proposed' and r['sources']=='0' and float(r['star'] or 99)<=7]
coverage=[]
for e in es:
 row=[e['name']]
 for stage in [1,2,3,4]:
  c=next(c for c in cover if c['version']=='proposed' and c['essence']==f'essence_{e["id"]}_{stage}')
  row.append(c['sources']+'（通年'+c['yearRoundSources']+'）')
 coverage.append(row)
supply=f'''# エッセンス供給・需要

## 調査対象

公開MAP1〜5・45地点。通常出現poolのモンスターは155種だが、**供給元の敵数と素材ID数は別物**。賞金首が既存素材を落とす場合や複数個体が同じ素材を共有する場合は、変換先は素材ID1個につき1つ。公開報酬から入手可能な通常素材は138種類で、すべて計測中にも取得を確認した。

[全素材表](results/material-conversions.csv)には、由来モンスター・種族・攻撃属性・素材★・MAP/地点・季節・変更前後・理由・等地点平均供給・最良地点を含む。種族/攻撃属性は参照情報で、変換先の決定式ではない。レア素材、季節限定レア、ボス素材は直接変換しない。通常素材のない個体は[別表](results/no-common-material.csv)へ記録し、不具合としない。

## 採用する7素材の変更

{table(['素材ID','素材名','現在','新案'],[[r['id'],mats[r['id']]['name'],names[r['from']],names[r['to']]] for r in changes])}

種族や属性から見た直感より供給バランスを優先するユーザー方針に従う。たとえば風の亡霊の霊布→炎、旋削板→風など、属性だけでは推測できない対応が生じるため図鑑表示が必要。敵能力/種族/攻撃属性/素材★を変更して説明を合わせることはしない。

初案は精霊・氷・水の4変更。測定後、炎第1段階/光第2段階/風第2段階の最良収集先も遅いと分かったため、計7変更へ拡張。精霊第2段階は呪われた石より都市機構の小核を選び、収集先を強化した。風第1段階の最大供給源「透けた羽」も精霊へ変える案は、精霊への過剰集中と風不足を生むため不採用。変更数を増やして15系統を機械的に均等化することはしない。

## 系統と段階の収集可能性

数値は重複を除いた**素材ID数**、括弧は通年素材ID数。地域の前提解放や強敵を倒せるかは別条件。

{table(['系統','第1段階','第2段階','第3段階','第4段階'],coverage)}

第1・第2段階の全15系統は現行でも通年源あり。供給数だけでなく実際の編成・戦数・素材率/個数を含めた供給量を調整した。MAP単位では一部を他MAPへ採りに行くことを許容し、全MAP内に15種すべてを必須としない。

第3段階の公開通常素材は5IDで、変換先は光・闇・霊魂・人魔の4系統。5IDをどのように割り当てても15系統の収集は不可能。第4段階は公開供給なしで、将来範囲。段階交換を新設せず、低★素材を上位へ偽装しない。

## 公開★7で供給が不足する13レシピ

{table(['区分','レシピID','工房/装備★','不足エッセンス'],[[r['kind'],r['recipe'],r['star'],names[r['essence']]] for r in blocked])}

これはエッセンスだけの不足表。レア素材なども不足するレシピはrecipe-demandのotherMissingに併記。可変条件素材「★7以上のまれな素材」等は文字列IDの単純一致では評価できないため、その欄は要確認扱いであり、個別の現物素材が存在しないと断定しない。

**今回の制約を同時に守った完全解決はできない。** 9防具だけで機巧/獣竜/精霊、調合でさらに翼虫/霊魂/人魔が必要。既存の光/闇の専用需要も維持する必要がある。単一素材IDを複数系統へ任意変換する方式は採らない。

推奨する後続判断は次の順序。

1. 公開★7を維持する場合、レシピ担当WORKで上位版の必要素材を現在入手可能な材料構成へ再設計する。下位エッセンス複数をレシピで使う案は比較候補だが、段階交換機能そのものを実装しない。必要数はG/粉/石と合わせて別WORKで検証する。本PRはレシピの数値を勝手に確定しない。
2. 本来将来用のレシピなら、入手不能のまま公開することを避け、未公開として解放を延期する。作成済み装備や既存在庫は保持する。
3. 新しい★7通常素材や素材★の変更は供給WORKの追加スコープとなる。本依頼では実施しない。5IDから必要全系統を作れたような集計もしない。

この13件を解決するか公開から外す判断を終えるまで、エッセンス再設計を供給まで完成した実装としてリリースしない。

## 需要モデルと収集負担

[recipe-demand.csv](results/recipe-demand.csv)は専用制作・調合の全エッセンス需要。genericCraftNeedは汎用制作廃止を前提として需要に含めない。ボス/専用素材や各レシピの解放条件を無視して「すべて制作可能」とは言わない。

[demand-sensitivity.csv](results/demand-sensitivity.csv)は1/5/10再付与＋制作1＋調合2の仮定需要、通常素材を0/25/50%別用途に残す感度。[target-farming.csv](results/target-farming.csv)はレア武器の指定ID成功確率から、最良地点での方向付け素材の長期期待遠征を算出する。需要は実測プレイログではない。

エッセンスを入れても効果確定ではなく、特定IDを全再付与だけで狙うと数十〜百回超の遠征が必要な条件が残る。これは「特定モンスター1種しか落とさない」の問題とは別に、全再付与の低成功確率が支配する。大量ドロップで種類の合う装備を探す／汎用ビルド系エッセンスを使う／特殊素材を使う／数値再抽選へ移る経路をUIで示す。全属性・全部位の理想複数効果を短時間で揃える経済とはしない。

7変更案も最終経済の無条件承認ではない。実装後はエッセンス消費/遠征、種類合わせ後の数値再抽選比率、同ダンジョン連続周回数を計測し、収集負担が大きい系統を再配分する。
'''
(D/'SUPPLY.md').write_text(supply)
print('Rendered REPORT.md and SUPPLY.md')
