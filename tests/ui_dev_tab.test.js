// tests/ui_dev_tab.test.js
// =============================================================================
// Unit tests for Dev & Diagnostics subsystem (panorama/scripts/ui/dev_tab.js)
// =============================================================================

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { Document } = require("../scripts/simulator/panel.js");
const { Clock, makeVirtualDate } = require("../scripts/simulator/clock.js");

function createTestEnvironment() {
    const clock = new Clock(1000);
    const doc = new Document(clock);
    const rootPanel = doc.create("Panel", { id: "Root" });
    const hudPanel = doc.create("Panel", { id: "Hud" });
    rootPanel.addChild(hudPanel);

    const registeredTabs = new Map();
    const dispatchedEvents = [];
    let clipboardText = null;

    const mockDollar = {
        Msg: () => {},
        Schedule: (delaySec, cb) => clock.schedule(delaySec, cb),
        CancelScheduled: (id) => clock.cancel(id),
        CreatePanel: (type, parent, id) => {
            const p = doc.create(type, { id: id || "" });
            if (parent && typeof parent.addChild === "function") {
                parent.addChild(p);
            }
            return p;
        },
        GetContextPanel: () => rootPanel,
        DispatchEvent: (eventName, arg) => {
            dispatchedEvents.push({ eventName, arg });
        },
        Localize: (s) => s,
    };

    const sandbox = {
        Date: makeVirtualDate(clock),
        $: mockDollar,
        QOL: {
            VERSION: "4.0.0",
            bridge: { requestDiagnostic: (hud, token) => hud.SetAttributeString("QOL_DiagRequest", token) },
            dumpDiagnostics: () => "=== QOLLOCK Diagnostics Dump ===\nAll systems nominal.\n",
            ui: {
                window: {
                    registerTabRenderer: (name, fn) => {
                        registeredTabs.set(name, fn);
                    },
                },
                configTab: {
                    createSectionInlineIconButton: (titleLabel, buttonId, iconSrc, tooltipText) => {
                        const btn = mockDollar.CreatePanel("Button", titleLabel, buttonId);
                        btn.tooltip = tooltipText;
                        btn.iconSrc = iconSrc;
                        return btn;
                    },
                    tryCopyTextToClipboard: (text) => {
                        clipboardText = text;
                        return true;
                    },
                    setLocalizedConfigFeedbackMessage: () => {},
                },
                presets: {
                    applyPresetByName: () => true,
                },
            },
        },
        globalThis: {
            DEFAULT_CONFIG: {
                ENABLE_PERF_DEBUG: 0,
                ENABLE_PERF_DEBUG_DETAIL: 0,
                ENABLE_PERF_OVERLAY: 0,
                ENABLE_CROSSHAIR: 1,
            },
            PRESETS: {
                Default: { ENABLE_CROSSHAIR: 1 },
                Pro: { ENABLE_CROSSHAIR: 1 },
            },
            MOD_CONFIG: {
                ENABLE_PERF_DEBUG: 0,
                ENABLE_PERF_DEBUG_DETAIL: 0,
                ENABLE_PERF_OVERLAY: 0,
                ENABLE_CROSSHAIR: 1,
                PERF_ALERT_THRESHOLD_MS: 16,
                PERF_OVERLAY_OPACITY: 80,
            },
            SaveAndSync: () => {},
            LocalizeSettingsText: (t) => t,
            CreateSectionTitle: (parent, title) => {
                const p = mockDollar.CreatePanel("Panel", parent, "");
                const lbl = mockDollar.CreatePanel("Label", p, "");
                lbl.text = title;
                return p;
            },
            CreateRow: (parent, label) => {
                const r = mockDollar.CreatePanel("Panel", parent, "");
                r.AddClass("SettingRow");
                const l = mockDollar.CreatePanel("Label", r, "");
                l.text = label;
                return r;
            },
            CreateSliderRow: (parent, label) => {
                const r = mockDollar.CreatePanel("Panel", parent, "");
                r.AddClass("SettingSliderRow");
                const l = mockDollar.CreatePanel("Label", r, "");
                l.text = label;
                return r;
            },
            CreateSeparator: (parent) => {
                return mockDollar.CreatePanel("Panel", parent, "");
            },
        },
        setTimeout,
        clearTimeout,
    };
    sandbox.globalThis.QOL = sandbox.QOL;
    sandbox.globalThis.$ = mockDollar;

    const devTabCode = fs.readFileSync(
        path.resolve(__dirname, "../panorama/scripts/ui/dev_tab.js"),
        "utf8"
    );
    require("./load_ui_helpers")(sandbox);
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../panorama/scripts/ui/theme.js"), "utf8"), sandbox);
    vm.runInNewContext(devTabCode, sandbox);

    return {
        sandbox,
        clock,
        doc,
        rootPanel,
        hudPanel,
        dispatchedEvents,
        registeredTabs,
        getClipboardText: () => clipboardText,
    };
}

test("HUD recording requests gameplay and only copies a completed report on demand", () => {
    const env = createTestEnvironment();
    let open = true;
    env.sandbox.QOL.ui.window.setOpen = value => { open = value; };
    const label = env.doc.create("Label", { id: "RecordingStatus" });
    const api = env.sandbox.QOL.ui.devTab;
    api.requestHudStateObservation(label);
    assert.match(env.hudPanel.GetAttributeString("QOL_DiagRequest", ""), /^state_/);
    assert.equal(open, false);
    assert.ok(env.dispatchedEvents.some(e => e.eventName === "CitadelResumePlaying"));
    assert.equal(env.getClipboardText(), null);
    api.copyHudStateObservation(env.rootPanel, label);
    assert.equal(env.getClipboardText(), null);
    env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({hudStateObservation:{report:"recorded transitions"}}));
    api.copyHudStateObservation(env.rootPanel, label);
    assert.equal(env.getClipboardText(), "recorded transitions");
});

test("ui/dev_tab: exports public API on QOL.ui.devTab and globalThis", () => {
    const env = createTestEnvironment();
    const devApi = env.sandbox.QOL.ui.devTab;

    assert.ok(devApi, "QOL.ui.devTab should be defined");
    assert.strictEqual(typeof devApi.render, "function");
    assert.strictEqual(typeof devApi.findHudPanel, "function");
    assert.strictEqual(typeof devApi.formatTestSuiteReport, "function");
    assert.strictEqual(typeof devApi.runFeatureIsolationTest, "function");
    assert.strictEqual(typeof devApi.runManifestTests, "function");
    assert.strictEqual(typeof devApi.runFullTestSuite, "function");
    assert.strictEqual(typeof devApi.runPresetCycle, "function");
    assert.strictEqual(typeof devApi.copyDiagnosticsToClipboard, "function");

    assert.strictEqual(typeof env.sandbox.globalThis.RenderDevTabContent, "function");
    assert.strictEqual(typeof env.sandbox.globalThis.FormatTestSuiteReport, "function");
    assert.ok(env.registeredTabs.has("Dev"), "Dev tab should be registered with window manager");
});


test("ui/dev_tab: copyDiagnosticsToClipboard calls dumpDiagnostics and copies to clipboard", () => {
    const env = createTestEnvironment();
    const { copyDiagnosticsToClipboard } = env.sandbox.QOL.ui.devTab;

    const btn = env.sandbox.$.CreatePanel("Button", env.rootPanel, "CopyBtn");
    copyDiagnosticsToClipboard(env.rootPanel, btn);

    const text = env.getClipboardText();
    assert.ok(text.includes("=== QOLLOCK Diagnostics Dump ==="));
    assert.ok(text.includes("All systems nominal."));
    assert.ok(btn.BHasClass("SuccessState"));
});

test("ui/dev_tab: render builds all dev sections and action buttons", () => {
    const env = createTestEnvironment();
    const { render } = env.sandbox.QOL.ui.devTab;

    const list = env.sandbox.$.CreatePanel("Panel", env.rootPanel, "SettingsList");
    render(list);

    // Verify sections and action buttons
    assert.ok(list.FindChildTraverse("FeatureTestBtn"), "Should render FeatureTestBtn");
    assert.ok(list.FindChildTraverse("ManifestTestBtn"), "Should render ManifestTestBtn");
    assert.equal(list.FindChildTraverse("DevTreeDumpRow"), null);
    assert.equal(list.FindChildTraverse("BsDumpBtn"), null, "Do not offer the retired storage pipeline as a working test");
    assert.ok(list.FindChildTraverse("FullSuiteBtn"), "Should render FullSuiteBtn");
    assert.ok(list.FindChildTraverse("PresetCycleBtn"), "Should render PresetCycleBtn");
    assert.ok(list.FindChildTraverse("DiagCopyLogsBtn"), "Should render DiagCopyLogsBtn");
    assert.ok(list.FindChildTraverse("BenchmarkRunBtn"), "Should render BenchmarkRunBtn");
    assert.ok(list.FindChildTraverse("BenchmarkStressBtn"), "Should render BenchmarkStressBtn");
    assert.equal(list.FindChildTraverse("FpsScanBtnexpanded"), null, "Expanded has one native investigation entry, without a competing cadence scan");
    const minimap = list.FindChildTraverse("FpsMinimapBtn");
    assert.ok(minimap, "the targeted diagnostic must be reachable from Dev");
    minimap._fire("onactivate");
    assert.match(env.hudPanel.GetAttributeString("QOL_DiagRequest", ""), /^fps_minimap_/);
    assert.equal(list.FindChildTraverse("FpsMinimapVisibilityBtn"), null, "replace the narrow modes with one complete entry");
});

for (const [buttonId, inputId, mode, ids] of [["FpsMinimapBtn", "FpsMinimapConditions", "minimap", "static-crates,layer-routes"],
    ["FpsConfigBtn", "FpsConfigConditions", "config", "whole-config,benchmark-instrumentation"]]) test(`the ${mode} native action accepts selected IDs without saving settings`, () => {
    const env = createTestEnvironment();
    const list = env.sandbox.$.CreatePanel("Panel", env.rootPanel, "SettingsList");
    env.sandbox.QOL.ui.devTab.render(list);
    const button = list.FindChildTraverse(buttonId);
    assert.ok(button);
    const input = list.FindChildTraverse(inputId);
    assert.ok(input);
    input.text = ids.replace(",", ", ");
    button._fire("onactivate");
    assert.match(env.hudPanel.GetAttributeString("QOL_DiagRequest", ""), new RegExp("^fps_" + mode + "_\\d+_" + ids + "$"));
});

test("ui/dev_tab: runInGameBenchmark initiates benchmark request and copies report", () => {
    const env = createTestEnvironment();
    const { runInGameBenchmark } = env.sandbox.QOL.ui.devTab;

    const statusLabel = env.sandbox.$.CreatePanel("Label", env.rootPanel, "BmStatus");
    const actionBtn = env.sandbox.$.CreatePanel("Button", env.rootPanel, "BmBtn");

    runInGameBenchmark(env.rootPanel, statusLabel, actionBtn, false);

    const reqToken = env.hudPanel.GetAttributeString("QOL_DiagRequest", "");
    assert.ok(reqToken.startsWith("bm_10_normal_"), "Must request 10s normal benchmark");
    assert.ok(actionBtn.BHasClass("CycleActive"), "Action button must be active");
    assert.ok(statusLabel.text.includes("10s left"), "Status should indicate 10s remaining");
});

for (const mode of ["current", "minimap", "config"]) test(`FPS investigation ${mode} UI preserves the correct report owner`, () => {
    const env = createTestEnvironment();
    const label = env.sandbox.$.CreatePanel("Label", env.rootPanel, "ScanStatus");
    const button = env.sandbox.$.CreatePanel("Button", env.rootPanel, "ScanButton");
    env.sandbox.QOL.ui.devTab.runInGameBenchmark(env.rootPanel, label, button, "fps_" + mode);
    const token = env.hudPanel.GetAttributeString("QOL_DiagRequest", "");
    assert.ok(token.startsWith("fps_" + mode + "_"));
    env.sandbox.QOL.ui.configTab.tryCopyTextToClipboard("Actual external native report");
    env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({ benchmark: {
        token, report: "UI cadence investigation report", stats: { reason: "complete" }
    } }));
    env.clock.advance(600);
    assert.equal(env.getClipboardText(), mode !== "current" ? "Actual external native report" : "UI cadence investigation report");
    if (mode !== "current") assert.match(label.text, /capture window/);
    assert.equal(button.BHasClass("CycleActive"), false);
    assert.doesNotMatch(label.text, /\?ms|callbacks/);
});

test("Expanded native action defaults to the short preflight instead of an unattended full scan", () => {
    const env = createTestEnvironment();
    const list = env.sandbox.$.CreatePanel("Panel", env.rootPanel, "SettingsList");
    env.sandbox.QOL.ui.devTab.render(list);
    list.FindChildTraverse("FpsConfigBtn")._fire("onactivate");
    assert.match(env.hudPanel.GetAttributeString("QOL_DiagRequest", ""), /^fps_config_\d+_whole-config,benchmark-instrumentation$/);
});

test("audit displays a failed HUD observation as failure even when copying succeeds", () => {
    const env = createTestEnvironment();
    const label = env.sandbox.$.CreatePanel("Label", env.rootPanel, "AuditStatus");
    const button = env.sandbox.$.CreatePanel("Button", env.rootPanel, "AuditButton");
    env.sandbox.QOL.ui.devTab.runInGameEngineAudit(env.rootPanel, label, button);
    env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({ testResults: {
        token: env.hudPanel.GetAttributeString("QOL_DiagRequest", ""),
        summary: { total: 2, passed: 1, failed: 1, errors: 0, skipped: 0, notRun: 0 },
        report: "FAIL: source label missing"
    } }));
    env.clock.advance(200);
    assert.match(label.text, /1 failed/);
    assert.equal(label.style.color, "#cc4444");
    assert.equal(button.BHasClass("CycleActive"), false);
    assert.match(env.getClipboardText(), /source label missing/);
});

for (const method of ["runManifestTests", "runInGameEngineAudit", "runFullTestSuite"]) {
    test(`${method} does not report success when the current registry has retired an owner`, () => {
        const env = createTestEnvironment();
        const label = env.sandbox.$.CreatePanel("Label", env.rootPanel, "Status");
        const button = env.sandbox.$.CreatePanel("Button", env.rootPanel, "Action");
        const api = env.sandbox.QOL.ui.devTab;
        if (method === "runManifestTests") api[method](label, button);
        else api[method](env.rootPanel, label, button);
        env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({
            disabled: ["ql_topbar"], newErrors: {}, testResults: {
                token: env.hudPanel.GetAttributeString("QOL_DiagRequest", ""),
                summary: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, notRun: 0 }, report: "Hook observed"
            }
        }));
        env.clock.advance(500);
        assert.equal(label.style.color, "#cc4444");
        assert.match(label.text, /1 errors/);
    });
}

test("audit rejects a stale report and shows timeout instead of success", () => {
    const env = createTestEnvironment();
    const label = env.sandbox.$.CreatePanel("Label", env.rootPanel, "AuditStatus");
    const button = env.sandbox.$.CreatePanel("Button", env.rootPanel, "AuditButton");
    env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({ testResults: {
        token: "audit_stale", summary: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, notRun: 0 }, report: "old report"
    } }));
    env.sandbox.QOL.ui.devTab.runInGameEngineAudit(env.rootPanel, label, button);
    env.clock.advance(7000);
    assert.match(label.text, /[Tt]imeout/);
    assert.equal(label.style.color, "#cc4444");
    assert.equal(button.BHasClass("CycleActive"), false);
    assert.equal(env.getClipboardText(), null);
});

test("manifest report keeps incomplete coverage visible after copying", () => {
    const env = createTestEnvironment();
    const label = env.sandbox.$.CreatePanel("Label", env.rootPanel, "ReportStatus");
    const button = env.sandbox.$.CreatePanel("Button", env.rootPanel, "ReportButton");
    env.sandbox.QOL.ui.devTab.runFullTestSuite(env.rootPanel, label, button);
    env.hudPanel.SetAttributeString("QOL_Diag", JSON.stringify({ testResults: {
        token: env.hudPanel.GetAttributeString("QOL_DiagRequest", ""), aborted: true,
        summary: { total: 3, passed: 1, failed: 0, errors: 0, skipped: 1, notRun: 1 },
        report: "INCOMPLETE: collection deadline"
    } }));
    env.clock.advance(4000);
    assert.match(label.text, /2 unchecked/);
    assert.match(label.text, /incomplete/);
    assert.equal(label.style.color, "#cc8844");
    assert.match(env.getClipboardText(), /collection deadline/);
});
