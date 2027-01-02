"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { crosshair, gameplay, lowerLeft, nativeHealthLabels } = require("../native_hud_fixture.js");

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
    return { $, root, clock, mc: QOL.healthbar.mc, events: QOL.core.EventBus, add, canvas, owner, shields, health, heartsRoot,
        box, hearts, wrapper, barrier, mode, advance };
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

function xpFixture() {
    const hud = fixture();
    const { $, root, add, heartsRoot } = hud;
    const bar = add(heartsRoot, "MinecraftXPBarContainer");
    const clip = add(bar, "MinecraftXPBarFill");
    const text = add(bar, "MinecraftXPLevelLabel", "Label");
    const owner = add(add(lowerLeft($, root), "gold_and_ap_container"), "PlayerLevelContainer");
    function player(height, level) {
        const panel = add(owner, "PlayerLevel");
        const group = add(panel, "");
        group.AddClass("PlayerLevelContainer");
        const fill = add(add(group, "Souls"), "SoulsFill");
        fill.actualuiscale_y = 1;
        fill.actuallayoutheight = height;
        const label = add(group, "PlayerLevelNumber", "Label");
        label.text = level;
        return { panel, group, fill, label };
    }
    return { ...hud, clip, text, player, retired: add(root, "Retired") };
}

test("Minecraft XP follows live values and replaces a still-live PlayerLevel branch", () => {
    const { clip, text, player, retired, mode, advance } = xpFixture();
    const first = player(26, "7");
    mode(5);
    advance(700);
    assert.equal(text.text, "7");
    assert.equal(clip.style.clip, "rect( 0px, 50%, 100%, 0px )");
    first.fill.actuallayoutheight = 13;
    first.label.text = "8";
    advance(300);
    assert.equal(text.text, "8");
    assert.equal(clip.style.clip, "rect( 0px, 25%, 100%, 0px )");

    first.panel.SetParent(retired);
    const next = player(39, "9");
    advance(300);
    assert.equal(first.label.IsValid(), true);
    assert.equal(text.text, "9");
    assert.equal(clip.style.clip, "rect( 0px, 75%, 100%, 0px )");

    mode(0);
    advance(50);
    assert.equal(text.text, "");
    assert.equal(clip.style.clip, undefined);
    next.label.text = "0";
    next.fill.actuallayoutheight = 0;
    mode(5);
    advance(100);
    assert.equal(text.text, "0");
    assert.equal(clip.style.clip, "rect( 0px, 0%, 100%, 0px )");
});

test("Minecraft XP backs off on a missing leaf without freezing the other value", () => {
    const { clip, text, player, retired, mode, advance } = xpFixture();
    const { group, fill, label } = player(26, "4");
    const find = group.FindChild.bind(group);
    let lookups = 0;
    group.FindChild = id => {
        if (id === "PlayerLevelNumber") lookups++;
        return find(id);
    };
    label.SetParent(retired);
    mode(5);
    advance(1600);
    assert.ok(lookups > 0 && lookups <= 5, "a missing XP label should back off");
    assert.equal(text.text, "");
    assert.equal(clip.style.clip, "rect( 0px, 50%, 100%, 0px )");
    fill.actuallayoutheight = 39;
    advance(300);
    assert.equal(clip.style.clip, "rect( 0px, 75%, 100%, 0px )");
    label.SetParent(group);
    advance(600);
    assert.equal(text.text, "4");

    const souls = fill.GetParent();
    fill.SetParent(retired);
    label.text = "5";
    advance(300);
    assert.equal(text.text, "5");
    assert.equal(clip.style.clip, "rect( 0px, 0%, 100%, 0px )");
    fill.SetParent(souls);
    advance(600);
    assert.equal(clip.style.clip, "rect( 0px, 75%, 100%, 0px )");
    label.SetParent(retired);
    advance(300);
    assert.equal(text.text, "");
});

test("Minecraft samples bound XP without rescanning HudCore or either PlayerLevelContainer", () => {
    const { $, root, clock, mc, add, player, text, mode, advance } = xpFixture();
    const { panel, label } = player(26, "4");
    const dash = add(crosshair($, root), "dash", "Citadel_AbilityHUDElement_Dash");
    dash.AddClass("ability_element_charges");
    add(dash, "charges_container");
    mode(5);
    advance(600);

    let scans = 0;
    for (const owner of [root, panel]) {
        const count = owner.GetChildCount.bind(owner);
        owner.GetChildCount = () => { scans++; return count(); };
    }
    const gold = panel.GetParent().GetParent();
    const find = gold.FindChild.bind(gold);
    gold.FindChild = id => {
        if (id === "PlayerLevelContainer") scans++;
        return find(id);
    };
    // Drive only this variant so other HUD features cannot contribute root scans.
    label.text = "6";
    for (let ms = 50; ms <= 1000; ms += 50) mc.update(root, {}, clock.now() + ms, true);
    assert.equal(text.text, "6");
    assert.equal(scans, 0);
});

test("Minecraft backs off while dash is missing and follows live or replaced charge owners", () => {
    const { $, root, mc, events, add, health, mode, advance } = fixture();
    const owner = crosshair($, root);
    const retired = add(root, "Retired");
    const icon = add(add(health.GetParent(), "MinecraftFoodContainer"), "", "Image");
    icon.AddClass("FoodIcon");
    const full = "s2r://panorama/images/minecraft/food_8x_png.vtex";
    const empty = "s2r://panorama/images/minecraft/food_empty_8x_png.vtex";
    let image;
    icon.SetImage = path => { image = path; };
    function stamina(parent) {
        const dash = add(parent, "dash", "Citadel_AbilityHUDElement_Dash");
        dash.AddClass("ability_element_charges");
        const container = add(dash, "charges_container");
        const charge = add(container, "");
        charge.AddClass("charge");
        charge.AddClass("has_charge");
        const fill = add(charge, "");
        fill.AddClass("charge_fg");
        return { dash, container, fill };
    }

    mode(5);
    advance(600);
    const find = owner.FindChild.bind(owner);
    let lookups = 0;
    owner.FindChild = id => {
        if (id === "dash") lookups++;
        return find(id);
    };
    const tick = (ms = 50) => advance(ms);
    tick(1600);
    assert.ok(lookups > 0 && lookups <= 5, "a missing dash should back off");

    const first = stamina(owner);
    tick(450);
    assert.equal(image, empty);
    const bound = lookups;
    first.fill.AddClass("finished");
    tick();
    assert.equal(image, full);
    const charge = first.fill.GetParent();
    first.fill.SetParent(retired);
    const newFill = add(charge, "");
    newFill.AddClass("charge_fg");
    tick();
    assert.equal(image, empty, "a live foreground moved away from its charge is no longer a source");
    assert.equal(lookups, bound);

    const getCount = charge.GetChildCount.bind(charge);
    let scans = 0;
    charge.GetChildCount = () => { scans++; return getCount(); };
    newFill.SetParent(retired);
    tick(800);
    assert.ok(scans > 0 && scans <= 3, "a missing foreground should back off");
    newFill.SetParent(charge);
    newFill.AddClass("finished");
    tick(450);
    assert.equal(image, full);
    const restored = scans;
    tick(100);
    assert.equal(scans, restored);
    newFill.RemoveClass("finished");
    tick();
    assert.equal(image, empty);

    charge.SetParent(retired);
    const nextCharge = add(first.container, "");
    nextCharge.AddClass("charge");
    nextCharge.AddClass("has_charge");
    const nextFill = add(nextCharge, "");
    nextFill.AddClass("charge_fg");
    nextFill.AddClass("finished");
    tick();
    assert.equal(image, full, "a replacement charge can keep the container count unchanged");
    nextFill.RemoveClass("finished");
    tick();
    assert.equal(image, empty);

    first.container.SetParent(retired);
    events.emit("engine:game_state_changed");
    tick();
    assert.equal(image, full, "release the stale icon when the charge container disappears");
    first.container.SetParent(first.dash);
    tick(450);
    assert.equal(image, empty);
    first.dash.SetParent(retired);
    const next = stamina(owner);
    next.fill.AddClass("finished");
    events.emit("engine:game_state_changed");
    tick();
    assert.equal(image, full);
    next.fill.RemoveClass("finished");
    tick();
    assert.equal(image, empty);

    owner.SetParent(retired);
    const current = stamina(crosshair($, root));
    current.fill.AddClass("finished");
    events.emit("engine:game_state_changed");
    tick();
    assert.equal(image, full);
    current.fill.RemoveClass("finished");
    tick();
    assert.equal(image, empty);
    mc.release();
    assert.equal(image, full);
});

test("Minecraft remounts on the current HudCore and retires a still-live canvas on game-state change", () => {
    const { $, root, add, canvas, health, clip, text, player, mode, advance, mc, events } = xpFixture();
    player(26, "7");
    mode(5);
    advance(700);
    assert.ok(health.GetChildCount() > 0);
    assert.equal(text.text, "7");

    const core = canvas.GetParent().GetParent().GetParent();
    core.SetParent(add(root, "RetiredCore"));
    const nextCanvas = add(add(gameplay($, root), "health_and_abilities_container"), "QOLHealthbarGeometry");
    nativeHealthLabels($, nextCanvas, "900", "/ 1000");
    const nextRoot = add(nextCanvas, "MinecraftHeartsRoot");
    const nextHearts = add(add(nextRoot, "MinecraftHeartsContainer"), "MinecraftHearts");
    events.emit("engine:game_state_changed");
    advance(300);
    assert.equal(canvas.IsValid(), true);
    assert.equal(health.GetChildCount(), 0);
    assert.equal(text.text, "");
    assert.equal(clip.style.clip, undefined);
    assert.equal(mc.inspect().source, nextCanvas);
    assert.ok(nextHearts.GetChildCount() > 0);
});

test("Minecraft lazily mounts MinecraftHeartsRoot from its snippet and deletes it when leaving mode 5", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const canvas = add(add(gameplay($, root), "health_and_abilities_container"), "QOLHealthbarGeometry");
    nativeHealthLabels($, canvas, "900", "/ 1000");
    const content = add(canvas, "HealthBarContent");
    const origCreate = $.CreatePanel;
    let snippetCalls = 0;
    $.CreatePanel = (type, parent, id, props) => {
        const panel = origCreate(type, parent, id, props);
        if (id === "MinecraftHeartsRoot") {
            panel.BLoadLayoutSnippet = (name) => {
                assert.equal(name, "QolMinecraftHeartsRoot");
                snippetCalls++;
                panel.AddClass("MinecraftHeartsRoot");
                add(add(panel, "MinecraftHeartsContainer"), "MinecraftHearts");
                return true;
            };
        }
        return panel;
    };
    const mode = type => QOL.core.ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", type);
    assert.equal(canvas.FindChild("MinecraftHeartsRoot"), null);

    mode(5);
    clock.advance(600);
    assert.equal(clock.errors.length, 0);
    assert.equal(snippetCalls, 1);
    const mounted = canvas.FindChild("MinecraftHeartsRoot");
    assert.ok(mounted);
    const siblings = canvas.Children();
    assert.equal(siblings.indexOf(mounted) + 1, siblings.indexOf(content), "MinecraftHeartsRoot stays ordered before HealthBarContent");
    assert.equal(mounted.FindChildTraverse("MinecraftHearts").GetChildCount(), 1);

    mode(0);
    clock.advance(150);
    assert.equal(mounted.IsValid(), false, "leaving Minecraft mode deletes the lazy snippet tree");
    assert.equal(canvas.FindChild("MinecraftHeartsRoot"), null);
});
