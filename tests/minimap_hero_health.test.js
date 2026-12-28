"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const { hudCore, minimapHost, topbarHealthSlot } = require("./native_hud_fixture");

const FEATURE_ID = "ql_minimap_hero_health";
const RING_ID = "QOLMinimapHeroHealthRing";

function setup(style = 1) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    const defaults = env.sandbox.evalJson("QOL.buildDefaultConfig()");
    Q.core.ConfigAdapter.loadFromFlat({ ...defaults, ENABLE_MINIMAP_HERO_HEALTH: 1, MINIMAP_HERO_HEALTH_STYLE: style });
    const feature = Q.core.FeatureRegistry.getManifest(FEATURE_ID).create({ events: Q.core.EventBus,
        id: FEATURE_ID, config: { view: () => Q.core.ConfigStore.view(FEATURE_ID) }
    });
    return { ...env, Q, $, feature };
}

function child($, parent, id, type = "Panel") {
    return parent.FindChild(id) || $.CreatePanel(type, parent, id);
}

function renderer(env) {
    const host = minimapHost(env.$, env.root);
    return child(env.$, child(env.$, child(env.$, host, "minimap_container"), "HudMinimapContainer"), "hud_minimap", "HudMinimap");
}

// December 7 GameBanana 725445 source: HeroContents carries the entity index.
function card(env, { entity, percent = 60, kind = "enemy", local = false } = {}) {
    const top = child(env.$, hudCore(env.$, env.root), "TopBar", "CitadelHudTopBar");
    const slot = topbarHealthSlot(env.$, top, kind, `rect( ${100 - percent}.0%, 100.0%, 100.0%, 0.0%)`);
    slot.slot.AddClass("HealthVisible");
    if (local) slot.slot.AddClass("LocalPlayer");
    const hero = slot.slot.FindChild("PlayerDetailsContainer").FindChild("HeroContents");
    if (entity !== undefined) hero.SetAttributeInt("PingableEntity", entity);
    return slot;
}

// December 6 manifest probe marker shape; HoverPanel carries the same entity index.
function marker(env, { entity, side = "enemy", local = false } = {}) {
    const panel = env.$.CreatePanel("Panel", renderer(env), "");
    for (const name of ["active", "player", "map_button", side === "enemy" ? "team1" : "team2", side]) panel.AddClass(name);
    if (local) panel.AddClass("localplayer");
    const hover = env.$.CreatePanel("Panel", panel, "HoverPanel");
    if (entity !== undefined) hover.SetAttributeInt("PingableEntity", entity);
    env.$.CreatePanel("Image", panel, "MainImage");
    env.$.CreatePanel("Panel", panel, "BackgroundImage");
    return panel;
}

const ringOf = panel => panel.FindChild(RING_ID);

function assertRing(panel, degrees, band) {
    const ring = ringOf(panel);
    assert.ok(ring, "ring exists");
    assert.equal(ring.visible, true);
    assert.equal(ring.style.clip, `radial(50% 50%, 0deg, ${degrees}deg)`);
    for (const name of ["QOLHealthHigh", "QOLHealthMid", "QOLHealthLow"]) assert.equal(ring.BHasClass(name), name === band, name);
}

test("rings pair by PingableEntity regardless of order and band by health", () => {
    const env = setup();
    const first = card(env, { entity: 11, percent: 62 });
    card(env, { entity: 22, percent: 40 });
    const second = marker(env, { entity: 22 }), firstMarker = marker(env, { entity: 11 });
    env.feature.onEnable();
    assertRing(firstMarker, "216.0", "QOLHealthHigh");
    assertRing(second, "144.0", "QOLHealthMid");
    first.fill.style.clip = "rect(79%, 100%, 100%, 0%)";
    env.clock.advance(600);
    assertRing(firstMarker, "72.0", "QOLHealthLow");
    const report = env.Q.core.FeatureRegistry.getManifest(FEATURE_ID).test();
    assert.equal(report.assertions.find(entry => entry.name === "Pairing").message, "cards=2 (entity 2) markers=2 (entity 2) paired=2");
    env.feature.onDisable();
    env.clock.advance(1000);
    assert.equal(ringOf(firstMarker), null, "disable removes owned rings");
    assert.equal(ringOf(second), null);
    assert.deepEqual(env.clock.errors, []);
});

test("hidden, dead, local, missing and duplicate entities get no visible ring", () => {
    const env = setup();
    const visible = card(env, { entity: 5, percent: 50 });
    card(env, { entity: 7, percent: 50 }); card(env, { entity: 7, percent: 30 });
    card(env, { percent: 50 });
    const target = marker(env, { entity: 5 });
    const duplicate = marker(env, { entity: 7 });
    const unknown = marker(env);
    const self = marker(env, { side: "friend", local: true });
    env.feature.onEnable();
    assertRing(target, "180.0", "QOLHealthHigh");
    for (const panel of [duplicate, unknown, self]) assert.equal(ringOf(panel), null);
    visible.slot.RemoveClass("HealthVisible");
    env.clock.advance(600);
    assert.equal(ringOf(target).visible, false, "stale enemy fills are not shown while the native bar is hidden");
    visible.slot.AddClass("HealthVisible");
    target.AddClass("PlayerDead");
    env.clock.advance(600);
    assert.equal(ringOf(target).visible, false);
    target.RemoveClass("PlayerDead");
    env.clock.advance(600);
    assertRing(target, "180.0", "QOLHealthHigh");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("a replaced native marker gets a fresh ring", () => {
    const env = setup();
    card(env, { entity: 3, percent: 80 });
    const first = marker(env, { entity: 3 });
    env.feature.onEnable();
    assertRing(first, "288.0", "QOLHealthHigh");
    first.DeleteAsync(0);
    const second = marker(env, { entity: 3 });
    env.clock.advance(600);
    assertRing(second, "288.0", "QOLHealthHigh");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("late sources bind, reused markers lose stale health and disabled hooks stay idle", () => {
    const env = setup();
    env.feature.onEnable();
    card(env, { entity: 13, percent: 75 });
    const target = marker(env, { entity: 13 });
    env.clock.advance(600);
    assertRing(target, "270.0", "QOLHealthHigh");
    target.FindChild("HoverPanel").SetAttributeInt("PingableEntity", 21);
    env.clock.advance(600);
    assert.equal(ringOf(target), null);
    env.feature.onDisable();
    card(env, { entity: 21, percent: 20 });
    env.feature.onSettingsChanged();
    assert.equal(ringOf(target), null);
    env.feature.onEnable();
    assertRing(target, "72.0", "QOLHealthLow");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

const BAR_ID = "QOLMinimapHeroHealthBar";
const HOST_CLASS = "QOLMinimapHeroHealthHost";

function assertBar(panel, width, band) {
    const bar = panel.FindChild(BAR_ID);
    assert.ok(bar, "bar exists");
    assert.equal(bar.visible, true);
    assert.equal(bar.FindChild("QOLMinimapHeroHealthBarTrack").FindChild("QOLMinimapHeroHealthBarFill").style.clip, `rect(0%, ${width}, 100%, 0%)`);
    for (const name of ["QOLHealthHigh", "QOLHealthMid", "QOLHealthLow"]) assert.equal(bar.BHasClass(name), name === band, name);
    assert.equal(panel.BHasClass(HOST_CLASS), true, "the marker stays out of the circular clip");
}

test("bars are the default, follow health and release the marker", () => {
    const env = setup(0);
    assert.equal(env.sandbox.evalJson("QOL.buildDefaultConfig()").MINIMAP_HERO_HEALTH_STYLE, 0);
    const source = card(env, { entity: 4, percent: 62 });
    const target = marker(env, { entity: 4 }), unpaired = marker(env, { entity: 9 });
    env.feature.onEnable();
    assertBar(target, "60%");
    const report = env.Q.core.FeatureRegistry.getManifest(FEATURE_ID).test();
    assert.match(report.assertions.find(entry => entry.name === "Drawing").message, /^drawn=1 \| enemy .*bar .*track .*fill /);
    assert.equal(ringOf(target), null);
    assert.equal(unpaired.BHasClass(HOST_CLASS), false);
    source.fill.style.clip = "rect(79%, 100%, 100%, 0%)";
    env.clock.advance(600);
    assertBar(target, "20%");
    source.slot.AddClass("Dead");
    env.clock.advance(600);
    assert.equal(target.FindChild(BAR_ID).visible, false);
    env.feature.onDisable();
    env.clock.advance(1000);
    assert.equal(target.FindChild(BAR_ID), null);
    assert.equal(target.BHasClass(HOST_CLASS), false);
    assert.deepEqual(env.clock.errors, []);
});

test("changing the style swaps the indicator in place", () => {
    const env = setup(0);
    card(env, { entity: 4, percent: 40 });
    const target = marker(env, { entity: 4 });
    const setStyle = value => {
        const config = env.sandbox.evalJson("QOL.buildDefaultConfig()");
        env.Q.core.ConfigAdapter.loadFromFlat({ ...config, ENABLE_MINIMAP_HERO_HEALTH: 1, MINIMAP_HERO_HEALTH_STYLE: value });
        env.feature.onSettingsChanged();
        env.clock.advance(1000);
    };
    env.feature.onEnable();
    assertBar(target, "40%");
    setStyle(1);
    assertRing(target, "144.0", "QOLHealthMid");
    assert.equal(target.FindChild(BAR_ID), null);
    assert.equal(target.BHasClass(HOST_CLASS), true, "rings also extend past the icon");
    setStyle(0);
    assertBar(target, "40%");
    assert.equal(target.FindChild(BAR_ID).BHasClass("QOLHealthColored"), false, "the default bar is plain");
    setStyle(2);
    assertBar(target, "40%", "QOLHealthMid");
    assert.equal(target.FindChild(BAR_ID).BHasClass("QOLHealthColored"), true);
    assert.equal(ringOf(target), null);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("steady health polls without style writes or HUD lookups", () => {
    const env = setup(0);
    const source = card(env, { entity: 4, percent: 60 });
    const target = marker(env, { entity: 4 });
    env.feature.onEnable();
    const fill = target.FindChild(BAR_ID).FindChild("QOLMinimapHeroHealthBarTrack").FindChild("QOLMinimapHeroHealthBarFill");
    let writes = 0, clip = fill.style.clip;
    Object.defineProperty(fill.style, "clip", { configurable: true, get: () => clip, set(value) { writes++; clip = value; } });
    let lookups = 0;
    const context = env.$.GetContextPanel;
    env.$.GetContextPanel = (...args) => { lookups++; return context(...args); };
    env.clock.advance(4000);
    assert.equal(lookups, 0, "native roots are only looked up on a rescan");
    assert.equal(writes, 0);
    source.fill.style.clip = "rect(70%, 100%, 100%, 0%)";
    env.clock.advance(600);
    assert.equal(writes, 1);
    assertBar(target, "30%");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("live reparented or newly local native pairs retire immediately", () => {
    const env = setup(0);
    const source = card(env, { entity: 4, percent: 60 });
    const target = marker(env, { entity: 4 });
    env.feature.onEnable();
    assertBar(target, "60%");
    target.AddClass("localplayer");
    env.clock.advance(600);
    assert.ok(!target.FindChild(BAR_ID), "stale indicator is retired");
    assert.equal(target.BHasClass(HOST_CLASS), false);
    target.RemoveClass("localplayer");
    env.clock.advance(1400);
    assertBar(target, "60%");
    const elsewhere = child(env.$, env.root, "OtherMarkerOwner");
    target.SetParent(elsewhere);
    env.clock.advance(600);
    assert.ok(!target.FindChild(BAR_ID), "stale indicator is retired");
    assert.equal(target.BHasClass(HOST_CLASS), false);
    const replacement = marker(env, { entity: 4 });
    env.clock.advance(1400);
    assertBar(replacement, "60%");
    source.slot.AddClass("LocalPlayer");
    env.clock.advance(600);
    assert.ok(!replacement.FindChild(BAR_ID), "newly local card is retired");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("a replacement native health fill remaps before its old live handle can be read", () => {
    const env = setup(0);
    const source = card(env, { entity: 4, percent: 60 });
    const target = marker(env, { entity: 4 });
    env.feature.onEnable();
    assertBar(target, "60%");
    source.fill.SetParent(child(env.$, env.root, "DetachedHealthFill"));
    const replacement = child(env.$, source.parent, "HealthBar_Fill");
    replacement.style.clip = "rect(80%, 100%, 100%, 0%)";
    env.clock.advance(600);
    assertBar(target, "20%");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("a deleted owned fill is recreated even when live health stays unchanged", () => {
    const env = setup(0);
    card(env, { entity: 4, percent: 60 });
    const target = marker(env, { entity: 4 });
    env.feature.onEnable();
    const previous = target.FindChild(BAR_ID).FindChild("QOLMinimapHeroHealthBarTrack").FindChild("QOLMinimapHeroHealthBarFill");
    previous.DeleteAsync(0);
    env.clock.advance(600);
    assertBar(target, "60%");
    assert.ok(target.FindChild(BAR_ID).FindChild("QOLMinimapHeroHealthBarTrack").FindChild("QOLMinimapHeroHealthBarFill") !== previous);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});


test("a late health fill is retried on the incomplete-roster cadence", () => {
    const env = setup(0);
    card(env, { entity: 4, percent: 60 });
    const late = card(env, { entity: 9, percent: 40 });
    const first = marker(env, { entity: 4 }), second = marker(env, { entity: 9 });
    late.fill.SetParent(child(env.$, env.root, "DetachedLateFill"));
    env.feature.onEnable();
    assertBar(first, "60%");
    assert.ok(!second.FindChild(BAR_ID));
    const replacement = child(env.$, late.parent, "HealthBar_Fill");
    replacement.style.clip = "rect(60%, 100%, 100%, 0%)";
    env.clock.advance(1600);
    assertBar(second, "40%");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});
