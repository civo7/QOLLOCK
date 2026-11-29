"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const load = require("./load_settings_environment");

test("Shop Customize exposes independent stats geometry, history, reset and saved exchange", () => {
    const e = load(), Q = e.global.QOL;
    Q.ui.window.setOpen(true); e.clock.advance(500);
    const add = (parent, id, classes = []) => parent.addChild(e.doc.create("Panel", { id, classes }));
    const core = add(e.hud.root, "", ["HudCore"]);
    const shop = add(add(core, "CitadelHudHeroShop"), "Shop");
    const main = add(shop, "MainPanel"), nav = add(shop, "NavPanel");
    const stats = add(nav, "TestPanel");
    Object.assign(stats, { actuallayoutwidth: 650, actuallayoutheight: 1080 });
    for (const [index, id] of ["HeroStatsWeapon", "HeroStatsArmor", "HeroStatsTech"].entries()) {
        Object.assign(add(stats, id), { actuallayoutwidth: 650, actuallayoutheight: 160, actualyoffset: index * 160 });
    }
    const find = id => e.em.FindChildTraverse(id);
    assert.equal(Q.ui.customize.start(null, { elementId: "shop" }), true);
    assert.ok(find("QOLCustomizeSelect_recentPurchases"), "shop section includes purchases");
    assert.ok(find("QOLCustomizeSelect_shopStats"), "shop section includes native stats");
    find("QOLCustomizeSelect_shopStats")._fire("onactivate");
    find("QOLCustomize_ENABLE_SHOP_STATS")._fire("onactivate");
    assert.equal(find("QOLCustomize_SHOP_STATS_X_OFFSET").text, "0");
    assert.equal(find("QOLCustomize_SHOP_STATS_Y_OFFSET").text, "0");
    assert.equal(find("QOLCustomizeFrame_shopStats").style.height, "480px", "exclude empty full-height owner space");
    const edit = (suffix, value) => {
        const input = find("QOLCustomize_SHOP_STATS_" + suffix); assert.ok(input, suffix);
        input.text = String(value); input._fire("oninputsubmit");
    };
    edit("X_OFFSET", 83); edit("Y_OFFSET", -42); edit("SCALE", 135); edit("OPACITY", 47);
    e.clock.advance(1200);
    assert.equal(stats.style.x, "83px"); assert.equal(stats.style.y, "42px");
    assert.equal(stats.style.uiScale, "135%"); assert.equal(stats.style.opacity, "0.47");
    assert.equal(main.style.x, undefined);
    assert.equal(e.global.MOD_CONFIG.SHOP_STATS_X_OFFSET, 0);
    find("QOLCustomizeReset")._fire("onactivate"); e.clock.advance(1200);
    assert.equal(stats.style.x, undefined); assert.equal(stats.style.y, undefined); assert.equal(stats.style.uiScale, undefined);
    find("QOLCustomizeUndo")._fire("onactivate"); e.clock.advance(1200);
    assert.equal(stats.style.x, "83px");
    find("QOLCustomizeCancel")._fire("onactivate"); e.clock.advance(1200);
    assert.equal(stats.style.x, undefined); assert.equal(stats.style.opacity, undefined);
    Q.ui.customize.start(null, { elementId: "shopStats" });
    find("QOLCustomize_ENABLE_SHOP_STATS")._fire("onactivate");
    edit("X_OFFSET", 83); edit("SCALE", 135);
    find("QOLCustomizeApply")._fire("onactivate"); e.clock.advance(1200);
    const imported = Q.ui.modal.tryApplyImportStringWithDiagnostics(Q.ui.configTab.getCurrentExportSettingsString());
    assert.equal(imported.ok, true); assert.equal(imported.candidateConfig.SHOP_STATS_X_OFFSET, 83);
    assert.equal(imported.candidateConfig.SHOP_STATS_SCALE, 135);
    assert.equal(Q.settings.normalize("SHOP_STATS_X_OFFSET", "invalid"), null);
    assert.equal(Q.settings.normalize("SHOP_STATS_OPACITY", -1), 0);
    stats.SetParent(add(e.hud.root, "RetiredStats"));
    const replacement = add(nav, "TestPanel"); e.clock.advance(2200);
    assert.equal(stats.style.x, undefined); assert.equal(replacement.style.x, "83px");
    assert.equal(replacement.style.uiScale, "135%");
    e.hud.sandbox.global.QOL.core.FeatureRegistry.disable("ql_heroshop");
    assert.equal(replacement.style.x, undefined); assert.equal(replacement.style.uiScale, undefined);
    e.hud.sandbox.global.QOL.core.FeatureRegistry.enable("ql_heroshop"); e.clock.advance(1200);
    assert.equal(replacement.style.x, "83px"); assert.equal(replacement.style.uiScale, "135%");
    assert.deepEqual(e.clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

test("shop Customize moves and scales each surface without switching the shared layout", () => {
    const e = load(), Q = e.global.QOL;
    Q.ui.window.setOpen(true); e.clock.advance(500);
    const add = (parent, id, classes = []) => parent.addChild(e.doc.create("Panel", { id, classes }));
    const core = add(e.hud.root, "", ["HudCore"]);
    const shop = add(add(core, "CitadelHudHeroShop"), "Shop");
    const nav = add(shop, "NavPanel");
    const main = add(shop, "MainPanel"), stats = add(nav, "TestPanel"), purchases = add(nav, "RecentPurchasesPanel");
    add(stats, "HeroStatsWeapon"); add(purchases, "RecentPurchasesContainer");
    e.hud.root.AddClass("gShopOpen");
    const persistence = Q.core.persistence;
    persistence.writeStorageConfigRawToUi(persistence.getUIRoot(), e.global.WrapConfigForStorage({
        ...e.global.MOD_CONFIG, SHOP_STATS_X_OFFSET: 0, SHOP_STATS_Y_OFFSET: 0,
        RECENT_PURCHASES_PANEL_X_OFFSET: 0, RECENT_PURCHASES_PANEL_Y_OFFSET: 0
    }));
    e.global.SyncConfigFromStorage(); e.clock.advance(800);
    for (const panel of [stats, purchases]) {
        // The simulator does not apply CSS. Saved zeros must leave its anchor in control.
        assert.equal(panel.style.x, undefined);
        assert.equal(panel.style.y, undefined);
    }
    assert.equal(Q.ui.customize.start(null, { elementId: "shop" }), true);
    const find = id => e.em.FindChildTraverse(id);
    const select = id => find("QOLCustomizeSelect_" + id)._fire("onactivate");
    const edit = (key, value) => {
        const input = find("QOLCustomize_" + key);
        input.text = String(value); input._fire("oninputsubmit");
    };
    select("shopStats"); find("QOLCustomize_ENABLE_SHOP_STATS")._fire("onactivate");
    select("recentPurchases"); find("QOLCustomize_ENABLE_SHOP_RECENT_PURCHASES")._fire("onactivate");
    assert.equal(find("QOLCustomize_RECENT_PURCHASES_PANEL_X_OFFSET").text, "0");
    assert.equal(find("QOLCustomize_RECENT_PURCHASES_PANEL_Y_OFFSET").text, "0");
    e.clock.advance(1200);
    const geometry = panel => [panel.style.x, panel.style.y, panel.style.uiScale, panel.style.ignoreParentFlow];
    const layout = () => [e.hud.root.BHasClass("qol_free_shop_placement"), ...[shop, nav].map(geometry)];
    const baseline = layout();
    for (const [id, panel, x, y, scale, renderedScale] of [
        ["shop", main, "SHOP_OFFSET_X", "SHOP_OFFSET_Y", "SHOP_SCALE", "150%"],
        ["shopStats", stats, "SHOP_STATS_X_OFFSET", "SHOP_STATS_Y_OFFSET", "SHOP_STATS_SCALE", "150%"],
        ["recentPurchases", purchases, "RECENT_PURCHASES_PANEL_X_OFFSET", "RECENT_PURCHASES_PANEL_Y_OFFSET", "RECENT_PURCHASES_PANEL_SCALE", "195%"]
    ]) {
        select(id);
        const otherPanels = [main, stats, purchases].filter(other => other !== panel);
        const otherGeometry = otherPanels.map(geometry);
        edit(x, 120); edit(y, -80); edit(scale, 150);
        e.clock.advance(1200);
        assert.deepEqual(layout(), baseline, `${id} leaves shared placement unchanged`);
        assert.deepEqual(otherPanels.map(geometry), otherGeometry, `${id} leaves the other owners alone`);
        assert.deepEqual(geometry(panel), ["120px", "80px", renderedScale, undefined]);
        edit(x, 0); edit(y, 0); edit(scale, 100);
        e.clock.advance(1200);
        assert.deepEqual(layout(), baseline);
        assert.deepEqual(geometry(panel), [undefined, undefined, undefined, undefined]);
        assert.deepEqual(otherPanels.map(geometry), otherGeometry);
    }
    find("QOLCustomizeCancel")._fire("onactivate");
    assert.deepEqual(e.clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

for (const hideout of [false, true]) test(`Recent Purchases draft reaches the shop owner (hideout=${hideout})`, () => {
    const e = load(), Q = e.global.QOL;
    Q.ui.window.setOpen(true); e.clock.advance(500);
    const add = (parent, id, classes = []) => parent.addChild(e.doc.create("Panel", { id, classes }));
    const core = add(e.hud.root, "", ["HudCore"]);
    const shop = add(add(core, "CitadelHudHeroShop"), "Shop");
    const nav = add(shop, "NavPanel");
    const purchases = add(nav, "RecentPurchasesPanel");
    add(purchases, "RecentPurchasesContainer");
    Object.assign(purchases, { actuallayoutwidth: 468, actuallayoutheight: 345 });
    if (hideout) e.hud.root.AddClass("connectedToHideout");
    e.hud.root.AddClass("gShopOpen");
    assert.equal(Q.ui.customize.start(null, { elementId: "recentPurchases" }), true);
    const find = id => e.em.FindChildTraverse(id);
    const edit = (key, value) => {
        const input = find("QOLCustomize_" + key); assert.ok(input, key);
        input.text = String(value); input._fire("oninputsubmit");
    };
    find("QOLCustomize_ENABLE_SHOP_RECENT_PURCHASES")._fire("onactivate");
    edit("RECENT_PURCHASES_PANEL_X_OFFSET", 120);
    edit("RECENT_PURCHASES_PANEL_Y_OFFSET", 80);
    e.clock.advance(1200);
    assert.equal(purchases.style.x, "120px");
    assert.equal(purchases.style.y, "-80px");
    find("QOLCustomizeCancel")._fire("onactivate"); e.clock.advance(1200);
    assert.equal(purchases.style.x, undefined);
    assert.equal(purchases.style.y, undefined);
    assert.deepEqual(e.clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

test("Customize binds purchases in the verified navigation owner before a same-ID shop content child", () => {
    const hud = createHud({ inHideout: false }); hud.assertLoaded();
    const { QOL: Q, $ } = hud.sandbox.global;
    Q.core.App.shutdown();
    const core = $.CreatePanel("Panel", hud.root, ""); core.AddClass("HudCore");
    const shop = $.CreatePanel("Panel", core, "CitadelHudHeroShop");
    const body = $.CreatePanel("Panel", shop, "Shop");
    const content = $.CreatePanel("Panel", body, "MainPanel");
    const other = $.CreatePanel("Panel", content, "RecentPurchasesPanel");
    const nav = $.CreatePanel("Panel", body, "NavPanel");
    const owner = $.CreatePanel("Panel", nav, "RecentPurchasesPanel");
    const catalog = Q.presentation;
    const element = catalog.elements.find(row => row.id === "recentPurchases");
    assert.equal(catalog.resolve(element, hud.root) === owner, true);
    assert.equal(catalog.resolve(element, hud.root) === other, false);
    owner.SetParent($.CreatePanel("Panel", null, "RetiredPurchaseOwner"));
    const replacement = $.CreatePanel("Panel", nav, "RecentPurchasesPanel");
    assert.equal(catalog.resolve(element, hud.root) === replacement, true);
    assert.equal(owner.IsValid(), true);
});

test("Shop Stats and in-shop Quick Buy apply separate geometry and release replaced or closed surfaces", () => {
    const { global: g, hud, clock } = load();
    const { $ } = hud.sandbox.global;
    const add = (parent, id, className = "") => {
        const panel = $.CreatePanel("Panel", parent, id);
        if (className) panel.AddClass(className);
        return panel;
    };
    const core = add(hud.root, "", "HudCore");
    const shop = add(add(core, "CitadelHudHeroShop"), "Shop");
    const duplicate = add(add(shop, "MainPanel"), "TestPanel");
    const nav = add(shop, "NavPanel");
    const stats = add(nav, "TestPanel");
    const lower = add(add(core, "StatsAndModsContainer"), "LowerLeft");
    const quickbuy = add(lower, "CitadelHudQuickbuy");
    const queue = add(quickbuy, "QuickBuyQueueContainer");
    const summary = add(quickbuy, "", "QuickbuyShopSummaryContainer");

    Object.assign(g.MOD_CONFIG, {
        ENABLE_SHOP_STATS: 1, SHOP_STATS_X_OFFSET: 51, SHOP_STATS_Y_OFFSET: -76, SHOP_STATS_SCALE: 73, SHOP_STATS_OPACITY: 0.68,
        QUICKBUY_X_OFFSET: 114, QUICKBUY_SCALE: 70,
        SHOP_QUICKBUY_X_OFFSET: 303, SHOP_QUICKBUY_Y_OFFSET: -40, SHOP_QUICKBUY_SCALE: 96, SHOP_QUICKBUY_OPACITY: 0.82
    });
    g.SaveAndSync();
    clock.advance(1100);
    assert.equal(stats.style.x, "51px");
    assert.equal(stats.style.y, "76px");
    assert.equal(stats.style.uiScale, "73%");
    assert.equal(stats.style.opacity, "0.68");
    assert.equal(duplicate.style.x, undefined);
    assert.equal(quickbuy.style.x, "114px");
    assert.equal(queue.style.x, undefined);

    hud.root.AddClass("gShopOpen");
    clock.advance(1100);
    assert.equal(quickbuy.style.x, undefined);
    assert.equal(quickbuy.style.uiScale, undefined);
    for (const panel of [queue, summary]) {
        assert.equal(panel.style.x, "303px");
        assert.equal(panel.style.y, "40px");
        assert.equal(panel.style.uiScale, "96%");
        assert.equal(panel.style.opacity, "0.82");
    }

    const retired = add(hud.root, "RetiredShopSurfaces");
    stats.SetParent(retired);
    queue.SetParent(retired);
    const replacementStats = add(nav, "TestPanel");
    const replacementQueue = add(quickbuy, "QuickBuyQueueContainer");
    clock.advance(1100);
    assert.equal(stats.style.x, undefined);
    assert.equal(queue.style.opacity, undefined);
    assert.equal(replacementStats.style.uiScale, "73%");
    assert.equal(replacementQueue.style.uiScale, "96%");

    Object.assign(g.MOD_CONFIG, { ENABLE_SHOP_STATS: 0, DISABLE_QUICK_BUY: 1 });
    g.SaveAndSync();
    clock.advance(1100);
    assert.equal(replacementStats.style.x, undefined);
    assert.equal(replacementQueue.style.x, undefined);
    assert.equal(summary.style.opacity, undefined);

    Object.assign(g.MOD_CONFIG, { ENABLE_SHOP_STATS: 1, DISABLE_QUICK_BUY: 0 });
    g.SaveAndSync();
    clock.advance(1100);
    assert.equal(replacementStats.style.x, "51px");
    assert.equal(replacementQueue.style.x, "303px");
    hud.root.RemoveClass("gShopOpen");
    clock.advance(1100);
    assert.equal(replacementQueue.style.x, undefined);
    assert.equal(summary.style.opacity, undefined);
    assert.equal(quickbuy.style.uiScale, "70%");
    assert.deepEqual(clock.errors, []);
});
