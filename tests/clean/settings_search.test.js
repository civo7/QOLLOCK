"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

test("English setting names find usable localized controls after changing language", () => {
    const { sandbox, escapeMenu } = bootSettings();
    const g = sandbox.global;
    const list = escapeMenu.FindChildTraverse("SettingsList");
    const config = g.QOL.getSettingsConfig();
    function findRow(query, title) {
        list.RemoveAndDeleteChildren();
        g.currentSearchQuery = query;
        g.QOL.ui.search.renderSearchResults(list, query);
        const rows = list.FindChildrenWithClassTraverse("SearchResultRow");
        const matches = rows.filter(row => row.FindChildrenWithClassTraverse("SettingLabel")[0]?.text === title);
        assert.equal(matches.length, 1, query);
        return matches[0];
    }

    const label = "Minimalist Item Bar";
    findRow(label, label);
    config.LANGUAGE = g.QOL.ui.theme.SETTINGS_LANGUAGE_RUSSIAN;
    const ru = g.SETTINGS_LOCALE_TEXT.ru;
    const row = findRow(label, ru[label]);
    const before = config.ENABLE_SIMPLIFY_ITEMS;
    row.FindChildrenWithClassTraverse("SwitchButton")[0].activate();
    assert.equal(config.ENABLE_SIMPLIFY_ITEMS, 1 - before);
    findRow(ru[label], ru[label]);
    findRow("Show Player Ranks", ru["Show Player Ranks"]);
    findRow("Top Bar", ru["Show Player Ranks"]);
});
