"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

const ZERO_HZ_FEATURES = [
    "ql_topbar",
    "ql_bottom_bar",
    "ql_chat_geometry",
    "ql_stamina",
    "ql_items",
    "ql_souls",
    "ql_presentation_scale",
    "ql_stats_position",
    "ql_damage_impact",
    "ql_damage_report",
    "ql_minimap_location",
    "ql_heroshop",
    "ql_show_build_id",
    "ql_hit_marker",
    "ql_target_shapes",
    "ql_damage_numbers",
    "ql_combat_indicator"
];

test("static and event-driven features register zero active poll loops at default settings", () => {
    const env = bootHud({ inHideout: false });
    const QOL = env.sandbox.global.QOL;
    const registry = QOL.core.FeatureRegistry;
    const scheduler = QOL.core.Scheduler;

    for (const id of ZERO_HZ_FEATURES) {
        registry.enable(id);
    }

    const activeByOwner = scheduler.getActiveCountByOwner ? scheduler.getActiveCountByOwner() : null;
    if (activeByOwner) {
        for (const id of ZERO_HZ_FEATURES) {
            assert.equal(activeByOwner[id] || 0, 0, `${id} should have 0 active poll loops at defaults`);
        }
    }

    env.clock.advance(5000);
    assert.equal(env.clock.errors.length, 0, `Unexpected scheduled errors:\n${env.diagnose()}`);
});

test("ql_combat_indicator updates from engine:combat_changed without a polling loop", () => {
    const env = bootHud({ inHideout: false });
    const QOL = env.sandbox.global.QOL;
    const hud = env.doc.root.FindChild("Hud") || env.doc.root;
    QOL.core.ConfigStore.set("ql_combat_indicator", "ENABLE_COMBAT_INDICATOR", 1);
    QOL.core.FeatureRegistry.enable("ql_combat_indicator");

    hud.SetHasClass("gInCombat", true);
    QOL.core.EventBus.emit("engine:combat_changed", { inCombat: true });
    assert.equal(hud.BHasClass("combat_indicator_active"), true, "combat_indicator_active should be set during combat");

    hud.SetHasClass("gInCombat", false);
    QOL.core.EventBus.emit("engine:combat_changed", { inCombat: false });
    env.clock.advance(3100);
    assert.equal(hud.BHasClass("combat_indicator_active"), false, "combat_indicator_active should clear after 3s decay");
    assert.equal(env.clock.errors.length, 0, `Unexpected scheduled errors:\n${env.diagnose()}`);
});

test("Minimalist Item Bar follows the setting and releases its HUD class while the owner is disabled", () => {
    const env = bootHud();
    const { ConfigStore, FeatureRegistry } = env.sandbox.global.QOL.core;
    const owner = "ql_heroshop";
    const active = () => env.doc.root.BHasClass("simplify_items_active");

    FeatureRegistry.enable(owner);
    ConfigStore.set(owner, "ENABLE_SIMPLIFY_ITEMS", 1);
    assert.equal(active(), true);
    FeatureRegistry.disable(owner);
    assert.equal(active(), false);
    FeatureRegistry.enable(owner);
    assert.equal(active(), true);
    ConfigStore.set(owner, "ENABLE_SIMPLIFY_ITEMS", 0);
    assert.equal(active(), false);
});

test("Hero Shop stats release live retired and disabled panels without polling", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const core = add(root, "");
    core.AddClass("HudCore");
    const heroShop = add(core, "CitadelHudHeroShop");
    const shop = add(heroShop, "Shop");
    const nav = add(shop, "NavPanel");
    const old = add(nav, "TestPanel");
    add(shop, "MainPanel");
    const owner = "ql_heroshop";
    const pollOwners = [];
    const createLoop = QOL.core.Scheduler.createPollLoop;
    QOL.core.Scheduler.createPollLoop = (callback, seconds, feature) => {
        pollOwners.push(feature);
        return createLoop(callback, seconds, feature);
    };
    ConfigStore.set(owner, "ENABLE_SIMPLIFY_ITEMS", 1);
    ConfigStore.set(owner, "SHOP_STATS_X_OFFSET", 40);
    ConfigStore.set(owner, "ENABLE_SHOP_STATS", 1);
    FeatureRegistry.enable(owner);
    assert.equal(old.style.x, "40px");

    old.SetParent(add(root, "RetiredShopStats"));
    const current = add(nav, "TestPanel");
    EventBus.emit("engine:shop_opened");
    clock.advance(1);
    assert.equal(old.IsValid(), true);
    assert.notEqual(old.style.x, "40px");
    assert.equal(current.style.x, "40px");

    ConfigStore.set(owner, "ENABLE_SHOP_STATS", 0);
    assert.notEqual(current.style.x, "40px");
    assert.equal(heroShop.BHasClass("simplify_items_active"), true);
    assert.equal(pollOwners.includes(owner), false);
    assert.deepEqual(clock.errors, []);
});

test("GlobalClassChanged gShopOpen switches ql_presentation_scale between gameplay and shop Quick Buy without polling", () => {
    const { sandbox, root, clock } = bootHud({ inHideout: false });
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const add = (parent, id, cls) => {
        const panel = $.CreatePanel("Panel", parent, id);
        if (cls) panel.AddClass(cls);
        return panel;
    };
    const core = add(root, "", "HudCore");
    const lower = add(add(core, "StatsAndModsContainer"), "LowerLeft");
    const quickbuy = add(lower, "CitadelHudQuickbuy");
    const queue = add(quickbuy, "QuickBuyQueueContainer");
    const summary = add(quickbuy, "", "QuickbuyShopSummaryContainer");

    const owner = "ql_presentation_scale";
    const pollOwners = [];
    const createLoop = QOL.core.Scheduler.createPollLoop;
    QOL.core.Scheduler.createPollLoop = (callback, seconds, feature) => {
        pollOwners.push(feature);
        return createLoop(callback, seconds, feature);
    };

    ConfigStore.set(owner, "QUICKBUY_X_OFFSET", -410);
    ConfigStore.set(owner, "QUICKBUY_Y_OFFSET", 95);
    ConfigStore.set(owner, "QUICKBUY_SCALE", 94);
    ConfigStore.set(owner, "SHOP_QUICKBUY_X_OFFSET", 197);
    ConfigStore.set(owner, "SHOP_QUICKBUY_Y_OFFSET", -343);
    ConfigStore.set(owner, "SHOP_QUICKBUY_SCALE", 96);
    ConfigStore.set(owner, "SHOP_QUICKBUY_OPACITY", 0.85);
    FeatureRegistry.enable(owner);

    assert.equal(quickbuy.style.x, "-410px");
    assert.equal(quickbuy.style.y, "-95px");
    assert.equal(quickbuy.style.uiScale, "94%");
    assert.notEqual(queue.style.x, "197px");
    assert.notEqual(summary.style.x, "197px");

    // Opening the shop fires GlobalClassChanged("gShopOpen", true), never CitadelOpenUpgradeShop in HUD.
    root.AddClass("gShopOpen");
    sandbox.dispatch("GlobalClassChanged", ["gShopOpen", true]);
    clock.advance(1);
    assert.notEqual(quickbuy.style.x, "-410px");
    assert.notEqual(quickbuy.style.y, "-95px");
    assert.notEqual(quickbuy.style.uiScale, "94%");
    for (const part of [queue, summary]) {
        assert.equal(part.style.x, "197px");
        assert.equal(part.style.y, "343px");
        assert.equal(part.style.uiScale, "96%");
        assert.equal(part.style.opacity, "0.85");
    }

    // Closing via GlobalClassChanged releases shop overrides and restores gameplay Quick Buy placement.
    root.RemoveClass("gShopOpen");
    sandbox.dispatch("GlobalClassChanged", ["gShopOpen", false]);
    clock.advance(1);
    assert.equal(quickbuy.style.x, "-410px");
    assert.equal(quickbuy.style.y, "-95px");
    assert.equal(quickbuy.style.uiScale, "94%");
    for (const part of [queue, summary]) {
        assert.notEqual(part.style.x, "197px");
        assert.notEqual(part.style.y, "343px");
        assert.notEqual(part.style.uiScale, "96%");
        assert.notEqual(part.style.opacity, "0.85");
    }

    // Fallback when GlobalClassChanged omits the boolean argument reads current HUD gShopOpen class.
    root.AddClass("gShopOpen");
    sandbox.dispatch("GlobalClassChanged", ["gShopOpen"]);
    clock.advance(1);
    assert.equal(queue.style.x, "197px");
    assert.equal(summary.style.x, "197px");

    assert.equal(pollOwners.includes(owner), false);
    assert.deepEqual(clock.errors, []);
});
