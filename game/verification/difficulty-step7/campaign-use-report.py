"""Aggregate paid procurement and observed item use across raw paired STEP7 shards."""
import argparse
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path)
parser.add_argument('output', type=Path)
parser.add_argument('refs', help='Comma-separated exact public/runtime or historical review commits')
args = parser.parse_args()
refs = set(args.refs.split(','))
assert all(re.fullmatch(r'[a-f0-9]{40}', x) for x in refs)
basis = ['arm', 'mode', 'policy', 'rate', 'composition', 'target']
item_columns = ['paidBatches', 'paidUnits', 'gold', 'engineResolved', 'correct', 'inventoryTracked', 'inventoryKept',
                'buffDebuffCoveredTargets', 'hpRemoved', 'combatConsumed', 'fieldConsumed', 'wardsAtBoss', 'matchedStatusCast']
items = defaultdict(Counter)
materials = defaultdict(Counter)
goals = defaultdict(Counter)
spend = []
seen = set()
focus_sites = ('map3_ocean_palace', 'map5_sealed_corridor', 'map5_abandoned_foundry',
               'map5_central_elevator', 'map5_ancient_city_heart', 'map5_sector_zero')
for path in sorted(args.directory.glob('*.json')):
    data = json.loads(path.read_text())
    assert data['commit'] in refs, (path, 'unexpected commit')
    for policy, report in data['results'].items():
        for run in report['runs']:
            ledger = run['step7']
            native = run['naturalAcceptance']
            cohort = (ledger['arm'], ledger.get('mode', 'all'), policy, report['rate'],
                      native['composition'], data['economyStep4'].get('optional') or 'main')
            unique = cohort + (run['seedIndex'], data['limit'])
            assert unique not in seen, ('duplicate', path, unique)
            seen.add(unique)

            def item_rows(record, site, label='id'):
                scopes = ('all', site) if site in focus_sites else ('all',)
                for scope in scopes:
                    yield items[cohort + (scope, record[label])]

            for row in ledger['spend']:
                for totals in item_rows(row, row['goal']):
                    totals['paidBatches'] += 1
                    totals['paidUnits'] += row['produced']
                    totals['gold'] += row['cost']
                for material, qty in row['materials'].items():
                    for scope in ('all', 'star_' + str(row['star']), row['goal']):
                        materials[cohort + (scope, material)]['spentOnExtraAlchemy'] += qty
            for row in ledger['actions']:
                for totals in item_rows(row, row['site']):
                    totals['engineResolved'] += 1
                    totals['correct'] += row['correct']
                    totals['inventoryTracked'] += 'preserved' in row
                    totals['inventoryKept'] += row.get('preserved', False)
                    totals['combatConsumed'] += 'preserved' in row and not row['preserved']
                    totals['buffDebuffCoveredTargets'] += sum(v != 0 for v in row['values'])
                    totals['hpRemoved'] += row['hpRemoved']
            gold_by_kind = Counter()
            steps_by_kind = Counter()
            for event in run['economyStep4']['events']:
                if event['kind'] in ('buyItems','step7Buy','enhance','enchant','reroll','step7Brew'):
                    charge = -min(0,event.get('gold', 0))
                    gold_by_kind[event['kind']] += charge
                    steps_by_kind[event['kind']] += bool(charge)
                if event['kind'] in ('battleRewards', 'dismantle', 'develop', 'wipe', 'step7Brew', 'step7Buy'):
                    for material, diff in event.get('materials', {}).items():
                        for scope in ('all', 'star_' + str(event.get('star') or 0), event.get('site')):
                            materials[cohort + (scope or 'town', material)][event['kind']] += diff
                if event['kind'] not in ('useItem', 'step7Field', 'step7Incense', 'step6Retreat'):
                    continue
                for item, diff in event['items'].items():
                    if diff < 0:
                        for totals in item_rows({'id': item}, event.get('site')):
                            totals['fieldConsumed'] -= diff
            for row in ledger.get('wardEncounters', []):
                for ward in row['wards'].values():
                    for totals in item_rows(ward, row['site']):
                        totals['wardsAtBoss'] += 1
            for row in ledger.get('wardExposures', []):
                if row['ward'] and row['match']:
                    for totals in item_rows(row, row['site'], 'ward'):
                        totals['matchedStatusCast'] += 1
            spend.append(cohort + (run['seedIndex'], data['commit'], run['final']['gold'],
                *[gold_by_kind[k] for k in ('buyItems','step7Buy','enhance','enchant','reroll','step7Brew')],
                *[steps_by_kind[k] for k in ('enhance','enchant','reroll')]))
            for site in focus_sites:
                trials = [f for f in native['fights'] if f['site'] == site]
                if not trials:
                    continue
                count = goals[cohort + (site,)]
                count['attemptingSeries'] += 1
                count['encounters'] += len(trials)
                count['combatKO'] += sum(before[0] > 0 >= after[0] for f in trials
                                         for before, after in zip(f['before'],f['after']))
                count['hpAtEntry'] += sum(sum(x[0] for x in f['before']) for f in trials)
                count['mpAtEntry'] += sum(sum(x[1] for x in f['before']) for f in trials)
                count['hpCapacityAtEntry'] += sum(sum(x[2] for x in f['before']) for f in trials)
                count['mpCapacityAtEntry'] += sum(sum(x[3] for x in f['before']) for f in trials)
                trips = {x['trip'] for x in trials}
                count['trips'] += len(trips)
                count['tripsCleared'] += len({x['trip'] for x in native['clears'] if x['site'] == site})
                count['countedWards'] += len([r for r in ledger.get('wardEncounters', []) if r['site'] == site])
assert seen, 'no campaign shards'

def write(path, key_columns, values, cols):
    with path.open('w', newline='') as f:
        writer = csv.writer(f)
        writer.writerow([*key_columns, *cols])
        for key, val in sorted(values.items()):
            writer.writerow([*key, *(val[n] for n in cols)])

args.output.mkdir(parents=True, exist_ok=True)
write(args.output / 'campaign-item-use.csv', [*basis, 'site', 'item'], items, item_columns)
goal_cols = ['attemptingSeries', 'encounters', 'combatKO', 'hpAtEntry', 'mpAtEntry', 'hpCapacityAtEntry',
             'mpCapacityAtEntry', 'trips', 'tripsCleared', 'countedWards']
write(args.output / 'campaign-focal-consumption.csv', [*basis, 'site'], goals, goal_cols)
print(f'{len(seen)} campaigns; {len(items)} item rows; {len(goals)} focal cohort rows')

write(args.output / 'campaign-material-use.csv', [*basis, 'site', 'material'], materials,
      ['spentOnExtraAlchemy', 'battleRewards', 'dismantle', 'develop', 'wipe', 'step7Brew', 'step7Buy'])

# Extra shop spend is not regular stock replenishment; report both on every arm.
with (args.output / 'campaign-gold-use.csv').open('w', newline='') as f:
    writer = csv.writer(f)
    writer.writerow([*basis, 'seed', 'commit', 'finalGold', 'routineShopGold', 'extraShopGold',
                     'enhanceGold', 'enchantGold', 'rerollGold', 'extraAlchemyGold',
                     'enhancePaidActions', 'enchantPaidActions', 'rerollPaidActions'])
    writer.writerows(sorted(spend))
