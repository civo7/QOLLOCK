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
    const read = (target = root) => hud.getMinimapPanels(target);
    return { root, clock, add, mount, retired, read };
}

test("minimap readers drop a moved renderer and retry a partial native map under its own HUD", () => {
    const { root, clock, add, mount, retired, read } = fixture();
    const { host, container, native } = mount(root);
    const first = add(native, "hud_minimap");
    clock.advance(600);
    assert.ok(read().minimap === first);

    first.SetParent(retired);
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
    assert.ok(read().location === freshLocation);
    assert.equal(clock.errors.length, 0);
});

test("minimap readers follow a promoted HUD branch while all old handles remain live", () => {
    const { root, clock, add, mount, read } = fixture();
    const first = mount(root);
    const old = add(first.native, "hud_minimap");
    add(first.host, "minimap_location");
    clock.advance(600);
    assert.ok(read().minimap === old);

    const next = mount(root);
    const renderer = add(next.native, "hud_minimap");
    root.MoveChildBefore(next.core, first.core);
    clock.advance(2100);
    const map = read();
    assert.ok(map.minimap === renderer);
    assert.ok(map.container === next.container);
    assert.ok(map.host === next.host);
    assert.equal(clock.errors.length, 0);
});
