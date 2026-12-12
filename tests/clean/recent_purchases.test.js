"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function fixture() {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, classes = [], type = "Panel") => parent.addChild(doc.create(type, { id, classes }));
    const core = add(root, "", ["HudCore"]);
    const retired = add(root, "Retired");
    const feature = "ql_recent_purchases";
    const shop = (heroShop) => {
        const panel = add(add(add(heroShop, "Shop"), "NavPanel"), "RecentPurchasesPanel");
        return { panel, container: add(panel, "RecentPurchasesContainer") };
    };
    const row = (container) => add(container, "", ["recentPurchase"]);
    const label = (purchase, name) => {
        const p = add(purchase, "", ["recentModPurchaseName"], "Label");
        p.text = name;
        return p;
    };
    const icon = (parent) => add(parent, "", ["mod_icon"]);
    const start = (notifications = 0) => {
        ConfigStore.set(feature, "ENABLE_SHOP_ITEM_NOTIFICATIONS", notifications);
        ConfigStore.set(feature, "ENABLE_HERO_PURCHASE_POPUPS", 0);
        ConfigStore.set(feature, "ENABLE_SHOP_RECENT_PURCHASES", 1);
        FeatureRegistry.enable(feature);
    };
    const tick = (ms = 250) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.deepEqual(Object.keys(FeatureRegistry.getErrorTotals()), []);
    };
    return { core, retired, add, shop, row, label, icon, start, tick };
}

test("recent purchase rows discard moved live parts and retry a late nested icon without row count changes", () => {
    const { core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const p = row(shop(add(core, "CitadelHudHeroShop")).container);
    const oldName = label(p, "Active Reload");
    const oldIcon = icon(p);
    const wrapper = add(p, "PartContainer");
    start(); tick();
    assert.equal(oldIcon.BHasClass("iconSet"), true);

    oldIcon.SetParent(retired);
    oldName.SetParent(retired);
    label(p, "Mystic Burst");
    const currentIcon = icon(p);
    tick();
    assert.equal(oldIcon.BHasClass("iconSet"), false);
    assert.equal(currentIcon.style.backgroundImage.includes("mystic_burst"), true);
    assert.equal(currentIcon.BHasClass("iconSet"), true);

    currentIcon.SetParent(retired);
    add(p, "Placeholder");
    tick();
    const lateIcon = icon(wrapper);
    tick();
    assert.equal(currentIcon.BHasClass("iconSet"), false);
    assert.equal(lateIcon.BHasClass("iconSet"), true);
});

test("recent purchases retire a still-live shop and seed the new native owner", () => {
    const { core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const oldRoot = add(core, "CitadelHudHeroShop");
    const oldShop = shop(oldRoot);
    const p = row(oldShop.container);
    label(p, "Active Reload");
    const oldIcon = icon(p);
    start(); tick();
    assert.equal(oldIcon.BHasClass("iconSet"), true);

    oldRoot.SetParent(retired);
    const newShop = shop(add(core, "CitadelHudHeroShop"));
    const next = row(newShop.container);
    label(next, "Mystic Burst");
    const newIcon = icon(next);
    tick(750);
    assert.equal(oldIcon.BHasClass("iconSet"), false);
    assert.equal(Boolean(oldShop.panel.FindChild("PurchaseFiltersContainer")), false);
    assert.equal(newIcon.BHasClass("iconSet"), true);
});

test("recent purchase notifications move to the replacement top bar without replaying prior rows", () => {
    const { core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const topBar = add(core, "TopBar");
    const { container } = shop(add(core, "CitadelHudHeroShop"));
    start(1); tick();

    const purchase = row(container);
    label(purchase, "Active Reload");
    icon(purchase);
    add(purchase, "", ["recentTimePurchased"], "Label").text = "01:40";
    add(purchase, "", ["recentModPurchaserHero"], "Label").text = "Bebop";
    tick();
    const labels = topBar.FindChild("QuickPurchasesPanel").FindChildrenWithClassTraverse("quickPurchaseName");
    assert.deepEqual(labels.map(p => p.text), ["Active Reload"]);

    topBar.SetParent(retired);
    const nextTopBar = add(core, "TopBar");
    tick(750);
    assert.equal(Boolean(topBar.FindChild("QuickPurchasesPanel")), false);
    assert.equal(nextTopBar.FindChild("QuickPurchasesPanel")
        .FindChildrenWithClassTraverse("quickPurchaseName").length, 0);
});
