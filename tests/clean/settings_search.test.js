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

test("changing tabs or clearing search retires the selection and pending search render", () => {
    for (const language of [0, 1]) {
        const { sandbox, escapeMenu, clock, doc } = bootSettings();
        const g = sandbox.global;
        g.QOL.getSettingsConfig().LANGUAGE = language;
        g.$.BuildUI();

        const input = escapeMenu.FindChildTraverse("SettingsSearchInput");
        const wrap = escapeMenu.FindChildTraverse("SettingsSearchWrap");
        const list = escapeMenu.FindChildTraverse("SettingsList");
        let text = input.text;
        Object.defineProperty(input, "text", {
            get: () => text,
            set: value => {
                text = value;
                input._fire("ontextentrychange");
            },
        });
        let selectionsCleared = 0;
        input.ClearSelection = () => { selectionsCleared++; };

        input.text = "Minimalist Item Bar";
        clock.advance(130);
        const title = g.LocalizeSettingsText("Minimalist Item Bar", true);
        assert.ok(list.FindChildrenWithClassTraverse("SearchResultRow").some(
            row => row.FindChildrenWithClassTraverse("SettingLabel")[0]?.text === title
        ));
        assert.equal(wrap.BHasClass("HasSearchText"), true);

        let pendingRenders = 0;
        const updateListContent = g.UpdateListContent;
        g.UpdateListContent = (...args) => {
            pendingRenders++;
            return updateListContent(...args);
        };

        const clearWith = (buttonId, expectedTab) => {
            input.text = "Show FPS";
            escapeMenu.FindChildTraverse(buttonId).activate();
            clock.advance(250);
            assert.equal(input.text, "");
            assert.equal(wrap.BHasClass("HasSearchText"), false);
            assert.equal(g.QOL.ui.window.getActiveTab(), expectedTab);
            assert.equal(g.gSettingsListSearchModeActive, false);
            assert.equal(pendingRenders, 0);
        };

        clearWith("TabButton_HUD", "HUD");
        assert.equal(selectionsCleared, 1);
        assert.ok(escapeMenu.FindChildTraverse("TabButton_HUD").BHasClass("Active"));
        input.SetFocus();
        clearWith("SettingsSearchClear", "HUD");
        assert.equal(selectionsCleared, 2);
        assert.equal(doc.focused, input);
    }
});
