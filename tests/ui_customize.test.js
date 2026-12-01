"use strict";
const test = require("node:test");
const { setImmediate: flush } = require("node:timers/promises");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");
const startDrag = require("./customize_drag_fixture");
const { loadLocaleMaps } = require("../scripts/locales_helper");

function setup() {
    const env = load();
    env.global.QOL.ui.window.setOpen(true);
    env.clock.advance(500);
    return env;
}
function activate(env, id) {
    const panel = env.em.FindChildTraverse(id);
    assert.ok(panel, id);
    assert.equal(panel._fire("onactivate"), true, id);
}
function type(env, key, value) {
    const input = env.em.FindChildTraverse("QOLCustomize_" + key);
    assert.ok(input, key);
    input.text = String(value);
    assert.equal(input._fire("oninputsubmit"), true);
    return input;
}
function target(env, id) {
    const element = env.global.QOL.presentation.elements.find(item => item.id === id);
    let panel = env.hud.root;
    for (const segment of element.path) {
        let next = typeof segment === "string" ? panel.FindChild(segment)
            : panel.Children().find(child => child.BHasClass(segment.className));
        if (!next) {
            next = env.doc.create("Panel", { id: typeof segment === "string" ? segment : "", classes: typeof segment === "string" ? [] : [segment.className] });
            panel.addChild(next);
        }
        panel = next;
    }
    Object.assign(panel, { actualxoffset: 200, actualyoffset: 100, actuallayoutwidth: 160, actuallayoutheight: 60 });
    return panel;
}
function clean(env) {
    assert.deepEqual(env.doc.eventErrors, []);
    assert.deepEqual(env.clock.errors, []);
}
function acknowledgeSave(env) {
    // Save-state tests control completion; a separate test below exercises the
    // real CEF protocol. Neither establishes native localStorage durability.
    env.global.QOL.core.storageBridge.saveSettings = (_config, callback) => callback(null, { ok: true });
}

function cef(env) {
    const bridge = env.global.QOL.core.storageBridge;
    bridge.enableAutoload(false);
    const panel = bridge.getPanel();
    const requests = [];
    panel.SetURL = url => { if (url.includes("#")) requests.push(JSON.parse(decodeURIComponent(url.slice(url.indexOf("#") + 1)))); };
    bridge._onHtmlTitle(panel, "QOL_BRIDGE_READY:frag1");
    const respond = (request, response) => {
        const id = request.a.find(value => typeof value === "string" && /^qol_\d+_\d+$/.test(value));
        assert.ok(id);
        bridge._onHtmlTitle(panel, "QOL_RES:" + JSON.stringify({ id, ...response }));
    };
    const acknowledgeChunk = (request, sequence) => {
        const [, part, total] = request.a;
        respond(request, { ok: true, _seq: sequence, ...(part + 1 < total ? { savePartAck: part } : {}) });
    };
    return { requests, respond, acknowledgeChunk };
}

async function finishPersonalCapture(env, protocol, start) {
    let index = start, sequence = 1000;
    for (let turn = 0; turn < 20 && env.global.QOL.ui.customize.isRunning(); turn++) {
        await flush();
        while (index < protocol.requests.length) {
            const request = protocol.requests[index++];
            if (request.f === "load") {
                protocol.respond(request, { ok: true, data: null, _seq: ++sequence });
            } else if (request.f === "saveChunk") {
                protocol.acknowledgeChunk(request, ++sequence);
            } else {
                assert.equal(request.f, "save");
                protocol.respond(request, { ok: true, _seq: ++sequence });
            }
        }
    }
}

async function readSaveProfile(protocol, start = 0) {
    // Profile ownership must be read before deciding whether to write startup.
    let index = start;
    await flush();
    while (protocol.requests[index]?.f === "load") {
        protocol.respond(protocol.requests[index++], { ok: true, data: null });
        await flush();
    }
    assert.equal(protocol.requests[index]?.f, "saveChunk");
    return index;
}

test("Apply stays open until every real CEF save chunk is acknowledged", async () => {
    const env = setup();
    const protocol = cef(env);
    env.global.QOL.ui.customize.start();
    type(env, "SOULS_X_OFFSET", 125);
    activate(env, "QOLCustomizeApply");
    assert.equal(env.global.QOL.ui.customize.isRunning(), true);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeApply").enabled, false);
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 125);
    const start = await readSaveProfile(protocol);
    const chunks = [];
    let sequence = 0;
    for (let index = start; index < protocol.requests.length; index++) {
        const request = protocol.requests[index];
        assert.equal(request.f, "saveChunk");
        chunks.push(Buffer.from(request.a[3], "base64").toString("utf8"));
        assert.equal(env.global.QOL.ui.customize.isRunning(), true, "no premature saved message");
        protocol.acknowledgeChunk(request, ++sequence);
    }
    assert.ok(chunks.length > 1);
    assert.equal(JSON.parse(chunks.join("")).data.SOULS_X_OFFSET, 125);
    await finishPersonalCapture(env, protocol, protocol.requests.length);
    assert.equal(env.global.QOL.ui.customize.isRunning(), false);
    clean(env);
});

test("failed CEF save keeps applied settings and supports Retry save without reapplying", async () => {
    const env = setup();
    const protocol = cef(env);
    let saves = 0;
    const save = env.global.SaveAndSync;
    env.global.SaveAndSync = () => { saves++; save(); };
    env.global.QOL.ui.customize.start();
    type(env, "SOULS_X_OFFSET", 75);
    activate(env, "QOLCustomizeApply");
    const start = await readSaveProfile(protocol);
    protocol.respond(protocol.requests[start], { ok: false, error: "test storage unavailable" });
    await flush();
    const apply = env.em.FindChildTraverse("QOLCustomizeApply");
    assert.equal(env.global.QOL.ui.customize.isRunning(), true);
    assert.equal(apply.enabled, true);
    assert.match(apply.GetChild(0).text, /Retry save/);
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 75);
    const retryStart = protocol.requests.length;
    activate(env, "QOLCustomizeApply");
    const retryChunks = await readSaveProfile(protocol, retryStart);
    let sequence = 0;
    for (let index = retryChunks; index < protocol.requests.length; index++) {
        const request = protocol.requests[index];
        protocol.acknowledgeChunk(request, ++sequence);
    }
    await finishPersonalCapture(env, protocol, protocol.requests.length);
    assert.equal(env.global.QOL.ui.customize.isRunning(), false);
    assert.equal(saves, 1);
    clean(env);
});

test("Customize is in the actual navigation and launches from its registered renderer", () => {
    const env = setup();
    const Q = env.global.QOL;
    assert.ok(Q.ui.layout.some(tab => tab.id === "Customize" && tab.custom));
    Q.ui.window.setActiveTabAndRefresh("Customize");
    env.clock.advance(200);
    activate(env, "QOLCustomizeOpen");
    assert.equal(Q.ui.customize.isRunning(), true);
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

for (const mode of ["HUD", "menu", "scoped"]) {
    test(`Customize opens with strict native boolean properties (${mode})`, () => {
        const env = setup();
        const Q = env.global.QOL;
        if (mode === "menu") {
            env.hud.root.id = "MenuRoot";
            env.hud.root.paneltype = "Panel";
        } else if (mode === "HUD") {
            target(env, "souls");
        }
        const before = JSON.stringify(env.global.MOD_CONFIG);
        const create = env.global.$.CreatePanel;
        let visibilityWrites = 0;
        env.global.$.CreatePanel = (typeName, parent, id, properties) => {
            const panel = create(typeName, parent, id, properties);
            if (!id?.startsWith("QOLCustomize")) return panel;
            // The ordinary simulator accepts undefined; the client's native
            // bool conversion rejects it, including during the initial refresh.
            for (const key of ["visible", "enabled"]) {
                let value = panel[key];
                Object.defineProperty(panel, key, {
                    configurable: true,
                    get: () => value,
                    set: next => {
                        assert.equal(typeof next, "boolean", `${id}.${key}`);
                        if (key === "visible") visibilityWrites++;
                        value = next;
                    }
                });
            }
            return panel;
        };
        Q.ui.window.setActiveTabAndRefresh("Customize");
        env.clock.advance(200);
        if (mode === "scoped") assert.equal(Q.ui.customize.start(null, { elementId: "compass" }), true, Q.ui.customize.failureText());
        else activate(env, "QOLCustomizeOpen");
        assert.equal(Q.ui.customize.isRunning(), true, Q.ui.customize.failureText());
        assert.ok(visibilityWrites > 0);
        assert.equal(env.em.FindChildTraverse("QOLCustomizeSelect_compass").visible, mode !== "HUD");
        env.clock.advance(500);
        assert.equal(Q.ui.customize.isRunning(), true, Q.ui.customize.failureText());
        if (mode === "HUD") {
            activate(env, "QOLCustomizeAllElements");
            assert.equal(env.em.FindChildTraverse("QOLCustomizeSelect_compass").visible, true);
            activate(env, "QOLCustomizeAllElements");
            assert.equal(env.em.FindChildTraverse("QOLCustomizeSelect_compass").visible, false);
        }
        activate(env, "QOLCustomizeCancel");
        assert.equal(Q.ui.customize.isRunning(), false);
        assert.equal(JSON.stringify(env.global.MOD_CONFIG), before);
        clean(env);
    });
}

for (const withoutHud of [false, true]) {
    test(`the real Customize launcher works when localeCompare throws the client ICU error (${withoutHud ? "menu" : "HUD"})`, () => {
        const env = setup();
        const Q = env.global.QOL;
        if (withoutHud) {
            env.hud.root.id = "MenuRoot";
            env.hud.root.paneltype = "Panel";
        }
        // Patch only this settings isolate, preserving Node's host intrinsics.
        env.settings.eval(`
            globalThis.icuCalls = 0;
            String.prototype.localeCompare = function () {
                icuCalls++;
                throw new Error("Internal error. Icu error.");
            };
        `);
        const before = JSON.stringify(env.global.MOD_CONFIG);
        Q.ui.window.setActiveTabAndRefresh("Customize");
        env.clock.advance(200);
        activate(env, "QOLCustomizeOpen");
        assert.equal(Q.ui.customize.isRunning(), true, Q.ui.customize.failureText());
        assert.equal(env.settings.eval("icuCalls"), 0);
        const catalog = env.em.FindChildTraverse("QOLCustomizeCatalog");
        const choices = catalog.Children().find(panel => panel.BHasClass("QOLCustomizeChoices"));
        const buttons = choices.Children().filter(panel => panel.id.startsWith("QOLCustomizeSelect_"));
        assert.equal(buttons.length, Q.presentation.elements.filter(element => Q.presentation.hasFrame(element) && element.fields.length && !element.context).length);
        const groups = buttons.map(panel => Q.presentation.elements.find(element => panel.id === "QOLCustomizeSelect_" + element.id).group || "HUD");
        assert.deepEqual(groups, groups.slice().sort());
        activate(env, "QOLCustomizeSelect_souls");
        type(env, "SOULS_X_OFFSET", 125);
        const search = env.em.FindChildTraverse("QOLCustomizeSearch");
        search.text = "souls";
        assert.equal(search._fire("ontextentrychange"), true);
        assert.equal(env.em.FindChildTraverse("QOLCustomizeSelect_souls").visible, true);
        assert.ok(buttons.some(panel => !panel.visible));
        activate(env, "QOLCustomizeCancel");
        assert.equal(Q.ui.customize.isRunning(), false);
        assert.equal(JSON.stringify(env.global.MOD_CONFIG), before);
        clean(env);
    });
}

test("opening does not require SetDraggable; native creation enables drag without a lock control", () => {
    const env = setup();
    const g = env.global;
    const native = target(env, "souls");
    const create = g.$.CreatePanel;
    const frames = [];
    g.$.CreatePanel = (typeName, parent, id, properties) => {
        const panel = create(typeName, parent, id, properties);
        if (id?.startsWith("QOLCustomizeFrame_")) {
            assert.ok(["true", "false"].includes(properties?.draggable), "native input is enabled at creation");
            panel.SetDraggable = undefined;
            frames.push(panel);
        }
        return panel;
    };
    assert.equal(g.QOL.ui.customize.start(), true);
    env.clock.advance(500);
    assert.equal(g.QOL.ui.customize.isRunning(), true);
    assert.equal(frames.length, g.QOL.presentation.elements.filter(element => g.QOL.presentation.hasFrame(element) && element.fields.length && !element.context).length);
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_souls");
    const drag = {};
    startDrag.begin(env, frame, drag);
    assert.notEqual(drag.displayPanel, frame);
    assert.ok(drag.displayPanel.BHasClass("QOLCustomizeDragProxy"));
    startDrag.end(env, frame, frame);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeLock"), null);
    const nextDrag = {};
    startDrag.begin(env, frame, nextDrag);
    assert.ok(nextDrag.displayPanel?.BHasClass("QOLCustomizeDragProxy"));
    startDrag.end(env, frame, frame);
    assert.ok(native.IsValid());
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("the real Customize launcher edits and saves without a live Hud; Cancel preserves canonical settings", () => {
    const env = setup();
    const g = env.global;
    // A menu publication root is not a gameplay HUD. The earlier implementation
    // assumed a HUD context in every test; this explicitly removes that evidence.
    env.hud.root.id = "MenuRoot";
    env.hud.root.paneltype = "Panel";
    const root = g.QOL.core.persistence.getUIRoot();
    assert.equal(g.QOL.ui.customizeSession.resolveHud(root), null);
    const before = JSON.stringify(g.MOD_CONFIG);
    g.QOL.ui.window.setActiveTabAndRefresh("Customize"); env.clock.advance(200);
    activate(env, "QOLCustomizeOpen");
    assert.equal(g.QOL.ui.customize.isRunning(), true);
    type(env, "SOULS_X_OFFSET", 125);
    activate(env, "QOLCustomizeSelect_minimapAlt");
    type(env, "ZOOM_X_OFFSET_ALT", 75);
    env.clock.advance(3000);
    assert.equal(g.QOL.ui.customize.isRunning(), true, "absence is not a lease failure");
    assert.equal(env.em.FindChildTraverse("QOLCustomizeFrame_souls").visible, false);
    assert.equal(root.GetAttributeString("QOL_CUSTOMIZE_DRAFT", ""), "");
    activate(env, "QOLCustomizeCancel");
    assert.equal(JSON.stringify(g.MOD_CONFIG), before);
    env.clock.advance(200);
    activate(env, "QOLCustomizeOpen");
    type(env, "SOULS_X_OFFSET", 125);
    acknowledgeSave(env);
    activate(env, "QOLCustomizeApply");
    assert.equal(g.MOD_CONFIG.SOULS_X_OFFSET, 125);
    assert.equal(g.QOL.ui.customize.isRunning(), false);
    const imported = g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(g.QOL.ui.configTab.getCurrentExportSettingsString());
    assert.equal(imported.candidateConfig.SOULS_X_OFFSET, 125);
    clean(env);
});

test("Customize uses shared QOLLOCK modal controls and every settings theme", () => {
    const env = setup();
    const g = env.global;
    for (const option of g.QOL.ui.theme.SETTINGS_THEME_OPTIONS) {
        g.MOD_CONFIG.SETTINGS_THEME = option.value;
        assert.equal(g.QOL.ui.customize.start(), true);
        const themeClass = g.QOL.ui.theme.SETTINGS_THEME_ROOT_CLASS_NAMES[option.value];
        assert.equal(env.em.BHasClass(themeClass), true);
        for (const id of ["QOLCustomizeTools", "QOLCustomizeCatalog"]) assert.equal(env.em.FindChildTraverse(id).BHasClass("QOLUnifiedModalSurface"), true);
        assert.equal(env.em.FindChildTraverse("QOLCustomizeApply").BHasClass("QOLUnifiedModalPrimary"), true);
        assert.equal(env.em.FindChildTraverse("QOLCustomizeCancel").BHasClass("QOLUnifiedModalSecondary"), true);
        assert.equal(env.em.FindChildTraverse("QOLCustomize_SOULS_X_OFFSET").BHasClass("ValueInput"), true);
        activate(env, "QOLCustomizeCancel"); env.clock.advance(200);
    }
    clean(env);
});

test("preview changes the HUD isolate while canonical config, storage and export remain untouched; Cancel restores", () => {
    const env = setup();
    const { global: g, hud, clock } = env;
    const before = JSON.stringify(g.MOD_CONFIG);
    const storage = hud.root.GetAttributeString("Deadlock_Mod_Settings_v1", "");
    const stamp = g.QOL.core.persistence.getConfigChangeStamp(g.QOL.core.persistence.getUIRoot());
    assert.equal(g.QOL.ui.customize.start(), true);
    assert.equal(g.QOL.ui.customize.start(), false);
    let saves = 0;
    g.SaveAndSync = () => { saves++; };
    type(env, "SOULS_X_OFFSET", 133);
    type(env, "SOULS_Y_OFFSET", 48);
    clock.advance(800);
    const store = hud.sandbox.global.QOL.core.ConfigStore;
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 133);
    assert.equal(store.get("ql_souls", "SOULS_Y_OFFSET"), 48);
    assert.equal(hud.sandbox.global.State.lastConfig.SOULS_X_OFFSET, 0);
    assert.equal(JSON.stringify(g.MOD_CONFIG), before);
    assert.equal(hud.root.GetAttributeString("Deadlock_Mod_Settings_v1", ""), storage);
    assert.equal(g.QOL.core.persistence.getConfigChangeStamp(g.QOL.core.persistence.getUIRoot()), stamp);
    const imported = g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(g.QOL.ui.configTab.getCurrentExportSettingsString());
    assert.equal(imported.candidateConfig.SOULS_X_OFFSET, 0);
    assert.match(env.em.FindChildTraverse("QOLCustomizeTools").GetChild(env.em.FindChildTraverse("QOLCustomizeTools").GetChildCount() - 1).text, /This element is not visible in the current HUD\./);
    activate(env, "QOLCustomizeCancel");
    clock.advance(800);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 0);
    assert.equal(saves, 0);
    assert.equal(JSON.stringify(g.MOD_CONFIG), before);
    if (env.em.IsValid()) assert.equal(env.em.BHasClass("QOLCustomizeActive"), false);
    assert.equal(env.em.FindChildTraverse("SettingsWindow").BHasClass("QOLCustomizeHidden"), false);
    assert.equal(hud.root.GetAttributeString("QOL_CUSTOMIZE_DRAFT", ""), "");
    clean(env);
});

test("Apply follows the normal save path exactly once and HEX survives a subsequent import", () => {
    const env = setup();
    acknowledgeSave(env);
    const { global: g, clock, hud } = env;
    assert.equal(g.QOL.ui.customize.start(), true);
    type(env, "SOULS_X_OFFSET", 125);
    activate(env, "QOLCustomizeSelect_items");
    type(env, "ITEMS_WASH_COLOR", "#ABC123");
    let saves = 0;
    const save = g.SaveAndSync;
    g.SaveAndSync = () => { saves++; save(); };
    const apply = env.em.FindChildTraverse("QOLCustomizeApply");
    assert.equal(apply._fire("onactivate"), true);
    apply._fire("onactivate"); // An old DeleteAsync handle must be inert.
    clock.advance(1200);
    assert.equal(saves, 1);
    assert.equal(g.QOL.ui.customize.isRunning(), false);
    assert.equal(g.MOD_CONFIG.SOULS_X_OFFSET, 125);
    assert.equal(g.QOL_UTILS.DecodeHexColor(g.MOD_CONFIG.ITEMS_WASH_COLOR), "#ABC123");
    assert.equal(hud.sandbox.global.QOL.core.ConfigStore.get("ql_items", "ITEMS_WASH_COLOR"), g.MOD_CONFIG.ITEMS_WASH_COLOR);
    const result = g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(g.QOL.ui.configTab.getCurrentExportSettingsString());
    assert.equal(result.ok, true);
    assert.equal(result.candidateConfig.ITEMS_WASH_COLOR, g.MOD_CONFIG.ITEMS_WASH_COLOR);
    clean(env);
});

test("exact inputs reject malformed values, Default differs from black, and Reset uses existing defaults", () => {
    const env = setup();
    const g = env.global;
    g.QOL.ui.customize.start();
    const input = type(env, "SOULS_X_OFFSET", "Infinity");
    assert.equal(input.BHasClass("Invalid"), true);
    assert.equal(g.MOD_CONFIG.SOULS_X_OFFSET, 0);
    activate(env, "QOLCustomizeSelect_stamina");
    assert.ok(env.em.FindChildTraverse("QOLCustomize_STAMINA_CHARGE_COLOR"), "an invalid entry cannot trap element navigation");
    assert.equal(env.em.FindChildTraverse("QOLCustomize_SOULS_X_OFFSET"), null);
    type(env, "STAMINA_CHARGE_COLOR", "#000000");
    env.clock.advance(500);
    const store = env.hud.sandbox.global.QOL.core.ConfigStore;
    assert.equal(g.QOL_UTILS.DecodeHexColor(store.get("ql_stamina", "STAMINA_CHARGE_COLOR")), "#000000");
    const invalid = type(env, "STAMINA_CHARGE_COLOR", "#XYZ");
    assert.equal(invalid.BHasClass("Invalid"), true);
    env.clock.advance(500);
    assert.equal(g.QOL_UTILS.DecodeHexColor(store.get("ql_stamina", "STAMINA_CHARGE_COLOR")), "#000000");
    activate(env, "QOLCustomizeDefault_STAMINA_CHARGE_COLOR");
    type(env, "STAMINA_CHARGE_ANGLE", 80);
    activate(env, "QOLCustomizeReset");
    env.clock.advance(500);
    assert.equal(store.get("ql_stamina", "STAMINA_CHARGE_COLOR"), 0);
    assert.equal(store.get("ql_stamina", "STAMINA_CHARGE_ANGLE"), g.QOL_DEFAULT_CONFIG.STAMINA_CHARGE_ANGLE);
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("Apply accepts a valid pending entry without Enter and keeps invalid entries open", () => {
    const env = setup();
    acknowledgeSave(env);
    env.global.QOL.ui.customize.start();
    const input = env.em.FindChildTraverse("QOLCustomize_SOULS_X_OFFSET");
    const error = input.GetParent().GetParent().FindChildrenWithClassTraverse("QOLCustomizeFieldError")[0];
    assert.equal(error.visible, false);
    assert.equal(input._fire("onmouseover"), false, "coordinate errors do not appear as hover tooltips");
    input.text = "not a number";
    activate(env, "QOLCustomizeApply");
    env.clock.advance(300);
    assert.equal(env.global.QOL.ui.customize.isRunning(), true);
    assert.equal(input.BHasClass("Invalid"), true);
    assert.equal(error.visible, true);
    assert.equal(error.text, "Enter a number.");
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 0);
    input.text = String(env.global.QOL.settingLimits.coordinate + 1);
    input._fire("oninputsubmit");
    assert.equal(error.text, "Use a number from -1048576 to 1048576.");
    input.text = "2135";
    activate(env, "QOLCustomizeApply");
    env.clock.advance(500);
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 2135);
    assert.equal(env.global.QOL.ui.customize.isRunning(), false);
    clean(env);
});

test("resetting an untouched selection does not invent an undo entry", () => {
    const env = setup();
    env.global.QOL.ui.customize.start();
    activate(env, "QOLCustomizeReset");
    assert.equal(env.em.FindChildTraverse("QOLCustomizeUndo").enabled, false);
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("frame measurements account for a distinct menu origin and nonuniform UI scale", () => {
    const env = setup();
    const panel = target(env, "souls");
    const parent = panel.GetParent();
    parent.actualxoffset = 30;
    parent.actualyoffset = 40;
    env.em.actualxoffset = 10;
    env.em.actualyoffset = 20;
    env.global.QOL.ui.customize.start();
    const overlay = env.em.FindChildTraverse("QOLCustomizeEditor");
    overlay.actualuiscale_x = 2;
    overlay.actualuiscale_y = 1.5;
    env.clock.advance(300);
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_souls");
    assert.equal(frame.style.x, "110px");
    assert.equal(frame.style.y, "72px");
    assert.equal(frame.style.width, "80px");
    assert.equal(frame.style.height, "56px");
    const outline = frame.Children().find(child => child.BHasClass("QOLCustomizeOutline"));
    assert.equal(outline.style.height, "40px");
    assert.equal(outline.style.y, "8px");
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("conditional absence keeps settings available; observed replacement gets a new frame measurement", () => {
    const env = setup();
    env.global.QOL.ui.customize.start();
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_stamina");
    assert.equal(frame.visible, false);
    activate(env, "QOLCustomizeSelect_stamina");
    assert.ok(env.em.FindChildTraverse("QOLCustomize_STAMINA_CHARGE_ANGLE"));
    const panel = target(env, "stamina");
    env.clock.advance(300);
    assert.equal(frame.visible, true);
    assert.equal(frame.style.width, "160px");
    panel.DeleteAsync(0);
    env.clock.advance(300);
    assert.equal(frame.visible, false);
    const replacement = target(env, "stamina");
    replacement.actuallayoutwidth = 90;
    env.clock.advance(300);
    assert.equal(frame.style.width, "90px");
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("top bar measures visible card content, excluding screen-height owners and backers", () => {
    const env = setup();
    const top = target(env, "topBar");
    Object.assign(top, { actuallayoutwidth: 1400, actuallayoutheight: 1080 });
    const add = (parent, id, width, height, x = 0, y = 0, classes = []) => {
        const panel = env.doc.create("Panel", { id, classes }); parent.addChild(panel);
        Object.assign(panel, { actualxoffset: x, actualyoffset: y, actuallayoutwidth: width, actuallayoutheight: height });
        return panel;
    };
    const teams = add(top, "TeamsContainer", 1400, 1080);
    const players = add(add(add(teams, "TeamFriendly", 600, 1000), "PlayerContents", 600, 1000), "PlayersContainer", 600, 1000);
    const first = add(add(players, "Player1", 88, 1000), "PlayerDetailsContainer", 88, 180);
    add(add(players, "Player2", 88, 1000, 120), "PlayerDetailsContainer", 88, 180);
    add(top, "GradientBacker", 1400, 540);
    add(top, "", 1400, 1080, 0, 0, ["ChatContainer"]);
    add(top, "", 50, 40, 250, 0, ["GameClock"]);
    add(top, "ObjectivesMap", 90, 90, 220, 45);
    env.global.QOL.ui.customize.start();
    activate(env, "QOLCustomizeSelect_topBar");
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_topBar");
    assert.equal(frame.style.width, "310px");
    assert.equal(frame.style.height, "180px");
    assert.equal(frame.style.x, "200px");
    first.visible = false;
    players.GetChild(1).visible = false;
    env.clock.advance(300);
    assert.equal(frame.style.height, "135px");
    assert.equal(frame.style.width, "90px");
    activate(env, "QOLCustomizeCancel"); clean(env);
});

test("top bar centers on its native axis when visible cards are asymmetric", () => {
    const env = setup(), top = target(env, "topBar");
    Object.assign(top, { actualxoffset: 260, actualyoffset: 0, actuallayoutwidth: 1400, actuallayoutheight: 1080 });
    const clock = env.doc.create("Panel", { classes: ["GameClock"] }); top.addChild(clock);
    Object.assign(clock, { actualxoffset: 675, actuallayoutwidth: 50, actuallayoutheight: 40 });
    const teams = top.addChild(env.doc.create("Panel", { id: "TeamsContainer" }));
    const team = teams.addChild(env.doc.create("Panel", { id: "TeamFriendly" }));
    const content = team.addChild(env.doc.create("Panel", { id: "PlayerContents" }));
    const players = content.addChild(env.doc.create("Panel", { id: "PlayersContainer" }));
    const player = players.addChild(env.doc.create("Panel"));
    const card = player.addChild(env.doc.create("Panel", { id: "PlayerDetailsContainer" }));
    Object.assign(card, { actuallayoutwidth: 88, actuallayoutheight: 180 });
    env.global.QOL.ui.customize.start();
    const overlay = env.em.FindChildTraverse("QOLCustomizeEditor");
    Object.assign(overlay, { actuallayoutwidth: 1920, actuallayoutheight: 1080 });
    const G = env.global.QOL.ui.customizeGeometry;
    const element = env.global.QOL.presentation.elements.find(item => item.id === "topBar");
    const bounds = G.frameBox(element, top, overlay), view = G.viewport(overlay);
    assert.equal(bounds.width, 725, "the frame still follows actual content edges");
    assert.equal(G.alignDelta(bounds, view, "center").x, 0, "clock/native axis is already centered");
    assert.equal(G.snap(bounds, { x: 5, y: 100 }, view, [], ["x"]).delta.x, 0);
    assert.equal(G.alignDelta(bounds, view, "left").x, -260, "edge alignment retains content bounds");
    activate(env, "QOLCustomizeCancel"); clean(env);
});

for (const density of [1, 2]) test(`corner resize uses uniform scale at UI density ${density}, with one undo and guarded locks`, () => {
    const env = setup();
    const panel = target(env, "bottomBar");
    const nativeParent = panel.GetParent();
    const baseline = JSON.stringify(env.global.MOD_CONFIG);
    env.global.QOL.ui.customize.start();
    const overlay = env.em.FindChildTraverse("QOLCustomizeEditor");
    overlay.actualuiscale_x = density;
    overlay.actualuiscale_y = density * 1.5;
    activate(env, "QOLCustomizeSelect_bottomBar");
    env.clock.advance(500); // Observe the changed canvas density before starting.
    const handle = env.em.FindChildTraverse("QOLCustomizeResize_bottomBar");
    assert.equal(handle.visible, true);
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_bottomBar");
    const corners = env.em.FindChildTraverse("QOLCustomizeCorners_bottomBar");
    assert.equal(handle.GetParent(), corners, "corners retain their independent selection layer");
    const proxy = startDrag(env, handle);
    assert.equal(handle.GetParent(), corners);
    proxy.actualxoffset += parseFloat(frame.style.width) * density * 0.1;
    proxy.actualyoffset += parseFloat(frame.style.height) * density * 1.5 * 0.1;
    env.clock.advance(100);
    proxy.actualxoffset += parseFloat(frame.style.width) * density * 0.1;
    proxy.actualyoffset += parseFloat(frame.style.height) * density * 1.5 * 0.1;
    startDrag.end(env, handle, handle);
    env.clock.advance(3000); // No CSS relayout is modeled: settle reaches its bounded deadline.
    const store = env.hud.sandbox.global.QOL.core.ConfigStore;
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1.2);
    assert.equal(panel.style.uiScale, "108%");
    assert.equal(panel.GetParent(), nativeParent);
    assert.equal(JSON.stringify(env.global.MOD_CONFIG), baseline);
    activate(env, "QOLCustomizeUndo"); env.clock.advance(500);
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeUndo").enabled, false);
    activate(env, "QOLCustomizeRedo"); env.clock.advance(500);
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1.2);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeLock"), null);
    assert.equal(handle.visible, true);
    activate(env, "QOLCustomizeCancel"); env.clock.advance(500);
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1);
    assert.equal(JSON.stringify(env.global.MOD_CONFIG), baseline);
    clean(env);
});

test("resize clamps existing ranges, cancels on native replacement and cleans up a running gesture", () => {
    const env = setup();
    const panel = target(env, "bottomBar");
    env.global.QOL.ui.customize.start(); activate(env, "QOLCustomizeSelect_bottomBar");
    const handle = env.em.FindChildTraverse("QOLCustomizeResize_bottomBar");
    let proxy = startDrag(env, handle);
    proxy.actualxoffset += 1600; env.clock.advance(100);
    startDrag.end(env, handle, handle); env.clock.advance(3000);
    const store = env.hud.sandbox.global.QOL.core.ConfigStore;
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 3);
    // The first gesture reached its timeout with no native relayout in this
    // model. A new gesture requires geometry matching that accepted scale.
    panel.actuallayoutwidth = 480; panel.actuallayoutheight = 180;
    env.clock.advance(300);
    proxy = startDrag(env, handle);
    proxy.actualxoffset -= 40; env.clock.advance(40);
    panel.DeleteAsync(0); env.clock.advance(1);
    const replacement = target(env, "bottomBar"); env.clock.advance(500);
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 3, "replacement cancels the current gesture");
    proxy = startDrag(env, handle);
    proxy.actualyoffset -= 20;
    activate(env, "QOLCustomizeCancel"); env.clock.advance(500);
    assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1);
    assert.equal(handle.IsValid(), false);
    assert.equal(proxy.IsValid(), false, "closing also removes a compositor-reparented proxy");
    assert.ok(replacement.IsValid()); clean(env);
});

test("editor view toggles are localized, session-only and leave scale aliases out of the ammo inspector", () => {
    const env = setup();
    env.global.MOD_CONFIG.LANGUAGE = env.global.QOL.ui.theme.SETTINGS_LANGUAGE_RUSSIAN;
    const baseline = JSON.stringify(env.global.MOD_CONFIG);
    env.global.QOL.ui.customize.start();
    const overlay = env.em.FindChildTraverse("QOLCustomizeEditor");
    assert.equal(overlay.BHasClass("ShowFrames"), false);
    activate(env, "QOLCustomizeToggleFrames");
    assert.equal(overlay.BHasClass("ShowFrames"), true);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeToggleFrames").GetChild(0).text, "Скрыть рамки");
    activate(env, "QOLCustomizeTogglePanels");
    assert.equal(overlay.BHasClass("PanelsHidden"), true);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeTogglePanels").GetChild(0).text, "Показать панели");
    activate(env, "QOLCustomizeTogglePanels");
    activate(env, "QOLCustomizeSelect_ammo");
    assert.equal(env.em.FindChildTraverse("QOLCustomize_AMMO_PANEL_SCALE"), null);
    assert.equal(env.em.FindChildTraverse("QOLCustomize_AMMO_CURRENT_SCALE"), null);
    assert.ok(env.em.FindChildTraverse("QOLCustomizeResize_ammo"));
    assert.ok(env.em.FindChildTraverse("QOLCustomize_AMMO_HUD_SCALE"));
    activate(env, "QOLCustomizeCancel"); env.clock.advance(100);
    env.global.QOL.ui.customize.start();
    assert.equal(env.em.FindChildTraverse("QOLCustomizeEditor").BHasClass("ShowFrames"), false);
    assert.equal(JSON.stringify(env.global.MOD_CONFIG), baseline);
    activate(env, "QOLCustomizeCancel"); clean(env);
});

for (const scale of [1, 2]) test(`production DragStart/DragEnd at UI scale ${scale}: signed offsets, lock and one undo per gesture`, () => {
    const env = setup();
    const panel = target(env, "souls");
    panel.GetParent().actualuiscale_x = scale;
    panel.GetParent().actualuiscale_y = scale;
    env.global.QOL.ui.customize.start();
    const frame = env.em.FindChildTraverse("QOLCustomizeFrame_souls");
    frame.actualxoffset = 200;
    frame.actualyoffset = 100;
    const proxy = startDrag(env, frame);
    assert.equal(frame.GetParent(), env.em.FindChildTraverse("QOLCustomizeEditor"));
    const parent = panel.GetParent();
    proxy.actualxoffset += 20 * scale;
    proxy.actualyoffset += 30 * scale;
    env.clock.advance(100);
    proxy.actualxoffset += 20 * scale;
    env.clock.advance(100);
    startDrag.end(env, frame, frame);
    env.clock.advance(500);
    const store = env.hud.sandbox.global.QOL.core.ConfigStore;
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 40);
    assert.equal(store.get("ql_souls", "SOULS_Y_OFFSET"), -30);
    assert.equal(panel.GetParent(), parent, "native owner was never reparented");
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 0);
    activate(env, "QOLCustomizeUndo");
    env.clock.advance(500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 0);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeUndo").enabled, false);
    activate(env, "QOLCustomizeRedo");
    env.clock.advance(500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 40);
    assert.equal(env.em.FindChildTraverse("QOLCustomizeLock"), null);
    assert.equal(frame.hittest, true);
    assert.equal(frame.draggable, true);
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

test("external canonical edits invalidate the draft and cannot be overwritten by Apply or Cancel", () => {
    const env = setup();
    const { global: g, clock, hud } = env;
    g.QOL.ui.customize.start();
    type(env, "SOULS_X_OFFSET", 200);
    clock.advance(500);
    const apply = env.em.FindChildTraverse("QOLCustomizeApply");
    g.MOD_CONFIG = Object.assign({}, g.MOD_CONFIG, { SOULS_X_OFFSET: 75 });
    g.MarkConfigDirty();
    g.FlushPendingSave();
    apply._fire("onactivate");
    clock.advance(800);
    assert.equal(g.QOL.ui.customize.isRunning(), false);
    assert.equal(g.MOD_CONFIG.SOULS_X_OFFSET, 75);
    assert.equal(hud.sandbox.global.QOL.core.ConfigStore.get("ql_souls", "SOULS_X_OFFSET"), 75);
    clean(env);
});

for (const close of ["menu", "overlay", "hud"]) test(`Customize cleans up on ${close} exit; stale controls cannot publish`, () => {
    const env = setup();
    env.global.QOL.ui.customize.start();
    type(env, "SOULS_X_OFFSET", 200);
    env.clock.advance(500);
    const stale = env.em.FindChildTraverse("QOLCustomize_SOULS_X_OFFSET");
    if (close === "menu") env.global.QOL.ui.window.setOpen(false);
    if (close === "overlay") env.em.FindChildTraverse("QOLCustomizeEditor").DeleteAsync(0);
    if (close === "hud") env.hud.root.DeleteAsync(0);
    env.clock.advance(500);
    assert.equal(env.global.QOL.ui.customize.isRunning(), false);
    stale.text = "300";
    stale._fire("oninputsubmit");
    env.clock.advance(500);
    assert.equal(env.global.MOD_CONFIG.SOULS_X_OFFSET, 0);
    if (env.em.IsValid()) assert.equal(env.em.BHasClass("QOLCustomizeActive"), false);
    clean(env);
});

test("HUD rejects unknown keys, conflicting revisions and expired leases", () => {
    const env = setup();
    const { global: g, hud, clock } = env;
    const root = g.QOL.core.persistence.getUIRoot();
    const stamp = g.QOL.core.persistence.getConfigChangeStamp(root);
    hud.root.AddClass("QOLCustomizeActive");
    const preview = g.QOL.presentation.preview;
    const store = hud.sandbox.global.QOL.core.ConfigStore;
    preview.write(hud.root, { SOULS_X_OFFSET: 100 }, "session", stamp);
    clock.advance(500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 100);
    assert.equal(hud.sandbox.global.State.lastConfig.SOULS_X_OFFSET, 0);
    clock.advance(2500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 0);
    preview.write(hud.root, { ENABLE_CHAT_IMAGES: 1, SOULS_X_OFFSET: 150 }, "wrong", stamp);
    clock.advance(500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 0);
    preview.write(hud.root, { SOULS_X_OFFSET: 150 }, "old", "stale stamp");
    clock.advance(500);
    assert.equal(store.get("ql_souls", "SOULS_X_OFFSET"), 0);
    clean(env);
});

test("all rendered editor text uses English/Russian catalogs and survives selection of every adapter", () => {
    const env = setup();
    const { maps } = loadLocaleMaps();
    const seen = new Set();
    env.global.QOL.ui.theme.LocalizeSettingsText = text => {
        if (text === "") return "";
        assert.ok(Object.hasOwn(maps.en, text), `English: ${text}`);
        assert.ok(Object.hasOwn(maps.ru, text), `Russian: ${text}`);
        seen.add(text);
        return "translated:" + text;
    };
    assert.equal(env.global.QOL.ui.customize.start(), true);
    for (const element of env.global.QOL.presentation.elements.filter(element => env.global.QOL.presentation.hasFrame(element) && element.fields.length && !element.context)) activate(env, "QOLCustomizeSelect_" + element.id);
    assert.ok(seen.has("Player Stats"));
    assert.equal(seen.has("Lock position"), false);
    assert.equal(seen.has("Drag to move. Drag any corner to resize."), false);
    assert.ok(seen.has("Unavailable now"));
    activate(env, "QOLCustomizeCancel");
    clean(env);
});

for (const [suffix, x, y] of [["", 1, 1], ["TopLeft", -1, -1], ["TopRight", 1, -1], ["BottomLeft", -1, 1]]) {
    test(`resize from ${suffix || "BottomRight"} pins the opposite corner after acknowledged layout`, () => {
        const env = setup();
        const panel = target(env, "bottomBar");
        env.global.QOL.ui.customize.start();
        activate(env, "QOLCustomizeSelect_bottomBar");
        const frame = env.em.FindChildTraverse("QOLCustomizeFrame_bottomBar");
        for (const name of ["", "TopLeft", "TopRight", "BottomLeft"]) {
            const handle = env.em.FindChildTraverse("QOLCustomizeResize_bottomBar" + name);
            assert.equal(handle.GetParent(), env.em.FindChildTraverse("QOLCustomizeCorners_bottomBar"));
            assert.equal(handle.visible, true);
        }
        const handle = env.em.FindChildTraverse("QOLCustomizeResize_bottomBar" + suffix);
        const proxy = startDrag(env, handle);
        proxy.actualxoffset += x * 32;
        proxy.actualyoffset += y * 12;
        startDrag.end(env, handle, handle);
        // Explicitly model layout at a native center/bottom anchor, separately
        // from style writes. Production must discover the compensating offsets.
        const store = env.hud.sandbox.global.QOL.core.ConfigStore;
        const layout = () => {
            const scale = store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE");
            panel.actuallayoutwidth = 160 * scale;
            panel.actuallayoutheight = 60 * scale;
            panel.actualxoffset = 200 - 80 * (scale - 1) + store.get("ql_bottom_bar", "BOTTOM_BAR_X_OFFSET");
            panel.actualyoffset = 100 - 60 * (scale - 1) - store.get("ql_bottom_bar", "BOTTOM_BAR_Y_OFFSET");
        };
        for (let i = 0; i < 35; i++) { env.clock.advance(50); layout(); }
        assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1.2);
        assert.ok(Math.abs(panel.actualxoffset + (x < 0 ? panel.actuallayoutwidth : 0) - (200 + (x < 0 ? 160 : 0))) <= 2.5);
        assert.ok(Math.abs(panel.actualyoffset + (y < 0 ? panel.actuallayoutheight : 0) - (100 + (y < 0 ? 60 : 0))) <= 2.5);
        activate(env, "QOLCustomizeUndo"); env.clock.advance(500);
        assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_SCALE"), 1);
        assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_X_OFFSET"), 0);
        assert.equal(store.get("ql_bottom_bar", "BOTTOM_BAR_Y_OFFSET"), 0);
        assert.equal(env.em.FindChildTraverse("QOLCustomizeUndo").enabled, false);
        activate(env, "QOLCustomizeCancel"); env.clock.advance(100);
        assert.equal(handle.IsValid(), false);
        clean(env);
    });
}
