// scripts/profile_hud.js
// =============================================================================
// QOLLOCK offline operation profiler — CLI.
// =============================================================================
// Counts simulated operations to guide client performance investigations.
//
//   node scripts/profile_hud.js                     # profile, print report
//   node scripts/profile_hud.js --save baseline     # write perf/runs/baseline.json
//   node scripts/profile_hud.js --compare baseline  # diff against a saved run
//   node scripts/profile_hud.js --seconds 30        # longer sample (default 10)
//   node scripts/profile_hud.js --healthbar 5       # 0 default 1 minimalist 2 fg
//                                                  # 3 klutz 4 budhud 5 minecraft
//   node scripts/profile_hud.js --json              # machine-readable
//   node scripts/profile_hud.js --top 25            # rows to show (default 20)
//   node scripts/profile_hud.js --enable SHOW_RANK,SHOW_RANK_TOPBAR
//
// Expanded config selects prefix-matched toggles, not every variant. Use --enable
// for other settings and --healthbar for a numeric healthbar variant. Compare the
// same capture, configuration and warm-up window.
//
// WHAT THE NUMBERS MEAN — read this before quoting any of them.
//
//   Counts are EXACT for the simulated tree: the harness intercepts every
//   supported operation observed in the replay. Native lifecycle, missing capture
//   state and relative weights remain unverified (see counters.js WEIGHTS).
//
//   So: "feature A does 40x the tree walks of feature B" is a fact.
//   Weighted cost is a historical heuristic, not measured performance.
//   "This costs 3ms per frame in-game" is NOT something this tool can tell you —
//   it has no engine timings. Verify wins in-game with the perf overlay.
// =============================================================================

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createProfiledHud } = require("./simulator/perf/profile.js");
const { inspectCapture, comparisonIssues } = require("./capture_tree.js");

const PERF_DIR = path.join(__dirname, "simulator", "perf", "runs");

function arg(name, fallback) {
    const argv = process.argv.slice(2);
    const i = argv.indexOf("--" + name);
    if (i < 0) return fallback;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) throw new Error(`--${name} needs a value`);
    return next;
}

function has(name) {
    return process.argv.slice(2).includes("--" + name);
}

function num(v, name) {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`--${name} must be finite`);
    return n;
}

function parseConfigOverrides(value) {
    const result = Object.create(null);
    for (const item of value.split(",")) {
        const eq = item.indexOf("=");
        const key = (eq < 0 ? item : item.slice(0, eq)).trim();
        const raw = eq < 0 ? "1" : item.slice(eq + 1).trim();
        if (!/^[A-Z][A-Z0-9_]*$/.test(key) || !raw) throw new Error(`invalid setting override: ${item}`);
        const n = Number(raw);
        if (!Number.isNaN(n) && !Number.isFinite(n)) throw new Error("setting override must be finite: " + key);
        result[key] = Number.isNaN(n) ? raw : n;
    }
    return result;
}

function fmt(n) {
    if (n === 0) return "0";
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1) + "M";
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "k";
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(1);
}

function pct(part, whole) {
    if (!whole) return "  -  ";
    return (100 * part / whole).toFixed(1).padStart(5) + "%";
}

/** Per-second rate for a raw count over the sample window. */
function rate(count, seconds) {
    return count / seconds;
}

function collectProfile(h, seconds, observe) {
    const readState = () => {
        const state = h.sandbox.evalJson(`({
            enabled: QOL.core.FeatureRegistry.getEnabledIds(),
            errors: QOL.core.FeatureRegistry.getErrorCounts(),
            flat: typeof State !== "undefined" ? State.lastConfig : null,
            owners: QOL.core.ConfigStore?.exportAll?.() ?? null
        })`);
        const { flat, owners } = state;
        // The input envelope can be normalized differently by two revisions.
        // Compare the HUD's flat view and every real feature bucket, including
        // hidden/shared settings. Object insertion order is immaterial.
        const config = flat && owners ? JSON.stringify({ flat, owners }, (_, value) => {
            if (!value || typeof value !== "object" || Array.isArray(value)) return value;
            return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
        }) : null;
        const effectiveConfigFingerprint = config && crypto.createHash("sha256").update(config).digest("hex");
        return { enabled: state.enabled, errors: state.errors, effectiveConfigFingerprint };
    };
    const start = readState();
    const observedStart = observe?.();
    const snapshot = h.measure(seconds * 1000);
    const end = readState();
    const observedEnd = observe?.();
    const callbackErrors = h.clock.errors.map(e => ({ atMs: e.at, message: e.error.message }));
    const eventErrors = h.doc.eventErrors.map(e => ({ panel: e.panel, name: e.name, message: e.error.message }));
    const issues = [];
    if (callbackErrors.length || h.wrapperErrors.count || eventErrors.length) issues.push("callback failures observed (including warm-up)");
    if (Object.values(start.errors).some(n => n > 0) || Object.values(end.errors).some(n => n > 0)) issues.push("registry error streak at sample boundary");
    if (h.meta.unsupportedCalls.length) issues.push("unsupported simulator calls");
    if (snapshot.total.styleWriteFailures) issues.push("modeled style mutations threw (including errors caught inside production)");
    if (!h.meta.wrappedScheduler) issues.push("missing Scheduler attribution");
    if (!h.meta.wrappedLoops) issues.push("missing named schedule attribution");
    if (!start.effectiveConfigFingerprint || !end.effectiveConfigFingerprint) issues.push("missing effective HUD configuration");
    else if (start.effectiveConfigFingerprint !== end.effectiveConfigFingerprint) issues.push("effective HUD configuration changed during sample");
    if (JSON.stringify([...start.enabled].sort()) !== JSON.stringify([...end.enabled].sort())) issues.push("enabled feature coverage changed during sample");
    return {
        meta: h.meta, tree: { panels: h.tree.panels, notes: h.tree.notes }, snapshot,
        enabledStart: start.enabled, enabledEnd: end.enabled,
        registryErrorsStart: start.errors, registryErrorsEnd: end.errors,
        effectiveConfig: { startFingerprint: start.effectiveConfigFingerprint, endFingerprint: end.effectiveConfigFingerprint },
        ...(observe ? { observations: { start: observedStart, end: observedEnd } } : {}),
        callbackErrors, eventErrors,
        validity: { issues, scope: "Observed counts only; error-free runs do not establish output equivalence or native performance. Enabled coverage and effective config are sampled at boundaries." },
        investigations: {
            scope: "Candidates for source/client investigation, not defects or proof of unnecessary work. Read keys pool all panels by owner/kind/property; no same-panel repetition or cache opportunity is established. Only documented instrumented operations are counted.",
            repeatedReads: snapshot.reads.filter(r => r.count > 1),
            identicalStyleAssignments: snapshot.redundantStyleProps,
            identicalClassAssignments: snapshot.rows.filter(r => r.classWritesRedundant > 0).map(r => ({ label: r.label, count: r.classWritesRedundant })),
            repeatedLookupMisses: snapshot.misses.filter(r => r.count > 1),
        },
    };
}

function report(snap, meta, tree, opts) {
    const secs = snap.seconds;
    const out = [];
    const total = snap.total;

    out.push("=".repeat(100));
    out.push("QOLLOCK OFFLINE OPERATION PROFILE (no native timings or FPS)");
    out.push("=".repeat(100));
    out.push(`scenario        : CAPTURED hierarchy from ${meta.capturedFrom} (static snapshot)`);
    out.push(`healthbar       : HEALTHBAR_TYPE=${meta.healthbarType} ` +
             `(${["default", "minimalist", "fg", "klutz", "budhud", "minecraft"][meta.healthbarType] || "?"})`);
    out.push(`HUD tree        : ${tree.panels} panels (supplied hierarchy; native state is not replayed)`);
    out.push(`sample          : ${secs}s of virtual game time (after ${meta.warmupMs / 1000}s warm-up)`);
    out.push(`config          : ${meta.configMode} (${fmt(meta.configBytes)} bytes stored); not every feature/variant is exercised`);
    out.push(`attribution     : scheduler ${meta.wrappedScheduler ? "wrapped" : "NOT WRAPPED"}`);
    out.push(`runtime sources : ${meta.sourceCoverage.scripts.length} active HUD scripts; sha256 ${meta.sourceCoverage.fingerprint}`);
    out.push(`read coverage   : style[string], BHasClass, ${meta.readCoverage.propertyReads.join(", ")}`);
    out.push(`unmeasured      : ${meta.readCoverage.unavailable.join("; ")}`);
    if (tree.notes.length > 0) {
        out.push("");
        out.push("tree construction notes (affects fidelity — read these):");
        for (const n of tree.notes) out.push(`  ! ${n}`);
    }

    out.push("");
    out.push("-".repeat(100));
    out.push("TOTALS  (per second of game time)");
    out.push("-".repeat(100));
    const rows = [
        ["tree nodes visited", total.traverseNodes + total.classTraverseNodes,
         `${fmt(rate(total.traverseCalls + total.classTraverseCalls, secs))} lookups/s`],
        ["  id lookups that MISSED in this model", null,
         `${fmt(rate(total.traverseMisses, secs))} misses/s`],
        ["Children requests", total.childrenRequests, "explicit API requests; no native cost weight"],
        ["  child references returned", total.childrenReturnedReferences, "includes repeated references; not search visits"],
        ["GetChild requested slots", total.getChildRequests, "includes missing slots; not search visits"],
        ["  GetChild references returned", total.getChildReturnedReferences, "successful explicit results; not search visits"],
        ["GetChildCount requests", total.getChildCountRequests, "explicit API requests; see meta.enumerationCoverage"],
        ["GetParent requests", total.getParentRequests, "explicit ancestry reads"],
        ["IsValid requests", total.isValidRequests, "explicit panel-handle validation"],
        ["style writes — value CHANGED", total.styleWritesChanged, "native layout cost unmeasured"],
        ["style writes — value IDENTICAL", total.styleWritesRedundant, "redundant model assignments"],
        ["style mutations that threw", total.styleWriteFailures, "counted among modeled attempts above; invalidates comparison"],
        ["class writes — CHANGED", total.classWritesChanged, "native style cost unmeasured"],
        ["class writes — same membership", total.classWritesRedundant, "native setter behavior unmeasured"],
        ["style property reads", total.styleReads, "string-key getters only; native cost unmeasured"],
        ["class reads", total.classReads, "BHasClass only; excludes setter internals"],
        ["panel property reads", total.propertyReads, "listed properties only; see meta.readCoverage"],
        ["attributed callback entries", total.calls, "managed polls and named scheduled wrappers only"],
        ["scheduled callbacks fired", snap.scheduledCallbacks, "all virtual-clock callbacks; not the same as wrapper entries"],
        ["attribute reads", total.attrReads, `${fmt(rate(total.attrReadBytes, secs))} bytes/s`],
        ["attribute writes", total.attrWrites, `${fmt(rate(total.attrWriteBytes, secs))} bytes/s`],
        ["label text writes — CHANGED", total.textWritesChanged, "native layout cost unmeasured"],
        ["label text writes — IDENTICAL", total.textWritesRedundant, ""],
        ["panels created", total.panelCreates, "native creation cost unmeasured"],
        ["panels destroyed", total.panelDeletes, ""],
    ];
    for (const [label, count, note] of rows) {
        const value = count === null ? "" : fmt(rate(count, secs)).padStart(10);
        out.push(`  ${label.padEnd(52)} ${value.padStart(10)}  ${note}`);
    }
    out.push("");
    out.push(`  HISTORICAL HEURISTIC  ${fmt(total.costPerSec).padStart(12)} units/s   (arbitrary weights; reads/callbacks have no assigned weight)`);

    out.push("");
    out.push("-".repeat(100));
    out.push(`BY OWNER — top ${opts.top} of ${snap.rows.length}, historical heuristic ordering; inspect raw counts`);
    out.push("-".repeat(100));
    out.push([
        "feature".padEnd(34),
        "cost/s".padStart(9),
        "share".padStart(6),
        "nodes/s".padStart(9),
        "find/s".padStart(7),
        "miss/s".padStart(7),
        "kids/s".padStart(7),
        "slot/s".padStart(7),
        "hit/s".padStart(7),
        "count/s".padStart(7),
        "par/s".padStart(7),
        "valid/s".padStart(7),
        "styleR".padStart(7),
        "classR".padStart(7),
        "propR".padStart(7),
        "cb/s".padStart(7),
        "style±".padStart(7),
        "style=".padStart(7),
        "class±".padStart(7),
        "class=".padStart(7),
        "text±".padStart(6),
        "new".padStart(5),
    ].join(" "));
    for (const r of snap.rows.slice(0, opts.top)) {
        out.push([
            r.label.slice(0, 34).padEnd(34),
            fmt(r.costPerSec).padStart(9),
            pct(r.costUnits, total.costUnits),
            fmt(rate(r.traverseNodes + r.classTraverseNodes, secs)).padStart(9),
            fmt(rate(r.traverseCalls + r.classTraverseCalls, secs)).padStart(7),
            fmt(rate(r.traverseMisses, secs)).padStart(7),
            fmt(rate(r.childrenReturnedReferences, secs)).padStart(7),
            fmt(rate(r.getChildRequests, secs)).padStart(7),
            fmt(rate(r.getChildReturnedReferences, secs)).padStart(7),
            fmt(rate(r.getChildCountRequests, secs)).padStart(7),
            fmt(rate(r.getParentRequests, secs)).padStart(7),
            fmt(rate(r.isValidRequests, secs)).padStart(7),
            fmt(rate(r.styleReads, secs)).padStart(7),
            fmt(rate(r.classReads, secs)).padStart(7),
            fmt(rate(r.propertyReads, secs)).padStart(7),
            fmt(rate(r.calls, secs)).padStart(7),
            fmt(rate(r.styleWritesChanged, secs)).padStart(7),
            fmt(rate(r.styleWritesRedundant, secs)).padStart(7),
            fmt(rate(r.classWritesChanged, secs)).padStart(7),
            fmt(rate(r.classWritesRedundant, secs)).padStart(7),
            fmt(rate(r.textWritesChanged, secs)).padStart(6),
            fmt(rate(r.panelCreates, secs)).padStart(5),
        ].join(" "));
    }
    out.push("");
    out.push("  All columns are rates/s. R = covered reads; cb = wrapper entries; ±/= = changed/identical model assignment; new = panels created.");
    out.push("  kids = Children results; slot/hit = GetChild requests/results; count = GetChildCount requests.");
    out.push("  par = GetParent requests; valid = IsValid requests.");
    out.push("  Identical assignments and repeated reads may be required for ownership/native feedback; counts do not prove waste.");

    out.push("", "REPEATED READ CANDIDATES — raw request counts, not redundant reads or native cost");
    out.push("  Owner/kind/property aggregates pool all panels; no same-panel repetition or cache opportunity is established.");
    for (const r of snap.reads.filter(r => r.count > 1).slice(0, opts.top)) {
        out.push(`  ${r.label.padEnd(34)} ${r.kind.padEnd(14)} ${r.property.padEnd(28)} ${fmt(rate(r.count, secs)).padStart(9)}/s`);
    }
    if (!snap.reads.some(r => r.count > 1)) out.push("  No repeated covered read keys in this sample.");
    if (snap.readDetailCoverage.omittedEvents) out.push(`  Detail limit reached: ${snap.readDetailCoverage.omittedEvents} read events omitted from property breakdown; aggregate counts retained.`);

    if (snap.misses.length > 0) {
        out.push("");
        out.push("-".repeat(100));
        out.push("MODEL LOOKUP MISSES — investigation candidates, ranked by visits");
        out.push("Absent in this scenario does not establish an invalid ID, a leak or native traversal cost.");
        out.push("-".repeat(100));
        out.push(`  ${"panel id".padEnd(42)} ${"nodes/s".padStart(9)} ${"calls/s".padStart(8)}  charged to`);
        for (const m of snap.misses.slice(0, 25)) {
            out.push(`  ${m.id.slice(0, 42).padEnd(42)} ${fmt(rate(m.nodes, secs)).padStart(9)} ${fmt(rate(m.count, secs)).padStart(8)}  ${m.labels.slice(0, 3).join(", ")}`);
        }
        const shown = snap.misses.slice(0, 25).reduce((n, m) => n + m.nodes, 0);
        const all = snap.misses.reduce((n, m) => n + m.nodes, 0);
        out.push("");
        out.push(`  visits on misses: ${fmt(rate(all, secs))} nodes/s across ${snap.misses.length} distinct ids ` +
                 `(${pct(shown, all).trim()} shown) — ${pct(all, total.traverseNodes + total.classTraverseNodes).trim()} of ALL tree walking`);
    }

    if (snap.redundantStyleProps.length > 0) {
        out.push("");
        out.push("-".repeat(100));
        out.push("REDUNDANT STYLE WRITES — same value rewritten, by feature and property");
        out.push("Native setter behavior and layout cost are not measured here.");
        out.push("-".repeat(100));
        for (const r of snap.redundantStyleProps.slice(0, 25)) {
            out.push(`  ${r.label.slice(0, 34).padEnd(34)} ${r.prop.padEnd(28)} ${fmt(rate(r.count, secs)).padStart(9)}/s`);
        }
    }

    return out.join("\n");
}

function compareReport(cur, prev, opts) {
    const out = [];
    out.push("=".repeat(100));
    out.push("RAW COUNT DIFFERENCES vs SAVED RUN — output equivalence unverified; no performance conclusion");
    out.push("=".repeat(100));

    const delta = (a, b) => {
        if (!b) return a > 0 ? "  new  " : "   =   ";
        const d = a - b;
        return (d > 0 ? "+" : "") + fmt(d);
    };

    const keys = [
        ["historical heuristic/s", "costPerSec"],
        ["tree nodes/s", (s) => (s.total.traverseNodes + s.total.classTraverseNodes) / s.seconds],
        ["Children requests/s", "childrenRequests"],
        ["child references/s", "childrenReturnedReferences"],
        ["GetChild slots/s", "getChildRequests"],
        ["GetChild results/s", "getChildReturnedReferences"],
        ["GetChildCount requests/s", "getChildCountRequests"],
        ["GetParent requests/s", "getParentRequests"],
        ["IsValid requests/s", "isValidRequests"],
        ["misses/s", "traverseMisses"],
        ["style changed/s", "styleWritesChanged"],
        ["style redundant/s", "styleWritesRedundant"],
        ["class changed/s", "classWritesChanged"],
        ["style reads/s", "styleReads"],
        ["class reads/s", "classReads"],
        ["property reads/s", "propertyReads"],
        ["callback entries/s", "calls"],
        ["attr reads/s", "attrReads"],
        ["attr bytes/s", "attrReadBytes"],
        ["text changed/s", "textWritesChanged"],
        ["panels created/s", "panelCreates"],
    ];
    out.push(`  ${"metric".padEnd(24)} ${"before".padStart(11)} ${"after".padStart(11)}  change`);
    for (const [label, key] of keys) {
        const read = typeof key === "function" ? key : key === "costPerSec" ? s => s.total.costPerSec : s => s.total[key] / s.seconds;
        const b = read(prev), a = read(cur);
        out.push(`  ${label.padEnd(24)} ${fmt(b).padStart(11)} ${fmt(a).padStart(11)}  ${delta(a, b)}`);
    }

    out.push("");
    out.push("  per-owner historical heuristic differences (arbitrary weights, not timings):");
    const prevByLabel = new Map(prev.rows.map((r) => [r.label, r]));
    const diffs = cur.rows.map((r) => {
        const p = prevByLabel.get(r.label);
        const before = p ? p.costUnits / prev.seconds : 0;
        const after = r.costUnits / cur.seconds;
        return { label: r.label, before, after, diff: after - before };
    });
    for (const p of prev.rows) {
        if (!cur.rows.some((r) => r.label === p.label)) {
            diffs.push({ label: p.label, before: p.costUnits / prev.seconds, after: 0, diff: -p.costUnits / prev.seconds });
        }
    }
    diffs.sort((a, b) => b.diff - a.diff);
    const interesting = diffs.filter((d) => Math.abs(d.diff) > 1);
    const top = interesting.slice(0, 8);
    const bottom = interesting.slice(-8).reverse();
    for (const d of top) {
        out.push(`    ${d.label.slice(0, 34).padEnd(34)} ${fmt(d.before).padStart(10)} -> ${fmt(d.after).padStart(10)}  ${delta(d.after, d.before)}`);
    }
    if (bottom.length > 0 && top.length > 0 && bottom[0].label !== top[0].label) {
        out.push("    ...");
        for (const d of bottom) {
            out.push(`    ${d.label.slice(0, 34).padEnd(34)} ${fmt(d.before).padStart(10)} -> ${fmt(d.after).padStart(10)}  ${delta(d.after, d.before)}`);
        }
    }
    return out.join("\n");
}

function main() {
    const options = new Set(["seconds", "warmup", "top", "healthbar", "json", "save", "compare", "enable", "tree", "defaults"]);
    for (const value of process.argv.slice(2)) {
        if (value.startsWith("--") && !options.has(value.slice(2))) throw new Error("unknown option: " + value);
    }
    const seconds = Number(arg("seconds", 10));
    const top = num(arg("top", 20), "top");
    const healthbar = arg("healthbar", null);
    const warmupMs = 1000 * num(arg("warmup", 8), "warmup");
    if (warmupMs < 0 || !Number.isFinite(warmupMs)) throw new Error("--warmup must be nonnegative and finite");
    const wantJson = has("json");
    const saveName = arg("save", null);
    const compareName = arg("compare", null);
    if (!Number.isFinite(seconds) || seconds <= 0) {
        process.stderr.write("[profiler] FATAL: --seconds must be positive.\n");
        process.exit(2);
    }

    // --enable KEY[=VALUE][,KEY...] — force config keys the maximal config leaves
    // alone. Bare KEY means 1, which is what a toggle needs.
    const overrides = healthbar === null ? {} : { HEALTHBAR_TYPE: num(healthbar, "healthbar") };
    const enableArg = arg("enable", null);
    if (enableArg !== null) Object.assign(overrides, parseConfigOverrides(enableArg));

    // --tree <json> needs a full per-panel dump from import_tree_dump.js.
    // The usual Dev Panel aggregate contains counts but no ancestry, so it
    // cannot serve as a traversal tree and is rejected below.
    let capturedTree = null;
    const treeArg = arg("tree", null);
    if (treeArg) {
        if (!fs.existsSync(treeArg)) {
            process.stderr.write(`[profiler] FATAL: no such captured tree: ${treeArg}\n`);
            process.exit(2);
        }
        try {
            capturedTree = JSON.parse(fs.readFileSync(treeArg, "utf8"));
            inspectCapture(capturedTree, { requireHud: true });
        } catch (e) {
            process.stderr.write(`[profiler] FATAL: could not parse ${treeArg}: ${e.message}\n`);
            process.exit(2);
        }
        const rootNode = capturedTree ? (capturedTree.domTree || capturedTree.root) : null;
        if (!capturedTree || capturedTree.kind === "summary" || !rootNode ||
            typeof rootNode !== "object" || Array.isArray(rootNode)) {
            process.stderr.write(`[profiler] FATAL: ${treeArg} is not a full per-panel tree. ` +
                "Aggregate panel summaries have no ancestry and cannot be used with --tree.\n");
            process.exit(2);
        }
    }

    const h = createProfiledHud({
        warmupMs,
        configOverrides: overrides,
        capturedTree,
        enableAll: !has("defaults"),
    });

    // Active manifest poll loops require Scheduler attribution.
    if (!h.meta.wrappedScheduler) {
        process.stderr.write("[profiler] FATAL: no feature callbacks could be wrapped.\n");
        process.stderr.write(h.diagnose() + "\n");
        process.exit(2);
    }

    const payload = collectProfile(h, seconds);
    const snap = payload.snapshot;

    if (wantJson) {
        process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
    } else {
        process.stdout.write(report(snap, h.meta, h.tree, { top }) + "\n");
        process.stdout.write(`enabled coverage at boundaries: ${payload.enabledStart.length} -> ${payload.enabledEnd.length}\n`);
        for (const issue of payload.validity.issues) process.stdout.write(`INVALID FOR OPTIMIZATION INFERENCE: ${issue}\n`);
    }

    if (compareName) {
        const p = path.join(PERF_DIR, String(compareName).replace(/\.json$/, "") + ".json");
        if (!fs.existsSync(p)) {
            process.stderr.write(`[profiler] no saved run at ${p}\n`);
            process.exit(1);
        }
        const prev = JSON.parse(fs.readFileSync(p, "utf8"));
        const issues = comparisonIssues(payload, prev);
        if (payload.snapshot.seconds !== prev.snapshot?.seconds) issues.push("different sample duration");
        for (const run of [payload, prev]) {
            if (!run.validity || run.validity.issues.length) issues.push("missing or failed run validity checks");
        }
        if (issues.length) {
            process.stderr.write("[profiler] comparison refused: " + issues.join("; ") + ". Use equivalent inputs and an error-free baseline.\n");
            process.exitCode = 2;
            return;
        }
        const comparison = "\n" + compareReport(snap, prev.snapshot, { top }) + "\n";
        (wantJson ? process.stderr : process.stdout).write(comparison);
    }

    if (saveName) {
        fs.mkdirSync(PERF_DIR, { recursive: true });
        const p = path.join(PERF_DIR, String(saveName).replace(/\.json$/, "") + ".json");
        fs.writeFileSync(p, JSON.stringify(payload, null, 2));
        (wantJson ? process.stderr : process.stdout).write(`\nsaved -> ${path.relative(process.cwd(), p)}\n`);
    }

    if (h.meta.unsupportedCalls.length) {
        process.stderr.write("[profiler] Unsupported simulator calls were observed; inspect meta.unsupportedCalls.\n");
        process.exitCode = 1;
    }

    // Report any scheduled-callback throws: a feature crashing every tick both
    // skews the profile and is a bug in its own right.
    if (h.clock.errors.length > 0) {
        process.exitCode = 1;
        process.stderr.write(`\n[profiler] WARNING: ${h.clock.errors.length} scheduled callback(s) threw during the run.\n`);
        for (const e of h.clock.errors.slice(0, 5)) {
            process.stderr.write(`  @${e.at}ms ${e.error.message}\n`);
        }
    }
    if (payload.validity.issues.length) {
        process.stderr.write("[profiler] WARNING: " + payload.validity.issues.join("; ") + "; inspect JSON failure/coverage details.\n");
        process.exitCode = 1;
    }
}

module.exports = { collectProfile, report, compareReport, parseConfigOverrides };

if (require.main === module) {
    try { main(); } catch (error) { process.stderr.write("[profiler] FATAL: " + error.message + "\n"); process.exitCode = 2; }
}
