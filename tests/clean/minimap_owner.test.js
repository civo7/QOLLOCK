"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function fixture() {
    const { root, doc, clock, sandbox } = bootHud();
    const hud = sandbox.global.QOL.core.hud;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const mount = (target) => {
        const core = add(target, "", "HudCore");
        const gameplay = add(core, "gameplay_hud");
        const host = add(add(gameplay, "", "clamp_width"), "minimap_persp");
        const container = add(host, "minimap_container");
        add(container, "minimap_frame");
        const native = add(container, "HudMinimapContainer");
        return { core, host, container, native };
    };
    const retired = add(root, "Retired");
    add(retired, "hud_minimap");
    const read = (target = root, force = false) => hud.getMinimapPanels(target, force);
    return { root, clock, add, mount, retired, read, EventBus: sandbox.global.QOL.core.EventBus };
}

test("minimap readers drop a destroyed or game-state-retired renderer and retry a partial native map under its own HUD", () => {
    const { root, clock, add, mount, retired, read, EventBus } = fixture();
    const { host, container, native } = mount(root);
    const first = add(native, "hud_minimap");
    clock.advance(600);
    assert.ok(read().minimap === first);

    first.DeleteAsync(0);
    clock.advance(1);
    assert.ok(read().minimap === null);
    assert.ok(read().container === container);
    const other = add(root.GetParent(), "Hud");
    const otherMap = add(mount(other).native, "hud_minimap");
    assert.ok(read(other).minimap === otherMap);
    assert.ok(read().minimap === null);

    const next = add(native, "hud_minimap");
    clock.advance(600);
    assert.ok(read().renderer === next);
    const location = add(host, "minimap_location");
    clock.advance(750);
    assert.ok(read().location === location);
    location.SetParent(retired);
    const freshLocation = add(host, "minimap_location");
    EventBus.emit("engine:game_state_changed");
    assert.ok(read().location === freshLocation);
    assert.equal(clock.errors.length, 0);
});

test("minimap readers follow a promoted HUD branch on game-state change without periodic polling", () => {
    const { root, clock, add, mount, read, EventBus } = fixture();
    const first = mount(root);
    const old = add(first.native, "hud_minimap");
    add(first.host, "minimap_location");
    clock.advance(600);
    assert.ok(read().minimap === old);

    const next = mount(root);
    const renderer = add(next.native, "hud_minimap");
    root.MoveChildBefore(next.core, first.core);
    EventBus.emit("engine:game_state_changed");
    const map = read();
    assert.ok(map.minimap === renderer);
    assert.ok(map.container === next.container);
    assert.ok(map.host === next.host);
    assert.equal(clock.errors.length, 0);
});
