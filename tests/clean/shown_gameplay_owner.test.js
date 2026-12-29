"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

test("combat HUD presentation follows the current direct HudCore, including late gameplay", () => {
    const { root, doc, clock, sandbox } = bootHud();
    const { hud, EventBus } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const first = add(root, "", "HudCore");
    const old = add(first, "gameplay_hud");
    const shown = () => hud.findShownGameplayHud(root);
    assert.ok(!shown());
    root.AddClass("joined_team");
    root.AddClass("connectedToHideout");
    assert.ok(shown() === old);

    first.SetParent(add(root, "Retired"));
    const core = add(root, "", "HudCore");
    const current = add(core, "gameplay_hud", "gShopOpen");
    EventBus.emit("engine:game_state_changed");
    assert.equal(hud.isGameplayHudShown(root), false);
    current.RemoveClass("gShopOpen");
    assert.ok(shown() === current);
    root.AddClass("InHideout");
    assert.ok(!shown());
    root.RemoveClass("InHideout");

    current.DeleteAsync(0);
    clock.advance(10);
    assert.ok(old.IsValid());
    assert.ok(!shown());
    const late = add(core, "gameplay_hud");
    clock.advance(600);
    assert.ok(shown() === late);
    assert.equal(clock.errors.length, 0);
});

test("crosshair stats leave a retired gameplay panel on game-state change", () => {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry, EventBus } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    root.AddClass("joined_team");
    const core = add(root, "", "HudCore");
    const old = add(core, "gameplay_hud");
    const stats = add(core, "hudActivePlayerStats");
    const weapon = add(add(stats, "StatList"), "WeaponColumn");
    const modifier = add(add(weapon, "fireRateContainer", "shouldShow"), "", "miniModifierCore");
    modifier.addChild(doc.create("Label", { classes: ["statNumber"] })).text = "14";
    modifier.addChild(doc.create("Label", { classes: ["statPostfix"] })).text = "%";
    const overlay = parent => parent.FindChild("QOLCrosshairStatsOverlay");
    const rate = parent => overlay(parent)?.FindChildTraverse("QOLCrosshairStatRow_fireRate_value")?.text;

    ConfigStore.set("ql_crosshair_stats", "ENABLE_CROSSHAIR_STATS", 1);
    FeatureRegistry.enable("ql_crosshair_stats");
    clock.advance(150);
    assert.equal(rate(old), "14%");
    old.SetParent(add(root, "Retired"));
    const current = add(core, "gameplay_hud");
    EventBus.emit("engine:game_state_changed");
    clock.advance(150);
    assert.ok(old.IsValid());
    assert.ok(!overlay(old));
    assert.equal(rate(current), "14%");

    FeatureRegistry.disable("ql_crosshair_stats");
    clock.advance(150);
    assert.ok(!overlay(current));
    assert.equal(clock.errors.length, 0);
});
