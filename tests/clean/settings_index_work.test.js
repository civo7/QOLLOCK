"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

function render(g, list, query) {
    list.RemoveAndDeleteChildren();
    g.currentSearchQuery = query;
    g.QOL.ui.search.renderSearchResults(list, query);
    return list.FindChildrenWithClassTraverse("SearchResultRow");
}

test("search collects descriptions but only prepares tooltip credits for visible results", () => {
    const { sandbox, escapeMenu } = bootSettings();
    const g = sandbox.global;
    const list = escapeMenu.FindChildTraverse("SettingsList");
    const tooltip = g.QOL.tooltip;
    const getCreator = tooltip.getSettingCreatedBy;
    const credits = [];
    tooltip.getSettingCreatedBy = (key, label) => {
        credits.push(key);
        return getCreator(key, label);
    };
    let hover;
    tooltip.showRowTooltip = (row, line, description, tier, author) => {
        hover = { row, line, description, tier, author };
    };

    assert.deepEqual(render(g, list, "no-such-setting-here"), []);
    assert.deepEqual(credits, []);

    const config = g.QOL.getSettingsConfig();
    config.LANGUAGE = g.QOL.ui.theme.SETTINGS_LANGUAGE_RUSSIAN;
    const ru = g.SETTINGS_LOCALE_TEXT.ru;
    const description = ru["Automatically save settings after changes."];
    const [save] = render(g, list, description);
    save._fire("onmouseover");
    assert.equal(hover.description, description);
    assert.equal(hover.row, save);

    config.ENABLE_MINIMAP_BUFF_TIMER = 1;
    g.SETTING_PERF_IMPACT_TIERS.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE = "high";
    const [timer] = render(g, list, "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE");
    timer._fire("onmouseover");
    assert.equal(hover.row, timer);
    assert.equal(hover.author, g.SETTING_CREATED_BY_BY_CONFIG.ENABLE_MINIMAP_BUFF_TIMER);
    assert.equal(hover.tier, "high");
    assert.equal(hover.line, tooltip.buildPerfLineForTier("high"));
    assert.deepEqual(credits, ["AUTO_SAVE_CHANGES", "ENABLE_MINIMAP_BUFF_TIMER"]);
    const before = config.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE;
    timer.FindChildrenWithClassTraverse("InlineSecondaryCheckboxBtn")[0].activate();
    assert.equal(config.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE, 1 - before);
});

test("tab and section results narrow to individual aliases without losing cross-field phrases", () => {
    const { sandbox, escapeMenu } = bootSettings();
    const list = escapeMenu.FindChildTraverse("SettingsList");
    const labels = query => render(sandbox.global, list, query)
        .map(row => row.FindChildrenWithClassTraverse("SettingLabel")[0].text);

    const hud = labels("HUD");
    assert.ok(hud.includes("Missing Hero Opaque"));
    assert.ok(hud.includes("Minimalist Item Bar"));
    const topBar = labels("  ToP Bar  ");
    assert.ok(topBar.includes("Missing Hero Opaque"));
    assert.ok(!topBar.includes("Minimalist Item Bar"));
    assert.ok(list.FindChildTraverse("QOLCustomizeEntry_topBar"));
    assert.deepEqual(labels("ranks show_rank"), ["Show Player Ranks"]);
    assert.deepEqual(labels("showrank"), ["Show Player Ranks", "Team Average Rank"]);
});
