"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

test("Escape tabs render through the same controls used by search without the HUD registry", () => {
    const { sandbox, escapeMenu, clock } = bootSettings();
    const g = sandbox.global;
    const { ui } = g.QOL;
    assert.equal(g.QOL.core.FeatureRegistry?.getManifest, undefined);
    const list = g.$.CreatePanel("Panel", escapeMenu, "TabFixture");
    const keys = {
        Config: "AUTO_SAVE_CHANGES", Crosshair: "ENABLE_OLD_ITEM_COOLDOWNS",
        Healthbar: "ENABLE_COMBAT_INDICATOR", HUD: "HUD_TOP_BAR_ENABLED",
        Overlay: "ENABLE_GAME_AUDIO", Minimap: "MINIMAP_FLIP",
        Shop: "DISABLE_QUICK_BUY", Audio: "VOICE_TYPE",
        Console: "HITMARKERS_RUNTIME"
    };
    const index = ui.search.buildSearchSectionIndex();
    for (const [tab, key] of Object.entries(keys)) {
        const entry = index.find(item => item.tab === tab);
        assert.ok(entry?.sections.some(section => section.rows.some(row => row.configId === key)), tab);
        g.currentTab = tab;
        ui.window.renderTab(tab, list);
        assert.ok(list.FindChildrenWithClassTraverse("SettingRow").length > 1, tab);
        if (tab === "Audio") assert.ok(list.FindChildrenWithClassTraverse("DL4DReminderRow").length);
    }
    assert.equal(ui.breadcrumb.lookup("ql_compass").tabId, "Overlay");
    assert.equal(ui.breadcrumb.lookup("ql_optimization").tabId, "Config");
    assert.ok(index.find(item => item.tab === "Config")?.sections.some(section => section.rows.some(row => row.configId === "ENABLE_HUD_RATE_LIMIT")));
    assert.equal(index.find(item => item.tab === "Optimization"), undefined);
    assert.deepEqual(clock.errors, []);
});

test("building the search index preserves live Config feedback and its expiry", () => {
    const { sandbox, escapeMenu, clock } = bootSettings();
    const g = sandbox.global;
    const { ui } = g.QOL;
    const list = g.$.CreatePanel("Panel", escapeMenu, "ConfigFixture");
    g.currentTab = "Config";
    ui.window.renderTab("Config", list);
    const feedback = list.FindChildTraverse("ConfigFeedbackLabel");
    ui.configTab.setConfigFeedbackMessage("First", "info", 500);
    const index = ui.search.buildSearchSectionIndex();
    const sections = index.find(item => item.tab === "Config").sections;
    const keys = sections.flatMap(section => section.rows.map(row => row.configId));
    assert.equal(keys.filter(key => key === "SEARCH_TAB:Config").length, 2);
    assert.equal(keys.filter(key => key === "ENABLE_MINIMALISTIC_PAUSE").length, 1);
    ui.configTab.setConfigFeedbackMessage("Second", "success", 900);
    clock.advance(550);
    assert.equal(feedback.text, "Second");
    clock.advance(400);
    assert.equal(feedback.text, "");
    assert.deepEqual(clock.errors, []);
});

test("a settings code changes the live config only after confirmation, including after indexing", () => {
    const { sandbox, escapeMenu, root, clock } = bootSettings();
    const g = sandbox.global;
    const { ui } = g.QOL;
    const list = g.$.CreatePanel("Panel", escapeMenu, "ConfigFixture");
    g.currentTab = "Config";
    ui.window.renderTab("Config", list);
    const config = g.QOL.getSettingsConfig();
    const original = config.ENABLE_MINIMALISTIC_PAUSE;
    const next = original ? 0 : 1;
    const code = ui.configTab.getCurrentExportSettingsString({ ...config, ENABLE_MINIMALISTIC_PAUSE: next });
    list.FindChildTraverse("ConfigImportTextEntry").text = code;
    list.FindChildTraverse("ConfigApplyBtn")._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().ENABLE_MINIMALISTIC_PAUSE, original);
    ui.search.buildSearchSectionIndex();
    const [confirm] = root.FindChildrenWithClassTraverse("ConfigDiffApplyBtn");
    confirm._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().ENABLE_MINIMALISTIC_PAUSE, next);
    assert.ok(list.FindChildTraverse("ConfigFeedbackLabel").BHasClass("FeedbackSuccess"));
    clock.advance(1000);
    assert.deepEqual(clock.errors, []);
});

test("a stale Config preview cannot apply a code after replacing the settings list", () => {
    const { sandbox, escapeMenu, root } = bootSettings();
    const g = sandbox.global;
    const { ui } = g.QOL;
    const list = g.$.CreatePanel("Panel", escapeMenu, "PreviousList");
    g.currentTab = "Config";
    ui.window.renderTab("Config", list);
    const config = g.QOL.getSettingsConfig();
    const original = config.MINIMAP_SMALL_SIZE;
    list.FindChildTraverse("ConfigImportTextEntry").text = ui.configTab.getCurrentExportSettingsString({
        ...config, MINIMAP_SMALL_SIZE: original === 500 ? 450 : 500
    });
    list.FindChildTraverse("ConfigApplyBtn")._fire("onactivate");
    const [confirm] = root.FindChildrenWithClassTraverse("ConfigDiffApplyBtn");
    ui.window.renderTab("Config", g.$.CreatePanel("Panel", escapeMenu, "NextList"));
    assert.equal(list.IsValid(), true);
    confirm._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().MINIMAP_SMALL_SIZE, original);
});
