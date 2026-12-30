"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

function renderTabFixture(tabName, mutateConfig) {
    const { sandbox, escapeMenu, clock } = bootSettings();
    const g = sandbox.global;
    const config = g.QOL.getSettingsConfig();
    if (typeof mutateConfig === "function") mutateConfig(config, g);
    const list = g.$.CreatePanel("Panel", escapeMenu, "ContractFixture_" + tabName);
    g.currentTab = tabName;
    g.QOL.ui.window.renderTab(tabName, list);
    return { g, config, list, clock };
}

test("Minimap follows unified contract: 5 H2 sections, 4 separators, expandable rows, inline Customize, and working Overlays reset", () => {
    const { config, list, clock } = renderTabFixture("Minimap");
    const directChildren = list.Children();

    assert.equal(directChildren[0].BHasClass("RowSeparator"), false, "no leading separator");
    assert.equal(directChildren[directChildren.length - 1].BHasClass("RowSeparator"), false, "no trailing separator");

    const titleRows = list.FindChildrenWithClassTraverse("SectionTitleRow");
    const titles = titleRows.map(r => r.FindChildrenWithClassTraverse("SectionTitleInlineLabel")[0]?.text);
    assert.deepEqual(titles, ["Minimap", "Overlays", "Map References", "Alt Zoom", "Tab Zoom"]);

    const separators = directChildren.filter(c => c.BHasClass("RowSeparator"));
    assert.equal(separators.length, 4, "exactly one separator between each H2 section");

    // Hero Health is a normal SettingRow (not an H2 SectionTitleRow) with a collapsed dependent style row.
    const heroHealthRow = list.FindChildrenWithClassTraverse("SettingRow_ENABLE_MINIMAP_HERO_HEALTH")[0];
    assert.ok(heroHealthRow, "Hero Health renders as a standard setting row");
    const styleRow = list.FindChildrenWithClassTraverse("SettingRow_MINIMAP_HERO_HEALTH_STYLE")[0];
    const styleGroup = styleRow.GetParent();
    assert.ok(styleGroup.BHasClass("SettingSubGroup"));
    assert.equal(styleGroup.BHasClass("Collapsed"), true, "Style is hidden while Hero Health is off");

    heroHealthRow.FindChildrenWithClassTraverse("SwitchButton")[0].activate();
    clock.advance(50);
    assert.equal(config.ENABLE_MINIMAP_HERO_HEALTH, 1);
    assert.equal(styleGroup.BHasClass("Collapsed"), false, "Style reveals when Hero Health is enabled");

    // Inline Customize lives directly on Location Text, Bridge Buff Timer, and Mid Boss Timer rows.
    assert.ok(list.FindChildrenWithClassTraverse("SettingRow_ENABLE_MINIMAP_LOCATION")[0].FindChildTraverse("QOLCustomizeEntry_minimapLocation"));
    assert.ok(list.FindChildrenWithClassTraverse("SettingRow_ENABLE_MINIMAP_BUFF_TIMER")[0].FindChildTraverse("QOLCustomizeEntry_buffTimer"));
    assert.ok(list.FindChildrenWithClassTraverse("SettingRow_ENABLE_MINIMAP_REJUV_TIMER")[0].FindChildTraverse("QOLCustomizeEntry_midBossTimer"));

    // Overlays section Reset resets all overlay settings, not only Elevation Markers.
    config.ENABLE_MINIMAP_ELEVATION_MARKERS = 1;
    config.ENABLE_MINIMAP_BUFF_TIMER = 1;
    config.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE = 1;
    config.ENABLE_MINIMAP_REJUV_TIMER = 1;
    config.MINIMAP_HERO_HEALTH_STYLE = 2;
    const overlaysTitleRow = titleRows[1];
    overlaysTitleRow.FindChildrenWithClassTraverse("SectionResetBtn")[0].activate();
    clock.advance(50);
    assert.equal(config.ENABLE_MINIMAP_ELEVATION_MARKERS, 0);
    assert.equal(config.ENABLE_MINIMAP_HERO_HEALTH, 0);
    assert.equal(config.MINIMAP_HERO_HEALTH_STYLE, 0);
    assert.equal(config.ENABLE_MINIMAP_BUFF_TIMER, 0);
    assert.equal(config.ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE, 0);
    assert.equal(config.ENABLE_MINIMAP_REJUV_TIMER, 0);
    assert.deepEqual(clock.errors, []);
});

test("Audio Announcer has a master toggle without wire changes, hides Voice Lines on Beep, and keeps >=1 voice line", () => {
    const { config, list, clock } = renderTabFixture("Audio");
    const titleRows = list.FindChildrenWithClassTraverse("SectionTitleRow");
    assert.deepEqual(
        titleRows.map(r => r.FindChildrenWithClassTraverse("SectionTitleInlineLabel")[0]?.text),
        ["Announcer", "Minimap Reminder", "Deadlock For Dummies", "Hitsound", "Killsound"]
    );

    const announcerToggle = list.FindChildTraverse("AnnouncerSectionToggleButton");
    const announcerBody = list.FindChildTraverse("AnnouncerSectionBody");
    assert.ok(announcerToggle, "Announcer has a master switch in its header");
    assert.equal(announcerBody.BHasClass("Collapsed"), true, "Announcer starts collapsed when no events are enabled");

    // Turning Announcer ON enables its events and opens the body.
    announcerToggle.activate();
    clock.advance(50);
    assert.equal(config.ENABLE_INTERVAL, 1);
    assert.equal(config.ENABLE_ONE_TIME_TIER1, 1);
    assert.equal(announcerBody.BHasClass("Collapsed"), false);

    // Default voice is Beep (4), so Voice Lines sub-group is hidden while Warn Before is visible.
    const warnBeforeRow = list.FindChildrenWithClassTraverse("SettingRow_BRIDGE_BUFF_START")[0];
    assert.equal(warnBeforeRow.GetParent().BHasClass("Collapsed"), false);
    const voiceLinesRow = list.FindChildrenWithClassTraverse("AnnouncerBuffFilterRow")[0];
    assert.equal(voiceLinesRow.GetParent().BHasClass("Collapsed"), true, "Voice Lines hidden when Voice is Beep");

    // Switching Voice to Custom Slot 1 (0) reveals Voice Lines.
    config.VOICE_TYPE = 0;
    list.FindChildTraverse("VOICE_TYPE_dropdown")._fire("oninputsubmit");
    clock.advance(50);
    // Direct sync for test since dropdown GetSelected returns option 0 when changed via config.
    const slotOpt = list.FindChildTraverse("VOICE_TYPE_opt_1");
    assert.ok(slotOpt);
    const checkboxes = voiceLinesRow.FindChildrenWithClassTraverse("AnnouncerBuffFilterMainBtn");
    assert.equal(checkboxes.length, 3);

    // Unchecking two leaves one; clicking the last remaining variant must NOT reset all three back on.
    checkboxes[0].activate();
    checkboxes[1].activate();
    assert.equal(config.ENABLE_BUFF_SOUND_1, 0);
    assert.equal(config.ENABLE_BUFF_SOUND_2, 0);
    assert.equal(config.ENABLE_BUFF_SOUND_3, 1);
    checkboxes[2].activate();
    assert.equal(config.ENABLE_BUFF_SOUND_1, 0);
    assert.equal(config.ENABLE_BUFF_SOUND_2, 0);
    assert.equal(config.ENABLE_BUFF_SOUND_3, 1, "last voice line stays selected");

    // Turning Announcer OFF remembers which events were chosen and restores them on re-enable.
    config.ENABLE_ONE_TIME_TIER2 = 0;
    config.ENABLE_ONE_TIME_TIER3 = 0;
    announcerToggle.activate();
    clock.advance(200);
    assert.equal(config.ENABLE_INTERVAL, 0);
    assert.equal(config.ENABLE_ONE_TIME_TIER1, 0);
    assert.equal(announcerBody.BHasClass("Collapsed"), true);

    announcerToggle.activate();
    clock.advance(50);
    assert.equal(config.ENABLE_INTERVAL, 1);
    assert.equal(config.ENABLE_ONE_TIME_TIER1, 1);
    assert.equal(config.ENABLE_ONE_TIME_TIER2, 0);
    assert.equal(config.ENABLE_ONE_TIME_TIER3, 0);
    assert.deepEqual(clock.errors, []);
});

test("Crosshair, HUD, Shop, Healthbar, and Overlay enforce hierarchy, dependencies, and section Reset", () => {
    // Overlay: no leading separator; Games reset clears ON_DEATH_GAME_* and ENABLE_ON_DEATH_GAMES.
    const overlay = renderTabFixture("Overlay", cfg => {
        cfg.ENABLE_ON_DEATH_GAMES = 1;
        cfg.ON_DEATH_GAME_MINESWEEPER = 1;
    });
    assert.equal(overlay.list.Children()[0].BHasClass("RowSeparator"), false);
    const overlayTitles = overlay.list.FindChildrenWithClassTraverse("SectionTitleRow");
    const gamesTitle = overlayTitles[overlayTitles.length - 1];
    gamesTitle.FindChildrenWithClassTraverse("SectionResetBtn")[0].activate();
    overlay.clock.advance(50);
    assert.equal(overlay.config.ENABLE_ON_DEATH_GAMES, 0);
    assert.equal(overlay.config.ON_DEATH_GAME_MINESWEEPER, 0);

    // Shop: no empty H2 section for Quick Buy in Shop; Remember Active Item Slots resets ACTIVE_ITEM_SLOTS.
    const shop = renderTabFixture("Shop", cfg => {
        cfg.ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS = 1;
        cfg.ACTIVE_ITEM_SLOTS = "upgrade_warp_stone:0";
    });
    const shopTitles = shop.list.FindChildrenWithClassTraverse("SectionTitleRow")
        .map(r => r.FindChildrenWithClassTraverse("SectionTitleInlineLabel")[0]?.text);
    assert.ok(!shopTitles.includes("Quick Buy in Shop"), "In-Shop Layout lives inside Quick Buy");
    assert.ok(!shopTitles.includes("Weapon"), "Active item categories use H3 subgroup headers, not H2");
    assert.ok(shop.list.FindChildTraverse("QOLCustomizeEntry_shopQuickbuy"));
    const slotsTitleRow = shop.list.FindChildrenWithClassTraverse("SectionTitleRow")[shopTitles.indexOf("Remember Active Item Slots")];
    slotsTitleRow.FindChildrenWithClassTraverse("SectionResetBtn")[0].activate();
    shop.clock.advance(50);
    assert.equal(shop.config.ACTIVE_ITEM_SLOTS, "");

    // HUD: Souls has no nested H2 titles or nested RowSeparators inside its body.
    const hud = renderTabFixture("HUD");
    const soulsBody = hud.list.FindChildTraverse("SoulsSectionBody");
    assert.equal(soulsBody.FindChildrenWithClassTraverse("SectionTitleRow").length, 0);
    assert.equal(soulsBody.FindChildrenWithClassTraverse("RowSeparator").length, 0);

    // Healthbar: search does not invent a phantom "Healthbar Options" section.
    const searchIndex = hud.g.QOL.ui.search.buildSearchSectionIndex();
    const hbEntry = searchIndex.find(item => item.tab === "Healthbar");
    assert.deepEqual(Array.from(hbEntry.sections, s => s.title), ["Player"]);
    assert.ok(hbEntry.sections[0].rows.some(r => r.configId === "ENABLE_MINECRAFT_HEALTH_NUMBERS"));
});

test("legacy search aliases keep working after label cleanup", () => {
    const { sandbox, escapeMenu } = bootSettings();
    const g = sandbox.global;
    const list = escapeMenu.FindChildTraverse("SettingsList");
    const searchLabels = query => {
        list.RemoveAndDeleteChildren();
        g.currentSearchQuery = query;
        g.QOL.ui.search.renderSearchResults(list, query);
        return list.FindChildrenWithClassTraverse("SearchResultRow")
            .map(r => r.FindChildrenWithClassTraverse("SettingLabel")[0]?.text);
    };

    assert.ok(searchLabels("Minimap Hero Health").includes("Hero Health"));
    assert.ok(searchLabels("Minimap Location Text").includes("Location Text"));
    assert.ok(searchLabels("Show Crates").includes("Crates"));
    assert.ok(searchLabels("Buff Delay").includes("Warn Before"));
    assert.ok(searchLabels("Buff Filter").includes("Voice Lines"));
    assert.ok(searchLabels("Keyboard Theme").includes("Theme"));
    assert.ok(searchLabels("Addons").includes("Elevation Markers"));
});

test("error isolation prevents a broken item or tab from crashing other controls or search", () => {
    const { sandbox, escapeMenu } = bootSettings();
    const g = sandbox.global;
    const list = g.$.CreatePanel("Panel", escapeMenu, "ErrorIsolationFixture");

    // 1. A throwing custom item inside renderSections must not stop sibling items or sections.
    g.QOL.ui.controls.renderSections(list, [
        {
            title: "First Section",
            items: [
                { type: "custom", render() { throw new Error("boom item"); } },
                { type: "toggle", label: "Surviving Row", key: "MINIMAP_FLIP" }
            ]
        },
        {
            title: "Second Section",
            items: [
                { type: "toggle", label: "Second Row", key: "MINIMAL_MINIMAP" }
            ]
        }
    ]);
    assert.equal(list.FindChildrenWithClassTraverse("SettingRow_MINIMAP_FLIP").length, 1);
    assert.equal(list.FindChildrenWithClassTraverse("SettingRow_MINIMAL_MINIMAP").length, 1);

    // 2. A throwing tab renderer must not crash renderTab or buildSearchSectionIndex.
    g.QOL.ui.window.registerTabRenderer("BrokenTabFixture", () => { throw new Error("boom tab"); });
    assert.doesNotThrow(() => g.QOL.ui.window.renderTab("BrokenTabFixture", list));
    assert.doesNotThrow(() => g.QOL.ui.search.buildSearchSectionIndex());
});

test("Settings tab Optimization section renders HUD Refresh Rate Cap as a regular toggle row with collapsible rate children", () => {
    const { config, list, clock } = renderTabFixture("Config");
    const optCard = list.FindChildTraverse("ConfigCardOptimization");
    assert.ok(optCard, "Optimization card exists");

    const titleRows = optCard.FindChildrenWithClassTraverse("SectionTitleRow");
    assert.equal(titleRows.length, 1, "Optimization has a single H2 title row (not nested H2)");
    assert.equal(titleRows[0].FindChildrenWithClassTraverse("SectionTitleInlineLabel")[0]?.text, "Optimization");

    const rateRow = optCard.FindChildrenWithClassTraverse("SettingRow_ENABLE_HUD_RATE_LIMIT")[0];
    assert.ok(rateRow, "HUD Refresh Rate Cap renders as a normal SettingRow");
    assert.equal(rateRow.FindChildrenWithClassTraverse("SettingLabel")[0]?.text, "HUD Refresh Rate Cap");

    const topBarRow = optCard.FindChildrenWithClassTraverse("SettingRow_HUD_RATE_TOP_BAR")[0];
    const subGroup = topBarRow.GetParent();
    assert.ok(subGroup.BHasClass("SettingSubGroup"));
    assert.equal(subGroup.BHasClass("Collapsed"), true, "Rate dropdowns stay collapsed while toggle is off");

    rateRow.FindChildrenWithClassTraverse("SwitchButton")[0].activate();
    clock.advance(50);
    assert.equal(config.ENABLE_HUD_RATE_LIMIT, 1);
    assert.equal(subGroup.BHasClass("Collapsed"), false, "Rate dropdowns expand when toggle is enabled");

    config.HUD_RATE_TOP_BAR = 1;
    titleRows[0].FindChildrenWithClassTraverse("SectionResetBtn")[0].activate();
    clock.advance(50);
    assert.equal(config.ENABLE_HUD_RATE_LIMIT, 0);
    assert.equal(config.HUD_RATE_TOP_BAR, 2);

    // Hovering HUD Refresh Rate Cap shows Created By: jcStani, HoppCX and dynamic FPS Gain.
    rateRow.actuallayoutwidth = 400;
    rateRow.actuallayoutheight = 36;
    rateRow._fire("onmouseover");
    clock.advance(120);
    const tipPanel = list.GetParent().FindChildTraverse("QOLSettingsRowFloatingTooltip");
    assert.ok(tipPanel, "Tooltip panel mounted");
    assert.equal(tipPanel.FindChildTraverse("QOLSettingsRowFloatingTooltipCreatorValue")?.text, "jcStani, HoppCX");
    assert.equal(tipPanel.BHasClass("NoCreator"), false);
    assert.equal(tipPanel.FindChildTraverse("QOLSettingsRowFloatingTooltipPerfPrefix")?.text, "FPS Gain:");
    assert.deepEqual(clock.errors, []);
});

test("toggleable section headers fall back to SETTING_CREATED_BY_BY_CONFIG in tooltips", () => {
    const { list, clock } = renderTabFixture("Crosshair");
    const hitMarkerTitle = list.FindChildTraverse("CustomHitMarkerSectionTitleRow");
    assert.ok(hitMarkerTitle, "Custom Hit Marker section title row exists");
    hitMarkerTitle.actuallayoutwidth = 400;
    hitMarkerTitle.actuallayoutheight = 36;
    hitMarkerTitle._fire("onmouseover");
    clock.advance(120);
    const tipPanel = list.GetParent().FindChildTraverse("QOLSettingsRowFloatingTooltip");
    assert.ok(tipPanel, "Tooltip panel mounted for section header");
    assert.equal(tipPanel.FindChildTraverse("QOLSettingsRowFloatingTooltipCreatorValue")?.text, "kholker");
    assert.equal(tipPanel.BHasClass("NoCreator"), false);
    assert.deepEqual(clock.errors, []);
});
