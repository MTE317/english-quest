"""Join per-condition observations without treating unobserved cases as failures."""
from collections import Counter
import csv
from pathlib import Path
import sys

directory = Path(__file__).parent

def rows(name):
    with (directory / name).open(encoding='utf-8', newline='') as file:
        return list(csv.DictReader(file))

baseline = rows('skill-evidence.csv')
supplemental = {(r['id'], r['level']): r for r in rows('supplemental-evidence.csv')}
fixes = {r['id']: r for r in rows('verified-fixes.csv')}
max_regression = {
    'V2-berserker-P03': 'game/tests/berserker-voluntary-passives.test.js',
    **dict.fromkeys(('V2-puppeteer-P03','V2-machinist-P04','V2-archaeologist-P03','V2-archaeologist-P04'),
                    'game/tests/priority-passive-triggers.test.js'),
}
assert len({r['id'] for r in baseline}) == len(baseline) == 850
assert len({r['job'] for r in baseline}) == 50
out = csv.writer(sys.stdout, lineterminator='\n')
out.writerow(('id','job','name','kind','Lv1_observed','max_level','max_observed',
              'Lv1_evidence','max_evidence','issue_status','qualification'))
totals = Counter()
for r in baseline:
    id = r['id']
    def evidence(level, column):
        if r[column] == 'effect-observed':
            return r['passiveMatchedTrigger'] or '一般試験：個別の実行動または能力差'
        s = supplemental.get((id, level), {})
        if s.get('matched_result') == 'effect-observed':
            return s['matched_trigger']
        if level == '1' and id == 'V2-black_mage-P10':
            return 'game/tests/common-retirement.test.js'
        if level == '1' and r['focusedLv1']:
            return '重点職の専用回帰'
        if level == '1' and id in fixes:
            return fixes[id]['test']
        return ''
    first = evidence('1', 'Lv1')
    maximum = first if r['maxLv'] == '1' else evidence(r['maxLv'], 'maxLevelResult')
    maximum = maximum or max_regression.get(id, "")
    totals[(r['kind'] == 'passive', 'Lv1')] += bool(first)
    totals[(r['kind'] == 'passive', 'max')] += bool(maximum)
    issue = fixes.get(id, {}).get('before') or r['issue']
    qualification = {
        'V2-onmyoji-P03': '召喚士技能を正規習得して継承した試験。自職の使いどころは別査定',
        'V2-beastmaster-P07': '覇王の鞭対応範囲技を正規習得して継承した試験',
        'V2-sword_saint-P06': '剣闘士の二刀流解放を継承して両手の実際のダメージを比較',
    }.get(id, '')
    out.writerow((id,r['job'],r['name'],r['kind'],'検証済み' if first else '未検証',r['maxLv'],
                  '検証済み' if maximum else '未検証',first,maximum,
                  f'問題あり・修正済み: {issue}' if issue else '',qualification))
assert totals[True, 'Lv1'] == totals[True, 'max'] == 339, totals
assert totals[False, 'Lv1'] == totals[False, 'max'] == 511, totals
print(dict(totals), file=sys.stderr)
