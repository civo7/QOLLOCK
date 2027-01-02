"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, nativeHealthLabels } = require("../native_hud_fixture.js");

const accent = "#ff3b47";

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const game = gameplay($, root);
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const byClass = (parent, name) => {
        const panel = add(parent, "");
        panel.AddClass(name);
        return panel;
    };
    const health = add(game, "health_and_abilities_container");
    const retired = add(health, "Retired");
    function targets(container = health, legacy = false) {
        const canvas = legacy ? container : add(container, "QOLHealthbarGeometry");
        const content = add(canvas, "HealthBarContent");
        const line = byClass(add(content, "hud_health_bars"), "health_bar_line");
        const border = byClass(line, "health_bar_border");
        const frame = add(border, "health_bar_frame");
        const numbersOwner = legacy ? content : canvas;
        nativeHealthLabels($, numbersOwner, "900", "/ 1000");
        const group = numbersOwner.FindChild("HealthRegenAndTotal").GetChild(0);
        const backer = byClass(group, "healthBacker");
        return { canvas, border, frame, group, backer };
    }
    const set = (key, value) => QOL.core.ConfigStore.set("ql_healthbar", key, value);
    const color = value => set("PLAYER_HEALTHBAR_ACCENT_COLOR", value);
    function advance(ms) {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
    }
    return { $, root, game, health, retired, add, byClass, targets, set, color, advance,
        events: QOL.core.EventBus, registry: QOL.core.FeatureRegistry };
}

function check({ frame, backer }, value) {
    assert.equal(frame.style.washColor, value, "health frame");
    assert.equal(backer.style.washColor, value, "health number backer");
}

for (const legacy of [false, true]) {
    const late = legacy ? "frame" : "backer";
    test(`healthbar accent picks up a late ${late} without losing the other target`, () => {
        const { health, targets, add, set, color, advance } = fixture();
        const pair = targets(health, legacy);
        const parent = pair[late].GetParent();
        pair[late].SetParent(add(parent, "Unrelated"));
        set("HEALTHBAR_TYPE", 4);
        color(4);
        advance(600);
        assert.equal(pair[late].style.washColor, undefined);
        assert.equal((legacy ? pair.backer : pair.frame).style.washColor, accent);
        pair[late].SetParent(parent);
        advance(600);
        check(pair, accent);
        color(0);
        advance(600);
        check(pair, undefined);
    });
}

test("healthbar accent leaves live reparented targets and follows a replacement canvas", () => {
    const { targets, retired, add, byClass, set, color, advance, registry } = fixture();
    const first = targets();
    set("HEALTHBAR_TYPE", 4);
    color(4);
    advance(600);
    check(first, accent);

    first.frame.SetParent(retired);
    first.backer.SetParent(retired);
    const next = { frame: add(first.border, "health_bar_frame"), backer: byClass(first.group, "healthBacker") };
    advance(150);
    check(first, undefined);
    check(next, accent);

    first.canvas.SetParent(retired);
    advance(150);
    check(next, undefined);
    const replacement = targets();
    advance(600);
    check(replacement, accent);
    registry.disable("ql_healthbar");
    advance(600);
    check(replacement, undefined);
    registry.enable("ql_healthbar");
    advance(50);
    check(replacement, accent);
});

test("static healthbar accent follows canvas promotions on settings and engine events", () => {
    const { targets, health, set, color, advance, events } = fixture();
    const first = targets();
    set("HEALTHBAR_TYPE", 0);
    color(4);
    advance(50);
    check(first, accent);
    const second = targets();
    health.MoveChildBefore(second.canvas, first.canvas);
    set("PLAYER_HEALTHBAR_X_OFFSET", 31);
    advance(50);
    check(first, undefined);
    check(second, accent);
    health.MoveChildBefore(first.canvas, second.canvas);
    events.emit("engine:game_state_changed");
    advance(50);
    check(second, undefined);
    check(first, accent);
});

test("the last BudHUD update before hideout picks up a backer even during miss backoff", () => {
    const { targets, root, retired, set, color, advance } = fixture();
    const pair = targets();
    pair.backer.SetParent(retired);
    set("HEALTHBAR_TYPE", 4);
    color(4);
    advance(20);
    assert.equal(pair.frame.style.washColor, accent);
    pair.backer.SetParent(pair.group);
    root.AddClass("connectedToHideout");
    advance(1200);
    check(pair, accent);
});

for (const replaceHealth of [false, true]) {
    test(`delayed accent rechecks the promoted ${replaceHealth ? "health container" : "canvas"} before painting`, () => {
        const { targets, game, health, add, set, color, advance, registry } = fixture();
        const first = targets();
        set("HEALTHBAR_TYPE", 0);
        set("PLAYER_HEALTHBAR_OPACITY", 0.7);
        set("PLAYER_HEALTHBAR_X_OFFSET", 31);
        color(4);
        const container = replaceHealth ? add(game, "health_and_abilities_container") : health;
        const second = targets(container);
        if (replaceHealth) game.MoveChildBefore(container, health);
        else health.MoveChildBefore(second.canvas, first.canvas);
        advance(50);
        assert.equal(first.canvas.style.opacity, undefined);
        assert.equal(second.canvas.style.opacity, "0.70");
        if (replaceHealth) assert.equal(health.style.x, undefined);
        assert.equal(container.style.x, "31px");
        check(first, undefined);
        check(second, accent);
        color(1);
        registry.disable("ql_healthbar");
        advance(50);
        check(second, undefined);
    });
}

test("delayed accent follows a new HUD context even while the old HUD survives", () => {
    const { $, root, targets, add, set, color, advance } = fixture();
    const first = targets();
    set("HEALTHBAR_TYPE", 0);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    color(4);
    const next = $.CreatePanel("CitadelHud", root.GetParent(), "Hud");
    const second = targets(add(gameplay($, next), "health_and_abilities_container"));
    $.GetContextPanel = () => next;
    advance(50);
    assert.ok(root.IsValid());
    check(first, undefined);
    check(second, accent);
    assert.equal(first.canvas.style.opacity, undefined);
    assert.equal(second.canvas.style.opacity, "0.70");
});

test("losing the HUD context during a pending recolor retires the old presentation", () => {
    const { $, targets, set, color, advance } = fixture();
    const pair = targets();
    set("HEALTHBAR_TYPE", 0);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    color(4);
    advance(20);
    check(pair, accent);
    color(1);
    $.GetContextPanel = () => null;
    advance(20);
    check(pair, undefined);
    assert.equal(pair.canvas.style.opacity, undefined);
});

for (const duringDelay of [false, true]) {
    test(`static accent recovers a frame missing ${duringDelay ? "at delayed paint" : "at mount"} without an event`, () => {
        const { targets, retired, set, color, advance } = fixture();
        const pair = targets();
        set("HEALTHBAR_TYPE", 0);
        if (!duringDelay) pair.frame.SetParent(retired);
        color(4);
        if (duringDelay) pair.frame.SetParent(retired);
        advance(1100);
        assert.equal(pair.frame.style.washColor, undefined);
        assert.equal(pair.backer.style.washColor, accent);
        pair.frame.SetParent(pair.border);
        advance(1100);
        check(pair, accent);
    });
}

for (const type of [2, 4]) {
    test(`hideout retries incomplete shared accent in mode ${type} without keeping animation active`, () => {
        const { root, targets, retired, set, color, advance, events, registry } = fixture();
        const pair = targets();
        pair.backer.SetParent(retired);
        set("HEALTHBAR_TYPE", type);
        color(4);
        advance(25);
        root.AddClass("connectedToHideout");
        events.emit("engine:hideout_connection_changed");
        advance(500);
        assert.equal(pair.frame.style.washColor, accent);
        assert.equal(pair.backer.style.washColor, undefined);
        assert.equal(pair.group.FindChild("HealthPercentLabel"), null);
        assert.equal(pair.border.FindChild("QOLFGPortrait"), null);

        pair.backer.SetParent(pair.group);
        advance(1800);
        check(pair, accent);
        assert.equal(pair.group.FindChild("HealthPercentLabel"), null);
        assert.equal(pair.border.FindChild("QOLFGPortrait"), null);

        registry.disable("ql_healthbar");
        advance(500);
        check(pair, undefined);
    });
}

test("hideout leaves missing healthbar idle when accent is off", () => {
    const { root, targets, health, game, add, set, advance, events } = fixture();
    health.SetParent(add(root, "RetiredHealth"));
    root.AddClass("connectedToHideout");
    events.emit("engine:hideout_connection_changed");
    set("HEALTHBAR_TYPE", 4);
    set("PLAYER_HEALTHBAR_X_OFFSET", 31);
    const next = add(game, "health_and_abilities_container");
    targets(next);
    advance(1800);
    assert.equal(next.style.x, undefined);
    events.emit("engine:game_state_changed");
    assert.equal(next.style.x, "31px");
});
