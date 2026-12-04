"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");

function setup() {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    const cfg = Q.buildDefaultConfig();
    cfg.ENABLE_AMMO_STATUS = 1;
    const feature = Q.core.FeatureRegistry.getManifest("ql_ammo").create({ events: Q.core.EventBus,
        id: "ql_ammo", config: { view: () => cfg } });
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const native = (root, { mirrored = false } = {}) => {
        const core = add(root, ""); core.AddClass("HudCore");
        let owner = core;
        for (const id of ["gameplay_hud", "gameplay_hud_alive", "crosshair"]) owner = add(owner, id);
        const weapon = add(owner, "gun", "Citadel_AbilityHUDElement_Gun");
        const gun = add(weapon, "gun_data"), panel = add(gun, "ammo_panel");
        const current = add(panel, "CurrentAmmo", "Label"); current.AddClass("weapon_ammo"); current.text = "12";
        const maximum = add(panel, "MaxAmmo", "Label"); maximum.AddClass("weapon_ammo_max"); maximum.text = " / 20";
        const ring = add(gun, "clip_status");
        const bar = add(ring, "clip_progress_bar");
        if (mirrored) add(gun, "clip_status_mirrored");
        return { weapon, gun, panel, current, maximum, ring, bar };
    };
    return { ...env, Q, $, cfg, feature, add, native };
}

const bar = source => source.gun.FindChildTraverse("QOLAmmoFlatBar");

test("default style keeps the native ring and creates no flat bar", () => {
    const env = setup(), source = env.native(env.root);
    env.feature.onEnable(); env.clock.advance(600);
    assert.equal(source.ring.BHasClass("qol-ammo-visual-enabled"), true);
    assert.equal(source.ring.BHasClass("qol-ammo-visual-disabled"), false);
    assert.ok(bar(source) === null);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("flat style owns a bar that follows the digits, its own offsets and scale, and hides the ring", () => {
    const env = setup(), source = env.native(env.root);
    env.cfg.AMMO_VISUAL_STYLE = 1; env.cfg.AMMO_VISUAL_X_OFFSET = 12; env.cfg.AMMO_VISUAL_Y_OFFSET = 9;
    env.cfg.AMMO_VISUAL_SCALE = 130; env.cfg.AMMO_CLIP_ANGLE = 90;
    env.feature.onEnable(); env.clock.advance(600);
    const flat = bar(source), fill = flat.FindChildTraverse("QOLAmmoFlatBarFill");
    assert.ok(flat && fill);
    assert.equal(source.ring.BHasClass("qol-ammo-visual-disabled"), true);
    assert.equal(flat.style.x, "12px");
    assert.equal(flat.style.y, "53px");
    assert.equal(flat.style.uiScale, "130%");
    assert.equal(flat.style.transform, "rotateZ(-90deg)");
    assert.equal(fill.style.width, "60%");
    source.current.text = "5"; env.clock.advance(600);
    assert.equal(fill.style.width, "25%");
    source.current.text = "25"; env.clock.advance(600);
    assert.equal(fill.style.width, "100%", "bonus ammo never overflows the track");
    env.feature.onDisable(); env.clock.advance(1);
    assert.ok(bar(source) === null, "disable deletes the owned bar");
    assert.deepEqual(env.clock.errors, []);
});

test("flat bar color is custom in the normal state and yields to native low-ammo state", () => {
    const env = setup(), source = env.native(env.root);
    env.cfg.AMMO_VISUAL_STYLE = 1; env.cfg.AMMO_VISUAL_COLOR = env.sandbox.global.QOL_UTILS.EncodeHexColor("#124578");
    env.feature.onEnable(); env.clock.advance(600);
    const fill = bar(source).FindChildTraverse("QOLAmmoFlatBarFill");
    assert.equal(fill.style.backgroundColor, "#124578");
    source.panel.AddClass("lowAmmo"); env.clock.advance(600);
    assert.equal(fill.BHasClass("qol-ammo-flat-low"), true);
    assert.equal(fill.style.backgroundColor, undefined);
    source.panel.RemoveClass("lowAmmo"); env.clock.advance(600);
    assert.equal(fill.BHasClass("qol-ammo-flat-low"), false);
    assert.equal(fill.style.backgroundColor, "#124578");
    env.cfg.AMMO_VISUAL_COLOR = 0; env.feature.onSettingsChanged(); env.clock.advance(600);
    assert.equal(fill.style.backgroundColor, undefined);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("switching back to the default style deletes the bar and restores the ring", () => {
    const env = setup(), source = env.native(env.root);
    env.cfg.AMMO_VISUAL_STYLE = 1;
    env.feature.onEnable(); env.clock.advance(600);
    assert.ok(bar(source));
    env.cfg.AMMO_VISUAL_STYLE = 0; env.feature.onSettingsChanged(); env.clock.advance(600);
    assert.ok(bar(source) === null);
    assert.equal(source.ring.BHasClass("qol-ammo-visual-enabled"), true);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("mirrored two-half rings keep the native look even when flat is selected", () => {
    const env = setup(), source = env.native(env.root, { mirrored: true });
    env.cfg.AMMO_VISUAL_STYLE = 1;
    env.feature.onEnable(); env.clock.advance(600);
    assert.ok(bar(source) === null);
    assert.equal(source.ring.BHasClass("qol-ammo-visual-enabled"), true);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("ring color paints the normal state only and releases on reset", () => {
    const env = setup(), source = env.native(env.root);
    env.cfg.AMMO_VISUAL_COLOR = env.sandbox.global.QOL_UTILS.EncodeHexColor("#124578");
    env.feature.onEnable(); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, "#124578");
    source.bar.AddClass("low_clip"); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, undefined, "native low-clip color keeps priority");
    source.bar.RemoveClass("low_clip"); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, "#124578");
    env.cfg.AMMO_VISUAL_COLOR = 0; env.feature.onSettingsChanged(); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, undefined);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("a brief canonical color revert during a Customize drag never flashes the native ring color", () => {
    const env = setup(), source = env.native(env.root);
    const blue = env.sandbox.global.QOL_UTILS.EncodeHexColor("#124578");
    env.cfg.AMMO_VISUAL_COLOR = blue;
    env.feature.onEnable(); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, "#124578");
    env.cfg.AMMO_VISUAL_COLOR = 0; env.feature.onSettingsChanged();
    assert.equal(source.bar.style.borderColor, "#124578", "the revert frame keeps the last color");
    env.cfg.AMMO_VISUAL_COLOR = env.sandbox.global.QOL_UTILS.EncodeHexColor("#33AA55"); env.feature.onSettingsChanged();
    assert.equal(source.bar.style.borderColor, "#33AA55");
    env.cfg.AMMO_VISUAL_COLOR = 0; env.feature.onSettingsChanged(); env.clock.advance(1200);
    assert.equal(source.bar.style.borderColor, undefined, "a real reset still releases after the hold");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("ring color stays through the native infinite-ammo state so ending a slide never flashes the default", () => {
    const env = setup(), source = env.native(env.root);
    env.cfg.AMMO_VISUAL_COLOR = env.sandbox.global.QOL_UTILS.EncodeHexColor("#124578");
    env.feature.onEnable(); env.clock.advance(600);
    source.gun.AddClass("infinite_ammo"); env.clock.advance(600);
    assert.equal(source.bar.style.borderColor, "#124578");
    source.gun.RemoveClass("infinite_ammo"); env.clock.advance(1);
    assert.equal(source.bar.style.borderColor, "#124578", "no gap when the state ends");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});
