"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, hudCore, rosterPlayer } = require("../native_hud_fixture.js");

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const game = gameplay($, root);
    const top = add(hudCore($, root), "TopBar");
    rosterPlayer($, top, "Hero", 66).panel.AddClass("LocalPlayer");
    const retired = add(root, "Retired");
    const mode = type => QOL.core.ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", type);
    function advance(ms) {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
    }
    function container(withCanvas = true) {
        const health = add(game, "health_and_abilities_container");
        const canvas = withCanvas ? add(health, "QOLHealthbarGeometry") : health;
        return { health, canvas, content: add(canvas, "HealthBarContent") };
    }
    function bar(parent) {
        const bars = add(parent, "hud_health_bars");
        bars.AddClass("bars_container");
        const line = add(bars, "");
        line.AddClass("health_bar_line");
        const border = add(line, "");
        border.AddClass("health_bar_border");
        return { bars, line, border, portrait: () => border.FindChild("QOLFGPortrait") };
    }
    return { add, game, retired, mode, advance, container, bar, events: QOL.core.EventBus };
}

test("FG keeps a stable portrait until game-state change, then retires it and renders on the replacement", () => {
    const { retired, mode, advance, container, bar, events } = fixture();
    const { content } = container();
    const first = bar(content);
    mode(2);
    advance(600);
    const portrait = first.portrait();
    assert.ok(portrait?.visible);
    advance(2100);
    assert.ok(first.portrait() === portrait);

    first.bars.SetParent(retired);
    const next = bar(content);
    events.emit("engine:game_state_changed");
    advance(2200);
    assert.ok(first.bars.IsValid());
    assert.ok(!first.portrait());
    assert.ok(next.portrait()?.visible);
    mode(0);
    advance(600);
    assert.ok(!next.portrait());
});

test("FG ignores nested bars and borders until the direct anchor is ready", () => {
    const { add, mode, advance, container, bar } = fixture();
    const { canvas, content } = container();
    const decoy = bar(add(canvas, "Nested"));
    mode(2);
    advance(600);
    assert.ok(!decoy.portrait());

    const current = bar(content);
    current.border.SetParent(add(current.line, "Nested"));
    advance(600);
    assert.ok(!current.portrait());
    current.border.SetParent(current.line);
    advance(600);
    assert.ok(current.portrait()?.visible);
    assert.ok(!decoy.portrait());
});

test("FG releases a missing health container on game-state change and recovers on the native layout without a canvas", () => {
    const { retired, mode, advance, container, bar, events } = fixture();
    const { health, content } = container();
    const first = bar(content);
    mode(2);
    advance(600);
    assert.ok(first.portrait()?.visible);

    health.SetParent(retired);
    events.emit("engine:game_state_changed");
    advance(2200);
    assert.ok(health.IsValid());
    assert.ok(!first.portrait());
    const next = bar(container(false).content);
    advance(600);
    assert.ok(next.portrait()?.visible);
});

test("FG follows a promoted health container on game-state change even while the old one is attached", () => {
    const { game, mode, advance, container, bar, events } = fixture();
    const first = container();
    const previous = bar(first.content);
    mode(2);
    advance(600);
    assert.ok(previous.portrait()?.visible);

    const next = container();
    const current = bar(next.content);
    game.MoveChildBefore(next.health, first.health);
    events.emit("engine:game_state_changed");
    advance(2200);
    assert.ok(!previous.portrait());
    assert.ok(current.portrait()?.visible);
});
