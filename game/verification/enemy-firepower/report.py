"""Summarize native paired measurements. Never fills missing trials with losses."""
from __future__ import annotations
import argparse
import csv
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path

def wilson(wins: int, n: int) -> tuple[float, float]:
    p, z = wins / n, 1.95996398454
    center = (p + z*z/(2*n))/(1+z*z/n)
    span = z * math.sqrt((p*(1-p)+z*z/(4*n))/n)/(1+z*z/n)
    return max(0, 100*(center-span)), min(100, 100*(center+span))

def median(rows, key):
    vals = [row[key] for row in rows if isinstance(row.get(key), (int, float))]
    return round(statistics.median(vals), 3) if vals else None

def read(paths):
    for path in paths:
        with open(path) as f:
            for line in f:
                yield json.loads(line)

def battle(rows):
    groups = defaultdict(list)
    keys = ['mode','star','site','role','stage','lv','gap','accuracy','policy','k','arm']
    for row in rows:
        if row.get('unobserved'):
            continue
        group = tuple(row.get(k, row.get('siteId') if k=='site' else row.get('classSource', row.get('enemyClass')) if k=='role' else None) for k in keys)
        groups[group].append(row)
    for group, trials in sorted(groups.items(), key=lambda pair: tuple(map(str,pair[0]))):
        n = len(trials)
        won = sum(x.get('outcome') in ('win','clear') for x in trials)
        lo, hi = wilson(won,n)
        cells = {k:median(trials,k) for k in (
            'rounds','questions','knockouts','openingKnockouts','hpSpent','mpSpent',
            'hpRemainingPct','mpRemainingPct','itemsUsed','guards','enemyActions','blocked'
        )}
        yield {**dict(zip(keys,group)), 'trials':n,'wins':won,'winPct':round(won*100/n,3),
               'ci95Low':round(lo,3),'ci95High':round(hi,3),
               'unresolved':sum(x.get('outcome')=='timeout' for x in trials),
               'zeroEnemyActWins':sum(x.get('outcome')=='win' and x.get('enemyActions')==0 for x in trials),
               'wipes':sum(x.get('outcome')=='wipe' for x in trials),
               'bossReached':sum(bool(x.get('bossReached')) for x in trials), **cells}

def armor(rows):
    pairs = defaultdict(dict)
    keys = ['star','site','role','lv','k','enemy','action','guard','seed','floor','enemyIndex']
    for row in rows:
        if row['gap'] not in (1,2):
            continue
        for hit in row['hits']:
            key = tuple(row.get(k) for k in keys) + (hit['slot'], hit['magic'])
            # Difference only when both runs resolve the same enemy opportunity,
            # actual action and target, cleaving each of STR and MAG channels.
            assert row['gap'] not in pairs[key], key
            pairs[key][row['gap']] = hit
    groups = defaultdict(list)
    for key, pair in pairs.items():
        groups[key[:-5]+(key[-1],)].append(pair)
    for key, entries in sorted(groups.items(), key=lambda pair: tuple(map(str,pair[0]))):
        same = [p for p in entries if len(p)==2]
        x = {gap:median([p[gap] for p in same], 'damagePct') for gap in (1,2)}
        yield {**dict(zip(keys[:-3]+['magic'],key)), 'pairs':len(same),
               'unmatched':len(entries)-len(same),
               'gap2DamagePctMedian':x[2], 'gap1DamagePctMedian':x[1],
               'gap2Ko':sum(p[2]['ko'] for p in same),'gap1Ko':sum(p[1]['ko'] for p in same),
               'gap2KoGap1Survived':sum(p[2]['ko'] and not p[1]['ko'] for p in same)}

def main():
    p = argparse.ArgumentParser()
    p.add_argument('mode',choices=['battle','armor'])
    p.add_argument('inputs',type=Path,nargs='+')
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    records = list((battle if a.mode=='battle' else armor)(read(a.inputs)))
    if not records:
        raise ValueError("No rows")
    with a.out.open('w',newline='') as f:
        out=csv.DictWriter(f,fieldnames=list(records[0]))
        out.writeheader()
        out.writerows(records)
if __name__ == '__main__':
    main()
