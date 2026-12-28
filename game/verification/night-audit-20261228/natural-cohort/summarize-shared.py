"""Summarize only independently started terminal shared-discovery cohorts.
Observed exposure includes caps; clear-only statistics explicitly exclude caps."""
import argparse
import csv
import json
import math
import statistics as st
from collections import defaultdict
from pathlib import Path

def wilson(x, n):
    z = 1.95996398454
    p = x/n
    d = 1+z*z/n
    center = (p+z*z/(2*n))/d
    spread = z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d
    return [max(0, center-spread), min(1, center+spread)]

def metric(rows, key):
    values = [float(row[key]) for row in rows if row[key] not in ('', 'None')]
    return {'n': len(values), 'median': st.median(values) if values else None,
            'min': min(values) if values else None, 'max': max(values) if values else None}

def summarize(path):
    groups = defaultdict(list)
    with open(path, newline='', encoding='utf-8') as source:
        for row in csv.DictReader(source):
            if row['policy'] not in ('shared-discovery', 'shared-discovery+final-objective') or row['status'] not in ('clear','battle-cap'):
                continue
            assert (row['status']=='clear') == (row['map20_clear']=='True'), row['series']
            groups[float(row['accuracy'])].append(row)
    result=[]
    keys=('battles','questions','actual_wipe_true','trips','end_level','end_gold','drawn_gear','banked_gear','learning_mastered_current','gross_party_ap','implied_ap_spent','end_party_ap','material_loot_enhancement_stones','dismantle_materials_enhancement_stones','material_spend_enhancement_stones','material_loot_jewels','material_spend_jewels','material_loot_imprint_stones','material_spend_imprint_stones','material_loot_equipment_stones','material_spend_equipment_stones','material_loot_star_luck','material_spend_star_luck','end_material_enhancement_stones','end_material_jewels','end_material_equipment_stones','end_material_imprint_stones','end_material_star_luck')
    for accuracy, rows in sorted(groups.items(),reverse=True):
        assert len({r['initial_seed'] for r in rows}) == len(rows), 'Dependent replay included'
        clear=[r for r in rows if r['map20_clear']=='True']
        caps=[r for r in rows if r['status']=='battle-cap']
        result.append({'accuracy':accuracy,'n_independent':len(rows),'map20_clear':len(clear),
                       'battle_censored':len(caps),'regional12':sum(int(r['boss_star'])>=12 for r in rows),
                       'observed_clear_fraction':len(clear)/len(rows),'wilson95_within_cap':wilson(len(clear),len(rows)),
                       'observed_exposure':{k:metric(rows,k) for k in keys},
                       'clear_only':{k:metric(clear,k) for k in keys},
                       'clear_only_answer_hours_at_30s':metric([{'h':float(r['questions'])/120} for r in clear],'h'),
                       'seed_labels':[r['initial_seed'] for r in rows],
                       'cap_series':[r['series'] for r in caps]})
    return {'scope':'Terminal independent shared-policy natural starts, not all variants. 100% cases use regional-then-final objective. Wilson intervals describe observed within-cap binary outcome only, not eventual completion or player population.', 'groups':result}

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('csv',type=Path); p.add_argument('output',type=Path); a=p.parse_args()
    result=summarize(a.csv)
    a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
