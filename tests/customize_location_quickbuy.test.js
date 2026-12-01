"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");
const startDrag = require("./customize_drag_fixture");

function fixture(id) {
    const env = load(), g = env.global, Q = g.QOL;
    Q.core.storageBridge.saveSettings = (_config, callback) => callback(null);
    Q.ui.window.setOpen(true); env.clock.advance(500);
    const add = (parent, name, classes = []) => parent.addChild(env.doc.create("Panel", { id: name, classes }));
    const element = Q.presentation.elements.find(item => item.id === id);
    let parent = env.hud.root;
    for (const segment of element.path.slice(0, -1)) {
        let child = typeof segment === "string" ? parent.FindChild(segment) : parent.Children().find(panel => panel.BHasClass(segment.className));
        if (!child) child = add(parent, typeof segment === "string" ? segment : "", typeof segment === "string" ? [] : [segment.className]);
        parent = child;
    }
    const make = () => {
        const owner = add(parent, element.path.at(-1));
        Object.assign(owner, { actuallayoutwidth: 1920, actuallayoutheight: 1080 });
        let targets = [owner], shop = null;
        if (id === "quickbuy") {
            targets = [add(owner, "", ["HudQuickbuyElement", "EmptyContents"]), add(owner, "HudMini", ["HudQuickbuyElement"]),
                ...["QuickbuyNextSoulsNeeded", "QuickbuyUpcomingPreviewContainer", "KeyboardHints"].map(name => add(owner, name))];
            shop = add(owner, "QuickBuyQueueContainer");
            add(owner, "ShopSummary", ["QuickbuyShopSummaryContainer"]);
            targets.forEach((panel, index) => Object.assign(panel, {
                actuallayoutwidth: 70, actuallayoutheight: 100, actualxoffset: 400 + 80 * index, actualyoffset: 900
            }));
            targets[0].style.visibility = "collapse";
        } else {
            Object.assign(owner, { actuallayoutwidth: 180, actuallayoutheight: 24, actualxoffset: 1500, actualyoffset: 950 });
        }
        return { owner, targets, shop };
    };
    const find = name => env.em.FindChildTraverse(name);
    const activate = name => { const panel = find(name); assert.ok(panel, name); panel._fire("onactivate"); };
    const edit = (key, value) => { const panel = find("QOLCustomize_" + key); assert.ok(panel, key); panel.text = String(value); panel._fire("oninputsubmit"); };
    return { ...env, g, Q, add, parent, element, make, find, activate, edit };
}

function recordShopCommands(env) {
    const commands = [], dispatch = env.g.$.DispatchEvent;
    env.g.$.DispatchEvent = (name, ...args) => {
        if (name === "CitadelConCommand") {
            commands.push(args[0]);
            if (args[0] === "citadel_open_hero_sheet") env.hud.root.SetHasClass("gShopOpen", !env.hud.root.BHasClass("gShopOpen"));
        }
        return dispatch(name, ...args);
    };
    return commands;
}

test("shop Quick Buy previews and saves separate geometry for the summary and queue", () => {
    const e = fixture("quickbuy");
    const { owner, targets, shop: queue } = e.make();
    const summary = owner.FindChildrenWithClassTraverse("QuickbuyShopSummaryContainer")[0];
    const queueContents = e.add(queue, "", ["QuickbuyQueueOuter"]);
    for (const panel of [queue, summary]) Object.assign(panel, { actuallayoutwidth: 160, actuallayoutheight: 60 });
    Object.assign(queueContents, { actuallayoutwidth: 200, actuallayoutheight: 200, actualyoffset: 60 });
    const commands = recordShopCommands(e);
    e.Q.ui.window.setActiveTabAndRefresh("Shop"); e.clock.advance(300);
    e.activate("QOLCustomizeEntry_shopQuickbuy");
    assert.deepEqual(commands, ["citadel_open_hero_sheet"]);
    const frame = e.find("QOLCustomizeFrame_shopQuickbuy");
    assert.equal(frame.style.height, "60px", "a closed queue has no edit frame");
    owner.AddClass("gQuickbuyShopShowQueue"); e.clock.advance(300);
    assert.equal(frame.style.height, "260px", "opening the queue extends the shared frame to the visible contents");
    for (const [suffix, value] of [["X_OFFSET", 75], ["Y_OFFSET", 40], ["SCALE", 135], ["OPACITY", 47]]) e.edit("SHOP_QUICKBUY_" + suffix, value);
    e.clock.advance(1200);
    const presentation = panel => [panel.style.x, panel.style.y, panel.style.uiScale, panel.style.opacity];
    for (const panel of [queue, summary]) assert.deepEqual(presentation(panel), ["75px", "-40px", "135%", "0.47"]);
    for (const panel of [owner, ...targets]) assert.deepEqual(presentation(panel), [undefined, undefined, undefined, undefined]);
    e.activate("QOLCustomizeApply"); e.clock.advance(1200);
    assert.equal(e.g.MOD_CONFIG.SHOP_QUICKBUY_X_OFFSET, 75);
    assert.equal(e.g.MOD_CONFIG.QUICKBUY_X_OFFSET, 0);
    const imported = e.Q.ui.modal.tryApplyImportStringWithDiagnostics(e.Q.ui.configTab.getCurrentExportSettingsString());
    assert.equal(imported.ok, true);
    assert.equal(imported.candidateConfig.SHOP_QUICKBUY_OPACITY, 0.47);
    assert.equal(e.hud.root.BHasClass("gShopOpen"), false);
    for (const panel of [queue, summary]) assert.deepEqual(presentation(panel), [undefined, undefined, undefined, undefined]);
    e.hud.root.AddClass("gShopOpen"); e.clock.advance(600);
    assert.deepEqual(presentation(queue), ["75px", "-40px", "135%", "0.47"]);
});

for (const entry of ["section", "shortcut", "catalog", "frame", "drag", "resize"]) {
    test(`Quick Buy ${entry} keeps the shop closed while selecting and moving compact HUD content`, () => {
        const e = fixture("quickbuy"), { Q, clock } = e;
        const { owner } = e.make(), commands = recordShopCommands(e);
        const souls = e.add(e.parent, "gold_and_ap_container");
        Object.assign(souls, { actuallayoutwidth: 160, actuallayoutheight: 60, actualxoffset: 200, actualyoffset: 900 });
        if (entry === "section") {
            Q.ui.window.setActiveTabAndRefresh("Shop"); clock.advance(300);
            e.activate("QOLCustomizeEntry_quickbuy");
        } else if (entry === "shortcut") {
            Q.ui.window.setActiveTabAndRefresh("Customize"); clock.advance(300);
            e.activate("QOLCustomizeLaunch_quickbuy");
        } else {
            assert.equal(Q.ui.customize.start(), true);
            assert.ok(e.find("QOLCustomize_SOULS_X_OFFSET"), "another surface is initially selected");
            if (entry === "catalog" || entry === "resize") e.activate("QOLCustomizeSelect_quickbuy");
            else if (entry === "frame") e.activate("QOLCustomizeFrame_quickbuy");
        }
        const source = e.find(entry === "resize" ? "QOLCustomizeResize_quickbuy" : "QOLCustomizeFrame_quickbuy");
        const proxy = startDrag(e, source);
        assert.ok(proxy, "native frame capture succeeds");
        proxy.actualxoffset += 40; proxy.actualyoffset += 15;
        clock.advance(40); startDrag.end(e, source, proxy); clock.advance(1200);
        assert.deepEqual(commands, [], "selection and capture must not dispatch a shop toggle");
        assert.equal(e.hud.root.BHasClass("gShopOpen"), false);
        if (entry === "resize") assert.notEqual(owner.style.uiScale, undefined);
        else assert.equal(owner.style.x, "40px");
        e.activate("QOLCustomizeCancel"); clock.advance(300);
        assert.deepEqual(commands, [], "cleanup has no shop command to balance");
        assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
    });
}

test("Quick Buy preserves an already-open shop and closes only a shop opened by another editor selection", () => {
    const e = fixture("quickbuy"), { Q, clock } = e;
    e.make();
    const commands = recordShopCommands(e);
    e.hud.root.AddClass("gShopOpen");
    assert.equal(Q.ui.customize.start(null, { elementId: "quickbuy" }), true);
    e.activate("QOLCustomizeCancel"); clock.advance(300);
    assert.deepEqual(commands, []); assert.equal(e.hud.root.BHasClass("gShopOpen"), true);
    e.hud.root.RemoveClass("gShopOpen");
    assert.equal(Q.ui.customize.start(), true);
    e.activate("QOLCustomizeAllElements");
    e.activate("QOLCustomizeSelect_shop");
    assert.deepEqual(commands, ["citadel_open_hero_sheet"]);
    e.activate("QOLCustomizeSelect_quickbuy");
    assert.deepEqual(commands, ["citadel_open_hero_sheet", "citadel_open_hero_sheet"]);
    assert.equal(e.hud.root.BHasClass("gShopOpen"), false);
    e.activate("QOLCustomizeCancel"); clock.advance(300);
    assert.equal(commands.length, 2, "exit cannot reopen the retired shop");
    assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

test("Quick Buy moves its native bounds with the content and releases them for the open-shop queue", () => {
    const e = fixture("quickbuy"), { g, clock } = e;
    const { owner, targets, shop } = e.make();
    g.MOD_CONFIG.QUICKBUY_X_OFFSET = 1400;
    g.MOD_CONFIG.QUICKBUY_Y_OFFSET = 450;
    g.MOD_CONFIG.QUICKBUY_SCALE = 125;
    g.SaveAndSync(); clock.advance(1200);
    assert.equal(owner.style.x, "1400px", "the native root and its bounds move together");
    assert.equal(owner.style.y, "-450px"); assert.equal(owner.style.uiScale, "125%");
    for (const target of targets) {
        assert.equal(target.GetParent(), owner);
        assert.equal(target.style.x, undefined, "cards stay inside their native root rather than receiving individual offsets");
        assert.equal(target.style.uiScale, undefined);
    }
    const Q = e.hud.sandbox.global.QOL;
    for (let cycle = 0; cycle < 2; cycle++) {
        e.hud.root.AddClass("gShopOpen");
        Q.core.EventBus.emit("engine:shop_opened"); clock.advance(1);
        assert.equal(owner.style.x, undefined, "shop queue inherits no custom HUD position");
        assert.equal(owner.style.y, undefined); assert.equal(owner.style.uiScale, undefined);
        assert.equal(shop.style.x, undefined); assert.equal(shop.GetParent(), owner);
        e.hud.root.RemoveClass("gShopOpen");
        Q.core.EventBus.emit("engine:shop_closed"); clock.advance(1);
        assert.equal(owner.style.x, "1400px"); assert.equal(owner.style.uiScale, "125%");
    }
    e.hud.root.AddClass("gShopOpen"); clock.advance(600);
    assert.equal(owner.style.x, undefined, "ordinary observation recovers a missed shop-open event");
    e.hud.root.RemoveClass("gShopOpen"); clock.advance(600);
    assert.equal(owner.style.x, "1400px", "ordinary observation recovers a missed shop-close event");
    Q.core.EventBus.emit("engine:shop_closed");
    Q.core.FeatureRegistry.disable("ql_presentation_scale");
    Q.core.EventBus.emit("engine:shop_opened"); clock.advance(1200);
    assert.equal(owner.style.x, undefined); assert.equal(owner.style.uiScale, undefined);
    assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

for (const [id, prefix, feature] of [["minimapLocation", "MINIMAP_LOCATION_", "ql_minimap_location"], ["quickbuy", "QUICKBUY_", "ql_presentation_scale"]]) {
    test(`${id}: native drag, reset/history, cancel, save and settings exchange use production paths`, () => {
        const e = fixture(id), { Q, g, clock } = e;
        const { owner, targets, shop } = e.make();
        const geometryTargets = id === "quickbuy" ? [owner] : targets;
        assert.equal(Q.presentation.canDrag(e.element), true);
        assert.equal(Q.ui.customize.start(null, { elementId: id }), true);
        const frame = e.find("QOLCustomizeFrame_" + id);
        assert.ok(frame);
        if (id === "quickbuy") {
            const bounds = Q.ui.customizeGeometry.frameBox(e.element, owner, owner);
            assert.ok(bounds.width < 1000 && bounds.height < 200, "frame measures compact content rather than full-screen root");
        }
        const proxy = startDrag(e, frame);
        assert.ok(proxy);
        proxy.actualxoffset += 40; proxy.actualyoffset += 15;
        clock.advance(40); startDrag.end(e, frame, proxy); clock.advance(1200);
        const store = e.hud.sandbox.global.QOL.core.ConfigStore;
        assert.equal(store.get(feature, prefix + "X_OFFSET"), 40);
        assert.equal(store.get(feature, prefix + "Y_OFFSET"), -15);
        for (const target of geometryTargets) {
            assert.equal(target.style.x, "40px"); assert.equal(target.style.y, "15px");
        }
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), true);
        if (shop) {
            assert.equal(shop.style.x, undefined);
            for (const target of targets) assert.equal(target.style.x, undefined, "native children inherit their owner's position");
        }
        e.edit(prefix + "SCALE", 135); clock.advance(1200);
        for (const target of geometryTargets) assert.equal(target.style.uiScale, "135%");
        if (shop) assert.equal(shop.style.uiScale, undefined);
        e.activate("QOLCustomizeReset"); clock.advance(1200);
        for (const target of geometryTargets) { assert.equal(target.style.x, undefined); assert.equal(target.style.uiScale, undefined); }
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), false, "Reset restores native clipping");
        e.activate("QOLCustomizeUndo"); clock.advance(1200);
        assert.equal(geometryTargets.at(-1).style.x, "40px");
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), true);
        e.activate("QOLCustomizeCancel"); clock.advance(1200);
        for (const target of geometryTargets) assert.equal(target.style.x, undefined);
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), false, "Cancel releases draft overflow");
        assert.equal(g.MOD_CONFIG[prefix + "X_OFFSET"], 0);
        Q.ui.customize.start(null, { elementId: id });
        e.edit(prefix + "X_OFFSET", 83); e.edit(prefix + "Y_OFFSET", -42); e.edit(prefix + "SCALE", 125);
        e.activate("QOLCustomizeApply"); clock.advance(1200);
        const result = Q.ui.modal.tryApplyImportStringWithDiagnostics(Q.ui.configTab.getCurrentExportSettingsString());
        assert.equal(result.ok, true);
        assert.equal(result.candidateConfig[prefix + "X_OFFSET"], 83);
        assert.equal(result.candidateConfig[prefix + "Y_OFFSET"], -42);
        assert.equal(result.candidateConfig[prefix + "SCALE"], 125);
        assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
    });

    test(`${id}: saved offsets reach late and living replaced owners and retire on disable`, () => {
        const e = fixture(id), { g, clock } = e;
        const decoy = e.add(e.hud.root, e.element.path.at(-1));
        g.MOD_CONFIG[prefix + "X_OFFSET"] = 76;
        g.MOD_CONFIG[prefix + "Y_OFFSET"] = 28;
        g.MOD_CONFIG[prefix + "SCALE"] = 125;
        if (id === "minimapLocation") g.MOD_CONFIG.MINIMAP_LOCATION_ANGLE = 15;
        g.SaveAndSync(); clock.advance(1500);
        assert.equal(decoy.style.x, undefined, "missing native owner cannot adopt a same-ID panel elsewhere in the HUD");
        const old = e.make(); clock.advance(2500);
        const oldGeometry = id === "quickbuy" ? [old.owner] : old.targets;
        for (const target of oldGeometry) { assert.equal(target.style.x, "76px"); assert.equal(target.style.y, "-28px"); }
        if (id === "minimapLocation") assert.equal(old.owner.style.transform, "rotateZ(15deg)");
        old.owner.SetParent(e.add(e.hud.root, "RetiredOwner"));
        const next = e.make(); clock.advance(3000);
        const nextGeometry = id === "quickbuy" ? [next.owner] : next.targets;
        for (const target of oldGeometry) {
            assert.equal(target.style.x, undefined, "living retired content releases code position"); assert.equal(target.style.uiScale, undefined);
        }
        for (const target of nextGeometry) { assert.equal(target.style.x, "76px"); assert.equal(target.style.uiScale, "125%"); }
        if (id === "minimapLocation") {
            assert.equal(old.owner.style.transform, undefined);
            assert.equal(next.owner.style.transform, "rotateZ(15deg)");
        }
        assert.equal(old.owner.IsValid(), true);
        if (id === "quickbuy") {
            const previous = next.targets[3];
            previous.SetParent(e.add(e.hud.root, "RetiredPreview"));
            const replacement = e.add(next.owner, "QuickbuyUpcomingPreviewContainer"); clock.advance(1200);
            assert.equal(previous.style.x, undefined); assert.equal(replacement.style.x, undefined);
            assert.equal(replacement.GetParent(), next.owner);
            assert.ok(e.element.measurePanels(next.owner).includes(replacement), "late compact content inherits the moved owner and joins its frame");
        }
        const registry = e.hud.sandbox.global.QOL.core.FeatureRegistry;
        registry.disable(feature);
        for (const target of nextGeometry) { assert.equal(target.style.x, undefined); assert.equal(target.style.uiScale, undefined); }
        if (id === "minimapLocation") assert.equal(next.owner.style.transform, undefined);
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), false);
        registry.enable(feature); clock.advance(1200);
        assert.equal(nextGeometry.at(-1).style.x, "76px");
        assert.equal(nextGeometry.at(-1).style.uiScale, "125%");
        if (id === "minimapLocation") assert.equal(next.owner.style.transform, "rotateZ(15deg)");
        if (id === "quickbuy") assert.equal(e.hud.root.BHasClass("qol_free_quickbuy_placement"), true);
        assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
    });
}

test("minimap location rotation uses the native default and persists an absolute angle", () => {
    const e = fixture("minimapLocation"), { Q, g, clock } = e;
    const { owner } = e.make();
    const key = "MINIMAP_LOCATION_ANGLE";
    Q.ui.window.setActiveTabAndRefresh("Minimap"); clock.advance(300);
    const row = e.list.FindChildrenWithClassTraverse("SettingRow_" + key)[0];
    const ordinaryInput = row.FindChildrenWithClassTraverse("ValueInput")[0];
    assert.equal(ordinaryInput.text, "-30°");
    assert.equal(owner.style.transform, undefined);

    ordinaryInput.text = "0°";
    ordinaryInput._fire("oninputsubmit"); clock.advance(1200);
    assert.equal(g.MOD_CONFIG[key], 0);
    assert.equal(owner.style.transform, "rotateZ(0deg)");

    assert.equal(Q.ui.customize.start(null, { elementId: "minimapLocation" }), true);
    e.edit(key, -60); clock.advance(1200);
    assert.equal(owner.style.transform, "rotateZ(-60deg)");
    e.edit(key, 181); clock.advance(1200);
    assert.equal(owner.style.transform, "rotateZ(-60deg)");
    e.activate("QOLCustomizeReset"); clock.advance(1200);
    assert.equal(e.find("QOLCustomize_" + key).text, "-30");
    assert.equal(owner.style.transform, undefined);
    e.activate("QOLCustomizeCancel"); clock.advance(1200);
    assert.equal(owner.style.transform, "rotateZ(0deg)");

    Q.ui.customize.start(null, { elementId: "minimapLocation" });
    e.edit(key, -60);
    e.activate("QOLCustomizeApply"); clock.advance(1200);
    const code = Q.ui.configTab.getCurrentExportSettingsString();
    const result = Q.ui.modal.tryApplyImportStringWithDiagnostics(code);
    assert.equal(result.ok, true);
    assert.equal(result.candidateConfig[key], -60);
    assert.equal(owner.style.transform, "rotateZ(-60deg)");
    assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});

test("minimap location visibility is reactive, reachable in Minimap, localized, and preserved by reset", () => {
    const e = fixture("minimapLocation"), { Q, g, clock } = e;
    const { owner } = e.make();
    Q.ui.window.setActiveTabAndRefresh("Minimap"); clock.advance(300);
    assert.ok(e.find("QOLCustomizeEntry_minimapLocation"));
    assert.ok(e.list.FindChildrenWithClassTraverse("SettingRow_ENABLE_MINIMAP_LOCATION").length);
    assert.equal(owner.style.visibility, undefined, "defaults leave native district visibility untouched");
    assert.equal(Q.ui.customize.start(null, { elementId: "minimapLocation" }), true);
    e.activate("QOLCustomize_ENABLE_MINIMAP_LOCATION"); clock.advance(1200);
    assert.equal(owner.style.visibility, "collapse");
    e.edit("MINIMAP_LOCATION_X_OFFSET", 50);
    e.activate("QOLCustomizeReset"); clock.advance(1200);
    assert.equal(owner.style.visibility, "collapse", "reset preserves visibility choice");
    e.activate("QOLCustomizeApply"); clock.advance(1200);
    const result = Q.ui.modal.tryApplyImportStringWithDiagnostics(Q.ui.configTab.getCurrentExportSettingsString());
    assert.equal(result.ok, true); assert.equal(result.candidateConfig.ENABLE_MINIMAP_LOCATION, 0);
    assert.equal(Q.ui.customize.start(null, { elementId: "minimapLocation" }), true);
    e.activate("QOLCustomize_ENABLE_MINIMAP_LOCATION"); clock.advance(1200);
    assert.equal(e.hud.sandbox.global.QOL.core.ConfigStore.get("ql_minimap_location", "ENABLE_MINIMAP_LOCATION"), true);
    assert.equal(owner.style.visibility, undefined, "re-enable releases the override to native CSS");
    e.activate("QOLCustomizeCancel"); clock.advance(1200);
    assert.equal(owner.style.visibility, "collapse");
    g.MOD_CONFIG.LANGUAGE = 1;
    assert.equal(Q.ui.theme.LocalizeSettingsText("Minimap Location Text", true), "Название локации на миникарте");
    g.MOD_CONFIG.LANGUAGE = 0;
    assert.equal(Q.ui.theme.LocalizeSettingsText("Minimap Location Text", true), "Minimap Location Text");
    assert.deepEqual(clock.errors, []); assert.deepEqual(e.doc.eventErrors, []);
});
