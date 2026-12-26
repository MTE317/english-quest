"""Render only complete, observed STEP8-5 evidence; no extrapolation."""
import gzip,json,pathlib,sys
root=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path(__file__).parent/'results'
def read(name):
    with gzip.open(root/name,'rt',encoding='utf-8') as f:return json.load(f)
def jsonl(name):
    with gzip.open(root/name,'rt',encoding='utf-8') as f:return [json.loads(l) for l in f]
def name(s):return {'1-standard':'100% 香あり','.9-standard':'90% 香あり','.8-standard':'80% 香あり','1-none':'100% 香なし'}[s]
def fileid(s):return '0'+s if s.startswith('.') else s
def fmt(x):return f'{x:,}' if isinstance(x,int) else str(x)
def table(h,rows):return ['| '+' | '.join(h)+' |','| '+' | '.join('---' for _ in h)+' |']+['| '+' | '.join(fmt(x) for x in r)+' |' for r in rows]
d=read('summary.json.gz');diag=read('diagnostics.json.gz');gear=read('gear-check.json.gz')
assert len(d['cases'])==4 and all(c['current']['completed']==12 for c in d['cases'])
lines=['# STEP8-5 最終実測結果','','## 全4条件★12完了','','全員Lv120、各★地域ボス等を突破し、町の終了セーブ/学習・収支台帳が一致。詳細な検証範囲と再現条件はREADMEを参照。単一シードの異なる自然経路であり旧結果との厳密なA/B比較ではない。','']
lines+=table(['条件','問題数 旧→新','遠征 旧→新','全滅 旧→新','撤退 旧→新','実正答率','残G 旧→新'],[(name(c['id']),f"{c['oldFull']['questions']:,}→{c['current']['questions']:,}",f"{c['oldFull']['runs']}→{c['current']['runs']}",f"{c['oldFull']['wipes']}→{c['current']['wipes']}",f"{c['oldFull']['retreats']}→{c['current']['retreats']}",f"{100*c['current']['correct']/c['current']['questions']:.2f}%",f"{c['oldFull']['end']['gold']:,}→{c['current']['end']['gold']:,}") for c in d['cases']])
lines+=['','### 自然に踏破した地点の範囲','']
lines+=table(['条件','ユニーク地点数','MAP数','調整MAP6踏破','調整MAP19踏破'],[(name(c['id']),c['current']['uniqueSites'],len(c['current']['clearedMaps']),c['current']['adjustedBossSites']['map6'],c['current']['adjustedBossSites']['map19']) for c in d['cases']])
lines+=['','## ★ごとの問題数・全滅・収支','','各セルの 旧→今回 は独立経路の観測値。','']
for title,k,old in [('問題数','questions','oldQuestions'),('全滅数','wipes','oldWipes'),('終了G','endGold','oldEndGold')]:
    lines+=['### '+title,'']
    lines+=table(['★',*[name(c['id']) for c in d['cases']]],[[star,*[f"{r[old]:,}→{r[k]:,}" for c in d['cases'] for r in d['stages'] if r['case']==c['id'] and r['star']==star]] for star in range(1,13)])
    lines+=['']
lines+=['## 全区間のゴールド収支','','遠征純増は全滅損失等を含む残高差。売却等と勝利時のグロス報酬を混同しない。開始は1万G。','']
lines+=table(['条件','遠征純増','売却等','店支出','工房支出','調合支出','転職支出','ギルド純増','闘技場純増','終了G'],[(name(c['id']),c['current']['flowGold'].get('expedition',0),c['current']['flowGold'].get('salvage',0),c['current']['spend']['shop'],c['current']['spend']['enhance'],c['current']['spend']['alchemy'],c['current']['spend']['jobs'],c['current']['flowGold'].get('guild',0),c['current']['flowGold'].get('arena',0),c['current']['end']['gold']) for c in d['cases']])
lines+=['','## 蘇生薬の消費・素材・AP','','蘇生薬の消費数は購入数と同じとは限らない。換算は現行の下級優先支払いを使用。','']
lines+=table(['条件','10%','30%','100%','魔素全等級','★12換算魔素','強化石全等級','★12換算石','粉','未使用AP'],[(name(c['id']),c['current']['items'].get('revive_salts',0),c['current']['items'].get('hi_revive_salts',0),c['current']['items'].get('life_drop',0),c['current']['end']['mana'],c['boundaries'][-1]['availableCurrent']['mana'],c['current']['end']['stone'],c['boundaries'][-1]['availableCurrent']['stone'],c['current']['end']['powder'],c['boundaries'][-1]['ap']) for c in d['cases']])
lines+=['','### ★別魔素：対象★換算/次★換算','']
lines+=table(['★',*[name(c['id']) for c in d['cases']]],[[star,*[f"{r['targetMana']}/{r['nextMana']}" for c in d['cases'] for r in d['stages'] if r['case']==c['id'] and r['star']==star]] for star in range(2,13)])
lines+=['','## お香なしの回復判断切り分け（★1〜2）','']
lines+=table(['方策','問題','全滅','撤退','店G','残G'],[(x['label'],x['questions'],x['wipes'],x['retreats'],x['shop'],x['gold']) for x in diag['noIncense']])
lines+=['','### 命の雫の購入方針（同一★2セーブから★3）','']
lines+=table(['方策','遠征','問題','全滅','命の雫','店G','残G'],[(x['label'],x['runs'],x['questions'],x['wipes'],x['revive100'],x['shop'],x['gold']) for x in diag['lifePurchase']])
lines+=['','## 対象★推薦','']
lines+=table(['実セーブ数','推薦前の2★以上武器不足','通常推薦後','対象★指定後','通常比 防具改善','通常比 防具悪化'],[[gear['stats'][k] for k in ['checkpoints','weaponGapBefore','weaponGapDefault','weaponGapTarget','armorImproved','armorWorsened']]])
lines+=['','## ★12終了セーブからの追加検証','','### エンチャント・多職開拓（独立コピー）','']
txs=[read(fileid(c['id'])+'-transactions.json.gz')[0] for c in d['cases']]
lines+=table(['条件','個別/数値再抽選回数','費用G','粉','役割一致/6','追加転職','AP 開始→終了','転職素材 魔素/エッセンス'],[(name(x['case']),f"{sum(w['attempts'] for w in x['enchant']['weapons'])}/{sum(w['valueAttempts'] for w in x['enchant']['weapons'])}",x['enchant']['spend']['gold'],x['enchant']['spend']['powder'],sum(w['roleHits'] for w in x['enchant']['weapons']),sum(len(m['changes']) for m in x['multiJob']['members']),f"{sum(m['ap0'] for m in x['multiJob']['members']):,}→{sum(m['apEnd'] for m in x['multiJob']['members']):,}",f"{x['multiJob']['spend']['mana']}/{x['multiJob']['spend']['essence']}") for x in txs])
lines+=['','### ★12覇者（元の正答率、6シード/準備条件）','']
rows=[]
for c in d['cases']:
    a=jsonl(fileid(c['id'])+'-arena.jsonl.gz');assert len(a)==18
    modes=[[r for r in a if r['mode']==m] for m in ['natural','supplies','trained']]
    rows.append([name(c['id']),*[f"{sum(r['outcome']=='win' for r in g)}/{len(g)}" for g in modes],modes[1][0]['shop'],modes[2][0]['trainingGold']])
lines+=table(['条件','自然','供給+戦術','育成+供給+戦術','供給費G','育成費G'],rows)
if (root/'arena-guard.jsonl.gz').exists():
    guard=jsonl('arena-guard.jsonl.gz')
    lines+=['','### 予告攻撃時の防御優先（供給＋戦術を対照）','']
    lines+=table(['条件','供給対照','防御追加','防御置換数'],[(name(c),f"{sum(x['mode']=='supplies' and x['outcome']=='win' for x in jsonl(fileid(c)+'-arena.jsonl.gz'))}/6",f"{sum(x['case']==c and x['outcome']=='win' for x in guard)}/6",sum(x['warningGuardReplacements'] for x in guard if x['case']==c)) for c in ['.9-standard','1-none']])
if (root/'upper-comparison.json.gz').exists():
    upper=read('upper-comparison.json.gz')
    lines+=['','### ★10終了時点からの上位回復品優先比較（★11〜12）','']
    lines+=table(['条件','通常 完了★数','上位 完了★数','問題数 通常→上位','全滅 通常→上位','店支出 通常→上位'],[(name(x['id']),x['main']['completed'],x['upper']['completed'],f"{x['main']['questions']:,}→{x['upper']['questions']:,}",f"{x['main']['wipes']}→{x['upper']['wipes']}",f"{x['main']['shop']:,}→{x['upper']['shop']:,}") for x in upper])
lines+=['','新本体の難易度の一律変更を判断する際には、同一装備・シードの個別ボス診断と自然育成の両方を参照する。','']
(root.parent/'RESULTS.md').write_text('\n'.join(lines),encoding='utf-8')
