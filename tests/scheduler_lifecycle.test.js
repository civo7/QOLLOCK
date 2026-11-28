"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const sim = require("../scripts/simulator/index.js");

test("scheduler lets features clean up when the HUD enters Hideout", () => {
    const hud = sim.createHud({ inHideout: false });
    hud.assertLoaded();
    const g = hud.sandbox.global;
    g.QOL.core.App.shutdown();
    const core = g.$.CreatePanel("Panel", hud.root, "");
    core.AddClass("HudCore");
    g.$.CreatePanel("Panel", core, "gameplay_hud");
    g.QOL.core.ConfigAdapter.loadFromFlat({ ...g.QOL.buildDefaultConfig(), ENABLE_ZIP_BOOST: 1 });
    const zip = g.QOL.core.FeatureRegistry.getManifest("ql_zipboost").create({
        id: "ql_zipboost",
        events: g.QOL.core.EventBus,
        config: { view: () => g.QOL.core.ConfigStore.view("ql_zipboost") }
    });
    zip.onEnable();
    hud.clock.advance(100);
    const overlay = hud.root.FindChildTraverse("QOLZipBoostOverlay");
    assert.ok(overlay);
    assert.equal(overlay.BHasClass("qol-hidden"), false);

    hud.root.AddClass("InHideout");
    g.QOL.core.EventBus.emit("engine:game_state_changed");
    hud.clock.advance(2000);
    assert.equal(overlay.BHasClass("qol-hidden"), true,
        "Hideout must hide owned gameplay overlays");

    hud.root.RemoveClass("InHideout");
    hud.clock.advance(500);
    assert.equal(overlay.BHasClass("qol-hidden"), false);
    zip.onDisable();
});

test("scheduler stops callbacks when their owning panel is destroyed", () => {
    const hud = sim.createHud({ inHideout: false });
    hud.assertLoaded();
    const scheduler = hud.sandbox.global.QOL.core.Scheduler;
    let calls = 0;
    scheduler.createPollLoop(() => { calls++; }, 0.2, "destroyed_owner");
    hud.clock.advance(100);
    assert.equal(calls, 1);
    hud.root.DeleteAsync(0);
    hud.clock.advance(0);
    hud.clock.advance(1000);
    assert.equal(calls, 1, "No callback may access a destroyed owner");
});
