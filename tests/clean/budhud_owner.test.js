"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, nativeHealthLabels } = require("../native_hud_fixture.js");

function fixture(layout = "QOLHealthbarGeometry") {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const game = gameplay($, root);
    const health = add(game, "health_and_abilities_container");
    const canvas = add(health, layout);
    const retired = add(root, "Retired");
    const mode = type => QOL.core.ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", type);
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
    return { add, game, health, canvas, retired, labels, mode, advance, registry: QOL.core.FeatureRegistry };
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
