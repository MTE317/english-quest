import csv
import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "refresh-progress-ledger.py"
spec = importlib.util.spec_from_file_location("refresh_progress_ledger", SCRIPT)
ledger = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ledger)
SUMMARY = ledger.DESIGN / "refresh-progress" / "summary.json"


class RefreshProgressEvidenceTest(unittest.TestCase):
    def test_rebuild_preserves_exact_total_and_separates_evidence_states(self):
        pinned = json.loads(SUMMARY.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as temporary:
            out = Path(temporary)
            subprocess.run(["python3", str(SCRIPT), "--base", pinned["base"], "--out", str(out)], check=True)
            self.assertEqual(json.loads((out / "summary.json").read_text(encoding="utf-8")), pinned)
            with (out / "items.csv").open(encoding="utf-8") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(len(rows), sum(ledger.COUNTS.values()))
            groups = {(r["category"], r["id"]): r for r in rows}
            self.assertEqual(len(groups), len(rows))
            self.assertEqual(groups["affinity", "slime"]["fired"], "True")
            self.assertEqual(groups["normal", "slime"]["tested"], "False")
            self.assertEqual(groups["active", "V2-warrior-A01"]["implemented_complete"], "False")
            self.assertEqual(sum(r["fired"] == "True" for r in rows if r["job"] == "warrior"), 17)
            self.assertEqual(groups["active", "V2-white_mage-A09"]["fired"], "True")
            self.assertEqual(groups["active", "V2-white_mage-A09"]["published"], "False")

    def test_evidence_invariants(self):
        with self.assertRaises(ValueError):
            ledger.row("boss", "x", "実戦発動確認済み", fired=True)
        with self.assertRaises(ValueError):
            ledger.row("boss", "x", "本番反映済み", public=True)
        with self.assertRaises(ValueError):
            ledger.row("equipment", "x", "実装済み・テスト済み", test=True)
