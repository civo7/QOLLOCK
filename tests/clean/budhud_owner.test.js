"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, nativeHealthLabels } = require("../native_hud_fixture.js");

const nativeSize = { actuallayoutwidth: 800, actuallayoutheight: 120, actualuiscale_x: 2, actualuiscale_y: 2 };

function fixture(layout = "QOLHealthbarGeometry") {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const game = gameplay($, root);
    const health = add(game, "health_and_abilities_container");
    const canvas = add(health, layout);
    const retired = add(root, "Retired");
    const set = (key, value) => QOL.core.ConfigStore.set("ql_healthbar", key, value);
    const mode = type => set("HEALTHBAR_TYPE", type);
    function labels(owner = canvas) {
        nativeHealthLabels($, owner, "900", "/ 1000");
        const numbers = owner.FindChild("HealthRegenAndTotal");
        const group = numbers.GetChild(0);
        const percent = () => group.FindChild("HealthPercentLabel");
        return { numbers, group, current: group.GetChild(0), total: group.GetChild(1), percent };
    }
    function advance(ms) {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
    }
    return { add, root, game, health, canvas, retired, labels, set, mode, advance,
        events: QOL.core.EventBus, registry: QOL.core.FeatureRegistry };
}

for (const layout of ["QOLHealthbarGeometry", "HealthBarContent"]) {
    test(`BudHUD reads live ${layout} labels and follows a replacement while the old label survives`, () => {
        const { add, retired, labels, mode, advance } = fixture(layout);
        const { group, current, total, percent } = labels();
        mode(4);
        advance(600);
        const original = percent();
        assert.equal(original.text, "90%");
        current.text = "550";
        advance(150);
        assert.equal(original.text, "55%");

        current.SetParent(retired);
        const replacement = add(group, "", "Label");
        replacement.AddClass("currentHealthLabel");
        replacement.text = "250";
        advance(1200);
        assert.equal(percent()?.text, "25%");
        assert.equal(original.IsValid(), false);
        current.text = "700";
        total.text = "/ 500";
        advance(150);
        assert.equal(percent().text, "50%");
        mode(0);
        advance(150);
        assert.ok(!percent());
    });
}

test("BudHUD ignores nested numbers, groups and labels until the direct path is complete", () => {
    const { add, canvas, labels, mode, advance } = fixture();
    const { numbers, group, current, total, percent } = labels(add(canvas, "Nested"));
    mode(4);
    advance(600);
    assert.ok(!percent());
    numbers.SetParent(add(canvas, "HealthBarContent"));
    advance(600);
    assert.ok(!percent());
    numbers.SetParent(canvas);
    for (const panel of [group, current, total]) {
        const parent = panel.GetParent();
        panel.SetParent(add(parent, "Unrelated"));
        advance(600);
        assert.ok(!percent());
        panel.SetParent(parent);
    }
    advance(600);
    assert.equal(percent()?.text, "90%");
});

test("BudHUD retires lost groups and follows a replaced health container through disable", () => {
    const { add, game, health, retired, labels, mode, advance, registry } = fixture();
    const first = labels();
    mode(4);
    advance(600);
    assert.equal(first.percent().text, "90%");
    first.group.SetParent(retired);
    advance(1200);
    assert.ok(!first.percent());
    const second = labels();
    advance(600);
    assert.equal(second.percent()?.text, "90%");

    health.SetParent(retired);
    const next = add(game, "health_and_abilities_container");
    const active = labels(add(next, "HealthBarContent"));
    active.current.text = "430";
    advance(1200);
    assert.ok(!second.percent());
    assert.equal(active.percent()?.text, "43%");
    registry.disable("ql_healthbar");
    advance(1200);
    assert.ok(!active.percent());
    registry.enable("ql_healthbar");
    advance(600);
    assert.equal(active.percent()?.text, "43%");
});

test("shared healthbar styles follow BudHUD to a live replacement and resize with the active container", () => {
    const { add, game, health, canvas, retired, labels, set, mode, advance, events, registry } = fixture();
    const styles = (outer, inner) => {
        const { uiScale, width, height, opacity } = inner.style;
        return { x: outer.style.x, uiScale, width, height, opacity };
    };
    const scaled = { x: "31px", uiScale: "125%", width: "400px", height: "60px", opacity: "0.70" };
    const released = { x: undefined, uiScale: undefined, width: undefined, height: undefined, opacity: undefined };
    Object.assign(health, nativeSize);
    const first = labels();
    mode(4);
    set("PLAYER_HEALTHBAR_SCALE", 125);
    set("PLAYER_HEALTHBAR_X_OFFSET", 31);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    advance(1600);
    assert.equal(first.percent()?.text, "90%");
    assert.deepEqual(styles(health, canvas), scaled);

    health.SetParent(retired);
    const next = Object.assign(add(game, "health_and_abilities_container"), nativeSize);
    const surface = add(next, "QOLHealthbarGeometry");
    const active = labels(surface);
    active.current.text = "430";
    events.emit("engine:game_state_changed");
    advance(150);
    assert.ok(health.IsValid());
    assert.deepEqual(styles(health, canvas), released);
    assert.deepEqual(styles(next, surface), scaled);

    next.actuallayoutwidth = 930;
    next.actuallayoutheight = 139;
    advance(1100);
    assert.equal(active.percent()?.text, "43%");
    assert.deepEqual(styles(next, surface), { ...scaled, width: "465px", height: "69.5px" });
    registry.disable("ql_healthbar");
    advance(1200);
    assert.deepEqual(styles(next, surface), released);
});

test("shared healthbar offsets follow a promoted sibling on game-state change", () => {
    const { add, game, health, labels, set, mode, advance, events } = fixture();
    labels();
    mode(4);
    set("PLAYER_HEALTHBAR_X_OFFSET", 31);
    advance(1600);
    assert.equal(health.style.x, "31px");

    const next = add(game, "health_and_abilities_container");
    const active = labels(add(next, "QOLHealthbarGeometry"));
    active.current.text = "610";
    game.MoveChildBefore(next, health);
    events.emit("engine:game_state_changed");
    advance(1200);
    assert.equal(active.percent()?.text, "61%");
    assert.equal(health.style.x, undefined);
    assert.equal(next.style.x, "31px");
});

test("a settings update moves static healthbar styles to the promoted container", () => {
    const { add, game, health, canvas, set, mode, advance } = fixture();
    Object.assign(health, nativeSize);
    mode(0);
    advance(1600);
    set("PLAYER_HEALTHBAR_SCALE", 125);
    assert.equal(canvas.style.uiScale, "125%");

    const next = Object.assign(add(game, "health_and_abilities_container"), nativeSize);
    const surface = add(next, "QOLHealthbarGeometry");
    game.MoveChildBefore(next, health);
    advance(50);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    assert.equal(surface.style.uiScale, "125%");
    assert.equal(surface.style.opacity, "0.70");
    assert.equal(canvas.style.uiScale, undefined);
    assert.equal(canvas.style.opacity, undefined);
});

test("a settings update moves static healthbar styles from legacy fallback to a late canvas", () => {
    const { add, health, set, mode, advance } = fixture("HealthBarContent");
    Object.assign(health, nativeSize);
    mode(0);
    advance(1600);
    set("PLAYER_HEALTHBAR_SCALE", 125);
    assert.equal(health.style.uiScale, "150%");

    const canvas = add(health, "QOLHealthbarGeometry");
    advance(50);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    assert.equal(canvas.style.uiScale, "125%");
    assert.equal(canvas.style.opacity, "0.70");
    assert.equal(health.style.uiScale, undefined);
    assert.equal(health.style.opacity, undefined);
});

test("the last BudHUD tick before hideout moves opacity to a canvas that arrived after a miss", () => {
    const { add, root, health, events, set, mode, advance } = fixture("HealthBarContent");
    mode(4);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    advance(1600);
    assert.equal(health.style.opacity, "0.70");

    events.emit("engine:game_state_changed");
    const canvas = add(health, "QOLHealthbarGeometry");
    root.AddClass("connectedToHideout");
    advance(1500);
    assert.equal(health.style.opacity, undefined);
    assert.equal(canvas.style.opacity, "0.70");
});

test("shared healthbar styles leave a moved canvas on game-state change, then follow a late direct replacement", () => {
    const { add, health, canvas, retired, labels, set, mode, advance, events, registry } = fixture();
    Object.assign(health, nativeSize);
    labels();
    mode(4);
    set("PLAYER_HEALTHBAR_SCALE", 125);
    set("PLAYER_HEALTHBAR_OPACITY", 0.7);
    advance(1600);
    assert.equal(canvas.style.uiScale, "125%");
    assert.equal(canvas.style.opacity, "0.70");

    canvas.SetParent(retired);
    events.emit("engine:game_state_changed");
    advance(150);
    assert.equal(canvas.style.uiScale, undefined);
    assert.equal(canvas.style.opacity, undefined);
    assert.equal(health.style.uiScale, "150%");
    assert.equal(health.style.opacity, "0.70");

    const surface = add(health, "QOLHealthbarGeometry");
    labels(surface);
    advance(500);
    assert.equal(surface.style.uiScale, "125%");
    assert.equal(surface.style.opacity, "0.70");
    assert.equal(health.style.uiScale, undefined);
    assert.equal(health.style.opacity, undefined);

    set("PLAYER_HEALTHBAR_SCALE", 100);
    assert.equal(surface.style.uiScale, undefined);
    assert.equal(surface.style.width, undefined);
    assert.equal(surface.style.opacity, "0.70");
    registry.disable("ql_healthbar");
    assert.equal(surface.style.opacity, undefined);
    registry.enable("ql_healthbar");
    assert.equal(surface.style.opacity, "0.70");
    set("PLAYER_HEALTHBAR_OPACITY", 1);
    assert.equal(surface.style.opacity, undefined);
});
