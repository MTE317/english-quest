"""Design-only skill inventory; records every level, including runtime-dispatched skills."""
import csv
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = HERE / 'results'
OUT.mkdir(exist_ok=True)

def rows(name):
    return list(csv.DictReader((ROOT / 'data' / name).open(encoding='utf-8-sig')))

skills = rows('skills.csv')
jobs = {r['id']: r for f in ['jobs.csv','jobs_mid.csv','jobs_advanced.csv'] for r in rows(f)}
assert len(jobs) == 50
assert len(skills) == 758
assert len({s['id'] for s in skills}) == len(skills)
OLD_W = 'W旧: 物理STR×武器特性＋武器威力／魔法MAG×武器特性＋武器威力'
NEW_W = 'W新: 武器別STR/DEX/MAG加重和＋武器威力（既存特性は別枠）'
overrides = {}

def change(ids, current, proposed, reason):
    for id in ids.split():
        assert id in {s['id'] for s in skills}, id
        overrides[id] = (current, proposed, reason)

change('hunter_A07 ninja_A06', 'STR・武器威力なし・DEF軽減', 'DEX・武器威力なし・DEF軽減', '罠/撒き菱は技術系。狩人のSTR再配分で罠だけが弱体化することを防ぐ。倍率・付与率・発動時点は維持')
change('bounty_hunter_P02 gunner_P02', 'STR +4/6/8/10/12%', 'DEX +4/6/8/10/12%', '射撃主体の能力へ移す。自動会心/命中補正は付けない')
change('samurai_A01', 'STR強化＋RES低下', 'STR・DEXをそれぞれ同率強化＋既存RES低下', '刀50/50の構え。加重後の伸びは同率であり二倍加算しない')
change('samurai_A02', '物理軽減＋STR低下', '既存物理軽減＋STR・DEXをそれぞれ同率低下', '受けの構えの攻撃低下をDEXで回避できないようにする')
change('sword_saint_P02', 'STR +4/6/8/10/12%', 'STR・DEXをそれぞれ +4/6/8/10/12%', '剣/刀の修練。合計加重1なので武器攻撃は最大同率。継承時の二系統支援は要監視')
change('dragoon_P02', 'STR +4/6/8/10/12%', 'STR・DEXをそれぞれ +4/6/8/10/12%', '槍60/40の鍛錬。気功等のSTR専用技への効果も従来のSTR分のみ')
change('bard_A02', 'STR・MAGを技能Lvごとの同率で強化', 'STR・DEX・MAGを技能Lvごとの同率で強化', 'パーティー攻撃支援にDEX型を含める。歌のMAG補助・上限・持続は維持')
change('pirate_A07 pirate_U01', '味方全体STRを技能Lv別の率で強化', '味方全体STR・DEXをそれぞれ同率強化', '物理攻勢支援を弓/銃/短剣にも適用。本人STR専用パッシブは維持')
change('cook_A03 cook_A08 cook_U01', '肉料理/大宴会のSTR強化（A08は肉選択時）', '該当STR強化と同率のDEX強化を併記', '料理による物理支援の取り残しを防ぐ。MAG回復と野菜/スープは変更しない')
change('overlord_A05', '他の生存味方STR +5/7/9%', '他の生存味方STR・DEXをそれぞれ +5/7/9%', '覇気を消費する攻勢支援をDEX型にも適用。本人への付与は禁止のまま')

# These three jobs construct their attack payload at runtime, without effect.base.
runtime_weapon = set('hero_A01 hero_A04 hero_A08 hero_U01 demon_lord_A02 demon_lord_A05 demon_lord_A09 sword_saint_A01 sword_saint_A02 sword_saint_A03 sword_saint_A05 sword_saint_A07 sword_saint_A09 sword_saint_U01'.split())
runtime_magic = set('hero_A06 demon_lord_A01 demon_lord_A04 demon_lord_A06 demon_lord_A08 demon_lord_U01'.split())

def classify(s, e):
    id=s['id']; rule=e.get('rules',{}); desc=e.get('description',e.get('short_description',''))
    if s['kind']=='passive':
        return 'パッシブ', '能力/効果別: '+(e.get('reference') or desc)
    if id=='strategist_A05': return '武器依存攻撃', OLD_W+'（指名された味方が攻撃源）'
    if rule.get('nature_beast'): return '特殊スキル', '獣化BM: MAG＋術補助、DEF軽減。STR/物理武器威力は不使用'
    if rule.get('companion_attack'): return '気功・肉体技', '相棒C: STR＋floor(最大HP×0.08)、武器威力なし'
    if rule.get('hybrid_mag_rate'): return '武器依存攻撃', OLD_W+'＋MAG×'+str(rule['hybrid_mag_rate'])
    if rule.get('scythe_spell'): return '攻撃魔法', '鎌術MS: MAG＋通常術補助＋鎌専用術補助（物理鎌威力なし）'
    if id in runtime_weapon or (s['kind']=='attack' and e.get('base')=='weapon'):
        return '武器依存攻撃', OLD_W
    if id=='hunter_A07': return '技術系スキル', '罠: STR、武器威力なし、DEF軽減'
    if id=='ninja_A06': return '技術系スキル', '撒き菱: STR、武器威力なし、DEF軽減'
    if rule.get('counter') or rule.get('jump'):
        return '武器依存攻撃', OLD_W+'（反撃/着地で参照）'
    if s['kind']=='attack' and e.get('base')=='phys': return '気功・肉体技', 'STR、no_weapon_powerなら武器威力なし。属性は個別指定'
    if id in runtime_magic or (s['kind']=='attack' and e.get('base')=='mag'): return '攻撃魔法', 'MAG＋術補助（物理武器威力なし）'
    if rule.get('heal_frac') or rule.get('ticket_heal') or id=='sword_saint_A04': return '特殊スキル', '最大HP割合回復、MAG/DEX不使用'
    if s['kind'] in ['heal','heal_all'] or id in set('hero_A03 hero_A07 apothecary_A01 apothecary_A02 apothecary_A03 apothecary_A09 apothecary_U01 merchant_A02 merchant_A09 merchant_U01 cook_A02 cook_A03 cook_A05 cook_A08 cook_U01'.split()):
        return '回復魔法', 'H: (MAG＋術補助)×技能倍率×杖回復特性。複合効果は本文参照'
    if s['kind']=='revive': return '特殊スキル', '対象最大HPの割合・技能Lv・道具性能（複合防護はRES等）'
    if id=='apothecary_A07': return '防御・護衛', '持続処方R: floor(10＋0.5Lv＋RES)×倍率のHP回復'
    if rule.get('blessing') or rule.get('shield') or rule.get('cover') or '防護' in desc or '護衛' in desc:
        return '防御・護衛', e.get('reference') or '本文指定のDEF/RES/HP・固定軽減・道具性能。DEXは追加しない'
    if rule.get('gamble') or 'LUK' in desc: return '確率・運系スキル', e.get('reference') or 'LUKまたは個別成功率・技能Lv（本文参照）'
    if 'SPD' in desc or rule.get('order_speed') or rule.get('order_front'): return '速度系スキル', e.get('reference') or 'SPD/行動列・技能Lv。DEXは追加しない'
    if s['kind']=='status': return '特殊スキル', e.get('reference') or '技能ごとの状態付与率・耐性・技能Lv。DEXは追加しない'
    return '特殊スキル', e.get('reference') or '個別資源/技能Lv/条件を使用。全文・構造化定義を参照'

inventory=[]; variants=[]; changes=[]
for s in skills:
    e=json.loads(s['effect_json']); category,current=classify(s,e)
    proposed=current; reason='維持。DEXを追加で参照させない'; scope='維持'
    if category=='武器依存攻撃':
        proposed=current.replace(OLD_W,NEW_W); reason='武器依存経路だけを新しい加重和へ。武器制限・属性・倍率・反撃上限は維持';scope='共通計算/説明更新'
    if s['id'] in overrides:
        current,proposed,reason=overrides[s['id']];scope='個別変更提案'
    desc=e.get('description',e.get('short_description',''))
    source='game/js/battle.js;game/js/job-combat.js'
    for key,file in [('nature','nature-combat.js'),('trio','trio-combat.js'),('civic','civic-combat.js'),('legendary','legendary-combat.js'),('final','legendary-final-combat.js')]:
        if key in e.get('rules',{}):source+=';game/js/'+file
    if s['job'] in ['sage','saint','overlord']:source+=';game/js/legendary-final-combat.js'
    r=dict(id=s['id'],job=s['job'],job_name=jobs.get(s['job'],{}).get('name','共通'),name=s['name'],kind=s['kind'],ultimate=s['is_final'],category=category,current=current,proposed=proposed,decision=scope,reason=reason,level_count=1+len(e.get('levels',[])),weapons='|'.join(e.get('weapons',[])),current_description=desc,source=source,effect_sha256=hashlib.sha256(s['effect_json'].encode()).hexdigest())
    inventory.append(r)
    if scope!='維持':changes.append(r)
    for level,le in [(1,e)]+[(i+2,x.get('effect',{})) for i,x in enumerate(e.get('levels',[]))]:
        cat,ref=classify(s,le)
        variants.append(dict(id=s['id'],level=level,category=cat,reference=ref,base=le.get('base','runtime/none'),rules=le.get('rules',{}),mod=le.get('mod',{}),buff=le.get('buff',{})))

assert sum(json.loads(s['effect_json']).get('master',False) for s in skills)==757
assert set(jobs)=={r['job'] for r in inventory if r['job'] in jobs}
for name,data in [('all-skills.csv',inventory),('skill-changes.csv',changes)]:
    with (OUT/name).open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(data[0]),lineterminator="\n");w.writeheader();w.writerows(data)
(OUT/'skill-level-audit.json').write_text(json.dumps(variants,ensure_ascii=False,indent=2)+'\n')

def table(headers, data):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |']+['| '+' | '.join(str(v).replace('|','／').replace('\n',' ') for v in row)+' |' for row in data])

text='''# 全技能の参照能力監査と変更案

ジョブ技能757件（基本122・追加544・伝説91）＋共通1件を確認。全レベルの構造化効果も読み取り、`results/skill-level-audit.json` に記録する。全件の現行説明・武器制限・分類・変更要否は `results/all-skills.csv`。これは静的監査であり、757技能を新DEXエンジンで実行したという意味ではない。

`base` フィールドだけで分類しない。勇者・魔王・剣聖は実行時に武器/魔法のペイロードを作る。賢者・聖者・覇王は非攻撃にもbaseが付くためkindと実処理を見る。非攻撃の詳細参照は現行説明と構造化効果を併記し、一律MAG扱いしない。

## 個別変更提案

割合の表記が「同率」のものは全Lvで元の割合・期間・条件を複写する。二つの能力を各10%上げても刀の能力寄与は10%増であり20%増ではない。

'''+table(['ID','技能','現在','提案','理由'],[(r['id'],r['name'],r['current'],r['proposed'],r['reason']) for r in changes if r['decision']=='個別変更提案'])
text+='''

## 共通武器経路の変更対象（個別ID一覧）

すでに武器依存と定義されたものだけを変更する。気功・相棒・魔法を一律に変えない。以下のIDの基本Lvと全強化Lv、説明・参照欄・ランタイム生成攻撃も追従させる。

'''+table(['ID','技能','現在','変更後'],[(r['id'],r['name'],r['current'],r['proposed']) for r in changes if r['decision']=='共通計算/説明更新'])
text+='''

## 維持する重要な例外

| 対象 | 決定案 |
|---|---|
| 武闘家A03、僧兵A04、修験者A02/A03/A06/A09 | STR気功・武器威力なし。DEX不要。練気・剛力等の筋力専用強化もSTRのまま |
| 聖騎士A03の加護反撃 | STR気功。武器反撃へ置換しない |
| 魔獣使いA03/A04/A09、A07/U01の相棒段 | C=STR+floor(HP×0.08)。主人のW段だけ新武器式。相棒耐久のSTR/HPも維持 |
| 魔女A01/A06/U01・使い魔、死霊術師A03 | MS= MAG+鎌専用術補助。鎌の60/40は通常の物理武器攻撃だけ |
| ドルイド獣化/A08/A09 | MAG+術補助、DEF軽減。DEXもSTRも不要 |
| 魔法剣士A04/A05/A08/A09/U01 | W新+0.35MAG。MAGを0.35倍から正規化せず、三重加算もしない |
| 忍者A04/A05/U01 | 忍術MAG維持。A06のみ明示DEX。A03/A08は刀・短剣の武器式 |
| 盗賊の盗む/強奪、暗殺者の付与率 | 盗み/異常率は既存の技能・耐性・LUK等の明示経路のみ。DEX自動補正なし |
| 踊り子の回転・締めの攻撃 | MAG魔法を維持。舞の回復もMAG、支援率は技能Lv/律動、行動順はSPD |
| 吟遊詩人 | 通常楽器攻撃のみDEX30/MAG70。歌の効果補助は既存MAG式。攻撃歌はMAG100 |
| 錬金術師 | 薬品M・RES防護を維持。通常銃のみDEX50。銃威力を薬品へ加算しない |
| 機工士A02/A05/A06/A09/U01 | 既存Wの武器依存を維持しW新へ。機械だからDEX固定にしない。STRパッシブも工具用途として維持 |
| 薬師・商人・料理人 | H回復は実装上MAG、R防護/持続処方はRES、実道具は品物の値。概要の「技能Lv・薬」は参照式を省略している。勝手にDEX回復へ変更しない |
| 軍師A05 | 指名した味方の現在装備と能力でW新を計算。軍師自身のDEXは使わない |
| 賭博師 | W新と賭け成否を分離。LUK補正最大10ポイント・成功率上限75%は現行どおり |
| 戦士A04・暗黒騎士A07 | 敵STR低下は維持。敵にDEXを追加しないので敵DEX低下を付けない |

## 実装時の参照経路

通常・主手/副手・反撃・跳躍着地・味方代理攻撃・敵対混乱・連携の主人段・奥義のランタイム生成を共通関数へ集約する。混乱時の現在の `STR+attack` の近道も対象。罠/撒き菱は `reference_mode=stat, stat=dex, damage_kind=physical, weapon_power=none` とし、既存の `base` に単に文字列dexを入れない（現実装ではphys以外が魔法扱いになる）。

新分類は参照能力と攻撃方式を分離する。DEXを使う扇/楽器も既存の魔法方式（RES軽減）、弓/銃は物理方式（DEF軽減）。火属性だからMAG参照とはしない。
'''
(HERE/'skill-review.md').write_text(text)
print(json.dumps({'skills':len(inventory),'job_skills':757,'levels':len(variants),'changes':len(changes),'individual_changes':len(overrides)},ensure_ascii=False))
