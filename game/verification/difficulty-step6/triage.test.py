from importlib.machinery import SourceFileLoader
from pathlib import Path
import os
import tempfile
import unittest

triage=SourceFileLoader('triage',str(Path(__file__).with_name('triage.py'))).load_module()

def battle(**kw):
    return {'role':'midboss','stage':'S2','flags':'[]','n':'216','omitted':'0',
            'deltaPp':'','roundsMedian':'5','roundsMedianOnWins':'5','initialDamageHighRate':'0',
            'initialDamagePctObserved':'216', **kw}

class Rules(unittest.TestCase):
    def test_directionality(self):
        self.assertEqual(triage.classify_battle(battle(flags='["too_weak"]')),{'weak_midboss':'screened'})
        self.assertEqual(triage.classify_battle(battle(flags='["too_strong"]')),{'strong_enemy':'screened'})
        self.assertEqual(triage.classify_battle(battle(n='12',flags='["large_gap_unconfirmed"]',deltaPp='-34')),{'strong_enemy':'exploratory'})
        self.assertEqual(triage.classify_battle(battle(n='0',flags='["too_strong"]')),{})

    def test_only_s2_s3_tempos_are_reference(self):
        self.assertEqual(triage.classify_battle(battle(roundsMedian='10')),{'slow_fight':'descriptive'})
        self.assertEqual(triage.classify_battle(battle(roundsMedian='4',roundsMedianOnWins='9')),{'slow_fight':'descriptive'})
        self.assertEqual(triage.classify_battle(battle(stage='S0',roundsMedian='10')),{})
        self.assertEqual(triage.classify_battle(battle(roundsMedian='2')),{'fast_watch':'descriptive'})

    def test_opening_observation_strength(self):
        self.assertEqual(triage.classify_battle(battle(initialDamageHighRate='.4')),{'opening_damage':'descriptive'})
        self.assertEqual(triage.classify_battle(battle(initialDamageHighRate='.4',initialDamagePctObserved='24')),{'opening_damage':'exploratory'})

    def test_route_attrition_and_approach_keep_two_axes(self):
        r={'n':'24','wipeRate':'.4','rate':'.5','siteReachRate':'.8'}
        self.assertEqual(triage.classify_site(r),{'route_attrition':'descriptive'})
        self.assertEqual(triage.classify_site({**r,'siteReachRate':'.5'}),{'route_attrition':'descriptive','route_approach_loss':'descriptive'})
        self.assertEqual(triage.classify_site({**r,'n':'0'}),{})

    def test_core_does_not_mix_sensitivity_or_duplicate_cohorts(self):
        r={'accuracy':'80','diary':'false','profile':'standard','sampleSource':'core:natural-town'}
        self.assertTrue(triage.pick(r))
        for other in ({'accuracy':'100'},{'diary':'true'},{'sampleSource':'accuracy:natural-town'}):
            self.assertFalse(triage.pick({**r,**other}))

    @unittest.skipUnless(os.environ.get('STEP5_TEST_ARTIFACT'),'Set immutable STEP5 artifact directory')
    def test_reference_artifact_contract(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)
            r=triage.materialize(Path(os.environ['STEP5_TEST_ARTIFACT']),out)
            self.assertEqual((r['sites'],r['siteRows'],r['formations'],r['expeditions'],r['compositions']),(45,1125,3057,225,53))
            cells=list(triage.read(out/'triage-cells.csv'))
            self.assertEqual(sum(a['coverage']=='measured' and bool(a['n']) for a in cells),620)
            self.assertTrue(all(not a['n'] for a in cells if a['coverage']!='measured'))
            ex=list(triage.read(out/'triage-expeditions.csv'))
            self.assertTrue(all(x['targetedBountyCapture']=='not_measured' for x in ex))
            self.assertTrue(all(not x['roundsP90'] for x in ex))

if __name__=='__main__': unittest.main()
