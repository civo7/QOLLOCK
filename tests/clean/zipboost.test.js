"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay } = require("../native_hud_fixture.js");

test("Zip Boost follows late and replaced hints and buffs under the current gameplay owner", () => {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, classes = []) => parent.addChild(doc.create("Panel", { id, classes }));
    const hint = (owner, state) => add(add(add(owner, "RightContainer"), "PriorityBucket0"),
        "citadel_ability_zipline_boost_", [state]);
    const core = add(root, "", ["HudCore"]);
    let gameplay = add(core, "gameplay_hud");
    const alive = add(gameplay, "gameplay_hud_alive");
    const crosshair = add(alive, "crosshair");
    const retired = add(root, "Retired");
    add(add(retired, "StatusEffects"), "status_citadel_ability_zipline_boost");
    const expect = (state) => {
        clock.advance(500);
        const label = gameplay.FindChildTraverse("QOLZipBoostState");
        assert.equal(label.text.split(" ")[0], state);
        assert.equal(clock.errors.length, 0);
    };

    ConfigStore.set("ql_zipboost", "ENABLE_ZIP_BOOST", 1);
    FeatureRegistry.enable("ql_zipboost");
    expect("READY");
    const hints = add(crosshair, "button_hints_container");
    const first = hint(hints, "in_use");
    expect("ACTIVE");
    first.SetParent(retired);
    hint(hints, "active");
    expect("READY");

    const effects = add(alive, "StatusEffects");
    add(effects, "status_citadel_ability_zipline_boost");
    expect("ACTIVE");
    effects.SetParent(retired);
    expect("READY");
    hints.SetParent(retired);
    hint(add(crosshair, "button_hints_container"), "in_use");
    expect("ACTIVE");

    const old = gameplay;
    old.SetParent(retired);
    gameplay = add(core, "gameplay_hud");
    const fresh = add(add(gameplay, "gameplay_hud_alive"), "crosshair");
    hint(add(fresh, "button_hints_container"), "active");
    expect("READY");
    assert.equal(old.FindChild("QOLZipBoostOverlay"), null);
    gameplay.FindChildTraverse("QOLZipBoostState").SetParent(retired);
    expect("READY");

    FeatureRegistry.disable("ql_zipboost");
    clock.advance(500);
    assert.equal(gameplay.FindChild("QOLZipBoostOverlay"), null);
    FeatureRegistry.enable("ql_zipboost");
    expect("READY");
});

test("Zip Boost keeps an attached gameplay sibling until its ID or HudCore stops matching", () => {
    const { root, clock, sandbox } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const first = gameplay($, root);
    const core = first.GetParent();
    ConfigStore.set("ql_zipboost", "ENABLE_ZIP_BOOST", 1);
    FeatureRegistry.enable("ql_zipboost");
    const overlay = first.FindChild("QOLZipBoostOverlay");
    assert.ok(overlay);

    const earlier = $.CreatePanel("Panel", core, "gameplay_hud");
    core.MoveChildBefore(earlier, first);
    clock.advance(500);
    assert.ok(first.FindChild("QOLZipBoostOverlay") === overlay);
    assert.equal(earlier.FindChild("QOLZipBoostOverlay"), null);

    first.id = "RetiredGameplay";
    clock.advance(500);
    assert.equal(first.FindChild("QOLZipBoostOverlay"), null);
    assert.ok(earlier.FindChild("QOLZipBoostOverlay"));

    core.RemoveClass("HudCore");
    const current = gameplay($, root);
    clock.advance(500);
    assert.equal(earlier.FindChild("QOLZipBoostOverlay"), null);
    assert.ok(current.FindChild("QOLZipBoostOverlay"));
    assert.equal(clock.errors.length, 0);
});
