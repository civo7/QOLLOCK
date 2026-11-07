"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");

for (const inHideout of [false, true]) test(`retired combat readout stays absent with retained settings (hideout=${inHideout})`, () => {
    const env = createHud({ inHideout }); env.assertLoaded();
    const Q = env.sandbox.global.QOL;
    const saved = { ENABLE_COMBAT_STATUS: 1, COMBAT_STATUS_SCALE: 178, COMBAT_STATUS_X_OFFSET: -940,
        COMBAT_STATUS_Y_OFFSET: -875, COMBAT_STATUS_OPACITY: 0.4, COMBAT_STATUS_HIDE_NORMAL: 1, COMBAT_STATUS_HIDE_SCOREBOARD: 1 };
    Q.core.ConfigAdapter.loadFromFlat(saved); env.clock.advance(1000);
    assert.equal(Q.core.FeatureRegistry.getManifest("ql_combat_status"), null);
    assert.equal(env.root.FindChildTraverse("QOLCombatStatusOverlay"), null);
    assert.equal(Q.presentation.elements.some(element => element.id === "combatStatus"), false);
    assert.equal(Q.core.Scheduler.getWorkSnapshot().some(owner => owner.id === "ql_combat_status"), false);
    const exported = Q.core.ConfigAdapter.exportToFlat();
    const defaults = Q.buildDefaultConfig();
    for (const key of Object.keys(saved)) assert.equal(exported[key], defaults[key], key);
    assert.deepEqual(env.clock.errors, []);
});
