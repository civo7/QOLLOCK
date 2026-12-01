"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { crosshair } = require("./native_hud_fixture");
const { createHud } = require("../scripts/simulator");
function setup(patch = {}) {
    const env = createHud({ inHideout: false }); env.assertLoaded(); const { $, QOL: Q } = env.sandbox.global;
    Q.core.App.shutdown();
    Q.core.ConfigAdapter.loadFromFlat({ ...env.sandbox.evalJson("QOL.buildDefaultConfig()"), ...patch });
    const add = (parent, id, type = "Panel", className = "") => {
        const panel = $.CreatePanel(type, parent, id); if (className) panel.AddClass(className); return panel;
    };
    function tree(root = env.doc.root) {
        const core = add(root, "", "Panel", "HudCore"), gameplay = add(core, "gameplay_hud");
        const health = add(gameplay, "health_and_abilities_container"), content = add(health, "HealthBarContent");
        const total = add(content, "HealthRegenAndTotal"), bars = add(content, "hud_health_bars");
        const shop = add(core, "CitadelHudHeroShop"), alert = add(add(add(shop, "Shop"), "NavPanel"), "InCombatAlert");
        return { core, gameplay, health, content, total, bars, shop, alert };
    }
    return { ...env, $, Q, add, tree, refresh: () => Q.core.hud.refreshRootClasses(env.doc.root) };
}

test("combat evidence reads the global native signal without a shop and follows a living listener replacement", () => {
    const env = setup({ ENABLE_COMBAT_INDICATOR: 1 }), native = env.tree();
    const listener = env.add(native.core, "QOLCombatStateListener", "GlobalClassListener");
    listener.AddClass("gInCombat");
    assert.equal(env.Q.core.hud.isCombatSignalActive(env.root), true);
    env.Q.core.FeatureRegistry.enable("ql_combat_indicator");
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    listener.SetParent(env.add(null, "RetiredListener"));
    const next = env.add(native.core, "QOLCombatStateListener", "GlobalClassListener");
    assert.equal(env.Q.core.hud.isCombatSignalActive(env.root), false);
    env.clock.advance(3500);
    assert.equal(env.root.BHasClass("combat_indicator_active"), false);
    next.AddClass("gInCombat"); env.clock.advance(300);
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator");
    env.Q.core.FeatureRegistry.enable("ql_combat_indicator");
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator");
    assert.deepEqual(env.clock.errors, []);
});

test("combat evidence prefers the current living native shop and retries a late verified alert", () => {
    const env = setup(), native = env.tree(); native.alert.AddClass("Visible");
    assert.equal(env.Q.core.hud.isCombatSignalActive(env.root), true);
    native.shop.SetParent(env.add(null, "RetiredShop"));
    const shop = env.add(native.core, "CitadelHudHeroShop"), nav = env.add(env.add(shop, "Shop"), "NavPanel");
    assert.equal(env.Q.core.hud.isCombatSignalActive(env.root), false);
    const alert = env.add(nav, "InCombatAlert"); alert.AddClass("Visible");
    assert.equal(env.Q.core.hud.isCombatSignalActive(env.root), true); assert.equal(native.alert.IsValid(), true);
    assert.equal(env.Q.getCachedPanel("combatStatusAlertPanel"), null); assert.deepEqual(env.clock.errors, []);
});

test("a live HUD combat signal avoids observing auxiliary combat owners", () => {
    const env = setup({ ENABLE_COMBAT_INDICATOR: 1 }), native = env.tree();
    let lookups = 0;
    const find = native.core.FindChild;
    native.core.FindChild = function (id) { lookups++; return find.call(this, id); };
    env.root.AddClass("gInCombat");
    env.Q.core.FeatureRegistry.enable("ql_combat_indicator");
    env.clock.advance(600);
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    assert.equal(lookups, 0);
    env.root.RemoveClass("gInCombat"); env.clock.advance(3500);
    assert.ok(lookups > 0, "losing the global signal rechecks the verified auxiliary owners");
    assert.equal(env.root.BHasClass("combat_indicator_active"), false);
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator");
    assert.deepEqual(env.clock.errors, []);
});

test("combat follows the native announcements and shop classes without a visible alert", () => {
    const env = setup({ ENABLE_COMBAT_INDICATOR: 1 }), native = env.tree();
    const announcements = env.add(native.gameplay, "CitadelHudGameAnnouncements", "CitadelHudGameAnnouncements");
    announcements.AddClass("gInCombat");
    env.Q.core.FeatureRegistry.enable("ql_combat_indicator");
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    announcements.RemoveClass("gInCombat");
    native.shop.AddClass("inCombat"); env.clock.advance(3500);
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    native.shop.RemoveClass("inCombat"); env.clock.advance(3500);
    assert.equal(env.root.BHasClass("combat_indicator_active"), false);
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator");
});

test("combat recovery remains on the current Hud while native healthbars are replaced", () => {
    const env = setup({ ENABLE_COMBAT_INDICATOR: 1 }), first = env.tree();
    first.alert.AddClass("Visible"); env.Q.core.FeatureRegistry.enable("ql_combat_indicator");
    assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    first.core.SetParent(env.add(null, "RetiredHudCore")); const next = env.tree();
    env.clock.advance(300); assert.equal(env.root.BHasClass("combat_indicator_active"), true, "same-HUD recovery remains active");
    for (const { gameplay, health, content, total, bars } of [first, next]) {
        for (const panel of [gameplay, health, content, total, bars]) {
            assert.equal(panel.IsValid(), true);
            assert.equal(panel.BHasClass("combat_indicator_enabled"), false);
            assert.equal(panel.BHasClass("combat_indicator_active"), false);
        }
    }
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator");
    assert.equal(env.root.BHasClass("combat_indicator_enabled"), false);
    env.clock.advance(300); assert.equal(env.root.BHasClass("combat_indicator_active"), false);
    assert.equal(env.Q.core.Scheduler.getWorkSnapshot().some(owner => owner.id === "ql_combat_indicator"), false); assert.deepEqual(env.clock.errors, []);
});

test("combat indicator retries partial native class writes and resets recovery for a new live Hud", () => {
    const env = setup({ ENABLE_COMBAT_INDICATOR: 1 }), first = env.tree(); first.alert.AddClass("Visible");
    const set = env.root.SetHasClass.bind(env.root); let reject = true;
    env.root.SetHasClass = (name, value) => { if (name === "combat_indicator_active" && reject) throw Error("modeled class rejection"); set(name, value); };
    env.Q.core.FeatureRegistry.enable("ql_combat_indicator"); assert.equal(env.root.BHasClass("combat_indicator_active"), false);
    reject = false; env.clock.advance(300); assert.equal(env.root.BHasClass("combat_indicator_active"), true);
    const next = env.add(null, "Hud", "CitadelHud"); env.doc.root = next; env.tree(); env.clock.advance(300);
    assert.equal(next.BHasClass("combat_indicator_enabled"), true); assert.equal(next.BHasClass("combat_indicator_active"), false);
    assert.equal(env.root.BHasClass("combat_indicator_enabled"), false);
    env.Q.core.FeatureRegistry.disable("ql_combat_indicator"); assert.deepEqual(env.clock.errors, []);
});

test("core CSS projection retires old living root classes and reapplies unchanged config", () => {
    const env = setup({ ENABLE_CENTER_ESC: 1 }); env.Q.core.FeatureRegistry.enable("ql_ui_controls"); env.refresh();
    assert.equal(env.root.BHasClass("center_esc_active"), true); env.root.AddClass("NativeUnrelated");
    env.doc.root = env.add(null, "Hud", "CitadelHud"); env.refresh();
    assert.equal(env.doc.root.BHasClass("center_esc_active"), true); assert.equal(env.root.BHasClass("center_esc_active"), false);
    assert.equal(env.root.BHasClass("NativeUnrelated"), true);
    for (const key of ["rootClassCache", "abilitiesClassCache", "coreRootStaticSig", "combatStatus", "legacyCooldownsUiFlagValue"]) assert.equal(Object.hasOwn(env.Q.state, key), false);
    assert.deepEqual(env.clock.errors, []);
});

test("core retries ability classes after a partial write at an unchanged root signature", () => {
    const env = setup({ ENABLE_CLEAN_STACKS: 1 }); env.Q.core.FeatureRegistry.enable("ql_ability_icons");
    const native = env.tree(), abilities = env.add(native.core, "AbilitiesContainer");
    const set = abilities.SetHasClass.bind(abilities); let reject = true;
    abilities.SetHasClass = (name, value) => { if (name === "clean_stacks_active" && reject) throw Error("modeled class rejection"); set(name, value); };
    assert.throws(env.refresh, /modeled class rejection/); reject = false; env.refresh(); assert.equal(abilities.BHasClass("clean_stacks_active"), true);
    abilities.SetParent(env.add(null, "RetiredAbilities")); const next = env.add(native.core, "AbilitiesContainer"); env.refresh();
    assert.equal(abilities.BHasClass("clean_stacks_active"), false); assert.equal(next.BHasClass("clean_stacks_active"), true); assert.deepEqual(env.clock.errors, []);
});

test("reload exception and HUD mode observations reject a retired living source", () => {
    const env = setup({ ENABLE_HIDE_RELOAD_CIRCLE: 1 });
    env.root.AddClass("attack_delayed"); env.root.AddClass("reloading");
    const cross = crosshair(env.sandbox.global.$, env.root);
    const reticle = env.add(env.add(env.add(cross, "gun"), "gun_data"), "reticle_status");
    const progress = env.add(reticle, "active_reload_progress_bar"); progress.AddClass("has_active_reload"); env.refresh();
    assert.equal(env.root.BHasClass("hide_reload_circle_exception_active"), true);
    progress.SetParent(env.add(null, "RetiredProgress")); env.add(reticle, "active_reload_progress_bar"); env.refresh();
    assert.equal(env.root.BHasClass("hide_reload_circle_exception_active"), false); assert.equal(progress.BHasClass("has_active_reload"), true);
    env.root.AddClass("InHideout"); env.root.AddClass("gamemode_streetbrawl");
    assert.equal(env.Q.core.hud.isInHideout(env.root), true); assert.equal(env.Q.core.hud.isStreetBrawl(), true);
    env.doc.root = env.add(null, "Hud", "CitadelHud");
    assert.equal(env.Q.core.hud.isInHideout(env.doc.root), false); assert.equal(env.Q.core.hud.isStreetBrawl(), false); assert.deepEqual(env.clock.errors, []);
});

test("Street Brawl evidence stays in its native owners and follows late or living replacements", () => {
    const env = setup(), native = env.tree();
    const decoy = env.add(env.root, "StretBrawlContainer"); decoy.visible = true;
    const traverse = env.root.FindChildTraverse;
    let globalSearches = 0;
    env.root.FindChildTraverse = function (id) {
        if (["StretBrawlContainer", "gameplay_hud", "TopBar"].includes(id)) globalSearches++;
        return traverse.call(this, id);
    };
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), false, "an unrelated subtree is not native mode evidence");
    const top = env.add(native.core, "TopBar");
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), false);
    const street = env.add(top, "StretBrawlContainer"); street.visible = true;
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), true, "late current native evidence is read immediately");
    top.SetParent(env.add(null, "RetiredTopBar"));
    const current = env.add(native.core, "TopBar");
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), false, "the old live source cannot supply current mode");
    current.AddClass("gamemode_streetbrawl");
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), true);
    current.RemoveClass("gamemode_streetbrawl"); native.gameplay.AddClass("gamemode_streetbrawl");
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), true);
    native.gameplay.RemoveClass("gamemode_streetbrawl");
    assert.equal(env.Q.core.hud.isStreetBrawl(env.root), false);
    assert.equal(globalSearches, 0, "mode reads must never traverse the whole HUD");
    assert.deepEqual(env.clock.errors, []);
});

for (const rejection of ["false", "silent"]) {
    test(`core retries rejected root and ability class writes (${rejection}) at an unchanged config`, () => {
        const env = setup({ ENABLE_CENTER_ESC: 1, ENABLE_CLEAN_STACKS: 1 });
        const native = env.tree(), abilities = env.add(native.core, "AbilitiesContainer");
        for (const id of ["ql_ui_controls", "ql_ability_icons"]) env.Q.core.FeatureRegistry.enable(id);
        // Start from a confirmed released value before requesting both classes.
        env.Q.core.hud.applyRootClasses(env.root, { ...env.Q.core.ConfigAdapter.exportToFlat(), ENABLE_CENTER_ESC: 0, ENABLE_CLEAN_STACKS: 0 }, 1000, false);
        const attempts = { root: 0, abilities: 0 };
        let reject = true;
        for (const [panel, key, name] of [[env.root, "root", "center_esc_active"], [abilities, "abilities", "clean_stacks_active"]]) {
            const set = panel.SetHasClass.bind(panel);
            panel.SetHasClass = (cls, value) => {
                if (cls === name) {
                    attempts[key]++;
                    if (reject) return rejection === "false" ? false : undefined;
                }
                return set(cls, value);
            };
        }
        env.refresh();
        assert.equal(env.root.BHasClass("center_esc_active"), false);
        assert.equal(abilities.BHasClass("clean_stacks_active"), false);
        reject = false; env.refresh();
        assert.equal(env.root.BHasClass("center_esc_active"), true);
        assert.equal(abilities.BHasClass("clean_stacks_active"), true);
        assert.deepEqual(attempts, { root: 2, abilities: 2 });
        env.refresh(); env.clock.advance(500); env.refresh();
        assert.deepEqual(attempts, { root: 2, abilities: 2 }, "accepted class writes remain cached during retry and stable refresh");
        assert.deepEqual(env.clock.errors, []);
    });
}
