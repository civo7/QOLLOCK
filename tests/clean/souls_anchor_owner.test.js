"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { lowerLeft } = require("../native_hud_fixture.js");

test("souls offsets follow the current stats branch and recover after a missing gold panel", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const gold = () => $.CreatePanel("CitadelHudSoulAPContainer", lowerLeft($, root), "gold_and_ap_container");
    const old = gold();
    FeatureRegistry.enable("ql_souls");
    ConfigStore.set("ql_souls", "SOULS_X_OFFSET", 42);
    assert.equal(old.style.x, "42px");

    old.GetParent().GetParent().SetParent(root);
    const current = gold();
    sandbox.dispatch("CitadelGameStateChanged");
    assert.ok(old.IsValid());
    assert.equal(old.style.x, undefined);
    assert.equal(current.style.x, "42px");

    current.SetParent(root);
    sandbox.dispatch("CitadelScoreboardToggle");
    assert.equal(current.style.x, undefined);
    const late = gold();
    clock.advance(1200);
    assert.equal(late.style.x, "42px");
    FeatureRegistry.disable("ql_souls");
    assert.equal(late.style.x, undefined);
    assert.equal(clock.errors.length, 0);
});
