"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { bootHud } = require("./_harness");
const nativeGun = require("../helpers/native_gun");

function harness(feature, options, inHideout = false) {
    const { sandbox, root, clock, doc } = bootHud({ inHideout });
    const { QOL, $ } = sandbox.global;
    QOL.core.App.shutdown();
    const panel = (parent, id, css = "", type = "Panel") => {
        const p = $.CreatePanel(type, parent, id);
        if (css) p.AddClass(css);
        return p;
    };
    const retired = panel(root, "RetiredUi");
    const core = panel(root, "", "HudCore");
    const config = { ...QOL.buildDefaultConfig(), ...options };
    const instance = QOL.core.FeatureRegistry.getManifest(feature).create({
        id: feature, config: { view: () => config }, events: QOL.core.EventBus
    });
    const signal = () => QOL.core.EventBus.emit("engine:game_state_changed");
    const stop = () => {
        instance.onDisable();
        assert.deepEqual(clock.errors, []);
        assert.deepEqual(doc.eventErrors, []);
    };
    return { $, QOL, root, clock, panel, core, retired, instance, config, signal, stop };
}

for (const sample of [
    ["ql_topbar", "TopBar", { HUD_TOP_BAR_ENABLED: 0 }, { property: "visibility", value: "collapse" }],
    ["ql_bottom_bar", "hud_signature", { HUD_BOTTOM_BAR_ENABLED: 0 }, { property: "visibility", value: "collapse" }],
    ["ql_bottom_bar", "ActiveAbilitiesMenu", { ACTIVE_ITEMS_X_OFFSET: 30 }, { property: "x", value: "30px" }],
    ["ql_passive_cooldown", "hud_passive_items", { ENABLE_PASSIVE_COOLDOWN: 1, ENABLE_OLD_ITEM_COOLDOWNS: 1 }, { property: "y", value: "30px" }]
]) {
    const [feature, id, options, { property, value }] = sample;
    test(feature + " releases style on retired " + id + " at a game-state event", () => {
        const { panel, core, retired, instance, signal, stop } = harness(feature, options);
        const parent = id === "TopBar" ? core : panel(core, "AbilitiesContainer");
        const previous = panel(parent, id);
        instance.onEnable();
        assert.equal(previous.style[property], value);
        previous.SetParent(retired);
        const current = panel(parent, id);
        signal();
        assert.equal(previous.IsValid(), true);
        assert.notEqual(previous.style[property], value);
        assert.equal(current.style[property], value);
        stop();
    });
}

for (const name of ["target shapes", "damage numbers"]) {
    for (const form of ["leaf turnover", "whole source"]) {
        test(name + " observes " + form + " without a cardinality change", () => {
            const target = name === "target shapes";
            const feature = target ? "ql_target_shapes" : "ql_damage_numbers";
            const options = target ? { UNIT_TARGET_SIZE: 130 } : { HUD_INDICATOR_SIZE: 26 };
            const { $, root, clock, panel, core, retired, instance, signal, stop } = harness(feature, options);
            const parent = target ? nativeGun($, root).GetParent().GetParent() : core;
            const id = target ? "unit_target_container" : "HudEventIndicatorsPanel";
            const wrap = owner => panel(owner, "Carrier");
            const leaf = owner => panel(owner, "Value", target ? "target_shape" : "HudIndicatorText");
            const prop = target ? "uiScale" : "fontSize";
            const expected = target ? "130%" : "26px";
            const source = panel(parent, id);
            const carrier = wrap(source);
            const previous = leaf(carrier);
            instance.onEnable();
            assert.equal(previous.style[prop], expected);
            let replacement = carrier;
            if (form === "whole source") {
                source.SetParent(retired);
                replacement = wrap(panel(parent, id));
                signal();
            } else {
                previous.SetParent(retired);
                assert.equal(source.GetChildCount(), 1, "the count shortcut must not conceal the nested swap");
            }
            const current = leaf(replacement);
            clock.advance(1400);
            assert.equal(previous.IsValid(), true);
            assert.notEqual(previous.style[prop], expected);
            assert.equal(current.style[prop], expected);
            stop();
        });
    }
}

test("the spectator keyboard adjustment only applies to unpositioned layouts", () => {
    const { panel, core, root, instance: keyboard, config, stop } = harness("ql_keyboard", {
        ENABLE_KEYBOARD_OVERLAY: 1, ENABLE_FULL_KEYBOARD_LAYOUT: 1
    });
    const parent = panel(core, "gameplay_hud");
    root.AddClass("spec_mode");
    keyboard.onEnable();
    const box = parent.FindChild("QOLKeyboardOverlayRoot").FindChild("AllBindingsBox");
    assert.equal(box.BHasClass("QOLKeyboardUnpositioned"), true);
    for (const axis of ["X", "Y"]) {
        const key = "KEYBOARD_OVERLAY_" + axis + "_OFFSET";
        config[key] = 15;
        keyboard.onSettingsChanged();
        assert.equal(box.BHasClass("QOLKeyboardUnpositioned"), false);
        assert.equal(box.style[axis.toLowerCase()], axis === "Y" ? "-15px" : "15px");
        config[key] = 0;
        keyboard.onSettingsChanged();
        assert.equal(box.BHasClass("QOLKeyboardUnpositioned"), true);
    }
    stop();
});

test("signature flash follows an ability binding replaced inside its slot", () => {
    const { panel, core, clock, instance, stop } = harness("ql_sigflash", { ENABLE_PASSIVE_COOLDOWN: 1 });
    const signature = panel(panel(core, "AbilitiesContainer"), "hud_signature");
    const abilities = panel(panel(signature, "", "hud_abilities"), "abilities");
    const icon = panel(abilities, "slot_signature_1", "cooling_down");
    const keys = panel(panel(icon, "button_container"), "", "ability_key_container");
    const previous = panel(keys, "ability_binding_component");
    instance.onEnable();
    previous.DeleteAsync(0);
    const current = panel(keys, "ability_binding_component", "IsPressed");
    clock.advance(250);
    assert.equal(previous.IsValid(), false);
    assert.equal(current.GetParent() === keys, true);
    assert.equal(icon.BHasClass("qol_signature_cooldown_pressed"), true);
    current.DeleteAsync(0);
    clock.advance(200);
    assert.equal(icon.BHasClass("qol_signature_cooldown_pressed"), false);
    panel(keys, "ability_binding_component", "IsPressed");
    clock.advance(1000);
    assert.equal(icon.BHasClass("qol_signature_cooldown_pressed"), true);
    clock.advance(400);
    assert.equal(icon.BHasClass("qol_signature_cooldown_pressed"), false, "holding does not extend the flash");
    stop();
});

for (const cause of ["networth owner", "score leaf"]) {
    test("Urn tracker changes its source when a " + cause + " stays alive off-tree", () => {
        const { panel, core, retired, clock, instance, signal, stop } = harness("ql_urn_tracker", { ENABLE_URN_DIFF: 1 });
        const top = panel(core, "TopBar");
        function score(wrapper, side, value) {
            const box = wrapper.FindChild(side) || panel(wrapper, side);
            const label = panel(box, "", "ScoreLabel", "Label");
            label.text = value;
            return label;
        }
        const networth = panel(top, "", "TeamNetworth");
        const oldFriendly = score(networth, "TeamScoreFriendly", "10000");
        score(networth, "TeamScoreEnemy", "1000");
        instance.onEnable();
        signal();
        const before = networth.FindChild("UrnTracker").FindChild("UrnTrackerLabel").text;
        if (cause === "networth owner") {
            networth.SetParent(retired);
            const next = panel(top, "", "TeamNetworth");
            score(next, "TeamScoreFriendly", "2000");
            score(next, "TeamScoreEnemy", "4000");
            signal();
            clock.advance(1);
            assert.equal(networth.IsValid(), true);
            assert.equal(networth.FindChild("UrnTracker"), null);
            assert.ok(next.FindChild("UrnTracker")?.FindChild("UrnTrackerLabel").text);
            assert.notEqual(next.FindChild("UrnTracker").FindChild("UrnTrackerLabel").text, before);
        } else {
            oldFriendly.SetParent(retired);
            score(networth, "TeamScoreFriendly", "100");
            signal();
            assert.equal(oldFriendly.IsValid(), true);
            assert.notEqual(networth.FindChild("UrnTracker").FindChild("UrnTrackerLabel").text, before);
        }
        stop();
    });
}

test("death arcade drops the committed request when the live old timer is retired", () => {
    const { QOL, panel, core, root, retired, instance, signal, stop } = harness("ql_on_death_arcade", {
        ENABLE_ON_DEATH_GAMES: 1, ON_DEATH_GAME_MINESWEEPER: 1
    });
    const dead = panel(core, "gameplay_hud_dead");
    function timer(seconds) {
        const scope = panel(dead, "respawn_timer");
        const label = panel(panel(panel(scope, "", "respawn_timer_container"), "", "respawn_timer_col_right"), "", "respawn_number", "Label");
        label.text = seconds;
        return scope;
    }
    const previous = timer("7");
    const mailbox = QOL.bridge.channels.onDeathArcadeActive.attr;
    instance.onEnable();
    assert.equal(root.GetAttributeString(mailbox, ""), "1");
    assert.equal(root.BHasClass("ShowEscapeMenu"), true);
    previous.SetParent(retired);
    timer("0");
    signal();
    assert.equal(previous.IsValid(), true);
    assert.equal(root.GetAttributeString(mailbox, ""), "");
    assert.equal(root.BHasClass("ShowEscapeMenu"), false);
    stop();
});

test("HUD bridge projects unchanged Quickbuy and health flags only to current native owners", () => {
    const { root, sandbox, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const core = add(root, "");
    core.AddClass("HudCore");
    const lower = add(add(core, "StatsAndModsContainer"), "LowerLeft");
    const gameplay = add(core, "gameplay_hud");
    const oldShop = add(lower, "CitadelHudQuickbuy");
    const oldHealth = add(gameplay, "health_and_abilities_container");
    const retired = add(root, "RetiredHudBridge");
    ConfigStore.set("ql_heroshop", "ENABLE_ENHANCED_QUICKBUY", 1);
    ConfigStore.set("ql_color_warnings", "ENABLE_COLORED_HEALTHBAR", 1);
    FeatureRegistry.enable("ql_heroshop");
    FeatureRegistry.enable("ql_color_warnings");
    const sync = () => QOL.core.hud.refreshRootClasses(root);
    sync();
    assert.equal(oldShop.BHasClass("enhanced_quickbuy_active"), true);
    assert.equal(oldHealth.GetAttributeString("QOL_COLORED_HEALTHBAR", ""), "1");
    oldShop.SetParent(retired);
    oldHealth.SetParent(retired);
    const currentShop = add(lower, "CitadelHudQuickbuy");
    const currentHealth = add(gameplay, "health_and_abilities_container");
    QOL.core.EventBus.emit("engine:game_state_changed");
    sync();
    assert.equal(oldShop.IsValid(), true);
    assert.equal(oldHealth.IsValid(), true);
    assert.equal(oldShop.BHasClass("enhanced_quickbuy_active"), false);
    assert.equal(oldShop.GetAttributeString("qol_enhanced_quickbuy_count", ""), "");
    assert.equal(oldHealth.GetAttributeString("QOL_COLORED_HEALTHBAR", ""), "");
    assert.equal(currentShop.BHasClass("enhanced_quickbuy_active"), true);
    assert.equal(currentHealth.GetAttributeString("QOL_COLORED_HEALTHBAR", ""), "1");
    assert.deepEqual(clock.errors, []);
});

test("party preference stops operating on a live dropdown moved out of the native popup owner", () => {
    const { root, panel, retired, clock, instance, signal, stop } = harness("ql_lane_with_party", { ENABLE_LANE_WITH_PARTY: 1 }, true);
    const popups = panel(root, "PopupManager");
    function dropdown(owner) {
        const select = panel(owner, "LanePreferenceSelector", "", "DropDown");
        const balanced = panel(select, "lanepreference_0", "", "Label");
        const party = panel(select, "lanepreference_1", "", "Label");
        select.AddOption(balanced);
        select.AddOption(party);
        select.SetSelected(balanced.id);
        return select;
    }
    const previous = dropdown(popups);
    instance.onEnable();
    assert.equal(previous.GetSelected().id, "lanepreference_1");
    previous.SetParent(retired);
    const current = dropdown(popups);
    signal();
    clock.advance(600);
    assert.equal(previous.IsValid(), true);
    assert.equal(current.GetSelected().id, "lanepreference_1");
    stop();
});

test("self health warnings follow the live progress bar when health labels are unavailable", () => {
    const { panel, core, clock, instance, stop } = harness("ql_color_warnings", {
        ENABLE_COLORED_HEALTHBAR: 1, ENABLE_COLOR_WARNING_65: 1
    });
    const gameplay = panel(core, "gameplay_hud");
    const health = panel(gameplay, "health_and_abilities_container");
    const bars = panel(panel(health, "HealthBarContent"), "hud_health_bars");
    const line = panel(bars, "", "health_bar_line");
    const border = panel(line, "", "health_bar_border");
    const bar = panel(border, "health_bar");
    const fill = panel(bar, "health_bar_Left");
    bar.max = 100;
    bar.value = 100;
    instance.onEnable();
    const healthy = fill.style.washColor;
    assert.ok(healthy);
    bar.value = 50;
    clock.advance(350);
    assert.ok(fill.style.washColor && fill.style.washColor !== healthy);
    bar.value = 100;
    clock.advance(350);
    assert.equal(fill.style.washColor, healthy);
    stop();
});

test("Urn fallback follows live native gold when a player leaves a full roster", () => {
    const { panel, core, retired, instance, signal, stop } = harness("ql_urn_tracker", { ENABLE_URN_DIFF: 1 });
    const top = panel(core, "TopBar");
    const networth = panel(top, "", "TeamNetworth");
    const teams = panel(top, "TeamsContainer");
    const roster = id => panel(panel(panel(teams, id), "PlayerContents"), "PlayersContainer");
    const player = (container, text) => {
        const row = panel(container, "", "", "CitadelHudTopBarPlayer");
        const hero = panel(panel(row, "PlayerDetailsContainer"), "HeroContents");
        const gold = panel(panel(hero, "", "SoulsValueContainer"), "SoulsValue", "", "Label");
        gold.text = text;
        return { row, gold };
    };
    player(roster("TeamFriendly"), "2k");
    const enemy = roster("TeamEnemy");
    const old = player(enemy, "1000");
    instance.onEnable();
    signal();
    const tracker = networth.FindChild("UrnTracker");
    const value = tracker.FindChild("UrnTrackerLabel");
    assert.equal(value.text, "+50.0%");
    old.row.SetParent(retired);
    const next = player(enemy, "4k");
    signal();
    assert.equal(value.text, "-50.0%");
    next.gold.SetParent(retired);
    signal();
    assert.equal(tracker.visible, false);
    stop();
});
