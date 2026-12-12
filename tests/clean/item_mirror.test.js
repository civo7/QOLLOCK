"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

test("Advanced mirror reads native cooldowns and hides them when the item is ready", () => {
    const { doc, root, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    root.AddClass("joined_team");
    const core = add(root, "", "HudCore");
    const gameplay = add(core, "gameplay_hud");
    const stats = add(core, "StatsAndModsContainer");
    const mods = add(add(stats, "LowerLeft"), "ModsContainer");
    const item = add(mods, "ModIcon0", "isWeapon", "isTier1", "hasAbility", "headshotBooster", "OnCooldown");
    const container = add(item, "modIconContainer", "mod_icon_single_container");
    add(container, "ModIconImage");
    const label = item.addChild(doc.create("Label", { classes: ["Countdown"] }));
    label.text = "8s";

    ConfigStore.set("ql_item_mirror", "ENABLE_OLD_ITEM_COOLDOWNS", 0);
    ConfigStore.set("ql_item_mirror", "ENABLE_PASSIVE_COOLDOWN", 1);
    FeatureRegistry.enable("ql_item_mirror");
    clock.advance(250);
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
