"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function compass() {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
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
    const cone = angle => {
        const player = add(map, "", ["player", "client_cone_fov", "active"]);
        player.style.position = "20% 20% 0%";
        image(player, angle);
        return player;
    };
    const expectHeading = (text, ms = 75) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.equal(gameplay.FindChildTraverse("QOLCompassDegree").text, text);
    };
    const enable = () => {
        ConfigStore.loadFromFlat({ ENABLE_COMPASS: 1, ENABLE_COMPASS_SPEED: 1, MINIMAP_ROTATE_WITH_PLAYER: 1 });
        FeatureRegistry.enable("ql_compass");
    };
    return { gameplay, map, add, image, cone, enable, expectHeading, clock, FeatureRegistry };
}

test("Compass and map rotation drop a moved heading image and start fresh motion samples", () => {
    const { gameplay, map, add, image, cone, enable, expectHeading } = compass();
    const player = cone(45);
    const speed = () => gameplay.FindChildTraverse("QOLSpeedLabel").text;
    enable();
    expectHeading("45°", 250);
    assert.equal(speed(), "0");
    assert.equal(map.style.preTransformRotate2d, "-135.00deg");

    player.FindChild("MainImage").SetParent(add(player, "Decoration"));
    const replacement = image(player, 150);
    expectHeading("150°");
    assert.equal(speed(), "--");
    assert.equal(map.style.preTransformRotate2d, "120.00deg");

    replacement.DeleteAsync(0);
    player.style.transform = "rotate(25deg)";
    expectHeading("25°");
    const late = image(player, 85);
    expectHeading("85°", 250);
    player.MoveChildBefore(image(player, 110), late);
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
    assert.equal(gameplay.FindChild("QOLCompassRoot"), null);
    assert.equal(gameplay.FindChild("QOLSpeedRoot"), null);
    earlier.RemoveClass("active");
    FeatureRegistry.enable("ql_compass");
    expectHeading("90°");
});
