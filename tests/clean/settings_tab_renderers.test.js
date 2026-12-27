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
        Overlay: "ENABLE_SHOW_BUILD_ID", Minimap: "MINIMAP_FLIP",
        Shop: "DISABLE_QUICK_BUY", Audio: "VOICE_TYPE",
        Arcade: "ENABLE_GAME_AUDIO", Console: "HITMARKERS_RUNTIME"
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
    assert.deepEqual(clock.errors, []);
});
