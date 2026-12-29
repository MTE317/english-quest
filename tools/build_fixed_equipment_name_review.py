#!/usr/bin/env python3
"""Validate the name-only redesign and build spoiler-free review artifacts."""
from __future__ import annotations
import argparse
import collections
import csv
import difflib
import hashlib
import html
import io
import json
from pathlib import Path
import unicodedata
import zipfile
from generate_fixed_equipment_v1 import ROOT, EVIDENCE, SHA256, TARGET, COUNTS, project, apply_names

OUT = ROOT / "docs/design/equipment-naming-20261229"
CATS = {"weapon": "武器", "armor": "防具", "shield": "盾", "cloak": "マント", "accessory": "アクセサリー"}
SUBTYPES = {"sword":"剣","greatsword":"大剣","katana":"刀","dagger":"短剣","axe":"斧","spear":"槍","bow":"弓","hammer":"鎚","fist":"拳","staff":"杖","tome":"魔導書","instrument":"楽器","gun":"銃","whip":"鞭","scythe":"鎌","fan":"扇","light":"軽装","medium":"中装","heavy":"重装","small_shield":"小盾","shield":"盾","great_shield":"大盾","cloak":"マント","ring":"指輪","bracelet":"腕輪","necklace":"首飾り","charm":"護符・装飾品"}
SLOTS = {"weapon":"武器","head":"頭","body":"体","arm":"腕","shield":"盾","cloak":"マント","accessory":"装飾品"}
ERAS = ["駆け出し","熟練冒険者","精鋭","英雄","伝説","神話"]
MOTIFS=["原初","創世","終焉","究極","神","英雄","伝説","星","世界","天","竜","月","風","影","光","炎","氷","雷","聖","古代","王","無限","不滅"]
def norm(s): return unicodedata.normalize("NFKC", s).casefold()
def dump(x): return json.dumps(x,ensure_ascii=False,indent=2)+"\n"
def esc(x): return html.escape(str(x),quote=True)
def assess(rows):
    names=[r["newName"] for r in rows]
    frequencies=collections.Counter(names)
    duplicate={k:v for k,v in frequencies.items() if v>1}
    similar=[]
    for i,a in enumerate(rows):
        for b in rows[i+1:]:
            x,y=norm(a["newName"]),norm(b["newName"])
            if min(len(x),len(y))<4 or abs(len(x)-len(y))>2:
                continue
            if not set(x)&set(y):continue
            r=difflib.SequenceMatcher(None,x,y,autojunk=False).ratio()
            # Detect likely confusion, not semantic identity. Shared series
            # labels (e.g. head/body/arm of a set) are review candidates only.
            if r>=.82:
                similar.append({"idA":a["id"],"nameA":a["newName"],"idB":b["id"],"nameB":b["newName"],"similarity":round(r,3),"sameSeries":a["series"]==b["series"],"sameCategory":a["category"]==b["category"],"sameStar":a["star"]==b["star"]})
    byCategory={}
    for c in CATS:
        group=[r for r in rows if r["category"]==c]
        byCategory[c]={"count":len(group),"noParticleOf":sum("の" not in r["newName"] for r in group),"particleOf":sum("の" in r["newName"] for r in group),"changed":sum(r["newName"]!=r["oldName"] for r in group)}
    return {"total":len(rows),"unique":len(set(map(norm,names))),"duplicates":duplicate,"changed":sum(r["newName"]!=r["oldName"] for r in rows),
      "lengthHistogram":dict(sorted(collections.Counter(map(len,names)).items())),
      "preferredLength":sum(4<=len(n)<=10 for n in names),"maximumLength":max(map(len,names)),
      "particleOf":sum("の" in n for n in names),
      "byCategory":byCategory,"byStar":{str(s):sum(r["star"]==s for r in rows) for s in range(1,13)},
      "repeatedModifiersBeforeOf":collections.Counter(n.split("の",1)[0] for n in names if "の" in n).most_common(35),
      "firstTwoCharacters":collections.Counter(n[:2] for n in names).most_common(35),
      "motifFrequency":{m:sum(m in n for n in names) for m in MOTIFS},
      "similarityMethod":"NFKC/casefold, SequenceMatcher character ratio >=0.82, min length 4, length difference <=2. Heuristic, not proof of semantic equivalence. Each flagged pair is reviewable.",
      "similarityCandidates":sorted(similar,key=lambda r:-r["similarity"]),
      "reviewCandidates":[{"id":r["id"],"name":r["newName"],"review":r["review"]} for r in rows if r["needsReview"]]}
def render(rows, audit):
    tabs=''.join(f'<option value="{esc(c)}">{esc(label)}</option>' for c,label in CATS.items())
    stars=''.join(f'<option value="{s}"{" selected" if s==1 else ""}>★{s}　{ERAS[(s-1)//2]}</option>' for s in range(1,13))
    groups=[]
    for s in range(1,13):
        cards=[]
        for r in [x for x in rows if x["star"]==s]:
            slot=r['hand'] or (SLOTS[r['slot']] if r['category']=='armor' else '')
            note=f'<details><summary>命名理由{"・確認候補あり" if r["needsReview"] else ""}</summary><p>{esc(r["reason"])}</p>'+ (f'<p class="review">{esc(r["review"])}</p>' if r["needsReview"] else '')+f'<code>{esc(r["id"])}</code></details>'
            cards.append(f'<article data-category="{esc(r["category"])}"><div class="tags"><span>{esc(CATS[r["category"]])}</span><span>{esc(SUBTYPES[r["subtype"]])}</span>{f"<span>{esc(slot)}</span>" if slot else ""}</div><span class="old" aria-label="旧名称">{esc(r["oldName"])}</span><h3>{esc(r["newName"])}</h3>{note}</article>')
        groups.append(f'<section data-star="{s}" aria-label="星{s}"><div class="sectionhead"><h2>★{s}</h2><span>{ERAS[(s-1)//2]}</span></div><div class="cards">{"".join(cards)}</div></section>')
    return f'''<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>English Quest 装備名の刷新・全844件</title>
<style>
:root {{color-scheme:light;--ink:#18332e;--muted:#556563;--paper:#fcfaf5;--gold:#ab8151;--rule:#e3d8c6;--teal:#193e37}}
*{{box-sizing:border-box}}body{{margin:0;background:#f2eee5;color:var(--ink);font-family:"Noto Sans JP","Yu Gothic",Meiryo,system-ui,sans-serif;line-height:1.55}}
header{{background:var(--teal);color:#fffce9;border-bottom:4px solid #c5a267;padding:2.1rem max(1rem,calc((100% - 1200px)/2)) 1.7rem}}
.eyebrow{{letter-spacing:.16em;font-size:.75rem;color:#e2c895;font-weight:700}}h1{{font-size:clamp(1.55rem,4vw,2.35rem);margin:.4rem 0}}header p{{margin:.2rem 0;max-width:60rem;color:#dfebe5}}
main{{max-width:1200px;margin:auto;padding:1.1rem 1rem 3rem}}.controls{{display:flex;flex-wrap:wrap;align-items:end;gap:1rem;background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:1rem;position:sticky;top:0;z-index:3;box-shadow:0 3px 10px #2f3f3220}}
label{{font-size:.83rem;font-weight:bold;display:grid;gap:.2rem}}select{{border:1px solid #bcb8a8;border-radius:6px;background:white;color:var(--ink);font:inherit;padding:.5rem;min-width:10rem;max-width:100%}}.count{{margin-left:auto;font-weight:700;color:#204c40}}.meta{{margin:1rem 0;font-size:.87rem;color:var(--muted)}}
.sectionhead{{display:flex;align-items:baseline;gap:1rem;border-bottom:2px solid var(--gold);margin:1.5rem 0 1rem}}h2{{font-size:1.35rem;margin:.25rem 0}}.sectionhead span{{color:var(--muted);font-weight:600}}
.cards{{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:.75rem}}article{{min-width:0;border:1px solid var(--rule);border-radius:10px;background:var(--paper);padding:1rem;box-shadow:0 1px 2px #332a1912}}
.tags{{display:flex;gap:.25rem;flex-wrap:wrap;margin-bottom:.65rem}}.tags span{{background:#e5ece5;color:#234a40;border-radius:4px;font-size:.75rem;padding:.12rem .38rem}}
.old{{font-size:.8rem;color:#73756e;overflow-wrap:anywhere;display:block}}.old::before{{content:"旧："}}h3{{font-size:1.17rem;margin:.15rem 0 .6rem;color:#183d32;overflow-wrap:anywhere;line-height:1.45}}details{{border-top:1px solid var(--rule);padding-top:.45rem;font-size:.82rem;color:var(--muted)}}summary{{cursor:pointer;font-weight:600}}details p{{margin:.5rem 0}}.review{{color:#854d0e;background:#faf0d1;border-radius:4px;padding:.4rem}}code{{font-size:.73rem;overflow-wrap:anywhere;color:#64756f}}[hidden]{{display:none!important}}footer{{margin-top:2rem;font-size:.8rem;color:var(--muted)}}
@media(max-width:480px){{header{{padding:1.5rem 1rem}}main{{padding:.7rem}}.controls{{position:static;gap:.6rem;padding:.75rem}}label{{flex:1;min-width:8rem}}select{{min-width:0;width:100%}}.count{{width:100%;margin:0}}article{{padding:.85rem}}}}
</style></head><body><header><div class="eyebrow">ENGLISH QUEST ／ EQUIPMENT COLLECTION</div><h1>装備名称刷新・全844銘柄</h1><p>駆け出しから神話まで。新旧の名前を並べ、世界観と装備の個性を確認できます。</p></header>
<main><div class="controls"><label>★帯<select id="star"><option value="all">すべての★</option>{stars}</select></label><label>装備カテゴリ<select id="category"><option value="all">すべてのカテゴリ</option>{tabs}</select></label><output id="count" class="count" aria-live="polite">844件</output></div>
<p class="meta">武器260、防具162、盾60、マント129、アクセサリー233。重複0件。品質+0〜+3で銘柄名は共通。装備性能・入手条件は変更していません。「命名理由」を開くと旧来の属性・効果に沿った意図と確認候補を表示します。</p>
{"".join(groups)}
<footer>基準：公開固定装備v1、承認済みA2性能資料（性能SHA {SHA256[:12]}）。名称のみの刷新。世界観からの着想は、新たな設定や入手先の断定ではありません。</footer></main>
<script>
const s=document.getElementById('star'), c=document.getElementById('category'), n=document.getElementById('count');
function apply(){{let count=0;for(const section of document.querySelectorAll('section[data-star]')){{let shown=0;for(const card of section.querySelectorAll('article')){{const show=(s.value==='all'||s.value===section.dataset.star)&&(c.value==='all'||c.value===card.dataset.category);card.hidden=!show;if(show){{shown++;count++;}}}}section.hidden=shown===0;}}n.value=count+' / 844件';}}
s.addEventListener('change',apply);c.addEventListener('change',apply);apply();
</script></body></html>'''
def main():
    p=argparse.ArgumentParser();p.add_argument("--check",action="store_true");args=p.parse_args()
    with zipfile.ZipFile(EVIDENCE) as z: raw=z.read("quality-a2-candidate.json")
    assert hashlib.sha256(raw).hexdigest()==SHA256
    old=[project(x) for x in json.loads(raw)["models"]]
    overlay=json.loads((TARGET/"names.json").read_text())
    new=apply_names(old,overlay)
    ledger=json.loads((OUT/"catalog.json").read_text())
    rows=ledger["models"]
    assert len(rows)==len({r["id"] for r in rows})==844
    oldBy={r["id"]:r for r in old};newBy={r["id"]:r for r in new}
    assert {r["id"] for r in rows}==set(oldBy)
    for r in rows:
        a,b=oldBy[r["id"]],newBy[r["id"]]
        assert a["name"]==r["oldName"] and b["name"]==r["newName"] and len(r["newName"])==r["length"],r["id"]
        assert all(r[k]==a[k] for k in ["category","subtype","slot","star","series","requiredLevel"]),r["id"]
        assert r["reason"],r["id"]
    for c,count in COUNTS.items():
        generated=json.loads((TARGET/f"{c}.json").read_text())["models"]
        assert len(generated)==count
        assert generated==[r for r in new if r["category"]==c]
    rows=sorted(rows,key=lambda r:(r["star"],list(CATS).index(r["category"]),r["subtype"],r["slot"],r["id"]))
    audit=assess(rows);assert audit["unique"]==844
    buf=io.StringIO(newline="")
    w=csv.writer(buf,lineterminator="\n")
    w.writerow(["★","カテゴリ","武具種","部位・手数","装備ID","旧名称","新名称","文字数","命名理由","確認事項"])
    for r in rows:w.writerow([r["star"],CATS[r["category"]],SUBTYPES[r["subtype"]],r["hand"] or SLOTS[r["slot"]],r["id"],r["oldName"],r["newName"],r["length"],r["reason"],r["review"] if r["needsReview"] else ""])
    outputs={"quality-audit.json":dump(audit),"comparison.csv":buf.getvalue(),"names-review.html":render(rows,audit)}
    for n,value in outputs.items():
        f=OUT/n
        if args.check: assert f.read_bytes()==value.encode(),f
        else:f.write_text(value,encoding="utf-8")
    print(f"Verified {audit['total']} names, {audit['unique']} unique, {audit['preferredLength']} within preferred 4–10 characters; {len(audit['similarityCandidates'])} near-name review pairs")
if __name__=="__main__":main()
