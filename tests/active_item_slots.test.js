"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const { hudCore } = require("./native_hud_fixture");
const loadSettings = require("./load_settings_environment");

const FEATURE_ID = "ql_active_item_slots";
const icon = tail => `s2r://panorama/images/${tail}_psd.vtex`;
const DISPEL = icon("items/vitality/debuff_remover");
const KNOCKDOWN = icon("items/spirit/knockdown");
const WARP = icon("upgrades/mods_weapon/warp_stone"); // the ability image also identifies an item
const SHARED_ICON = icon("upgrades/mods_utility/ice_blast"); // Cold Front and Arctic Blast

// October 3 capture shape for the four active item buttons. The fake swap command
// exchanges two slots' contents, as the native slot drag does.
function activeBar($, hud) {
    const abilities = $.CreatePanel("Panel", hudCore($, hud), "AbilitiesContainer");
    const menu = $.CreatePanel("ActiveAbilitiesMenu", abilities, "ActiveAbilitiesMenu");
    const container = $.CreatePanel("Panel", menu, "abilitiesContainer");
    const images = [], buttons = [], names = [];
    for (let slot = 0; slot < 4; slot++) {
        const button = $.CreatePanel("DraggableAbilityIcon", container, `abilityButton${slot}`);
        button.AddClass("NoAbility");
        const frame = $.CreatePanel("Panel", $.CreatePanel("Panel", button, "button_container"), "");
        frame.AddClass("image_container");
        const icons = $.CreatePanel("Panel", frame, "");
        icons.AddClass("iconContainer");
        const image = $.CreatePanel("Image", icons, "ability_image");
        image.SetAttributeString("src", "none");
        const name = $.CreatePanel("Label", frame, "");
        name.AddClass("ability_name");
        buttons.push(button);
        images.push(image);
        names.push(name);
    }
    // A slot's contents: its icon, or "name:<label>" when only the name label is set.
    const set = (slot, src) => {
        const byName = String(src || "").startsWith("name:");
        images[slot].SetAttributeString("src", src && !byName ? src : "none");
        names[slot].text = byName ? src.slice(5) : "";
        buttons[slot].SetHasClass("NoAbility", !src);
    };
    const get = slot => {
        if (buttons[slot].BHasClass("NoAbility")) return "";
        const src = images[slot].GetAttributeString("src", "");
        return src !== "none" ? src : (names[slot].text ? `name:${names[slot].text}` : "unknown");
    };
    const bar = {
        commands: [], swapWorks: true,
        set, get,
        // A fresh purchase lands in the first empty slot.
        buy(src) { for (let slot = 0; slot < 4; slot++) if (!get(slot)) return set(slot, src); },
        sell(src) { for (let slot = 0; slot < 4; slot++) if (get(slot) === src) set(slot, ""); },
        swap(a, b) { const first = get(a); set(a, get(b)); set(b, first); },
        contents: () => [0, 1, 2, 3].map(get),
        // Mid-assignment state: the slot is no longer empty but has no icon yet.
        startPurchase(slot) { buttons[slot].RemoveClass("NoAbility"); images[slot].SetAttributeString("src", "none"); }
    };
    const dispatch = $.DispatchEvent;
    $.DispatchEvent = (name, ...args) => {
        if (name !== "CitadelConCommand") return dispatch(name, ...args);
        bar.commands.push(args[0]);
        const [command, from, to] = String(args[0]).split(" ");
        if (command === "swapactiveability" && bar.swapWorks) bar.swap(Number(from) - 4, Number(to) - 4);
        return true;
    };
    return bar;
}

function setup(settings = {}) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    const defaults = env.sandbox.evalJson("QOL.buildDefaultConfig()");
    const configure = values => Q.core.ConfigAdapter.loadFromFlat({ ...defaults, ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS: 1, ...values });
    configure(settings);
    const bar = activeBar($, env.root);
    const feature = Q.core.FeatureRegistry.getManifest(FEATURE_ID).create({ events: Q.core.EventBus,
        id: FEATURE_ID, config: { view: () => Q.core.ConfigStore.view(FEATURE_ID) }
    });
    const tick = (ms = 300) => env.clock.advance(ms);
    // Mirrors the registry: new values first, then the hook.
    const change = values => { configure({ ...settings, ...values }); feature.onSettingsChanged({}); };
    return { ...env, Q, $, feature, bar, tick, change };
}

test("a bought item goes straight to its chosen slot, and a later manual move is left alone", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_reduce_debuff_duration:3" });
    env.feature.onEnable();
    env.bar.buy(DISPEL);
    env.tick();
    assert.deepEqual(env.bar.commands, ["swapactiveability 4 6"]);
    assert.deepEqual(env.bar.contents(), ["", "", DISPEL, ""]);
    env.bar.swap(2, 0);
    env.tick(1000);
    assert.deepEqual(env.bar.commands, ["swapactiveability 4 6"], "the player's own move wins");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("items without a chosen slot, unknown icons and icons shared by two items are never moved", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_cold_front:4,upgrade_arctic_blast:4" });
    env.feature.onEnable();
    env.bar.buy(KNOCKDOWN);
    env.bar.buy(icon("items/unknown/new_item"));
    env.bar.buy(SHARED_ICON);
    env.tick(1000);
    assert.deepEqual(env.bar.commands, []);
    env.feature.onDisable();
});

test("a purchase whose icon arrives a tick late is still placed", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:4" });
    env.feature.onEnable();
    env.bar.startPurchase(0);
    env.tick();
    env.bar.set(0, KNOCKDOWN);
    env.tick();
    assert.deepEqual(env.bar.contents(), ["", "", "", KNOCKDOWN]);
    env.feature.onDisable();
});

test("an item known only by its name label is moved, and an unreadable slot does not block the others", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:4,upgrade_reduce_debuff_duration:3" });
    env.feature.onEnable();
    env.bar.startPurchase(0); // never identified: no icon, no name
    env.bar.buy("name:Knockdown");
    env.tick();
    assert.deepEqual(env.bar.commands, ["swapactiveability 5 7"]);
    env.bar.buy(DISPEL);
    env.tick();
    assert.deepEqual(env.bar.contents(), ["unknown", "", DISPEL, "name:Knockdown"]);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("Keep first: the item already on its slot keeps it until it is sold", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:1,upgrade_warp_stone:1" });
    env.feature.onEnable();
    env.bar.buy(KNOCKDOWN);
    env.tick();
    env.bar.buy(WARP);
    env.tick();
    assert.deepEqual(env.bar.contents(), [KNOCKDOWN, WARP, "", ""]);
    assert.deepEqual(env.bar.commands, []);
    env.bar.sell(KNOCKDOWN);
    env.tick();
    assert.deepEqual(env.bar.commands, ["swapactiveability 5 4"]);
    assert.deepEqual(env.bar.contents(), [WARP, "", "", ""]);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("Replace: the newest purchase takes the slot and the holder moves to where it landed", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:1,upgrade_warp_stone:1", ACTIVE_ITEM_SLOTS_REPLACE: 1 });
    env.feature.onEnable();
    env.bar.buy(KNOCKDOWN);
    env.tick();
    env.bar.buy(WARP);
    env.tick();
    assert.deepEqual(env.bar.commands, ["swapactiveability 5 4"]);
    assert.deepEqual(env.bar.contents(), [WARP, KNOCKDOWN, "", ""]);
    env.tick(1000);
    assert.equal(env.bar.commands.length, 1, "the displaced item does not fight back");
    env.feature.onDisable();
});

test("choosing a slot mid-match moves an item already owned; enabling arranges owned items", () => {
    const env = setup();
    env.bar.buy(DISPEL);
    env.bar.buy(KNOCKDOWN);
    env.feature.onEnable();
    env.tick();
    assert.deepEqual(env.bar.commands, []);
    env.change({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:4" });
    env.tick();
    assert.deepEqual(env.bar.contents(), [DISPEL, "", "", KNOCKDOWN]);
    env.feature.onDisable();
    env.change({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:4,upgrade_reduce_debuff_duration:2" });
    env.tick();
    assert.equal(env.bar.commands.length, 1, "a disabled feature ignores setting changes");
    env.feature.onEnable();
    env.tick();
    assert.deepEqual(env.bar.contents(), ["", DISPEL, "", KNOCKDOWN]);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("a swap that never happens is retried once, then left alone until the item is bought again", () => {
    const env = setup({ ACTIVE_ITEM_SLOTS: "upgrade_target_stun:3" });
    env.bar.swapWorks = false;
    env.feature.onEnable();
    env.bar.buy(KNOCKDOWN);
    env.tick();
    assert.equal(env.bar.commands.length, 1);
    env.tick(2500);
    assert.equal(env.bar.commands.length, 2, "one retry after the timeout");
    env.tick(2500);
    env.tick(2500);
    assert.equal(env.bar.commands.length, 2, "no third attempt");
    env.bar.sell(KNOCKDOWN);
    env.tick();
    env.bar.buy(KNOCKDOWN);
    env.tick();
    assert.deepEqual(env.bar.commands, Array(3).fill("swapactiveability 4 6"));
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("the slot text format drops malformed pairs, keeps unknown ids and round-trips", () => {
    const { QOL: Q } = setup().sandbox.global;
    const A = Q.activeItemSlots;
    const slots = A.parse(" upgrade_target_stun:2,bad pair,upgrade_x:5,UPPER:1,upgrade_renamed_item:4,:3,upgrade_grit:0 ");
    const entries = map => JSON.stringify([...map]); // sandbox arrays have another realm's prototype
    assert.equal(entries(slots), JSON.stringify([["upgrade_target_stun", 1], ["upgrade_renamed_item", 3]]));
    assert.equal(A.format(slots), "upgrade_renamed_item:4,upgrade_target_stun:2");
    assert.equal(entries(A.parse(A.format(slots))), entries(A.parse("upgrade_renamed_item:4,upgrade_target_stun:2")));
    assert.equal(A.parse(undefined).size, 0);
    assert.equal(A.itemForIcon(KNOCKDOWN).id, "upgrade_target_stun");
    assert.equal(A.itemForIcon("file://{images}/items/spirit/knockdown.psd").id, "upgrade_target_stun");
    assert.equal(A.itemForIcon(SHARED_ICON), null);
});

test("the Shop settings list writes the chosen slot and the HUD moves the bought item there", () => {
    const env = loadSettings();
    const g = env.global;
    // Deadlock's Panorama throws from localeCompare, which once dropped every choice after the first.
    require("node:vm").runInContext("String.prototype.localeCompare = () => { throw new Error('unavailable in Panorama'); };", env.settings.context);
    const hud = env.hud.sandbox.global;
    const bar = activeBar(hud.$, env.hud.root);
    g.QOL.getSettingsConfig().ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS = 1;
    g.QOL.ui.window.setOpen(true);
    env.clock.advance(500);
    g.QOL.ui.window.setActiveTabAndRefresh("Shop");
    env.clock.advance(300);
    const rows = env.list.FindChildrenWithClassTraverse("ActiveItemSlotRow");
    assert.equal(rows.length, g.QOL.activeItemsData.length, "one row per active item");
    const dispelRow = rows.find(row => row.FindChildrenWithClassTraverse("SettingLabel")[0].text === "Dispel Magic");
    assert.ok(dispelRow, "Dispel Magic row");
    const slotButtons = dispelRow.FindChildrenWithClassTraverse("SegmentBtn");
    assert.equal(slotButtons.length, 4);
    // Each button shows the player's key for that item slot through the native binding panel.
    assert.deepEqual(slotButtons.map(button => button.FindChildrenWithClassTraverse("ActiveItemSlotKey")[0]?.GetAttributeString("action", "")),
        ["Item1", "Item2", "Item3", "Item4"]);
    slotButtons[1]._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().ACTIVE_ITEM_SLOTS, "upgrade_reduce_debuff_duration:2");
    assert.equal(slotButtons[1].BHasClass("Active"), true);
    env.clock.advance(1500);
    bar.buy(DISPEL);
    env.clock.advance(1000);
    assert.deepEqual(bar.contents(), ["", DISPEL, "", ""]);
    const knockdownButtons = rows.find(row => row.FindChildrenWithClassTraverse("SettingLabel")[0].text === "Knockdown")
        .FindChildrenWithClassTraverse("SegmentBtn");
    knockdownButtons[3]._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().ACTIVE_ITEM_SLOTS, "upgrade_reduce_debuff_duration:2,upgrade_target_stun:4", "a second item gets its own slot");
    assert.equal(knockdownButtons[3].BHasClass("Active"), true);
    slotButtons[1]._fire("onactivate");
    assert.equal(g.QOL.getSettingsConfig().ACTIVE_ITEM_SLOTS, "upgrade_target_stun:4", "clicking the chosen slot again clears it");
    assert.equal(slotButtons[1].BHasClass("Active"), false);
    assert.deepEqual(env.hud.clock.errors, []);
});

test("the manifest test reports the items it reads", () => {
    const env = setup();
    env.bar.set(1, WARP);
    env.bar.set(2, SHARED_ICON);
    const report = env.Q.core.FeatureRegistry.getManifest(FEATURE_ID).test();
    assert.equal(report.passed, true);
    assert.equal(report.assertions[0].message, "- | upgrade_warp_stone | icon:upgrades/mods_utility/ice_blast | -");
    assert.match(report.assertions[1].message, /^1:empty 2:name="" src="s2r:\/\/panorama\/images\/upgrades\/mods_weapon\/warp_stone_psd\.vtex"/);
});
