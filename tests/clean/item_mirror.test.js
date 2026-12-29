"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function mirrorFixture(classes = ["isWeapon", "isTier1", "headshotBooster"]) {
    const { doc, root, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    root.AddClass("joined_team");
    const core = add(root, "", "HudCore");
    const gameplay = add(core, "gameplay_hud");
    function addInventory() {
        const stats = add(core, "StatsAndModsContainer");
        const mods = add(add(stats, "LowerLeft"), "ModsContainer");
        const item = add(mods, "ModIcon0", "hasAbility", "OnCooldown", ...classes);
        const container = add(item, "modIconContainer", "mod_icon_single_container");
        add(container, "ModIconImage");
        return { stats, item, container };
    }
    const inventory = addInventory();
    function enable() {
        ConfigStore.set("ql_item_mirror", "ENABLE_OLD_ITEM_COOLDOWNS", 0);
        ConfigStore.set("ql_item_mirror", "ENABLE_PASSIVE_COOLDOWN", 1);
        FeatureRegistry.enable("ql_item_mirror");
        clock.advance(250);
    }
    return { sandbox, doc, root, clock, add, core, gameplay, addInventory, ...inventory, enable, FeatureRegistry };
}

test("Advanced mirror reads native cooldowns and hides them when the item is ready", () => {
    const { doc, root, clock, add, gameplay, item, enable, FeatureRegistry } = mirrorFixture();
    const label = item.addChild(doc.create("Label", { classes: ["Countdown"] }));
    label.text = "8s";

    enable();
    const [text] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText");
    assert.equal(text.text, "8");
    assert.equal(text.style.visibility, "visible");
    label.text = "6.5s";
    clock.advance(250);
    assert.equal(text.text, "6.5");
    label.SetParent(add(root, "Retired"));
    const replacement = item.addChild(doc.create("Label", { id: "CooldownText" }));
    replacement.text = "5s";
    clock.advance(250);
    assert.equal(text.text, "5");
    replacement.DeleteAsync(0);
    item.addChild(doc.create("Label")).text = "3.2s";
    clock.advance(250);
    assert.equal(text.text, "3.2");

    item.RemoveClass("OnCooldown");
    item.AddClass("OffCooldown");
    clock.advance(250);
    assert.equal(text.style.visibility, "collapse");
    FeatureRegistry.disable("ql_item_mirror");
    clock.advance(250);
    assert.equal(gameplay.FindChild("QOLItemMirrorRoot"), null);
    assert.equal(clock.errors.length, 0);
});

const radial = degrees => `radial(50% 50%, 0deg, ${degrees}deg)`;

test("Advanced mirror follows the current inventory on game-state change while retired branches stay alive", () => {
    const { sandbox, root, clock, add, gameplay, stats, container, addInventory, enable, FeatureRegistry } = mirrorFixture();
    const original = add(container, "CooldownMask");
    original.style.clip = radial(280);
    enable();
    const overlay = gameplay.FindChild("QOLItemMirrorRoot");
    const [mask] = overlay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownMask");
    const [icon] = overlay.FindChildrenWithClassTraverse("QOLItemMirrorIcon");
    assert.equal(mask.style.clip, radial(280));

    const retired = add(root, "Retired");
    stats.SetParent(retired);
    original.style.clip = radial(20);
    const current = addInventory();
    add(current.container, "CooldownMask").style.clip = radial(175);
    sandbox.global.QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(450);
    assert.equal(mask.style.clip, radial(175));

    current.item.RemoveClass("OnCooldown");
    current.item.AddClass("OffCooldown");
    clock.advance(1800);
    assert.equal(icon.BHasClass("OffCooldown"), true);
    assert.equal(mask.style.visibility, "collapse");

    current.stats.SetParent(retired);
    sandbox.global.QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(450);
    assert.equal(overlay.style.visibility, "collapse");
    const late = add(addInventory().container, "CooldownMask");
    late.style.clip = radial(94);
    clock.advance(1250);
    assert.equal(overlay.style.visibility, "visible");
    assert.equal(mask.style.clip, radial(94));
    assert.equal(mask.style.visibility, "visible");

    FeatureRegistry.disable("ql_item_mirror");
    clock.advance(1800);
    assert.equal(gameplay.FindChild("QOLItemMirrorRoot"), null);
    assert.equal(original.IsValid(), true);
    assert.equal(late.IsValid(), true);
    assert.equal(clock.errors.length, 0);
});

test("Advanced mirror follows the current mask and clears retired radial estimates", () => {
    const { root, clock, add, gameplay, container, enable, FeatureRegistry } = mirrorFixture();
    const original = add(container, "CooldownMask");
    original.style.clip = radial(280);
    enable();
    const [mask] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownMask");
    const [text] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText");
    assert.equal(mask.style.clip, radial(280));

    original.SetParent(add(root, "Retired"));
    original.style.clip = radial(20);
    const replacement = add(container, "CooldownMask");
    replacement.style.clip = radial(175);
    clock.advance(350);
    assert.equal(mask.style.clip, radial(175));
    assert.equal(text.style.visibility, "collapse");
    replacement.style.clip = radial(170);
    clock.advance(1200);
    assert.equal(text.style.visibility, "visible");

    replacement.DeleteAsync(0);
    add(add(container, "Unrelated"), "CooldownMask").style.clip = radial(71);
    clock.advance(850);
    assert.equal(mask.style.clip, radial(0));
    assert.equal(text.style.visibility, "collapse");
    const late = add(container, "CooldownMask");
    late.style.clip = radial(94);
    clock.advance(450);
    assert.equal(mask.style.clip, radial(94));
    assert.equal(text.style.visibility, "collapse");

    FeatureRegistry.disable("ql_item_mirror");
    clock.advance(1800);
    assert.equal(gameplay.FindChild("QOLItemMirrorRoot"), null);
    assert.equal(late.IsValid(), true);
    assert.equal(original.IsValid(), true);
    assert.equal(clock.errors.length, 0);
});

test("Advanced mirror accepts a required cooldown carrier only in the icon container", () => {
    const { clock, add, gameplay, item, container, enable } = mirrorFixture(["isTech", "isTier4", "escalatingExposure"]);
    add(add(item, "Unrelated"), "CooldownMask").style.clip = radial(24);
    enable();
    assert.equal(gameplay.FindChild("QOLItemMirrorRoot").style.visibility, "collapse");
    add(container, "CooldownMask").style.clip = radial(132);
    clock.advance(1700);
    assert.equal(gameplay.FindChild("QOLItemMirrorRoot").style.visibility, "visible");
    const [mask] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownMask");
    assert.equal(mask.style.clip, radial(132));
    assert.equal(clock.errors.length, 0);
});

test("Advanced mirror follows replacement icon containers after a miss or a hit", () => {
    const { clock, add, gameplay, root, item, container, enable } = mirrorFixture();
    enable();
    const [mask] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownMask");
    container.SetParent(add(root, "Retired"));
    add(container, "CooldownMask").style.clip = radial(16);
    const current = add(item, "modIconContainer", "mod_icon_single_container");
    add(current, "ModIconImage");
    add(current, "CooldownMask").style.clip = radial(200);
    clock.advance(150);
    assert.equal(mask.style.clip, radial(200));
    current.SetParent(add(root, "RetiredAgain"));
    container.SetParent(item);
    clock.advance(150);
    assert.equal(mask.style.clip, radial(16));
    assert.equal(clock.errors.length, 0);
});

test("Advanced mirror moves its live display from a retired gameplay branch on game-state change", () => {
    const { sandbox, root, clock, add, core, gameplay, item, enable } = mirrorFixture();
    add(item, "CooldownText", "Countdown").text = "8s";
    enable();
    const previous = gameplay.FindChild("QOLItemMirrorRoot");
    assert.ok(previous);
    gameplay.SetParent(add(root, "RetiredGameplay"));
    const current = add(core, "gameplay_hud");
    sandbox.global.QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(600);
    assert.equal(gameplay.IsValid(), true);
    assert.equal(previous.IsValid(), false);
    assert.equal(current.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText")[0]?.text, "8");
    assert.deepEqual(clock.errors, []);
});

test("Advanced mirror repairs its own live row after it is moved from the overlay", () => {
    const { root, clock, add, gameplay, item, enable } = mirrorFixture();
    add(item, "CooldownText", "Countdown").text = "7s";
    enable();
    const overlay = gameplay.FindChild("QOLItemMirrorRoot");
    const previous = overlay.FindChild("QOLItemMirrorRow");
    previous.SetParent(add(root, "RetiredMirrorRow"));
    clock.advance(600);
    assert.equal(previous.IsValid(), false);
    assert.equal(overlay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText")[0]?.text, "7");
    assert.deepEqual(clock.errors, []);
});

test("Advanced mirror reevaluates shop state when a still-live Ability container is retired on game-state change", () => {
    const { sandbox, root, clock, add, core, gameplay, item, enable } = mirrorFixture();
    add(item, "CooldownText", "Countdown").text = "5s";
    const previous = add(core, "AbilitiesContainer", "gShopOpen");
    enable();
    assert.ok(!gameplay.FindChild("QOLItemMirrorRoot") || gameplay.FindChild("QOLItemMirrorRoot").style.visibility !== "visible");
    previous.SetParent(add(root, "RetiredAbilities"));
    add(core, "AbilitiesContainer");
    sandbox.global.QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(600);
    assert.equal(previous.IsValid(), true);
    const overlay = gameplay.FindChild("QOLItemMirrorRoot");
    assert.equal(overlay?.style.visibility, "visible");
    assert.equal(overlay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText")[0]?.text, "5");
    assert.deepEqual(clock.errors, []);
});

test("an empty cached cooldown cannot hide a late value under an unchanged wrapper", () => {
    const { doc, item, add, gameplay, enable, clock } = mirrorFixture();
    item.addChild(doc.create("Label", { classes: ["Countdown"] }));
    const wrapper = add(item, "Timer");
    enable();
    const label = wrapper.addChild(doc.create("Label", { id: "CooldownText" }));
    label.text = "17s";
    clock.advance(1100);
    const [text] = gameplay.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText");
    assert.equal(text.text, "17");
    assert.equal(clock.errors.length, 0);
});
