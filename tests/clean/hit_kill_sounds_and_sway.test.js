"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { crosshair } = require("../native_hud_fixture.js");

function mountHitAndKillSources($, root) {
    const xhair = crosshair($, root);
    const core = root.FindChildrenWithClassTraverse("HudCore")[0];
    const gun = $.CreatePanel("Citadel_AbilityHUDElement_Gun", xhair, "gun");
    const gunData = $.CreatePanel("Panel", gun, "gun_data");
    const hitMarkers = $.CreatePanel("Panel", gunData, "hit_markers");
    const dmgImpact = $.CreatePanel("Panel", core, "damage_impact");
    const dmgInfo = $.CreatePanel("Panel", dmgImpact, "damageImpactInfo");
    return { gun, gunData, hitMarkers, dmgInfo };
}

test("hitsounds and killsounds perform zero GetParent calls on steady ticks and guard bad type indices", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { gun, gunData, hitMarkers, dmgInfo } = mountHitAndKillSources($, root);
    const played = [];
    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, arg) => {
        if (ev === "PlaySoundEffect") played.push(arg);
        return origDispatch(ev, arg);
    };

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_HITSOUND: 1, HITSOUND_TYPE: 0, HITSOUND_VOLUME: 25,
        ENABLE_KILLSOUND: 1, KILLSOUND_TYPE: 1, KILLSOUND_VOLUME: 40
    });
    QOL.core.FeatureRegistry.enable("ql_hit_kill_sounds");

    let parentReads = 0;
    for (const p of [hitMarkers, gunData, gun]) {
        const orig = p.GetParent.bind(p);
        p.GetParent = () => { parentReads++; return orig(); };
    }

    // Idle ticks do zero GetParent calls.
    clock.advance(1000);
    assert.equal(parentReads, 0);
    assert.deepEqual(played, []);

    // Hit triggers hitsound without GetParent.
    gun.AddClass("show_hit_marker");
    clock.advance(60);
    gun.RemoveClass("show_hit_marker");
    clock.advance(60);
    assert.deepEqual(played, ["QOL.Hitsound.Quake3_V25"]);
    assert.equal(parentReads, 0);

    // Kill popup with assist must not trigger killsound; pure kill triggers after 2 polls.
    const assist = $.CreatePanel("Panel", dmgInfo, "");
    assist.AddClass("damageImpactInstance");
    assist.AddClass("killed");
    assist.AddClass("assist");
    clock.advance(150);
    assert.deepEqual(played, ["QOL.Hitsound.Quake3_V25"]);

    const kill = $.CreatePanel("Panel", dmgInfo, "");
    kill.AddClass("damageImpactInstance");
    kill.AddClass("killed");
    clock.advance(150);
    assert.deepEqual(played, ["QOL.Hitsound.Quake3_V25", "QOL.Killsound.CoD_V40"]);

    // Invalid option index must not throw.
    QOL.core.ConfigStore.set("ql_hit_kill_sounds", "HITSOUND_TYPE", 999);
    clock.advance(100);
    assert.deepEqual(clock.errors, []);

    QOL.core.FeatureRegistry.disable("ql_hit_kill_sounds");
});

test("hit marker stays 0 Hz without sway, and sway runs 60 Hz only during active motion with zero GetParent", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { gun, gunData, hitMarkers } = mountHitAndKillSources($, root);

    QOL.state.perfEnabled = true;
    const ticks = () => QOL.state.perfStats["mf.ql_hit_marker"]?.count ?? 0;

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_CUSTOM_HITMARKER: 1,
        ENABLE_CUSTOM_HITMARKER_SWAY: 0,
        CUSTOM_HITMARKER_SWAY_DURATION: 0.6,
        CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION: 0
    });
    QOL.core.FeatureRegistry.enable("ql_hit_marker");
    const t0 = ticks();
    clock.advance(1000);
    assert.equal(ticks() - t0, 0, "hit marker must stay at 0 Hz when sway is off");

    // Enable sway: starts in 20 Hz idle watch (0.05s), zero GetParent on ticks.
    QOL.core.ConfigStore.set("ql_hit_marker", "ENABLE_CUSTOM_HITMARKER_SWAY", 1);

    let parentReads = 0;
    for (const p of [hitMarkers, gunData, gun]) {
        const orig = p.GetParent.bind(p);
        p.GetParent = () => { parentReads++; return orig(); };
    }
    const tIdleStart = ticks();
    clock.advance(500);
    const idleTicks = ticks() - tIdleStart;
    assert.ok(idleTicks >= 9 && idleTicks <= 12, `expected ~20 Hz idle watch (got ${idleTicks} ticks in 500ms)`);
    assert.equal(parentReads, 0);

    // Trigger a hit: switches to 60 Hz (0.016s) and stays smooth past 500ms without resetting to rest!
    gun.AddClass("show_hit_marker");
    const tAnimStart = ticks();
    clock.advance(60);
    gun.RemoveClass("show_hit_marker");
    const group = hitMarkers.FindChild("QOLHitMarkerNormal");
    clock.advance(460); // 520ms into 600ms sway: still actively swaying, NOT reset at 500ms
    const animTicks = ticks() - tAnimStart;
    assert.ok(animTicks >= 25, `expected ~60 Hz during active sway (got ${animTicks} ticks in 520ms)`);
    assert.notEqual(group.style.transform, "none");

    // After duration completes: returns to rest pose and drops back to 20 Hz idle!
    clock.advance(200);
    assert.equal(group.style.transform, "none");
    const tPostStart = ticks();
    clock.advance(500);
    const postTicks = ticks() - tPostStart;
    assert.ok(postTicks >= 9 && postTicks <= 12, `expected drop back to ~20 Hz after sway (got ${postTicks} ticks in 500ms)`);
    assert.equal(parentReads, 0);

    QOL.core.FeatureRegistry.disable("ql_hit_marker");
    assert.deepEqual(clock.errors, []);
});
