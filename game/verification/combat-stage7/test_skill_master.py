"""Deterministic Stage 7 skill-master contract checks (stdlib unittest)."""
import unittest
from collections import Counter

from skill_master import build_skill_master


class TestSkillMaster(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ledger = build_skill_master()
        cls.by_id = {s['designId']:s for s in cls.ledger['skills']}

    def test_inventory_and_compatibility(self):
        self.assertEqual(len(self.by_id), 849)
        self.assertEqual(self.ledger['skillCounts']['byKind'],
                         {'active':461, 'passive':338, 'ultimate':50})
        self.assertEqual(len({s['jobId'] for s in self.by_id.values()}), 50)
        self.assertEqual(self.ledger['skillCounts']['provisionalRuntimeId'], 697)
        self.assertEqual(self.ledger['skillCounts']['unresolvedRuntimeId'], 152)
        self.assertEqual(len(self.ledger['skillCounts']['unlinkedRuntimeIds']), 66)
        for s in self.by_id.values():
            self.assertFalse(s['activation']['ready'])
            self.assertFalse(s['legacyEvidence']['safeForMigration'])
        # The ordinal A06 is a different live skill, not a compatible alias.
        self.assertEqual(self.by_id['V2-warrior-A06']['legacyEvidence']['runtimeId'], 'warrior_A08')
        for s in self.by_id.values():
            if s['legacyEvidence']['mapping'] == 'id_renamed_unconfirmed':
                self.assertIsNone(s['legacyEvidence']['runtimeId'])

    def test_b_price_and_prerequisite_graph(self):
        self.assertEqual(self.ledger['skillCounts']['totalApB'], 75925)
        self.assertEqual(self.ledger['skillCounts']['proposedPrerequisites'], 20)
        for s in self.by_id.values():
            self.assertEqual([level['level'] for level in s['levels']], list(range(1, s['levelMax']+1)))
            self.assertEqual(sum(level['ap'] for level in s['levels']), s['ap']['total'])
            for d in s['ap']['prerequisites']:
                self.assertIn(d['id'], self.by_id)
                self.assertEqual(s['jobId'], self.by_id[d['id']]['jobId'])

    def test_large_overlay_conflicts_are_not_silently_reverted(self):
        self.assertEqual(self.by_id['V2-warrior-A02']['capacity'], 3)
        supply = self.by_id['V2-merchant-A07']
        self.assertEqual(supply['baseMp'], 16)
        self.assertIn('12%', supply['levels'][-1]['effectText'])
        magic = self.by_id['V2-demon_lord-P06']
        self.assertEqual(magic['capacity'], 4)
        self.assertIn('+30%', magic['effectCandidate']['tradeoff'])
        self.assertEqual(magic['levels'][-1]['effectText'], '攻撃魔法+40%')
        actives = Counter(s['capacity'] for s in self.by_id.values() if s['kind'] == 'active')
        self.assertEqual(actives, {1:17, 2:329, 3:103, 4:12})

    def test_ultimate_not_regular_capacity_or_investment(self):
        for s in self.by_id.values():
            if s['kind'] == 'ultimate':
                self.assertIsNone(s['capacity'])
                self.assertEqual((s['effectCandidate']['ex'], s['baseMp'], s['levelMax'], s['ap']['total']),
                                 (100, 0, 1, 60))
                self.assertIsNone(s['levels'][0]['multiplier'])
            if s['kind'] == 'ultimate':
                self.assertFalse(s['ap']['countsForUltimate'])
                self.assertFalse(s['ap']['countsForMastery'])
        self.assertNotIn('V2-common-P01', self.by_id)
        self.assertEqual(self.ledger['retiredSkillIds'], ['V2-common-P01'])
        self.assertNotIn('common_mana_afterglow', self.ledger['skillCounts']['unlinkedRuntimeIds'])


if __name__ == '__main__':
    unittest.main()
