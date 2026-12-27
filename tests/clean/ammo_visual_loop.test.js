"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { crosshair } = require("../native_hud_fixture.js");

const feature = "ql_ammo";

function mountDigits($, data) {
    const panel = $.CreatePanel("Panel", data, "ammo_panel");
    const current = $.CreatePanel("Label", panel, "");
    current.AddClass("weapon_ammo");
    current.text = "8";
    const max = $.CreatePanel("Label", panel, "");
    max.AddClass("weapon_ammo_max");
    max.text = " / 8";
    return current;
}

function mountData($, gun) {
    const data = $.CreatePanel("Panel", gun, "gun_data");
    const clip = $.CreatePanel("Panel", data, "clip_status");
    const ring = $.CreatePanel("CircularProgressBar", clip, "clip_progress_bar");
    return { data, current: mountDigits($, data), ring };
}

function fixture({ mirrored = false } = {}) {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const retired = $.CreatePanel("Panel", root, "Retired");
    const mountGun = () => $.CreatePanel("Citadel_AbilityHUDElement_Gun", crosshair($, root), "gun");
    const gun = mountGun();
    const ammo = mountData($, gun);
    const mirror = mirrored ? $.CreatePanel("Panel", ammo.data, "clip_status_mirrored") : null;
    const refresh = () => sandbox.dispatch("CitadelGameStateChanged");
    QOL.state.perfEnabled = true;
    const ticks = () => QOL.state.perfStats["mf.ql_ammo"]?.count ?? 0;
    const set = (key, value) => ConfigStore.set(feature, key, value);
    ConfigStore.loadFromFlat({ ENABLE_AMMO_STATUS: 1, AMMO_VISUAL_STYLE: 0, AMMO_VISUAL_COLOR: 0 });
    FeatureRegistry.enable(feature);
    return { $, clock, FeatureRegistry, retired, mountGun, gun, ...ammo, mirror, refresh, ticks, set };
}

test("resetting one ammo offset and scale keeps the selected Y and font", () => {
    const { current, set, clock, refresh, FeatureRegistry } = fixture();
    set("AMMO_CURRENT_X_OFFSET", 12);
    set("AMMO_CURRENT_Y_OFFSET", 8);
    set("AMMO_CURRENT_SCALE", 125);
    set("AMMO_CURRENT_FONT_STYLE", 2);
    set("AMMO_CURRENT_X_OFFSET", 0);
    set("AMMO_CURRENT_SCALE", 100);
    clock.advance(5000);
    refresh();
    assert.equal(current.style.marginLeft, undefined);
    assert.equal(current.style.marginTop, "-8px");
    assert.equal(current.style.marginBottom, "8px");
    assert.equal(current.style.fontSize, undefined);
    assert.equal(current.style.fontFamily, "Radiance");
    assert.equal(current.style.fontWeight, "bold");
    FeatureRegistry.disable(feature);
    assert.equal(current.style.marginTop, undefined);
    assert.equal(current.style.fontFamily, undefined);
    assert.deepEqual(clock.errors, []);
});

test("stable ammo refreshes reuse the native gun data", () => {
    const { clock, gun, ring, refresh, set } = fixture();
    set("AMMO_VISUAL_COLOR", 1);
    const find = gun.FindChild.bind(gun);
    let lookups = 0;
    gun.FindChild = id => {
        if (id === "gun_data") lookups++;
        return find(id);
    };
    refresh();
    clock.advance(4000);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    assert.equal(lookups, 0);
    assert.equal(clock.errors.length, 0);
});

for (const branch of ["gun_data", "gun"]) {
    test("ammo colors move off a live retired " + branch + " on game-state change", () => {
        const { $, clock, FeatureRegistry, retired, mountGun, gun, data, current, ring, refresh, set } = fixture();
        set("AMMO_VISUAL_COLOR", 1);
        set("AMMO_TEXT_COLOR", 1);
        assert.equal(ring.style.borderColor, "#f7f4e8");
        assert.equal(current.style.color, "#f7f4e8");

        (branch === "gun" ? gun : data).SetParent(retired);
        const next = mountData($, branch === "gun" ? mountGun() : gun);
        refresh();
        clock.advance(4000);
        assert.ok(ring.IsValid());
        assert.equal(ring.style.borderColor, undefined);
        assert.equal(current.style.color, undefined);
        assert.equal(next.ring.style.borderColor, "#f7f4e8");
        assert.equal(next.current.style.color, "#f7f4e8");
        FeatureRegistry.disable(feature);
        assert.equal(next.ring.style.borderColor, undefined);
        assert.equal(next.current.style.color, undefined);
        assert.equal(clock.errors.length, 0);
    });
}

test("flat ammo retires during a gap and follows the replacement digits on retry", () => {
    const { $, clock, FeatureRegistry, retired, gun, data, refresh, set } = fixture();
    set("AMMO_VISUAL_STYLE", 1);
    const old = data.FindChild("QOLAmmoFlatBar");
    data.SetParent(retired);
    refresh();
    clock.advance(200);
    assert.ok(data.IsValid());
    assert.ok(!old.IsValid());

    const next = mountData($, gun);
    clock.advance(500);
    const fill = next.data.FindChild("QOLAmmoFlatBar").FindChild("QOLAmmoFlatBarFill");
    next.current.text = "2";
    clock.advance(200);
    assert.equal(fill.style.width, "25%");
    FeatureRegistry.disable(feature);
    clock.advance(200);
    assert.ok(!fill.IsValid());
    assert.equal(clock.errors.length, 0);
});

test("flat ammo follows a replacement ammo_panel under the same gun data", () => {
    const { $, clock, data, current, retired, refresh, set } = fixture();
    set("AMMO_VISUAL_STYLE", 1);
    const fill = data.FindChild("QOLAmmoFlatBar").FindChild("QOLAmmoFlatBarFill");
    current.GetParent().SetParent(retired);
    const next = mountDigits($, data);
    next.text = "4";
    refresh();
    clock.advance(200);
    assert.ok(current.IsValid());
    assert.equal(fill.style.width, "50%");
    assert.equal(clock.errors.length, 0);
});

test("the default ammo ring goes idle when its temporary color hold expires", () => {
    const { clock, FeatureRegistry, ring, ticks, set } = fixture();
    clock.advance(2000);
    assert.equal(ticks(), 0);
    set("AMMO_VISUAL_COLOR", 1);
    clock.advance(2000);
    assert.ok(ticks() > 0);
    assert.equal(ring.style.borderColor, "#f7f4e8");

    set("AMMO_VISUAL_COLOR", 0);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    clock.advance(200);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    clock.advance(200);
    assert.equal(ring.style.borderColor, undefined);
    const expired = ticks();
    clock.advance(4000);
    assert.equal(ticks(), expired, "no visual callbacks after returning to native color");

    set("AMMO_VISUAL_COLOR", 1);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    ring.AddClass("low_clip");
    clock.advance(200);
    assert.equal(ring.style.borderColor, undefined);
    ring.RemoveClass("low_clip");
    clock.advance(200);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    FeatureRegistry.disable(feature);
    const disabled = ticks();
    clock.advance(1000);
    assert.equal(ticks(), disabled);
    assert.equal(ring.style.borderColor, undefined);
    assert.equal(clock.errors.length, 0);
});

test("flat ammo stays live when the ring color hold expires", () => {
    const { clock, data, current, set } = fixture();
    set("AMMO_VISUAL_COLOR", 1);
    set("AMMO_VISUAL_STYLE", 1);
    const fill = data.FindChild("QOLAmmoFlatBar").FindChild("QOLAmmoFlatBarFill");
    assert.equal(fill.style.backgroundColor, "#f7f4e8");
    set("AMMO_VISUAL_COLOR", 0);
    clock.advance(400);
    assert.equal(fill.style.backgroundColor, undefined);
    assert.equal(fill.style.width, "100%");
    current.text = "3";
    clock.advance(200);
    assert.equal(fill.style.width, "38%");
    assert.equal(clock.errors.length, 0);
});

test("the mirrored layout stays idle with Flat Bar selected and re-arms when the mirror leaves", () => {
    const { clock, data, current, mirror, retired, refresh, ticks, set } = fixture({ mirrored: true });
    set("AMMO_VISUAL_STYLE", 1);
    assert.ok(mirror.BHasClass("qol-ammo-visual-enabled"));
    assert.equal(data.FindChild("QOLAmmoFlatBar"), null);
    clock.advance(4000);
    assert.equal(ticks(), 0, "the native rings need no visual updates without a custom color");

    mirror.SetParent(retired);
    refresh();
    const fill = data.FindChild("QOLAmmoFlatBar").FindChild("QOLAmmoFlatBarFill");
    current.text = "4";
    clock.advance(200);
    assert.equal(fill.style.width, "50%");
    assert.ok(ticks() > 0);
    assert.equal(clock.errors.length, 0);
});

test("the mirrored layout stops visual updates when the temporary color hold expires", () => {
    const { clock, ring, ticks, set } = fixture({ mirrored: true });
    set("AMMO_VISUAL_STYLE", 1);
    set("AMMO_VISUAL_COLOR", 1);
    ring.AddClass("low_clip");
    clock.advance(200);
    assert.equal(ring.style.borderColor, undefined);
    ring.RemoveClass("low_clip");
    clock.advance(200);
    assert.equal(ring.style.borderColor, "#f7f4e8");

    set("AMMO_VISUAL_COLOR", 0);
    clock.advance(200);
    assert.equal(ring.style.borderColor, "#f7f4e8");
    clock.advance(200);
    assert.equal(ring.style.borderColor, undefined);
    const expired = ticks();
    clock.advance(4000);
    assert.equal(ticks(), expired, "only the custom color required callbacks on this layout");
    assert.equal(clock.errors.length, 0);
});
