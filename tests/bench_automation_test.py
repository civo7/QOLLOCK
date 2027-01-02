import json
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BENCH = ROOT / "tools" / "bench"
if str(BENCH) not in sys.path:
    sys.path.insert(0, str(BENCH))
import vpk_audit  # noqa: E402


def make_synthetic_vpk(path: Path, entries: list[str]) -> None:
    """Build a minimal valid VPK v2 directory file containing the given POSIX paths."""
    grouped: dict[str, dict[str, list[str]]] = {}
    for rel in entries:
        parts = rel.rsplit("/", 1)
        folder = parts[0] if len(parts) == 2 else " "
        name = parts[-1]
        stem, ext = name.rsplit(".", 1)
        grouped.setdefault(ext, {}).setdefault(folder, []).append(stem)

    tree = bytearray()
    for ext, folders in grouped.items():
        tree.extend(ext.encode("utf-8") + b"\x00")
        for folder, stems in folders.items():
            tree.extend(folder.encode("utf-8") + b"\x00")
            for stem in stems:
                tree.extend(stem.encode("utf-8") + b"\x00")
                tree.extend(struct.pack("<IHHIIH", 0, 0, 0x7FFF, 0, 0, 0xFFFF))
            tree.append(0)
        tree.append(0)
    tree.append(0)

    header = struct.pack("<III", vpk_audit.VPK_MAGIC, 2, len(tree)) + (b"\x00" * 16)
    path.write_bytes(header + bytes(tree))


class BenchToolingAutomationTest(unittest.TestCase):
    def test_replay_bench_list_and_budget_schema(self):
        proc = subprocess.run(
            [sys.executable, str(BENCH / "replay_bench.py"), "list"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("USER_FULL", proc.stdout)
        self.assertIn("T0_DEFAULTS", proc.stdout)
        self.assertIn("@core", proc.stdout)
        budget = json.loads((BENCH / "budget.json").read_text(encoding="utf-8"))
        self.assertIn("sha256", budget["replay"])
        self.assertEqual(len(budget["replay"]["sha256"]), 64)

    def test_prepare_bench_stages_working_tree_and_all_profiles(self):
        with tempfile.TemporaryDirectory() as tmp:
            stage_dir = Path(tmp) / "bench_stage"
            proc = subprocess.run(
                [sys.executable, str(BENCH / "prepare_bench.py"), "--working-tree", "--out", str(stage_dir)],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("Staged QOLLOCK bench build", proc.stdout)
            build = json.loads((stage_dir / "build.json").read_text(encoding="utf-8"))
            self.assertEqual(len(build["build"]), 16)
            self.assertTrue(build["workingTree"])
            self.assertIn("USER_FULL", build["profiles"])
            self.assertIn("T0_DEFAULTS", build["profiles"])
            app_js = (stage_dir / "panorama/scripts/core/ql_app.js").read_text(encoding="utf-8")
            self.assertIn(f'const _qlBenchStamp = "{build["build"]}";', app_js)
            self.assertIn('$.Msg("[QLBench] ready " + _qlBenchStamp);', app_js)
            self.assertIn("_syncPublishedConfig(curHud)", app_js)
            transport = (stage_dir / "panorama/scripts/core/ql_storage_transport.js").read_text(encoding="utf-8")
            self.assertIn('PanoramaLab/Perf/', transport)

    def test_evaluate_cjs_accepts_custom_replay_when_opted_in(self):
        budget = json.loads((BENCH / "budget.json").read_text(encoding="utf-8"))
        vprof = {
            "frames": 1800,
            "seconds": 18,
            "vprof_fps": 100.0,
            "vprof_p1": 75.0,
            "PanoramaUI": {"avg": 0.40, "p99": 0.90},
            "Javascript": {"avg": 0.02, "p99": 0.08, "max1s_p95": 0.12},
        }
        runs = []
        for label in ("BASE_GAME", "T0_DEFAULTS", "USER_FULL"):
            for idx in (1, 2):
                runs.append({
                    "label": label,
                    "build": None if label == "BASE_GAME" else "abcdef1234567890",
                    "run_idx": idx,
                    "demo": "replays/custom_match",
                    "tick": 12000,
                    "measureSec": 18,
                    "profile": None if label == "BASE_GAME" else budget["profiles"][label],
                    "hero_slot": 4,
                    "vprof": {**vprof, "Javascript": {"avg": 0.005, "p99": 0.02, "max1s_p95": 0.05}}
                    if label == "T0_DEFAULTS" else vprof,
                })
        with tempfile.TemporaryDirectory() as tmp:
            manifest = Path(tmp) / "manifest.json"
            manifest.write_text(json.dumps(runs), encoding="utf-8")
            strict = subprocess.run(
                ["node", str(BENCH / "evaluate.cjs"), str(manifest)],
                cwd=ROOT,
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(strict.returncode, 0)
            self.assertIn("unverified replay target", strict.stdout)
            custom = subprocess.run(
                ["node", str(BENCH / "evaluate.cjs"), str(manifest), "--allow-custom-replay"],
                cwd=ROOT,
                capture_output=True,
                text=True,
            )
            self.assertEqual(custom.returncode, 0, custom.stdout + custom.stderr)
            self.assertIn("**PASS**", custom.stdout)

    def test_vpk_audit_blocks_extra_panorama_mods_and_allows_non_panorama_skins(self):
        with tempfile.TemporaryDirectory() as tmp:
            addons = Path(tmp)
            make_synthetic_vpk(addons / "pak01_dir.vpk", ["materials/crate.vtex_c", "sounds/foo.vsnd_c"])
            # Non-panorama VPKs are allowed in BASE_GAME
            vpk_audit.assert_clean_panorama_addons(addons, "BASE_GAME")
            # Missing QOLLOCK fails MODDED
            with self.assertRaisesRegex(RuntimeError, "No QOLLOCK Panorama VPK"):
                vpk_audit.assert_clean_panorama_addons(addons, "MODDED")

            # Add QOLLOCK VPK -> MODDED passes, BASE_GAME fails
            make_synthetic_vpk(
                addons / "pak02_dir.vpk",
                ["panorama/layout/hud.vxml_c", "panorama/scripts/core/ql_app.vjs_c"],
            )
            vpk_audit.assert_clean_panorama_addons(addons, "MODDED")
            with self.assertRaisesRegex(RuntimeError, "BASE_GAME requires zero Panorama mods"):
                vpk_audit.assert_clean_panorama_addons(addons, "BASE_GAME")

            # Add a second unrelated Panorama mod -> MODDED fails naming the offending VPK
            make_synthetic_vpk(addons / "pak03_dir.vpk", ["panorama/styles/other_hud.vcss_c"])
            with self.assertRaisesRegex(RuntimeError, "pak03_dir.vpk.*OTHER PANORAMA MOD"):
                vpk_audit.assert_clean_panorama_addons(addons, "MODDED")


if __name__ == "__main__":
    unittest.main()
