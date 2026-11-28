"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const { readStyleSource } = require("./helpers/style_source");

test("stamina drained tint base follows its owning container, including pips without per-child classes", () => {
    const css = readStyleSource("panorama/styles/ability_hud_elements/element_charges.css");
    assert.match(css, /\.ability_element_charges #charges_container\.QOLStaminaTint \.charge_drained\s*\{\s*border:\s*8px solid white;/);
    assert.doesNotMatch(css, /^\s*\.charge_drained\s*\{/m, "native default drained color must remain untouched");
});

function setup(id, overrides = {}) {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    Q.core.ConfigAdapter.loadFromFlat({ ...env.sandbox.evalJson("QOL.buildDefaultConfig()"), ...overrides });
    const cfg = Q.core.ConfigStore.view(id);
    let reads = 0;
    const feature = Q.core.FeatureRegistry.getManifest(id).create({ events: Q.core.EventBus,
        id, config: { view() { reads++; return cfg; } }
    });
    const add = (parent, id, classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id);
        for (const name of classes) panel.AddClass(name);
        return panel;
    };
    const result = { ...env, Q, $, cfg, feature, add, reads: () => reads };
    if (id === "ql_target_shapes") result.sourceRoot = targetScope(result);
    else {
        result.core = add(env.root, "", ["HudCore"]);
        result.sourceRoot = add(result.core, "gameplay_hud");
    }
    return result;
}

function targetScope(env, root = env.doc.root) {
    // Current hud.xml plus October 3 capture and October 26 live target evidence.
    const core = root.Children().find(panel => panel.BHasClass("HudCore")) || env.add(root, "", ["HudCore"]);
    let owner = core;
    for (const id of ["gameplay_hud", "gameplay_hud_alive", "crosshair", "unit_target_container"]) {
        owner = owner.FindChild(id) || env.add(owner, id);
    }
    return owner;
}

function nativeTarget(env, parent = targetScope(env)) {
    const root = env.add(parent, "", ["ability_element_unit_target"], "Citadel_AbilityHUDElement_UnitTarget");
    const instance = env.add(root, "", ["unit_target_instance"]);
    const unscaled = env.add(instance, "unscaled_panel"), hint = env.add(unscaled, "hint_container");
    const scaled = env.add(unscaled, "scaled_panel"), scaledHint = env.add(scaled, "hint_container");
    const shape = env.add(scaled, "", ["target_shape"]);
    return { root, instance, unscaled, hint, scaled, scaledHint, shape };
}

test("red diamond keeps a fixed native canvas so ui-scale changes its extent, including small and kill states", () => {
    const css = readStyleSource("panorama/styles/ability_hud_element_unit_target.css");
    for (const selector of [".red_diamond_active .target_shape", ".red_diamond_active .shiv_can_kill .target_shape",
        ".red_diamond_active .small_unit_target .target_shape"]) {
        const rule = css.slice(css.indexOf("\n" + selector + "\n{"));
        const body = rule.slice(rule.indexOf("{"), rule.indexOf("}"));
        assert.match(body, /width:\s*300px;/, selector);
        assert.match(body, /height:\s*300px;/, selector);
    }
});

test("target geometry discovers only the customized channel and releases it independently", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_SIZE: 200 }), target = nativeTarget(env);
    target.hint.style.uiScale = "73%";
    const enumerate = env.sourceRoot.FindChildrenWithClassTraverse;
    let hintScans = 0;
    env.sourceRoot.FindChildrenWithClassTraverse = name => { if (name === "unit_target_instance") hintScans++; return enumerate.call(env.sourceRoot, name); };
    env.feature.onEnable(); env.clock.advance(1200);
    assert.equal(target.shape.style.uiScale, "200%");
    assert.equal(target.hint.style.uiScale, "73%", "shape sizing must not override native hint geometry");
    assert.equal(hintScans, 0, "unchanged hint settings need no hint-source discovery");
    env.cfg.UNIT_TARGET_SIZE = 150; env.cfg.UNIT_TARGET_HINT_SIZE = 140;
    env.feature.onSettingsChanged();
    assert.equal(target.shape.style.uiScale, undefined);
    assert.equal(target.hint.style.uiScale, "140%");
    env.feature.onDisable(); assert.equal(target.hint.style.uiScale, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("small-number filtering leaves cumulative opacity to its own setting instead of a label poll", () => {
    const env = setup("ql_damage_numbers", { ENABLE_HIDE_SMALL_NUMBERS: 1, DAMAGE_NUMBER_OPACITY: 0.5 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const event = env.add(source, "Total", ["cumulative", "damage_type_gun"]);
    const label = env.add(event, "Value", ["HudIndicatorText"], "Label");
    env.feature.onEnable();
    assert.equal(label.style.opacity, "0.50", "Small Numbers must not erase the independent cumulative number");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

for (const [id, classes, config] of [
    ["ql_target_shapes", ["target_shape"], { UNIT_TARGET_SIZE: 200, UNIT_TARGET_OPACITY: 0.4 }],
    ["ql_damage_numbers", ["HudIndicatorText"], { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.4 }]
]) test(id + " repairs native opacity feedback and finishes rejected cleanup after stop", () => {
    const env = setup(id, config);
    const owner = id === "ql_damage_numbers" ? env.add(env.core, "HudEventIndicatorsPanel") : env.sourceRoot;
    const panel = env.add(owner, "NativeFeedback", classes);
    env.feature.onEnable(); assert.equal(panel.style.opacity, "0.40");
    panel.style.opacity = "0.8"; env.clock.advance(600);
    assert.equal(panel.style.opacity, "0.40");
    const clear = panel.ClearPropertyFromCode.bind(panel);
    let reject = true;
    panel.ClearPropertyFromCode = property => property === "opacity" && reject ? false : clear(property);
    env.feature.onDisable(); assert.equal(panel.style.opacity, "0.40");
    const reads = env.reads(); env.feature.onSettingsChanged();
    assert.equal(env.reads(), reads, "stopped hooks cannot derive or revive presentation");
    reject = false; env.clock.advance(300);
    assert.equal(panel.style.opacity, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("default target and damage controllers preserve native code styles they never owned", () => {
    for (const [id, classes] of [["ql_target_shapes", ["target_shape"]], ["ql_damage_numbers", ["HudIndicatorText"]]]) {
        const env = setup(id);
        const panel = env.add(env.sourceRoot, "DefaultFixture", classes);
        const native = { uiScale: "78%", preTransformScale2d: "0.6, 0.6", opacity: "0.35", fontSize: "41px" };
        Object.assign(panel.style, native);
        const hints = id === "ql_target_shapes" ? nativeTarget(env) : null;
        if (hints) for (const hint of [hints.hint, hints.scaledHint]) Object.assign(hint.style, native);
        env.feature.onEnable(); env.clock.advance(3000); env.feature.onDisable();
        for (const [property, value] of Object.entries(native)) assert.equal(panel.style[property], value, id + "." + property);
        if (hints) for (const hint of [hints.hint, hints.scaledHint]) for (const [property, value] of Object.entries(native)) {
            assert.equal(hint.style[property], value, id + ".hint." + property);
        }
        assert.deepEqual(env.clock.errors, []);
    }
});

test("target settings apply immediately, release removed living owners and restore defaults without overriding native children", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_SIZE: 200, UNIT_TARGET_OPACITY: 0.4, UNIT_TARGET_HINT_SIZE: 125 });
    const shape = env.add(env.sourceRoot, "TargetFixture", ["target_shape"]);
    const hint = nativeTarget(env).hint;
    const child = env.add(shape, "DiamondFixture"); child.style.transform = "rotateZ(45deg)";
    shape.style.x = "13px";
    env.feature.onEnable();
    assert.equal(shape.style.uiScale, "200%"); assert.equal(shape.style.opacity, "0.40"); assert.equal(hint.style.uiScale, "125%");
    shape.RemoveClass("target_shape"); env.clock.advance(1200);
    for (const property of ["uiScale", "preTransformScale2d", "opacity"]) assert.equal(shape.style[property], undefined);
    assert.equal(shape.style.x, "13px"); assert.equal(child.style.transform, "rotateZ(45deg)");
    const replacement = env.add(env.sourceRoot, "NewTargetFixture", ["target_shape"]);
    env.clock.advance(1200); assert.equal(replacement.style.uiScale, "200%");
    Object.assign(env.cfg, { UNIT_TARGET_SIZE: 150, UNIT_TARGET_OPACITY: 1, UNIT_TARGET_HINT_SIZE: 100 });
    env.feature.onSettingsChanged();
    for (const panel of [replacement, hint]) for (const property of ["uiScale", "preTransformScale2d", "opacity"]) assert.equal(panel.style[property], undefined);
    env.clock.advance(3000); assert.equal(env.reads(), 2, "idle settings are derived only in hooks");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("target retries rejected writes, releases the old live HUD and cleans up disable without callbacks reviving it", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_SIZE: 225, UNIT_TARGET_OPACITY: 0.3 });
    const old = env.add(env.sourceRoot, "TargetFixture", ["target_shape"]);
    let reject = true;
    old.style = new Proxy({}, { set(target, key, value) { if (key === "opacity" && reject) throw Error("temporary native failure"); target[key] = value; return true; } });
    env.feature.onEnable(); assert.equal(old.style.opacity, undefined);
    reject = false; env.clock.advance(300); assert.equal(old.style.opacity, "0.30");
    const nextRoot = env.add(env.doc.absRoot, "Hud", [], "CitadelHud");
    const replacement = env.add(targetScope(env, nextRoot), "TargetFixture", ["target_shape"]);
    env.doc.root = nextRoot; env.clock.advance(300);
    assert.equal(old.style.uiScale, undefined); assert.equal(old.style.opacity, undefined);
    assert.equal(replacement.style.uiScale, "225%");
    env.feature.onDisable(); env.clock.advance(3000);
    for (const property of ["uiScale", "preTransformScale2d", "opacity"]) assert.equal(replacement.style[property], undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("target geometry releases living moved shapes and recycled native hint scopes before the full discovery cadence", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_SIZE: 225, UNIT_TARGET_HINT_SIZE: 140 });
    const shape = env.add(env.sourceRoot, "TargetFixture", ["target_shape"]), source = nativeTarget(env), hint = source.hint;
    shape.style.color = "#ABCDEF"; hint.style.x = "13px";
    env.feature.onEnable(); assert.equal(shape.style.uiScale, "225%"); assert.equal(hint.style.uiScale, "140%");
    shape.SetParent(env.add(null, "RetiredTarget")); source.instance.RemoveClass("unit_target_instance"); env.clock.advance(300);
    assert.equal(shape.style.uiScale, undefined); assert.equal(hint.style.uiScale, undefined);
    assert.equal(shape.style.color, "#ABCDEF"); assert.equal(hint.style.x, "13px");
    for (const key of ["targetShapesCache", "hintContainerCache", "targetShapeStyleSig", "nextTargetShapeRefreshMs", "targetShapeHadNonDefaultRuntime"]) {
        assert.equal(Object.hasOwn(env.Q.state, key), false);
    }
    assert.equal(Object.hasOwn(env.Q, "getUnitTargetDefaultStyleTexts"), false);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("target hint scaling uses both native duplicate IDs and ignores unrelated hint containers without XML classes", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_HINT_SIZE: 140 }), first = nativeTarget(env), second = nativeTarget(env);
    const unrelated = env.add(env.root, "hint_container", ["qol_hint_target"]); unrelated.style.uiScale = "73%";
    const binding = env.add(first.hint, "AbilityKeyBinding", [], "CitadelBinding"); binding.style.uiScale = "87%";
    for (const target of [first, second]) for (const hint of [target.hint, target.scaledHint]) {
        hint.style.x = "native hint placement"; assert.equal(hint.BHasClass("qol_hint_target"), false);
    }
    env.feature.onEnable();
    for (const target of [first, second]) for (const hint of [target.hint, target.scaledHint]) assert.equal(hint.style.uiScale, "140%");
    assert.equal(unrelated.style.uiScale, "73%"); assert.equal(binding.style.uiScale, "87%");
    const result = env.Q.core.FeatureRegistry.getManifest("ql_target_shapes").test(); assert.match(result.message, /4 hint panels/);
    env.feature.onDisable(); env.clock.advance(300);
    for (const target of [first, second]) for (const hint of [target.hint, target.scaledHint]) {
        assert.equal(hint.style.uiScale, undefined); assert.equal(hint.style.x, "native hint placement"); assert.equal(hint.IsValid(), true);
    }
    assert.equal(binding.style.uiScale, "87%"); assert.equal(unrelated.style.uiScale, "73%"); assert.deepEqual(env.clock.errors, []);
});

test("target hint sources follow late and living replacement inside their native unscaled/scaled branches", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_HINT_SIZE: 135 }), source = nativeTarget(env); env.feature.onEnable();
    const orphan = env.add(null, "RetiredNativeHints"); source.hint.SetParent(orphan); source.scaled.SetParent(orphan);
    const hint = env.add(source.unscaled, "hint_container"), scaled = env.add(source.unscaled, "scaled_panel");
    env.clock.advance(800);
    assert.equal(source.hint.style.uiScale, undefined); assert.equal(source.scaledHint.style.uiScale, undefined);
    assert.equal(hint.style.uiScale, "135%"); assert.equal(source.hint.IsValid(), true);
    const late = env.add(scaled, "hint_container"); env.clock.advance(1500); assert.equal(late.style.uiScale, "135%");
    source.unscaled.SetParent(orphan); env.clock.advance(300);
    assert.equal(hint.style.uiScale, undefined); assert.equal(late.style.uiScale, undefined);
    assert.equal(env.reads(), 1); env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("target styling waits for a real HUD and stopped settings hooks cannot restore native overrides", () => {
    const env = setup("ql_target_shapes", { UNIT_TARGET_HINT_SIZE: 145 }), original = nativeTarget(env); env.feature.onEnable();
    env.doc.root = env.add(null, "LoadingRoot"); const loading = nativeTarget(env); env.clock.advance(300);
    assert.equal(original.hint.style.uiScale, undefined); assert.equal(loading.hint.style.uiScale, undefined);
    env.doc.root = env.add(null, "Hud", [], "CitadelHud"); const current = nativeTarget(env); env.clock.advance(1600);
    assert.equal(current.hint.style.uiScale, "145%"); assert.equal(current.scaledHint.style.uiScale, "145%");
    env.feature.onDisable(); env.feature.onSettingsChanged(); env.clock.advance(2000);
    assert.equal(current.hint.style.uiScale, undefined); assert.equal(current.scaledHint.style.uiScale, undefined);
    assert.equal(env.Q.core.Scheduler.getWorkSnapshot().some(record => record.id === "ql_target_shapes"), false);
    assert.deepEqual(env.clock.errors, []);
});

test("damage styling preserves cumulative typography and native fades while cleaning every owned property on disable", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 45, DAMAGE_NUMBER_OPACITY: 0.4, ENABLE_HIDE_SMALL_NUMBERS: 1 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const smallParent = env.add(source, "SmallFixture", ["bullet_damage_new", "HudIndicatorContainer"]);
    smallParent.style.opacity = "0";
    const small = env.add(smallParent, "Amount", ["HudIndicatorText"], "Label");
    const description = env.add(source, "Desc", ["HudIndicatorText"], "Label");
    const cumulativeParent = env.add(source, "CumulativeFixture", ["cumulative"]);
    const cumulative = env.add(cumulativeParent, "TotalFixture", ["HudIndicatorText"], "Label"); cumulative.style.fontSize = "38px";
    description.style.color = "#ABCDEF";
    env.feature.onEnable();
    assert.equal(small.style.fontSize, "45px"); assert.equal(small.style.opacity, "0.40", "filtering belongs to CSS, not polled label opacity");
    assert.equal(description.style.fontSize, "28px"); assert.equal(description.style.opacity, "0.40");
    assert.equal(cumulative.style.fontSize, "38px", "cumulative font stays native");
    assert.equal(smallParent.style.opacity, "0", "controller must not revive an unowned native container fade");
    const parent = small.GetParent.bind(small);
    let ancestryReads = 0;
    small.GetParent = () => { ancestryReads++; return parent(); };
    env.clock.advance(500);
    assert.equal(ancestryReads, 1, "membership and live font role share one ancestry pass");
    env.feature.onDisable(); env.clock.advance(3000);
    for (const panel of [small, description, cumulative]) assert.equal(panel.style.opacity, undefined);
    assert.equal(small.style.fontSize, undefined); assert.equal(description.style.fontSize, undefined);
    assert.equal(cumulative.style.fontSize, "38px"); assert.equal(description.style.color, "#ABCDEF");
    assert.deepEqual(env.clock.errors, []);
});

test("damage live class reuse changes hide/font roles and returns to native defaults immediately", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 32, ENABLE_HIDE_SMALL_NUMBERS: 1 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const panel = env.add(source, "PooledIndicatorFixture", ["HudIndicatorText", "bullet_damage_new"], "Label");
    env.feature.onEnable(); assert.equal(panel.style.opacity, undefined); assert.equal(panel.style.fontSize, "32px");
    panel.RemoveClass("bullet_damage_new"); panel.AddClass("cumulative");
    env.clock.advance(600); assert.equal(panel.style.opacity, undefined); assert.equal(panel.style.fontSize, undefined);
    panel.RemoveClass("cumulative"); env.clock.advance(600); assert.equal(panel.style.fontSize, "32px");
    Object.assign(env.cfg, { HUD_INDICATOR_SIZE: 18, ENABLE_HIDE_SMALL_NUMBERS: false });
    env.feature.onSettingsChanged();
    assert.equal(panel.style.fontSize, undefined); assert.equal(panel.style.opacity, undefined);
    env.clock.advance(4000); assert.equal(env.reads(), 2);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage labels share one parent-role observation per update and retain independent pooled roles", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.4 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const event = env.add(source, "Event"), group = env.add(event, "Container");
    const value = env.add(group, "Value", ["HudIndicatorText"], "Label");
    const prefix = env.add(group, "GoldPlusPrefix", ["HudIndicatorText", "batched"], "Label");
    const description = env.add(event, "Desc", ["HudIndicatorText"], "Label");
    const getParent = group.GetParent.bind(group);
    const getEventParent = event.GetParent.bind(event);
    let reads = 0, eventReads = 0;
    group.GetParent = () => { reads++; return getParent(); };
    event.GetParent = () => { eventReads++; return getEventParent(); };
    env.feature.onEnable();
    assert.equal(reads, 1);
    assert.equal(eventReads, 1, "different immediate parents share the same event ancestry");
    assert.equal(value.style.fontSize, "30px");
    assert.equal(prefix.style.fontSize, undefined);
    assert.equal(description.style.fontSize, "28px");
    event.AddClass("cumulative"); env.clock.advance(500);
    assert.equal(value.style.fontSize, undefined);
    assert.equal(description.style.fontSize, undefined);
    event.RemoveClass("cumulative"); prefix.RemoveClass("batched"); env.clock.advance(500);
    assert.equal(value.style.fontSize, "30px"); assert.equal(prefix.style.fontSize, "30px");
    group.SetParent(env.root); env.clock.advance(500);
    assert.equal(value.style.opacity, undefined); assert.equal(prefix.style.opacity, undefined);
    assert.equal(description.style.fontSize, "28px", "moving one branch keeps the sibling live");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage opacity and typography release independently at their defaults while other presentation remains active", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.4, ENABLE_CLEAN_DAMAGE_INDICATORS: 1 });
    const source = env.add(env.core, "HudEventIndicatorsPanel"), label = env.add(source, "Amount", ["HudIndicatorText"], "Label");
    env.feature.onEnable(); assert.equal(label.style.fontSize, "30px"); assert.equal(label.style.opacity, "0.40");
    env.cfg.DAMAGE_NUMBER_OPACITY = 1; env.feature.onSettingsChanged();
    assert.equal(label.style.opacity, undefined); assert.equal(label.style.fontSize, "30px");
    label.style.opacity = "0.35"; env.clock.advance(600);
    assert.equal(label.style.opacity, "0.35", "default opacity cannot override native feedback because size is customized");
    env.cfg.DAMAGE_NUMBER_OPACITY = 0.6; env.cfg.HUD_INDICATOR_SIZE = 18; env.feature.onSettingsChanged();
    assert.equal(label.style.opacity, "0.60"); assert.equal(label.style.fontSize, undefined);
    label.style.fontSize = "41px"; env.clock.advance(600);
    assert.equal(label.style.fontSize, "41px", "default size cannot override typography because opacity is customized");
    env.cfg.DAMAGE_NUMBER_OPACITY = 1; env.feature.onSettingsChanged();
    assert.equal(label.style.opacity, undefined); assert.equal(label.style.fontSize, "41px");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage observes a replaced living source and releases labels that leave its source", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.5 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const old = env.add(source, "AmountFixture", ["HudIndicatorText"], "Label");
    env.feature.onEnable(); assert.equal(old.style.fontSize, "30px");
    const detached = env.add(env.root, "DetachedSourceFixture"); source.SetParent(detached);
    const replacement = env.add(env.core, "HudEventIndicatorsPanel");
    const current = env.add(replacement, "AmountFixture", ["HudIndicatorText"], "Label");
    env.clock.advance(600);
    assert.equal(old.style.fontSize, undefined); assert.equal(old.style.opacity, undefined);
    assert.equal(current.style.fontSize, "30px");
    current.RemoveClass("HudIndicatorText"); env.clock.advance(3000);
    assert.equal(current.style.fontSize, undefined); assert.equal(current.style.opacity, undefined);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage styling immediately releases a living label moved outside the current source", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.5 });
    const source = env.add(env.core, "HudEventIndicatorsPanel");
    const label = env.add(source, "Amount", ["HudIndicatorText"], "Label");
    env.feature.onEnable(); assert.equal(label.style.fontSize, "30px");
    const retired = env.add(null, "RetiredDamageLabels"); label.SetParent(retired); env.clock.advance(600);
    assert.equal(label.style.fontSize, undefined); assert.equal(label.style.opacity, undefined);
    assert.equal(label.IsValid(), true);
    for (const key of ["indicatorPanelsCache", "indicatorMetaCache", "lastIndicatorCount", "lastIndicatorConfigSig", "lastIndicatorHideModesSig"]) {
        assert.equal(Object.hasOwn(env.Q.state, key), false);
    }
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage styling waits for the native event owner and ignores gameplay decoys", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.5 });
    const gameplay = env.sourceRoot, label = env.add(gameplay, "Amount", ["HudIndicatorText"], "Label");
    let broad = 0;
    const find = gameplay.FindChildrenWithClassTraverse.bind(gameplay);
    gameplay.FindChildrenWithClassTraverse = name => { broad++; return find(name); };
    env.feature.onEnable(); env.clock.advance(3000);
    const next = env.add(env.core, "HudEventIndicatorsPanel"), current = env.add(next, "Amount", ["HudIndicatorText"], "Label");
    env.clock.advance(600);
    assert.equal(label.style.fontSize, undefined); assert.equal(label.style.opacity, undefined);
    assert.equal(current.style.fontSize, "30px");
    assert.equal(broad, 0);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("damage discovery ignores an unrelated source while waiting for its current native owner", () => {
    const env = setup("ql_damage_numbers", { HUD_INDICATOR_SIZE: 30, DAMAGE_NUMBER_OPACITY: 0.5 });
    const decoy = env.add(env.root, "HudEventIndicatorsPanel"), foreign = env.add(decoy, "Amount", ["HudIndicatorText"], "Label");
    env.feature.onEnable(); env.clock.advance(3000);
    assert.equal(foreign.style.fontSize, undefined);
    assert.equal(foreign.style.opacity, undefined);
    const native = env.add(env.core, "HudEventIndicatorsPanel"), current = env.add(native, "Amount", ["HudIndicatorText"], "Label");
    env.clock.advance(600);
    assert.equal(current.style.fontSize, "30px");
    assert.equal(current.style.opacity, "0.50");
    env.core.SetParent(env.add(null, "RetiredHudCore")); env.clock.advance(600);
    assert.equal(current.style.fontSize, undefined, "loss of the native owner releases a living old label");
    assert.equal(current.style.opacity, undefined);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});
