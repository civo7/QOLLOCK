"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness");
const nativeGun = require("../helpers/native_gun");

function featureHud(feature, enableKey) {
    const { sandbox, root, clock, doc } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.App.shutdown();
    const gun = nativeGun($, root);
    const retired = $.CreatePanel("Panel", root, "RetiredNativeUi");
    const config = { ...QOL.buildDefaultConfig(), [enableKey]: 1 };
    const instance = QOL.core.FeatureRegistry.getManifest(feature).create({
        id: feature, events: QOL.core.EventBus, config: { view: () => config }
    });
    return { $, QOL, root, clock, doc, gun, retired, instance };
}

function reticle($, gun) {
    return $.CreatePanel("Panel", gun, "reticle_status");
}

function radial($, parent) {
    const panel = $.CreatePanel("CircularProgressBar", parent, "attack_delayed_progress_bar");
    panel.AddClass("has_active_reload");
    panel.style.clip = "radial(50% 50%, 240deg, 0deg)";
    return panel;
}

function driveReload(clock, bar, samples = 15) {
    for (let step = 0; step < samples; step++) {
        bar.style.clip = "radial(50% 50%, " + (240 - step * 3) + "deg, 0deg)";
        clock.advance(60);
    }
}

const reloadLabel = panel => panel.FindChild("QOLReloadCooldownText");

test("reload samples the radial at high frequency without walking the gun path on every frame", () => {
    const { $, QOL, root, clock, gun, retired, instance } = featureHud("ql_reload_cooldown", "ENABLE_RELOAD_COOLDOWN");
    const old = reticle($, gun);
    const bar = radial($, old);
    instance.onEnable();
    const parent = gun.GetParent.bind(gun);
    let checks = 0;
    gun.GetParent = () => { checks++; return parent(); };
    driveReload(clock, bar, 14);
    assert.ok(reloadLabel(old)?.text);
    assert.ok(checks <= 2, "the native gun should outlive the 50 ms samples");

    parent().SetParent(retired);
    const current = reticle($, nativeGun($, root));
    const replacement = radial($, current);
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(1);
    assert.equal(reloadLabel(old), null);
    assert.ok(reloadLabel(current));
    driveReload(clock, replacement);
    assert.ok(reloadLabel(current).text);
    instance.onDisable();
    assert.deepEqual(clock.errors, []);
});

test("reload countdown activates when attack_delayed/reloading classes live on the native #gun host", () => {
    const { $, clock, gun, instance } = featureHud("ql_reload_cooldown", "ENABLE_RELOAD_COOLDOWN");
    const gunHost = gun.GetParent();
    const current = reticle($, gun);
    const bar = $.CreatePanel("CircularProgressBar", current, "attack_delayed_progress_bar");
    bar.style.clip = "radial(50% 50%, 240deg, 0deg)";
    gunHost.AddClass("attack_delayed");
    gunHost.AddClass("reloading");
    instance.onEnable();
    driveReload(clock, bar);
    assert.ok(reloadLabel(current)?.text, "countdown must render when reload classes are set on #gun");
    gunHost.RemoveClass("attack_delayed");
    gunHost.RemoveClass("reloading");
    clock.advance(60);
    assert.equal(reloadLabel(current).text, "");
    instance.onDisable();
    assert.deepEqual(clock.errors, []);
});

test("reload countdown switches when the old live reticle leaves the current gun on game-state change", () => {
    const { $, QOL, clock, doc, gun, retired, instance } = featureHud("ql_reload_cooldown", "ENABLE_RELOAD_COOLDOWN");
    const old = reticle($, gun);
    const oldBar = radial($, old);
    instance.onEnable();
    driveReload(clock, oldBar);
    assert.ok(reloadLabel(old)?.text);
    old.SetParent(retired);
    const current = reticle($, gun);
    QOL.core.EventBus.emit("engine:game_state_changed");
    driveReload(clock, radial($, current));
    assert.equal(old.IsValid(), true);
    assert.equal(reloadLabel(old), null);
    assert.ok(reloadLabel(current)?.text);
    instance.onDisable();
    clock.advance(1);
    assert.equal(reloadLabel(current), null);
    assert.deepEqual(clock.errors, []);
    assert.deepEqual(doc.eventErrors, []);
});

test("reload countdown drops the previous estimate when the radial child is replaced on game-state change", () => {
    const { $, QOL, clock, gun, retired, instance } = featureHud("ql_reload_cooldown", "ENABLE_RELOAD_COOLDOWN");
    const current = reticle($, gun);
    const oldBar = radial($, current);
    instance.onEnable();
    driveReload(clock, oldBar);
    const before = reloadLabel(current);
    assert.ok(before.text);
    oldBar.SetParent(retired);
    const replacement = radial($, current);
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(60);
    assert.equal(oldBar.IsValid(), true);
    assert.equal(before.text, "", "a new radial must establish its own slope first");
    driveReload(clock, replacement);
    assert.ok(before.text);
    before.DeleteAsync(0);
    driveReload(clock, replacement, 6);
    assert.equal(before.IsValid(), false, "a destroyed owned label is recreated under the current reticle");
    assert.ok(reloadLabel(current)?.text);
    instance.onDisable();
    clock.advance(1);
    assert.deepEqual(clock.errors, []);
});

test("the clipped reload-circle exception follows the radial in the current reticle", () => {
    const { $, QOL, root, gun, retired } = featureHud("ql_reload_cooldown", "ENABLE_RELOAD_COOLDOWN");
    const old = reticle($, gun);
    const active = $.CreatePanel("CircularProgressBar", old, "active_reload_progress_bar");
    active.AddClass("has_active_reload");
    active.AddClass("attack_delayed");
    active.AddClass("reloading");
    const update = () => QOL.core.hud.updateReloadCircleExceptionState(root, { ENABLE_HIDE_RELOAD_CIRCLE: 1 });
    update();
    assert.equal(root.BHasClass("hide_reload_circle_exception_active"), true);
    old.SetParent(retired);
    reticle($, gun);
    update();
    assert.equal(active.IsValid(), true);
    assert.equal(root.BHasClass("hide_reload_circle_exception_active"), false);
});

test("custom hit markers leave a still-live retired host on game-state change and stop polling once mounted", () => {
    const { $, QOL, clock, doc, gun, retired, instance } = featureHud("ql_hit_marker", "ENABLE_CUSTOM_HITMARKER");
    const old = $.CreatePanel("Panel", gun, "hit_markers");
    instance.onEnable();
    assert.equal(old.FindChild("QOLHitMarkerNormal")?.GetChildCount(), 4);
    assert.equal(QOL.core.Scheduler.getActiveLoopCount?.() ?? 0, 0);
    old.SetParent(retired);
    const current = $.CreatePanel("Panel", gun, "hit_markers");
    QOL.core.EventBus.emit("engine:game_state_changed");
    clock.advance(1);
    assert.equal(old.IsValid(), true);
    assert.equal(old.BHasClass("qol-custom-hitmarker"), false);
    assert.equal(old.FindChild("QOLHitMarkerNormal"), null);
    assert.equal(current.BHasClass("qol-custom-hitmarker"), true);
    assert.equal(current.FindChild("QOLHitMarkerNormal")?.GetChildCount(), 4);
    instance.onDisable();
    clock.advance(1200);
    assert.equal(current.FindChild("QOLHitMarkerNormal"), null);
    assert.deepEqual(clock.errors, []);
    assert.deepEqual(doc.eventErrors, []);
});

for (const trigger of ["native game-state", "watchdog", "explicit boot", "queued bridge"]) {
    test("App follows a replacement Hud under a retained CitadelHudRoot: " + trigger, () => {
        const { sandbox, root, clock, doc, scripts, assertLoaded } = bootHud({ boot: false });
        const $ = sandbox.global.$;
        root.id = "CitadelHudRoot";
        root.paneltype = "Panel";
        const old = $.CreatePanel("Panel", root, "Hud");
        for (const entry of scripts.scripts) sandbox.load(entry.absPath);
        assertLoaded();
        const { QOL } = sandbox.global;
        const app = QOL.core.App;
        assert.equal(app.getHud() === old, true);
        const configKey = "Deadlock_Mod_Settings_v1";
        const configure = (hud, revision, value) => {
            hud.SetAttributeString(configKey, JSON.stringify({ schema: QOL.schemaSemver, data: { ...QOL.buildDefaultConfig(), ENABLE_DAMAGE_FOUNTAIN: value } }));
            hud.SetAttributeString("QOL_USER_EDIT_REV", String(revision));
        };
        configure(old, 2, 1);
        sandbox.dispatch("CitadelGameStateChanged");
        clock.advance(1);
        assert.equal(old.BHasClass("damage_fountain_active"), true);
        if (trigger === "queued bridge") {
            $.DispatchEvent("ClientUI_FireOutput", "QOLLOCK:HUD:diagnostic");
        }
        old.SetParent($.CreatePanel("Panel", root, "Retired"));
        const current = $.CreatePanel("Panel", root, "Hud");
        configure(current, 3, 1);
        const archived = old.GetAttributeString(configKey, "");
        const oldDiag = old.GetAttributeString("QOL_Diag", "");
        if (trigger === "native game-state") {
            sandbox.dispatch("CitadelGameStateChanged");
            clock.advance(1);
        } else if (trigger === "explicit boot") {
            app.boot();
        } else if (trigger === "queued bridge") {
            clock.advance(1);
            assert.ok(current.GetAttributeString("QOL_Diag", ""));
            assert.equal(old.GetAttributeString("QOL_Diag", ""), oldDiag);
        } else {
            clock.advance(5100);
        }
        assert.equal(app.isBooted(), true);
        assert.equal(app.getHud() === current, true);
        assert.equal(current.BHasClass("damage_fountain_active"), true);
        assert.equal(old.BHasClass("damage_fountain_active"), false);
        assert.equal(old.GetAttributeString(configKey, ""), archived, "do not publish settings back to the moved Hud");
        assert.deepEqual(clock.errors, []);
        assert.deepEqual(doc.eventErrors, []);
    });
}
