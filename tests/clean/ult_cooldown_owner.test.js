"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { matchClock, rosterPlayer } = require("../native_hud_fixture.js");

function cooldownSlot($, top, name, heroId) {
    const { panel } = rosterPlayer($, top, name, heroId);
    const status = $.CreatePanel("Panel", panel.FindChild("PlayerDetailsContainer"), "StatusRow");
    const ultimate = $.CreatePanel("Panel", status, "UltimateStatus");
    const bg = $.CreatePanel("Panel", ultimate, "UltimateStatusBG");
    const shown = $.CreatePanel("Label", status, "UltimateCooldownTextShown");
    return { panel, bg, shown };
}

test("ultimate cooldown creates a late source under its native background and mirrors game seconds", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const time = matchClock($, root);
    time.text = "1:00";
    const top = time.GetParent().GetParent();
    rosterPlayer($, top, "First", 66);
    ConfigStore.set("ql_ult_cooldowns", "ENABLE_ULT_COOLDOWNS", 1);
    FeatureRegistry.enable("ql_ult_cooldowns");

    const { panel, bg, shown } = cooldownSlot($, top, "Late", 67);
    shown.text = "stale";
    EventBus.emit("engine:game_state_changed");
    assert.ok(top.BHasClass("ult_cooldowns_active"));
    assert.ok(panel.BHasClass("ult_cooldowns_active"));
    assert.equal(shown.text, "");
    const hidden = bg.FindChild("UltimateCooldownTextHidden");
    assert.equal(hidden.text, "{i:ult_cooldown}");
    hidden.text = " 9 ";
    EventBus.emit("engine:game_state_changed");
    assert.equal(bg.FindChild("UltimateCooldownTextHidden"), hidden);
    assert.equal(shown.text, "9");

    hidden.text = "0";
    time.text = "1:01";
    clock.advance(1000);
    assert.equal(shown.text, "");
    hidden.text = "7";
    time.text = "1:02";
    clock.advance(1000);
    assert.equal(shown.text, "7");
    assert.equal(clock.errors.length, 0);

    FeatureRegistry.disable("ql_ult_cooldowns");
    assert.equal(shown.text, "");
    assert.ok(!panel.BHasClass("ult_cooldowns_active"));
    assert.ok(!top.BHasClass("ult_cooldowns_active"));
});

for (const removal of ["reparented", "destroyed"]) {
    test(`ultimate cooldown rebinds a ${removal} player without a roster size change`, () => {
        const { sandbox, root, clock } = bootHud();
        const { $, QOL } = sandbox.global;
        const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
        const top = matchClock($, root).GetParent().GetParent();
        const old = cooldownSlot($, top, "First", 66);
        const hidden = $.CreatePanel("Label", old.bg, "UltimateCooldownTextHidden");
        hidden.text = "7";
        ConfigStore.set("ql_ult_cooldowns", "ENABLE_ULT_COOLDOWNS", 1);
        FeatureRegistry.enable("ql_ult_cooldowns");
        assert.ok(old.panel.BHasClass("ult_cooldowns_active"));
        assert.equal(old.shown.text, "7");

        if (removal === "reparented") {
            old.panel.SetParent($.CreatePanel("Panel", root, "Retired"));
            hidden.text = "3";
        } else {
            old.panel.DeleteAsync(0);
            clock.advance(0);
            assert.ok(!old.panel.IsValid());
        }
        const next = cooldownSlot($, top, "Next", 67);
        $.CreatePanel("Label", next.bg, "UltimateCooldownTextHidden").text = "9";
        EventBus.emit("engine:game_state_changed");

        if (removal === "reparented") {
            assert.equal(old.shown.text, "");
            assert.ok(!old.panel.BHasClass("ult_cooldowns_active"));
        }
        assert.equal(next.shown.text, "9");
        assert.ok(next.panel.BHasClass("ult_cooldowns_active"));
        FeatureRegistry.disable("ql_ult_cooldowns");
        assert.equal(next.shown.text, "");
        assert.ok(!next.panel.BHasClass("ult_cooldowns_active"));
        assert.equal(clock.errors.length, 0);
    });
}

test("native player rows acquire independent nickname and ultimate children and retire them on disable", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const top = matchClock($, root).GetParent().GetParent();
    const { panel } = rosterPlayer($, top, "Late", 15);
    const details = panel.FindChild("PlayerDetailsContainer");
    const status = $.CreatePanel("Panel", details, "StatusRow");
    const ult = $.CreatePanel("Panel", status, "UltimateStatus");
    ConfigStore.loadFromFlat({ ENABLE_NICKNAMES: 1, ENABLE_ULT_COOLDOWNS: 1 });
    FeatureRegistry.enable("ql_nicknames");
    FeatureRegistry.enable("ql_ult_cooldowns");
    const shown = status.FindChild("UltimateCooldownTextShown");
    const name = panel.FindChild("QOLPlayerName");
    assert.ok(name.BHasClass("AlwaysPlayerName"));
    assert.equal(name.text, "{s:player_name}");
    assert.equal(shown.text, "");
    const bg = $.CreatePanel("Panel", ult, "UltimateStatusBG");
    const signal = () => EventBus.emit("engine:game_state_changed");
    signal();
    const input = bg.FindChild("UltimateCooldownTextHidden");
    assert.equal(input.text, "{i:ult_cooldown}");
    input.text = "41";
    signal();
    assert.equal(shown.text, "41");
    FeatureRegistry.disable("ql_nicknames");
    clock.advance(10);
    assert.ok(!name.IsValid());
    assert.ok(input.IsValid() && shown.IsValid());
    FeatureRegistry.enable("ql_nicknames");
    signal();
    assert.equal(panel.FindChildrenWithClassTraverse("AlwaysPlayerName").length, 1);
    panel.SetParent($.CreatePanel("Panel", root, "Retired"));
    signal();
    clock.advance(10);
    assert.ok(!input.IsValid() && !shown.IsValid());
    assert.equal(panel.FindChild("QOLPlayerName"), null);
    assert.deepEqual(clock.errors, []);
});
