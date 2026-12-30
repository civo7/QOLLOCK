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
    assert.equal(hover.author, g.SETTING_CREATED_BY_BY_CONFIG.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE);
    assert.equal(hover.tier, "high");
    assert.equal(hover.line, tooltip.buildPerfLineForTier("high"));
    assert.deepEqual(credits, ["AUTO_SAVE_CHANGES", "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE"]);
    const before = config.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE;
    timer.FindChildrenWithClassTraverse("SwitchButton")[0].activate();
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
    assert.deepEqual(labels("showrank"), ["Show Player Ranks", "Top Bar", "Team Average Rank"]);
});

test("typing in a late settings shell uses its bound search controls and Enter flushes the debounce", () => {
    const { sandbox, escapeMenu, doc, clock } = bootSettings();
    const g = sandbox.global;
    const win = escapeMenu.FindChild("SettingsWindow");
    win.SetParent(doc.create("Panel"));
    clock.advance(250);
    g.$.BuildUI();
    assert.equal(win.FindChildTraverse("SettingsSearchInput"), null);
    win.SetParent(escapeMenu);
    g.$.BuildUI();

    const list = win.FindChildTraverse("SettingsList");
    const input = win.FindChildTraverse("SettingsSearchInput");
    const wrap = win.FindChildTraverse("SettingsSearchWrap");
    const find = win.FindChildTraverse;
    const searches = [];
    win.FindChildTraverse = function (id) {
        searches.push(id);
        return find.call(this, id);
    };
    input.SetFocus();
    input.text = "Minimalist Item Bar";
    input._fire("ontextentrychange");
    assert.equal(wrap.BHasClass("HasSearchText"), true);
    assert.deepEqual(searches, []);
    assert.equal(list.FindChildrenWithClassTraverse("SearchResultRow").length, 0);

    input._fire("oninputsubmit");
    const [row] = list.FindChildrenWithClassTraverse("SearchResultRow");
    assert.equal(row.FindChildrenWithClassTraverse("SettingLabel")[0].text, input.text);
    clock.advance(125);
    assert.equal(list.FindChildrenWithClassTraverse("SearchResultRow")[0], row);
    assert.equal(doc.focused, input);
    assert.deepEqual(doc.eventErrors, []);
});

test("a retired settings shell cannot deliver a pending search or steer the replacement", () => {
    const { sandbox, escapeMenu, doc, clock } = bootSettings();
    const g = sandbox.global;
    g.$.BuildUI();
    const retired = escapeMenu.FindChild("SettingsWindow");
    const staleInput = retired.FindChildTraverse("SettingsSearchInput");
    const staleClear = retired.FindChildTraverse("SettingsSearchClear");
    staleInput.text = "Show Player Ranks";
    staleInput._fire("ontextentrychange");
    retired.SetParent(doc.create("Panel"));
    assert.ok(retired.IsValid());

    const win = escapeMenu.addChild(doc.create("Panel", { id: "SettingsWindow" }));
    win.addChild(doc.create("Panel", { id: "SettingsHeader" }));
    const body = win.addChild(doc.create("Panel", { id: "SettingsBody" }));
    const list = body.addChild(doc.create("Panel", { id: "SettingsList" }));
    clock.advance(125);
    assert.equal(list.GetChildCount(), 0, "a queued event from the old shell must not render the new one");

    g.$.BuildUI();
    const input = win.FindChildTraverse("SettingsSearchInput");
    input.SetFocus();
    input.text = "Minimalist Item Bar";
    input._fire("ontextentrychange");
    staleInput.text = "Show Build ID";
    staleInput._fire("ontextentrychange");
    staleInput._fire("oninputsubmit");
    staleClear.activate();

    clock.advance(125);
    const [row] = list.FindChildrenWithClassTraverse("SearchResultRow");
    assert.equal(row.FindChildrenWithClassTraverse("SettingLabel")[0].text, input.text);
    assert.equal(g.currentSearchQuery, input.text);
    assert.equal(doc.focused, input);
    assert.deepEqual(doc.eventErrors, []);
});
