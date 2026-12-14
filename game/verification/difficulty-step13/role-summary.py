"""Summarize the 16 seed/kit/skill-scope artifacts from the native role workflow."""
import csv
import json
import pathlib
import sys

def main(root):
    runs = {}
    for path in sorted(root.glob('*/role.json')):
        run = json.loads(path.read_text())
        for row in run['fixture']:
            key = (row['case'], run['kit'], run['inheritance'], run['seedBase'], row['job'])
            assert key not in runs
            runs[key] = (run, row)
    assert len(runs) == 2 * 2 * 2 * 2 * 6, f'{len(runs)} rows, expected 96'
    out = csv.writer(sys.stdout, lineterminator='\n')
    metrics = ('win','unfinished','q','rounds','roleDamage','roleHealing','damageTaken','roleMp','roleControls','enemyActions','enemyLeft','alive','rejected')
    out.writerow(('case','kit','inheritance','seed','job','comparison_job','trials',*metrics,
                  *(f'comparison_{k}' for k in metrics),'gained_wins','lost_wins'))
    for key, (run, row) in sorted(runs.items()):
        assert run['seeds'] == 6 and run['accuracy'] == 0.8
        out.writerow((*key,row['ref'],run['seeds'],*(row[k] for k in metrics),
                      *(row['comparison'][k] for k in metrics),row['paired']['gainedWins'],row['paired']['lostWins']))

if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]))
