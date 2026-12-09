"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud, bootSettings } = require("./_harness.js");

test("hud.xml boots cleanly and all registered features survive enable/disable cycle", () => {
    const env = bootHud({ inHideout: false });
    const QOL = env.sandbox.global.QOL;
    assert.ok(QOL && QOL.core && QOL.core.FeatureRegistry, "FeatureRegistry must be loaded");

    const registry = QOL.core.FeatureRegistry;
    const ids = registry.getRegisteredIds();
    assert.ok(ids.length >= 45, `Expected manifests registered, got ${ids.length}`);

    for (const id of ids) {
        registry.enable(id);
        registry.disable(id);
    }

    assert.equal(env.clock.errors.length, 0, `Unexpected scheduled errors:\n${env.diagnose()}`);
});

test("hud_escape_menu.xml boots cleanly without load errors", () => {
    const env = bootSettings();
    const g = env.sandbox.global;
    assert.ok(g.QOL && typeof g.QOL.buildDefaultConfig === "function", "QOL.buildDefaultConfig must be available in Escape Menu");
    assert.ok(g.QOL_DEFAULT_CONFIG && Object.keys(g.QOL_DEFAULT_CONFIG).length > 100, "QOL_DEFAULT_CONFIG must be populated");
    assert.equal(env.clock.errors.length, 0, "Unexpected scheduled errors in Escape Menu");
});
