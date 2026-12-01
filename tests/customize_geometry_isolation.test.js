"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");

function fixture() {
    const e = load();
    const Q = e.global.QOL;
    Q.ui.window.setOpen(true); e.clock.advance(500);
    const add = (parent, id, classes = []) => parent.addChild(e.doc.create("Panel", { id, classes }));
    const core = add(e.hud.root, "", ["HudCore"]);
    const find = id => e.em.FindChildTraverse(id);
    const edit = (key, value) => {
        const input = find("QOLCustomize_" + key);
        assert.ok(input, key);
        input.text = String(value); input._fire("oninputsubmit");
    };
    return { ...e, Q, add, core, find, edit };
}

// Check real draft delivery and runtime style ownership. The simulator does
// not compute layout: unchanged inline styles do not prove unchanged pixels.
// Selection may show a preview sample, so omit its visibility change.
const geometry = panel => Object.fromEntries(Object.entries(panel.style).filter(([key]) => key !== "visibility"));

function verifyEdits(e, shared, surfaces) {
    e.clock.advance(1200);
    for (const { id, target, move, resize } of surfaces) {
        const neighbors = [...shared, ...surfaces.filter(surface => surface.id !== id).map(surface => surface.target)];
        const snapshot = () => neighbors.map(geometry);
        const baseline = snapshot();
        const original = geometry(target);
        assert.equal(e.Q.ui.customize.start(null, { elementId: id }), true, id);
        for (const changes of [move, resize]) {
            for (const [key, value] of changes.inputs) e.edit(key, value);
            e.clock.advance(1200);
            for (const [prop, value] of Object.entries(changes.styles)) assert.equal(target.style[prop], value, `${id}.${prop}`);
            assert.deepEqual(snapshot(), baseline, `${id} changes no neighbor or parent geometry`);
            e.find("QOLCustomizeReset")._fire("onactivate"); e.clock.advance(1200);
            assert.deepEqual(geometry(target), original, `${id} returns to baseline`);
            assert.deepEqual(snapshot(), baseline, `${id} reset changes no neighbor or parent geometry`);
        }
        e.find("QOLCustomizeCancel")._fire("onactivate"); e.clock.advance(1200);
        assert.deepEqual(snapshot(), baseline, `${id} cancel changes no neighbor or parent geometry`);
    }
    assert.deepEqual(e.clock.errors, []);
    assert.deepEqual(e.doc.eventErrors, []);
}

function placement(id, target, prefix, renderedScale) {
    return { id, target,
        move: { inputs: [[prefix + "X_OFFSET", 96], [prefix + "Y_OFFSET", -64]], styles: { x: "96px", y: "64px" } },
        resize: { inputs: [[prefix + "SCALE", 150]], styles: { uiScale: renderedScale } }
    };
}

test("Souls, inventory and Quick Buy keep their sibling and ancestor inline geometry", () => {
    const e = fixture();
    const hud = e.add(e.core, "StatsAndModsContainer", ["clamp_width"]);
    const left = e.add(hud, "LowerLeft");
    const souls = e.add(left, "gold_and_ap_container");
    const items = e.add(left, "ModsContainer", ["ModsContainer"]);
    const quickbuy = e.add(left, "CitadelHudQuickbuy");
    const queue = e.add(quickbuy, "QuickBuyQueueContainer");
    verifyEdits(e, [hud, left, queue], [
        placement("souls", souls, "SOULS_", "150%"),
        placement("items", items, "ITEMS_", "180%"),
        placement("quickbuy", quickbuy, "QUICKBUY_", "150%")
    ]);
});

test("Abilities, active slots and Ability Points own their draft geometry separately", () => {
    const e = fixture();
    const abilities = e.add(e.core, "AbilitiesContainer");
    verifyEdits(e, [abilities], [
        placement("bottomBar", e.add(abilities, "hud_signature"), "BOTTOM_BAR_", "135%"),
        placement("activeItems", e.add(abilities, "ActiveAbilitiesMenu"), "ACTIVE_ITEMS_", "150%"),
        placement("abilityPoints", e.add(abilities, "APContainer"), "AP_", "150%")
    ]);
});

test("Ammo and Reload Cooldown keep the reticle and each other's inline geometry", () => {
    const e = fixture();
    let gun = e.core;
    for (const id of ["gameplay_hud", "gameplay_hud_alive", "crosshair", "gun", "gun_data"]) gun = e.add(gun, id);
    const ammo = e.add(gun, "ammo_panel");
    e.add(ammo, "", ["weapon_ammo"]);
    const reticle = e.add(gun, "reticle_status");
    const progress = e.add(reticle, "attack_delayed_progress_bar");
    e.global.MOD_CONFIG.ENABLE_RELOAD_COOLDOWN = 1;
    e.global.SaveAndSync(); e.clock.advance(1200);
    const reload = reticle.FindChild("QOLReloadCooldownText");
    assert.ok(reload);
    verifyEdits(e, [gun, reticle, progress], [
        { id: "ammo", target: ammo,
            move: { inputs: [["AMMO_PANEL_X_OFFSET", 96], ["AMMO_PANEL_Y_OFFSET", -64]],
                styles: { marginLeft: "96px", marginRight: "-96px", marginTop: "64px", marginBottom: "-64px" } },
            resize: { inputs: [["AMMO_HUD_SCALE", 150]], styles: { uiScale: "150%" } } },
        { id: "reload", target: reload,
            move: { inputs: [["RELOAD_COOLDOWN_X_OFFSET", 96], ["RELOAD_COOLDOWN_Y_OFFSET", -64]], styles: { x: "96px", y: "64px" } },
            resize: { inputs: [["RELOAD_COOLDOWN_SIZE", 42]], styles: { fontSize: "42px" } } }
    ]);
});
