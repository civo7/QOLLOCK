// scripts/combat_audit.js
// =============================================================================
// Honest QOLLOCK performance audit:
//   1. --combat    Dynamic combat simulation (HUD + hud_quickbuy.xml contexts)
//                  flagging real panorama.dll hazards (sync panel.visible reads,
//                  redundant SetImage/style/class writes, lookup misses, idle timers).
//                  No fake "FPS %" or arbitrary heuristic scores.
//   2. --css       HUD CSS X-Ray (text-shadow inside @keyframes, infinite
//                  animations, blur/box-shadow/opacity-mask, large selector buckets).
//   3. --capframex Side-by-side comparison of real client CapFrameX JSON captures.
// =============================================================================

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { silently, counters } = require("./simulator/perf/instrument.js");
const { createProfiledHud } = require("./simulator/perf/profile.js");
const { auditQuickbuy } = require("./audit_runtime_lifecycle.js");

const REPO_ROOT = path.resolve(__dirname, "..");
const STYLES_ROOT = path.join(REPO_ROOT, "panorama", "styles");

function fmt(n, digits = 1) {
    if (!Number.isFinite(n)) return "n/a";
    return Number.isInteger(n) ? String(n) : n.toFixed(digits);
}

function pad(str, len, right = false) {
    const s = String(str);
    if (s.length >= len) return s;
    return right ? " ".repeat(len - s.length) + s : s + " ".repeat(len - s.length);
}

function findCombatHandles(doc) {
    const hud = doc.absRoot.FindChildTraverse("Hud") || doc.root;
    const minimap = hud.FindChildTraverse("hud_minimap");
    let localPlayer = null;
    if (minimap) {
        const count = minimap.GetChildCount();
        for (let i = 0; i < count; i++) {
            const c = minimap.GetChild(i);
            if (c && c.BHasClass("player") && c.BHasClass("client_cone_fov")) {
                localPlayer = c;
                break;
            }
        }
    }
    return {
        hud,
        localPlayer,
        healthLabel: hud.FindChildTraverse("HealthLabel"),
        maxHealthLabel: hud.FindChildTraverse("MaxHealthLabel"),
        ammoLabel: hud.FindChildTraverse("CurrentAmmo"),
        gameTimeLabel: hud.FindChildTraverse("GameTime"),
    };
}

function runCombatAudit({ seconds = 5, healthbar = 0 } = {}) {
    const flags = [];

    // 1. Default-boot idle audit
    const defEnv = createProfiledHud({ enableAll: false, warmupMs: 5000 });
    const defSnap = defEnv.measure(seconds * 1000);
    const defNodes = (defSnap.total.traverseNodes + defSnap.total.classTraverseNodes) / seconds;
    const defCb = defSnap.scheduledCallbacks / seconds;
    if (defCb > 1.5) flags.push(`[RED] Default boot fires ${fmt(defCb)} callbacks/s (expected <= 1.5/s)`);
    if (defNodes > 10) flags.push(`[RED] Default boot walks ${fmt(defNodes)} nodes/s (expected <= 10/s)`);

    // 2. Dynamic combat audit (actively mutating heading, HP, ammo, clock)
    const env = createProfiledHud({
        enableAll: true,
        configOverrides: { HEALTHBAR_TYPE: healthbar },
        warmupMs: 6000,
    });
    let handles = null;
    silently(() => {
        handles = findCombatHandles(env.doc);
        if (handles.maxHealthLabel) handles.maxHealthLabel.text = "1000";
    });

    const stepMs = 50;
    const steps = Math.max(1, Math.round((seconds * 1000) / stepMs));
    const hpCycle = ["1000", "720", "180", "120", "450", "880", "150", "950"];
    const firedBefore = env.clock.stats.fired;
    counters.reset();
    for (let i = 0; i < steps; i++) {
        silently(() => {
            if (handles.localPlayer) {
                const deg = ((i * 6) % 360) - 180;
                handles.localPlayer.style.preTransformRotate2d = `${deg}deg`;
            }
            if (handles.healthLabel && i % 4 === 0) {
                handles.healthLabel.text = hpCycle[Math.floor(i / 4) % hpCycle.length];
            }
            if (handles.ammoLabel && i % 2 === 0) {
                handles.ammoLabel.text = String(30 - (i % 30));
            }
            if (handles.gameTimeLabel && i % 20 === 0) {
                const sec = Math.floor(i / 20);
                handles.gameTimeLabel.text = `10:${String(sec).padStart(2, "0")}`;
            }
        });
        counters.enabled = true;
        try { env.clock.advance(stepMs); }
        finally { counters.enabled = false; }
    }
    const snap = {
        ...counters.snapshot(seconds),
        scheduledCallbacks: env.clock.stats.fired - firedBefore,
    };

    // Real panorama.dll hazards (no heuristic weights)
    const visibleReads = snap.reads.filter(r => r.kind === "propertyReads" && r.property === "visible");
    for (const r of visibleReads) {
        flags.push(`[RED] Sync ApplyStyles hazard: ${r.label} read panel.visible ${fmt(r.count / seconds)}/s (panorama.dll P F2100 -> F0C40)`);
    }
    for (const row of snap.rows) {
        const nodes = (row.traverseNodes + row.classTraverseNodes) / seconds;
        const misses = row.traverseMisses / seconds;
        const kids = row.childrenRequests / seconds;
        const styleSame = row.styleWritesRedundant / seconds;
        const classSame = row.classWritesRedundant / seconds;
        if (styleSame > 0.5) flags.push(`[RED] Redundant style= writes: ${row.label} (${fmt(styleSame)}/s)`);
        if (classSame > 0.5) flags.push(`[WARN] Redundant class= writes: ${row.label} (${fmt(classSame)}/s)`);
        if (misses > 2) flags.push(`[WARN] Hot lookup misses: ${row.label} (${fmt(misses)} misses/s)`);
        if (nodes > 60) flags.push(`[WARN] Hot tree walk: ${row.label} (${fmt(nodes)} nodes/s)`);
        if (kids > 10) flags.push(`[WARN] Hot .Children() allocs: ${row.label} (${fmt(kids)} calls/s)`);
    }

    // 3. Separate V8 context: hud_quickbuy.xml
    const qb = auditQuickbuy({ cycles: 1, active: true });
    const qbFresh = qb.phases[0];
    const qbRedundantImg = qbFresh.images ? (qbFresh.images.calls - qbFresh.images.changed) : 0;
    if (qbRedundantImg > 0) {
        flags.push(`[RED] hud_quickbuy.xml redundant SetImage: ${qbRedundantImg}/${qbFresh.images.calls} calls in ${qbFresh.seconds}s`);
    }
    for (const fail of qb.failures) flags.push(`[RED] hud_quickbuy.xml lifecycle: ${fail}`);

    return {
        seconds,
        healthbar,
        defaultBoot: { cbPerSec: defCb, nodesPerSec: defNodes, pending: defEnv.clock.pendingCount() },
        combat: {
            cbPerSec: snap.scheduledCallbacks / seconds,
            nodesPerSec: (snap.total.traverseNodes + snap.total.classTraverseNodes) / seconds,
            missesPerSec: snap.total.traverseMisses / seconds,
            visibleReadsPerSec: visibleReads.reduce((a, r) => a + r.count, 0) / seconds,
            styleChangedPerSec: snap.total.styleWritesChanged / seconds,
            styleSamePerSec: snap.total.styleWritesRedundant / seconds,
            classChangedPerSec: snap.total.classWritesChanged / seconds,
            classSamePerSec: snap.total.classWritesRedundant / seconds,
            textChangedPerSec: snap.total.textWritesChanged / seconds,
            rows: snap.rows,
            misses: snap.misses.slice(0, 6),
        },
        quickbuy: {
            fired5s: qbFresh.fired,
            nodes5s: qbFresh.operations.traverseNodes + qbFresh.operations.classTraverseNodes,
            images: qbFresh.images,
            hideoutFired5s: qb.phases[1] ? qb.phases[1].fired : 0,
            hideoutNodes5s: qb.phases[1] ? (qb.phases[1].operations.traverseNodes + qb.phases[1].operations.classTraverseNodes) : 0,
        },
        flags,
    };
}

function collectCssFiles(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === "settings" || entry.name === "base") continue;
            collectCssFiles(full, out);
        } else if (entry.name.endsWith(".css")) {
            out.push(full);
        }
    }
    return out;
}

function analyzeCssFile(filePath) {
    const raw = fs.readFileSync(filePath, "utf8");
    const lines = raw.split(/\r?\n/).length;
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "");

    // Extract @keyframes bodies and check for text-shadow inside keyframes
    let keyframes = 0;
    let textShadowInKeyframes = 0;
    const kfRe = /@keyframes\s+[^{]+\{/gi;
    let m;
    while ((m = kfRe.exec(stripped)) !== null) {
        keyframes++;
        let depth = 1;
        let idx = m.index + m[0].length;
        while (idx < stripped.length && depth > 0) {
            if (stripped[idx] === "{") depth++;
            else if (stripped[idx] === "}") depth--;
            idx++;
        }
        const body = stripped.slice(m.index + m[0].length, idx - 1);
        const tsMatches = body.match(/\btext-shadow\s*:/gi);
        if (tsMatches) textShadowInKeyframes += tsMatches.length;
    }

    const infiniteAnim = (stripped.match(/animation-iteration-count\s*:\s*infinite\b/gi) || []).length;
    const textShadow = (stripped.match(/\btext-shadow\s*:/gi) || []).length;
    const blur = (stripped.match(/\bblur\s*\(/gi) || []).length;
    const boxShadow = (stripped.match(/\bbox-shadow\s*:/gi) || []).length;
    const opacityMask = (stripped.match(/\bopacity-mask\s*:/gi) || []).length;

    // Count rightmost selector tokens (#id / .class) outside @keyframes
    const tokenCounts = new Map();
    const selRe = /([^{};@]+)\{/g;
    while ((m = selRe.exec(stripped)) !== null) {
        const header = m[1].trim();
        if (!header || /^\d+%$|^from$|^to$/i.test(header)) continue;
        for (const part of header.split(",")) {
            const tokens = part.trim().match(/[#.][A-Za-z0-9_-]+/g);
            if (!tokens || tokens.length === 0) continue;
            const subject = tokens[tokens.length - 1];
            tokenCounts.set(subject, (tokenCounts.get(subject) || 0) + 1);
        }
    }
    let worstSubject = null;
    for (const [token, count] of tokenCounts) {
        if (!worstSubject || count > worstSubject.count) worstSubject = { token, count };
    }

    return {
        relPath: path.relative(REPO_ROOT, filePath).split(path.sep).join("/"),
        lines,
        keyframes,
        textShadowInKeyframes,
        infiniteAnim,
        textShadow,
        blur,
        boxShadow,
        opacityMask,
        worstSubject,
    };
}

function runCssXray() {
    const files = collectCssFiles(STYLES_ROOT).map(analyzeCssFile);
    const hotspots = files
        .filter(f => f.textShadowInKeyframes > 0 || f.infiniteAnim > 0 || f.blur > 0 ||
            (f.worstSubject && f.worstSubject.count > 40) || f.lines > 500)
        .sort((a, b) => (b.textShadowInKeyframes * 20 + b.infiniteAnim * 15 + b.blur * 10 + b.lines * 0.05) -
            (a.textShadowInKeyframes * 20 + a.infiniteAnim * 15 + a.blur * 10 + a.lines * 0.05));

    const flags = [];
    for (const f of hotspots) {
        if (f.textShadowInKeyframes > 0) {
            flags.push(`[WARN] CSS keyframe text-shadow (${f.textShadowInKeyframes}x) in ${f.relPath}`);
        }
        if (f.worstSubject && f.worstSubject.count > 80) {
            flags.push(`[WARN] High selector bucket (${f.worstSubject.count}x ${f.worstSubject.token}) in ${f.relPath}`);
        }
    }
    return { totalFiles: files.length, hotspots: hotspots.slice(0, 12), flags };
}

function percentile(sorted, p) {
    if (!sorted.length) return NaN;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
}

function parseCapFrameX(filePath) {
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    const data = JSON.parse(raw);
    const run = data.Runs && data.Runs[0];
    if (!run || !run.CaptureData) throw new Error(`Invalid CapFrameX JSON: ${filePath}`);
    const cd = run.CaptureData;
    const ft = cd.MsBetweenPresents || [];
    const times = cd.TimeInSeconds || [];
    const cpu = cd.CpuActive || cd.CpuBusy || cd.MsBetweenSimulationStart || [];
    const gpu = cd.GpuActive || cd.GpuBusy || [];
    const sorted = [...ft].sort((a, b) => a - b);
    const avgFt = ft.reduce((a, b) => a + b, 0) / (ft.length || 1);
    const avgCpu = cpu.length ? cpu.reduce((a, b) => a + b, 0) / cpu.length : NaN;
    const avgGpu = gpu.length ? gpu.reduce((a, b) => a + b, 0) / gpu.length : NaN;

    const top1Count = Math.max(1, Math.round(sorted.length * 0.01));
    const top01Count = Math.max(1, Math.round(sorted.length * 0.001));
    const low1Ft = sorted.slice(-top1Count).reduce((a, b) => a + b, 0) / top1Count;
    const low01Ft = sorted.slice(-top01Count).reduce((a, b) => a + b, 0) / top01Count;

    const bySecond = new Map();
    for (let i = 0; i < ft.length; i++) {
        const sec = Math.floor(times[i] || 0);
        let b = bySecond.get(sec);
        if (!b) { b = { sum: 0, n: 0, max: 0 }; bySecond.set(sec, b); }
        b.sum += ft[i];
        b.n++;
        if (ft[i] > b.max) b.max = ft[i];
    }

    return {
        file: path.basename(filePath),
        path: filePath,
        comment: (data.Info && data.Info.Comment) || "",
        frames: ft.length,
        avgFps: 1000 / avgFt,
        avgFt,
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        p999: percentile(sorted, 99.9),
        low1Fps: 1000 / low1Ft,
        low01Fps: 1000 / low01Ft,
        over25ms: ft.filter(x => x > 25).length,
        avgCpu,
        avgGpu,
        bySecond,
    };
}

function runCapFrameXCompare(explicitFiles = []) {
    let files = explicitFiles.filter(Boolean);
    if (files.length < 2) {
        const dir = path.join(os.homedir(), "Documents", "CapFrameX", "Captures");
        if (!fs.existsSync(dir)) return { skipped: `No CapFrameX directory at ${dir}` };
        const entries = fs.readdirSync(dir)
            .filter(name => /^CapFrameX-.*\.json$/i.test(name))
            .map(name => {
                const full = path.join(dir, name);
                return { full, mtime: fs.statSync(full).mtimeMs };
            })
            .sort((a, b) => a.mtime - b.mtime);
        if (entries.length < 2) return { skipped: `Found fewer than 2 captures in ${dir}` };
        files = [entries[entries.length - 2].full, entries[entries.length - 1].full];
    }
    const base = parseCapFrameX(files[0]);
    const cand = parseCapFrameX(files[1]);
    const seconds = [...new Set([...base.bySecond.keys(), ...cand.bySecond.keys()])]
        .sort((a, b) => a - b)
        .filter(sec => base.bySecond.has(sec) && cand.bySecond.has(sec))
        .map(sec => {
            const b = base.bySecond.get(sec);
            const c = cand.bySecond.get(sec);
            const bFps = 1000 / (b.sum / b.n);
            const cFps = 1000 / (c.sum / c.n);
            return { sec, bFps, cFps, dFps: cFps - bFps, bMax: b.max, cMax: c.max, dMax: c.max - b.max };
        });
    return { base, cand, seconds };
}

function printCombatReport(r) {
    console.log("================================================================================");
    console.log(`1. DYNAMIC COMBAT AUDIT (${r.seconds}s live mutation, HEALTHBAR_TYPE=${r.healthbar}, NO fake FPS weights)`);
    console.log("================================================================================");
    console.log(`Default boot (all optional OFF): ${fmt(r.defaultBoot.cbPerSec)} cb/s, ${fmt(r.defaultBoot.nodesPerSec)} nodes/s, ${r.defaultBoot.pending} pending timers`);
    console.log(`Active combat (expanded HUD)   : ${fmt(r.combat.cbPerSec)} cb/s, ${fmt(r.combat.nodesPerSec)} nodes/s, ${fmt(r.combat.missesPerSec)} misses/s, ${fmt(r.combat.visibleReadsPerSec)} visibleR/s`);
    console.log(`Combat mutations/s             : style±=${fmt(r.combat.styleChangedPerSec)} style==${fmt(r.combat.styleSamePerSec)} | class±=${fmt(r.combat.classChangedPerSec)} class==${fmt(r.combat.classSamePerSec)} | text±=${fmt(r.combat.textChangedPerSec)}`);
    console.log(`QuickBuy context (5s active)   : ${r.quickbuy.fired5s} ticks, ${r.quickbuy.nodes5s} nodes, SetImage=${r.quickbuy.images.changed}/${r.quickbuy.images.calls} changed/calls (hideout: ${r.quickbuy.hideoutFired5s} ticks, ${r.quickbuy.hideoutNodes5s} nodes)`);
    console.log("");
    console.log(`  ${pad("owner", 30)} ${pad("cb/s", 6, true)} ${pad("nodes/s", 8, true)} ${pad("miss/s", 7, true)} ${pad("style±", 7, true)} ${pad("style=", 7, true)} ${pad("class±", 7, true)} ${pad("class=", 7, true)} ${pad("text±", 6, true)}`);
    const sortedRows = [...r.combat.rows]
        .sort((a, b) => (b.calls + b.traverseNodes + b.styleWritesChanged * 5) - (a.calls + a.traverseNodes + a.styleWritesChanged * 5))
        .slice(0, 14);
    for (const row of sortedRows) {
        const s = r.seconds;
        console.log(
            `  ${pad(row.label, 30)} ${pad(fmt(row.calls / s), 6, true)} ${pad(fmt((row.traverseNodes + row.classTraverseNodes) / s), 8, true)} ` +
            `${pad(fmt(row.traverseMisses / s), 7, true)} ${pad(fmt(row.styleWritesChanged / s), 7, true)} ` +
            `${pad(fmt(row.styleWritesRedundant / s), 7, true)} ${pad(fmt(row.classWritesChanged / s), 7, true)} ` +
            `${pad(fmt(row.classWritesRedundant / s), 7, true)} ${pad(fmt(row.textWritesChanged / s), 6, true)}`
        );
    }
    console.log("");
    if (r.flags.length === 0) console.log("  RED FLAGS: NONE (clean across default boot, dynamic combat, and hud_quickbuy.xml)");
    else for (const flag of r.flags) console.log(`  ${flag}`);
}

function printCssReport(r) {
    console.log("\n================================================================================");
    console.log(`2. HUD CSS X-RAY (${r.totalFiles} match HUD stylesheets; excludes settings/ and base/)`);
    console.log("================================================================================");
    console.log(`  ${pad("stylesheet", 54)} ${pad("lines", 6, true)} ${pad("kf", 4, true)} ${pad("kf-ts", 6, true)} ${pad("inf", 4, true)} ${pad("blur", 5, true)} ${pad("bucket", 18, true)}`);
    for (const f of r.hotspots) {
        const bucket = f.worstSubject ? `${f.worstSubject.count}x ${f.worstSubject.token.slice(0, 12)}` : "-";
        console.log(
            `  ${pad(f.relPath.replace(/^panorama\/styles\//, ""), 54)} ${pad(f.lines, 6, true)} ` +
            `${pad(f.keyframes, 4, true)} ${pad(f.textShadowInKeyframes, 6, true)} ${pad(f.infiniteAnim, 4, true)} ` +
            `${pad(f.blur, 5, true)} ${pad(bucket, 18, true)}`
        );
    }
    if (r.flags.length) {
        console.log("");
        for (const flag of r.flags) console.log(`  ${flag}`);
    }
}

function printCapFrameXReport(r) {
    console.log("\n================================================================================");
    console.log("3. CAPFRAMEX REAL CLIENT COMPARISON");
    console.log("================================================================================");
    if (r.skipped) {
        console.log(`  Skipped: ${r.skipped}`);
        return;
    }
    const { base, cand } = r;
    console.log(`  Baseline : ${base.file} (${base.frames} frames)`);
    console.log(`  Candidate: ${cand.file} (${cand.frames} frames)`);
    console.log("");
    const rows = [
        ["Avg FPS", base.avgFps, cand.avgFps, ""],
        ["Avg frametime (ms)", base.avgFt, cand.avgFt, "ms"],
        ["1% low avg FPS", base.low1Fps, cand.low1Fps, ""],
        ["0.1% low avg FPS", base.low01Fps, cand.low01Fps, ""],
        ["P95 frametime (ms)", base.p95, cand.p95, "ms"],
        ["P99 frametime (ms)", base.p99, cand.p99, "ms"],
        ["P99.9 frametime (ms)", base.p999, cand.p999, "ms"],
        ["Frames > 25 ms", base.over25ms, cand.over25ms, ""],
        ["CpuActive avg (ms)", base.avgCpu, cand.avgCpu, "ms"],
        ["GpuActive avg (ms)", base.avgGpu, cand.avgGpu, "ms"],
    ];
    console.log(`  ${pad("metric", 22)} ${pad("baseline", 10, true)} ${pad("candidate", 10, true)} ${pad("delta", 10, true)}`);
    for (const [name, b, c] of rows) {
        const d = c - b;
        const sign = d > 0 ? "+" : "";
        console.log(`  ${pad(name, 22)} ${pad(fmt(b, 2), 10, true)} ${pad(fmt(c, 2), 10, true)} ${pad(Number.isFinite(d) ? `${sign}${fmt(d, 2)}` : "n/a", 10, true)}`);
    }
    const worstSpikes = [...r.seconds].sort((a, b) => Math.abs(b.dMax) - Math.abs(a.dMax)).slice(0, 5);
    if (worstSpikes.length) {
        console.log("\n  Largest per-second max-frametime deltas:");
        for (const s of worstSpikes) {
            const signFps = s.dFps >= 0 ? "+" : "";
            const signMax = s.dMax >= 0 ? "+" : "";
            console.log(`    s${pad(s.sec, 2)} : FPS ${fmt(s.bFps, 1)} -> ${fmt(s.cFps, 1)} (${signFps}${fmt(s.dFps, 1)}) | maxFt ${fmt(s.bMax, 1)} -> ${fmt(s.cMax, 1)} ms (${signMax}${fmt(s.dMax, 1)} ms)`);
        }
    }
}

function main(argv) {
    let wantCombat = false;
    let wantCss = false;
    let wantCfx = false;
    let seconds = 5;
    let healthbar = 0;
    const cfxFiles = [];
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--combat") wantCombat = true;
        else if (arg === "--css") wantCss = true;
        else if (arg === "--capframex") wantCfx = true;
        else if (arg === "--seconds") seconds = Number(argv[++i]) || 5;
        else if (arg === "--healthbar") healthbar = Number(argv[++i]) || 0;
        else if (!arg.startsWith("--")) cfxFiles.push(arg);
        else throw new Error(`Unknown option: ${arg}`);
    }
    if (!wantCombat && !wantCss && !wantCfx) {
        wantCombat = true;
        wantCss = true;
        wantCfx = true;
    }
    if (wantCombat) printCombatReport(runCombatAudit({ seconds, healthbar }));
    if (wantCss) printCssReport(runCssXray());
    if (wantCfx) printCapFrameXReport(runCapFrameXCompare(cfxFiles));
}

if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { runCombatAudit, runCssXray, runCapFrameXCompare };
