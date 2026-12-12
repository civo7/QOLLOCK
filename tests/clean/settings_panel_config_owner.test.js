"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

function openTab(tab) {
    const { sandbox, escapeMenu, clock, doc, root } = bootSettings();
    const { $, QOL } = sandbox.global;
    const find = id => escapeMenu.FindChildTraverse(id);
    $.BuildUI();
    $.ToggleSettingsWindow();
    find("TabButton_" + tab).activate();
    clock.advance(600);

    const visibleTab = () => find("SettingsListCacheHost").Children().find(panel => !panel.BHasClass("Hidden"));
    const reopen = () => {
        $.ToggleSettingsWindow();
        clock.advance(1000);
        $.ToggleSettingsWindow();
        clock.advance(600);
        assert.equal($.IsModSettingsOpen(), true);
    };
    const checkEdit = (key, value) => {
        assert.deepEqual(doc.eventErrors, []);
        assert.deepEqual(clock.errors, []);
        const raw = root.GetAttributeString("Deadlock_Mod_Settings_v1", "");
        assert.deepEqual([QOL.getSettingsConfig()[key], QOL.parseStoredConfig(raw)[key]], [value, value], key);
    };
    return { $, QOL, clock, find, visibleTab, reopen, checkEdit };
}

for (const action of ["reopen", "config loaded", "no reload"]) {
    test(`clearing search leaves the HUD toggle editing the live settings (${action})`, () => {
        const { $, QOL, clock, find, visibleTab, reopen, checkEdit } = openTab("HUD");
        const itemSwitch = () => visibleTab().FindChildrenWithClassTraverse("SettingRow_ENABLE_SIMPLIFY_ITEMS")[0]
            .FindChildrenWithClassTraverse("SwitchButton")[0];
        const original = itemSwitch();
        const before = QOL.getSettingsConfig();
        const input = find("SettingsSearchInput");
        input.text = "Show Player Ranks";
        input._fire("ontextentrychange");
        clock.advance(500);
        assert.ok(find("SettingsListSearchHost").FindChildrenWithClassTraverse("SearchResultRow").length);

        if (action === "reopen") reopen();
        if (action === "config loaded") {
            $.DispatchEvent("ClientUI_FireOutput", "QOLLOCK:EM:config_loaded");
            clock.advance(600);
        }
        find("SettingsSearchClear").activate();
        clock.advance(600);

        const button = itemSwitch();
        if (action === "no reload") assert.ok(button === original, "reuse the current tab's controls");
        button.activate();
        clock.advance(600);
        assert.ok(button.GetParent().BHasClass("ToggleOn"));
        checkEdit("ENABLE_SIMPLIFY_ITEMS", 1);
        if (action !== "no reload") assert.equal(before.ENABLE_SIMPLIFY_ITEMS, 0);
    });
}

test("a theme revisited after reopening still accepts and publishes the next selection", () => {
    const { QOL, clock, visibleTab, reopen, checkEdit } = openTab("Config");
    const swatch = name => visibleTab().FindChildrenWithClassTraverse("ThemeSwitchBtn_" + name)[0];
    const choose = name => {
        swatch(name).activate();
        clock.advance(600);
    };

    choose("Ocean");
    checkEdit("SETTINGS_THEME", QOL.ui.theme.SETTINGS_THEME_OCEAN);
    reopen();
    choose("Default");
    choose("Cream");
    checkEdit("SETTINGS_THEME", QOL.ui.theme.SETTINGS_THEME_CREAM);
    assert.ok(swatch("Cream").BHasClass("Active"));
});
