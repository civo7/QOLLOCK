"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { minimapHost } = require("../native_hud_fixture.js");

const id = "ql_minimap_runtime";
const fixed = "QOLFixedMinimapIcons";

function fixture(minimalist = false) {
    const { root, clock, sandbox } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, EventBus, FeatureRegistry } = QOL.core;
    const add = (parent, name) => $.CreatePanel("Panel", parent, name);
    const retired = add(root, "Retired");
    const addRenderer = parent => {
        const renderer = add(parent, "hud_minimap");
        if (minimalist) {
            renderer.AddClass("dl_midtown");
            const backgrounds = add(renderer, "MinimapBackgroundTest");
            add(backgrounds, "map_render");
            add(backgrounds, "").AddClass("backgroundImage1");
        }
        return renderer;
    };
    const mount = () => {
        const host = minimapHost($, root);
        const location = add(host, "minimap_location");
        const viewport = add(host, "minimap_container");
        const frame = add(viewport, "minimap_frame");
        const renderer = addRenderer(add(viewport, "HudMinimapContainer"));
        return { host, location, viewport, frame, renderer };
    };
    FeatureRegistry.disable(id);
    const first = mount();
    ConfigStore.loadFromFlat({ MINIMAP_FIXED_ICON_SIZE: 1, MINIMAP_SMALL_SIZE: 550, MINIMAL_MINIMAP: Number(minimalist),
        MINIMAP_HIDE_NORMAL: 1, ENABLE_ALT_ZOOM: 1, MINIMAP_LARGE_SIZE_ALT: 750 });
    FeatureRegistry.enable(id);
    assert.equal(first.host.style.minWidth, "550px");
    assert.equal(first.location.style.opacity, "0.00");
    assert.equal(first.renderer.BHasClass(fixed), true);
    return { first, mount, retired, add, addRenderer, clock, EventBus, FeatureRegistry };
}

test("a single game-state event moves minimap geometry off a still-live retired host", () => {
    const { first, mount, retired, clock, EventBus, FeatureRegistry } = fixture();
    first.host.GetParent().SetParent(retired);
    const next = mount();
    EventBus.emit("engine:game_state_changed");
    assert.equal(first.host.IsValid(), true);
    assert.equal(first.host.style.minWidth, undefined);
    assert.equal(first.location.style.opacity, undefined);
    assert.equal(first.renderer.BHasClass(fixed), false);
    assert.equal(next.frame.style.width, "550px");
    assert.equal(next.location.style.opacity, "0.00");
    assert.equal(next.renderer.BHasClass(fixed), true);

    next.host.AddClass("gDetailView");
    EventBus.emit("engine:detail_view_changed");
    clock.advance(50);
    assert.equal(next.viewport.style.width, "750px");
    FeatureRegistry.disable(id);
    assert.equal(next.frame.style.width, undefined);
    assert.equal(next.renderer.BHasClass(fixed), false);
    assert.equal(clock.errors.length, 0);
});

test("minimalist polls follow a late frame, promoted renderer and moved host on game-state change", () => {
    const { first, mount, add, addRenderer, retired, clock, EventBus } = fixture(true);
    first.host.SetParent(retired);
    const next = mount();
    EventBus.emit("engine:game_state_changed");
    assert.equal(first.renderer.BHasClass(fixed), false);
    assert.equal(next.frame.style.width, "550px");

    next.frame.DeleteAsync(0);
    clock.advance(550);
    const frame = add(next.viewport, "minimap_frame");
    EventBus.emit("engine:game_state_changed");
    assert.equal(frame.style.width, "550px");

    const native = next.renderer.GetParent();
    const renderer = addRenderer(native);
    native.MoveChildBefore(renderer, next.renderer);
    EventBus.emit("engine:game_state_changed");
    assert.equal(next.renderer.BHasClass(fixed), false);
    assert.equal(renderer.BHasClass(fixed), true);
    assert.equal(clock.errors.length, 0);
});

test("minimalist geometry follows a replaced clamp on game-state change even with the whole old map still attached", () => {
    const { first, mount, retired, clock, EventBus } = fixture(true);
    first.host.GetParent().SetParent(retired);
    const next = mount();
    EventBus.emit("engine:game_state_changed");
    assert.equal(first.renderer.BHasClass(fixed), false);
    assert.equal(next.frame.style.width, "550px");
    assert.equal(clock.errors.length, 0);
});

test("replacing the live minimap background transfers opacity on game-state change even when layer count is unchanged", () => {
    const { first, add, retired, clock, EventBus, FeatureRegistry } = fixture(true);
    const bg = first.renderer.FindChild("MinimapBackgroundTest");
    const old = bg.FindChildrenWithClassTraverse("backgroundImage1")[0];
    const opacity = old.style.opacity;
    assert.ok(Number(opacity) > 0);
    old.SetParent(retired);
    const surface = add(bg, "");
    surface.AddClass("backgroundImage1");
    EventBus.emit("engine:game_state_changed");
    assert.equal(old.style.opacity, undefined);
    assert.equal(surface.style.opacity, opacity);

    const tunnel = add(bg, "");
    tunnel.AddClass("backgroundImage3");
    first.renderer.AddClass("in_tunnels");
    clock.advance(550);
    assert.equal(surface.style.opacity, "0");
    assert.equal(tunnel.style.opacity, opacity);
    FeatureRegistry.disable(id);
    assert.equal(tunnel.style.opacity, undefined);
    assert.equal(surface.style.opacity, undefined);
    assert.deepEqual(clock.errors, []);
});

test("a late Midtown background without a legacy map renderer follows floor changes and retirement", () => {
    const { first, add, retired, clock, EventBus } = fixture(true);
    const old = first.renderer.FindChild("MinimapBackgroundTest");
    const original = old.FindChildrenWithClassTraverse("backgroundImage1")[0];
    const opacity = original.style.opacity;
    old.SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    assert.equal(original.style.opacity, undefined);
    const bg = add(first.renderer, "MinimapBackgroundTest");
    const surface = add(bg, "");
    surface.AddClass("backgroundImage1");
    const underground = add(bg, "");
    underground.AddClass("backgroundImage2");
    clock.advance(550);
    assert.equal(surface.style.opacity, opacity);
    assert.equal(underground.style.opacity, "0");
    first.renderer.AddClass("is_underground");
    clock.advance(550);
    assert.equal(surface.style.opacity, "0");
    assert.equal(underground.style.opacity, opacity);
    assert.deepEqual(clock.errors, []);
});
