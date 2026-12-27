// Viewport presentation remains with geometry.js; created overlay IDs are QOL-only.
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const U = Q.utils;
    const id = "ql_minimap_runtime";
    const rangeClass = "QOLScaledMinimapRanges";
    const transparentBackground = { backgroundColor: "rgba(0, 0, 0, 0)" };
    const hiddenBackground = { opacity: "0" };
    Q.core.FeatureRegistry.register({
        id,
        enabledByDefault: true,
        settings: [
            ...Q.presentation.stateSettings("ql_minimap_runtime"),
            { key: "ENABLE_ALT_ZOOM", type: "toggle" },
            { key: "ENABLE_TAB_ZOOM", type: "toggle" },
            { key: "MINIMAP_BASE_OPACITY", type: "slider" },
            { key: "MINIMAL_MINIMAP", type: "toggle" },
            { key: "MINIMAL_MINIMAP_OPACITY", type: "slider" },
            { key: "MINIMAP_SMALL_SIZE", type: "slider" },
            { key: "MINIMAP_FIXED_ICON_SIZE", type: "toggle" },
            { key: "MINIMAP_X_OFFSET", type: "number" },
            { key: "MINIMAP_Y_OFFSET", type: "number" },
            { key: "MINIMAP_LARGE_SIZE_ALT", type: "slider" },
            { key: "MINIMAP_LARGE_SIZE_TAB", type: "slider" },
            { key: "ZOOM_X_OFFSET_ALT", type: "number" },
            { key: "ZOOM_Y_OFFSET_ALT", type: "number" },
            { key: "ZOOM_X_OFFSET_TAB", type: "number" },
            { key: "ZOOM_Y_OFFSET_TAB", type: "number" },
            { key: "ALT_ZOOM_OPACITY", type: "slider" },
            { key: "TAB_ZOOM_OPACITY", type: "slider" },
            { key: "ALT_ZOOM_DRAW_OVER_UI", type: "toggle" },
            { key: "TAB_ZOOM_DRAW_OVER_UI", type: "toggle" },
            { key: "ENABLE_MINIMAP_CRATE_OVERLAY", type: "toggle" },
            { key: "MINIMAP_LOOT_MARKER_SCALE", type: "slider" },
            { key: "MINIMAP_LOOT_OPACITY", type: "slider" },
            { key: "ENABLE_MINIMAP_REM_TUNNELS", type: "toggle" },
            { key: "MINIMAP_REM_TUNNELS_OPACITY", type: "slider" },
            { key: "ENABLE_ALT_ZOOM_REM_TUNNELS", type: "toggle" },
            { key: "ALT_ZOOM_REM_TUNNELS_OPACITY", type: "slider" },
            { key: "ENABLE_TAB_ZOOM_REM_TUNNELS", type: "toggle" },
            { key: "TAB_ZOOM_REM_TUNNELS_OPACITY", type: "slider" },
            { key: "MINIMAP_ICON_COLOR", type: "palette", label: "Map Tint" },
            { key: "MINIMAP_FLIP", type: "toggle", label: "Flip", description: "Rotates the static minimap 180 degrees." },
            { key: "MINIMAP_ROTATE_WITH_PLAYER", type: "toggle", label: "Spinny Mode", description: "Makes the minimap rotate with player view, this is just for fun." },
            { key: "ENABLE_MINIMAP_ELEVATION_MARKERS", type: "toggle", label: "Elevation Markers", description: "Shows relative elevation difference between you and players." }
        ],
        create(ctx) {
            const geometry = Q.features.minimapGeometry.create();
            const owned = new Map();
            const nativeStyles = P.createNativeStyleOwner();
            const tree = P.createOwnedTree();
            let loop = null, viewRefresh = null;
            let active = false, model = null, rootOwner = null;
            let anchor = null, renderer = null, canvas = null, mapRender = null;
            let backgroundImages = [], backgrounds = null, layerCount = 0, nextLayerScan = 0;
            let tunnel = null, crates = null, markers = null;
            let crateReady = false;
            let crateImage = null;
            let shownState = new WeakMap();
            let lastPollSig = null;
            let nextVisCheckMs = 0, cachedHidden = false;

            function scanRendererFlags(startPanel, checkDetail) {
                let midtown = false, underground = false, tunnels = false, detail = false;
                let cur = startPanel;
                for (let depth = 0; P.isAlive(cur) && depth < 32; depth++) {
                    if (!midtown && cur.BHasClass("dl_midtown")) midtown = true;
                    if (!underground && cur.BHasClass("is_underground")) underground = true;
                    if (!tunnels && cur.BHasClass("in_tunnels")) tunnels = true;
                    if (checkDetail && !detail && cur.BHasClass("gDetailView")) detail = true;
                    cur = cur.GetParent();
                }
                return { midtown, underground, tunnels, detail };
            }

            function readModel() {
                const cfg = Q.presentation.captureVisibility(ctx, ctx.config.view());
                const enabled = key => U.IsCfgEnabled(cfg, key);
                const number = (key, fallback, legacy) => {
                    const value = cfg[key] ?? cfg[legacy] ?? fallback;
                    return Q.settings.readNumber(key, value);
                };
                const view = (mode) => {
                    const suffix = mode ? "_" + mode : "";
                    const sizeKey = mode ? "MINIMAP_LARGE_SIZE" + suffix : "MINIMAP_SMALL_SIZE";
                    const size = number(sizeKey, Number(cfg.MINIMAP_SMALL_SIZE) || 400, mode ? "MINIMAP_LARGE_SIZE" : undefined);
                    const x = number(mode ? "ZOOM_X_OFFSET" + suffix : "MINIMAP_X_OFFSET", 0, mode ? "ZOOM_X_OFFSET" : undefined);
                    const y = number(mode ? "ZOOM_Y_OFFSET" + suffix : "MINIMAP_Y_OFFSET", 0, mode ? "ZOOM_Y_OFFSET" : undefined);
                    const opacity = U.NormalizeOpacityNumber(number(mode ? mode + "_ZOOM_OPACITY" : "MINIMAP_BASE_OPACITY", 1), 1);
                    const tunnels = enabled(mode ? "ENABLE_" + mode + "_ZOOM_REM_TUNNELS" : "ENABLE_MINIMAP_REM_TUNNELS");
                    const tunnelOpacity = U.NormalizeOpacityNumber(number(mode ? mode + "_ZOOM_REM_TUNNELS_OPACITY" : "MINIMAP_REM_TUNNELS_OPACITY", 0.75), 0.75);
                    return { size, x, y, opacity, tunnels, tunnelOpacity, zoomed: Boolean(mode), drawOverUi: mode && enabled(mode + "_ZOOM_DRAW_OVER_UI") };
                };
                const minimalOpacity = String(U.NormalizeOpacityNumber(number("MINIMAL_MINIMAP_OPACITY", 0.9), 0.9));
                const iconColor = P.resolvePaletteColor(cfg.MINIMAP_ICON_COLOR);
                return { alt: enabled("ENABLE_ALT_ZOOM"), tab: enabled("ENABLE_TAB_ZOOM"), fixedIcons: enabled("MINIMAP_FIXED_ICON_SIZE"),
                    minimalist: enabled("MINIMAL_MINIMAP"), mapStyles: { opacity: minimalOpacity, brightness: "1.0", washColor: "none" },
                    backgroundStyles: { opacity: minimalOpacity }, canvasStyles: iconColor ? { washColor: iconColor } : {},
                    crateMarkerScale: number("MINIMAP_LOOT_MARKER_SCALE", 100), crateOpacity: number("MINIMAP_LOOT_OPACITY", 1),
                    crates: enabled("ENABLE_MINIMAP_CRATE_OVERLAY"), iconColor,
                    base: view(""), altView: view("ALT"), tabView: view("TAB") };
            }

            function releasePanel(panel) {
                const record = owned.get(panel);
                if (record && P.isAlive(panel)) for (const property of Object.keys(record.styles)) U.ClearStyleSafe(panel, property);
                owned.delete(panel);
            }

            function style(panel, styles) {
                if (!P.isAlive(panel)) return false;
                const previous = owned.get(panel);
                if (previous) for (const property of Object.keys(previous.styles)) {
                    if (!Object.prototype.hasOwnProperty.call(styles, property)) U.ClearStyleSafe(panel, property);
                }
                const sig = P.syncStyles(panel, styles, previous?.sig).sig;
                owned.set(panel, { styles, sig });
                return sig !== null;
            }

            function show(panel, visible) {
                if (!P.isAlive(panel)) return;
                const flag = Boolean(visible);
                if (shownState.get(panel) === flag) return;
                shownState.set(panel, flag);
                P.setClass(panel, "qol-hidden", !flag);
                panel.style.visibility = flag ? "visible" : "collapse";
            }

            function releaseOverlays() {
                tree.clear();
                for (const panel of [tunnel, crates, markers, crateImage]) owned.delete(panel);
                tunnel = crates = markers = null;
                crateImage = null;
                crateReady = false;
                shownState = new WeakMap();
                lastPollSig = null;
            }

            function discover(root, force) {
                const found = geometry.resolve(root, force);
                const nextAnchor = found.viewport;
                if (anchor !== nextAnchor) releaseOverlays();
                if (found.changed) lastPollSig = null;
                anchor = nextAnchor;
                renderer = found.renderer;
                return found.host;
            }

            function needsRender(force, now) {
                const owner = model.minimalist || model.iconColor ? P.findChild(renderer, "MinimapBackgroundTest") : null;
                const count = owner ? owner.GetChildCount() : 0;
                // map_render is optional. Recheck equal-size swaps without enumerating every poll.
                if (!force && owner === backgrounds && count === layerCount && now < nextLayerScan) return false;
                backgrounds = owner;
                layerCount = count;
                nextLayerScan = now + 2000;
                const nextRender = model.minimalist ? P.findChild(owner, "map_render") : null;
                const nextCanvas = model.iconColor ? P.findChild(owner, "canvas") : null;
                const images = model.minimalist && owner ? owner.Children().filter(panel =>
                    panel.BHasClass("backgroundImage1") || panel.BHasClass("backgroundImage2") || panel.BHasClass("backgroundImage3")) : [];
                const changed = force || nextRender !== mapRender || nextCanvas !== canvas || images.length !== backgroundImages.length ||
                    images.some((panel, i) => panel !== backgroundImages[i]);
                mapRender = nextRender;
                canvas = nextCanvas;
                backgroundImages = images;
                if (changed) nativeStyles.retain([renderer, canvas, mapRender, ...images]);
                return changed;
            }

            function ensure(parent, panelId, previous) {
                const panel = tree.child(parent, "Panel", panelId);
                if (previous !== panel) owned.delete(previous);
                return panel;
            }

            function renderTunnel(view) {
                if (!view.tunnels) { P.setClass(tunnel, "tunnel_locked_on", false); show(tunnel, false); return; }
                tunnel = ensure(anchor, "tunnel_overlay", tunnel);
                const ready = style(tunnel, { opacity: view.tunnelOpacity.toFixed(2) });
                P.setClass(tunnel, "tunnel_locked_on", ready);
                show(tunnel, ready);
            }

            function renderCrates(model, blocked) {
                if (!model.crates || blocked) {
                    show(crates, false); return;
                }
                const next = tree.child(renderer, "Panel", "minimap_overlay_root", {
                    "require-composition-layer": "true",
                    "always-cache-composition-layer": "true"
                });
                if (next !== crates) {
                    for (const panel of [crates, markers, crateImage]) owned.delete(panel);
                    crates = next; markers = crateImage = null; crateReady = false;
                }
                const nextMarkers = ensure(crates, "minimap_markers", markers);
                if (nextMarkers !== markers) {
                    for (const panel of [markers, crateImage]) owned.delete(panel);
                    markers = nextMarkers; crateImage = null; crateReady = false;
                }
                if (!P.isAlive(markers)) { show(crates, false); return; }
                if (!style(crates, { zIndex: "1", opacity: String(model.crateOpacity) })) { show(crates, false); return; }
                if (!crateReady) {
                    crateImage = ensure(markers, "QOLMinimapCrateImage", crateImage);
                    if (!P.isAlive(crateImage)) { show(crates, false); return; }
                    const suffix = model.crateMarkerScale === 100 ? "" : "_" + model.crateMarkerScale;
                    crateReady = style(crateImage, { width: "100%", height: "100%", backgroundSize: "100% 100%",
                        backgroundRepeat: "no-repeat", backgroundImage: 'url("s2r://panorama/images/qollock/minimap_references_crates' + suffix + '.vsvg")' });
                }
                show(crates, crateReady);
            }

            function renderNativeDecoration(view, midtown, underground, tunnels) {
                const minimalist = model.minimalist;
                nativeStyles.apply(renderer, minimalist ? transparentBackground : {},
                    { minimalist_minimap_active: minimalist, [rangeClass]: Math.abs(view.size - 400) >= 0.5 });
                nativeStyles.apply(mapRender, minimalist ? model.mapStyles : {});
                for (const image of backgroundImages) {
                    const hidden = midtown && (image.BHasClass("backgroundImage1") ? underground || tunnels :
                        image.BHasClass("backgroundImage2") ? !underground : !tunnels);
                    nativeStyles.apply(image, hidden ? hiddenBackground : model.backgroundStyles);
                }
                nativeStyles.apply(canvas, model.canvasStyles);
            }

            function syncLoop(needsPoll) {
                if (needsPoll) {
                    if (!loop && active) loop = Q.core.Scheduler.createPollLoop(() => update(false), 0.5, id);
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update(force = true) {
                if (!active || !model) return;
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) { releasePresentation(); rootOwner = root; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) {
                    releasePresentation(); syncLoop(false); return;
                }
                const host = discover(root, force);
                if (!P.isAlive(host)) {
                    releasePresentation();
                    syncLoop(true);
                    return;
                }
                const flags = scanRendererFlags(P.isAlive(renderer) ? renderer : host, model.alt);
                const alt = model.alt && (flags.detail || Q.core.hud.isClassActive("gDetailView"));
                const view = alt ? model.altView : model.tab && Q.core.hud.isScoreboardOpen(root, host) ? model.tabView : model.base;
                const now = U.PerfNowMs();
                const visibilityFresh = force || now >= nextVisCheckMs;
                const midtown = flags.midtown;
                const underground = midtown && flags.underground;
                const tunnels = midtown && flags.tunnels;
                const hideout = Q.core.hud.isInHideout(rootOwner);
                const streetBrawl = Boolean(Q.isStreetBrawlModeActive?.(rootOwner));
                const pollSig = `${midtown ? 1 : 0}|${underground ? 1 : 0}|${tunnels ? 1 : 0}|${hideout ? 1 : 0}|${streetBrawl ? 1 : 0}|${view === model.altView ? 2 : view === model.tabView ? 1 : 0}`;
                const refreshView = force || lastPollSig !== pollSig || (!crateReady && model.crates && !hideout && !streetBrawl);
                const hidden = visibilityFresh || refreshView
                    ? Q.presentation.shouldHide("minimap", Q.presentation.visibilityConfig(ctx), rootOwner) : cachedHidden;
                if (visibilityFresh || refreshView) nextVisCheckMs = now + 1500;
                if (needsRender(refreshView || hidden !== cachedHidden, now)) {
                    cachedHidden = hidden;
                    geometry.apply(view, model.fixedIcons, hidden);
                    renderNativeDecoration(view, midtown, underground, tunnels);
                    renderTunnel(view);
                    renderCrates(model, hideout || streetBrawl);
                    lastPollSig = pollSig;
                }
                // Hideout exit, late layers and Midtown floor changes can arrive without a HUD event.
                syncLoop(Boolean(hideout || (model.minimalist && (midtown || !backgroundImages.length))));
            }

            function queueViewRefresh() {
                if (active && !viewRefresh) viewRefresh = Q.core.Scheduler.scheduleOnce(() => {
                    viewRefresh = null;
                    update();
                }, 0, id);
            }
            function detailViewRefresh() { if (model?.alt) queueViewRefresh(); }

            function release() {
                active = false;
                ctx.events?.off("engine:scoreboard_toggle", queueViewRefresh);
                ctx.events?.off("engine:detail_view_changed", detailViewRefresh);
                ctx.events?.off("engine:game_state_changed", update);
                syncLoop(false);
                Q.core.Scheduler.cancelAllForFeature(id);
                viewRefresh = null;
                releasePresentation(); tree.dispose(); model = rootOwner = null;
            }

            function releasePresentation() {
                geometry.release();
                nativeStyles.clear();
                for (const panel of owned.keys()) releasePanel(panel);
                releaseOverlays();
                anchor = renderer = canvas = mapRender = backgrounds = null;
                backgroundImages = [];
                lastPollSig = null;
                nextVisCheckMs = 0;
            }

            function refresh() {
                if (!active) return;
                const previousScale = model?.crateMarkerScale;
                model = readModel();
                if (previousScale !== model.crateMarkerScale) crateReady = false;
                lastPollSig = null;
                update();
            }

            return Q.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events?.on("engine:scoreboard_toggle", queueViewRefresh);
                    ctx.events?.on("engine:detail_view_changed", detailViewRefresh);
                    ctx.events?.on("engine:game_state_changed", update);
                    refresh();
                },
                onDisable: release,
                onSettingsChanged: refresh
            }, update);
        },
        test() {
            const minimap = P.findTraverse($.GetContextPanel(), "hud_minimap");
            return { passed: Boolean(minimap), name: "Minimap runtime panel exists", message: minimap ? "" : "hud_minimap not found in HUD tree" };
        }
    });
})();
