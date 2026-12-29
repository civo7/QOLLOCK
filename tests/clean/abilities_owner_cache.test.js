"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

test("ability classes follow late, retired and reordered direct owners across HUDs", () => {
    const { root, doc, clock, sandbox } = bootHud();
    const { hud, EventBus } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const retired = add(root, "Retired");
    add(retired, "AbilitiesContainer", "gDetailView");
    const core = add(root, "", "HudCore");
    const active = () => hud.isHudClassActive(root, "gDetailView");
    const project = (target, enabled = 1) => hud.applyRootClasses(target, { ENABLE_CLEAN_STACKS: enabled });

    assert.equal(active(), false);
    const first = add(core, "AbilitiesContainer", "gDetailView");
    clock.advance(600);
    assert.equal(active(), true);
    project(root);
    assert.equal(first.BHasClass("clean_stacks_active"), true);

    const next = add(root, "", "HudCore");
    first.SetParent(next);
    const second = add(core, "AbilitiesContainer");
    EventBus.emit("engine:game_state_changed");
    assert.equal(active(), false);
    project(root);
    assert.equal(first.BHasClass("clean_stacks_active"), false);
    assert.equal(second.BHasClass("clean_stacks_active"), true);

    first.SetParent(retired);
    const third = add(next, "AbilitiesContainer", "gDetailView");
    root.MoveChildBefore(next, core);
    EventBus.emit("engine:game_state_changed");
    project(root);
    assert.equal(second.BHasClass("clean_stacks_active"), false);
    assert.equal(third.BHasClass("clean_stacks_active"), true);
    assert.equal(active(), true);
    next.SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    assert.equal(active(), false);

    const other = add(doc.root.GetParent(), "Hud");
    const current = add(add(other, "", "HudCore"), "AbilitiesContainer", "gDetailView");
    assert.equal(hud.isHudClassActive(other, "gDetailView"), true);
    project(other);
    assert.equal(third.BHasClass("clean_stacks_active"), false);
    assert.equal(current.BHasClass("clean_stacks_active"), true);
    project(other, 0);
    assert.equal(current.BHasClass("clean_stacks_active"), false);
    assert.equal(clock.errors.length, 0);
});

test("a retired gameplay owner cannot keep minimap detail view active after game-state change", () => {
    const { root, doc, clock, sandbox } = bootHud();
    const { hud, EventBus } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const core = add(root, "", "HudCore");
    const gameplay = add(core, "gameplay_hud", "gDetailView");
    clock.advance(1100);
    assert.equal(hud.isClassActive("gDetailView"), true);
    gameplay.SetParent(add(root, "Retired"));
    add(core, "gameplay_hud");
    EventBus.emit("engine:game_state_changed");
    assert.equal(hud.isClassActive("gDetailView"), false);
});
