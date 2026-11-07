"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const loadSettings = require("./load_settings_environment");

function setup() {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    Q.core.ConfigAdapter.loadFromFlat({ STAMINA_CHARGE_ANGLE: 90, STAMINA_CHARGE_COLOR: 13 });
    const cfg = Q.core.ConfigStore.view("ql_stamina");
    const feature = Q.core.FeatureRegistry.getManifest("ql_stamina").create({ events: Q.core.EventBus, id: "ql_stamina", config: { view: () => cfg } });
    const add = (parent, id = "", classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id); for (const name of classes) panel.AddClass(name); return panel;
    };
    const crosshair = root => {
        let owner = root.Children().find(panel => panel.BHasClass("HudCore")) || add(root, "", ["HudCore"]);
        for (const id of ["gameplay_hud", "gameplay_hud_alive", "crosshair"]) owner = owner.FindChild(id) || add(owner, id);
        return owner;
    };
    const ring = (parent = crosshair(env.root)) => {
        const wrapper = add(parent, "dash", ["ability_element_charges"], "Citadel_AbilityHUDElement_Dash");
        const container = add(wrapper, "charges_container");
        const charge = add(container, "", ["charge", "has_charge"]);
        const foreground = add(charge, "progress", ["charge_fg"]), drained = add(charge, "", ["charge_drained"]);
        return { wrapper, container, charge, foreground, drained };
    };
    return { ...env, Q, $, cfg, feature, add, ring, crosshair };
}

test("stamina tint is inherited from the stable charges owner across spent states and late pips", () => {
    const env = setup(), native = env.ring();
    native.charge.DeleteAsync(0); env.clock.advance(1);
    let writes = 0;
    native.container.style = new Proxy(native.container.style, { set(target, key, value) {
        if (key === "washColor") writes++;
        target[key] = value; return true;
    } });
    env.feature.onEnable();
    assert.equal(native.container.style.washColor, "#44e3ff", "color must exist before native pips appear");
    assert.equal(native.container.BHasClass("QOLStaminaTint"), true);
    const charge = env.add(native.container, "", ["charge", "has_charge"]);
    const foreground = env.add(charge, "progress", ["charge_fg"]);
    const drained = env.add(charge, "", ["charge_drained"]);
    const stable = writes;
    for (const state of ["charging", "draining", "disabled", "drained"]) {
        charge.AddClass(state); env.clock.advance(50);
        assert.equal(native.container.style.washColor, "#44e3ff", state + " cannot withdraw the inherited tint");
        env.clock.advance(600); charge.RemoveClass(state); env.clock.advance(600);
    }
    for (const state of ["anticipating_dash_jump", "roll_jump_window"]) {
        native.wrapper.AddClass(state); env.clock.advance(600);
        assert.equal(native.container.style.washColor, "#44e3ff");
        native.wrapper.RemoveClass(state); env.clock.advance(600);
    }
    assert.equal(writes, stable, "native state changes must not remove or repaint color");
    for (const panel of [foreground, drained]) {
        assert.equal(panel.style.washColor, undefined, "late pips inherit tint without waiting for a poll");
        assert.equal(panel.style.border, undefined, "native CSS keeps border geometry and animations");
    }
    env.cfg.STAMINA_CHARGE_COLOR = 0; env.feature.onSettingsChanged();
    assert.equal(native.container.style.washColor, undefined);
    assert.equal(native.container.BHasClass("QOLStaminaTint"), false);
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("stamina palette owns tint without writing border geometry or repainting unchanged settings", () => {
    const env = setup(), native = env.ring();
    const writes = [];
    native.container.style = new Proxy(native.container.style, { set(target, key, value) {
        writes.push({ key, value }); target[key] = value; return true;
    } });
    env.feature.onEnable();
    assert.equal(native.container.style.washColor, "#44e3ff");
    assert.equal(native.container.style.border, undefined, "color must not replace native logical border geometry");
    assert.equal(native.container.BHasClass("QOLStaminaTint"), true, "drained red needs a stylesheet-owned white tint base");
    const initial = writes.length;
    for (let i = 0; i < 4; i++) { env.feature.onSettingsChanged(); env.clock.advance(600); }
    assert.equal(writes.length, initial, "stable colors have no periodic style writes");
    env.cfg.STAMINA_CHARGE_COLOR = env.Q.utils.EncodeHexColor("#000000"); env.feature.onSettingsChanged();
    assert.equal(native.container.style.washColor, "#000000");
    env.feature.onDisable();
    assert.equal(native.container.style.washColor, undefined);
    assert.equal(native.container.BHasClass("QOLStaminaTint"), false);
    assert.deepEqual(env.clock.errors, []);
});

test("stamina follows captured breadcrumbs and living replacements without whole-HUD class searches", () => {
    const env = setup(), decoy = env.ring(env.root);
    const mount = () => {
        const core = env.add(env.root, "", ["HudCore"]);
        const gameplay = env.add(core, "gameplay_hud"), alive = env.add(gameplay, "gameplay_hud_alive");
        const crosshair = env.add(alive, "crosshair"), native = env.ring(crosshair);
        native.wrapper.id = "dash";
        return { core, ...native };
    };
    const first = mount();
    const find = env.root.FindChildrenWithClassTraverse.bind(env.root);
    let wholeHudScans = 0;
    env.root.FindChildrenWithClassTraverse = name => { wholeHudScans++; return find(name); };
    env.feature.onEnable(); env.clock.advance(1200);
    assert.equal(first.container.style.washColor, "#44e3ff");
    assert.equal(first.container.style.transform, "rotateZ(45deg)");
    assert.equal(decoy.container.style.washColor, undefined, "the captured dash path wins over other charge containers");
    assert.equal(wholeHudScans, 0, "an active native path cannot scan the full HUD every tick");
    first.core.SetParent(env.add(null, "RetiredCore"));
    const next = mount(); env.clock.advance(600);
    assert.equal(first.container.style.washColor, undefined);
    assert.equal(first.container.style.transform, undefined);
    assert.equal(next.container.style.washColor, "#44e3ff");
    assert.equal(wholeHudScans, 0, "living owner replacement still resolves by breadcrumbs");
    env.feature.onDisable();
    assert.equal(next.container.style.washColor, undefined);
    assert.equal(next.container.style.transform, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("native stamina settings suspend polling and custom color resumes it reactively", () => {
    const env = setup(), native = env.ring();
    env.cfg.STAMINA_CHARGE_ANGLE = 45;
    env.cfg.STAMINA_CHARGE_COLOR = 0;
    const pending = env.clock.pendingCount();
    env.feature.onEnable();
    assert.equal(env.clock.pendingCount(), pending, "native presentation has no feature poll");
    env.cfg.STAMINA_CHARGE_COLOR = env.Q.utils.EncodeHexColor("#000000");
    env.feature.onSettingsChanged();
    assert.equal(native.container.style.washColor, "#000000");
    assert.equal(env.clock.pendingCount(), pending + 1);
    env.cfg.STAMINA_CHARGE_COLOR = 0; env.feature.onSettingsChanged();
    assert.equal(native.container.style.washColor, undefined);
    assert.equal(env.clock.pendingCount(), pending);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("scaled stamina tint leaves native logical border geometry intact across feedback and palette changes", () => {
    const env = setup(), native = env.ring();
    native.wrapper.style.uiScale = "235%";
    env.feature.onEnable();
    for (const color of [3, 4, 13, 8]) {
        env.cfg.STAMINA_CHARGE_COLOR = color; env.feature.onSettingsChanged();
        native.charge.AddClass("charging"); env.clock.advance(600);
        assert.equal(native.container.style.washColor, env.Q.core.panel.resolvePaletteColor(color), "charging retains the same inherited wash");
        native.charge.RemoveClass("charging"); env.clock.advance(600);
        assert.equal(native.container.style.washColor, env.Q.core.panel.resolvePaletteColor(color));
    }
    env.cfg.STAMINA_CHARGE_COLOR = 0; env.feature.onSettingsChanged();
    assert.equal(native.container.style.washColor, undefined);
    assert.equal(native.wrapper.style.uiScale, "235%");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("missing stamina sources back off and recover when native charges appear", () => {
    const env = setup();
    const find = env.root.FindChildrenWithClassTraverse.bind(env.root);
    let searches = 0;
    env.root.FindChildrenWithClassTraverse = name => { searches++; return find(name); };
    env.feature.onEnable(); env.clock.advance(5000);
    assert.equal(searches, 0, "missing stamina cannot trigger whole-HUD compatibility scans");
    const native = env.ring();
    env.clock.advance(2000);
    assert.equal(native.container.style.washColor, "#44e3ff");
    assert.equal(native.container.style.transform, "rotateZ(45deg)");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("Default preset releases native stamina wash tint through the settings-to-HUD bridge", () => {
    const env = loadSettings(), g = env.global, { QOL: Q, $ } = env.hud.sandbox.global;
    let owner = $.CreatePanel("Panel", env.hud.root, ""); owner.AddClass("HudCore");
    for (const id of ["gameplay_hud", "gameplay_hud_alive", "crosshair"]) owner = $.CreatePanel("Panel", owner, id);
    const wrapper = $.CreatePanel("Citadel_AbilityHUDElement_Dash", owner, "dash");
    wrapper.AddClass("ability_element_charges");
    const container = $.CreatePanel("Panel", wrapper, "charges_container");
    const charge = $.CreatePanel("Panel", container, "");
    charge.AddClass("has_charge");
    const foreground = $.CreatePanel("Panel", charge, "progress"); foreground.AddClass("charge_fg");
    const drained = $.CreatePanel("Panel", charge, ""); drained.AddClass("charge_drained");
    Object.assign(g.MOD_CONFIG, { STAMINA_CHARGE_COLOR: 13, STAMINA_CHARGE_ANGLE: 90 });
    g.SaveAndSync(); env.clock.advance(1000);
    assert.equal(container.style.washColor, "#44e3ff");
    assert.equal(foreground.style.washColor, undefined);
    assert.equal(drained.style.washColor, undefined);
    assert.equal(g.ApplyPresetByName("Default"), true); env.clock.advance(1000);
    assert.equal(Q.core.ConfigStore.get("ql_stamina", "STAMINA_CHARGE_COLOR"), 0);
    assert.equal(container.style.washColor, undefined, "Default releases the inherited tint");
    assert.equal(drained.style.washColor, undefined);
    assert.equal(container.style.transform, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("stamina instance handoff keeps native transform baseline and retries rotation/color restore after stop", () => {
    const env = setup(), native = env.ring();
    native.container.style.transform = "translateX(8px)";
    env.feature.onEnable();
    assert.equal(native.container.style.transform, "translateX(8px) rotateZ(45deg)");
    const clear = native.container.ClearPropertyFromCode.bind(native.container);
    let reject = true;
    native.container.ClearPropertyFromCode = property => reject && property === "wash-color" ? false : clear(property);
    native.container.style = new Proxy(native.container.style, { set(target, property, value) {
        if (reject && property === "transform" && value === "translateX(8px)") throw Error("restore rejected");
        target[property] = value; return true;
    } });
    env.feature.onDisable();
    env.cfg.STAMINA_CHARGE_ANGLE = 135;
    const next = env.Q.core.FeatureRegistry.getManifest("ql_stamina").create({ events: env.Q.core.EventBus, id: "ql_stamina", config: { view: () => env.cfg } });
    next.onEnable(); assert.equal(native.container.style.transform, "translateX(8px) rotateZ(90deg)");
    reject = false; env.clock.advance(300);
    assert.equal(native.container.style.transform, "translateX(8px) rotateZ(90deg)");
    assert.ok(native.container.style.washColor);
    reject = true; next.onDisable();
    reject = false; env.clock.advance(300);
    assert.equal(native.container.style.transform, "translateX(8px)");
    assert.equal(native.container.style.washColor, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("stamina uses native-zero presentation while the published field and imported values remain unchanged", () => {
    const env = setup(), C = env.Q.presentation;
    assert.equal(C.toDisplayValue("STAMINA_CHARGE_ANGLE", 45), 0);
    assert.equal(C.toDisplayValue("STAMINA_CHARGE_ANGLE", 90), 45);
    assert.equal(C.toDisplayValue("STAMINA_CHARGE_ANGLE", 0), 315);
    assert.equal(C.fromDisplayValue("STAMINA_CHARGE_ANGLE", 0), 45);
    assert.equal(C.fromDisplayValue("STAMINA_CHARGE_ANGLE", 360), 45);
    for (let value = 0; value < 360; value++) {
        assert.equal(C.fromDisplayValue("STAMINA_CHARGE_ANGLE", C.toDisplayValue("STAMINA_CHARGE_ANGLE", value)), value);
    }
    assert.equal(C.toDisplayValue("AMMO_CLIP_ANGLE", 45), 45, "other angle fields keep their own semantics");
    const native = env.ring();
    env.cfg.STAMINA_CHARGE_ANGLE = C.fromDisplayValue("STAMINA_CHARGE_ANGLE", 0);
    env.feature.onEnable();
    assert.equal(native.container.style.transform, undefined, "native-zero also holds with a custom color");
    env.cfg.STAMINA_CHARGE_ANGLE = C.fromDisplayValue("STAMINA_CHARGE_ANGLE", 90);
    env.feature.onSettingsChanged();
    assert.equal(native.container.style.transform, "rotateZ(90deg)");
    env.feature.onDisable();
    assert.equal(native.container.style.transform, undefined);
});

test("ordinary stamina slider shows actual degrees and writes the compatible stored value", () => {
    const env = loadSettings(), Q = env.global.QOL;
    const row = Q.ui.controls.createSliderRow(env.list, "Rotate", "STAMINA_CHARGE_ANGLE", "angle_0_360", "Rotate the stamina charge indicator.", true);
    const slider = row.FindChildrenWithClassTraverse("HorizontalSlider")[0];
    const input = row.FindChildrenWithClassTraverse("ValueInput")[0];
    assert.equal(slider.value, 0); assert.equal(input.text, "0°");
    assert.equal(env.global.MOD_CONFIG.STAMINA_CHARGE_ANGLE, 45, "rendering does not migrate persisted data");
    input.text = "90°"; input._fire("oninputsubmit");
    assert.equal(env.global.MOD_CONFIG.STAMINA_CHARGE_ANGLE, 135);
    assert.equal(input.text, "90°"); assert.equal(slider.value, 90);
    slider.value = 0; slider._fire("onvaluechanged");
    assert.equal(env.global.MOD_CONFIG.STAMINA_CHARGE_ANGLE, 45); assert.equal(input.text, "0°");
    input.text = "360°"; input._fire("oninputsubmit");
    assert.equal(env.global.MOD_CONFIG.STAMINA_CHARGE_ANGLE, 45); assert.equal(input.text, "0°");
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});

test("Customize stamina input, slider, mouse wheel, undo and reset share native-zero semantics", () => {
    const env = loadSettings(), Q = env.global.QOL;
    Q.ui.window.setOpen(true); env.clock.advance(500); Q.ui.customize.start();
    const click = id => { const panel = env.em.FindChildTraverse(id); assert.ok(panel, id); panel._fire("onactivate"); };
    click("QOLCustomizeSelect_stamina");
    const input = env.em.FindChildTraverse("QOLCustomize_STAMINA_CHARGE_ANGLE");
    const slider = env.em.FindChildTraverse("QOLCustomizeSlider_STAMINA_CHARGE_ANGLE");
    assert.equal(input.text, "0"); assert.equal(slider.value, 0);
    input.text = "90"; input._fire("oninputsubmit"); env.clock.advance(500);
    assert.equal(env.hud.sandbox.global.QOL.core.ConfigStore.get("ql_stamina", "STAMINA_CHARGE_ANGLE"), 135);
    assert.equal(input.text, "90"); assert.equal(slider.value, 90);
    input._events.get("onmousewheel")(1);
    assert.equal(input.text, "91");
    click("QOLCustomizeUndo"); assert.equal(input.text, "90");
    input.text = "400"; input._fire("oninputsubmit");
    assert.equal(input.BHasClass("Invalid"), true, "wire conversion cannot conceal an out-of-range displayed value");
    input.text = "90"; input._fire("oninputsubmit");
    slider.value = 0; slider._fire("onvaluechanged"); assert.equal(input.text, "0");
    click("QOLCustomizeReset"); assert.equal(input.text, "0");
    click("QOLCustomizeCancel");
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});

test("stamina follows living ring/HUD generations, retries native restore and contains stopped hooks", () => {
    const env = setup(), first = env.ring();
    first.container.style.transform = "translateX(3px)";
    env.feature.onEnable();
    assert.equal(first.container.style.transform, "translateX(3px) rotateZ(45deg)");
    first.container.style.transform = "translateX(3px)"; env.clock.advance(600);
    assert.equal(first.container.style.transform, "translateX(3px) rotateZ(45deg)", "native code overwrite cannot strand the chosen rotation");
    const retired = env.add(null, "RetiredStamina"); first.wrapper.SetParent(retired);
    const second = env.ring();
    let reject = true;
    const values = { ...first.container.style };
    first.container.style = new Proxy(values, { set(target, key, value) {
        if (reject && key === "transform" && value === "translateX(3px)") throw Error("native restore unavailable");
        target[key] = value; return true;
    } });
    const clear = first.container.ClearPropertyFromCode.bind(first.container);
    first.container.ClearPropertyFromCode = prop => reject ? false : clear(prop);
    env.clock.advance(600);
    assert.equal(second.container.style.transform, "rotateZ(45deg)");
    assert.equal(first.container.style.washColor, env.Q.core.panel.resolvePaletteColor(13));
    reject = false; env.clock.advance(600);
    assert.equal(first.container.style.transform, "translateX(3px)");
    assert.equal(first.container.style.washColor, undefined);
    const currentHud = env.add(null, "Hud", [], "CitadelHud"), current = env.ring(env.crosshair(currentHud));
    env.$.GetContextPanel = () => currentHud; env.clock.advance(600);
    assert.equal(second.container.style.transform, undefined);
    assert.equal(current.container.style.transform, "rotateZ(45deg)");
    env.feature.onDisable();
    assert.equal(current.container.style.transform, undefined);
    assert.equal(current.container.style.washColor, undefined);
    env.cfg.STAMINA_CHARGE_ANGLE = 180; env.feature.onSettingsChanged(); env.clock.advance(1500);
    assert.equal(current.container.style.transform, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("stamina cannot style a loading-root lookalike and retries partially rejected rotation", () => {
    const env = setup();
    const loading = env.add(null, "LoadingRoot"), fake = env.ring(loading);
    env.$.GetContextPanel = () => loading; env.feature.onEnable();
    assert.equal(fake.container.style.transform, undefined); assert.equal(fake.container.style.washColor, undefined);
    const current = env.ring(); env.$.GetContextPanel = () => env.root;
    let reject = true;
    current.container.style = new Proxy({}, { set(target, key, value) {
        if (key === "transform" && reject) throw Error("native rotation rejected"); target[key] = value; return true;
    } });
    env.clock.advance(600); assert.equal(current.container.style.transform, undefined);
    reject = false; env.clock.advance(600); assert.equal(current.container.style.transform, "rotateZ(45deg)");
    env.cfg.STAMINA_CHARGE_ANGLE = 45; env.feature.onSettingsChanged();
    assert.equal(current.container.style.transform, undefined, "reset releases the actual native baseline");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});
