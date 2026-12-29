#!/usr/bin/env python3
"""Project reviewed V3 job HP/MP anchors into a compact runtime table."""
import argparse, csv, hashlib, json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'docs/design/equipment-magic-stones-20261229/equipment-performance-v3/job-hpmp-anchors-600.csv'
TARGET = ROOT / 'data/fixed_equipment_hpmp_v1.json'
def generate():
    jobs = {}
    with SOURCE.open(encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            values = jobs.setdefault(r['job_id'], [])
            star = int(r['star'])
            assert star == len(values)+1 and int(r['lv']) == max(1,(star-1)*10)
            pair = [int(r['hp_add']), int(r['mp_add'])]
            assert min(pair) >= 0
            values.append(pair)
    assert len(jobs)==50 and all(len(v)==12 for v in jobs.values())
    return json.dumps({'schema':'fixed-equipment-hpmp-v1','source_sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'jobs':jobs},ensure_ascii=False, sort_keys=True, separators=(',',':'))+'\n'
if __name__ == '__main__':
    p=argparse.ArgumentParser(); p.add_argument('--check',action='store_true'); a=p.parse_args()
    expected=generate()
    if a.check:
        assert TARGET.read_text(encoding='utf-8')==expected
    else: TARGET.write_text(expected,encoding='utf-8')
    print('Verified 50 jobs x 12 HP/MP anchors')
