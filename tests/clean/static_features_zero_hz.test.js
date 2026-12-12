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
