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

const first = (panel, className) => panel.FindChildrenWithClassTraverse(className)[0];

function openRussianConfig() {
    const config = openTab("Config");
    config.visibleTab().FindChildTraverse("LANGUAGE_opt_1").activate();
    config.clock.advance(600);
    config.checkEdit("LANGUAGE", 1);
    assert.ok(config.find("SettingsWindow").BHasClass("SettingsLangRU"));
    assert.equal(config.find("TabButton_Config").FindChildTraverse("TabLabel").text, "Настройки");
    return config;
}

test("language selection relabels the sidebar and survives an unrelated row reset", () => {
    const { clock, find, visibleTab, checkEdit } = openRussianConfig();
    const group = first(find("SettingsTabRailGroup_General"), "SettingsTabRailGroupLabel");
    assert.equal(group.text, "Общее");
    const row = first(visibleTab(), "SettingRow_AUTO_SAVE_CHANGES");
    first(row, "SwitchButton").activate();
    clock.advance(600);
    checkEdit("AUTO_SAVE_CHANGES", 1);
    first(row, "SettingRowResetBtn").activate();
    clock.advance(600);
    checkEdit("AUTO_SAVE_CHANGES", 0);
    checkEdit("LANGUAGE", 1);
    assert.ok(find("SettingsWindow").BHasClass("SettingsLangRU"));
    assert.equal(first(first(visibleTab(), "SettingRow_AUTO_SAVE_CHANGES"), "SettingLabel").text, "Автосохранение изменений");
});

for (const scope of ["row", "section", "search result"]) {
    test(`resetting Language from the ${scope} restores English across settings`, () => {
        const { clock, find, visibleTab, checkEdit } = openRussianConfig();
        const searching = scope === "search result";
        const content = () => searching ? find("SettingsListSearchHost") : visibleTab();
        const languageRow = () => first(content(), "SettingRow_LANGUAGE");
        if (searching) {
            const input = find("SettingsSearchInput");
            input.text = "Language";
            input._fire("ontextentrychange");
            clock.advance(600);
        }
        assert.equal(first(languageRow(), "SettingLabel").text, "Язык");
        const reset = scope === "section" ? first(content(), "SectionResetBtn") : first(languageRow(), "SettingRowResetBtn");
        reset.activate();
        clock.advance(600);
        checkEdit("LANGUAGE", 0);
        assert.equal(find("SettingsWindow").BHasClass("SettingsLangRU"), false);
        assert.equal(find("TabButton_Config").FindChildTraverse("TabLabel").text, "Settings");
        assert.equal(first(find("SettingsTabRailGroup_General"), "SettingsTabRailGroupLabel").text, "General");
        assert.equal(first(languageRow(), "SettingLabel").text, "Language");
        assert.equal(languageRow().FindChildTraverse("LANGUAGE_dropdown").GetSelected().id, "LANGUAGE_opt_0");
        if (searching) assert.equal(find("SettingsSearchInput").text, "Language");
        else assert.equal(first(first(visibleTab(), "SettingRow_AUTO_SAVE_CHANGES"), "SettingLabel").text, "Auto-Save Changes");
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
