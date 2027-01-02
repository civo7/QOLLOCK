#!/usr/bin/env node
"use strict";

// Parses VProfLite reports and evaluates replay benchmark runs against tools/bench/budget.json.
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const DEFAULT_BUDGET_PATH = path.join(__dirname, "budget.json");

function parseLastVprof(logText) {
    const blocks = String(logText || "").split("-- Performance report --");
    if (blocks.length < 2) return {};
    const block = blocks[blocks.length - 1];
    const res = {};
    const sumMatch = /Summary of (\d+) frames and (\d+) 1-second intervals/.exec(block);
    if (sumMatch) {
        res.frames = Number(sumMatch[1]);
        res.seconds = Number(sumMatch[2]);
    }
    const fpsMatch = /FPS:\s*Avg=([\d.]+),\s*P1=([\d.]+)/.exec(block);
    if (fpsMatch) {
        res.vprof_fps = Number(fpsMatch[1]);
        res.vprof_p1 = Number(fpsMatch[2]);
    }
    for (const metric of ["FrameTotal", "Client Rendering", "PanoramaUI", "Javascript"]) {
        const escaped = metric.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(
            `\\[VProf\\]\\s+${escaped}\\s+([\\d.]+)\\s+([\\d.]+)\\s+(\\d+)\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)`
        );
        const m = re.exec(block);
        if (m) {
            res[metric] = {
                avg: Number(m[1]),
                p99: Number(m[2]),
                active_n: Number(m[3]),
                active_avg: Number(m[4]),
                active_p99: Number(m[5]),
                max1s_p50: Number(m[6]),
                max1s_p95: Number(m[7])
            };
        }
    }
    return res;
}

function mean(values) {
    const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v));
    if (!valid.length) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function fmt(val, digits = 2) {
    return val === null || val === undefined || !Number.isFinite(val) ? "n/a" : val.toFixed(digits);
}

function fmtMs(val, digits = 2) {
    return val === null || val === undefined || !Number.isFinite(val)
        ? "n/a"
        : `${val.toFixed(digits)}ms`;
}

function fmtDelta(val, digits = 2, suffix = "") {
    if (val === null || val === undefined || !Number.isFinite(val)) return "n/a";
    const sign = val >= 0 ? "+" : "";
    return `${sign}${val.toFixed(digits)}${suffix}`;
}

function summarizeGroup(label, entries) {
    const vp = (e) => e.vprof || {};
    const cfx = (e) => e.capframex || {};
    return {
        label,
        runs: entries.length,
        vprofFps: mean(entries.map((e) => vp(e).vprof_fps)),
        vprofP1: mean(entries.map((e) => vp(e).vprof_p1)),
        cfxFps: mean(entries.map((e) => cfx(e).fps)),
        cfxLow1: mean(entries.map((e) => cfx(e).low1_fps)),
        panoramaAvgMs: mean(entries.map((e) => vp(e).PanoramaUI?.avg)),
        panoramaP99Ms: mean(entries.map((e) => vp(e).PanoramaUI?.p99)),
        jsAvgMs: mean(entries.map((e) => vp(e).Javascript?.avg ?? (e.label !== "BASE_GAME" && e.build && !["USER_FULL", "ALL_FEATURES"].includes(e.label) ? 0 : null))),
        jsActiveAvgMs: mean(entries.map((e) => vp(e).Javascript?.active_avg ?? (e.label !== "BASE_GAME" && e.build && !["USER_FULL", "ALL_FEATURES"].includes(e.label) ? 0 : null))),
        jsP99Ms: mean(entries.map((e) => vp(e).Javascript?.p99 ?? (e.label !== "BASE_GAME" && e.build && !["USER_FULL", "ALL_FEATURES"].includes(e.label) ? 0 : null))),
        jsMax1sP95Ms: mean(entries.map((e) => vp(e).Javascript?.max1s_p95 ?? (e.label !== "BASE_GAME" && e.build && !["USER_FULL", "ALL_FEATURES"].includes(e.label) ? 0 : null)))
    };
}

function validateRun(run, budget, { allowCustomReplay = false } = {}) {
    const v = run.vprof;
    const valid = (value) => Number.isFinite(value) && value >= 0;
    const problems = [];
    if (
        !Number.isSafeInteger(v?.frames) ||
        v.frames <= 0 ||
        !Number.isSafeInteger(v?.seconds) ||
        v.seconds < budget.replay.measureSec ||
        !valid(v?.vprof_fps) ||
        v.vprof_fps === 0 ||
        !valid(v?.vprof_p1)
    ) {
        problems.push("missing or short VProf report");
    }
    if (!valid(v?.PanoramaUI?.avg) || !valid(v?.PanoramaUI?.p99)) {
        problems.push("missing PanoramaUI");
    }
    const jsRequired = ["USER_FULL", "ALL_FEATURES"].includes(run.label) || !run.build;
    if (
        run.label !== "BASE_GAME" &&
        jsRequired &&
        ![v?.Javascript?.avg, v?.Javascript?.p99, v?.Javascript?.max1s_p95].every(valid)
    ) {
        problems.push("missing Javascript");
    }
    const target = budget.replay;
    if (
        !allowCustomReplay &&
        (run.demo !== target.demo ||
            run.tick !== target.tick ||
            run.hero_slot !== target.playerSlot ||
            run.measureSec !== target.measureSec)
    ) {
        problems.push("unverified replay target");
    }
    if (
        run.label !== "BASE_GAME" &&
        (!Object.hasOwn(budget.profiles, run.label) ||
            !isDeepStrictEqual(run.profile, budget.profiles[run.label]))
    ) {
        problems.push("unconfirmed profile");
    }
    return problems;
}

function checkBuildConsistency(runs) {
    const modded = runs.filter((run) => run && run.label !== "BASE_GAME");
    const withBuild = modded.filter(
        (run) => typeof run.build === "string" && run.build.trim() !== ""
    );
    if (!withBuild.length) return { build: null, error: null };
    if (withBuild.length !== modded.length) {
        return {
            build: null,
            error: "Mixed build metadata: some modded runs are missing a build ID."
        };
    }
    const ids = [...new Set(withBuild.map((run) => run.build.trim()))];
    if (ids.length > 1) {
        return {
            build: null,
            error: `Mixed build IDs in one manifest: ${ids.join(", ")}. Keep one manifest per build.`
        };
    }
    return { build: ids[0], error: null };
}

function evaluateRuns(runs, budget, { requireBaseGame = true, allowCustomReplay = false } = {}) {
    if (!Array.isArray(runs) || runs.length === 0) {
        throw new Error("Manifest contains no benchmark runs.");
    }
    const grouped = new Map();
    for (const run of runs) {
        if (!run || typeof run.label !== "string" || !run.label.trim()) {
            throw new Error("Missing run label");
        }
        if (!grouped.has(run.label)) grouped.set(run.label, []);
        grouped.get(run.label).push(run);
    }

    const minRuns = budget.replay?.minRuns || 2;
    const rows = [...grouped.entries()].map(([label, entries]) => summarizeGroup(label, entries));
    const baseRow = rows.find((r) => r.label === "BASE_GAME") || null;

    const failures = [];
    const buildInfo = checkBuildConsistency(runs);
    if (buildInfo.error) failures.push(buildInfo.error);

    if (!baseRow && requireBaseGame) {
        failures.push(
            "Missing BASE_GAME reference run (run with addons VPK disabled for A/B comparison)."
        );
    }

    for (const name of ["T0_DEFAULTS", "USER_FULL"]) {
        if (!grouped.has(name)) failures.push("Missing " + name + " comparison");
    }

    for (const row of rows) {
        row.panoramaDeltaMs =
            baseRow && baseRow.panoramaAvgMs !== null && row.panoramaAvgMs !== null
                ? row.panoramaAvgMs - baseRow.panoramaAvgMs
                : null;
        row.checks = [];
        row.status = "INFO";

        grouped.get(row.label).forEach((run, i) => {
            const issues = validateRun(run, budget, { allowCustomReplay });
            if (!issues.length) return;
            const msg = row.label + " run " + (i + 1) + ": " + issues.join(", ");
            row.checks.push(msg);
            failures.push(msg);
            row.status = "INCOMPLETE";
        });
        if (row.runs < minRuns) {
            const msg = `${row.label}: only ${row.runs} run(s), minimum required is ${minRuns}`;
            row.checks.push(msg);
            failures.push(msg);
            row.status = "FAIL";
        }
        if (row.label === "BASE_GAME") {
            if (row.status === "INFO") row.status = "BASE";
            continue;
        }

        const limit = budget.budgets?.[row.label] || budget.budgets?.FEATURE_DEFAULT;
        if (!limit) continue;

        const rowFails = [];
        if (row.jsAvgMs !== null && limit.jsAvgMs !== undefined && row.jsAvgMs > limit.jsAvgMs) {
            rowFails.push(`JS avg ${fmt(row.jsAvgMs)}ms > ${fmt(limit.jsAvgMs)}ms`);
        }
        if (row.jsP99Ms !== null && limit.jsP99Ms !== undefined && row.jsP99Ms > limit.jsP99Ms) {
            rowFails.push(`JS p99 ${fmt(row.jsP99Ms)}ms > ${fmt(limit.jsP99Ms)}ms`);
        }
        if (
            row.jsMax1sP95Ms !== null &&
            limit.jsMax1sP95Ms !== undefined &&
            row.jsMax1sP95Ms > limit.jsMax1sP95Ms
        ) {
            rowFails.push(`JS 1s-p95 ${fmt(row.jsMax1sP95Ms)}ms > ${fmt(limit.jsMax1sP95Ms)}ms`);
        }
        if (
            row.panoramaDeltaMs !== null &&
            limit.panoramaAvgDeltaMs !== undefined &&
            row.panoramaDeltaMs > limit.panoramaAvgDeltaMs
        ) {
            rowFails.push(
                `PanoramaUI delta +${fmt(row.panoramaDeltaMs)}ms > +${fmt(limit.panoramaAvgDeltaMs)}ms`
            );
        }

        if (rowFails.length) {
            row.checks.push(...rowFails);
            for (const f of rowFails) failures.push(`${row.label}: ${f}`);
            row.status = "FAIL";
        } else if (row.status === "INFO") {
            row.status = "PASS";
        }
    }

    if (
        buildInfo.error ||
        !baseRow ||
        baseRow.status !== "BASE" ||
        !grouped.has("T0_DEFAULTS") ||
        !grouped.has("USER_FULL")
    ) {
        for (const row of rows) {
            if (row.status === "PASS") {
                row.status =
                    !baseRow && !requireBaseGame && !buildInfo.error ? "INFO" : "INCOMPLETE";
            }
        }
    }

    const buildSuffix = buildInfo.build ? `, build \`${buildInfo.build}\`` : "";
    const lines = [
        `### Replay Benchmark (\`${budget.replay?.demo || "unknown"}\`, tick \`${budget.replay?.tick ?? "?"}\`, slot \`#${budget.replay?.playerSlot ?? "?"}\`${buildSuffix})`,
        "",
        "| Profile | Runs | VProf FPS | P1 | PanoramaUI avg (delta) | PanoramaUI p99 | JS avg | JS p99 | JS 1s-p95 | Status |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---|"
    ];
    for (const r of rows) {
        const deltaStr =
            r.panoramaDeltaMs === null || r.label === "BASE_GAME"
                ? ""
                : ` (${r.panoramaDeltaMs >= 0 ? "+" : ""}${fmt(r.panoramaDeltaMs)}ms)`;
        lines.push(
            `| \`${r.label}\` | ${r.runs} | ${fmt(r.vprofFps, 1)} | ${fmt(r.vprofP1, 1)} | ${fmtMs(r.panoramaAvgMs)}${deltaStr} | ${fmtMs(r.panoramaP99Ms)} | ${fmtMs(r.jsAvgMs)} | ${fmtMs(r.jsP99Ms)} | ${fmtMs(r.jsMax1sP95Ms)} | **${r.status}** |`
        );
    }
    if (failures.length) {
        lines.push("", "**Incomplete checks or budget violations**");
        for (const f of failures) lines.push(`- ${f}`);
    }

    return {
        passed:
            failures.length === 0 && (baseRow?.status === "BASE" || (!baseRow && !requireBaseGame)),
        build: buildInfo.build,
        rows,
        failures,
        markdown: lines.join("\n")
    };
}

function compareManifests(baselineRuns, candidateRuns, budget, options = {}) {
    const baseEval = evaluateRuns(baselineRuns, budget, options);
    const candEval = evaluateRuns(candidateRuns, budget, options);
    const baseMap = new Map(baseEval.rows.map((r) => [r.label, r]));
    const candMap = new Map(candEval.rows.map((r) => [r.label, r]));
    const labels = [...new Set([...baseMap.keys(), ...candMap.keys()])];

    const diff = (a, b) => (a !== null && b !== null ? b - a : null);
    const rows = labels.map((label) => {
        const a = baseMap.get(label) || null;
        const b = candMap.get(label) || null;
        return {
            label,
            fpsDelta: a && b ? diff(a.vprofFps, b.vprofFps) : null,
            p1Delta: a && b ? diff(a.vprofP1, b.vprofP1) : null,
            panoramaAvgDelta: a && b ? diff(a.panoramaAvgMs, b.panoramaAvgMs) : null,
            panoramaP99Delta: a && b ? diff(a.panoramaP99Ms, b.panoramaP99Ms) : null,
            jsAvgDelta: a && b ? diff(a.jsAvgMs, b.jsAvgMs) : null,
            jsP99Delta: a && b ? diff(a.jsP99Ms, b.jsP99Ms) : null,
            jsMax1sP95Delta: a && b ? diff(a.jsMax1sP95Ms, b.jsMax1sP95Ms) : null,
            baselineStatus: a?.status || "MISSING",
            candidateStatus: b?.status || "MISSING"
        };
    });

    const lines = [
        `### Comparison (\`${baseEval.build || "baseline"}\` -> \`${candEval.build || "candidate"}\`)`,
        "",
        "| Profile | FPS Δ | P1 Δ | PanoramaUI avg Δ | PanoramaUI p99 Δ | JS avg Δ | JS p99 Δ | JS 1s-p95 Δ | Status |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---|"
    ];
    for (const r of rows) {
        lines.push(
            `| \`${r.label}\` | ${fmtDelta(r.fpsDelta, 1)} | ${fmtDelta(r.p1Delta, 1)} | ${fmtDelta(r.panoramaAvgDelta, 2, "ms")} | ${fmtDelta(r.panoramaP99Delta, 2, "ms")} | ${fmtDelta(r.jsAvgDelta, 2, "ms")} | ${fmtDelta(r.jsP99Delta, 2, "ms")} | ${fmtDelta(r.jsMax1sP95Delta, 2, "ms")} | ${r.baselineStatus} -> ${r.candidateStatus} |`
        );
    }

    const pctDelta = (a, b) => (a && b !== null ? `${b - a >= 0 ? "+" : ""}${(((b - a) / a) * 100).toFixed(1)}%` : "n/a");
    const prSummary = [];
    const baseFull = baseMap.get("USER_FULL");
    const candFull = candMap.get("USER_FULL");
    if (baseFull && candFull) {
        prSummary.push(
            "",
            "### PR Summary (`USER_FULL` VProf JS)",
            "",
            "| VProf JS | `origin/main` | PR | Delta |",
            "|---|---:|---:|---:|",
            `| avg | ${fmtMs(baseFull.jsAvgMs, 3)} | ${fmtMs(candFull.jsAvgMs, 3)} | ${pctDelta(baseFull.jsAvgMs, candFull.jsAvgMs)} |`,
            `| active avg | ${fmtMs(baseFull.jsActiveAvgMs, 3)} | ${fmtMs(candFull.jsActiveAvgMs, 3)} | ${pctDelta(baseFull.jsActiveAvgMs, candFull.jsActiveAvgMs)} |`,
            `| p99 | ${fmtMs(baseFull.jsP99Ms, 3)} | ${fmtMs(candFull.jsP99Ms, 3)} | ${pctDelta(baseFull.jsP99Ms, candFull.jsP99Ms)} |`,
            `| max1s p95 | ${fmtMs(baseFull.jsMax1sP95Ms, 3)} | ${fmtMs(candFull.jsMax1sP95Ms, 3)} | ${pctDelta(baseFull.jsMax1sP95Ms, candFull.jsMax1sP95Ms)} |`
        );
    }

    return {
        passed: baseEval.passed && candEval.passed,
        baseline: baseEval,
        candidate: candEval,
        rows,
        markdown: [baseEval.markdown, "", candEval.markdown, "", lines.join("\n"), ...prSummary].join("\n")
    };
}

function main(argv = process.argv.slice(2)) {
    let manifestPath = null;
    let comparePaths = null;
    let budgetPath = DEFAULT_BUDGET_PATH;
    let requireBaseGame = true;
    let allowCustomReplay = false;
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--budget" && argv[i + 1]) {
            budgetPath = path.resolve(argv[++i]);
        } else if (a === "--allow-no-base") {
            requireBaseGame = false;
        } else if (a === "--allow-custom-replay") {
            allowCustomReplay = true;
        } else if (a === "--compare" && argv[i + 1] && argv[i + 2]) {
            comparePaths = [path.resolve(argv[++i]), path.resolve(argv[++i])];
        } else if (!a.startsWith("--") && !manifestPath) {
            manifestPath = path.resolve(a);
        } else {
            throw new Error(`Unknown or incomplete argument: ${a}`);
        }
    }
    const budget = JSON.parse(fs.readFileSync(budgetPath, "utf8"));
    if (comparePaths) {
        const baseRuns = JSON.parse(fs.readFileSync(comparePaths[0], "utf8"));
        const candRuns = JSON.parse(fs.readFileSync(comparePaths[1], "utf8"));
        const result = compareManifests(baseRuns, candRuns, budget, { requireBaseGame, allowCustomReplay });
        console.log(result.markdown);
        return result.passed ? 0 : 1;
    }
    if (!manifestPath) {
        throw new Error(
            "Usage: node tools/bench/evaluate.cjs <manifest.json> [--budget budget.json] [--allow-no-base] [--allow-custom-replay]\n" +
                "       node tools/bench/evaluate.cjs --compare <baseline.json> <candidate.json> [--budget budget.json]"
        );
    }
    const runs = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const result = evaluateRuns(runs, budget, { requireBaseGame, allowCustomReplay });
    console.log(result.markdown);
    return result.passed ? 0 : 1;
}

if (require.main === module) {
    try {
        process.exitCode = main();
    } catch (err) {
        console.error(`[BenchEval] ${err.message}`);
        process.exitCode = 1;
    }
}

module.exports = { parseLastVprof, evaluateRuns, compareManifests, summarizeGroup, main };
