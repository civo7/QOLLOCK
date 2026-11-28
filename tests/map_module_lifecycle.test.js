"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { gameClock } = require("./native_hud_fixture");
const { createHud } = require("../scripts/simulator");
const { readStyleSource } = require("./helpers/style_source");

function fixture({ boot = true } = {}) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const Q = env.sandbox.global.QOL;
    const $ = env.sandbox.global.$;
    if (!boot) { Q.core.App.shutdown(); Q.core.FeatureRegistry.boot(); }
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const core = add(env.root, "", "Panel"); core.AddClass("HudCore");
    const gameplay = add(core, "gameplay_hud");
    const clamp = add(gameplay, ""); clamp.AddClass("clamp_width");
    const map = () => {
        const host = add(clamp, "minimap_persp");
        const viewport = add(host, "minimap_container");
        const frame = add(viewport, "minimap_frame");
        const inner = add(viewport, "HudMinimapContainer");
        const renderer = add(inner, "hud_minimap");
        const background = add(renderer, "MinimapBackgroundTest");
        const canvas = add(background, "canvas");
        const render = add(background, "map_render");
        return { host, viewport, frame, inner, renderer, canvas, render };
    };
    const initial = map();
    const orphan = add(env.root, "PreviousNativeMap");
    const configure = values => Q.core.ConfigAdapter.loadFromFlat(values);
    const clean = () => {
        for (const id of ["ql_compass", "ql_minimap_timers", "ql_minimap_runtime"]) Q.core.FeatureRegistry.disable(id);
        env.clock.advance(1);
        assert.deepEqual(env.clock.errors, []);
    };
    return { ...env, ...initial, Q, $, add, gameplay, map, orphan, configure, clean };
}

function onceFailStyle(panel, property) {
    const original = panel.style;
    let failures = 0;
    panel.style = new Proxy(original, {
        set(target, key, value) {
            if (key === property && failures++ === 0) throw new Error("modeled transient native style failure");
            target[key] = value;
            return true;
        }
    });
    return () => failures;
}

test("tunnel overlay clips the unused credit bands while retaining the central map artwork", () => {
    const sheet = readStyleSource("panorama/styles/features/ql_feat_minimap.css");
    const rule = sheet.match(/#tunnel_overlay\s*\{([^}]+)\}/)?.[1] || "";
    assert.match(rule, /clip:\s*rect\(20%,\s*100%,\s*80%,\s*0%\)/);
    assert.match(rule, /background-size:\s*100% 100%/);
});

test("minimap reconciles its host once per update while retaining native overwrite recovery", () => {
    const e = fixture();
    e.configure({ ENABLE_ALT_ZOOM: 1, MINIMAP_SMALL_SIZE: 600 });
    const style = e.host.style;
    let reads = 0;
    e.host.style = new Proxy(style, { get(target, key) {
        if (key === "overflow") reads++;
        return target[key];
    } });
    e.Q.core.FeatureRegistry.getInstance("ql_minimap_runtime").onSettingsChanged();
    assert.equal(reads, 1, "one update must not validate the same host style twice");
    style.overflow = "clip";
    e.clock.advance(500);
    assert.equal(style.overflow, "noclip", "native feedback still reasserts the owned geometry");
    e.clean();
});

test("minimap state hiding suppresses its separate district label and releases it on disable", () => {
    const e = fixture();
    const label = e.add(e.host, "minimap_location");
    label.style.visibility = "visible";
    e.configure({ MINIMAP_HIDE_NORMAL: 1 });
    assert.equal(e.viewport.style.opacity, "0.00");
    assert.equal(label.style.opacity, "0.00");
    e.configure({ MINIMAP_HIDE_NORMAL: 0, MINIMAP_HIDE_SCOREBOARD: 1 });
    assert.equal(label.style.opacity, undefined);
    e.root.AddClass("gScoreboardOpen");
    e.Q.core.EventBus.emit("engine:scoreboard_toggle"); e.clock.advance(100);
    assert.equal(label.style.opacity, "0.00");
    e.clean();
    assert.equal(label.style.opacity, undefined);
    assert.equal(label.style.visibility, "visible", "the native district gate stays independent");
});

test("minimap decoration rebinds canvas and map_render without a viewport change", () => {
    const e = fixture();
    e.canvas.style.transform = "native icon positioning";
    e.render.style.transform = "native zoom positioning";
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.25, MINIMAP_ICON_COLOR: 13 });
    const color = e.Q.core.panel.resolvePaletteColor(13);
    assert.equal(e.canvas.style.washColor, color);
    assert.equal(e.render.style.opacity, "0.25");
    e.canvas.SetParent(e.orphan); e.render.SetParent(e.orphan);
    const background = e.renderer.FindChild("MinimapBackgroundTest");
    const canvas = e.add(background, "canvas"), render = e.add(background, "map_render");
    e.clock.advance(1200);
    assert.equal(canvas.style.washColor, color);
    assert.equal(render.style.opacity, "0.25");
    assert.equal(e.canvas.style.washColor, undefined);
    assert.equal(e.render.style.opacity, undefined);
    assert.equal(e.canvas.style.transform, "native icon positioning");
    assert.equal(e.render.style.transform, "native zoom positioning");
    e.configure({ MINIMAL_MINIMAP: 0, MINIMAP_ICON_COLOR: 0 });
    assert.equal(render.style.opacity, undefined);
    assert.equal(render.style.brightness, undefined);
    assert.equal(canvas.style.washColor, undefined);
    assert.equal(e.renderer.style.backgroundColor, undefined);
    e.clean();
});

test("legacy map render is discovered in every zoom while Minimalist is enabled", () => {
    const e = fixture();
    const background = e.renderer.FindChild("MinimapBackgroundTest");
    const decoy = e.add(e.renderer, "map_render");
    e.render.SetParent(e.orphan);
    let searches = 0, traversals = 0;
    const traverse = e.renderer.FindChildTraverse.bind(e.renderer);
    e.renderer.FindChildTraverse = id => {
        if (id === "map_render") traversals++;
        return traverse(id);
    };
    const find = background.FindChild.bind(background);
    background.FindChild = id => {
        if (id === "map_render") searches++;
        return find(id);
    };
    e.configure({ ENABLE_ALT_ZOOM: 1, MINIMAL_MINIMAP: 0 });
    e.clock.advance(1200);
    assert.equal(searches, 0);
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.25 });
    assert.ok(searches > 0);
    assert.equal(decoy.style.opacity, undefined);
    e.render.SetParent(background);
    e.clock.advance(600);
    assert.equal(e.render.style.opacity, "0.25");
    e.host.AddClass("gDetailView");
    e.Q.core.EventBus.emit("engine:detail_view_changed"); e.clock.advance(1);
    assert.equal(e.render.style.opacity, "0.25");
    e.configure({ MINIMAL_MINIMAP: 0 });
    assert.equal(e.render.style.opacity, undefined);
    const beforeIdle = searches;
    e.clock.advance(1200);
    assert.equal(searches, beforeIdle);
    e.configure({ MINIMAL_MINIMAP: 1 });
    e.host.RemoveClass("gDetailView");
    e.Q.core.EventBus.emit("engine:detail_view_changed"); e.clock.advance(1);
    assert.equal(e.render.style.opacity, "0.25");
    assert.equal(traversals, 0);
    e.clean();
});

test("minimap follows the native background canvas without descendant discovery", () => {
    const e = fixture();
    e.canvas.SetParent(e.orphan);
    const background = e.renderer.FindChild("MinimapBackgroundTest");
    let scans = 0;
    const traverse = e.renderer.FindChildTraverse;
    e.renderer.FindChildTraverse = function (id) {
        if (id === "canvas") scans++;
        return traverse.call(this, id);
    };
    const first = e.add(background, "canvas");
    e.configure({ MINIMAP_ICON_COLOR: 13 }); e.clock.advance(1200);
    const color = e.Q.core.panel.resolvePaletteColor(13);
    assert.equal(first.style.washColor, color);
    first.SetParent(e.orphan);
    const next = e.add(background, "canvas"); e.clock.advance(550);
    assert.equal(first.style.washColor, undefined);
    assert.equal(next.style.washColor, color);
    assert.equal(scans, 0, "the verified background owner must resolve each current canvas directly");
    e.clean();
});

test("compass selects the renderer player instead of a viewport decoration", () => {
    const e = fixture();
    const decoration = localPlayer(e, e.viewport, 150);
    decoration.player.AddClass("active"); decoration.player.AddClass("client_cone_fov");
    const source = localPlayer(e, e.renderer, 70);
    source.player.AddClass("active"); source.player.AddClass("client_cone_fov");
    const { feature } = directCompass(e); feature.onEnable(); e.clock.advance(300);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "70°");
    source.player.SetParent(e.orphan);
    localPlayer(e, e.renderer, 40); e.clock.advance(300);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "40°");
    feature.onDisable(); e.clean();
});

test("minimalist styling follows native background images in Base, Alt and Tab without fading the canvas", () => {
    const e = fixture();
    e.render.DeleteAsync(0); e.clock.advance(1);
    const background = e.renderer.FindChild("MinimapBackgroundTest");
    e.canvas.SetParent(background);
    const images = [1, 2, 3].map(index => {
        const image = e.add(background, "", "Image");
        image.AddClass("backgroundImage" + index);
        return image;
    });
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.25 });
    for (const image of images) assert.equal(image.style.opacity, "0.25");
    assert.equal(background.style.opacity, undefined);
    assert.equal(e.canvas.style.opacity, undefined);
    e.renderer.AddClass("dl_midtown"); e.clock.advance(700);
    assert.deepEqual(images.map(image => image.style.opacity), ["0.25", "0", "0"]);
    e.renderer.AddClass("is_underground"); e.clock.advance(700);
    assert.deepEqual(images.map(image => image.style.opacity), ["0", "0.25", "0"]);
    e.renderer.RemoveClass("is_underground"); e.renderer.AddClass("in_tunnels"); e.clock.advance(700);
    assert.deepEqual(images.map(image => image.style.opacity), ["0", "0", "0.25"]);
    e.renderer.RemoveClass("in_tunnels");
    images[0].SetParent(e.orphan);
    const replacement = e.add(background, "", "Image"); replacement.AddClass("backgroundImage1");
    e.clock.advance(700);
    assert.equal(images[0].style.opacity, undefined);
    assert.equal(replacement.style.opacity, "0.25");
    e.configure({ MINIMAL_MINIMAP_OPACITY: 0 });
    assert.equal(replacement.style.opacity, "0");
    e.configure({ ENABLE_ALT_ZOOM: 1, ENABLE_TAB_ZOOM: 1, MINIMAP_LARGE_SIZE_ALT: 750, MINIMAP_LARGE_SIZE_TAB: 900 });
    e.host.AddClass("gDetailView"); e.clock.advance(700);
    assert.equal(e.viewport.style.uiScale, "187.5%");
    assert.equal(e.renderer.BHasClass("minimalist_minimap_active"), true);
    assert.equal(replacement.style.opacity, "0");
    e.configure({ MINIMAL_MINIMAP_OPACITY: 0.45 });
    assert.equal(replacement.style.opacity, "0.45");
    e.host.AddClass("gScoreboardOpen");
    e.host.RemoveClass("gDetailView"); e.clock.advance(700);
    assert.equal(e.viewport.style.uiScale, "225%");
    assert.equal(e.renderer.BHasClass("minimalist_minimap_active"), true);
    assert.equal(replacement.style.opacity, "0.45");
    assert.equal(e.canvas.style.opacity, undefined);
    e.configure({ MINIMAL_MINIMAP: 0 });
    assert.equal(e.renderer.BHasClass("minimalist_minimap_active"), false);
    assert.equal(replacement.style.opacity, undefined);
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.6 });
    assert.equal(replacement.style.opacity, "0.6");
    e.host.RemoveClass("gScoreboardOpen"); e.clock.advance(700);
    assert.equal(replacement.style.opacity, "0.6");
    e.clean();
    assert.equal(replacement.style.opacity, undefined);
});

test("minimalist backgrounds preserve native map-layer classes on an ancestor", () => {
    const e = fixture();
    const background = e.renderer.FindChild("MinimapBackgroundTest");
    const images = [1, 2, 3].map(index => {
        const image = e.add(background, "", "Image");
        image.AddClass("backgroundImage" + index);
        return image;
    });
    const core = e.gameplay.GetParent();
    core.AddClass("dl_midtown");
    core.AddClass("is_underground");
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.4 });
    assert.deepEqual(images.map(image => image.style.opacity), ["0", "0.4", "0"]);
    core.RemoveClass("is_underground");
    core.AddClass("in_tunnels");
    e.clock.advance(700);
    assert.deepEqual(images.map(image => image.style.opacity), ["0", "0", "0.4"]);
    core.RemoveClass("in_tunnels");
    e.clock.advance(700);
    assert.deepEqual(images.map(image => image.style.opacity), ["0.4", "0", "0"]);
    e.clean();
});

test("minimap partial native writes retry without another settings change", () => {
    const e = fixture();
    const mapFailures = onceFailStyle(e.render, "opacity");
    const geometryFailures = onceFailStyle(e.viewport, "uiScale");
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.4, MINIMAP_SMALL_SIZE: 600 });
    e.clock.advance(600);
    assert.ok(mapFailures() >= 2);
    assert.ok(geometryFailures() >= 2);
    assert.equal(e.render.style.opacity, "0.4");
    assert.equal(e.host.style.uiScale, "100%");
    assert.equal(e.viewport.style.uiScale, "150%");
    e.clean();
});

test("minimap native alpha feedback and rejected disable cleanup share the native owner contract", () => {
    const e = fixture();
    e.configure({ MINIMAL_MINIMAP: 1, MINIMAL_MINIMAP_OPACITY: 0.25, MINIMAP_BASE_OPACITY: 0.5 });
    e.viewport.style.opacity = "0.9"; e.render.style.opacity = "0.9";
    e.clock.advance(700);
    assert.equal(e.viewport.style.opacity, "0.5"); assert.equal(e.render.style.opacity, "0.25");
    const clearViewport = e.viewport.ClearPropertyFromCode.bind(e.viewport), clearRender = e.render.ClearPropertyFromCode.bind(e.render);
    let reject = true;
    e.viewport.ClearPropertyFromCode = property => reject && property === "opacity" ? false : clearViewport(property);
    e.render.ClearPropertyFromCode = property => reject && property === "opacity" ? false : clearRender(property);
    e.Q.core.FeatureRegistry.disable("ql_minimap_runtime");
    assert.equal(e.viewport.style.opacity, "0.5"); assert.equal(e.render.style.opacity, "0.25");
    reject = false; e.clock.advance(700);
    assert.equal(e.viewport.style.opacity, undefined); assert.equal(e.render.style.opacity, undefined);
    e.clean();
});

test("minimap range styling needs no runtime searches and reaches late native ranges through CSS", () => {
    const e = fixture();
    const traverse = e.renderer.FindChildrenWithClassTraverse;
    let searches = 0;
    e.renderer.FindChildrenWithClassTraverse = function (name) {
        if (name === "doorman_doorway" || name === "ability_castrange") searches++;
        return traverse.call(this, name);
    };
    e.configure({ MINIMAP_SMALL_SIZE: 600, ENABLE_ALT_ZOOM: 1 });
    e.clock.advance(500);
    assert.equal(searches, 0, "range geometry must not search the native map on every view tick");
    assert.equal(e.renderer.BHasClass("QOLScaledMinimapRanges"), true);
    const doorway = e.add(e.renderer, "door"); doorway.AddClass("map_button"); doorway.AddClass("doorman_doorway");
    const range = e.add(doorway, "CastRange");
    e.clock.advance(100);
    assert.equal(range.style.uiScale, undefined, "CSS owns constant range normalization");
    const css = readStyleSource("panorama/styles/hud_minimap.css");
    assert.match(css, /#hud_minimap\.QOLScaledMinimapRanges \.map_button\.doorman_doorway #CastRange,/);
    assert.match(css, /#hud_minimap\.QOLScaledMinimapRanges \.map_button\.ability_castrange #CastRange\s*\{\s*ui-scale:\s*100%;\s*pre-transform-scale2d:\s*1(?:\.0+)?;/);
    assert.equal(searches, 0, "late range creation requires no JS discovery either");
    e.clean();
});

test("minimap releases range styling on default size, native renderer replacement and disable", () => {
    const e = fixture();
    const doorway = e.add(e.renderer, "door"); doorway.AddClass("doorman_doorway");
    const range = e.add(doorway, "CastRange");
    range.style.transform = "native range placement";
    e.configure({ MINIMAP_SMALL_SIZE: 600, ENABLE_ALT_ZOOM: 1 });
    assert.equal(e.renderer.BHasClass("QOLScaledMinimapRanges"), true);
    e.configure({ MINIMAP_SMALL_SIZE: 400 });
    assert.equal(e.renderer.BHasClass("QOLScaledMinimapRanges"), false);
    e.configure({ MINIMAP_SMALL_SIZE: 600 });
    e.renderer.SetParent(e.orphan);
    const renderer = e.add(e.inner, "hud_minimap");
    e.clock.advance(500);
    assert.equal(e.renderer.BHasClass("QOLScaledMinimapRanges"), false, "old living maps release their CSS gate");
    assert.equal(renderer.BHasClass("QOLScaledMinimapRanges"), true);
    e.Q.core.FeatureRegistry.disable("ql_minimap_runtime");
    assert.equal(renderer.BHasClass("QOLScaledMinimapRanges"), false);
    assert.equal(range.style.transform, "native range placement");
    e.clean();
});

test("crate and tunnel overlays follow a living replaced viewport and retry marker writes", () => {
    const e = fixture();
    const create = e.$.CreatePanel;
    let markerFailures;
    e.$.CreatePanel = (...args) => {
        const panel = create(...args);
        if (args[2] === "QOLMinimapCrateImage" && !markerFailures) markerFailures = onceFailStyle(panel, "backgroundImage");
        return panel;
    };
    e.configure({ ENABLE_MINIMAP_CRATE_OVERLAY: 1, ENABLE_MINIMAP_REM_TUNNELS: 1, MINIMAP_REM_TUNNELS_OPACITY: 0.5 });
    e.clock.advance(1100);
    assert.ok(markerFailures() >= 2);
    const oldTunnel = e.viewport.FindChild("tunnel_overlay"), oldCrates = e.renderer.FindChild("minimap_overlay_root");
    assert.equal(oldTunnel.style.opacity, "0.50");
    assert.match(oldCrates.FindChild("minimap_markers").GetChild(0).style.backgroundImage, /minimap_references_crates\.vsvg/);
    e.viewport.SetParent(e.orphan);
    const viewport = e.add(e.host, "minimap_container");
    const inner = e.add(viewport, "HudMinimapContainer"); e.add(inner, "hud_minimap");
    e.clock.advance(1100);
    assert.equal(oldTunnel.IsValid(), false);
    assert.equal(oldCrates.IsValid(), false);
    assert.equal(viewport.FindChild("tunnel_overlay").style.opacity, "0.50");
    assert.equal(viewport.FindChildTraverse("minimap_overlay_root").FindChild("minimap_markers").GetChildCount(), 1);
    e.$.CreatePanel = create;
    e.clean();
});

function directMinimap(e) {
    e.Q.core.App.shutdown(); e.sandbox.eval("Math.random = () => 0;");
    e.configure({ ENABLE_MINIMAP_CRATE_OVERLAY: 1, ENABLE_MINIMAP_REM_TUNNELS: 1, MINIMAP_SMALL_SIZE: 600 });
    const cfg = e.Q.core.ConfigStore.view("ql_minimap_runtime"), callbacks = new Map();
    let reads = 0;
    const create = () => e.Q.core.FeatureRegistry.getManifest("ql_minimap_runtime").create({
        id: "ql_minimap_runtime", config: { view() { reads++; return cfg; } },
        events: { on(name, fn) { callbacks.set(name, fn); }, off(name, fn) { if (callbacks.get(name) === fn) callbacks.delete(name); } }
    });
    return { feature: create(), create, cfg, callbacks, reads: () => reads };
}

test("crate ownership retires a moved image and rebuilds it without replacing the tunnel", () => {
    const e = fixture(), { feature } = directMinimap(e); feature.onEnable();
    const crates = e.renderer.FindChild("minimap_overlay_root"), markers = crates.FindChild("minimap_markers");
    const moved = markers.GetChild(0), tunnel = e.viewport.FindChild("tunnel_overlay");
    moved.SetParent(e.orphan); e.clock.advance(150);
    assert.equal(moved.IsValid(), false);
    assert.equal(markers.GetChildCount(), 1);
    assert.match(markers.GetChild(0).style.backgroundImage, /minimap_references_crates\.vsvg/);
    assert.equal(e.viewport.FindChild("tunnel_overlay"), tunnel);
    const last = markers.GetChild(0); last.SetParent(e.orphan); feature.onDisable(); e.clock.advance(20);
    assert.equal(last.IsValid(), false); assert.equal(crates.IsValid(), false); assert.equal(e.renderer.IsValid(), true); e.clean();
});

test("stable crate markers are enumerated only by the ownership sweep and moved markers recover", () => {
    const e = fixture(), { feature } = directMinimap(e); feature.onEnable();
    const markers = e.renderer.FindChild("minimap_overlay_root").FindChild("minimap_markers");
    const children = markers.Children;
    let enumerations = 0;
    markers.Children = function () { enumerations++; return children.call(this); };
    e.clock.advance(500);
    assert.ok(enumerations > 0 && enumerations <= 2, "steady Base runs at most one reconciliation per half second");
    const old = markers.GetChild(0); old.SetParent(e.orphan);
    e.clock.advance(550);
    assert.equal(old.IsValid(), false);
    assert.equal(markers.GetChildCount(), 1);
    assert.match(markers.FindChild("QOLMinimapCrateImage").style.backgroundImage, /minimap_references_crates\.vsvg/);
    feature.onDisable(); e.clock.advance(20); assert.equal(markers.IsValid(), false); e.clean();
});

test("crate size selects baked images without recreating panels or moving their map anchors", () => {
    const e = fixture(), { feature } = directMinimap(e);
    feature.onEnable(); e.clock.advance(500);
    const crates = e.renderer.FindChild("minimap_overlay_root"), markers = crates.FindChild("minimap_markers");
    const image = markers.GetChild(0), create = e.$.CreatePanel;
    let creates = 0;
    e.$.CreatePanel = (...args) => { creates++; return create(...args); };
    for (const scale of [50, 75, 100, 125, 150]) {
        e.configure({ MINIMAP_LOOT_MARKER_SCALE: scale }); feature.onSettingsChanged(); e.clock.advance(150);
        assert.equal(markers.GetChildCount(), 1);
        assert.equal(markers.GetChild(0), image);
        const suffix = scale === 100 ? "" : "_" + scale;
        assert.equal(image.style.backgroundImage, 'url("s2r://panorama/images/qollock/minimap_references_crates' + suffix + '.vsvg")');
        assert.equal(image.style.width, "100%"); assert.equal(image.style.height, "100%");
    }
    assert.equal(creates, 0);
    assert.equal(e.Q.settings.normalize("MINIMAP_LOOT_MARKER_SCALE", 119), 125);
    assert.equal(e.Q.settings.normalize("MINIMAP_LOOT_MARKER_SCALE", 200), 150);
    e.$.CreatePanel = create;
    feature.onDisable(); e.clock.advance(20); e.clean();
});

test("minimap hides partial crate and tunnel trees until construction and styles recover", () => {
    const e = fixture(), { feature } = directMinimap(e), create = e.$.CreatePanel;
    let rejectCreation = true, rejectStyle = true;
    e.$.CreatePanel = (type, parent, id, properties) => {
        if (id === "QOLMinimapCrateImage" && rejectCreation) throw Error("modeled missing image");
        const panel = create(type, parent, id, properties);
        if (id === "tunnel_overlay" || id === "QOLMinimapCrateImage") panel.style = new Proxy(panel.style, {
            set(target, key, value) {
                if (rejectStyle && (key === "opacity" || key === "backgroundImage")) throw Error("modeled partial minimap style");
                target[key] = value; return true;
            }
        });
        return panel;
    };
    feature.onEnable();
    const crates = e.renderer.FindChild("minimap_overlay_root"), tunnel = e.viewport.FindChild("tunnel_overlay");
    assert.equal(crates.BHasClass("qol-hidden"), true); assert.equal(tunnel.BHasClass("qol-hidden"), true);
    assert.equal(tunnel.BHasClass("tunnel_locked_on"), false);
    rejectCreation = false; e.clock.advance(550);
    assert.equal(crates.BHasClass("qol-hidden"), true, "a created image with rejected styling remains hidden");
    rejectStyle = false; e.clock.advance(550);
    assert.equal(crates.BHasClass("qol-hidden"), false); assert.equal(tunnel.BHasClass("qol-hidden"), false);
    assert.equal(crates.FindChild("minimap_markers").GetChildCount(), 1);
    assert.match(crates.FindChild("minimap_markers").GetChild(0).style.backgroundImage, /minimap_references_crates\.vsvg/);
    feature.onDisable(); e.clock.advance(20); e.$.CreatePanel = create; e.clean();
});

test("minimap derives settings through active hooks and stopped callbacks cannot revive presentation", () => {
    const e = fixture(), { feature, cfg, callbacks, reads } = directMinimap(e); feature.onEnable();
    const scoreboard = callbacks.get("engine:scoreboard_toggle"); e.clock.advance(600); assert.equal(reads(), 1);
    cfg.MINIMAP_SMALL_SIZE = 800; feature.onSettingsChanged(); assert.equal(e.viewport.style.uiScale, "200%");
    feature.onDisable(); e.clock.advance(20);
    assert.equal(callbacks.size, 0); assert.equal(e.host.style.uiScale, undefined);
    feature.onSettingsChanged(); scoreboard(); e.clock.advance(1500);
    assert.equal(e.renderer.FindChild("minimap_overlay_root"), null); assert.equal(e.viewport.FindChild("tunnel_overlay"), null);
    assert.equal(e.host.style.uiScale, undefined);
    assert.equal(e.Q.core.Scheduler.getWorkSnapshot().some(record => record.id === "ql_minimap_runtime"), false); e.clean();
});

test("minimap rapid replacement waits for queued previous trees and leaves one current overlay", () => {
    const e = fixture(), { feature, create } = directMinimap(e); feature.onEnable();
    const old = e.renderer.FindChild("minimap_overlay_root"), moved = old.FindChildTraverse("QOLMinimapCrateImage");
    moved.SetParent(e.orphan); feature.onDisable();
    const replacement = create(); replacement.onEnable();
    assert.equal(e.renderer.FindChild("minimap_overlay_root"), old); assert.equal(old.visible, false);
    e.clock.advance(150);
    assert.equal(old.IsValid(), false); assert.equal(moved.IsValid(), false);
    assert.equal(e.renderer.Children().filter(panel => panel.id === "minimap_overlay_root").length, 1);
    assert.equal(e.viewport.Children().filter(panel => panel.id === "tunnel_overlay").length, 1);
    replacement.onDisable(); e.clock.advance(20); e.clean();
});

test("minimap releases a still living old HUD while waiting for the current native scene", () => {
    const e = fixture(), { feature } = directMinimap(e); e.host.style.transform = "native host transform"; feature.onEnable();
    const old = e.renderer.FindChild("minimap_overlay_root"), moved = old.FindChildTraverse("QOLMinimapCrateImage"); moved.SetParent(e.orphan);
    e.doc.root = e.add(null, "LoadingRoot"); e.clock.advance(550);
    assert.equal(old.IsValid(), false); assert.equal(moved.IsValid(), false); assert.equal(e.root.IsValid(), true);
    assert.equal(e.host.style.uiScale, undefined); assert.equal(e.host.style.transform, "native host transform");
    assert.equal(e.doc.root.GetChildCount(), 0);
    const root = e.add(null, "Hud", "CitadelHud"), core = e.add(root, ""); core.AddClass("HudCore");
    const gameplay = e.add(core, "gameplay_hud"), clamp = e.add(gameplay, ""); clamp.AddClass("clamp_width");
    const host = e.add(clamp, "minimap_persp"), viewport = e.add(host, "minimap_container"), inner = e.add(viewport, "HudMinimapContainer");
    e.add(inner, "hud_minimap"); e.doc.root = root; e.clock.advance(550);
    assert.equal(host.style.uiScale, "100%"); assert.equal(viewport.style.uiScale, "150%");
    assert.ok(viewport.FindChildTraverse("minimap_overlay_root"));
    assert.equal(e.renderer.FindChild("minimap_overlay_root"), null); feature.onDisable(); e.clock.advance(20); e.clean();
});

test("native zoom notifications update the map and fixed-icon objective bridge before the next poll", () => {
    const e = fixture();
    e.configure({ ENABLE_MINIMAP_BUFF_TIMER: 1, ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 1,
        MINIMAP_FIXED_ICON_SIZE: 1, MINIMAP_SMALL_SIZE: 650, MINIMAP_LARGE_SIZE_ALT: 800, MINIMAP_LARGE_SIZE_TAB: 1000,
        ENABLE_ALT_ZOOM: 1, ENABLE_TAB_ZOOM: 1 });
    const check = size => {
        e.clock.advance(0);
        const root = e.viewport.FindChild("QOLMinimapTimersRoot");
        assert.equal(root.style.width, size + "px");
        assert.equal(root.FindChild("QOLMinimapBuffBridgeLeftTimer").style.marginLeft, -144 * size / 400 + "px");
        assert.equal(root.FindChild("QOLMinimapBuffBridgeRightTimer").style.marginLeft, 144 * size / 400 + "px");
        assert.equal(root.FindChild("QOLMinimapBuffBridgeRightTimer").style.width, "48px", "timer plate keeps its physical size");
    };
    check(650);
    e.host.AddClass("gDetailView");
    e.sandbox.dispatch("GlobalClassChanged", ["gInCombat", true]);
    check(650);
    e.sandbox.dispatch("GlobalClassChanged", ["gDetailView", true]);
    check(800);
    assert.equal(e.viewport.style.width, "800px");
    e.root.AddClass("gScoreboardOpen");
    e.sandbox.dispatch("CitadelScoreboardToggle");
    check(800);
    e.sandbox.dispatch("GlobalClassChanged", ["gDetailView", false]);
    e.host.RemoveClass("gDetailView");
    check(1000);
    assert.equal(e.viewport.style.width, "1000px");
    e.configure({ MINIMAP_FIXED_ICON_SIZE: 0 }); check(400);
    assert.equal(e.host.style.uiScale, "100%"); assert.equal(e.viewport.style.uiScale, "250%");
    e.clean();
});

test("objective timers rebind individual living labels and native anchors, and delete owned UI on disable", () => {
    const e = fixture();
    e.configure({ ENABLE_MINIMAP_BUFF_TIMER: 1, ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 1 });
    e.clock.advance(400);
    const overlay = e.viewport.FindChild("QOLMinimapTimersRoot");
    const plate = overlay.FindChild("QOLMinimapBuffBridgeLeftTimer");
    const oldLabel = plate.FindChild("QOLMinimapBuffBridgeLeftTime");
    oldLabel.SetParent(e.orphan);
    const foreign = e.add(plate, "QOLMinimapBuffBridgeLeftTime", "Label");
    const create = e.$.CreatePanel; let failures;
    e.$.CreatePanel = (...args) => {
        const panel = create(...args);
        if (panel.id === "QOLMinimapBuffBridgeLeftTime") failures = onceFailStyle(panel, "fontSize");
        return panel;
    };
    e.clock.advance(1000);
    const label = plate.FindChild("QOLMinimapBuffBridgeLeftTime");
    assert.equal(foreign.IsValid(), false); assert.notEqual(label, foreign); assert.ok(failures() >= 2);
    assert.equal(label.style.fontSize, "11px");
    assert.match(label.text, /^\d+:\d{2}$/);
    assert.equal(oldLabel.IsValid(), false);
    e.host.SetParent(e.orphan);
    const next = e.map();
    e.clock.advance(700);
    assert.equal(overlay.IsValid(), false);
    const replacement = next.viewport.FindChild("QOLMinimapTimersRoot");
    assert.ok(replacement);
    e.Q.core.FeatureRegistry.disable("ql_minimap_timers");
    e.clock.advance(1);
    assert.equal(replacement.IsValid(), false);
    e.$.CreatePanel = create;
    e.clean();
});

function directTimer(e) {
    e.Q.core.App.shutdown();
    e.clock.advance(1);
    e.configure({ ENABLE_MINIMAP_BUFF_TIMER: 1, ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 1 });
    const config = { view: () => e.Q.core.ConfigStore.view("ql_minimap_timers") };
    const create = () => e.Q.core.FeatureRegistry.getManifest("ql_minimap_timers").create({ events: e.Q.core.EventBus, id: "ql_minimap_timers", config });
    return { feature: create(), create };
}
function createdTimerChildren(overlay) {
    const children = [], queue = overlay.Children();
    while (queue.length) { const panel = queue.shift(); children.push(panel); queue.push(...panel.Children()); }
    return children;
}

test("objective timer hooks cannot construct UI outside their active lifetime and retire every moved child", () => {
    const e = fixture(), { feature } = directTimer(e);
    feature.onSettingsChanged(); assert.equal(e.viewport.FindChild("QOLMinimapTimersRoot"), null);
    feature.onEnable(); const overlay = e.viewport.FindChild("QOLMinimapTimersRoot");
    const children = createdTimerChildren(overlay); assert.equal(children.length, 13);
    const docked = overlay.FindChild("QOLMinimapDockedTimers");
    assert.ok(docked.FindChild("QOLMinimapBuffTimer"));
    assert.ok(docked.FindChild("QOLMinimapRejuvTimer"));
    for (const panel of children) panel.SetParent(e.orphan);
    e.clock.advance(650); for (const panel of children) assert.equal(panel.IsValid(), false, panel.id);
    assert.match(e.viewport.FindChildTraverse("QOLMinimapBuffBridgeLeftTime").text, /^\d+:\d{2}$/);
    const moved = e.viewport.FindChildTraverse("QOLMinimapBuffBridgeRightIcon"); moved.SetParent(e.orphan);
    feature.onDisable(); feature.onSettingsChanged(); e.clock.advance(650);
    assert.equal(moved.IsValid(), false); assert.equal(e.viewport.FindChild("QOLMinimapTimersRoot"), null);
    assert.equal(e.renderer.IsValid(), true); assert.equal(e.viewport.IsValid(), true); e.clean();
});

test("objective timers keep partial construction hidden and retire its moved children", () => {
    const e = fixture(), { feature } = directTimer(e), create = e.$.CreatePanel; let reject = true;
    e.$.CreatePanel = (...args) => {
        if (args[2] === "QOLMinimapBuffBridgeRightTime" && reject) throw Error("modeled late label");
        return create(...args);
    };
    feature.onEnable(); const overlay = e.viewport.FindChild("QOLMinimapTimersRoot");
    assert.equal(overlay.BHasClass("qol-hidden"), true);
    assert.equal(overlay.FindChildTraverse("QOLMinimapBuffBridgeRightTime"), null);
    const moved = overlay.FindChildTraverse("QOLMinimapBuffBridgeLeftIcon"); moved.SetParent(e.orphan);
    reject = false; e.clock.advance(650); assert.equal(moved.IsValid(), false);
    assert.equal(overlay.BHasClass("qol-hidden"), false);
    assert.match(overlay.FindChildTraverse("QOLMinimapBuffBridgeRightTime").text, /^\d+:\d{2}$/);
    feature.onDisable(); e.clock.advance(20); assert.equal(overlay.IsValid(), false); e.$.CreatePanel = create; e.clean();
});

test("objective timers wait for queued previous trees during immediate re-enable", () => {
    const e = fixture(), { feature, create } = directTimer(e); feature.onEnable();
    const previous = e.viewport.FindChild("QOLMinimapTimersRoot"); feature.onDisable();
    const next = create(); next.onEnable(); next.onSettingsChanged(); assert.equal(previous.visible, false);
    e.clock.advance(650); assert.equal(previous.IsValid(), false);
    const current = e.viewport.FindChild("QOLMinimapTimersRoot"); assert.ok(current); assert.notEqual(current, previous);
    assert.equal(current.BHasClass("qol-hidden"), false); assert.equal(e.viewport.Children().filter(panel => panel.id === current.id).length, 1);
    next.onDisable(); e.clock.advance(20); assert.equal(current.IsValid(), false); e.clean();
});

test("objective timers release a living HUD and loading roots before rebinding current native clocks", () => {
    const e = fixture(), { feature } = directTimer(e); feature.onEnable();
    const previous = e.viewport.FindChild("QOLMinimapTimersRoot"), moved = previous.FindChildTraverse("QOLMinimapRejuvTime");
    moved.SetParent(e.orphan);
    e.doc.root = e.add(null, "LoadingRoot"); const fake = e.add(e.doc.root, "minimap_container");
    feature.onSettingsChanged(); e.clock.advance(350);
    assert.equal(previous.IsValid(), false); assert.equal(moved.IsValid(), false);
    assert.equal(fake.FindChild("QOLMinimapTimersRoot"), null); assert.equal(e.root.IsValid(), true);
    e.doc.root = e.add(null, "Hud", "CitadelHud");
    const core = e.add(e.doc.root, ""); core.AddClass("HudCore");
    const top = e.add(core, "TopBar"); gameClock(e.$, top).text = "12:00";
    const gameplay = e.add(core, "gameplay_hud"), clamp = e.add(gameplay, ""); clamp.AddClass("clamp_width");
    const host = e.add(clamp, "minimap_persp"), viewport = e.add(host, "minimap_container");
    const inner = e.add(viewport, "HudMinimapContainer"); e.add(inner, "hud_minimap");
    e.clock.advance(650); const current = viewport.FindChild("QOLMinimapTimersRoot");
    assert.ok(current); assert.equal(current.FindChildTraverse("QOLMinimapBuffBridgeLeftTime").text, "3:00");
    feature.onDisable(); e.clock.advance(20); assert.equal(current.IsValid(), false); e.clean();
});

function localPlayer(e, renderer, degrees, position = "50% 50% 0px") {
    const player = e.add(renderer, ""); player.AddClass("player"); player.AddClass("localplayer");
    player.style.position = position;
    const image = e.add(player, "MainImage", "Image"); image.style.preTransformRotate2d = degrees + "deg";
    return { player, image };
}

function directCompass(e, settings = {}) {
    e.Q.core.App.shutdown();
    e.configure({ ENABLE_COMPASS: 1, ENABLE_COMPASS_SPEED: 1, ...settings });
    let reads = 0;
    const config = { view() { reads++; return e.Q.core.ConfigStore.view("ql_compass"); } };
    const create = () => e.Q.core.FeatureRegistry.getManifest("ql_compass").create({ events: e.Q.core.EventBus, id: "ql_compass", config });
    return { feature: create(), create, reads: () => reads };
}

test("bridge timers follow accepted Spinny rotations between objective polls and ignore retired renderers", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40);
    e.configure({ ENABLE_MINIMAP_BUFF_TIMER: 1, ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 1, MINIMAP_ROTATE_WITH_PLAYER: 1 });
    e.clock.advance(700);
    const left = e.viewport.FindChildTraverse("QOLMinimapBuffBridgeLeftTimer");
    const check = (plate, renderer) => {
        const angle = Number.parseFloat(renderer.style.preTransformRotate2d) * Math.PI / 180;
        assert.ok(Math.abs(Number.parseFloat(plate.style.marginLeft) + 144 * Math.cos(angle)) < 0.01);
        assert.ok(Math.abs(Number.parseFloat(plate.style.marginTop) + 144 * Math.sin(angle)) < 0.01);
        assert.equal(plate.style.preTransformRotate2d, undefined, "labels stay upright");
    };
    check(left, e.renderer);
    source.image.style.preTransformRotate2d = "120deg"; e.clock.advance(50);
    check(left, e.renderer);
    e.host.SetParent(e.orphan); const next = e.map(); localPlayer(e, next.renderer, 10); e.clock.advance(900);
    const current = next.viewport.FindChildTraverse("QOLMinimapBuffBridgeLeftTimer");
    check(current, next.renderer);
    const before = current.style.marginTop;
    e.Q.core.EventBus.emit("ql_compass:minimap_rotation_changed", { panel: e.renderer, degrees: 0 });
    assert.equal(current.style.marginTop, before);
    e.Q.core.FeatureRegistry.disable("ql_minimap_timers"); e.clock.advance(20);
    source.image.style.preTransformRotate2d = "70deg"; e.clock.advance(100);
    assert.equal(current.IsValid(), false);
    e.clean();
});

test("compass translates one tape between graduations and retains heading geometry through wrap and resize", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40);
    const { feature } = directCompass(e, { ENABLE_COMPASS_SPEED: 0 });
    feature.onEnable();
    const root = e.gameplay.FindChild("QOLCompassRoot"), tape = root.FindChildTraverse("QOLCompassTicks");
    let geometryWrites = 0, edgeWrites = 0, classWrites = 0, translations = 0, lookups = 0;
    for (const tick of tape.Children()) {
        tick.style = new Proxy(tick.style, { set(target, key, value) {
            if (key === "opacity") edgeWrites++;
            else geometryWrites++;
            target[key] = value;
            return true;
        } });
        const setClass = tick.SetHasClass;
        tick.SetHasClass = function (name, active) { classWrites++; return setClass.call(this, name, active); };
    }
    tape.style = new Proxy(tape.style, { set(target, key, value) {
        if (key === "transform") translations++;
        target[key] = value; return true;
    } });
    for (const panel of [e.gameplay, root, ...createdTimerChildren(root)]) {
        const find = panel.FindChild;
        panel.FindChild = function (id) { if (id.startsWith("QOLCompass")) lookups++; return find.call(this, id); };
    }
    source.image.style.preTransformRotate2d = "41deg"; e.clock.advance(150);
    assert.equal(geometryWrites, 0, "fractional heading movement must not update tick geometry");
    assert.equal(edgeWrites, 0, "fractional heading movement keeps the same window");
    assert.equal(translations, 1, "one tape transform moves every tick");
    assert.equal(lookups, 0, "the ownership sweep already validated the complete tree");
    const checkGeometry = (heading, stretchX = 100, stretchY = 100) => {
        source.image.style.preTransformRotate2d = heading + "deg"; e.clock.advance(150);
        const shift = /^translateX\(([-\d.]+)px\)$/.exec(tape.style.transform);
        assert.ok(shift, "the tape owns the common fractional shift");
        const unit = heading / 22.5, base = Math.floor(unit), fraction = unit - base;
        const ticks = tape.Children(), shown = ticks.filter(tick => tick.style.opacity === "1.00");
        assert.equal(ticks.length, 20);
        assert.equal(shown.length, 17);
        assert.equal(ticks.filter(tick => tick.style.opacity === "0.00").length, 3);
        shown.forEach((tick, i) => {
            const step = ((base + i - 8) % 16 + 16) % 16, cardinal = step % 4 === 0, major = step % 2 === 0;
            const expected = Math.round(200 * stretchX / 100) / 2 - (cardinal ? 3 : 2) / 2 + (i - 8 - fraction) * 12.5 * stretchX / 100;
            assert.ok(Math.abs(parseFloat(tick.style.x) + Number(shift[1]) - expected) < 0.006, `tick ${i} at ${heading}°`);
            assert.equal(tick.BHasClass("Major"), major); assert.equal(tick.BHasClass("Cardinal"), cardinal);
            assert.equal(tick.style.height, Math.max(4, Math.round((cardinal ? 34 : major ? 24 : 16) * stretchY / 100)) + "px");
        });
    };
    checkGeometry(44); checkGeometry(45);
    assert.equal(edgeWrites, 2, "crossing one graduation switches only the entering and leaving ticks");
    for (const heading of [90, 359, 0, 1, 22.5, 0, 359]) checkGeometry(heading);
    assert.equal(geometryWrites, 0, "crossing graduations keeps fixed heights and positions");
    assert.equal(classWrites, 0, "crossing graduations keeps fixed tick classes");
    e.Q.core.ConfigStore.set("ql_compass", "COMPASS_STRETCH_X", 133);
    e.Q.core.ConfigStore.set("ql_compass", "COMPASS_STRETCH_Y", 175);
    feature.onSettingsChanged(); checkGeometry(22.5, 133, 175);
    assert.match(readStyleSource("panorama/styles/features/ql_feat_compass.css"), /#QOLCompassTicks\s*\{[^}]*overflow:\s*noclip;/,
        "the stationary compass box must clip the translated tape, not the moving tape itself");
    feature.onDisable(); e.clean();
});

test("compass retries a rejected tape transform before caching the heading", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40), { feature } = directCompass(e);
    feature.onEnable();
    const tape = e.gameplay.FindChild("QOLCompassRoot").FindChildTraverse("QOLCompassTicks");
    const failed = onceFailStyle(tape, "transform");
    source.image.style.preTransformRotate2d = "41deg"; e.clock.advance(150);
    assert.ok(failed() >= 2, "an incomplete tape shift must retry at the same heading");
    assert.match(tape.style.transform, /^translateX\(/);
    feature.onDisable(); e.clean();
});

test("compass restores the tick window if a rejected translation is followed by its previous heading", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40), { feature } = directCompass(e);
    feature.onEnable();
    const tape = e.gameplay.FindChild("QOLCompassRoot").FindChildTraverse("QOLCompassTicks");
    const first = tape.FindChild("QOLCompassTick1"), entering = tape.FindChild("QOLCompassTick18");
    const previousShift = tape.style.transform, failed = onceFailStyle(tape, "transform");
    assert.equal(first.style.opacity, "1.00"); assert.equal(entering.style.opacity, "0.00");
    source.image.style.preTransformRotate2d = "46deg"; e.clock.advance(50);
    assert.equal(failed(), 1);
    assert.equal(first.style.opacity, "0.00"); assert.equal(entering.style.opacity, "1.00");
    source.image.style.preTransformRotate2d = "40deg"; e.clock.advance(50);
    assert.equal(first.style.opacity, "1.00"); assert.equal(entering.style.opacity, "0.00");
    assert.equal(tape.style.transform, previousShift);
    feature.onDisable(); e.clean();
});

test("compass retries an incomplete edge update at the same heading", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40), { feature } = directCompass(e);
    feature.onEnable();
    const tape = e.gameplay.FindChild("QOLCompassRoot").FindChildTraverse("QOLCompassTicks");
    const entering = tape.FindChild("QOLCompassTick18"), failed = onceFailStyle(entering, "opacity");
    source.image.style.preTransformRotate2d = "46deg"; e.clock.advance(50);
    assert.equal(failed(), 1);
    assert.equal(entering.style.opacity, "0.00");
    e.clock.advance(50);
    assert.equal(failed(), 2);
    assert.equal(entering.style.opacity, "1.00");
    assert.equal(tape.Children().filter(tick => tick.style.opacity === "1.00").length, 17);
    feature.onDisable(); e.clean();
});

for (const className of ["QOLCompassTick", "Major", "Cardinal"]) test(`compass retries rejected ${className} before retaining the tape layout`, () => {
    const e = fixture(); localPlayer(e, e.renderer, 0);
    const { feature } = directCompass(e), create = e.$.CreatePanel;
    let attempts = 0;
    e.$.CreatePanel = (...args) => {
        const panel = create(...args), set = panel.SetHasClass;
        if (panel.id === "QOLCompassTick0") panel.SetHasClass = function (name, active) {
            if (name === className && active && attempts++ === 0) return;
            return set.call(this, name, active);
        };
        return panel;
    };
    feature.onEnable(); e.clock.advance(200);
    assert.ok(attempts >= 2);
    const tick = e.gameplay.FindChild("QOLCompassRoot").FindChildTraverse("QOLCompassTick0");
    assert.equal(tick.BHasClass(className), true);
    feature.onDisable(); e.clean();
});

test("compass owns every moved tick/readout child and contains inactive settings hooks", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40), { feature, reads } = directCompass(e);
    feature.onSettingsChanged(); assert.equal(e.gameplay.FindChild("QOLCompassRoot"), null);
    feature.onEnable();
    const compass = e.gameplay.FindChild("QOLCompassRoot"), speed = e.gameplay.FindChild("QOLSpeedRoot");
    const children = [...createdTimerChildren(compass), ...createdTimerChildren(speed)]; assert.equal(children.length, 28);
    for (const panel of children) panel.SetParent(e.orphan);
    e.clock.advance(150); for (const panel of children) assert.equal(panel.IsValid(), false, panel.id);
    assert.equal(compass.FindChildTraverse("QOLCompassDegree").text, "40°");
    e.clock.advance(1500); assert.equal(reads(), 2, "idle settings derivation is independent of native sampling");
    const moved = compass.FindChildTraverse("QOLCompassTick0"); moved.SetParent(e.orphan);
    feature.onDisable(); feature.onSettingsChanged(); e.clock.advance(150);
    assert.equal(moved.IsValid(), false); assert.equal(compass.IsValid(), false); assert.equal(speed.IsValid(), false);
    assert.equal(e.gameplay.FindChild("QOLCompassRoot"), null); assert.equal(source.image.style.preTransformRotate2d, "40deg"); e.clean();
});

test("compass reconciles its tick siblings in one snapshot and repairs a moved tick", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40), { feature } = directCompass(e);
    feature.onEnable();
    const compass = e.gameplay.FindChild("QOLCompassRoot");
    const ticks = compass.FindChildTraverse("QOLCompassTicks");
    let siblingSearches = 0;
    const findChild = ticks.FindChild;
    ticks.FindChild = function (id) { siblingSearches++; return findChild.call(this, id); };
    const old = findChild.call(ticks, "QOLCompassTick8");
    const oldX = old.style.x;
    old.SetParent(e.orphan);
    source.image.style.preTransformRotate2d = "90deg";
    e.clock.advance(150);
    const replacement = findChild.call(ticks, "QOLCompassTick8");
    assert.ok(replacement);
    assert.notEqual(replacement, old);
    assert.equal(old.IsValid(), false);
    assert.equal(replacement.BHasClass("QOLCompassTick"), true);
    assert.equal(replacement.style.x, oldX, "replacement receives the same fixed geometry");
    assert.equal(replacement.style.opacity, "1.00", "replacement enters the current window");
    assert.equal(compass.FindChildTraverse("QOLCompassDegree").text, "90°");
    assert.equal(siblingSearches, 0, "tick reconciliation must not scan the same sibling list once per tick");
    feature.onDisable(); e.clock.advance(150); e.clean();
});

for (const id of ["QOLCompassDegree", "QOLCompassNeedle", "QOLSpeedLabel"]) {
    test("compass restores one missing overlay child: " + id, () => {
        const e = fixture();
        const source = localPlayer(e, e.renderer, 40);
        const { feature } = directCompass(e);
        feature.onEnable();
        const previous = e.gameplay.FindChildTraverse(id);
        assert.ok(previous);
        previous.DeleteAsync(0);
        source.image.style.preTransformRotate2d = "90deg";
        e.clock.advance(150);
        const replacement = e.gameplay.FindChildTraverse(id);
        assert.ok(replacement, "the remaining overlay roots must not conceal a missing child");
        assert.notEqual(replacement, previous);
        assert.equal(e.gameplay.FindChildTraverse("QOLCompassDegree").text, "90°");
        feature.onDisable();
        e.clock.advance(20);
        e.clean();
    });
}

test("compass rapid re-enable waits for both queued trees without reviving their former panels", () => {
    const e = fixture(); localPlayer(e, e.renderer, 45); const { feature, create } = directCompass(e);
    feature.onEnable(); const compass = e.gameplay.FindChild("QOLCompassRoot"), speed = e.gameplay.FindChild("QOLSpeedRoot");
    feature.onDisable(); const next = create(); next.onEnable(); next.onSettingsChanged();
    assert.equal(compass.visible, false); assert.equal(speed.visible, false);
    e.clock.advance(150); assert.equal(compass.IsValid(), false); assert.equal(speed.IsValid(), false);
    assert.equal(e.gameplay.Children().filter(panel => panel.id === "QOLCompassRoot").length, 1);
    assert.equal(e.gameplay.Children().filter(panel => panel.id === "QOLSpeedRoot").length, 1);
    assert.equal(e.gameplay.FindChildTraverse("QOLCompassDegree").text, "45°");
    next.onDisable(); e.clock.advance(20); e.clean();
});

test("compass partial tree construction hides both readouts and recovers independently of native rotation", () => {
    const e = fixture(); localPlayer(e, e.renderer, 40);
    const { feature } = directCompass(e, { MINIMAP_ROTATE_WITH_PLAYER: 1 }), create = e.$.CreatePanel; let reject = true;
    e.$.CreatePanel = (...args) => {
        if (args[2] === "QOLCompassTick0" && reject) throw Error("modeled pending tick");
        return create(...args);
    };
    feature.onEnable(); const compass = e.gameplay.FindChild("QOLCompassRoot"), speed = e.gameplay.FindChild("QOLSpeedRoot");
    assert.equal(compass.style.visibility, "collapse"); assert.equal(speed.style.visibility, "collapse");
    assert.equal(compass.FindChildTraverse("QOLCompassTick0"), null); assert.ok(e.renderer.style.preTransformRotate2d);
    reject = false; e.clock.advance(150); assert.equal(compass.style.visibility, "visible"); assert.equal(speed.style.visibility, "visible");
    assert.equal(compass.FindChildTraverse("QOLCompassDegree").text, "40°");
    feature.onDisable(); e.clock.advance(20); assert.equal(e.renderer.style.preTransformRotate2d, undefined); e.$.CreatePanel = create; e.clean();
});

test("compass waits for gameplay and releases living old HUD/native rotation before binding new sources", () => {
    const e = fixture(); localPlayer(e, e.renderer, 40);
    const external = e.add(null, "RetiredGameplay"), core = e.gameplay.GetParent(); e.gameplay.SetParent(external);
    const { feature } = directCompass(e, { MINIMAP_ROTATE_WITH_PLAYER: 1, MINIMAP_FLIP: 1 }); feature.onEnable();
    assert.equal(e.root.FindChildTraverse("QOLCompassRoot"), null); e.gameplay.SetParent(core); e.clock.advance(1200);
    const compass = e.gameplay.FindChild("QOLCompassRoot"); assert.ok(compass); assert.ok(e.renderer.style.preTransformRotate2d);
    e.doc.root = e.add(null, "LoadingRoot"); e.add(e.doc.root, "gameplay_hud"); e.clock.advance(150);
    assert.equal(compass.IsValid(), false); assert.equal(e.doc.root.FindChild("QOLCompassRoot"), null);
    assert.equal(e.renderer.style.preTransformRotate2d, undefined); assert.equal(e.renderer.BHasClass("qol_minimap_flip_active"), false);
    e.doc.root = e.add(null, "Hud", "CitadelHud");
    const nextCore = e.add(e.doc.root, ""); nextCore.AddClass("HudCore"); const gameplay = e.add(nextCore, "gameplay_hud");
    const clamp = e.add(gameplay, ""); clamp.AddClass("clamp_width"); const host = e.add(clamp, "minimap_persp");
    const viewport = e.add(host, "minimap_container"), inner = e.add(viewport, "HudMinimapContainer"), renderer = e.add(inner, "hud_minimap");
    localPlayer(e, renderer, 60); feature.onSettingsChanged();
    assert.equal(gameplay.FindChildTraverse("QOLCompassDegree").text, "60°");
    assert.equal(gameplay.FindChildTraverse("QOLSpeedLabel").text, "--"); assert.equal(renderer.style.preTransformRotate2d, "30.00deg");
    e.clock.advance(150); assert.equal(gameplay.FindChildTraverse("QOLSpeedLabel").text, "0");
    assert.equal(renderer.BHasClass("qol_minimap_flip_active"), false, "spin rotation already includes the configured flip");
    e.Q.core.ConfigStore.set("ql_compass", "MINIMAP_ROTATE_WITH_PLAYER", false); feature.onSettingsChanged();
    assert.equal(renderer.BHasClass("qol_minimap_flip_active"), true); assert.equal(e.root.IsValid(), true);
    feature.onDisable(); e.clock.advance(20); assert.equal(renderer.style.preTransformRotate2d, undefined);
    assert.equal(renderer.BHasClass("qol_minimap_flip_active"), false); e.clean();
});

test("compass preserves native rotation until Spinny Mode owns it and retries failed rotation", () => {
    const e = fixture();
    e.renderer.style.preTransformRotate2d = "17deg";
    localPlayer(e, e.renderer, 20);
    e.configure({ ENABLE_COMPASS: 1, MINIMAP_ROTATE_WITH_PLAYER: 0, MINIMAP_FLIP: 0 });
    e.clock.advance(200);
    assert.equal(e.renderer.style.preTransformRotate2d, "17deg");
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "20°");
    const failures = onceFailStyle(e.renderer, "preTransformRotate2d");
    e.configure({ MINIMAP_ROTATE_WITH_PLAYER: 1 });
    e.clock.advance(150);
    assert.ok(failures() >= 2);
    assert.ok(Number.parseFloat(e.renderer.style.preTransformRotate2d) < 0, "the established rotation smoothing advances after the failed write");
    e.clock.advance(1000);
    assert.equal(e.renderer.style.preTransformRotate2d, "-110.00deg");
    e.configure({ MINIMAP_ROTATE_WITH_PLAYER: 0 });
    assert.equal(e.renderer.style.preTransformRotate2d, undefined);
    e.clean();
});

test("static minimap Flip retries native overwrites and rejected retirement without a heading source", () => {
    const e = fixture();
    const { feature } = directCompass(e, { ENABLE_COMPASS: 0, ENABLE_COMPASS_SPEED: 0,
        MINIMAP_ROTATE_WITH_PLAYER: 0, MINIMAP_FLIP: 1 });
    feature.onEnable();
    assert.equal(e.renderer.style.preTransformRotate2d, "180.00deg");
    e.renderer.style.preTransformRotate2d = "0deg";
    e.clock.advance(100);
    assert.equal(e.renderer.style.preTransformRotate2d, "180.00deg");
    const clear = e.renderer.ClearPropertyFromCode.bind(e.renderer);
    let reject = true;
    e.renderer.ClearPropertyFromCode = key => key === "pre-transform-rotate2d" && reject ? false : clear(key);
    feature.onDisable();
    assert.equal(e.renderer.style.preTransformRotate2d, "180.00deg");
    reject = false; e.clock.advance(700);
    assert.equal(e.renderer.style.preTransformRotate2d, undefined);
    assert.equal(e.renderer.BHasClass("qol_minimap_flip_active"), false);
    e.clean();
});

test("compass rebinds replaced native map and local-player sources without carrying old motion", () => {
    const e = fixture();
    const first = localPlayer(e, e.renderer, 120, "10% 10% 0px");
    e.configure({ ENABLE_COMPASS: 1, ENABLE_COMPASS_SPEED: 1, MINIMAP_ROTATE_WITH_PLAYER: 1, MINIMAP_FLIP: 1 });
    e.clock.advance(250);
    first.player.SetParent(e.orphan);
    localPlayer(e, e.renderer, 40, "80% 80% 0px");
    e.clock.advance(100);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "40°");
    assert.equal(e.root.FindChildTraverse("QOLSpeedLabel").text, "--", "new player starts a new position sample window");
    e.host.SetParent(e.orphan);
    const replacement = e.map(); localPlayer(e, replacement.renderer, 90);
    e.clock.advance(250);
    assert.equal(e.renderer.style.preTransformRotate2d, undefined);
    assert.ok(replacement.renderer.style.preTransformRotate2d);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "90°");
    e.clean();
});

test("compass speed regression, quantization and calibration survive the module rewrite", () => {
    const e = fixture();
    const source = localPlayer(e, e.renderer, 10);
    e.configure({ ENABLE_COMPASS_SPEED: 1 });
    e.clock.advance(80);
    for (let i = 1; i <= 60; i++) {
        source.player.style.position = 50 + i * 0.5 + "% 50% 0px";
        e.clock.advance(50);
    }
    assert.equal(e.root.FindChildTraverse("QOLSpeedLabel").text, "2120");
    e.clean();
});

test("compass keeps active-cone priority without inspecting a later local-player fallback", () => {
    const e = fixture(), cone = localPlayer(e, e.renderer, 70);
    cone.player.AddClass("active"); cone.player.AddClass("client_cone_fov");
    const fallback = localPlayer(e, e.renderer, 20);
    const hasClass = fallback.player.BHasClass;
    let fallbackReads = 0;
    fallback.player.BHasClass = name => {
        if (name === "player") fallbackReads++;
        return hasClass.call(fallback.player, name);
    };
    const { feature } = directCompass(e); feature.onEnable(); e.clock.advance(1000);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "70°");
    assert.equal(fallbackReads, 0, "a later unused fallback needs no native class reads");
    cone.player.SetParent(e.orphan); e.clock.advance(300);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "20°");
    assert.ok(fallbackReads > 0, "fallback remains available after preferred source loss");
    assert.equal(fallback.player.IsValid(), true);
    feature.onDisable(); e.clean();
});

test("compass layout and tick writes retry and follow a replaced overlay parent", () => {
    const e = fixture();
    localPlayer(e, e.renderer, 120);
    const create = e.$.CreatePanel;
    let failures;
    e.$.CreatePanel = (...args) => {
        const panel = create(...args);
        if (panel.id === "QOLCompassTick0" && !failures) failures = onceFailStyle(panel, "height");
        return panel;
    };
    e.configure({ ENABLE_COMPASS: 1, COMPASS_SCALE: 130, COMPASS_STRETCH_X: 150, COMPASS_STRETCH_Y: 175 });
    e.clock.advance(200);
    assert.ok(failures() >= 2);
    const old = e.gameplay.FindChild("QOLCompassRoot");
    assert.equal(old.style.uiScale, "130%");
    assert.equal(old.FindChild("QOLCompassBox").style.width, "300px");
    const failed = onceFailStyle(old, "uiScale");
    e.configure({ COMPASS_SCALE: 140 }); e.clock.advance(150);
    assert.ok(failed() >= 2); assert.equal(old.style.uiScale, "140%");
    const core = e.gameplay.GetParent();
    e.gameplay.SetParent(e.orphan);
    const gameplay = e.add(core, "gameplay_hud");
    const clamp = e.add(gameplay, ""); clamp.AddClass("clamp_width");
    e.host.SetParent(clamp);
    e.clock.advance(1200);
    assert.equal(old.IsValid(), false);
    assert.equal(gameplay.FindChild("QOLCompassRoot").style.uiScale, "140%");
    e.$.CreatePanel = create;
    e.clean();
});

test("map modules bound absent native discovery and recover when sources mount", () => {
    const e = fixture({ boot: false });
    e.configure({ ENABLE_MINIMAP_BUFF_TIMER: 0, ENABLE_MINIMAP_REJUV_TIMER: 0 });
    for (const id of e.Q.core.FeatureRegistry.getEnabledIds()) if (id !== "ql_minimap_runtime") e.Q.core.FeatureRegistry.disable(id);
    e.host.DeleteAsync(0); e.clock.advance(1);
    const original = e.root.FindChildTraverse;
    const counts = new Map();
    const tracked = new Set(["hud_minimap", "minimap_container", "minimap_persp", "map_render", "MainImage"]);
    e.root.FindChildTraverse = function(id) {
        if (tracked.has(id)) counts.set(id, (counts.get(id) || 0) + 1);
        return original.call(this, id);
    };
    e.configure({ ENABLE_COMPASS: 1, MINIMAP_ROTATE_WITH_PLAYER: 1, ENABLE_MINIMAP_BUFF_TIMER: 1, MINIMAP_SMALL_SIZE: 600 });
    e.clock.advance(3200);
    for (const [id, count] of counts) assert.ok(count <= 15, id + " full discovery exceeded bounded retry: " + count);
    assert.equal(counts.get("MainImage") || 0, 0, "heading sources stay inside a resolved minimap");
    const replacement = e.map(); localPlayer(e, replacement.renderer, 75);
    e.clock.advance(1400);
    assert.equal(replacement.host.style.uiScale, "100%"); assert.equal(replacement.viewport.style.uiScale, "150%");
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "75°");
    assert.ok(replacement.viewport.FindChild("QOLMinimapTimersRoot"));
    e.root.FindChildTraverse = original;
    e.clean();
});

test("timer and compass rapid disable/re-enable retires old callbacks and recreates one owned overlay", () => {
    const e = fixture();
    localPlayer(e, e.renderer, 45);
    e.configure({ ENABLE_COMPASS: 1, ENABLE_MINIMAP_BUFF_TIMER: 1 });
    e.clock.advance(250);
    e.configure({ ENABLE_COMPASS: 0, ENABLE_MINIMAP_BUFF_TIMER: 0 });
    e.configure({ ENABLE_COMPASS: 1, ENABLE_MINIMAP_BUFF_TIMER: 1 });
    e.clock.advance(700);
    assert.equal(e.gameplay.Children().filter(panel => panel.id === "QOLCompassRoot").length, 1);
    assert.equal(e.viewport.Children().filter(panel => panel.id === "QOLMinimapTimersRoot").length, 1);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "45°");
    assert.equal(e.viewport.FindChild("QOLMinimapTimersRoot").BHasClass("qol-hidden"), false);
    e.clean();
});

test("compass resumes the same heading after its image is unavailable", () => {
    const e = fixture();
    const source = localPlayer(e, e.renderer, 40);
    e.configure({ ENABLE_COMPASS: 1 }); e.clock.advance(200);
    source.image.SetParent(e.orphan); e.clock.advance(150);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "N/A");
    source.image.SetParent(source.player); e.clock.advance(150);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "40°");
    e.clean();
});

for (const property of ["preTransformRotate2d", "transform"]) test(`compass reads native ${property} once per heading observation`, () => {
    const e = fixture();
    const source = localPlayer(e, e.renderer, 40);
    const { feature } = directCompass(e, { ENABLE_COMPASS_SPEED: 1, MINIMAP_ROTATE_WITH_PLAYER: 1 });
    let degrees = 40, reads = 0;
    Object.defineProperty(source.image.style, "preTransformRotate2d", {
        configurable: true,
        get() { reads++; return property === "transform" ? `rotateZ(${degrees}deg)` : degrees + "deg"; }
    });
    feature.onEnable();
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "40°");
    assert.equal(e.renderer.style.preTransformRotate2d, "-130.00deg");
    assert.equal(reads, 1, "compass and rotation share one native heading observation");
    const hasClass = source.player.BHasClass.bind(source.player);
    let playerChecks = 0;
    source.player.BHasClass = name => { if (name === "player") playerChecks++; return hasClass(name); };
    e.clock.advance(100);
    assert.equal(playerChecks, reads - 1, "speed uses the same marker selection as the heading");
    degrees = 75;
    e.clock.advance(1200);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "75°");
    assert.ok(Math.abs(parseFloat(e.renderer.style.preTransformRotate2d) + 165) < 0.02, "rotation converges on the changed native heading");
    feature.onDisable(); e.clean();
});

test("compass keeps settled layout out of live heading ticks", () => {
    const e = fixture(), source = localPlayer(e, e.renderer, 40);
    const { feature } = directCompass(e);
    const ids = new Set(["QOLCompassRoot", "QOLCompassBox", "QOLCompassReadout", "QOLCompassDegree", "QOLSpeedRoot", "QOLSpeedLabel"]);
    const sync = e.Q.core.panel.syncStyles;
    let layoutCalls = 0;
    e.Q.core.panel.syncStyles = (panel, styles, signature) => {
        if (ids.has(panel?.id)) layoutCalls++;
        return sync(panel, styles, signature);
    };
    feature.onEnable();
    assert.equal(layoutCalls, 6);
    const gameplayChildren = e.gameplay.Children.bind(e.gameplay);
    let snapshots = 0;
    e.gameplay.Children = () => { snapshots++; return gameplayChildren(); };
    e.clock.advance(500);
    source.image.style.preTransformRotate2d = "75deg";
    e.clock.advance(500);
    assert.equal(e.root.FindChildTraverse("QOLCompassDegree").text, "75°");
    assert.equal(layoutCalls, 6, "live ticks don't reconcile settled layout styles");
    assert.ok(snapshots <= 3, "live ticks only enumerate siblings on full ownership checks");
    e.Q.core.ConfigStore.set("ql_compass", "COMPASS_SCALE", 125);
    feature.onSettingsChanged(); e.clock.advance(150);
    assert.equal(e.root.FindChildTraverse("QOLCompassRoot").style.uiScale, "125%");
    assert.equal(layoutCalls, 12, "settings reconcile the new layout once");
    feature.onDisable(); e.clean();
});
