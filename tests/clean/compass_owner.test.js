"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function compass() {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, EventBus, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, classes = []) => parent.addChild(doc.create("Panel", { id, classes }));
    const gameplay = add(add(root, "", ["HudCore"]), "gameplay_hud");
    const host = add(add(gameplay, "", ["clamp_width"]), "minimap_persp");
    const container = add(host, "minimap_container");
    const map = add(add(container, "HudMinimapContainer"), "hud_minimap");
    const image = (player, angle) => {
        const panel = add(player, "MainImage");
        panel.style.preTransformRotate2d = angle + "deg";
        return panel;
    };
    const cone = (angle, renderer = map) => {
        const player = add(renderer, "", ["player", "client_cone_fov", "active"]);
        player.style.position = "20% 20% 0%";
        image(player, angle);
        return player;
    };
    const expectHeading = (text, ms = 75) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.equal(gameplay.FindChildTraverse("QOLCompassDegree")?.text, text);
    };
    const enable = () => {
        ConfigStore.loadFromFlat({ ENABLE_COMPASS: 1, ENABLE_COMPASS_SPEED: 1, MINIMAP_ROTATE_WITH_PLAYER: 1 });
        FeatureRegistry.enable("ql_compass");
    };
    return { root, gameplay, map, add, image, cone, enable, expectHeading, clock, ConfigStore, EventBus, FeatureRegistry, sandbox };
}

test("Compass and map rotation drop a destroyed heading image and start fresh motion samples", () => {
    const { gameplay, map, image, cone, enable, expectHeading } = compass();
    const player = cone(45);
    const speed = () => gameplay.FindChildTraverse("QOLSpeedLabel").text;
    enable();
    expectHeading("45°", 250);
    assert.equal(speed(), "0");
    assert.equal(map.style.preTransformRotate2d, "-135.00deg");

    player.FindChild("MainImage").DeleteAsync(0);
    const replacement = image(player, 150);
    expectHeading("150°");
    assert.equal(speed(), "--");
    assert.equal(map.style.preTransformRotate2d, "120.00deg");

    replacement.DeleteAsync(0);
    player.style.transform = "rotate(25deg)";
    expectHeading("25°");
    const late = image(player, 85);
    expectHeading("85°", 250);
    late.DeleteAsync(0);
    image(player, 110);
    expectHeading("110°", 600);
});

test("Compass follows the current direct cone, including a live replacement and fallback", () => {
    const { gameplay, map, add, image, cone, enable, expectHeading, clock, FeatureRegistry } = compass();
    const local = add(map, "", ["player", "localplayer"]);
    image(local, 10);
    const first = cone(30);
    enable();
    expectHeading("30°");
    const second = cone(60);
    first.RemoveClass("active");
    expectHeading("60°");
    second.SetParent(add(map, "Decoration"));
    expectHeading("10°");
    local.DeleteAsync(0);
    const third = cone(90);
    expectHeading("90°");

    const earlier = cone(120);
    map.MoveChildBefore(earlier, third);
    expectHeading("120°", 2100);
    FeatureRegistry.disable("ql_compass");
    clock.advance(250);
    assert.ok(!gameplay.FindChild("QOLCompassRoot"));
    assert.ok(!gameplay.FindChild("QOLSpeedRoot"));
    earlier.RemoveClass("active");
    FeatureRegistry.enable("ql_compass");
    expectHeading("90°");
});

test("Compass retires readouts attached to a living but reparented gameplay owner on game-state change", () => {
    const { root, gameplay, map, add, cone, enable, expectHeading, clock, EventBus } = compass();
    cone(45);
    enable();
    expectHeading("45°");

    const core = gameplay.GetParent();
    gameplay.SetParent(add(root, "Retired"));
    const current = add(core, "gameplay_hud");
    const host = add(add(current, "", ["clamp_width"]), "minimap_persp");
    const renderer = add(add(add(host, "minimap_container"), "HudMinimapContainer"), "hud_minimap");
    cone(25, renderer);
    EventBus.emit("engine:game_state_changed");
    clock.advance(75);
    assert.equal(gameplay.IsValid(), true);
    assert.ok(!gameplay.FindChild("QOLCompassRoot"));
    assert.ok(!gameplay.FindChild("QOLSpeedRoot"));
    assert.equal(current.FindChildTraverse("QOLCompassDegree")?.text, "25°");
    assert.equal(map.style.preTransformRotate2d, undefined);
    assert.equal(renderer.style.preTransformRotate2d, "-115.00deg");
    assert.equal(clock.errors.length, 0);
});

test("Compass reconciles a moved tick and readout without rebuilding their intact parents", () => {
    const { root, gameplay, add, cone, enable, expectHeading } = compass();
    cone(45);
    enable();
    expectHeading("45°");

    const overlay = gameplay.FindChild("QOLCompassRoot");
    const tape = overlay.FindChildTraverse("QOLCompassTicks");
    const tick = tape.FindChild("QOLCompassTick5");
    const label = overlay.FindChildTraverse("QOLCompassDegree");
    const retired = add(root, "Retired");
    tick.SetParent(retired);
    label.SetParent(retired);
    expectHeading("45°", 600);
    assert.ok(gameplay.FindChild("QOLCompassRoot") === overlay);
    assert.ok(overlay.FindChildTraverse("QOLCompassTicks") === tape);
    assert.equal(tick.IsValid(), false);
    assert.equal(label.IsValid(), false);
    assert.equal(tape.FindChild("QOLCompassTick5").style.opacity, "1.00");
    assert.equal(overlay.FindChildTraverse("QOLCompassDegree").style.visibility, "visible");
});

test("A game-state event moves static flip to the first live renderer", () => {
    const { map, add, ConfigStore, EventBus, FeatureRegistry } = compass();
    ConfigStore.set("ql_compass", "MINIMAP_FLIP", 1);
    FeatureRegistry.enable("ql_compass");
    const flipped = panel => panel.BHasClass("qol_minimap_flip_active");
    assert.equal(map.style.preTransformRotate2d, "180.00deg");
    assert.equal(flipped(map), true);

    const owner = map.GetParent();
    const replacement = add(owner, "hud_minimap");
    owner.MoveChildBefore(replacement, map);
    EventBus.emit("engine:game_state_changed");
    assert.equal(map.IsValid(), true);
    assert.equal(map.style.preTransformRotate2d, undefined);
    assert.equal(flipped(map), false);
    assert.equal(replacement.style.preTransformRotate2d, "180.00deg");
    assert.equal(flipped(replacement), true);
});

test("speed-only mode starts at the native position cadence and still follows motion", () => {
    const { gameplay, cone, clock, sandbox, ConfigStore, FeatureRegistry } = compass();
    const player = cone(45);
    const { QOL } = sandbox.global;
    QOL.state.perfEnabled = true;
    ConfigStore.loadFromFlat({ ENABLE_COMPASS: 0, ENABLE_COMPASS_SPEED: 1, MINIMAP_ROTATE_WITH_PLAYER: 0 });
    FeatureRegistry.enable("ql_compass");
    const speed = gameplay.FindChildTraverse("QOLSpeedLabel");
    clock.advance(99);
    assert.equal(QOL.state.perfStats?.["mf.ql_compass"]?.count ?? 0, 0);
    player.style.position = "20.1% 20% 0%";
    clock.advance(1);
    assert.equal(QOL.state.perfStats["mf.ql_compass"].count, 1);
    assert.ok(Number(speed.text) > 0);
    assert.equal(clock.errors.length, 0);
});
