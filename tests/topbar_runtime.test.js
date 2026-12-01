"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");

function setup() {
    const env = load();
    const Q = env.hud.sandbox.global.QOL;
    const root = Q.core.hud.findHud();
    // HUD XML places TopBar and gameplay_hud beside each other under HudCore.
    const core = env.doc.create("Panel", { id: "TopbarTestCore", classes: ["HudCore"] });
    root.addChild(core);
    const gameplay = env.doc.create("Panel", { id: "gameplay_hud" });
    core.addChild(gameplay);
    const top = env.doc.create("CitadelHudTopBar", { id: "TopBar" });
    core.addChild(top);
    const bottom = env.doc.create("Panel", { id: "hud_signature" });
    const abilities = env.doc.create("Panel", { id: "AbilitiesContainer" });
    core.addChild(abilities); abilities.addChild(bottom);
    Q.setCachedPanel?.("gameplayHud", gameplay);
    env.global.QOL.ui.window.setOpen(true);
    env.clock.advance(600);
    return { ...env, Q, root, core, gameplay, top, bottom };
}

function publish(env, values) {
    Object.assign(env.global.MOD_CONFIG, { HUD_TOP_BAR_ENABLED: 1 }, values);
    const p = env.global.QOL.core.persistence;
    p.markConfigEdited(p.getUIRoot());
    p.writeStorageConfigRawToUi(p.getUIRoot(), env.global.WrapConfigForStorage(env.global.MOD_CONFIG));
    env.clock.advance(1500);
}

const changed = { TOP_BAR_X_OFFSET: 100, TOP_BAR_Y_OFFSET: -80, TOP_BAR_SCALE: 0.8, TOP_BAR_OPACITY: 0.5 };

test("topbar checks ancestor visibility only while it can suppress a geometry override", () => {
    const env = setup();
    const check = env.Q.isHudVisibleForTopBarRuntime;
    let checks = 0;
    env.Q.isHudVisibleForTopBarRuntime = (...args) => { checks++; return check(...args); };
    env.clock.advance(1500);
    assert.equal(checks, 0);
    publish(env, changed);
    assert.ok(checks > 0);
    expectChanged(env.top);
    publish(env, { HUD_TOP_BAR_ENABLED: 0 });
    const before = checks;
    env.clock.advance(1500);
    assert.equal(checks, before);
    assert.equal(env.top.style.visibility, "collapse");
    assert.equal(env.top.style.x, undefined);
});

function expectChanged(top) {
    assert.equal(top.style.x, "100px");
    assert.equal(top.style.y, "80px");
    assert.equal(top.style.uiScale, "80%");
    assert.equal(top.style.opacity, "0.50");
}

test("topbar: walkthrough applies geometry through the actual config bridge while Escape is open", () => {
    const env = setup();
    env.root.AddClass("ShowEscapeMenu");
    assert.equal(env.global.QOL.ui.visualCheck.start(), true);
    env.global.QOL.ui.visualCheck.next();
    env.clock.advance(1500);
    expectChanged(env.top);
    env.global.QOL.ui.visualCheck.stop();
    env.clock.advance(1500);
    for (const key of ["x", "y", "uiScale", "opacity"]) assert.equal(env.top.style[key], undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("topbar: an unset opacity is not zero and a hidden gameplay sibling is not a hidden topbar", () => {
    const env = setup();
    env.core.style.opacity = "";
    env.gameplay.style.opacity = "0";
    publish(env, changed);
    expectChanged(env.top);
    env.core.style.opacity = "0";
    env.clock.advance(1000);
    assert.equal(env.top.style.x, undefined, "an actually suppressed ancestor retains its native presentation");
    env.core.style.opacity = "";
    env.clock.advance(1000);
    expectChanged(env.top);
    assert.deepEqual(env.clock.errors, []);
});

test("topbar: replacement panel receives unchanged settings and defaults release overrides", () => {
    const env = setup();
    publish(env, changed);
    expectChanged(env.top);
    env.top.DeleteAsync(0);
    env.clock.advance(1);
    const replacement = env.doc.create("CitadelHudTopBar", { id: "TopBar" });
    env.core.addChild(replacement);
    env.clock.advance(1000);
    expectChanged(replacement);
    publish(env, { TOP_BAR_X_OFFSET: 0, TOP_BAR_Y_OFFSET: 0, TOP_BAR_SCALE: 1, TOP_BAR_OPACITY: 1 });
    for (const key of ["x", "y", "uiScale", "preTransformScale2d", "opacity"]) assert.equal(replacement.style[key], undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("topbar: hideout preview settings and Default preset update the live bar", () => {
    const env = setup();
    env.root.AddClass("InHideout");
    env.root.AddClass("QOLCustomizeActive");
    env.root.AddClass("ShowEscapeMenu");
    publish(env, changed);
    expectChanged(env.top);
    assert.equal(env.global.QOL.ui.presets.applyPresetByName("Default"), true);
    env.clock.advance(1500);
    for (const key of ["x", "y", "uiScale", "opacity"]) assert.equal(env.top.style[key], undefined);
    env.root.RemoveClass("InHideout");
    env.root.RemoveClass("ShowEscapeMenu");
    env.clock.advance(1000);
    for (const key of ["x", "y", "uiScale", "opacity"]) assert.equal(env.top.style[key], undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("topbar: main hideout releases custom alpha before native blue wash can be revealed", () => {
    const env = setup();
    publish(env, changed); expectChanged(env.top);
    env.root.AddClass("connectedToHideout"); env.root.AddClass("InHideout");
    env.clock.advance(600);
    for (const key of ["x", "y", "uiScale", "opacity"]) assert.equal(env.top.style[key], undefined);
    env.root.RemoveClass("InHideout"); env.clock.advance(600);
    expectChanged(env.top);
    env.root.AddClass("InHideout"); env.root.AddClass("QOLCustomizeActive"); env.clock.advance(600);
    expectChanged(env.top);
    env.root.RemoveClass("QOLCustomizeActive"); env.clock.advance(600);
    assert.equal(env.top.style.opacity, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("topbar: takeover still releases styles and restores them when visible", () => {
    const env = setup();
    publish(env, changed);
    expectChanged(env.top);
    env.root.AddClass("HudTakeoverEnabled");
    env.clock.advance(1000);
    assert.equal(env.top.style.uiScale, undefined);
    env.root.RemoveClass("HudTakeoverEnabled");
    env.clock.advance(1000);
    expectChanged(env.top);
});

test("topbar: scaling releases native squish policy and restores it on reset or hide", () => {
    const env = setup();
    publish(env, { TOP_BAR_SCALE: 2 });
    assert.equal(env.top.style.uiScale, "200%");
    assert.equal(env.top.style.overflow, "noclip", "native left/right teams must not be squished into the scaled viewport");
    const replacement = env.doc.create("CitadelHudTopBar", { id: "TopBar" });
    env.top.SetParent(env.doc.create("Panel", { id: "RetiredTopbar" }));
    env.core.addChild(replacement);
    env.clock.advance(1000);
    assert.equal(env.top.style.overflow, undefined);
    assert.equal(replacement.style.overflow, "noclip");
    publish(env, { TOP_BAR_SCALE: 1 });
    assert.equal(replacement.style.overflow, undefined);
    publish(env, { TOP_BAR_SCALE: 2 });
    publish(env, { HUD_TOP_BAR_ENABLED: 0 });
    assert.equal(replacement.style.overflow, undefined);
    publish(env, { HUD_TOP_BAR_ENABLED: 1 });
    assert.equal(replacement.style.overflow, "noclip");
    env.Q.core.App.shutdown();
    assert.equal(replacement.style.overflow, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("top and bottom offset row reset and Default preset overwrite a stale native offset", () => {
    const env = setup();
    env.root.AddClass("InHideout");
    env.root.AddClass("QOLCustomizeActive");
    const rows = [];
    for (const [panel, prefix] of [[env.top, "TOP_BAR"], [env.bottom, "BOTTOM_BAR"]]) {
        panel.ClearPropertyFromCode = name => {
            if (name === "x" || name === "y") return undefined;
            return true;
        };
        for (const [axis, shape, value] of [["X", "offset_n1500_1500", "-100"], ["Y", "offset_n500_500", "50"]]) {
            const key = `${prefix}_${axis}_OFFSET`;
            const row = env.global.CreateSliderRow(env.list, key, key, shape);
            const input = row.FindChildrenWithClassTraverse("ValueInput")[0];
            input.text = value;
            input._fire("oninputsubmit");
            rows.push({ key, row, panel, axis });
        }
    }
    env.clock.advance(1500);
    assert.equal(env.top.style.x, "-100px");
    assert.equal(env.bottom.style.y, "-50px");
    for (const { key, row, panel, axis } of rows) {
        row.FindChildrenWithClassTraverse("SettingRowResetBtn")[0]._fire("onactivate");
        env.clock.advance(1200);
        assert.equal(env.global.MOD_CONFIG[key], 0);
        assert.equal(panel.style[axis.toLowerCase()], "0px");
    }
    for (const { key } of rows) env.global.MOD_CONFIG[key] = key.endsWith("X_OFFSET") ? -100 : 50;
    env.global.SaveAndSync();
    env.clock.advance(1200);
    assert.equal(env.bottom.style.x, "-100px");
    assert.equal(env.global.QOL.ui.presets.applyPresetByName("Default"), true);
    env.clock.advance(1200);
    for (const { key, panel, axis } of rows) {
        assert.equal(env.global.MOD_CONFIG[key], 0);
        assert.equal(panel.style[axis.toLowerCase()], "0px");
    }
    assert.deepEqual(env.doc.eventErrors, []);
    assert.deepEqual(env.clock.errors, []);
});
