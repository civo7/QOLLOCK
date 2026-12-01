"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");
const startDrag = require("./customize_drag_fixture");

function setup() {
    const env = load(), { QOL: Q } = env.global;
    const add = (parent, id, classes = []) => parent.addChild(env.doc.create("Panel", { id, classes }));
    const rect = (panel, width, height, x = 0, y = 0) => Object.assign(panel, {
        actuallayoutwidth: width, actuallayoutheight: height, actualxoffset: x, actualyoffset: y
    });
    const core = add(env.hud.root, "", ["HudCore"]);
    const crosshair = rect(add(add(add(core, "gameplay_hud"), "gameplay_hud_alive"), "crosshair"), 1920, 1080);
    const ring = () => {
        const dash = rect(add(crosshair, "dash", ["ability_element_charges", "active"]), 200, 200, 860, 440);
        const charges = rect(add(dash, "charges_container"), 200, 200);
        const charge = rect(add(charges, "", ["charge", "has_charge"]), 200, 200);
        const progress = rect(add(charge, "progress", ["charge_fg"]), 125, 125, 37.5, 37.5);
        const drained = rect(add(charge, "", ["charge_drained"]), 125, 125, 37.5, 37.5);
        progress.style.clip = "radial(50% 50%, 197deg, -28deg)";
        return { dash, charges, charge, progress, drained };
    };
    const native = ring();
    Q.ui.window.setOpen(true); env.clock.advance(500);
    const click = id => { const panel = env.em.FindChildTraverse(id); assert.ok(panel, id); panel._fire("onactivate"); };
    const input = (key, value) => {
        const panel = env.em.FindChildTraverse("QOLCustomize_" + key); assert.ok(panel, key);
        panel.text = String(value); panel._fire("oninputsubmit"); env.clock.advance(1200);
    };
    return { ...env, Q, add, rect, crosshair, ring, native, click, input };
}

test("stamina Customize moves and scales native dash bounds while preserving its inner animation/opacity owners", () => {
    const env = setup(), { Q, native, input, click } = env;
    env.global.MOD_CONFIG.STAMINA_CHARGE_COLOR = Q.utils.EncodeHexColor("#123ABC");
    env.global.SaveAndSync(); env.clock.advance(1200);
    Q.ui.customize.start(null, { elementId: "stamina" });
    input("STAMINA_SCALE", 235);
    input("STAMINA_X_OFFSET", 500);
    input("STAMINA_Y_OFFSET", -300);
    input("STAMINA_CHARGE_ANGLE", 90);
    const colorWrites = [];
    for (const panel of [native.charges, native.progress, native.drained]) {
        panel.style = new Proxy(panel.style, { set(target, key, value) {
            if (key === "washColor" || key === "border") colorWrites.push({ key, value });
            target[key] = value; return true;
        } });
    }
    for (const alpha of [25, 75, 0, 100, 42]) {
        input("STAMINA_OPACITY", alpha);
        assert.equal(native.dash.style.uiScale, "235%", "native bounds must grow with the scaled content");
        assert.equal(native.dash.style.x, "500px"); assert.equal(native.dash.style.y, "300px");
        assert.equal(native.dash.style.opacity, alpha === 100 ? undefined : (alpha / 100).toFixed(2));
        assert.equal(native.charges.style.uiScale, undefined);
        assert.equal(native.charges.style.x, undefined); assert.equal(native.charges.style.y, undefined);
        assert.equal(native.charges.style.opacity, undefined, "native anticipation alpha stays authoritative");
        assert.equal(native.charges.style.transform, "rotateZ(90deg)");
        assert.equal(native.charges.style.washColor, "#123ABC");
        assert.equal(native.progress.style.border, undefined);
        assert.equal(native.progress.style.clip, "radial(50% 50%, 197deg, -28deg)");
    }
    assert.deepEqual(colorWrites, [], "opacity changes never rewrite tint or border geometry");
    click("QOLCustomizeCancel"); env.clock.advance(1200);
    for (const key of ["uiScale", "x", "y", "opacity"]) assert.equal(native.dash.style[key], undefined);
    assert.equal(native.charges.style.transform, undefined);
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});

test("stamina Customize retires living owners and independently restores color and geometry after disable", () => {
    const env = setup(), { Q, native, input, click } = env;
    env.global.MOD_CONFIG.STAMINA_CHARGE_COLOR = Q.utils.EncodeHexColor("#123ABC");
    env.global.SaveAndSync(); env.clock.advance(1200);
    Q.ui.customize.start(null, { elementId: "stamina" });
    input("STAMINA_SCALE", 235); input("STAMINA_OPACITY", 42); input("STAMINA_CHARGE_ANGLE", 90);
    native.dash.SetParent(env.doc.create("Panel", { id: "RetiredDash" }));
    const current = env.ring(); env.clock.advance(2000);
    for (const property of ["uiScale", "opacity"]) assert.equal(native.dash.style[property], undefined);
    assert.equal(native.charges.style.transform, undefined);
    assert.equal(native.charges.style.washColor, undefined);
    assert.equal(native.charges.BHasClass("QOLStaminaTint"), false);
    assert.equal(current.dash.style.uiScale, "235%"); assert.equal(current.dash.style.opacity, "0.42");
    assert.equal(current.charges.style.transform, "rotateZ(90deg)");
    assert.equal(current.charges.style.washColor, "#123ABC");
    const registry = env.hud.sandbox.global.QOL.core.FeatureRegistry;
    registry.disable("ql_stamina");
    assert.equal(current.charges.style.washColor, undefined);
    assert.equal(current.charges.BHasClass("QOLStaminaTint"), false);
    assert.equal(current.dash.style.uiScale, "235%");
    registry.enable("ql_stamina");
    assert.equal(current.charges.style.washColor, "#123ABC");
    registry.disable("ql_presentation_scale");
    assert.equal(current.dash.style.uiScale, undefined); assert.equal(current.dash.style.opacity, undefined);
    assert.equal(current.charges.style.washColor, "#123ABC");
    registry.enable("ql_presentation_scale");
    assert.equal(current.dash.style.uiScale, "235%"); assert.equal(current.dash.style.opacity, "0.42");
    click("QOLCustomizeCancel"); env.clock.advance(1200);
    assert.equal(current.dash.style.uiScale, undefined); assert.equal(current.dash.style.opacity, undefined);
    assert.equal(current.charges.style.transform, undefined);
    assert.equal(current.charges.style.washColor, "#123ABC", "Cancel restores the saved color");
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});

test("stamina dragging uses crosshair density rather than the ring's customized scale", () => {
    const env = setup(), { Q, native, crosshair } = env;
    crosshair.actualuiscale_x = crosshair.actualuiscale_y = 1.5;
    native.dash.actualuiscale_x = native.dash.actualuiscale_y = 3;
    const element = Q.presentation.elements.find(item => item.id === "stamina");
    const target = Q.presentation.resolve(element, env.hud.root);
    const values = Q.ui.customizeGeometry.dragValues(element, target, env.global.MOD_CONFIG, { x: 60, y: 30 });
    assert.equal(values.STAMINA_X_OFFSET, 40); assert.equal(values.STAMINA_Y_OFFSET, -20);
    Q.ui.customize.start(null, { elementId: "stamina" });
    env.click("QOLCustomizeToggleSnap");
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_stamina");
    const proxy = startDrag(env, frame); assert.ok(proxy);
    proxy.actualxoffset += 60; proxy.actualyoffset += 30;
    startDrag.end(env, frame, proxy); env.clock.advance(1200);
    assert.equal(native.dash.style.x, "40px"); assert.equal(native.dash.style.y, "20px");
    env.click("QOLCustomizeCancel"); env.clock.advance(1200);
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});

for (const color of [0, 13]) test(`stamina zero-degree reset neutralizes the drawn transform before clearing it, color=${color}`, () => {
    const env = setup(), { Q, native } = env;
    env.global.MOD_CONFIG.STAMINA_CHARGE_COLOR = color;
    env.global.SaveAndSync(); env.clock.advance(1200);
    // Fault injection for native invalidation: deleting the code property alone
    // does not update the drawn transform. This is not a Panorama renderer.
    let drawnTransform = "none", writes = 0;
    native.charges.style = new Proxy(native.charges.style, { set(target, property, value) {
        if (property === "transform") { drawnTransform = value; writes++; }
        target[property] = value; return true;
    } });
    Q.ui.customize.start(null, { elementId: "stamina" });
    const slider = env.em.FindChildTraverse("QOLCustomizeSlider_STAMINA_CHARGE_ANGLE");
    for (const angle of [90, 180, 45]) {
        slider.value = angle; slider._fire("onvaluechanged"); env.clock.advance(500);
        assert.equal(drawnTransform, `rotateZ(${angle}deg)`);
        slider.value = 1; slider._fire("onvaluechanged"); env.clock.advance(16);
        slider.value = 0; slider._fire("onvaluechanged"); env.clock.advance(600);
        assert.equal(env.hud.sandbox.global.QOL.core.ConfigStore.get("ql_stamina", "STAMINA_CHARGE_ANGLE"), 45);
        assert.equal(drawnTransform, "none", "zero must reset drawing without touching Opacity");
        assert.equal(native.charges.style.transform, undefined, "native CSS resumes after neutralization");
    }
    const settledWrites = writes; env.clock.advance(1600);
    assert.equal(writes, settledWrites, "zero leaves no repeating transform writes");
    env.click("QOLCustomizeCancel"); env.clock.advance(1200);
    assert.deepEqual(env.doc.eventErrors, []); assert.deepEqual(env.clock.errors, []);
});
