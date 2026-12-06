"""生成済みCSVの数値から、レビュー用比較表を再生成する。標準ライブラリのみ。"""
import csv, json, pathlib, statistics
root=pathlib.Path(__file__).resolve().parent
read=lambda name:list(csv.DictReader((root/'results'/name).open(encoding='utf-8')))
def f(x,d=1):
 if x is None or x in ('','null'):return '—'
 return f'{float(x):,.{d}f}'
def pct(x):return f'{float(x)*100:.1f}%'
def table(headers,rows):return '| '+' | '.join(headers)+' |\n| '+' | '.join(['---']*len(headers))+' |\n'+'\n'.join('| '+' | '.join(map(str,r))+' |' for r in rows)+'\n'
parts=['# 定量検証結果\n\n**設計用モデルの計算結果。実ゲームの新装備を実装してテストした結果ではない。** 条件・省略・数式の正本は[README](README.md)。基準コミットは `7a9e37a05f85710cf6c730fa080c4c88c7a8776e`。\n']
manifest=json.loads((root/'results/manifest.json').read_text());mapmanifest=json.loads((root/'results/map-manifest.json').read_text())
parts+=['## 1. 検証規模\n',table(['検証','条件数'],[['基礎全直交',f(manifest['fullFactorialCases'],0)],['進行点×型×持ち方',manifest['stagedCases']],['異種/同種二刀・サブ適性',manifest['dualPairs']],['現行エンチャントの抽選セット',manifest['enchantmentDraws']],['エンチャント倍率等の出力行',manifest['enchantRows']],['MAP簡略戦闘試行',f(mapmanifest['trials'],0)],['スキル影響候補',manifest['skillImpactRows']]])]
sweeps=read('multiplier-sweep.csv')
parts+=['## 2. 両手倍率の比較\n\nLv25・★4＋5・コモン・STR/DEX複合型・適性A・刀・敵DEF/RES86・回避5%、エンチャントなし。スキル1.8倍/基礎MP6。混合20行動は交互、MP不足時通常、通常正解でMP10%回復。全正解。\n',table(['両手基礎倍率','両手通常','二刀通常(50%)','両手スキル/片手','両手混合20行動','二刀混合20行動'],[[r['h'],f(r['twoNormal']),f(r['dualNormal']),f(r['twoSkillGain'],3),f(r['twoMixed20']),f(r['dualMixed20'])]for r in sweeps if r['lv']=='25' and r['profile']=='STR_DEX' and r['second']=='0.5'])]
parts+=['1.6倍で通常は二刀が約21%上、スキルは両手が約24%上。この条件の混合は両手が約5%上。エンチャント二点・AP容量・盾の耐性をまだ含めないため、これだけで全構成の順位は決めない。\n']
parts+=['## 3. 二刀目倍率の比較\n',table(['二刀目','二刀通常','両手通常(1.6)','二刀混合20行動','両手混合20行動'],[[pct(r['second']),f(r['dualNormal']),f(r['twoNormal']),f(r['dualMixed20']),f(r['twoMixed20'])]for r in sweeps if r['lv']=='25' and r['profile']=='STR_DEX' and r['h']=='1.6'])]
parts+=['## 4. 序盤・中盤・終盤の成長\n\n同じ刀・複合型。レベルと★の対応は仮定であり、現行MAPの到達表ではない。Lv50以降は将来領域の抽象試算。\n',table(['Lv/★/強化','片手通常','両手通常','二刀通常','両手技能増分','両手混合20行動','二刀混合20行動'],[[f"{r['lv']}/{r['star']}/+{r['enh']}",f(r['oneNormal']),f(r['twoNormal']),f(r['dualNormal']),pct(float(r['twoSkillGain'])-1),f(r['twoMixed20']),f(r['dualMixed20'])]for r in sweeps if r['h']=='1.6' and r['second']=='0.5' and r['profile']=='STR_DEX'])]
stage=read('stage-weapons.csv')
parts+=['## 5. 重点物理武器\n\nSTR/DEX複合型、その他は第2節と同じ進行点ルール。通常の2hitとスキルを区別。数値は1行動期待ダメージ。\n',table(['Lv','武器/持ち方','通常','武器スキル','高DEF通常'],[[r['lv'],f"{r['weapon']}/{r['hands']}",f(r['normal']),f(r['skill']),f(r['normalVsHighDef'])]for r in stage if r['lv'] in ['1','25','99'] and r['profile']=='STR_DEX' and r['weapon'] in ['greatsword','axe','fist','gun'] and (r['weapon']!='axe' or r['hands']=='2')])]
parts+=['大剣と両手斧は中盤の標準DEFでは接近し、高DEFで斧が上回る。拳は通常で高いがスキルでは2hitを加算しない。銃は片手なので、単独値だけで両手と同じ順位に揃えない。\n',table(['Lv','DEX特化・銃通常','DEX特化・弓通常','銃二刀通常(同質50%)'],[[lv,f(next(r['normal']for r in stage if r['lv']==lv and r['profile']=='DEX' and r['weapon']=='gun')),f(next(r['normal']for r in stage if r['lv']==lv and r['profile']=='DEX' and r['weapon']=='bow')),f(float(next(r['normal']for r in stage if r['lv']==lv and r['profile']=='DEX' and r['weapon']=='gun'))*1.5)]for lv in ['1','25','99']])]
parts+=['DEX特化の弓は銃一丁より強いが、銃二刀は通常で逆転する。銃は「Lv低・高★強化」の装備先行条件では強くなりやすい。全直交の極端な組合せを進行条件の平均に混ぜて採否を決めない。\n']
casters=read('casters.csv')
parts+=['## 6. 魔法・回復・支援\n\n回復支援型、★4＋5コモン・適性A・Lv25、中装、エンチャントなし。回復倍率1.4。MPは杖と楽器で加算条件が異なる。\n',table(['武器','手','魔法補助Q','回復量','最大MP','RES','歌倍率'],[[r['weapon'],r['hands'],f(r['spell']),f(r['heal']),f(r['mp']),f(r['res']),f(r['song'],3)]for r in casters if r['lv']=='25'])]
parts+=['両手杖は片手杖より回復量が増え、魔導書はさらにQが高い。杖にはQ由来RESと速度、楽器には最大MPの差がある。歌倍率が全武器同じなのは現行式の通りであり、計算漏れではない。扇の速度は別表で評価する。\n']
en=read('enchant-loadouts.csv')
parts+=['## 7. 両手エンチャント倍率\n\nLv99・★12＋10・オリジン・工房Lv11、刀・複合型・適性A。各倍率は同じ32抽選から導出。二刀は別の抽選セットを組み合わせる。盾は同レアの防具プール。平均はこの種の装備に対する小標本で、全用途の平均ではない。\n',table(['両手効果倍率','両手技能','二刀技能','両手通常','二刀通常','両手被ダメ','片手＋盾被ダメ'],[[r['em'],f(r['twoSkill']),f(r['dualSkill']),f(r['twoNormal']),f(r['dualNormal']),f(r['twoIncoming']),f(r['shieldIncoming'])]for r in en if r['lv']=='99' and r['rarity']=='origin'])]
parts+=['効果倍率を1.5→2.0へ上げても、この無作為抽選の火力差は小さい。非適合/条件付き効果が多いためであり、2倍が無害という根拠にはならない。高性能な狙い撃ち5効果と既存上限は別途以下で比較する。\n']
high=read('targeted-high.csv')
parts+= [table(['構成','効果倍率','両手技能/魔法','二刀技能','両手回復','歌倍率'],[[r['theme'],r['em'],f(r['twoSkill']),f(r['dualSkill']),f(r['heal']),f(r['song'],3)]for r in high if r['lv']=='99' and r['em'] in ['1.5','2']]),'狙い撃ちはオリジンで許容される5効果すべて最大、工房11という上限寄り条件。出現確率や必要再抽選回数は推定していない。物理型の回復欄はMAG依存をそのまま計算した参考値で、回復職との優劣には使わない。\n']
caps=read('caps.csv')
parts+=[table(['効果','倍率','他装備背景','両手実効','二装備実効','両手の上限超過'],[[r['key'],r['em'],pct(r['background']),pct(r['twoHand']),pct(r['twoItems']),pct(r['lostTwoHand'])]for r in caps if r['key']in['MP_SAVE','DEF_PIERCE','EXTRA_HIT']and r['background']=='0.25'and r['em']in['1.5','2']])]
speed=read('speed.csv')
parts+=['## 8. SPDと逃走の問題\n\n複合型。敵は同Lv・同じ装備前SPD・Lv差0。逃走は全員同じSPD/LUKと仮定した比較。実ゲームの一人だけの変更はパーティ平均に薄まる。\n',table(['Lv','構成','旧固定SPD','新割合SPD','回避','旧逃走式を新SPDに適用','提案逃走式'],[[r['lv'],'重装＋剣＋大盾'if r['weapon']=='sword'else'軽装＋短剣',f(r['oldSpd']),f(r['newSpd']),pct(r['evasion']),pct(r['flee']),pct(r['proposedFlee'])]for r in speed if r['lv']in['1','25','99']and((r['weapon']=='sword'and r['armor']=='heavy'and r['shield']=='large')or(r['weapon']=='dagger'and r['armor']=='light'and not r['shield']))])]
parts+=['割合補正は終盤でも速度差を保つ。旧逃走式のままではLv99で10%対95%となるため、相対差式を同時に検討する。装備速度が同基礎敵に対して±25%離れる条件では、±10%行動順乱数を超え、先手率0%/100%になる。これは手番数の増加を意味しない。\n']
shield=read('shield-sensitivity.csv')
parts+=['## 9. 盾の防御・耐性・将来技能\n\nLv25★4＋5・コモン・剣・中装・盾適性A。将来技能cutは盾がある構成だけへ仮置き。魔法/物理は防御軸が異なる。\n',table(['盾','仮の盾軽減','属性耐性','被物理','被魔法'],[[r['shield']or'なし',pct(r['cut']),pct(r['resist']),f(r['physical']),f(r['magical'])]for r in shield if r['lv']=='25'and r['armor']=='medium'and r['apt']=='1'and((r['cut']=='0'and r['resist']=='0')or(r['shield']=='large'and r['cut']=='0'and r['resist']in['-0.25','0.3'])or(r['shield']=='large'and r['resist']=='0'and r['cut']in['0.1','0.2']))])]
parts+=['無属性相当なら盾はDEFによる物理軽減が中心。大盾でも弱点属性を受ければ利点が消え得る。将来の盾技能10～20%カットは基礎DEF以上に結果を変える場合があり、今回無料で採用しない。現行の全構成共通軽減技は[別表](results/existing-defense-skill.csv)。\n']
cost=read('equal-gold.csv')
parts+=['## 10. 同G予算での育成\n\n同★の製作品1点を指定強化へ育成する期待Gを予算とし、主・サブの0～10を探索。エンチャント無しの基礎値比較。AP/材料/レシピ解放を金額換算していない。盾の配分は攻撃最大化の結果なので、盾＋0が防御面でも最適という意味ではない。\n',table(['Lv/★','構成','予算G','主＋/サブ＋','支出期待G','通常','混合20行動'],[[r['lv']+'/'+r['star'],r['mode'],f(r['budget'],0),(r['main']+'/'+r['sub'])if r['feasible']=='true'else'予算不足',f(r['spent'],0),f(r['normal']),f(r['mixed20'])]for r in cost if r['lv']in['1','25','99']])]
parts+=['同品質二点を買い揃えると制作・強化・効果再抽選を二点分支払う。1回ずつの再抽選なら粉は両手10個、二点20個。同じGでも石I～V・エッセンス・粉が等しいわけではない。[費用全表](results/costs.csv)に石段階別期待個数を保存した。空きサブの追加戦闘ボーナスは現段階では不要と判断する。\n']
maps=read('map-probe.csv');maprows=[]
for m in range(1,6):
 for mode in ['sword','sword_large','dual','greatsword','fist','staff_shield','staff2','tome']:
  rr=[r for r in maps if r['map']==str(m)and r['loadout']==mode and not r['bounty']]
  wins=sum(float(r['completion'])*int(r['runs'])for r in rr);n=sum(int(r['runs'])for r in rr)
  ans=sum(float(r['answersOnSuccess'] or 0)*float(r['completion'])*int(r['runs'])for r in rr)/wins if wins else None
  maprows.append([m,mode,pct(wins/n),f(ans),f(statistics.mean(float(r['taken'])for r in rr)),n])
parts+=['## 11. MAP1～5の推定\n\n**簡略モデルの比較であり、実ゲームの踏破率保証ではない。** 6人中1人を変更、他5人固定。各ダンジョン64回、4季節均等、全員そのnodeのLv・★・レア＋3・適性A・中装、エンチャントなし。ノードを同回数ずつ試行した集計で、プレイヤーの実際の訪問頻度ではない。敵補助/回復/状態AIを省略しているため、MAP3以降の100%を「バランス良好」の根拠には使わない。\n',table(['MAP','先頭構成','推定踏破率','勝利時の英語回答数','被ダメ合計平均','試行'],maprows)]
parts+=['二刀/拳は通常中心、大剣/剣は通常とスキル交互、魔法武器は魔法優先という役割ごとの方策差を含む。表の差を純粋な装備だけの因果効果とはしない。現行配置を使うと同程度の火力差でも過剰ダメージやMP不足で回答数が変わる。勝率の高い地域では回答数と被ダメも併せて評価する。\n']
bounty=[]
for m in range(1,6):
 for mode in ['sword_large','dual','greatsword']:
  rr=[r for r in maps if r['map']==str(m)and r['loadout']==mode and r['bounty']and not r['bounty'].startswith('synthetic')]
  if rr:bounty.append([m,mode,len(rr),pct(statistics.mean(float(r['completion'])for r in rr))])
parts+=['### 強制賞金首の別集計\n\n現行の賞金首・供の抽選を指定区間で発生させる。自然遭遇率とは別。\n',table(['MAP','構成','賞金首ケース','推定踏破率'],bounty),'全セルの95%Wilson区間・MP消費・回復量・生存人数・回答数は[map-probe.csv](results/map-probe.csv)。将来の実エンジン検証では状態異常の治療/拘束、属性盾、回復敵、技能費用を含めて再計算する。\n']
parts+=['## 12. 結論と実装前の留保\n\n推奨は基礎1.60、効果1.50、二刀50%。大剣・斧・鎚のカテゴリー数値を分け、割合SPDと逃走式の整合を取る。盾・二刀・両手の用途は比較条件で入れ替わる。魔導書は魔法/回復のピーク、両手杖はRESと速度、両手楽器はMPと効果強化を主な違いとする。\n\nこのモデルから確定できないのは、全50職の実DEX曲線を入れた優劣、個別固有効果や状態AIを含む本当の踏破率、素材/AP/解放条件まで同じ予算での実進行。ここは[実装ロードマップ](README.md#11-実装ロードマップ受入条件)の受入試験に残す。\n']
(root/'REPORT.md').write_text('\n'.join(parts),encoding='utf-8')
print('REPORT.md generated')
