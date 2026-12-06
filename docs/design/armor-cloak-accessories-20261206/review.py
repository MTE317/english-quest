"""Check published routes, cross-work dependencies and numeric output. Generate human-facing tables."""
import csv
import hashlib
import itertools
import json
import math
import statistics
import sys
from collections import Counter,defaultdict
from pathlib import Path
from catalog import HERE,ROOT,OUT,UP,read,table


def rows(name): return list(csv.DictReader((OUT/(name+".csv")).open()))
def md(columns,body):
    return "\n".join(["| "+" | ".join(columns)+" |","|"+"---|"*len(columns)]+["| "+" | ".join(map(str,r))+" |" for r in body])
def avg(xs):return statistics.mean(xs)
def number(x):return f"{float(x):,.2f}"
def data_page(name,sections):(HERE/name).write_text("\n\n".join(sections)+"\n")

def run(snapshot):
    s=read(snapshot);m=read(OUT/"master.json");M={g["id"]:g for g in m}
    orig={g["id"] for g in s["targets"]}
    assert len(M)==len(m) and orig<=M.keys()
    for row in rows("master"):
        g=M[row['id']]
        for key in g:
            if isinstance(g[key],(list,dict)):assert json.loads(row[key])==g[key]
            elif g[key] is None:assert row[key]==''
            else:assert str(g[key])==row[key]
    assert {g['id'] for g in rows("master")}==set(M)
    for g in m:
        if g['successor']:
            n=M[g['successor']]
            assert (g['slot'],g['category'],g['star'])==(n['slot'],n['category'],n['star'])
        if g['star']>=8:assert not g['dungeons'] and not g['monsterSources']
    public=[g for g in m if g['status']=='public']
    scopes={'共通ドロップ': [g for g in m if g['group']=='generic'],
            '専用制作':[g for g in m if g['group']=='craft'],
            '強敵固有':[g for g in m if g['group']=='unique']}
    titles=['# 個別装備カタログ','★1〜12の登録候補。新規入手の停止・開始前の地域も状態欄に明示した。旧IDと入力マスターの原行は [inventory.csv](results/inventory.csv)、外見・能力・素材を含む全項目は [master.csv](results/master.csv)。']
    for name,group in scopes.items():
        titles.extend(['## '+name,md(['ID','名称','★','部位／カテゴリー','状態','固定相性','抽選候補'],([g['id'],g['name'],g['star'],g['slot']+'/'+g['category'],g['status'],' / '.join(f'{k} {v:+}' for k,v in g['fixed'].items()) or '—',' / '.join(g['uniquePool']) or '品質別共通'] for g in group))])
    data_page("CATALOG.md",titles)
    routes=rows("material-routes")
    peak={r["dungeon"]:int(r["minimumPeakStar"]) for r in csv.DictReader(open(UP/"public-access.csv"))}
    raw=defaultdict(set);locations=defaultdict(list)
    for r in routes:
        locations[r['material']].append(r)
        if r['material'].startswith('essence_'):raw[r['material']].add(r['raw'])
    recipes=read(OUT/"recipes.json"); arms=[dict(id=r["id"],star=r["star"],status=r["status"],materials={m["id"]:m["count"] for m in r["materials"]}) for r in read(UP/"recipes.json")]
    costs=Counter()
    for recipe in recipes+arms:
        if recipe['status']!='public':continue
        for mat,n in recipe['materials'].items():
            assert any(peak[r['dungeon']]<=recipe['star'] for r in locations[mat]),(recipe['id'],mat)
            costs[mat]+=n
    ess=[dict(id=id,name=v['name'],stage=int(id.rsplit('_',1)[1]),raw=sorted(raw[id]),sources=len(locations[id]),combinedDemand=costs[id],rawForOneOfEach=5*costs[id],extraRawPerReroll=5) for id,v in s['materials'].items() if v['kind']=='essence']
    table('essences.csv',ess)
    assert len(ess)==60 and sum(e['stage']==3 and not e['sources'] for e in ess)==11
    dominance=[]
    for a,b in itertools.permutations(public,2):
        if (a['slot'],a['category'],a['star'],a['group'],set(a['uniquePool']))!=(b['slot'],b['category'],b['star'],b['group'],set(b['uniquePool'])):continue
        dif=[a[k].get(i,0)-b[k].get(i,0) for k in ['base','fixed','uniquePool'] for i in a[k].keys()|b[k].keys()]
        if min(dif)>=0:dominance.append([a['id'],b['id']])
    assert not dominance,dominance
    supply=rows('supply');wait=rows('full-set-waits');target=rows('target-waits')
    seasons=['spring','summer','autumn','winter']
    assert len(supply)==180 and all(len([r for r in supply if r['season']==sea])==45 for sea in seasons)
    assert {role for r in supply for role in json.loads(r['killsPerRun'])}>={'bounty','elite','boss','normal','midboss'}
    assert len(target)==180*14*3 and len(wait)==360
    routepage=[]
    for n in s['nodes']:
        rr=[r for r in supply if r['dungeon']==n['id']]
        waits=[float(r['meanBattles']) for r in wait if r['dungeon']==n['id'] and r['people']=='6']
        craft=[g['name'] for g in public if g['group']=='craft' and n['id'] in g['dungeons']]
        drops=[g['name'] for g in public if g['group']=='unique' and n['id'] in g['dungeons']]
        routepage.append([n['map'],n['name'],n['star'],max(n['profile'],key=n['profile'].get) if n['profile']['shield']==12 else 'other',
                          number(avg(float(r['gearPerBattle']) for r in rr)),number(avg(waits)), '、'.join(drops) or '—','、'.join(craft[:3]) or '—'])
    data_page("ROUTES.md",['# MAP1〜5の周回先','武器型・防具型・その他型を各地域3地点ずつ使用。装備個数は全通常抽選枠の1勝あたり。6人は頭体腕・マント・指輪・護符の計36個を拾うまでの平均戦闘数（四季等重み）。固有品は当案の対象部位。制作欄は現地で得る材料を使う例であり、材料がすべて現地で揃うとは限らない。全素材・敵・季節は [素材別](results/material-routes.csv)、全装備・地点は [装備別](results/routes.csv)。',md(['MAP','地点','★','型','個／戦','6人／戦','固有','制作需要の例'],routepage)])
    combat=rows('combat');grid=rows('quality-grid')
    assert len(grid)==50*12*7 and sum(len(json.loads(r['observations'])) for r in grid)==37800
    assert len(rows('job-compatibility'))==50 and len(rows('roll-sweep'))==12*7*3*3*14
    assert len(rows('elements'))==len([g for g in public if g['group']!='generic'])*12
    cases=[r for r in combat if int(r['seed']) in [11,23,47,79]]
    outcome=[]
    for a in [.7,.85,1]:
        for version in ['legacyBase','first','final','signature']:
            group=[r for r in cases if float(r['accuracy'])==a and r['version']==version]
            outcome.append([f'{a:.0%}',version,len(group),sum(int(r['complete']) for r in group),number(avg(int(r['questions']) for r in group)),number(avg(float(r['mpFraction']) for r in group))])
    assert len(cases)==336 and len(combat)==363
    counts=Counter(g['group'] for g in public); trials=rows('craft-farming'); ideal=rows('ideal-rolls');low=rows('low-star');bash=rows('shield-bash')
    j=rows('job-compatibility');duels=rows('special-vs-generic')
    hh=[r for r in bash if r['weight']=='heavy' and r['hand']=='great_shield']
    tide=[r for r in trials if r['recipe']=='cr_map3_tide_chest' and r['variant'] in ['original','x1']]
    sbefore=[r for r in trials if r['variant']=='original' and r['status']=='blocked']
    summary=['# バランス検証と再調整',
      f"旧497 IDを保持。追加9件を含む506件のうち公開候補は{len(public)}件（汎用{counts['generic']}・制作{counts['craft']}・強敵固有{counts['unique']}）。以下は実装前の測定。",
      '## 設計値を変更して再測定した箇所',
      md(['対象','初案','最終案','同条件の結果'],[
        ['重装＋大盾の盾打ち','重装DEFを最終候補の1.55倍','重装DEF基準0.94H',f"騎士Lv35・★7・64行動。DEF {hh[0]['def']}→{hh[1]['def']}、平均実ダメージ {number(hh[0]['meanDamage'])}→{number(hh[1]['meanDamage'])}"],
        ['軽装の魔力','軽装の基礎MAGを最終候補の2.5倍','軽装MAG係数0.12、腕に追加0.12','両手・軽装の50職×12段階を初案と再比較。職別の差は initial-vs-final.csv'],
        ['潮鎧の胸当て','海王核3＋水の上エッセンス2','海王核2＋同エッセンス1',f"平均 {tide[0]['meanBattles']}→{tide[1]['meanBattles']}戦、95%点 {tide[0]['p95']}→{tide[1]['p95']}戦"],
        ['賞金首2種の追加装備','既存35%の外れの12%','外れの30%相当、単一枠に統合','遭遇8%・対象1体で平均160.26→64.10遠征、95%点479→191。既存品は35%／討伐のまま']]),
      '## 50職の全身装備',
      '頭・体・腕・マント・装飾品2点を必ず使用。片手＋各盾、二刀、両手を同じ職・★・Lvで比較。二刀は短剣パッシブを継承・セット。盾打ち以外の数値比較は画面用攻撃基礎・有限の耐久指標。スキル命中、行動順、敵AIは後掲の実戦で評価。特定指標だけで全職に推奨する装備を決めない。',
      md(['★5の最大指標','重装が同率1位を含む職','中装','軽装'],[[metric]+[sum(any(v.startswith(w+'/') for v in json.loads(r[metric])['configs']) for r in j) for w in ['heavy','medium','light']] for metric in ['physicalEhp','magicEhp','normalBase','heal','spd']]),
      '84専用品×4職×2比較品質を各16組の抽選で評価。全身のうち比較対象1点だけを入れ替えた。'+ '、'.join(f"{q}に対する通常攻撃基礎比は{min(float(r['attack']) for r in duels if r['quality']==q):.3f}〜{max(float(r['attack']) for r in duels if r['quality']==q):.3f}" for q in ['legendary','origin'])+'。HP・魔法耐久・回復の結果は special-vs-generic.csv。属性有利を持つ★1〜6の'+str(len(low))+'点中'+str(sum(float(r['lowFavoredEhp'])>float(r['nextFavoredEhp']) for r in low))+'点は1段上の汎用品より有利属性の実効HPが高い。共通付与なしの基礎相性比較。等★・同カテゴリー・同候補IDの比較で公開品の成分別完全優越は0組。',
      '## 実戦','R4/R5/R6b試験世代、R7a武器・盾、メモリ内の提案値で game/js/battle.js を実行。7対戦条件×4シード。完走は指定連戦を全勝。legacyBaseは防具の基礎だけ現行に戻した比較、firstは未調整、finalは調整後の汎用、signatureは装備例を専用品に交換した条件。別途9編成×3正答率で全50職を少なくとも1回起用した。',
      md(['正答率','条件','試行','完走','平均設問数','終了時平均MP比'],outcome),
      '試行間で敵と回答の乱数を共有。少数の固定編成であり、行動分岐後の乱数の使い方まで一致するわけではない。標準6場面と低装備で最終敵に挑む負荷場面を分けて読むこと。装備差は勝率に表れにくい場面でも設問数・残HP・消費品に表れる。全技能・全状態の勝率を推定する実験ではない。',
      '## 供給・周回','45地点×四季×48遠征＝8,640遠征の全勝標本。一般装備の各★は14カテゴリー各1品。1人6点・6人36点の目標を設定し各地点・季節で128系列を復元抽出。春の川沿いの草原では'+ '、'.join(f"{r['people']}人分が平均{r['meanBattles']}戦（95%点{r['p95']}戦）" for r in wait if r['dungeon']=='map1_grassland' and r['season']=='spring')+'。1勝45秒／90秒という仮定では6人分は約42／84分。移動・敗北・設問速度によって変わる。',
      md(['物品','品質','32,000個中、指定2効果を獲得','両方が数値範囲上位20%','必要個数の点推定'],[[r['id'],r['quality'],r['paired'],r['pairedHigh'],number(r['meanCopiesForPairHigh'])] for r in ideal]),
      '固有4候補中2個を指定し、数値を連続一様とした理論値は5/9×0.2²＝2.22%。4個すべてかつ全ての数値が上位20%では約1,875個に1個。上表は実装の0.1丸めと候補分布を含む。周回待ちと厳選待ちを掛ける場合は同じ品質・品目・独立性が前提。',
      '## 素材と他部位の競合',f"公開制作72＋武器盾123＝195件に同★以下の公開入手経路を確認。旧レシピ{len(sbefore)}件は不足。R7aの地域内の有無だけの照合15件に、★4までに鉱山蜘蛛のレア素材が出ない「知恵の護符」1件が加わる。★7の第3段階エッセンスは15系統中4系統のみ供給。装備レシピを既存素材に寄せ、供給なし11系統は保留。調合の採否は別作業。essences.csvで全60種の素材名・変換元・競合量を確認できる。",
      md(['★','6人の防具・装飾36点＋武器盾6点を共同在庫から制作／平均戦闘','95%点'],[[r['recipe'].split('★')[-1],r['meanBattles'],r['p95']] for r in trials if r['variant']=='joint_42_items']),
      '42点の具体的ID、保有G、直接素材を引いた残数から素材ごとに5個を整数変換する周回モデル。反復10回、6回、エンチャント用エッセンスを1系統につき1個取り分ける場合は craft-farming.csv。需要の大きい素材は demand.csv の combined を参照。売却と分解は同じ品の排他的な全処分シナリオ。供給表の粉は新付与の実際の枠数分布、欠片は実際のD2上限、GはR1売価。追加固有の回収分は別枠。extra-unique-economy.csvに地点別の増分G・欠片・粉を記録した。',
      '詳細データと再現手順は [README](README.md) と [検証範囲](METHOD.md)。']
    data_page("REPORT.md",summary)
    tracked=['data','game/js','sim']
    inputs=sorted(p for area in tracked for p in (ROOT/area).rglob('*') if p.suffix in ['.js','.mjs','.csv','.json'] and 'results' not in p.parts)
    deps=['equipment.json','recipes.json','unique-drops.json','public-access.csv']
    inputs += [UP/x for x in deps]
    (OUT/'input-hashes.json').write_text(json.dumps({str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs},indent=2)+'\n')
    print(f"validated {len(orig)} existing + {len(m)-len(orig)} new; {len(public)} public; {len(combat)} combat trials; {len(ess)} essences")

if __name__=="__main__":run(sys.argv[1])
