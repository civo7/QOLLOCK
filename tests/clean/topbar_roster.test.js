"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { matchClock, topbarHealthSlot } = require("../native_hud_fixture.js");

const orange = "rgb(255, 123, 0)";
const gate = "ult_cooldowns_active";

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const time = matchClock($, root);
    time.text = "1:00";
    const top = time.GetParent().GetParent();
    const retired = $.CreatePanel("Panel", root, "Retired");

    function player(seconds, bar = top, side = "enemy") {
        const row = topbarHealthSlot($, bar, side, "rect( 50%, 100%, 100%, 0% )");
        const status = $.CreatePanel("Panel", row.slot.FindChild("PlayerDetailsContainer"), "StatusRow");
        const ultimate = $.CreatePanel("Panel", status, "UltimateStatus");
        const bg = $.CreatePanel("Panel", ultimate, "UltimateStatusBG");
        const hidden = $.CreatePanel("Label", bg, "UltimateCooldownTextHidden");
        hidden.text = seconds;
        const shown = $.CreatePanel("Label", status, "UltimateCooldownTextShown");
        return { ...row, status, bg, hidden, shown };
    }
    function enable() {
        ConfigStore.loadFromFlat({
            ENABLE_ULT_COOLDOWNS: 1, ENABLE_ENEMY_COLORED_HEALTHBAR: 1, ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1
        });
        FeatureRegistry.enable("ql_ult_cooldowns");
        FeatureRegistry.enable("ql_color_warnings");
    }
    const change = () => EventBus.emit("engine:game_state_changed");
    return { $, root, top, time, retired, clock, player, enable, change, FeatureRegistry };
}

function check(row, seconds) {
    assert.equal(row.shown.text, seconds);
    assert.equal(row.slot.BHasClass(gate), !!seconds);
    assert.equal(row.fill.style.backgroundColor, seconds ? orange : undefined);
}

test("both top-bar owners retire a live roster and keep their cleanup independent", () => {
    const { player, enable, change, top, retired, clock, FeatureRegistry } = fixture();
    const first = player("9");
    enable();
    check(first, "9");

    first.roster.SetParent(retired);
    first.hidden.text = "8";
    const next = player("7");
    change();
    check(first, "");
    check(next, "7");
    FeatureRegistry.disable("ql_ult_cooldowns");
    assert.equal(next.shown.text, "");
    assert.ok(!top.BHasClass(gate));
    assert.equal(next.fill.style.backgroundColor, orange);
    FeatureRegistry.disable("ql_color_warnings");
    clock.advance(2200);
    check(next, "");
    FeatureRegistry.enable("ql_color_warnings");
    FeatureRegistry.enable("ql_ult_cooldowns");
    check(next, "7");
    assert.equal(clock.errors.length, 0);
});

test("direct roster decoration cannot hide players or defeat a partially built live replacement", () => {
    const { $, player, enable, change, retired, clock } = fixture();
    const first = Array.from({ length: 6 }, (_, i) => player(String(i + 1)));
    const { roster } = first[0];
    for (let i = 0; i < 8; i++) {
        const decoration = $.CreatePanel("Panel", roster, "Decoration" + i);
        roster.MoveChildBefore(decoration, first[0].slot);
    }
    enable();
    for (let i = 0; i < first.length; i++) check(first[i], String(i + 1));

    roster.SetParent(retired);
    const ready = player("9");
    const partial = player("7");
    partial.hidden.SetParent(retired);
    partial.fill.SetParent(retired);
    change();
    for (const row of first) check(row, "");
    check(ready, "9");
    assert.equal(partial.shown.text, "");
    assert.equal(partial.fill.style.backgroundColor, undefined);

    const replacement = partial.bg.FindChild("UltimateCooldownTextHidden");
    assert.ok(replacement && replacement !== partial.hidden);
    replacement.text = "7";
    partial.hidden.text = "99";
    partial.fill.SetParent(partial.parent);
    clock.advance(2200);
    change();
    check(partial, "7");
    check(ready, "9");
    assert.equal(clock.errors.length, 0);
});

for (const withEvent of [true, false]) {
    const mode = withEvent ? "on game-state change" : "without a game-state event";
    test("a promoted team takes over from a living sibling " + mode, () => {
        const { $, player, enable, change, retired, time, clock } = fixture();
        const first = player("9");
        const teams = first.team.GetParent();
        const other = $.CreatePanel("Panel", teams, "Other");
        const decoy = player("8");
        const contents = $.CreatePanel("Panel", other, "PlayerContents");
        const roster = $.CreatePanel("Panel", contents, "PlayersContainer");
        decoy.slot.SetParent(roster);
        enable();
        check(first, "9");
        check(decoy, "");

        first.team.SetParent(retired);
        const next = player("7");
        first.team.SetParent(teams);
        teams.MoveChildBefore(first.team, next.team);
        change();
        check(first, "9");
        check(next, "");
        teams.MoveChildBefore(next.team, first.team);
        if (withEvent) change();
        else advanceGameSeconds(time, clock, 7);
        check(first, "");
        check(next, "7");
        check(decoy, "");
        assert.equal(clock.errors.length, 0);
    });
}

function advanceGameSeconds(time, clock, seconds) {
    for (let i = 1; i <= seconds; i++) {
        time.text = "1:0" + i;
        clock.advance(1000);
    }
}

test("promoted live label and fill siblings take over without a game-state event", () => {
    const { $, player, enable, time, clock } = fixture();
    const row = player("9");
    enable();
    check(row, "9");

    const hidden = $.CreatePanel("Label", row.bg, "UltimateCooldownTextHidden");
    hidden.text = "7";
    row.bg.MoveChildBefore(hidden, row.hidden);
    const shown = $.CreatePanel("Label", row.status, "UltimateCooldownTextShown");
    row.status.MoveChildBefore(shown, row.shown);
    const fill = $.CreatePanel("Panel", row.parent, "HealthBar_Fill");
    fill.style.clip = row.fill.style.clip;
    row.parent.MoveChildBefore(fill, row.fill);

    advanceGameSeconds(time, clock, 7);
    assert.ok(row.shown.IsValid() && row.hidden.IsValid() && row.fill.IsValid());
    assert.equal(row.shown.text, "");
    assert.equal(shown.text, "7");
    assert.equal(row.fill.style.backgroundColor, undefined);
    assert.equal(fill.style.backgroundColor, orange);
    assert.equal(clock.errors.length, 0);
});

test("cooldowns follow moved input and output labels on a surviving StatusRow", () => {
    const { $, player, enable, change, retired, clock } = fixture();
    const row = player("9");
    enable();
    check(row, "9");
    row.hidden.SetParent(retired);
    row.hidden.text = "8";
    $.CreatePanel("Label", row.bg, "UltimateCooldownTextHidden").text = "7";
    change();
    assert.equal(row.shown.text, "7");
    row.shown.SetParent(retired);
    const shown = $.CreatePanel("Label", row.status, "UltimateCooldownTextShown");
    change();
    assert.equal(row.shown.text, "");
    assert.equal(shown.text, "7");
    assert.equal(clock.errors.length, 0);
});

test("health warnings recover a late fill beside a working slot and a same-size swap without events", () => {
    const { $, player, enable, retired, clock } = fixture();
    const first = player("9");
    const late = player("3");
    late.fill.SetParent(retired);
    enable();
    assert.equal(first.fill.style.backgroundColor, orange);
    assert.equal(late.fill.style.backgroundColor, undefined);
    late.fill.SetParent(late.parent);
    clock.advance(2200);
    assert.equal(late.fill.style.backgroundColor, orange);

    late.fill.SetParent(retired);
    const replacement = $.CreatePanel("Panel", late.parent, "HealthBar_Fill");
    replacement.style.clip = late.fill.style.clip;
    first.slot.SetParent(retired);
    const next = player("7");
    clock.advance(2200);
    assert.equal(first.fill.style.backgroundColor, undefined);
    assert.equal(next.fill.style.backgroundColor, orange);
    assert.equal(late.fill.style.backgroundColor, undefined);
    assert.equal(replacement.style.backgroundColor, orange);
    assert.equal(clock.errors.length, 0);
});

test("a late second team is observed without a game-state event; a different HUD owns new rows", () => {
    const { $, root, top, time, player, enable, change, clock } = fixture();
    const friend = player("4", top, "friend");
    enable();
    assert.equal(friend.shown.text, "4");
    assert.equal(friend.fill.style.backgroundColor, undefined);
    clock.advance(500);
    const late = player("6");
    clock.advance(1500);
    time.text = "1:02";
    clock.advance(350);
    check(late, "6");

    const nextHud = $.CreatePanel("CitadelHud", root.GetParent(), "Hud");
    const nextTop = matchClock($, nextHud).GetParent().GetParent();
    const next = player("6", nextTop);
    $.GetContextPanel = () => nextHud;
    change();
    check(late, "");
    assert.ok(!top.BHasClass(gate));
    check(next, "6");
    nextHud.AddClass("InHideout");
    change();
    check(next, "");
    assert.ok(!nextTop.BHasClass(gate));
    nextHud.RemoveClass("InHideout");
    change();
    check(next, "6");
    assert.equal(clock.errors.length, 0);
});

test("a missing or promoted StatusRow is reselected even while the player and team stay alive", () => {
    const { $, player, enable, time, retired, clock } = fixture();
    const row = player("9");
    const details = row.status.GetParent();
    row.status.SetParent(retired);
    enable();
    assert.equal(row.shown.text, "");
    row.status.SetParent(details);
    advanceGameSeconds(time, clock, 2);
    check(row, "9");

    const next = $.CreatePanel("Panel", details, "StatusRow");
    details.MoveChildBefore(next, row.status);
    const ultimate = $.CreatePanel("Panel", next, "UltimateStatus");
    const bg = $.CreatePanel("Panel", ultimate, "UltimateStatusBG");
    $.CreatePanel("Label", bg, "UltimateCooldownTextHidden").text = "7";
    const shown = $.CreatePanel("Label", next, "UltimateCooldownTextShown");
    time.text = "1:03";
    clock.advance(1000);
    assert.ok(row.status.IsValid());
    assert.equal(row.shown.text, "");
    assert.equal(shown.text, "7");
    assert.deepEqual(clock.errors, []);
});
