"""Stage a USER_FULL replay with scheduler timing in the diagnostic copy only."""
import argparse
import hashlib
import re
from pathlib import Path
from prepare_user_full import CORE, prepare, replace

TRACE = """
    const highRes = typeof performance !== "undefined" && typeof performance.now === "function";
    const stamp = highRes ? () => performance.now() : Date.now;
    let trace = null, batch = null, serial = 0;
    Q.startTrace = () => {
        trace = { id: ++serial, start: stamp(), rows: [], keys: [] };
        batch = null;
    };
    Q.traceStep = timed;
    function timed(id, fn) {
        if (!batch) return fn();
        let key = trace.keys.indexOf(id);
        if (key < 0) key = trace.keys.push(id) - 1;
        const t = stamp();
        try { return fn(); }
        finally { batch.push(key, Math.round((stamp() - t) * 1000)); }
    }
    Q.traceSecond = (id, fn) => value => timed(id, () => fn(value));
    function startBatch() {
        if (!trace) return;
        const elapsed = stamp() - trace.start;
        if (elapsed < 1000) return;
        if (elapsed >= 17000 || trace.rows.length >= 1000) {
            const { id, keys, rows } = trace;
            trace = null;
            $.Msg("[QLTrace] " + JSON.stringify([id, highRes, keys, rows.length]));
            for (let i = 0; i < rows.length; i += 2)
                $.Msg("[QLRows] " + JSON.stringify([id, i, rows.slice(i, i + 2)]));
            return;
        }
        batch = [Math.round(elapsed), stamp()];
    }
    function endBatch() {
        if (!batch) return;
        batch[1] = Math.round((stamp() - batch[1]) * 1000);
        trace.rows.push(batch);
        batch = null;
    }
"""


PARTS = {
    "compass": ["_findLocalMinimapPlayerPanel", "_getLocalPlayerHeadingDegrees", "_updateCompassTicks",
                "_ensureCompassOverlay", "_updateMinimapRotate", "renderLayout", "discoverMinimap"],
    "recent_purchases": ["readPurchases", "renderShop", "renderCentral", "renderHeroes", "syncCards"],
    "crosshair_stats": ["readGroup", "renderOverlay"],
    "sigflash": ["ensureSlot"],
}


def instrument_parts(directory):
    for feature, names in PARTS.items():
        path = directory / ("ql_" + feature) / "manifest.js"
        code = path.read_text(encoding="utf-8-sig")
        for name in names:
            signature, = re.findall(r"function " + name + r"\([\w, ]*\) \{", code)
            params = signature.split("(", 1)[1].split(")", 1)[0]
            key = repr("part/" + name)
            if name == "readPurchases":
                key += ' + (P.isAlive(container) ? container.GetChildCount() : -1)'
            code = replace(code, signature, signature + "\n                return QOL.traceStep(" + key +
                           ", () => measured" + name + "(" + params + "));\n            }\n            " +
                           signature.replace(name, "measured" + name))
        path.write_text(code, encoding="utf-8")


def stage(bench, ref, out, detail=False):
    fingerprint = hashlib.sha256(Path(__file__).read_bytes() + bytes([detail])).hexdigest()[:16]
    prepare(bench, ref, out, None, "\n        // Scheduler probe " + fingerprint)
    core = out / CORE
    if detail:
        instrument_parts(core.parent / "manifests")
    app = core / "ql_app.js"
    code = replace(app.read_text(encoding="utf-8"), 'const cfg = ConfigStore.view();\n            const check =',
                   'QOL.startTrace();\n            const cfg = ConfigStore.view();\n            const check =')
    app.write_text(code, encoding="utf-8")
    scheduler = core / "ql_scheduler.js"
    code = scheduler.read_text(encoding="utf-8-sig")
    code = replace(code, "    const runMasterTick = () => {", TRACE + "\n    const runMasterTick = () => {\n        startBatch();")
    code = replace(code, "if (activePolls.size === 0 && activeOnes.size === 0) return;\n\n        const now",
                   "if (activePolls.size === 0 && activeOnes.size === 0) { endBatch(); return; }\n\n        const now")
    code = replace(code, "                    entry.callback();",
                   '                    timed(entry.featureId || "unknown", () => entry.callback());', 2)
    code = replace(code, "            masterRunning = false;", "            endBatch();\n            masterRunning = false;")
    scheduler.write_text(code, encoding="utf-8")
    for path in [core / "ql_hud.js", *sorted((core.parent / "manifests").glob("*/manifest.js"))]:
        code = path.read_text(encoding="utf-8-sig")
        if ".subscribeGameSecond(" not in code:
            continue
        name = "ctx.id" if path.parent == core else '"' + path.parent.name + '"'
        callback = "_tick" if path.parent.name == "ql_legacy_audio_passive" else "update"
        code = replace(code, ".subscribeGameSecond(" + callback + ",",
                       '.subscribeGameSecond(QOL.traceSecond("second/" + ' + name + ', ' + callback + '),')
        path.write_text(code, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bench", type=Path, default=Path(__file__).resolve().parents[1] / "tools" / "bench")
    parser.add_argument("--ref", default="HEAD")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--detail", action="store_true")
    args = parser.parse_args()
    stage(args.bench, args.ref, args.out, args.detail)
