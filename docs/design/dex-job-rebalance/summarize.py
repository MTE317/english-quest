"""Rebuild the review report from deterministic CSV measurements."""
import csv
import json
import math
from pathlib import Path

HERE=Path(__file__).resolve().parent
def rows(name):
    return list(csv.DictReader((HERE/'results'/name).open()))
def table(headers,data):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |']+['| '+' | '.join(map(str,row))+' |' for row in data])
def n(x):return f'{float(x):.2f}'
summary=json.loads((HERE/'results/summary.json').read_text())
weapons=rows('weapons.csv');support=rows('support.csv');probes=rows('skill-formula-probes.csv');maps=rows('map-pressure.csv');stats=rows('stats.csv');guns=rows('gun-growth.csv');engine=rows('baseline-engine-check.csv')
for file in ['weapons.csv','support.csv','stats.csv','map-pressure.csv','gun-growth.csv','skill-formula-probes.csv','baseline-engine-check.csv']:
    for r in rows(file):
        for v in r.values():
            assert v not in ['NaN','Infinity','-Infinity'],(file,r)

text='''# バランス検証結果

**提案の妥当性を絞り込む解析であり、新ルールでの攻略完了を保証する結果ではない。** 現行エンジンとの基礎式照合は実施したが、新DEX戦闘エンジンやゲーム本体は実装していない。

## 対象と再現性

基準コミット `ed0aa8e3bbaf79642511f399d49d4156c4c1dafa`。実行環境 Node.js v24.22.3 / Python 3.12.16。外部パッケージ不要。168の入力データ/JSファイルのSHA-256を保存し、異なるソースでは測定を停止する。実行コマンドは[README](README.md)。

| 測定 | ケース数 | 内容 |
|---|---:|---|
| 能力 | 600 | 50職×6Lv×現行/提案。全9能力（現行DEXは空欄） |
| 得意武器 | 2,070 | 全職のS/A武器×6Lv×3装備条件。装備ID記録 |
| 魔法/回復/防護/相棒 | 300 | 50職×6Lvの基礎量。実際に所持しない技能の可能基礎量も含む |
| 銃の装備成長 | 216 | 6Lv×★1〜12×3装備条件、同じA能力/S適性で分離比較 |
| 特殊技能/継承の式 | 156 | 26構成×6Lv。倍率を掛ける前の参照基礎 |
| 現行エンジン照合 | 1,024行動 | 16武器×64seedの通常攻撃。新DEX式の実行ではない |
| MAP圧力 | 2,250 | MAP1〜5全45地点×50職。生息敵全種への解析 |
| 技能監査 | 758技能・2,486段階 | ジョブ757＋共通1。定義と個別実処理の静的照合 |

通常のレベル比較はLv1/10/25/50/75/99に対し★1/1/3/5/8/10を便宜的に割当てる。実際の到達/入手ルートを表すものではない。装備はcommon+0、rare+5、origin+10。パッシブ・共通ツリー・熟練・ランダム効果・工房効果は0、盾・副手・マント・アクセサリーなし。防具は現行開始重量の頭/体/腕3部位を同★・同レア・同強化で装備。`source=制作`と書かれていてもレシピID/実体craftedがない通常装備定義を選び、製作補正を勝手に付けない。

装備倍率の未確定分は武器威力Pだけ0.8/1/1.2倍で比較する。SPDは現行装備込み値に追加0.9/0.8倍を掛けた感度を記録する。これは新しい武器/盾の正式倍率でも、固定ペナルティを割合へ置き換えた完成式でもない。正式値取り込み後は旧固定補正の除去を含め再計算する。

追加調整では11職・35候補（1,368装備条件）、45地点×11職（495条件）、銃の威力5倍率（1,080条件）も比較した。[調整結果と再現方法](retuning-report.md)を参照。

## 1. 成長と複合型

DEXを含むHP/MP以外の裸能力（表示丸め後）：

'''
levels=[1,10,25,50,75,99]
text+=table(['段階']+[f'Lv{x}' for x in levels],[[g]+[math.floor(8+v*6+(lv-1)*v*1.6+.5) for lv in levels] for g,v in [('A',4),('B',3),('C',2),('D',1)]])
text+='''

Lv99でA=659/B=496/C=334/D=171。AからBへの低下は約24.7%（Bに対してAは約32.9%高い）。単純にSTR AをSTR B/DEX Bへ分割すると、刀の能力寄与は659→496となる。侍・剣聖はA/Aを提案し、速度・耐久・LUK等で違いを作る。忍者は既存STR BにDEX Bを合わせるため刀の基礎は維持できる。

同値STRとDEXへ各10%の強化を掛けても、50/50の加重和は10%増。単能力型よりバフが倍になるわけではない。一方、STRだけの強化では刀は能力寄与の半分しか伸びないため、構えと一部支援を明示して更新する。

MPのA/D差はLv99でも232対214、約8.4%に留まる。低MP段階だけでは終盤の代償として不十分。HP/DEF/RES/SPDと固有資源の制約も併せて評価する。

## 2. 主武器の攻撃基礎比較

Lv50・★5・common+0・現行S適性。カテゴリー固有のMAG寄与等を含むが、会心/属性/技能倍率前。

'''
text+=table(['ジョブ','武器','現行','提案','差%'],[[r['name'],r['weapon'],n(r['before']),n(r['after']),n(r['change_pct'])] for r in summary['starter_lv50']])
text+='''

基本8職では0〜−4.69%。狩人の弓・銃士の銃・侍/剣聖の刀は主要基礎を維持。戦士/武闘家/暗殺者の混合武器は約−3.84%。これはMPや固有効果込みの最終火力評価ではない。速度や会心を下げた職は、同じ攻撃基礎でも実戦の手番/期待値が下がる。

## 3. 副武器・例外技能・継承

同条件の注目するS/A武器差：

'''
focus=['hunter','spellblade','beastmaster','dancer','alchemist','archaeologist','warrior','sword_saint']
text+=table(['ジョブ','武器','適性','現行基礎','提案基礎','差%'],[[r['name'],r['weapon'],r['aptitude'],n(r['old_trait_base']),n(r['new_trait_base']),n(r['change_pct'])] for r in weapons if r['id'] in focus and r['lv']=='50' and r['scenario']=='common+0'])
text+='''

維持/変更した技能基礎（Lv50、倍率前。W+Cは主人/相棒へ同じ倍率を掛ける比較用合計）：

'''
text+=table(['使用職','装備','技能','式','現行','提案','差%'],[[r['job'],r['weapon'],r['skill'],r['formula'],n(r['old_base']),n(r['new_base']),n(r['change_pct'])] for r in probes if r['lv']=='50'])
text+='''

**計測後の調整を反映済み**：踊り子DEX A→Bにより副短剣/鞭は約+45.85%→+19.47%、扇通常は約+4.88%→0%。錬金術師DEX B→Cで銃は約+29.30%→+14.74%、SPDはC→Bへ戻した。薬師・料理人・考古学者のDEXもB→Cへ下げ、LUKの追加低下を撤回した。MAG回復・薬品・舞・遺物の基礎は維持する。

魔獣使いはDEX B→A、SPD C→Bへ修正。鞭Wの−15.35%と槍の−7.97%を解消し、相棒Cも維持する。STR/DEX Aでも旧STR Aによる各武器基礎を超えず、LUK D・MP C・相棒再召喚の負担は残る。魔法剣士・竜騎士・修験者も速度低下の重複を取り除いた。11職・35候補を比較した根拠と採否は[追加調整結果](retuning-report.md)を参照。新DEX実戦の均衡確認済みという意味ではない。

狩人の副槍は−11.95%、魔法剣士の副刀Wは−9.96%。主武器に対して副武器まで同値の火力は保証しない。適性Sは威力倍率であり、鎌術師や人形師の主力技能と通常攻撃の参照は別。魔女/死霊術師を鎌通常攻撃だけで弱いと判定しない。

## 4. 回復・防護・耐久・速度

白魔道士、吟遊詩人、巫女、踊り子、薬師、商人、料理人のMAGを維持したため、同装備のMAG回復/歌補助の基礎量は変わらない。盗み・調査・固定率支援はDEXで増えない。人形師のDEF A防護は維持し、RES B→Cにした分、RES系防護と魔法耐久は下がる。HP/MP上限が変わる場合の現在値は全快にしない。

伝説職のLv50・主武器・★5中立装備の耐久指標：

'''
text+=table(['職','物理EHP 現→案','魔法EHP 現→案','SPD 現→案'],[[r['name'],n(r['old_physical_ehp'])+'→'+n(r['new_physical_ehp']),n(r['old_magic_ehp'])+'→'+n(r['new_magic_ehp']),r['old_spd']+'→'+r['new_spd']] for r in weapons if r['lv']=='50' and r['scenario']=='common+0' and r['id'] in ['hero','demon_lord','sword_saint','sage','saint','overlord'] and r['aptitude']=='S'])
text+='''

EHP=`HP×(1+DEF/100)`またはRES。無属性・防御無視なし・回避なしの比較で、護衛/防護/吸収/回復を含まない。覇王はDEF Aへ寄せてSPD Cに、剣聖はA/A火力とSPD Aを維持してDEF/RES Cへ。勇者はSPD C・LUK D、聖者は再比較でSPD Cへ戻し、救援の遅延を抑えた。これらは追加職を無条件に置き換える上位互換を避けるための案で、役割別の実戦試験が必要。

## 5. 銃の成長問題

同一のA能力、同一S適性、同★装備の弓/銃比較。弓の弱点特効・銃の特殊弾・二刀流を除き、純粋な基礎だけを見る。

'''
text+=table(['Lv','★','装備','弓基礎','銃基礎','銃/弓差%','銃の装備寄与%'],[[r['lv'],r['star'],r['scenario'],n(r['bow_base']),n(r['gun_base']),n(r['gun_vs_bow_pct']),n(float(r['gun_weapon_share'])*100)] for r in guns if (r['lv'],r['star']) in [('1','1'),('25','3'),('50','5'),('99','10')] and r['scenario'] in ['common+0','origin+10']])
text+='''

弓=`S+P`、銃=`0.5S+2.5P`だから、銃が弓以上になる条件は`P≥S/3`（Pは銃の2.5倍を掛ける前の適性込み威力）。強化すると大きく有利、装備更新を止めて本人Lvだけ上げると不利になる。これは要求された装備依存の性格に合うが、現行2.5倍と高強化・二刀流の組合せは突出する可能性がある。

依存50%は変更提案せず維持。カテゴリー性能担当には2.5倍の感度、両手補正、強化/入手帯、二刀流の容量費用を含めた比較を依頼する。装備威力が未確定のまま銃士のDEXをAへ引き上げない。

## 6. MAP1〜5への影響

各地点の現行`node.level`で比較し、装備★は`node.rank`。生息リストの通常・季節・ボス・賞金首の各種を等重みで解析する。敵の固定能力は`makeEnemy`の実値で、主人公Lvに合わせてスケーリングしない。45地点×50職は解放条件を無視した比較用観測で、序盤に伝説職を使用できるという意味ではない。

基本8職について、各職の主武器による単一標的への通常攻撃期待値の変化範囲：

'''
text+=table(['MAP','地点数','使用Lv範囲','通常攻撃変化% 最小〜最大','平均先手確率差(pt)'],[[r['map'],r['nodes'],str(r['level_min'])+'〜'+str(r['level_max']),n(r['min_normal_change'])+'〜'+n(r['max_normal_change']),n(r['mean_first_change'])] for r in summary['map_summary']])
text+='''

基本職の素のSPDは変えていないので、この条件の平均先手確率は不変。全職の低下候補はCSVで確認できる。先手確率は現行の各SPD×一様[0.9,1.1]を数値積分（1,000分割）した敵1種との比較。実際の全体行動列の順位や手番数を表すものではない。

通常期待値には現行会心・属性相性・斧のDEF無視・拳の0.65×2・鞭の単一対象0.5・弓弱点補正を含める。槍の他対象への確率追撃、鞭の対象数による総量、状態付与、敵の技能、MP、英語正答率、実編成出現重み、先制撃破、護衛・回復を除外する。MAP4の火傷によるSTR低下などは今回の無状態解析に含まれない。

結論は「基本職の平常時の基礎変化は小さい」に限定する。ボス撃破率・全滅率・経路攻略の難度が維持されたとは結論しない。MAP1城のような高Lvの寄り道も含め、取得装備/技能と出現編成を固定した実戦回帰を実装後の必須条件とする。

## 7. 現行エンジンへの照合

Lv25・★3・戦士・各武器・敵HP100万/DEF=RES50・属性相性1・会心0・状態なしで通常攻撃。各seed=1〜64。各実測値が基礎期待値の±10%乱数範囲＋端数誤差2以内、平均の相対誤差4%以内であることをassertした。通常攻撃の基礎を検証するため、試験実体のCRTだけ−100にして0へclampしている。実データは変更しない。

'''
text+=table(['武器','解析期待値','64seed実測平均','差%'],[[r['weapon'],n(r['expected']),n(r['observed_mean']),n(r['relative_error_pct'])] for r in engine])
text+='''

## 8. 未検証範囲と判定

提案の採用可否は以下で分ける。

- 成長・武器係数・全職ID・全指定Lv・S/A全武器・既存魔法等の式の維持は、再現可能な機械チェックを通過。
- 全758技能の分類と変更対象167件（共通武器経路152件＋個別15件）を出力。全2486レベル効果を記録。動作確認ではなく静的監査。
- 盾・副手・新両手補正・SPD割合補正・ランダム効果・継承パッシブの組合せ網羅・戦闘中セーブ移行は未実装/未検証。
- 能力合計による順位付けや「50職すべて同じ強さ」といった判定はしていない。
- 11職の過大な副武器強化・重複弱体化は再調整した。残る副武器差・銃の高強化・火傷との関係をレビュー事項として残す。合意済み依存率を独断で変更しない。
'''
(HERE/'balance-report.md').write_text(text)
print('balance-report.md regenerated; finite result checks passed')
