"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { lowerLeft } = require("../native_hud_fixture.js");

function itemBar() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const retired = add(root, "Retired");
    const bar = () => add(lowerLeft($, root), "ModsContainer");
    const icon = panel => {
        const child = add(add(panel, "ModIcon0"), "modIconContainer");
        child.AddClass("mod_icon_single_container");
        return child;
    };
    const set = (key, value) => ConfigStore.set("ql_items", key, value);
    FeatureRegistry.enable("ql_items");
    return { sandbox, clock, retired, bar, icon, set, FeatureRegistry };
}

test("shop and scoreboard events move item styles to the live bar and its current icons", () => {
    const { sandbox, retired, bar, icon, set, FeatureRegistry } = itemBar();
    const old = bar();
    const first = icon(old);
    set("ITEMS_X_OFFSET", 18);
    set("ITEMS_OPACITY", 0.4);
    assert.equal(old.style.x, "18px");
    assert.equal(first.style.opacity, "0.40");

    old.SetParent(retired);
    const current = bar();
    sandbox.dispatch("CitadelExitUpgradeShop");
    assert.equal(old.style.x, undefined);
    assert.equal(first.style.opacity, undefined);
    assert.equal(current.style.x, "18px");

    const late = icon(current);
    sandbox.dispatch("CitadelScoreboardToggle");
    assert.equal(late.style.opacity, "0.40");
    late.GetParent().SetParent(retired);
    sandbox.dispatch("CitadelExitUpgradeShop");
    assert.equal(late.style.opacity, undefined);
    const next = icon(current);
    sandbox.dispatch("CitadelExitUpgradeShop");
    assert.equal(next.style.opacity, "0.40");
    set("ITEMS_OPACITY", 1);
    assert.equal(next.style.opacity, undefined);
    FeatureRegistry.disable("ql_items");
    assert.equal(current.style.x, undefined);
});

test("a hidden item bar releases a missing owner and rebinds before the next retry", () => {
    const { sandbox, clock, retired, bar, set, FeatureRegistry } = itemBar();
    const manifest = FeatureRegistry.getManifest("ql_items");
    const old = bar();
    set("HUD_ITEMS_ENABLED", 0);
    assert.equal(old.BHasClass("qol-hidden"), true);
    assert.equal(manifest.test().passed, true);
    old.GetParent().SetParent(retired);
    sandbox.dispatch("CitadelGameStateChanged");
    assert.equal(old.BHasClass("qol-hidden"), false);
    assert.equal(old.style.visibility, undefined);
    assert.equal(manifest.test(), null, "a live but retired bar is not the HUD inventory");

    const current = bar();
    sandbox.dispatch("CitadelExitUpgradeShop");
    assert.equal(current.BHasClass("qol-hidden"), true);
    assert.equal(current.style.visibility, "collapse");
    FeatureRegistry.disable("ql_items");
    clock.advance(1100);
    assert.equal(current.BHasClass("qol-hidden"), false);
    assert.equal(current.style.visibility, undefined);
    assert.equal(clock.errors.length, 0);
});

test("item opacity recovers on a late bar and stops following it on disable", () => {
    const { sandbox, clock, bar, icon, set, FeatureRegistry } = itemBar();
    set("ITEMS_OPACITY", 0.6);
    const child = icon(bar());
    clock.advance(1100);
    assert.equal(child.style.opacity, "0.60");
    FeatureRegistry.disable("ql_items");
    sandbox.dispatch("CitadelScoreboardToggle");
    assert.equal(child.style.opacity, undefined);
    FeatureRegistry.enable("ql_items");
    assert.equal(child.style.opacity, "0.60");
    assert.equal(clock.errors.length, 0);
});
