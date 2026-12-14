"""Observed natural equips (precise) and sparse town ownership (upper bounds)."""
import collections
import csv
import gzip
import json
import pathlib
import statistics
import sys

def p(seq, fraction=.5):
    values = sorted(seq)
    if not values:
        return ''
    if fraction == .5:
        return statistics.median(values)
    from math import ceil
    return values[ceil(len(values)*fraction)-1]

def first_and_summary(root):
    results = collections.defaultdict(lambda: [[], [], [], 0, 0])
    qualities = ('common','uncommon','rare','epic','legendary','artifact','origin')
    for path in sorted(root.glob('eq12-A-*/*.json.gz')):
        source = json.load(gzip.open(path,'rt'))
        for profile, group in source['results'].items():
            for run in group['runs']:
                arrival = {}
                for fight in run['naturalAcceptance']['fights']:
                    arrival.setdefault(fight['star'],fight['battle'])
                steps = run['naturalAcceptance']['gearUpdates']
                for star,begin in arrival.items():
                    row = run['step12']['table'][str(star)]
                    for quality in qualities:
                        acc=results[profile,star,quality]
                        acc[3]+=row.get('drops',{}).get(quality,0)
                        acc[4]+=row.get('banked',{}).get(quality,0)
                        yes=[ev['battle']-begin+1 for ev in steps if ev['star']==star and ev['battle']>=begin and
                             ev['rarity']==quality and ev['type']=='equip' and not ev['starter']]
                        if yes:acc[0].append(min(yes))
                        acc[1].append(run['battles']-begin+1)
                        acc[2].append(row['wins'])
    return results

w=csv.writer(sys.stdout,lineterminator='\n')
w.writerow(('policy','star','rarity','reached_trials','enrollment_wins','rolled_items','banked_items',
            'series_with_equip','series_with_no_observed_equip','equip_from_arrival_battles_p50','equip_from_arrival_battles_p90',
            'observation_battles_from_arrival_p50'))
for k,(steps,elapsed,won,rolled,banked) in sorted(first_and_summary(pathlib.Path(sys.argv[1])).items()):
    w.writerow((*k,len(elapsed),sum(won),rolled,banked,len(steps),len(elapsed)-len(steps),p(steps),p(steps,.9),p(elapsed)))
