// Offline lookup trace of production HUD JavaScript over a captured panel tree.
// Native execution time, layout, rendering and gameplay are not simulated.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createProfiledHud } = require("./simulator/perf/profile.js");
const { collectProfile, parseConfigOverrides } = require("./profile_hud.js");
const { loadXmlEvidence, indexEvidence, sourceStatus } = require("./capture_sources");

const DEFAULT_CAPTURE = path.join(__dirname, "..", "tests", "fixtures", "hud", "2026-10-03-hero-testing.json");
const EVENT_LIMIT = 10000;
const MAX_CALL_SITES = 2048;

function parseArgs(args = process.argv.slice(2)) {
    const opts = {
        feature: null, seconds: 10, warmupMs: 8000, capturePath: DEFAULT_CAPTURE,
        verbose: false, json: false, includeEvents: false, includeSites: false, enableAll: true, configOverrides: {},
        vanilla: null,
    };
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        const value = () => {
            const v = args[++i];
            if (!v || v.startsWith("--")) throw new Error(`missing value for ${a}`);
            return v;
        };
        if (a === "--all") continue;
        if (a === "--verbose" || a === "-v") opts.verbose = true;
        else if (a === "--json") opts.json = true;
        else if (a === "--events") opts.includeEvents = true;
        else if (a === "--sites") opts.includeSites = true;
        else if (a === "--defaults") opts.enableAll = false;
        else if (a === "--capture") opts.capturePath = value();
        else if (a === "--vanilla") opts.vanilla = value();
        else if (a === "--seconds") opts.seconds = Number(value());
        else if (a === "--warmup") opts.warmupMs = Number(value()) * 1000;
        else if (a === "--enable") Object.assign(opts.configOverrides, parseConfigOverrides(value()));
        else if (!a.startsWith("-") && !opts.feature) opts.feature = a;
        else throw new Error(`unknown argument: ${a}`);
    }
    if (!Number.isFinite(opts.seconds) || opts.seconds <= 0 || opts.seconds > 120) {
        throw new Error("--seconds must be greater than 0 and at most 120");
    }
    if (!Number.isFinite(opts.warmupMs) || opts.warmupMs < 0 || opts.warmupMs > 120000) {
        throw new Error("--warmup must be between 0 and 120 seconds");
    }
    return opts;
}

function matchesLabel(label, feature) {
    if (!feature) return true;
    return label === feature || label.replace(/^(mf:|feat:|loop:)/, "") === feature;
}

// Child-index paths distinguish anonymous panels and duplicate IDs. Breadcrumbs
// alone can be identical for two different search roots or results.
function panelPath(panel) {
    const parts = [];
    for (let current = panel; current; current = current._parent) {
        parts.unshift(current._parent ? current._parent._children.indexOf(current) : 0);
    }
    return parts.join("/");
}

function sourceFrames() {
    return String(new Error().stack).replace(/\\/g, "/").split("\n")
        .flatMap(line => {
            const match = line.match(/\b(panorama\/scripts\/[^\r\n]+:\d+:\d+)\)?$/);
            return match ? [match[1]] : [];
        }).slice(0, 4);
}

// Called after HUD construction/warm-up. Callbacks read the virtual clock at
// execution time; no fixed time slicing or rounded-up sample duration.
function collectTrace(hud, { seconds, feature = null, xmlEvidence = [], includeEvents = true, includeSites = false, eventLimit = EVENT_LIMIT }) {
    if (!Number.isInteger(eventLimit) || eventLimit < 0) throw new Error("trace event limit must be a nonnegative integer");
    const counters = hud.counters;
    const events = [];
    const byFeature = new Map(), bySearch = new Map(), bySite = new Map();
    let omittedEvents = 0, omittedSiteEvents = 0, observerErrors = 0;
    const observerErrorMessages = [];
    const startMs = hud.clock.now();
    const hooks = ["onTraverse", "onClassTraverse", "onFindChild"];
    const previous = hooks.map(key => counters[key]);
    const observe = e => {
        const label = e.label || "<unattributed>";
        if (!matchesLabel(label, feature)) return;
        const target = e.type === "FindChildrenWithClassTraverse" ? "." + e.target : e.target;
        const found = !!e.found;
        const hudRootSearch = e.type !== "FindChild" && (e.rootPanel === hud.doc.root || e.rootPanel === hud.doc.absRoot);
        let row = byFeature.get(label);
        if (!row) {
            row = { feature: label, calls: 0, visits: 0, misses: 0,
                hudRootMisses: 0, missedTargets: Object.create(null), foundTargets: Object.create(null) };
            byFeature.set(label, row);
        }
        row.calls++;
        row.visits += e.visited;
        if (!found) {
            row.misses++;
            if (hudRootSearch) row.hudRootMisses++;
            row.missedTargets[target] = (row.missedTargets[target] || 0) + 1;
        }
        try {
            const searchRootUid = e.rootPanel._uid;
            const key = JSON.stringify([label, e.type, target, searchRootUid]);
            let search = bySearch.get(key);
            if (!search) {
                search = { feature: label, type: e.type, target, searchRootUid, searchRoot: e.rootPanel.getBreadcrumbs(),
                    searchRootPath: panelPath(e.rootPanel), calls: 0, visits: 0, misses: 0 };
                bySearch.set(key, search);
            }
            search.calls++;
            search.visits += e.visited;
            if (!found) search.misses++;
            const frames = includeSites ? sourceFrames() : null;
            if (frames) {
                const siteKey = JSON.stringify([label, e.type, frames]);
                let site = bySite.get(siteKey);
                if (!site && bySite.size < MAX_CALL_SITES) {
                    site = { feature: label, type: e.type, frames, calls: 0, visits: 0, misses: 0 };
                    bySite.set(siteKey, site);
                }
                if (site) {
                    site.calls++;
                    site.visits += e.visited;
                    if (!found) site.misses++;
                } else omittedSiteEvents++;
            }
            const resultPath = found ? panelPath(e.found) : null;
            const resultBreadcrumbs = found ? e.found.getBreadcrumbs() : null;
            if (found) row.foundTargets[target] = { path: resultBreadcrumbs, resultPath, resultUid: e.found._uid, visits: e.visited };
            if (!includeEvents) return;
            if (events.length >= eventLimit) { omittedEvents++; return; }
            const results = e.results || (found ? [e.found] : []);
            events.push({
                t: (hud.clock.now() - startMs) / 1000, feature: label, type: e.type, target,
                found, matches: e.matches, visited: e.visited, hudRootSearch,
                searchRoot: e.rootPanel.getBreadcrumbs(), searchRootPath: panelPath(e.rootPanel), searchRootUid,
                resultBreadcrumbs, resultPath, resultUid: found ? e.found._uid : null,
                resultPaths: results.map(panelPath), results: results.map(panel => panel.getBreadcrumbs()),
                resultUids: results.map(panel => panel._uid),
                ...(frames ? { frames } : {}),
            });
        } catch (error) {
            observerErrors++;
            if (observerErrorMessages.length < 10) observerErrorMessages.push(String(error?.message || error));
        }
    };
    for (const key of hooks) counters[key] = observe;
    let profile;
    try { profile = collectProfile(hud, seconds); }
    finally { hooks.forEach((key, i) => { counters[key] = previous[i]; }); }
    if (observerErrors) profile.validity.issues.push("lookup trace observer failures; details are incomplete");
    const xmlIndex = indexEvidence(xmlEvidence);
    const searches = [...bySearch.values()].sort((a, b) => b.visits - a.visits).map(row => {
        const kind = row.type === "FindChildrenWithClassTraverse" ? "class" : "id";
        const token = kind === "class" ? row.target.slice(1) : row.target;
        const evidence = xmlIndex.get(kind + ":" + token) || [];
        return { ...row, sourceStatus: sourceStatus(evidence), xmlEvidence: evidence };
    });
    return {
        ...profile,
        scope: "offline simulated lookup operations; no native timings or FPS",
        selection: "label filter only; other enabled features remain running",
        seconds: (hud.clock.now() - startMs) / 1000,
        totalPanels: hud.tree.panels, meta: hud.meta, notes: hud.tree.notes,
        features: [...byFeature.values()].sort((a, b) => b.visits - a.visits).map(row => ({
            ...row, callsPerSec: row.calls / seconds, visitsPerSec: row.visits / seconds,
            missesPerSec: row.misses / seconds,
        })),
        ...(includeEvents ? { events } : {}),
        ...(includeSites ? { callSites: [...bySite.values()].sort((a, b) => b.visits - a.visits) } : {}),
        traceCoverage: {
            events: { requested: includeEvents, limit: includeEvents ? eventLimit : 0, retained: events.length, omitted: omittedEvents },
            callSites: { requested: includeSites, limit: includeSites ? MAX_CALL_SITES : 0, retained: bySite.size, omittedEvents: omittedSiteEvents },
            observerErrors: { count: observerErrors, messages: observerErrorMessages },
        },
        searches,
    };
}

function reportText(result, verbose) {
    const out = ["QOLLOCK OFFLINE HUD LOOKUP TRACE", result.scope, result.selection,
        `Tree: ${result.totalPanels} panels; sample: ${result.seconds}s; warm-up: ${result.meta.warmupMs / 1000}s`,
        `Config: ${result.meta.configMode}; enabled: ${result.enabledStart.length} -> ${result.enabledEnd.length}`];
    for (const note of result.notes) out.push(`NOTE: ${note}`);
    if (verbose) for (const e of result.events || []) {
        out.push(`[T=${e.t.toFixed(3)}s] [${e.feature}] ${e.type}(${JSON.stringify(e.target)}) ` +
            `${e.found ? "FOUND" : "MISS"}; ${e.visited} model visits`,
        `  Under: ${e.searchRoot}`);
        if (e.resultBreadcrumbs) out.push(`  Result: ${e.resultBreadcrumbs}`);
    }
    if (result.traceCoverage.events.omitted) out.push(`Omitted ${result.traceCoverage.events.omitted} events from the retained prefix. Aggregates cover the full window.`);
    if (result.callSites) {
        out.push("", "TOP LOOKUP CALL SITES (modeled visits)");
        for (const site of result.callSites.slice(0, 20)) out.push(
            `${site.feature} ${site.type}: ${(site.visits / result.seconds).toFixed(1)} visits/s; ${site.frames.join(" <- ") || "source frame unavailable"}`);
        if (result.traceCoverage.callSites.omittedEvents) out.push(`Omitted ${result.traceCoverage.callSites.omittedEvents} events from call-site details.`);
    }
    out.push("", "FEATURE                             LOOKUPS/S     VISITS/S     MISSES/S");
    for (const r of result.features) {
        out.push(`${r.feature.padEnd(35)} ${r.callsPerSec.toFixed(1).padStart(9)} ` +
            `${r.visitsPerSec.toFixed(1).padStart(12)} ${r.missesPerSec.toFixed(1).padStart(12)}`);
        for (const [target, count] of Object.entries(r.missedTargets)) {
            out.push(`  Missed in simulated searches: ${target} (${(count / result.seconds).toFixed(1)}/s)`);
        }
    }
    if (!result.features.length) out.push("No lookup events for this label in this window; this does not establish performance.");
    out.push("", "TOP SEARCH SCOPES (modeled visits, not native timings)");
    for (const search of result.searches.slice(0, 10)) {
        out.push(`${search.feature} ${search.type}(${JSON.stringify(search.target)}): ` +
            `${(search.visits / result.seconds).toFixed(1)} visits/s; ${(search.misses / result.seconds).toFixed(1)} misses/s`,
        `  Under [${search.searchRootPath}]: ${search.searchRoot}`);
        if (search.misses) {
            out.push(`  ${search.sourceStatus}; missing in this simulated scope/state, not proof of native absence.`);
            for (const symbol of search.xmlEvidence.slice(0, 2)) out.push(`  ${symbol.evidence}: ${symbol.file}:${symbol.line}`);
        }
    }
    out.push("", "Misses are investigation candidates, not proof of invalid IDs or memory leaks.");
    for (const error of result.callbackErrors) out.push(`CALLBACK ERROR @${error.atMs}ms: ${error.message}`);
    if (result.meta.wrapperErrors.count) out.push(`WRAPPED CALLBACK FAILURES (including warm-up/recovered): ${result.meta.wrapperErrors.count}; inspect meta.wrapperErrors.`);
    for (const issue of result.validity.issues) out.push(`INVALID FOR OPTIMIZATION INFERENCE: ${issue}`);
    return out.join("\n");
}

function main() {
    try {
        const opts = parseArgs();
        const capturedTree = JSON.parse(fs.readFileSync(opts.capturePath, "utf8"));
        const hud = createProfiledHud({
            capturedTree, warmupMs: opts.warmupMs,
            enableAll: opts.enableAll, configOverrides: opts.configOverrides,
        });
        const result = collectTrace(hud, { ...opts,
            includeEvents: opts.includeEvents || (!opts.json && (opts.verbose || !!opts.feature)),
            xmlEvidence: loadXmlEvidence({ vanilla: opts.vanilla }) });
        result.xmlScope = opts.vanilla ? "QOLLOCK and extracted native layouts; overrides take precedence" : "QOLLOCK layouts only; pass --vanilla for native source evidence";
        if (opts.json) {
            process.stdout.write(JSON.stringify(result, null, 2) + "\n");
        } else process.stdout.write(reportText(result, opts.verbose || !!opts.feature) + "\n");
        if (result.validity.issues.length) {
            process.exitCode = 1;
        }
    } catch (e) {
        process.stderr.write(`[tracer] FATAL: ${e.message}\n`);
        process.exitCode = 2;
    }
}

if (require.main === module) main();
module.exports = { parseArgs, matchesLabel, collectTrace, reportText };
