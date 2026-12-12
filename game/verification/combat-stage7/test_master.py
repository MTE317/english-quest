"""Integration checks for joined review artifacts (no live imports)."""
import unittest
from collections import Counter
from master import ROOT, build_master

class MasterTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.master = build_master(ROOT)

    def test_generation_does_not_claim_activation(self):
        master = self.master
        self.assertIs(master["publicEnabled"], False)
        self.assertEqual(master["rules"]["capacity"]["ultimates"], 3)
        self.assertEqual(master["rules"]["ultimate"]["costEx"], 100)
        self.assertEqual(master["rules"]["ap"]["acquireB"], [10, 15, 25, 35, 60])
        self.assertTrue(all(v["effectCandidate"] for v in master["skills"]))
        self.assertEqual(master["skillCounts"]["ready"], 0)

    def test_jobs_and_joined_sources(self):
        m = self.master
        self.assertEqual(len(m["jobs"]), 50)
        diff = [sum(j["grades"][s] != old for s, old in j["runtimeGrades"].items())
                for j in m["jobs"].values()]
        self.assertEqual((sum(n != 0 for n in diff), sum(diff)), (28, 46))
        self.assertEqual(len(m["equipment"]), 758)
        self.assertEqual(len(m["affixFamilies"]), 56)
        self.assertEqual(sum(x["in507"] for x in m["effectIds"]), 181)
        self.assertEqual(Counter(v["kind"] for v in m["skills"]),
                         {"active": 461, "passive": 338, "ultimate": 50, "common": 1})
        self.assertTrue(all(len(sha) == 64 for sha in m["sourceSha256"].values()))

    def test_rebuilding_exact_inputs_is_deterministic(self):
        self.assertEqual(self.master, build_master(ROOT))
