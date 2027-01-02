"""Stage a USER_FULL replay from Git or a full Panorama Lab from the working tree."""
import argparse
import hashlib
import io
import json
import os
import sys
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DECODE = """
const { sandbox } = require("./tests/clean/_harness.js").bootSettings();
const code = require("node:fs").readFileSync(0, "utf8");
const profile = sandbox.global.TryApplyImportStringWithDiagnostics(code);
if (!profile.ok) throw Error("Incompatible USER_FULL profile");
process.stdout.write(JSON.stringify(profile.candidateConfig));
"""

# The runner selects with L and checks M after each seek, before timing.
MARKERS = """
        const stamp = "@BUILD@";
        $.RegisterKeyBind("", "key_l", () => $.Msg("[QLBench] selected " + stamp + " USER_FULL"));
        $.RegisterKeyBind("", "key_m", () => {
            const cfg = ConfigStore.view();
            const check = ["ENABLE_SHOP_RECENT_PURCHASES", "ENABLE_ENHANCED_QUICKBUY", "HEALTHBAR_TYPE",
                "ENABLE_ZIP_BOOST", "ENABLE_ULT_COOLDOWNS", "ENABLE_CHAT", "ENABLE_COMPASS"];
            const core = PanelHelpers.findChildByClass(hud, "HudCore");
            const diff = check.filter(k => expected[k] === undefined || cfg[k] !== expected[k]);
            const active = FeatureRegistry.getEnabledIds();
            const errors = FeatureRegistry.getErrorCounts();
            const bad = Object.keys(errors).filter(id => errors[id]);
            const valid = core && core.FindChild("TopBar") && core.FindChild("gameplay_hud") &&
                !diff.length && !bad.length && active.length >= 40;
            $.Msg("[QLProfile] " + JSON.stringify([active.length, diff, bad]));
            $.Msg("[QLBench] " + (valid ? "active " : "blocked ") + stamp + " USER_FULL");
        });
        $.Msg("[QLBench] ready " + stamp);"""

SEED = """        const expected = @CONFIG@;
        hud.SetAttributeString(_CONFIG_ATTRIBUTE, JSON.stringify({
            schema: QOL.schemaSemver || QOL.SCHEMA_SEMVER || QOL_SCHEMA_SEMVER, data: expected
        }));
        hud.SetAttributeString(_REV_ATTRIBUTE, "10");
"""


CEF = r"""
        $.Schedule(13, async function exercise() {
            $.Msg("[QLActive] " + JSON.stringify([FeatureRegistry.getEnabledIds().length, FeatureRegistry.getErrorCounts()]));
            const st = QOL.core.storageTransport, slot = "probe-" + Date.now();
            const payload = "x".repeat(1499) + "\uD83D\uDE00" + "y".repeat(13200);
            const start = Date.now();
            try {
                await st.save(slot, payload);
                const saved = Date.now();
                const check = await st.load(slot);
                $.Msg("[QLCef] check " + JSON.stringify([check === payload, saved - start, Date.now() - saved]));
            } catch (e) { $.Msg("[QLCef] error " + String(e)); }
            finally {
                try {
                    await st.remove(slot);
                    $.Msg("[QLCef] removed " + ((await st.load(slot)) == null));
                } catch (e) { $.Msg("[QLCef] cleanup " + String(e)); }
            }
        });"""
CORE = Path("panorama/scripts/core")


def replace(source, old, new, count=1):
    if source.count(old) != count:
        raise ValueError(f"Source changed around {old!r}. Check the probe.")
    return source.replace(old, new)


def seed(app, config, probe):
    boot = "        const best = _readBestConfig(hud);\n        _lastRevision = best.rev;"
    app = replace(app, boot, SEED.replace("@CONFIG@", config.decode()) + boot)
    ready = "        _startPresentationRefresh(hud);"
    return replace(app, ready, ready + probe)


def prepare_lab(lab, out, config):
    subprocess.run([sys.executable, lab / "prepare.py", os.environ["DEADLOCK_GAMETRACKING_DIR"],
                    "--qollock", ROOT, "--output", out], check=True)
    transport = out / CORE / "ql_storage_transport.js"
    code = transport.read_text(encoding="utf-8-sig")
    if code.count('_utf8ToBase64("PanoramaLab/" + String(key))') != 3 or '_utf8ToBase64(String(key))' in code:
        raise ValueError("Missing Lab storage isolation")
    marker = "            const pending = _activeRequest;"
    trace = '            $.Msg("[QLCef] reply " + JSON.stringify([resp?.id, resp?._seq, resp?.part, resp?.savePartAck]));\n'
    transport.write_text(replace(code, marker, trace + marker), encoding="utf-8")
    app = out / CORE / "ql_app.js"
    app.write_text(seed(app.read_text(encoding="utf-8-sig"), config, CEF), encoding="utf-8")


def prepare(bench, ref, out, lab, probe=""):
    budget = json.loads((bench / "budget.json").read_text(encoding="utf-8-sig"))
    profile = budget["profiles"]["USER_FULL"]
    config = subprocess.check_output(["node", "-e", DECODE], cwd=ROOT, input=profile.encode())
    if lab:
        return prepare_lab(lab, out, config)
    ref = ref or "HEAD"
    revision = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], cwd=ROOT, text=True
    ).strip()
    archive = subprocess.check_output(
        ["git", "archive", "--format=zip", revision, "panorama", "sounds", "soundevents"], cwd=ROOT
    )
    stamp = hashlib.sha256(revision.encode() + config + probe.encode() + Path(__file__).read_bytes()).hexdigest()[:16]
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        app = files.read((CORE / "ql_app.js").as_posix()).decode("utf-8-sig").replace("\r\n", "\n")
        transport = files.read((CORE / "ql_storage_transport.js").as_posix()).decode("utf-8-sig").replace("\r\n", "\n")
        key = "_utf8ToBase64(String(key))"
        transport = replace(transport, key, '_utf8ToBase64("PanoramaLab/Perf/" + String(key))', 3)
        app = seed(app, config, (MARKERS + probe).replace("@BUILD@", stamp))
        out.mkdir(parents=True)
        files.extractall(out)
    (out / CORE / "ql_app.js").write_text(app, encoding="utf-8")
    (out / CORE / "ql_storage_transport.js").write_text(transport, encoding="utf-8")
    (out / "build.json").write_text(json.dumps({"build": stamp, "revision": revision}), encoding="utf-8")
    print(f"Diagnostic USER_FULL {stamp} from {revision[:10]} in {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bench", type=Path, default=ROOT / "tools" / "bench")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--ref", help="Replay commit, defaults to HEAD")
    source.add_argument("--lab", type=Path, help="Panorama-Lab checkout for a live run instead")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    prepare(args.bench, args.ref, args.out, args.lab)
