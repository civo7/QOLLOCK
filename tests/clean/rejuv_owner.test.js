"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { matchClock, minimapHost } = require("../native_hud_fixture.js");

function rejuv() {
    const { root, doc, clock, sandbox } = bootHud();
    const { $, QOL } = sandbox.global;
    const { core } = QOL;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const retired = add(root, "Retired");
    const gameTime = matchClock($, root);
    const gameClock = gameTime.GetParent();
    const top = gameClock.GetParent();
    gameTime.text = "12:00";
    const charges = add(top, "RejuvenatorCharges");
    const readout = parent => {
        const hud = add(parent, "RejuvHUD");
        const capture = add(parent, "RejuvBuff");
        return {
            hud, img: $.CreatePanel("Image", hud, "RejuvImgHUD"), text: $.CreatePanel("Label", hud, "RejuvTimeHUD"),
            capture, remaining: $.CreatePanel("Label", capture, "RejuvTimeBuff")
        };
    };
    const enable = (minimapOnly = false) => {
        if (minimapOnly) {
            const map = add(minimapHost($, root), "minimap_container");
            add(add(map, "HudMinimapContainer"), "hud_minimap");
        }
        core.ConfigStore.loadFromFlat({ ENABLE_REJUV_HUD: minimapOnly ? 0 : 1, ENABLE_MINIMAP_REJUV_TIMER: minimapOnly ? 1 : 0 });
        core.FeatureRegistry.enable("ql_rejuv_hud");
        if (minimapOnly) core.FeatureRegistry.enable("ql_minimap_timers");
        clock.advance(1000);
    };
    const refresh = () => core.EventBus.emit("engine:game_state_changed");
    const tick = text => {
        gameTime.text = text;
        clock.advance(1000);
        assert.equal(clock.errors.length, 0);
    };
    return { $, add, retired, root, top, gameClock, charges, readout, enable, refresh, tick, core, clock };
}

test("Rejuv discovers late charges and distinguishes partial source loss from a cleared capture", () => {
    const { add, retired, top, charges, readout, enable, tick } = rejuv();
    const { text, remaining, capture } = readout(top);
    add(charges, "RejuvenatorEnemy");
    enable();
    assert.equal(text.text, "Spawn");
    const friendly = add(charges, "RejuvenatorFriendly", "RejuvCount_1");
    const timer = add(charges, "RejuvenatorTimer", "has_rejuv");
    tick("12:01");
    assert.equal(text.text, "7:00");
    assert.equal(remaining.text, "3:00");

    friendly.SetParent(retired);
    timer.SetParent(retired);
    add(charges, "RejuvenatorTimer");
    tick("12:02");
    assert.equal(remaining.text, "2:59");
    add(charges, "RejuvenatorFriendly");
    tick("12:03");
    assert.equal(capture.BHasClass("pop-in"), true);
    tick("12:04");
    assert.equal(capture.style.opacity, "0.00");
    assert.equal(capture.BHasClass("pop-in"), false, "the completed fade releases the visibility gate");
});

test("a late native buff starts one capture across a live TopBar swap and a timer gap", () => {
    const { add, retired, top, gameClock, charges, readout, enable, tick, core } = rejuv();
    const old = readout(top);
    enable();
    add(charges, "RejuvenatorTimer", "has_rejuv");
    tick("12:01");
    assert.equal(old.remaining.text, "3:00");

    const next = add(top.GetParent(), "TopBar");
    top.SetParent(retired);
    gameClock.SetParent(next);
    core.EventBus.emit("engine:game_state_changed");
    const current = readout(next);
    tick("12:02");
    assert.equal(old.hud.BHasClass("red"), false);
    assert.equal(old.img.BHasClass("white"), false);
    assert.equal(old.capture.style.opacity, "0.00");
    assert.equal(current.remaining.text, "2:59");
    tick("15:01");
    add(add(next, "RejuvenatorCharges"), "RejuvenatorTimer", "has_rejuv");
    tick("15:02");
    assert.equal(current.capture.style.opacity, "0.00");
});

test("Rejuv transfers the rotation window to the current image and survives a missing TopBar", () => {
    const { add, retired, top, gameClock, charges, readout, enable, refresh, tick, clock, core } = rejuv();
    const old = readout(top);
    const friendly = add(charges, "RejuvenatorFriendly");
    enable();
    friendly.AddClass("RejuvCount_1");
    refresh();
    assert.equal(old.img.BHasClass("rotating"), true);

    old.img.SetParent(retired);
    const replacement = add(old.hud, "RejuvImgHUD");
    clock.advance(799);
    refresh();
    assert.equal(old.img.BHasClass("rotating"), false);
    assert.equal(old.img.BHasClass("reverse"), false);
    assert.equal(replacement.BHasClass("rotating"), true);
    clock.advance(1);
    refresh();
    assert.equal(replacement.BHasClass("rotating"), false);
    assert.equal(replacement.BHasClass("reverse"), true);

    const hudCore = top.GetParent();
    top.SetParent(retired);
    core.EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.equal(replacement.BHasClass("reverse"), false);
    assert.equal(old.capture.BHasClass("pop-out"), false);
    assert.equal(old.capture.style.opacity, "0.00");
    const next = add(hudCore, "TopBar");
    gameClock.SetParent(next);
    core.EventBus.emit("engine:game_state_changed");
    const current = readout(next);
    tick("12:01");
    assert.equal(old.text.text, "7:00");
    assert.equal(current.text.text, "6:59");
    assert.equal(current.remaining.text, "2:59");
    assert.equal(current.img.BHasClass("reverse"), true);
    core.FeatureRegistry.disable("ql_rejuv_hud");
    assert.equal(current.img.BHasClass("reverse"), false);
    assert.equal(current.capture.style.opacity, "0.00");
});

test("Rejuv ignores retired charges and updates only the minimap until the HUD is enabled", () => {
    const { add, retired, root, top, charges, readout, enable, tick, core } = rejuv();
    const old = readout(top);
    const enemy = add(charges, "RejuvenatorEnemy");
    enable(true);
    const minimap = root.FindChildTraverse("QOLMinimapRejuvTime");
    charges.SetParent(retired);
    enemy.AddClass("RejuvCount_2");
    const active = add(top, "RejuvenatorCharges");
    tick("12:01");
    assert.equal(minimap.text, "Spawn");
    add(active, "RejuvenatorEnemy", "RejuvCount_1");
    tick("12:02");
    assert.equal(minimap.text, "7:00");
    assert.equal(old.text.text, "");
    assert.equal(old.capture.style.opacity, undefined);

    core.ConfigStore.set("ql_rejuv_hud", "ENABLE_REJUV_HUD", 1);
    assert.equal(old.text.text, "7:00");
    old.hud.SetParent(retired);
    const next = add(top, "RejuvHUD");
    const label = add(next, "RejuvTimeHUD");
    tick("12:03");
    assert.equal(old.img.BHasClass("reverse"), false);
    assert.equal(label.text, "6:59");
    label.SetParent(retired);
    const late = add(next, "RejuvImgHUD");
    const fresh = add(next, "RejuvTimeHUD");
    tick("12:04");
    assert.equal(late.BHasClass("reverse"), true);
    assert.equal(label.text, "6:59");
    assert.equal(fresh.text, "6:58");
    core.ConfigStore.set("ql_rejuv_hud", "ENABLE_REJUV_HUD", 0);
    assert.equal(late.BHasClass("reverse"), false);
    tick("12:05");
    assert.equal(minimap.text, "6:57");
    assert.equal(fresh.text, "6:58");
});

test("Rejuv follows a same-second promotion and releases a retired TopBar on game-state change", () => {
    const { add, top, gameClock, readout, enable, tick, clock, core } = rejuv();
    const owner = top.GetParent();
    const first = readout(top);
    enable();
    assert.equal(first.img.BHasClass("white"), true);

    const earlier = add(owner, "TopBar");
    const promoted = readout(earlier);
    owner.MoveChildBefore(earlier, top);
    gameClock.SetParent(earlier);
    core.EventBus.emit("engine:game_state_changed");
    clock.advance(250);
    assert.equal(first.img.BHasClass("white"), false);
    assert.equal(promoted.text.text, "Spawn");

    earlier.id = "RetiredTopBar";
    gameClock.SetParent(top);
    core.EventBus.emit("engine:game_state_changed");
    tick("12:01");
    assert.equal(promoted.img.BHasClass("white"), false);
    assert.equal(first.img.BHasClass("white"), true);
});

test("the top-bar bridge and rejuvenator clocks only render when their own setting is enabled", () => {
    const { add, top, readout, enable, tick, core } = rejuv();
    const bridge = add(add(top, "BuffHUD"), "BuffTimeHUD");
    const rejuvTime = readout(top).text;
    enable();
    tick("12:01");
    assert.equal(bridge.text, "");
    assert.equal(rejuvTime.text, "Spawn");

    core.ConfigStore.set("ql_rejuv_hud", "ENABLE_BUFF_HUD", 1);
    core.ConfigStore.set("ql_rejuv_hud", "ENABLE_REJUV_HUD", 0);
    rejuvTime.text = "inactive";
    tick("12:02");
    assert.equal(bridge.text, "2:58");
    assert.equal(rejuvTime.text, "inactive");
});

test("Rejuv follows Valve's visible cooldown, then counts through a missing label and ignores a frozen buff label", () => {
    const { add, retired, top, charges, readout, enable, tick } = rejuv();
    const { text, remaining } = readout(top);
    const timer = add(charges, "RejuvenatorTimer", "midboss_cooldown");
    const label = add(timer, "MidbossTimerLabel");
    label.text = "3:24";
    enable();
    assert.equal(text.text, "3:24");
    assert.equal(text.GetParent().BHasClass("red"), false);
    label.SetParent(retired);
    tick("12:01");
    assert.equal(text.text, "3:23");
    const next = add(timer, "MidbossTimerLabel");
    next.text = "3:20";
    tick("12:02");
    assert.equal(text.text, "3:20");
    timer.AddClass("has_rejuv");
    next.text = "6:54";
    tick("12:03");
    assert.equal(text.text, "3:19");
    assert.equal(remaining.text, "3:00");
    timer.RemoveClass("has_rejuv");
    timer.RemoveClass("midboss_cooldown");
    tick("12:04");
    assert.equal(text.text, "3:18");
});

test("Rejuv uses one boss kill for delayed charges and counts the next phase only after respawn", () => {
    const { $, add, root, top, charges, readout, enable, tick } = rejuv();
    const { text, remaining } = readout(top);
    const friendly = add(charges, "RejuvenatorFriendly");
    add(friendly, "UnrelatedChild", "RejuvCount_4");
    const enemy = add(charges, "RejuvenatorEnemy");
    const marker = add(add(add(add(minimapHost($, root), "minimap_container"), "HudMinimapContainer"), "hud_minimap"),
        "Boss", "mid_boss", "map_button", "midboss_spawned");
    enable();
    assert.equal(text.text, "Spawn");
    marker.RemoveClass("midboss_spawned");
    tick("12:01");
    assert.equal(text.text, "7:00");
    enemy.AddClass("RejuvCount_3");
    tick("12:02");
    assert.equal(text.text, "6:59");
    assert.equal(remaining.text, "3:00");
    enemy.RemoveClass("RejuvCount_3");
    marker.AddClass("midboss_spawned");
    tick("18:59");
    assert.equal(text.text, "Spawn");
    marker.RemoveClass("midboss_spawned");
    tick("19:00");
    assert.equal(text.text, "6:00");
});
