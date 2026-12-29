"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameClock, hudCore, matchClock, minimapHost } = require("../native_hud_fixture.js");

test("a retired live GameTime cannot freeze the top bar and minimap countdowns", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const first = matchClock($, root);
    first.text = "1:13";
    const owner = first.GetParent();
    const buff = $.CreatePanel("Panel", owner.GetParent(), "BuffHUD");
    const topTime = $.CreatePanel("Label", buff, "BuffTimeHUD");
    const map = $.CreatePanel("Panel", minimapHost($, root), "minimap_container");
    $.CreatePanel("Panel", $.CreatePanel("Panel", map, "HudMinimapContainer"), "hud_minimap");
    const abilities = $.CreatePanel("Panel", hudCore($, root), "AbilitiesContainer");
    abilities.AddClass("gDetailView");
    ConfigStore.loadFromFlat({
        ENABLE_BUFF_HUD: 1, ENABLE_MINIMAP_REJUV_TIMER: 1, ENABLE_MINIMAP_BUFF_TIMER: 1,
        ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 0, ENABLE_ALT_ZOOM: 1, MINIMAP_FIXED_ICON_SIZE: 1,
        MINIMAP_SMALL_SIZE: 400, MINIMAP_LARGE_SIZE_ALT: 750
    });
    FeatureRegistry.enable("ql_rejuv_hud");
    FeatureRegistry.enable("ql_minimap_timers");
    const expect = (text, width) => {
        clock.advance(500);
        assert.equal(topTime.text, text);
        assert.equal(map.FindChild("QOLMinimapTimersRoot").style.width, width);
        assert.equal(map.FindChildTraverse("QOLMinimapBuffTime").text, text);
        assert.equal(map.FindChildTraverse("QOLMinimapRejuvTime").text, "Spawn");
        assert.equal(clock.errors.length, 0);
    };
    expect("3:47", "750px");
    const retired = $.CreatePanel("Panel", root, "Retired");
    first.SetParent(retired);
    abilities.SetParent(retired);
    const current = $.CreatePanel("Label", owner, "GameTime");
    current.text = "1:14";
    QOL.core.EventBus.emit("engine:game_state_changed");
    expect("3:46", "400px");
    first.text = "9:59";
    current.text = "1:15";
    expect("3:45", "400px");
    FeatureRegistry.disable("ql_minimap_timers");
    FeatureRegistry.disable("ql_rejuv_hud");
    clock.advance(500);
    assert.equal(map.FindChild("QOLMinimapTimersRoot"), null);
    assert.equal(QOL.state.rejuvState.running, false);
});

test("the shared clock follows live owner changes, late labels and equal-second replacements", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { time } = QOL.core;
    const first = matchClock($, root);
    first.text = "1:13";
    const top = first.GetParent().GetParent();
    const samples = [];
    const stop = time.subscribeGameSecond(() => samples.push(time.readObservedGameTimeSample()));
    clock.advance(500);
    first.GetParent().SetParent($.CreatePanel("Panel", root, "Retired"));
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.equal(time.readObservedGameTimeSample(top), null);

    const next = gameClock($, top);
    next.text = "0:00";
    clock.advance(750);
    const earlier = gameClock($, top);
    earlier.text = "0:00";
    top.MoveChildBefore(earlier.GetParent(), next.GetParent());
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(750);
    assert.deepEqual(samples, [73, null, 0, 0]);
    earlier.text = "0:01";
    clock.advance(500);
    assert.equal(time.readObservedGameTimeSample(top), 1);
    stop();
    assert.equal(clock.errors.length, 0);
});

test("a promoted TopBar gets its countdown even while match time is paused", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const core = hudCore($, root);
    const mount = () => {
        const top = $.CreatePanel("CitadelHudTopBar", core, "TopBar");
        const label = gameClock($, top);
        label.text = "1:13";
        const buff = $.CreatePanel("Panel", top, "BuffHUD");
        return { top, label, time: $.CreatePanel("Label", buff, "BuffTimeHUD") };
    };
    const first = mount();
    ConfigStore.set("ql_rejuv_hud", "ENABLE_BUFF_HUD", 1);
    FeatureRegistry.enable("ql_rejuv_hud");
    clock.advance(500);
    assert.equal(first.time.text, "3:47");
    const next = mount();
    core.MoveChildBefore(next.top, first.top);
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.equal(next.time.text, "3:47");
    next.label.text = "1:14";
    clock.advance(500);
    assert.equal(next.time.text, "3:46");
    assert.equal(first.time.text, "3:47");
    assert.equal(clock.errors.length, 0);
});

test("the final unsubscribe releases the previous clock even during a missing-label retry", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { time, FeatureRegistry } = QOL.core;
    for (const id of FeatureRegistry.getEnabledIds()) FeatureRegistry.disable(id);
    const samples = [];
    const stop = time.subscribeGameSecond(second => samples.push(second));
    clock.advance(250);
    stop();
    const label = matchClock($, root);
    label.text = "1:20";
    assert.equal(time.readGameTime(root), 80);
    const restart = time.subscribeGameSecond(second => samples.push(second));
    clock.advance(250);
    restart();
    label.text = "1:21";
    clock.advance(500);
    assert.deepEqual(samples, [0, 80]);
    assert.equal(clock.errors.length, 0);
});
