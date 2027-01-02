#!/usr/bin/env python3
"""Stage a diagnostic QOLLOCK copy supporting all profiles in tools/bench/budget.json."""

import argparse
import hashlib
import io
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BUDGET = Path(__file__).resolve().parent / "budget.json"
CORE = Path("panorama/scripts/core")

DECODE_ALL = r"""
const { sandbox } = require("./tests/clean/_harness.js").bootSettings();
const raw = require("node:fs").readFileSync(0, "utf8");
const profiles = JSON.parse(raw);
const defaults = sandbox.global.QOL.buildDefaultConfig();
const out = {};
for (const [label, spec] of Object.entries(profiles)) {
    if (typeof spec === "string") {
        const res = sandbox.global.TryApplyImportStringWithDiagnostics(spec);
        if (!res.ok) throw Error(`Incompatible share code for profile ${label}`);
        out[label] = res.candidateConfig;
    } else if (spec && typeof spec === "object" && !Array.isArray(spec)) {
        out[label] = { ...defaults, ...spec };
    } else {
        throw Error(`Unsupported profile spec for ${label}`);
    }
}
process.stdout.write(JSON.stringify(out));
"""

BENCH_INJECT = r"""
        const _qlBenchStamp = "@BUILD@";
        const _qlBenchProfiles = @PROFILES@;
        const _qlBenchLabels = Object.keys(_qlBenchProfiles);
        let _qlBenchIndex = -1;
        let _qlBenchApplied = null;
        let _qlBenchRev = 100;

        $.RegisterKeyBind("", "key_l", () => {
            if (!_qlBenchLabels.length) return;
            _qlBenchIndex = (_qlBenchIndex + 1) % _qlBenchLabels.length;
            $.Msg("[QLBench] selected " + _qlBenchStamp + " " + _qlBenchLabels[_qlBenchIndex]);
        });

        $.RegisterKeyBind("", "key_m", () => {
            const label = _qlBenchIndex >= 0 ? _qlBenchLabels[_qlBenchIndex] : _qlBenchLabels[0];
            const expected = _qlBenchProfiles[label];
            if (!expected) {
                $.Msg("[QLBench] empty " + _qlBenchStamp);
                return;
            }
            const curHud = _findHud() || hud;
            if (_qlBenchApplied !== label && curHud && typeof curHud.SetAttributeString === "function") {
                curHud.SetAttributeString(_CONFIG_ATTRIBUTE, JSON.stringify({
                    schema: QOL.schemaSemver || QOL.SCHEMA_SEMVER || QOL_SCHEMA_SEMVER,
                    data: expected
                }));
                curHud.SetAttributeString(_REV_ATTRIBUTE, String(++_qlBenchRev));
                _syncPublishedConfig(curHud);
                _qlBenchApplied = label;
            }
            const cfg = ConfigStore.view();
            const core = PanelHelpers.findChildByClass(curHud, "HudCore");
            const active = FeatureRegistry.getEnabledIds();
            const errors = FeatureRegistry.getErrorCounts();
            const bad = Object.keys(errors).filter(id => errors[id]);
            const diff = Object.keys(expected).filter(k => {
                if (typeof expected[k] === "number") return Number(cfg[k]) !== expected[k];
                return cfg[k] !== expected[k];
            });
            const valid = Boolean(core && core.FindChild("TopBar") && core.FindChild("gameplay_hud") &&
                !bad.length && diff.length === 0);
            $.Msg("[QLProfile] " + JSON.stringify([label, active.length, diff.slice(0, 8), bad]));
            $.Msg("[QLBench] " + (valid ? "active " : "blocked ") + _qlBenchStamp + " " + label);
        });
        $.Msg("[QLBench] ready " + _qlBenchStamp);
"""


def replace(source: str, old: str, new: str, count: int = 1) -> str:
    if source.count(old) != count:
        raise ValueError(f"Source anchor changed around {old!r} (expected {count}, got {source.count(old)}).")
    return source.replace(old, new)


def stage(budget_path: Path, out: Path, ref: str | None, working_tree: bool, extra_probe: str = "") -> dict:
    budget = json.loads(budget_path.read_text(encoding="utf-8-sig"))
    profiles_json = subprocess.check_output(
        ["node", "-e", DECODE_ALL],
        cwd=ROOT,
        input=json.dumps(budget["profiles"]).encode("utf-8"),
    )

    if out.exists():
        raise FileExistsError(f"Output directory already exists: {out}")

    if working_tree:
        revision = "working-tree"
        out.mkdir(parents=True)
        for folder in ("panorama", "sounds", "soundevents"):
            src = ROOT / folder
            if src.is_dir():
                shutil.copytree(src, out / folder)
        app_path = out / CORE / "ql_app.js"
        transport_path = out / CORE / "ql_storage_transport.js"
        app_src = app_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
        transport_src = transport_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
        digest_input = app_src.encode("utf-8") + profiles_json + extra_probe.encode("utf-8")
    else:
        target_ref = ref or "HEAD"
        revision = subprocess.check_output(
            ["git", "rev-parse", "--verify", "--end-of-options", target_ref + "^{commit}"],
            cwd=ROOT,
            text=True,
        ).strip()
        archive = subprocess.check_output(
            ["git", "archive", "--format=zip", revision, "panorama", "sounds", "soundevents"],
            cwd=ROOT,
        )
        out.mkdir(parents=True)
        with zipfile.ZipFile(io.BytesIO(archive)) as zf:
            zf.extractall(out)
        app_path = out / CORE / "ql_app.js"
        transport_path = out / CORE / "ql_storage_transport.js"
        app_src = app_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
        transport_src = transport_path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
        digest_input = revision.encode("utf-8") + profiles_json + extra_probe.encode("utf-8")

    stamp = hashlib.sha256(digest_input + Path(__file__).read_bytes()).hexdigest()[:16]

    key_expr = "_utf8ToBase64(String(key))"
    transport_patched = replace(transport_src, key_expr, '_utf8ToBase64("PanoramaLab/Perf/" + String(key))', 3)

    inject = (
        BENCH_INJECT
        .replace("@BUILD@", stamp)
        .replace("@PROFILES@", profiles_json.decode("utf-8"))
        + extra_probe.replace("@BUILD@", stamp)
    )
    ready_anchor = "        _startPresentationRefresh(hud);"
    app_patched = replace(app_src, ready_anchor, ready_anchor + inject, 1)

    app_path.write_text(app_patched, encoding="utf-8")
    transport_path.write_text(transport_patched, encoding="utf-8")

    meta = {
        "build": stamp,
        "revision": revision,
        "workingTree": working_tree,
        "profiles": list(budget["profiles"].keys()),
    }
    (out / "build.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"Staged QOLLOCK bench build {stamp} ({revision[:12]}) in {out} with {len(meta['profiles'])} profiles")
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--budget", type=Path, default=DEFAULT_BUDGET)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--ref", help="Git commit/branch/tag to archive (default: HEAD)")
    source.add_argument("--working-tree", action="store_true", help="Copy current working tree instead of git archive")
    parser.add_argument("--out", type=Path, required=True, help="New staging directory (outside panorama/)")
    args = parser.parse_args()
    stage(args.budget, args.out, args.ref, args.working_tree)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
