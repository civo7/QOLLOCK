#!/usr/bin/env node
"use strict";

// Combined contributor & CI PR gate:
//   1. npm test (unless --perf-only)
//   2. compare_hud_refs.js (<base> vs working-tree/HEAD on the tracked HUD tree)
//   3. audit_runtime_lifecycle.js (--cycles 3)
// Prints a Markdown table ready to paste into a PR or GitHub Step Summary.

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
    const opts = {
        base: null,
        after: "working-tree",
        seconds: 10,
        perfOnly: false,
        markdownOut: null
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--base" && argv[i + 1]) opts.base = argv[++i];
        else if (a === "--after" && argv[i + 1]) opts.after = argv[++i];
        else if (a === "--seconds" && argv[i + 1]) opts.seconds = Number(argv[++i]);
        else if (a === "--perf-only") opts.perfOnly = true;
        else if (a === "--markdown-out" && argv[i + 1]) opts.markdownOut = argv[++i];
        else throw new Error(`Unknown or incomplete argument: ${a}`);
    }
    if (!Number.isFinite(opts.seconds) || opts.seconds <= 0) {
        throw new Error("--seconds must be a positive number");
    }
    return opts;
}

function refExists(ref) {
    const res = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
        cwd: ROOT,
        stdio: "ignore"
    });
    return res.status === 0;
}

function resolveBase(explicit) {
    if (explicit) return explicit;
    for (const candidate of ["origin/main", "main", "HEAD~1", "HEAD"]) {
        if (refExists(candidate)) return candidate;
    }
    return "HEAD";
}

function fmt(n) {
    if (!Number.isFinite(n)) return "n/a";
    return Math.abs(n) >= 100 || Number.isInteger(n) ? n.toFixed(1) : n.toFixed(2);
}

function fmtDelta(before, after) {
    if (!Number.isFinite(before) || !Number.isFinite(after)) return "n/a";
    const diff = after - before;
    const sign = diff > 0 ? "+" : "";
    if (before === 0) return diff === 0 ? "0" : `${sign}${fmt(diff)}`;
    const pct = (diff / before) * 100;
    return `${sign}${fmt(diff)} (${sign}${pct.toFixed(1)}%)`;
}

function main(argv = process.argv.slice(2)) {
    const opts = parseArgs(argv);
    const baseRef = resolveBase(opts.base);

    if (!opts.perfOnly) {
        const testRes = process.platform === "win32"
            ? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm test"], { cwd: ROOT, stdio: "inherit" })
            : spawnSync("npm", ["test"], { cwd: ROOT, stdio: "inherit" });
        if (testRes.status !== 0) {
            process.exitCode = testRes.status || 1;
            return;
        }
    }

    const compareRaw = execFileSync(
        process.execPath,
        [
            path.join(__dirname, "compare_hud_refs.js"),
            "--before", baseRef,
            "--after", opts.after,
            "--expanded",
            "--seconds", String(opts.seconds),
            "--json"
        ],
        { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    );
    const cmp = JSON.parse(compareRaw);

    const lifecycleRaw = execFileSync(
        process.execPath,
        [path.join(__dirname, "audit_runtime_lifecycle.js"), "--cycles", "3", "--json"],
        { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
    );
    const life = JSON.parse(lifecycleRaw);
    const lifecycleFailures = Object.values(life.results || {}).flatMap(r => r.failures || []);

    const failures = [];
    if (!cmp.comparison.validInputs) {
        failures.push(`compare_hud_refs invalidInputs: ${cmp.comparison.issues.join("; ")}`);
    }
    if (cmp.comparison.issues.length > 0) {
        failures.push(`compare_hud_refs issues: ${cmp.comparison.issues.join("; ")}`);
    }
    if (cmp.comparison.coverage.removed.length > 0) {
        failures.push(`disabled/removed owners vs ${baseRef}: ${cmp.comparison.coverage.removed.join(", ")}`);
    }
    if (lifecycleFailures.length > 0) {
        failures.push(`lifecycle audit failures: ${lifecycleFailures.join("; ")}`);
    }

    const metrics = [
        ["nodes", "Traverse nodes/s"],
        ["lookups", "Traverse calls/s"],
        ["getChildRequests", "GetChild/s"],
        ["getParentRequests", "GetParent/s"],
        ["isValidRequests", "IsValid/s"],
        ["childrenRequests", "Children()/s"],
        ["changedStyles", "Style writes (changed)/s"],
        ["redundantStyles", "Style writes (redundant)/s"]
    ];

    const lines = [
        `### Offline HUD Performance Diff (\`${baseRef}\` \`${cmp.before.source.commit.slice(0, 8)}\` -> \`${opts.after}\`, ${opts.seconds}s expanded)`,
        "",
        `- **Enabled owners:** ${cmp.before.enabledEnd.length} -> ${cmp.after.enabledEnd.length}` +
            (cmp.comparison.coverage.added.length ? ` (+${cmp.comparison.coverage.added.join(", ")})` : "") +
            (cmp.comparison.coverage.removed.length ? ` (-${cmp.comparison.coverage.removed.join(", ")})` : ""),
        `- **Lifecycle audit (3 cycles):** ${lifecycleFailures.length === 0 ? "PASS (0 failures)" : `FAIL (${lifecycleFailures.length})`}`,
        `- **Gate status:** ${failures.length === 0 ? "**PASS**" : "**FAIL**"}`,
        "",
        "| Metric | Before | After | Delta |",
        "| --- | ---: | ---: | ---: |"
    ];
    for (const [key, label] of metrics) {
        const pair = cmp.comparison.rates[key];
        if (!pair) continue;
        lines.push(`| ${label} | ${fmt(pair.before)} | ${fmt(pair.after)} | ${fmtDelta(pair.before, pair.after)} |`);
    }
    if (failures.length > 0) {
        lines.push("", "**Failures**");
        for (const f of failures) lines.push(`- ${f}`);
    }

    const markdown = lines.join("\n") + "\n";
    process.stdout.write("\n" + markdown);
    if (opts.markdownOut) {
        fs.appendFileSync(opts.markdownOut, markdown, "utf8");
    }
    if (failures.length > 0) {
        process.exitCode = 1;
    }
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error(`[check:pr] ${err.message}`);
        process.exitCode = 1;
    }
}

module.exports = { main };
