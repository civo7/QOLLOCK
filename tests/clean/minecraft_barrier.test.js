"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, nativeHealthLabels } = require("../native_hud_fixture.js");

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const canvas = add(add(gameplay($, root), "health_and_abilities_container"), "QOLHealthbarGeometry");
    nativeHealthLabels($, canvas, "900", "/ 1000");
    const owner = canvas.FindChild("HealthRegenAndTotal");
    const shields = add(add(canvas, "HealthBarContent"), "HudShieldsContainer", "CitadelHudShieldsContainer");
    const heartsRoot = add(canvas, "MinecraftHeartsRoot");
    const health = add(add(heartsRoot, "MinecraftHeartsContainer"), "MinecraftHearts");
    const box = add(heartsRoot, "MinecraftShieldHeartsContainer");
    const hearts = add(box, "MinecraftShieldHearts");
    const wrapper = () => {
        const panel = add(owner, "");
        panel.AddClass("shieldNumbersContainer");
        return panel;
    };
    const barrier = (parent, id = "BulletShieldNumbers") => {
        const numbers = add(parent, id);
        const current = add(numbers, "", "Label");
        current.AddClass("progress_bar_current");
        current.text = "200";
        const maximum = add(numbers, "", "Label");
        maximum.AddClass("progress_bar_max");
        maximum.text = "/ 400";
        return { numbers, current, maximum };
    };
    const mode = type => QOL.core.ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", type);
    const advance = (ms = 150) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
    };
    return { add, canvas, owner, shields, health, box, hearts, wrapper, barrier, mode, advance };
}

test("Minecraft renders the active bullet barrier alongside HP and releases its rows on mode change", () => {
    const { shields, health, box, hearts, wrapper, barrier, mode, advance } = fixture();
    const { current, maximum } = barrier(wrapper());
    mode(5);
    advance(600);
    assert.equal(health.GetChildCount(), 1);
    assert.equal(box.style.visibility, "collapse");
    assert.equal(hearts.GetChildCount(), 0);

    shields.AddClass("HasBulletShield");
    advance();
    assert.equal(box.style.visibility, "visible");
    assert.equal(hearts.GetChildCount(), 1);
    const row = hearts.GetChild(0);
    assert.equal(row.GetChildCount(), 4);
    const fills = () => row.FindChildrenWithClassTraverse("HeartFill");
    assert.deepEqual(fills().map(fill => fill.BHasClass("full")), [true, true, false, false]);
    current.text = "150";
    maximum.text = "/ 300";
    advance();
    assert.equal(fills()[1].BHasClass("half"), true);
    assert.equal(row.GetChild(3).style.visibility, "collapse");

    maximum.text = "/ ";
    advance();
    assert.equal(box.style.visibility, "collapse");
    maximum.text = "/ 300";
    advance();
    assert.equal(box.style.visibility, "visible");
    shields.RemoveClass("HasBulletShield");
    advance();
    assert.equal(box.style.visibility, "collapse");
    assert.equal(health.GetChildCount(), 1);
    mode(0);
    advance();
    assert.equal(box.style.visibility, undefined);
    assert.equal(hearts.GetChildCount(), 0);
    shields.AddClass("HasBulletShield");
    mode(5);
    advance();
    assert.equal(box.style.visibility, "visible");
    assert.equal(hearts.GetChild(0).GetChildCount(), 3);
});

test("Minecraft rejects malformed bullet shield values and bounds its row allocation", () => {
    const { shields, health, box, hearts, wrapper, barrier, mode, advance } = fixture();
    const { current, maximum } = barrier(wrapper());
    current.text = "200";
    maximum.text = "/ -400";
    shields.AddClass("HasBulletShield");
    mode(5);
    for (const [value, limit] of [
        ["200", "/ -400"],
        ["200", "/ 2/400"],
        ["200", "/ 50.01"],
        ["2e2", "/ 400"],
        ["401", "/ 400"],
        ["200", "/ 5001"]
    ]) {
        current.text = value;
        maximum.text = limit;
        advance(600);
        assert.equal(box.style.visibility, "collapse", value + " " + limit);
        assert.equal(hearts.GetChildCount(), 0, "invalid values must not allocate rows");
        assert.equal(health.GetChildCount(), 1);
    }

    current.text = "0";
    maximum.text = "/ 400";
    advance();
    assert.equal(box.style.visibility, "visible");
    assert.equal(hearts.GetChild(0).GetChildCount(), 4);
    assert.ok(hearts.GetChild(0).FindChildrenWithClassTraverse("HeartFill").every(fill => fill.BHasClass("empty")));

    current.text = "5000";
    maximum.text = "/ 5000";
    advance();
    assert.equal(hearts.GetChildCount(), 5);
    assert.ok(hearts.Children().every(row => row.GetChildCount() === 10));
});

test("Minecraft ignores decoys and follows late or replaced direct barrier owners and labels", () => {
    const { add, canvas, owner, shields, health, box, hearts, wrapper, barrier, mode, advance } = fixture();
    const retired = add(canvas, "Retired");
    barrier(canvas);
    barrier(owner);
    shields.AddClass("HasBulletShield");
    mode(5);
    advance(600);
    assert.equal(box.style.visibility, "collapse");
    const group = wrapper();
    barrier(group, "TechShieldNumbers");
    const { numbers, current } = barrier(group);
    current.SetParent(add(numbers, "Unrelated"));
    const fake = add(numbers, "");
    fake.AddClass("progress_bar_current");
    fake.text = "700";
    advance(600);
    assert.equal(box.style.visibility, "collapse");
    fake.SetParent(retired);
    advance(600);
    assert.equal(box.style.visibility, "collapse");
    current.SetParent(numbers);
    advance(600);
    assert.equal(box.style.visibility, "visible");

    add(canvas, "HudShieldsContainer").AddClass("HasBulletShield");
    for (const panel of [current, numbers, group, shields, shields.GetParent()]) {
        const parent = panel.GetParent();
        panel.SetParent(retired);
        advance();
        assert.equal(box.style.visibility, "collapse", panel.id || "classed source");
        assert.equal(health.GetChildCount(), 1);
        panel.SetParent(parent);
        advance(600);
        assert.equal(box.style.visibility, "visible");
    }
    group.SetParent(retired);
    barrier(wrapper()).current.text = "50";
    advance();
    assert.equal(hearts.GetChild(0).FindChildrenWithClassTraverse("HeartFill")[0].BHasClass("half"), true);
    owner.SetParent(retired);
    advance();
    assert.equal(hearts.GetChildCount(), 0);
    owner.SetParent(canvas);
    advance(600);
    assert.equal(box.style.visibility, "visible");
});

test("Minecraft backs off on missing bullet numbers and reads bound labels without repeating discovery", () => {
    const { shields, box, wrapper, barrier, mode, advance } = fixture();
    const group = wrapper();
    const find = group.FindChild.bind(group);
    let lookups = 0;
    group.FindChild = id => {
        if (id === "BulletShieldNumbers") lookups++;
        return find(id);
    };
    shields.AddClass("HasBulletShield");
    mode(5);
    advance(1600);
    assert.ok(lookups > 0 && lookups <= 5, "a missing child should not be searched for on every tick");
    const { numbers } = barrier(group);
    advance(600);
    assert.equal(box.style.visibility, "visible");
    const count = numbers.GetChildCount.bind(numbers);
    let scans = 0;
    numbers.GetChildCount = () => { scans++; return count(); };
    const bound = lookups;
    advance(1000);
    assert.equal(lookups, bound);
    assert.equal(scans, 0);
});
