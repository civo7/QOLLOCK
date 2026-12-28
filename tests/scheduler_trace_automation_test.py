import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from summarize_scheduler_trace import decode, summarize


class SchedulerTraceTests(unittest.TestCase):
    def test_inclusive_parts_and_exclusive_game_clock(self):
        report = summarize(decode("""
[Panorama] [QLTrace] [1,false,["second/a","ql_game_time","part/b","feature"],2]
[Panorama] [QLRows] [1,0,[[1000,3000,0,1000,1,1000,2,1000,3,2000]]]
[Panorama] [QLRows] [1,1,[[1050,1000,3,1000]]]
"""))
        owners = {item["owner"]: item for item in report["owners"]}
        self.assertFalse(report["highRes"])
        self.assertEqual(report["total"], 4000)
        self.assertEqual(report["slow"], 1)
        self.assertEqual(owners["ql_game_time"]["total"], 0)
        self.assertEqual(owners["second/a"]["total"], 1000)
        self.assertEqual(owners["part/b"]["total"], 1000)
        self.assertEqual(owners["feature"], dict(owner="feature", calls=2, total=3000,
                                                 max=2000, slow=2000, over2ms=1))

    def test_rejects_missing_or_malformed_samples(self):
        header = '[QLTrace] [1,false,["a"],1]\n'
        row = '[QLRows] [1,0,[[1000,1000,0,1000]]]'
        for log in ["", header, row, header * 2, header + row + "\n" + row,
                    header + row.replace(",0,1000", ",-1,1000"),
                    header + row.replace(",0,1000", ",0")]:
            with self.subTest(log=log), self.assertRaises(ValueError):
                summarize(decode(log))
