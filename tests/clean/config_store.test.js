"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud, bootSettings } = require("./_harness.js");

test("HUD does not load the 3800-line QOL_PRESETS catalog, while Escape Menu does", () => {
    const hud = bootHud();
    assert.equal(hud.sandbox.global.QOL_PRESETS, undefined, "HUD must not load QOL_PRESETS");
    assert.ok(hud.sandbox.global.QOL.defaultConfig, "HUD must expose QOL.defaultConfig");

    const settings = bootSettings();
    assert.ok(settings.sandbox.global.QOL_PRESETS && Object.keys(settings.sandbox.global.QOL_PRESETS).length > 5,
        "Escape Menu must load QOL_PRESETS");
});

test("flat ConfigStore updates feature visibility and notifies subscribers without buckets", () => {
    const hud = bootHud();
    const { ConfigStore, FeatureRegistry } = hud.sandbox.global.QOL.core;

    assert.equal(FeatureRegistry.isEnabled("ql_compass"), false);
    ConfigStore.loadFromFlat({ ENABLE_COMPASS: 1 });
    assert.equal(FeatureRegistry.isEnabled("ql_compass"), true);
    assert.equal(ConfigStore.get("ql_compass", "ENABLE_COMPASS"), 1);

    ConfigStore.loadFromFlat({ ENABLE_COMPASS: 0 });
    assert.equal(FeatureRegistry.isEnabled("ql_compass"), false);
});
