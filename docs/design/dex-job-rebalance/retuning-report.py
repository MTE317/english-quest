"""Summarize v1 -> v2 design decisions, without modifying runtime data."""
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
def read_json(name): return json.loads((HERE/name).read_text())
def rows(name): return list(csv.DictReader((HERE/'results'/name).open()))
def num(x): return f'{float(x):.2f}'
def table(headers, values):
    return '\n'.join(['| '+' | '.join(headers)+' |', '| '+' | '.join(['---']*len(headers))+' |'] +
                     ['| '+' | '.join(map(str, r))+' |' for r in values])

v1 = read_json('initial-proposal.json')
v2 = read_json('proposal.json')
groups = read_json('retuning-candidates.json')
old = {j['id']: j for j in v1['jobs']}
new = {j['id']: j for j in v2['jobs']}
assert v1['weapon_weights'] == v2['weapon_weights']
changed = [id for id in old if old[id]['grades'] != new[id]['grades']]
assert set(changed) == {g['id'] for g in groups}
assert len(changed) == 11
candidates = rows('retuning-candidates.csv')
maps = rows('retuning-map.csv')
guns = rows('gun-power-sensitivity.csv')
weapons = rows('weapons.csv')
assert len(candidates) == 1368 and len(maps) == 495 and len(guns) == 1080
assert sum(len(g['variants']) for g in groups) == 35
for r in candidates:
    for key in ['heal','companion','physical_ehp','magic_ehp']:
        assert r['v1_'+key] == r['candidate_'+key], (r['job'], key)
    assert r['v1_magic'] == r['candidate_magic']
for collection in [candidates,maps,guns]:
    for r in collection:
        assert not {'NaN','Infinity','-Infinity'}.intersection(r.values())

selected = [r for r in candidates if r['selected']=='true']
representative = [r for r in selected if r['lv']=='50' and r['scenario']=='common+0']
by_id = {g['id']: g for g in groups}
def grade_change(id):
    return '、'.join(k.upper()+': '+old[id]['grades'][k]+'→'+new[id]['grades'][k]
                    for k in v2['stat_order'] if old[id]['grades'][k]!=new[id]['grades'][k])

text = '''# 計測結果を反映した追加バランス調整 v2

**初案の試算で見つかった突出・重複弱体化を、能力案へ反映した。** 50職のうち11職を修正し、39職を維持。初案はPR #278、現在の正本は`proposal.json`。ゲームの現行マスターと処理は変更しない。

「現行」はDEX導入前、「初案」は前回PRの能力配分、「調整案」は今回のv2を指す。武器適性・係数・装備・成長式を揃えて比較する。DEXを加えたことだけを理由に別能力を下げず、実効性能の変化を根拠にする。

## 採用した11職の変更

'''
text += table(['職','初案→調整案','判断理由'], [[g['name'],grade_change(g['id']),g['reason']] for g in groups])
text += '''

役割の主能力（HP/MP/STR/MAG/DEF/RES）は初案から変更していない。魔法・回復・防護・相棒基礎を壊さず、DEXとSPD/LUKを調整した。Aの個数や能力合計を揃える方法は使わない。

## 同じLv・装備での変化

Lv50・★5・common+0。全S/A武器を掲載。差%はどちらもDEX導入前の現行に対する攻撃基礎の差。属性・技能倍率前でありDPSではない。SPDには現行武器の固定補正を含む。

'''
text += table(['職','武器','現行基礎','初案基礎','調整基礎','初案差%','調整差%','SPD 初案→調整'],
              [[r['name'],r['weapon'],num(r['current_w']),num(r['v1_w']),num(r['candidate_w']),num(r['v1_vs_current_pct']),num(r['candidate_vs_current_pct']),r['v1_spd']+'→'+r['candidate_spd']] for r in representative])
text += '''

魔獣使いのSTR/DEX Aは、旧STR Aから計算していた鞭・槍を現行と同じ基礎へ戻す配分。相棒にもDEXを加算する変更ではない。LUK Dは残るため、会心込みの期待値まで完全一致するわけではない。

## 35候補の比較と不採用理由

以下は各職の開始武器を代表としたLv50・common+0の候補一覧。全候補の全S/A武器・6Lv・3装備条件は[CSV](results/retuning-candidates.csv)に収録する。

'''
starter = {r['id']:r['weapon'] for r in read_json('results/summary.json')['starter_lv50']}
text += table(['職','候補','初案に対する上書き','採用','主武器差%（対現行）','SPD'],
              [[r['name'],r['candidate'],r['patch'],'採用' if r['selected']=='true' else '不採用',num(r['candidate_vs_current_pct']),r['candidate_spd']]
               for r in candidates if r['lv']=='50' and r['scenario']=='common+0' and r['weapon']==starter[r['job']]])
text += '''

- **踊り子**：Aは副武器を伸ばしすぎる。Cでは扇の通常基礎も低下するため、技術/魔法複合という役割を残すBを採用。舞のMAG基礎とSPD Aは維持する。
- **錬金術師**：Bは専門射撃職と同じ能力寄与を追加する。Dは副銃の選択肢を狭めるためCを採用。薬品はMAGのままなので、銃強化を抑えた後にSPD Cまで下げる理由は薄く、現行Bへ戻す。
- **魔獣使い**：DEX Bでは主鞭が下がり、SPD Bだけを戻しても解消しない。DEX A/SPD Cでは現行基礎を維持しただけなのに速度が下がる。A/Bを採用し、相棒資源とLUK Dを弱点に残す。
- **薬師・料理人・考古学者**：補助攻撃へのDEX Bは不要な伸びが大きい。Cへ下げ、初案で代償にしたLUK低下も撤回。攻撃MAG/回復・料理・調査の役割を優先する。
- **魔法剣士・竜騎士**：DEX Aで全武器の基礎を揃えるより、DEX Bの副武器差を残して現行SPD Bを維持する。武器適性A/Sだけで全武器を同じ強さにはしない。
- **修験者**：DEX Cは拳の低下が大きく、SPD Cまで重ねると気功の立上がりも遅れる。DEX B/SPD Bを採用し、MP C/DEF C/LUK Dと他者救援の不得意を弱点に残す。
- **聖者**：主杖・回復は強化されていない。SPD Dによる救援遅延を撤回し、現行Cへ戻す。中低SPD・DEF Cと奇跡資源の制約は残る。
- **覇王**：DEF B→Aの強化に対しSPD B→Cは代償になる。Dは二段階の低下で負担が大きく、Bでは速度の代償がなくなるためCを採用する。

## 専門職を食わないか

同じ武器・★・レア・強化で、調整後の補助攻撃を専門職と比較した。技能倍率・パッシブ・LUK・容量は含めず、同じW参照技能を継承した際の基礎だけを見る。純粋な武器基礎で専門職を上回らないことを確認するが、支援との併用まで均衡した証明ではない。

'''
pairs = [('dancer','thief','dagger'),('dancer','assassin','dagger'),('alchemist','gunner','gun'),
         ('apothecary','thief','dagger'),('cook','thief','dagger'),('archaeologist','beastmaster','whip')]
specialists = []
lookup = {(r['id'],r['weapon'],r['lv'],r['scenario']):r for r in weapons}
for a,b,w in pairs:
    for lv in [1,10,25,50,75,99]:
        for sc in ['common+0','rare+5','origin+10']:
            x,y = lookup[(a,w,str(lv),sc)],lookup[(b,w,str(lv),sc)]
            ratio = float(x['new_trait_base'])/float(y['new_trait_base'])*100
            assert ratio <= 100, (a,b,w,lv,sc,ratio)
            specialists.append({'job':a,'name':x['name'],'specialist':b,'specialist_name':y['name'],'weapon':w,'lv':lv,'scenario':sc,'job_base':x['new_trait_base'],'specialist_base':y['new_trait_base'],'ratio_pct':round(ratio,4)})
with (HERE/'results/retuning-specialists.csv').open('w',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=list(specialists[0]),lineterminator='\n');writer.writeheader();writer.writerows(specialists)
text += table(['補助職','専門職','武器','補助職基礎','専門職基礎','比率%'],
              [[r['name'],r['specialist_name'],r['weapon'],num(r['job_base']),num(r['specialist_base']),num(r['ratio_pct'])] for r in specialists if r['lv']==50 and r['scenario']=='common+0'])
text += '''

## MAP1〜5の再比較

45地点×調整11職の495条件。地点ごとのLv・装備★・生息敵を固定し、主武器の単体通常期待値と敵1体との先手確率を平均した。下表の通常差は各地点の「対現行%」を等重み平均した値、先手差は初案→調整案の平均ポイント差。

'''
map_summary=[]
for g in groups:
    subset=[r for r in maps if r['job']==g['id']]
    avg=lambda f:sum(f(r) for r in subset)/len(subset)
    map_summary.append([g['name'],num(avg(lambda r:(float(r['v1_normal'])/float(r['current_normal'])-1)*100)),num(avg(lambda r:(float(r['v2_normal'])/float(r['current_normal'])-1)*100)),num(avg(lambda r:(float(r['v2_first'])-float(r['v1_first']))*100))])
text += table(['職','初案通常差%','調整通常差%','先手確率差pt'],map_summary)
text += '''

LUKを戻した3職は会心分も含む。回復・耐久の能力と固有資源は維持した。先手改善はDPS増加を意味せず、回復/護衛の間に合いやすさを見る指標。ボスを含む実戦勝率、MP収支、反応技能、技能循環は未検証。

## 銃は職能力だけで解決しない

DEX50%は維持。カテゴリー威力倍率を1.75/2/2.25/2.5/2.75とした感度を別途計算し、正式な装備性能の決定材料にする。これは能力案へ適用していない。Lv50・★5・同じDEX A/S適性の例：

'''
text += table(['銃威力倍率','装備','弓基礎','銃基礎','銃/弓差%'],
              [[r['power_mul'],r['scenario'],num(r['bow_base']),num(r['gun_base']),num(r['gun_vs_bow_pct'])] for r in guns if r['lv']=='50' and r['star']=='5' and r['scenario'] in ['common+0','origin+10']])
text += '''

倍率を下げると高強化時の突出は抑えられるが、通常装備も弱くなる。そこで銃士のDEXを下げて帳尻を合わせると、能力寄与が重要な低装備帯ほど不利になる。倍率・基礎装備値・入手帯・両手/二刀流を合わせて決める必要があり、このPRでは未確定の武器性能を独断変更しない。

## 再現・完了範囲

```sh
node docs/design/dex-job-rebalance/measure.mjs
python docs/design/dex-job-rebalance/summarize.py
python docs/design/dex-job-rebalance/retuning-report.py
```

比較の正本は`initial-proposal.json`と`retuning-candidates.json`。計測は毎回同じ初案へ候補を上書きし、各職で採用候補がちょうど1個あることを検証する。35候補・1,368装備条件、495地点/職条件、専門職比較108条件、銃1,080条件を収録。6Lv・3装備条件をすべて使う。候補間の魔法/回復/相棒/物理EHP/魔法EHP一致、武器係数不変、変更11職のみをassertする。

能力表・CSV/JSON・適性表・検証結果・仕様書・ロードマップをv2へ同期した。静的技能監査の個別変更15件は前案を維持する。実戦の総合均衡、正式な武器/盾性能を含む最終調整は残るが、前回の指摘を列挙したままではなく、今回の計測で判断可能な能力調整は反映済み。
'''
(HERE/'retuning-report.md').write_text(text)
print('PASS: v2 report, 11 changed jobs, 35 candidates, 108 specialist comparisons; core role quantities preserved')
