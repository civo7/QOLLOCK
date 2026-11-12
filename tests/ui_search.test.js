// tests/ui_search.test.js
// =============================================================================
// Unit tests for settings search & breadcrumbs
// (panorama/scripts/ui/search.js, panorama/scripts/ui/breadcrumb.js)
// =============================================================================

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { Panel, Document } = require("../scripts/simulator/panel.js");
const { Clock } = require("../scripts/simulator/clock.js");

function createTestEnvironment() {
    const clock = new Clock(1000);
    const doc = new Document(clock);
    const emRoot = doc.create("CitadelHudEscapeMenu", { id: "EscapeMenu" });
    const bg = doc.create("Panel", { id: "EscapeBackground" });
    emRoot.addChild(bg);

    const win = doc.create("Panel", { id: "SettingsWindow" });
    const header = doc.create("Panel", { id: "SettingsHeader" });
    const title = doc.create("Label", { id: "SettingsTitle", text: "QOL LOCK" });
    const closeBtn = doc.create("Button", { id: "CloseBtn" });
    header.addChild(title);
    header.addChild(closeBtn);
    win.addChild(header);

    const body = doc.create("Panel", { id: "SettingsBody" });
    const contentHost = doc.create("Panel", { id: "SettingsContentHost" });
    const list = doc.create("Panel", { id: "SettingsList" });
    contentHost.addChild(list);
    body.addChild(contentHost);
    win.addChild(body);
    emRoot.addChild(win);

    const mockDollar = {
        Msg: () => {},
        Schedule: (delaySec, cb) => setTimeout(cb, delaySec * 1000),
        CancelScheduled: (id) => clearTimeout(id),
        CreatePanel: (type, parent, id) => {
            const p = doc.create(type, { id: id || "" });
            if (parent && typeof parent.addChild === "function") {
                parent.addChild(p);
            }
            return p;
        },
        GetContextPanel: () => emRoot,
        DispatchEvent: () => {},
        Localize: (s) => s,
    };

    const manifests = new Map();
    const configValues = {};

    const sandbox = {
        $: mockDollar,
        QOL: {
            VERSION: "4.0.0",
            core: {
                panel: {
                    isAlive: (p) => !!(p && p.IsValid && p.IsValid()),
                    create: (type, parent, id) => mockDollar.CreatePanel(type, parent, id),
                    findRoot: () => emRoot,
                },
                FeatureRegistry: {
                    register: (m) => manifests.set(m.id, m),
                    getManifest: (id) => manifests.get(id) || null,
                },
                ConfigStore: {
                    hasSchema: (id) => manifests.has(id),
                    get: (id, key) => configValues[`${id}:${key}`],
                    set: (id, key, val) => { configValues[`${id}:${key}`] = val; },
                },
            },
            ui: {},
            events: {
                emit: () => {},
            },
        },
        globalThis: null,
        setTimeout,
        clearTimeout,
    };
    sandbox.globalThis = sandbox;

    const loadScript = (relativePath) => {
        const fullPath = path.resolve(__dirname, relativePath);
        const code = fs.readFileSync(fullPath, "utf8");
        vm.runInNewContext(code, sandbox);
    };

    loadScript("../panorama/scripts/ui/renderer.js");
    loadScript("../panorama/scripts/ui/layout.js");
    loadScript("../panorama/scripts/ui/breadcrumb.js");
    loadScript("../panorama/scripts/ui/search.js");
    loadScript("../panorama/scripts/ui/window.js");

    return {
        sandbox,
        doc,
        emRoot,
        win,
        header,
        list,
        manifests,
        configValues,
    };
}

test("breadcrumb: lookup and label identify feature locations", () => {
    const env = createTestEnvironment();
    const { breadcrumb } = env.sandbox.QOL.ui;

    const hpLoc = breadcrumb.lookup("ql_healthbar");
    assert.ok(hpLoc, "ql_healthbar should be mapped in layout");
    assert.strictEqual(hpLoc.tabId, "Healthbar");
    assert.strictEqual(hpLoc.sectionTitle, "Player");

    const hpLabel = breadcrumb.label("ql_healthbar");
    assert.strictEqual(hpLabel, "Healthbar / Player");

    const unknown = breadcrumb.lookup("ql_unknown_nonexistent");
    assert.strictEqual(unknown, null);
    assert.strictEqual(breadcrumb.label("ql_unknown_nonexistent"), "");
});

test("settings search finds controls across tabs and clears the result view", () => {
    const { global: g, em, clock } = require("./load_settings_environment")();
    g.QOL.ui.window.buildUI();
    g.QOL.ui.window.setOpen(true);
    clock.advance(500);
    const input = em.FindChildTraverse("SettingsSearchInput");
    const results = em.FindChildTraverse("SettingsListSearchHost");
    input.text = "scale";
    input._fire("ontextentrychange");
    clock.advance(450);

    const tabs = results.FindChildrenWithClassTraverse("SearchSectionLabel").map(label => label.text);
    assert.ok(tabs.includes("Crosshair") && tabs.includes("Healthbar"));
    assert.equal(results.BHasClass("Hidden"), false);

    em.FindChildTraverse("SettingsSearchClear")._fire("onactivate");
    clock.advance(250);
    assert.equal(input.text, "");
    assert.equal(g.currentSearchQuery, "");
    assert.equal(results.BHasClass("Hidden"), true);
    assert.deepEqual(clock.errors, []);
});

test("search: normalizeSearchText, buildSearchAliasList, and isSearchRowMatch", () => {
    const env = createTestEnvironment();
    const { search } = env.sandbox.QOL.ui;

    assert.strictEqual(search.normalizeSearchText("  FOO  BAR  "), "  foo  bar  ");
    assert.strictEqual(search.normalizeSearchText(null), "");

    const aliases = search.buildSearchAliasList("My Label", "cfg_key_1", "Sub Info", ["extra alias"]);
    assert.ok(aliases.includes("my label"));
    assert.ok(aliases.includes("cfg_key_1"));
    assert.ok(aliases.includes("sub info"));
    assert.ok(aliases.includes("extra alias"));

    const row = search.buildSearchCollectedRow("Crosshair Scale", "cfg_crosshair", "toggle", 0, 100, 1, null, "Scale size", ["reticle"]);
    assert.strictEqual(search.isSearchRowMatch(row, "reticle"), true);
    assert.strictEqual(search.isSearchRowMatch(row, "crosshair"), true);
    assert.strictEqual(search.isSearchRowMatch(row, "scale size"), true);
    assert.strictEqual(search.isSearchRowMatch(row, "nonexistent"), false);

    assert.strictEqual(search.buildSearchSectionIndexCacheKey(), "lang=en");
    search.invalidateSearchSectionIndexCache();

    env.sandbox.currentSearchQuery = "test query";
    assert.strictEqual(search.isSettingsSearchActiveQuery(), true);
    search.clearSettingsSearchQuery(env.emRoot);
    assert.strictEqual(search.isSettingsSearchActiveQuery(), false);
});

