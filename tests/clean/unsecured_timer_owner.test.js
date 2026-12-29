"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, lowerLeft, matchClock } = require("../native_hud_fixture.js");

const id = "ql_unsecured_souls_timer";
function timer() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const add = (parent, name = "", cls = "", type = "Panel") => {
        const panel = $.CreatePanel(type, parent, name);
        if (cls) panel.AddClass(cls);
        return panel;
    };
    const label = (parent, name, text, cls) => {
        const value = add(parent, name, cls, "Label");
        value.text = text;
        return value;
    };
    const retired = add(root, "Retired");
    const host = gameplay($, root);
    const core = host.GetParent();
    const gold = add(lowerLeft($, root), "gold_and_ap_container");
    const amount = add(add(gold, "hudGoldContainer"), "", "hudDeathGoldContainer");
    const time = matchClock($, root);
    time.text = "10:00";
    const top = time.GetParent().GetParent();
    const teams = add(top, "TeamsContainer");
    const friendly = add(teams, "TeamFriendly", "team1");
    const enemy = add(teams, "TeamEnemy", "team2");
    const roster = team => add(add(team, "PlayerContents"), "PlayersContainer");
    const player = (owner, worth, cls) => {
        const row = add(owner, "", cls, "CitadelHudTopBarPlayer");
        const hero = add(add(row, "PlayerDetailsContainer"), "HeroContents");
        const native = label(add(hero, "", "SoulsValueContainer"), "SoulsValue", worth);
        return { row, native };
    };
    const local = player(roster(friendly), "1000", "LocalPlayer");
    const enable = () => {
        ConfigStore.set(id, "ENABLE_UNSECURED_SOUL_TIMER", 1);
        FeatureRegistry.enable(id);
    };
    const expect = (text, ms = 1250) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.equal(core.FindChild("gameplay_hud")?.FindChildTraverse("QOLUnsecuredSoulsState")?.text, text);
    };
    return { root, clock, add, label, retired, host, gold, amount, top, enemy, local, player, roster,
        enable, expect, FeatureRegistry, EventBus };
}

const uncertain = "149\u2013254s";

test("Unsecured timer follows late, moved and promoted gold labels and the current gameplay owner on game-state change", () => {
    const { add, label, retired, host, gold, amount, enable, expect, EventBus, clock } = timer();
    enable();
    expect("--");
    const first = label(amount, "hudDeathGoldLabel", "1000");
    expect(uncertain);
    first.DeleteAsync(0);
    clock.advance(1);
    expect("--");
    const next = label(amount, "hudDeathGoldLabel", "0");
    expect("");
    amount.MoveChildBefore(label(amount, "hudDeathGoldLabel", "1000"), next);
    gold.AddClass("death_penalty_gold_danger_level_4");
    EventBus.emit("engine:game_state_changed");
    expect(uncertain, 500);
    const core = host.GetParent();
    host.SetParent(retired);
    const replacement = add(core, "gameplay_hud");
    EventBus.emit("engine:game_state_changed");
    expect(uncertain);
    assert.equal(host.FindChild("QOLUnsecuredSoulsOverlay"), null);
    assert.equal(replacement.FindChild("QOLUnsecuredSoulsOverlay").BHasClass("danger_4"), true);
});

test("Unsecured timer reads live native gold and follows a promoted sibling", () => {
    const { label, amount, enemy, local, player, roster, enable, expect } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    const foe = player(roster(enemy), "1000");
    enable();
    expect("254s", 250);
    foe.native.text = "2000";
    expect("149s");
    local.native.text = "2000";
    expect("254s");
    local.native.text = "1000";
    expect("149s");
    const box = foe.native.GetParent();
    box.MoveChildBefore(label(box, "SoulsValue", "1000"), foe.native);
    expect("254s");
});

test("Unsecured timer follows a promoted team on game-state change while the old roster remains live", () => {
    const { add, label, retired, amount, enemy, player, roster, enable, expect, EventBus } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    player(roster(enemy), "1000");
    enable();
    expect("254s", 250);
    const teams = enemy.GetParent();
    const incoming = add(teams, "TeamEnemy", "team2");
    teams.MoveChildBefore(incoming, enemy);
    EventBus.emit("engine:game_state_changed");
    expect(uncertain, 500);
    incoming.SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    expect("254s");
});

test("Unsecured timer samples current players after live row replacements and equal-size team swaps", () => {
    const { label, retired, amount, enemy, local, player, roster, enable, expect } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    const opponents = roster(enemy);
    const ally = player(local.row.GetParent(), "2000");
    const foe = player(opponents, "2000");
    enable();
    expect("149s");
    foe.row.SetParent(retired);
    const next = player(opponents, "1000");
    expect("254s");
    next.row.SetParent(local.row.GetParent());
    ally.row.SetParent(opponents);
    expect("149s");
    next.row.AddClass("SpectatorTarget");
    expect(uncertain);
    next.row.RemoveClass("SpectatorTarget");
    expect("149s");
});

test("Unsecured timer rechecks local, spectator and empty roles on unchanged player panels", () => {
    const { add, label, amount, enemy, local, player, roster, enable, expect } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    local.native.text = "2000";
    const foe = player(roster(enemy), "2000");
    local.row.AddClass("SpectatorTarget");
    enable();
    expect("254s");
    local.row.AddClass("Empty");
    local.native.text = "1000";
    expect("149s");
    local.native.text = "0";
    expect(uncertain);
    local.row.RemoveClass("Empty");
    local.native.text = "2000";
    expect("254s");
    foe.row.AddClass("LocalPlayer");
    expect(uncertain);
    foe.row.RemoveClass("LocalPlayer");
    expect("254s");
    foe.row.AddClass("Empty");
    expect(uncertain);
});

test("Unsecured timer recovers when the native value moves and is replaced", () => {
    const { add, label, retired, amount, enemy, player, roster, enable, expect } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    const foe = player(roster(enemy), "2000");
    enable();
    expect("149s");
    const value = foe.native.GetParent();
    foe.native.SetParent(retired);
    expect(uncertain);
    label(value, "SoulsValue", "1000");
    expect("254s");
});

test("Unsecured timer resolves a late roster and score fallback through the current team", () => {
    const { add, label, retired, amount, top, enemy, player, roster, enable, expect, EventBus, clock } = timer();
    label(amount, "hudDeathGoldLabel", "1000");
    const nw = add(top, "", "TeamNetworth");
    const score = team => add(add(nw, "", team), "", "ScoreContainer");
    label(score("team1"), "", "2000", "ScoreLabel");
    const owner = score("team2");
    const total = label(owner, "", "0", "ScoreLabel");
    enable();
    expect("254s");
    total.text = "2000";
    expect(uncertain);
    total.DeleteAsync(0);
    clock.advance(1);
    label(owner, "", "0", "ScoreLabel");
    expect("254s");
    enemy.RemoveClass("team2");
    enemy.AddClass("team1");
    expect(uncertain);
    const players = roster(enemy);
    player(players, "2000");
    expect("149s");
    players.SetParent(retired);
    player(add(enemy.FindChild("PlayerContents"), "PlayersContainer"), "1000");
    EventBus.emit("engine:game_state_changed");
    expect("254s");
});

test("Unsecured timer releases a retired TopBar on game-state change and resets on hideout and disable", () => {
    const { root, clock, label, retired, host, amount, top, enemy, player, roster, enable, expect, EventBus, FeatureRegistry } = timer();
    const value = label(amount, "hudDeathGoldLabel", "1000");
    const foe = player(roster(enemy), "2000");
    enable();
    expect("149s");
    const core = top.GetParent();
    top.SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    expect("--");
    const box = foe.native.GetParent();
    box.MoveChildBefore(label(box, "SoulsValue", "1000"), foe.native);
    top.SetParent(core);
    EventBus.emit("engine:game_state_changed");
    expect("254s");
    root.AddClass("InHideout");
    EventBus.emit("engine:game_state_changed");
    clock.advance(250);
    assert.equal(host.FindChild("QOLUnsecuredSoulsOverlay"), null);
    root.RemoveClass("InHideout");
    EventBus.emit("engine:game_state_changed");
    expect("254s");
    FeatureRegistry.disable(id);
    clock.advance(250);
    assert.equal(host.FindChild("QOLUnsecuredSoulsOverlay"), null);
    value.text = "0";
    enable();
    expect("");
});
