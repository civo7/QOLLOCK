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
    const container = add(effects, "StatusEffectContainer");
    expect("READY");
    const buff = add(container, "status_citadel_ability_zipline_boost");
    expect("ACTIVE");
    buff.id = "unrelated";
    expect("READY");
    buff.id = "status_citadel_ability_zipline_boost";
    expect("ACTIVE");
    effects.SetParent(retired);
    expect("READY");
    add(add(alive, "StatusEffects"), "status_citadel_ability_zipline_boost");
    expect("ACTIVE");
    alive.FindChild("StatusEffects").SetParent(retired);
    expect("READY");
    hints.SetParent(retired);
    hint(add(crosshair, "button_hints_container"), "in_use");
    expect("ACTIVE");

    const old = gameplay;
    old.SetParent(retired);
    gameplay = add(core, "gameplay_hud");
    const fresh = add(add(gameplay, "gameplay_hud_alive"), "crosshair");
    hint(add(fresh, "button_hints_container"), "active");
    sandbox.global.QOL.core.EventBus.emit("engine:game_state_changed");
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

test("Zip Boost keeps an attached gameplay sibling until game-state invalidation", () => {
    const { root, clock, sandbox } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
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
    EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.equal(first.FindChild("QOLZipBoostOverlay"), null);
    assert.ok(earlier.FindChild("QOLZipBoostOverlay"));

    core.RemoveClass("HudCore");
    const current = gameplay($, root);
    EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.equal(earlier.FindChild("QOLZipBoostOverlay"), null);
    assert.ok(current.FindChild("QOLZipBoostOverlay"));
    assert.equal(clock.errors.length, 0);
});

test("Zip Boost reads a promoted countdown inside the same hint without borrowing a nearby one", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const play = gameplay($, root);
    const aim = add(add(play, "gameplay_hud_alive"), "crosshair");
    const hints = add(aim, "button_hints_container");
    const bucket = add(add(hints, "LeftContainer"), "PriorityBucket1");
    add(bucket, "context_label").text = "99s";
    const source = add(bucket, "citadel_ability_zipline_boost_");
    source.AddClass("on_cooldown");
    const row = add(source, "");
    row.AddClass("buttonRow");
    const old = add(row, "context_label");
    old.text = "42s";
    QOL.core.ConfigStore.set("ql_zipboost", "ENABLE_ZIP_BOOST", 1);
    QOL.core.FeatureRegistry.enable("ql_zipboost");
    const label = play.FindChildTraverse("QOLZipBoostState");
    assert.equal(label.text, "COOLDOWN 42s");
    const fresh = add(row, "context_label");
    fresh.text = "19s";
    row.MoveChildBefore(fresh, old);
    clock.advance(500);
    assert.equal(label.text, "COOLDOWN 19s");
    assert.equal(clock.errors.length, 0);
});
