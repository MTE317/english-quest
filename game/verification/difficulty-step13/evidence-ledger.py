"""Produce an honest per-skill ledger from the native fixture report."""
import argparse
import csv
from collections import Counter
import json

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('native_json')
p.add_argument('ledger')
p.add_argument('--priority', action='store_true', help='Only six requested priority jobs, not the census')
p.add_argument('--focused-green', action='store_true', help='Set only after all five focused native test files pass')
args = p.parse_args()

PRIORITY = {'puppeteer','machinist','dark_knight','merchant','cook','archaeologist'}
FOCUSED = {
  'V2-puppeteer-P03':'matched physical puppet guard',
  'V2-puppeteer-P06':'matched low-HP ally rescue',
  'V2-machinist-P04':'matched automatic volley on round start',
  'V2-archaeologist-P03':'matched analyzed elemental weakness hit',
  'V2-archaeologist-P04':'matched incoming damage from analyzed enemy',
}
FIXED = {
  'V2-cook-A06':'integer duration display','V2-cook-P06':'integer duration display',
  'V2-dark_knight-P06':'voluntary HP payment and damage','V2-archaeologist-A01':'scan result log',
  'V2-archaeologist-A02':'scan result log','V2-archaeologist-A08':'actual resistance result log',
  'V2-dark_knight-P04':'HP threshold display','V2-dark_knight-P08':'fear condition display',
  'V2-merchant-P04':'MP threshold display',
}
with open(args.native_json, encoding='utf-8') as f:
    rows = json.load(f)
assert len({r['id'] for r in rows})==len(rows)
assert all(r['id'].startswith('V2-') and r['levels'][0]['level']==1 for r in rows)
if args.priority:
    assert len(rows)==95 and {r['job'] for r in rows}==PRIORITY
else:
    assert len(rows)==850 and len({r['job'] for r in rows})==50
    assert Counter(r['kind'] if r['kind'] in {'passive','ultimate'} else 'active' for r in rows)=={'active':461,'passive':339,'ultimate':50}

def form(r):
    first,last=r['levels'][0],r['levels'][-1]
    if any(x['result']=='needs-target-check' for x in r['levels']):
        # An unresolved invalid combination from the test setup is not a game defect.
        state='未検証：対象・条件を再確認'
    elif all(x['result']=='effect-observed' for x in r['levels']):
        state='検証済み：観測した発動または効果のみ'
    elif any(x['result']=='effect-observed' for x in r['levels']):
        state='一部確認：別のレベルは未検証'
    else:
        state='未検証：専用条件で効果未観測'
    if r['id'] in FOCUSED and args.focused_green:
        state='一部確認：専用Lv1テストで発動または効果を観測'
    if r['id'] in FIXED:
        state='問題あり：修正・回帰試験あり' if args.focused_green else '問題あり：回帰試験結果未指定'
    initial = next((x for x in r['levels'] if x['result']=='effect-observed'), first)
    effect=initial.get('effect') or {}
    return dict(id=r['id'],job=r['job'],name=r['name'],kind=r['kind'],priority=r['job'] in PRIORITY,
      status=state,focusedLv1=FOCUSED.get(r['id']) if args.focused_green else None,
      issue=FIXED.get(r['id']),Lv1=first['result'],maxLv=last['level'],maxLevelResult=last['result'],
      earlyBlock=first.get('reason') or (first.get('effect') or {}).get('blocked'),
      maxLevelBlock=last.get('reason') or (last.get('effect') or {}).get('blocked'),
      observedSeed=initial.get('seed'),targetKind=initial.get('targetKind'),
      netMpDelta=effect.get('mp'),netExDelta=effect.get('ex'),observedHitEvents=len(effect.get('events',[])),
      effectStateKeys=';'.join(effect.get('changed',[])),passiveMatchedTrigger=initial.get('triggerAction'),
      passiveMatchedStats=';'.join(initial.get('statKeys',[])),passiveEntryState=';'.join(initial.get('entryEvidence',[])),
      passiveMatchedAttack=initial.get('normalAttackEvidence'))
ledger=[form(r) for r in rows]
with open(args.ledger,'w',encoding='utf-8',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=ledger[0].keys(),lineterminator='\n')
    writer.writeheader()
    writer.writerows(ledger)
print(json.dumps(Counter(row['status'] for row in ledger),ensure_ascii=False))
