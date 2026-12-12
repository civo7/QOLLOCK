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

test("ultimate cooldown probes a late source once per retry and mirrors it on game seconds", () => {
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
    let probes = 0;
    const find = bg.FindChild.bind(bg);
    bg.FindChild = id => {
        if (id === "UltimateCooldownTextHidden") probes++;
        return find(id);
    };

    EventBus.emit("engine:game_state_changed");
    assert.ok(top.BHasClass("ult_cooldowns_active"));
    assert.ok(panel.BHasClass("ult_cooldowns_active"));
    assert.equal(shown.text, "");
    assert.equal(probes, 1);

    const hidden = $.CreatePanel("Label", bg, "UltimateCooldownTextHidden");
    hidden.text = " 9 ";
    clock.advance(1999);
    EventBus.emit("engine:game_state_changed");
    assert.equal(probes, 1);
    assert.equal(shown.text, "");
    clock.advance(1);
    EventBus.emit("engine:game_state_changed");
    assert.equal(probes, 2);
    assert.equal(shown.text, "9");

    hidden.text = "0";
    time.text = "1:01";
    clock.advance(1000);
    assert.equal(shown.text, "");
    hidden.text = "7";
    time.text = "1:02";
    clock.advance(1000);
    assert.equal(shown.text, "7");
    assert.equal(probes, 2);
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
