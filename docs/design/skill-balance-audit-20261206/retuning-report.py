"""Render review tables from the proposal and reproducible measurements."""
import csv,json,statistics
from pathlib import Path
p=Path(__file__).resolve().parent
plan=json.loads((p/'retuning-proposal.json').read_text())
def rows(name):return list(csv.DictReader((p/'retuning-results'/name).open()))
base={r['id']:r for r in csv.DictReader((p/'results/all-skill-levels.csv').open()) if r['level']==r['max_level']}
def flat(x,prefix=''):
 out={}
 for k,v in x.items():
  key=prefix+'.'+k if prefix else k
  if isinstance(v,dict):out.update(flat(v,key))
  else:out[key]=v
 return out
def get(x,path):
 for k in path.split('.'):x=x[k]
 return x
current={r['skill']:json.loads(r['old_effect']) for r in rows('ultimate-decisions.csv')}
changes=[]
for id,c in plan['ultimate_changes'].items():
 for key,val in flat(c['effect_merge']).items():changes.append({'skill':id,'name':base[id]['name'],'category':'ultimate','field':key,'before':get(current[id],key),'after':val,'reason':c['reason']})
for category,key in [('passive','passive_changes'),('dex-passive','dex_passive_changes'),('resource','resource_changes')]:
 for id,c in plan[key].items():changes.append({'skill':id,'name':base[id]['name'],'category':category,'field':'specification','before':base[id]['description'],'after':json.dumps(c,ensure_ascii=False),'reason':c['reason']})
with (p/'retuning-results/skill-changes.csv').open('w') as f:
 w=csv.DictWriter(f,fieldnames=list(changes[0]),lineterminator="\n");w.writeheader();w.writerows(changes)
lines=['# スキルバランス追加調整 v1','',
'監査で見つかった6項目を受け、**27技能の設計を調整した（奥義21、既存パッシブ2、DEX複合パッシブ2、MP回復2）**。ゲーム本体・現行マスターには適用していない。調整前の監査と初期候補は残し、今回の採用設計値を別ファイルに固定した。', '',
'基準コミット：`'+plan['baseline_commit']+'`（監査PR #282マージ後）。正本は [retuning-proposal.json](retuning-proposal.json)、変更項目は [skill-changes.csv](retuning-results/skill-changes.csv)。JSONの `effect_merge` は、記載したフィールドのみを置き換え、その他の対象・条件・追加効果を維持するという意味。デプロイ用パッチではない。','',
'## 調整後の主要結果','',
'| 項目 | 調整前 | 調整後 |','|---|---|---|',
'| 星墜とし / 記憶成立時の大賢者の術式 | 約2.32倍 | 1.00倍 |',
'| 天裂き / 極意3段階の無双の極意 | 約2.27倍 | 約1.09倍 |',
'| 同容量・純能力パッシブの数値優越 | 7組 | 0組（元と同じ判定範囲） |',
'| Lv50魔力整流のMP純収支 | −1 | +14（提案式） |',
'| Lv50静心のMP純収支 | −2 | +10（提案式） |','',
'奥義の代表条件は同一キャラ・装備、Lv50・★5コモン+0、敵DEF/RES100、会心なし・乱数1。魔法は敵3体合計、剣技は単体。全6レベル・防御3条件・敵数3条件では、調整後の旧奥義／準備済み伝説奥義比は最大1.167倍だった。完全に同じ強さへそろえるのではなく、属性選択、状態異常、防御無視、準備の違いを残す。','',
'## 1. 攻撃奥義をまとめて調整','',
'18の高倍率攻撃奥義を、単体おおむね2.2〜3.4倍、全体おおむね1.8〜2.0倍の範囲へ配分した。これを全奥義へ機械的に掛ける共通係数にはしない。既存の条件付き倍率・複合基礎・追撃・支援を個別に考慮した。','',
'| 技能 | 直接倍率：現行 → 調整 | 追加の変更・設計意図 |','|---|---|---|']
for id,c in plan['ultimate_changes'].items():
 if 'm' in c['effect_merge']:lines.append(f"| {base[id]['name']}（`{id}`） | {current[id]['m']:g} → {c['effect_merge']['m']:g} | {c['reason']} |")
lines += ['',
'天裂きはさらにDEF無視45→20%、命中後DEF低下30→20%、持続3→2対象行動。終焉の裁断の撃破追撃は1.50→1.00倍。護法の大槍の全体軽減は30→20%。暴威の解放の後続武器強化は45→30%。それ以外の記載していない効果は維持する。', '',
'剣聖・賢者の奥義そのものは変更していない。最大準備時に旧奥義へ大幅に負ける状態を旧側から抑えた。状態異常、瀕死、竜特効、追跡、怒気などが成立した技は、条件なしの技より高くなる余地を残す。', '',
'全50奥義の変更／維持判断を [ultimate-decisions.csv](retuning-results/ultimate-decisions.csv) に記録。18攻撃奥義は各職の初期武器でLv10/50/99の前後108行動を比較した。この比較では任意の専用資源・標的弱体・撃破を用意しないため、最大コンボ火力を証明する結果ではない。剣聖・賢者との比較は準備済み条件を別途432行動で実行した。','',
'## 2. 常時パッシブはHPとの交換を作る','',
'容量2・習得AP・HP補正を維持し、STR/DEFの伸びを調整する。技能Lv1〜5の順：','',
'| 技能 | 現行 | 調整後 | 維持するHP補正 |','|---|---|---|',
'| 武芸の基礎 | STR 4/6/8/10/12% | STR 4/6/6/7/8% | 0/0/4/6/8% |',
'| 守備の心得 | DEF 6/9/12/15/18% | DEF 4/5/6/8/10% | 0/0/3/5/7% |','',
'単純STR/DEF鍛錬の最大12%を維持した。攻撃・防御能力を最優先するなら単能力型、HPも欲しければ複合型を選ぶ。同時装備は今まで通り可能だが容量を使う。武芸の基礎Lv2→3でSTRが増えない代わりにHP+4%が付くので、育成段階が完全に無効にはならない。','',
'旧7組を全5技能Lvで再比較し、全35組で複合側の厳密な数値優越が消えた。さらに全パッシブ中、元の監査と同じ「特殊ルール・装備条件なし、純数値mod」の最大Lv比較でも7→0組。すべての条件付きパッシブ、取得AP、装備容量の組合せまで最適化したという意味ではない。','',
'## 3. DEX複合鍛錬に主武器条件を追加','',
'| 技能 | 効果（技能Lv1〜5） | 発動条件 |','|---|---|---|',
'| 竜槍の鍛錬 | STR・DEXそれぞれ4/6/8/10/12% | 主武器が槍 |',
'| 剣の修練 | STR・DEXそれぞれ4/6/8/10/12% | 主武器が剣・刀 |','',
'容量2を維持。転職後も主武器が一致すれば使える。副武器だけの一致では発動しない。条件不一致でも習得・セットを消さず、補正だけを無効にする。既存の武器条件判定と `memberMods` を使い、16武器×5段階×2技能＝160条件でSTR/DEX両方の有効・無効を確認した。DEXを最終ダメージへ適用した実戦検証ではない。','',
'この条件は以前の [DEX技能案](../dex-job-rebalance/skill-review.md) の無条件複合強化に優先する。DEX本体導入と同時に適用する設計とし、今回の調整を理由に現行STR版だけへ先行して武器制限を付けない。銃士・賞金稼ぎなどの既存DEX化案は維持する。','',
'## 4. 支援奥義は効果量を抑え、持続と役割を残す','',
'| 奥義 | 調整前 → 調整後 | 維持 |','|---|---|---|',
'| 万軍の守護 | 全体軽減55% → 35% | 2対象行動、かばう合計1巡2回 |',
'| 英雄の凱歌 | 与ダメージ45% → 25%、軽減25% → 15% | 3対象行動、通常アクティブMP15%軽減 |',
'| 狩猟解禁 | 指定敵への与ダメージ45% → 35% | 3対象行動、相性開示5種類 |','',
'ゲージ、再充填、持続、同名重複ルールは変更しない。狩猟解禁は対象を限定する代わりに、凱歌より強い攻撃支援にする。交代使用は可能なままで、効果量を下げることで全員へ配る価値を調整する。', '',
'万軍35%＋城塞25%＋常時軽減12%は素合計72%なので、複数の技能を使えば引き続き70%上限へ達する。これ自体を禁止する変更はしていない。防御特化の成立と、一技能で広く守れる性能を分けて扱う。','',
'### 敵行動を含む8巡の検証','',
'Lv50・味方6人・敵3体（物理2、魔法1）。敵STR/MAG450、SPD90/180/280、DEF/RES100、HPは倒せない検査用の大値。奥義使用者1/3人、全問正解/正解率80%、乱数3種、奥義なし/現行/調整後の72戦。`nextTurn` による敵行動・味方開始処理・行動順・被弾ゲージを通す。奥義は生存者に軽減が残らずゲージが満タンなら使用し、それ以外は通常攻撃。回復行動は使わない。8巡で区切る人工的な負荷試験で、MAP勝率ではない。', '',
'以下は全問正解・使用者3人・3乱数の平均。HP損失には戦闘不能による上限があるため、損失だけで強さを順位付けしない。行動分岐で乱数消費も変わるので、個別seedの被害が必ず単調に増減するとは限らない。','',
'| 奥義 | 条件 | 平均HP損失 | 平均生存人数 | 平均与ダメージ |','|---|---|---:|---:|---:|']
r=rows('support-battles.csv')
assert all(int(x['end_round'])<=8 for x in r),'render only corrected 8-round results'
for id in ['knight_U01','bard_U01']:
 for v in ['none','current','adjusted']:
  a=[x for x in r if x['skill']==id and x['users']=='3' and x['correct_rate']=='1' and x['variant']==v]
  av=lambda key:statistics.mean(float(x[key]) for x in a)
  lines.append(f"| {base[id]['name']} | {dict(none='なし',current='現行',adjusted='調整後')[v]} | {av('hp_lost'):.1f} | {av('alive'):.2f} | {av('damage'):.1f} |")
lines += ['',
'詳細は [support-battles.csv](retuning-results/support-battles.csv)。使用者1人・正解率80%の結果も含む。3乱数は仕様の方向を確認するための小規模試算で、統計的に安定した勝率推定ではない。特殊ボス、回復役、他の支援との最適組合せは別途検証する。','',
'## 5. 盾攻撃は直接弱体化せず、関連調整を反映','',
'守備の心得と武芸の基礎の変更を反映し、Lv1/10/25/50/75/99、品質2条件、大剣威力2条件、前後で48ケースを再計算した。シールドバッシュのDEF倍率1.15、スタン、盾条件は維持。','',
'Lv50・★5オリジン+10・敵DEF100・準備1回＋攻撃3回：','',
'| 条件 | 騎士4行動 | 戦士4行動 | 騎士/戦士 |','|---|---:|---:|---:|']
for x in rows('shield-combined.csv'):
 if x['lv']=='50' and x['quality']=='origin+10':lines.append(f"| {'現行' if x['variant']=='current' else '調整後'}・大剣武器威力×{x['twoHandPower']} | {x['knight_damage']} | {x['warrior_damage']} | {x['ratio']} |")
lines += ['',
'騎士の優位は現行装備で約15.3%→約10.5%、大剣威力部分1.6倍の感度条件では約1.1%優位→約3.5%劣位となる。DEFの伸びが大きかったパッシブを直す効果もあるため、盾技そのものを重ねて弱体化しない。大剣1.6倍は未統合の感度条件であり、新武器・SPD・エンチャントを完全導入した結果ではない。','',
'## 6. MP回復をレベルに追従させる','',
'| 技能 | 消費MP | 正解時の回復（技能Lv1/2/3） | その他 |','|---|---:|---|---|',
'| 魔力整流 | 0 | 最大MPの6/8/10% | 術式記憶を維持、攻撃なし |',
'| 静心 | 0 | 最大MPの4/6/8% | 次の本人1行動の命中+5ポイント、極意連続は中断 |','',
'回復量は切り上げ後、欠損MPで上限。誤答時はMP回復0。旧固定回復・支払額還元を置換し、重複させない。MP節約で回復量が増える構造にはしない。通常の正解行動によるゲージ以外の資源・追撃を生成しない。静心の命中付与・連続中断は現行の行動成立規則を維持する。','',
'正解通常攻撃は既に最大MP10%を回復し、さらにダメージを与える。提案回復はそれを超えず、休息・命中準備として使い分ける。Lv50の最大技能Lvなら魔力整流+14、静心+10。通常攻撃はそれぞれ+14/+13。','',
'6レベル×3技能Lv×正誤×欠損3条件×2技能＝216式検査で、負の収支、最大MP超過、通常攻撃を上回る回復がないことを確認した。**ここは提案式の解析であり、現行の専用処理は未変更。** 実装時は `legendary-final-combat.js` と `legendary-combat.js` の固定回復分岐を更新する必要がある。MP0のデータ変更だけでは本設計にならない。','',
'## 再現方法・変更範囲','',
'```sh','node docs/design/skill-balance-audit-20261206/retune.mjs','python docs/design/skill-balance-audit-20261206/retuning-report.py','```','',
'現行ソースの175ファイルは監査時と同じ入力ハッシュで確認する。差分は本設計ディレクトリだけ。`retuning-fixtures.mjs` は監査の制御条件を使う専用fixtureで、`retune.mjs` の変更は複製したメモリ内データだけへ適用する。回復の提案式を実装済み処理と混同しないよう、結果CSVにも解析と記録した。','',
'実効武器条件、全段階の旧優越解消、全純数値パッシブの比較、奥義倍率比、回復上限、8巡上限をassertで検証する。結果件数は [summary.json](retuning-results/summary.json)。','',
'## 実装前に残す確認','',
'- 今回選んだ27技能の設計値を後続実装の基準とする。現行ジョブ能力、武器依存割合、二刀流、盾適性、片手/両手仕様は変更しない。既存DEX資料の該当2パッシブだけは、この追加仕様が優先する。',
'- 攻撃奥義の直接火力は大きく下がるため、実装時は既存プレイヤーのボス攻略ターン数・MP収支を必ず回帰検証する。現在の通常攻撃だけのMAP解析では保証できない。',
'- 資源消費後の再準備、全状態異常、全回復・召喚・装置・継承コンボの最適化は未完。維持した29奥義にも将来調整の余地がある。',
'- UIの説明文・技能Lvごとの表示と専用処理を同時に更新し、DEX条件はDEX導入と同時に適用する。武器・盾再設計統合後に同じ比較を再実行する。',
'- ゲーム本体への適用と自動マージは行わない。','']
(p/'retuning-report.md').write_text('\n'.join(lines))
print('Rendered retuning-report.md and skill-changes.csv')
