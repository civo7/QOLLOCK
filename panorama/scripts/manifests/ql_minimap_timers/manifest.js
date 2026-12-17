// OWNS: Objective overlay tree, settings-derived geometry and native minimap bindings.
// DOES NOT OWN: Rejuvenator phases, native objective classes or minimap scaling.
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const U = Q.utils;
    const id = "ql_minimap_timers";
    const powerupClasses = ["powerup_gun", "powerup_survival", "powerup_casting", "powerup_movement", "powerup_souls"];
    const geometryPrefixes = { rejuv: "MINIMAP_MID_BOSS_", buff: "MINIMAP_BUFF_", left: "MINIMAP_BRIDGE_LEFT_", right: "MINIMAP_BRIDGE_RIGHT_" };
    const timerRoles = Object.keys(geometryPrefixes);
    const isBridgeMarker = panel => P.hasClassToken(panel, "bridge_buff") &&
        panel.BHasClass("map_button") && panel.BHasClass("powerup_spawn");
    const hasClass = (panel, className) => U.HasClassInHierarchy(panel, className);

    Q.core.FeatureRegistry.register({
        id,
        enabledByDefault: false,
        enableKeys: ["ENABLE_MINIMAP_REJUV_TIMER", "ENABLE_MINIMAP_BUFF_TIMER"],
        settings: [
            ...Object.values(geometryPrefixes).flatMap(prefix => ["X_OFFSET", "Y_OFFSET", "SCALE", "OPACITY"]
                .map(suffix => ({ key: prefix + suffix, type: "slider" }))),
            { key: "ENABLE_MINIMAP_REJUV_TIMER", type: "toggle" },
            { key: "ENABLE_MINIMAP_BUFF_TIMER", type: "toggle" },
            { key: "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE", type: "toggle" },
            { key: "MINIMAP_ROTATE_WITH_PLAYER", type: "toggle" },
            { key: "ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS", type: "toggle" },
            { key: "ENABLE_TAB_ZOOM", type: "toggle" },
            { key: "ENABLE_ALT_ZOOM", type: "toggle" },
            { key: "MINIMAP_FIXED_ICON_SIZE", type: "toggle" },
            { key: "MINIMAP_SMALL_SIZE", type: "slider" },
            { key: "MINIMAP_LARGE_SIZE", type: "slider" },
            { key: "MINIMAP_LARGE_SIZE_ALT", type: "slider" },
            { key: "MINIMAP_LARGE_SIZE_TAB", type: "slider" }
        ],
        create(ctx) {
            const tree = P.createOwnedTree();
            const nativePlacement = P.createNativeStyleOwner();
            const teamChat = Q.features.createMinimapTimerChat(id);
            const signatures = new Map();
            let active = false, model = null, rootOwner = null;
            let host = null, anchor = null, renderer = null, panels = null;
            let panelsReady = false;
            let unsubscribeSecond = null, viewRefresh = null;
            let bridgeSize = 400;
            let layoutModel = null, layoutSize = null;
            let bridgeMarkers = [], bridgeChildCount = -1, nextBridgeScan = 0;
            let inputOverlay = null;

            function readModel() {
                const cfg = ctx.config.view();
                const buff = U.IsCfgEnabled(cfg, "ENABLE_MINIMAP_BUFF_TIMER");
                const rejuv = U.IsCfgEnabled(cfg, "ENABLE_MINIMAP_REJUV_TIMER");
                const baseSize = Number(cfg.MINIMAP_SMALL_SIZE) || 400;
                const size = (key) => {
                    const value = Number(cfg[key] ?? cfg.MINIMAP_LARGE_SIZE ?? baseSize);
                    return Number.isFinite(value) && value > 0 ? value : baseSize;
                };
                const geometry = Object.fromEntries(Object.entries(geometryPrefixes).map(([role, prefix]) => [role, {
                    x: Q.settings.readNumber(prefix + "X_OFFSET", cfg[prefix + "X_OFFSET"]),
                    y: Q.settings.readNumber(prefix + "Y_OFFSET", cfg[prefix + "Y_OFFSET"]),
                    scale: Q.settings.readNumber(prefix + "SCALE", cfg[prefix + "SCALE"]),
                    opacity: Q.settings.readNumber(prefix + "OPACITY", cfg[prefix + "OPACITY"])
                }]));
                const bridge = buff && U.IsCfgEnabled(cfg, "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE");
                const customized = role => geometry[role].x !== 0 || geometry[role].y !== 0 || geometry[role].scale !== 100;
                return {
                    geometry, buff, rejuv, bridge,
                    spin: U.IsCfgEnabled(cfg, "MINIMAP_ROTATE_WITH_PLAYER"),
                    freePlacement: rejuv && customized("rejuv") || buff &&
                        (bridge ? customized("left") || customized("right") : customized("buff")),
                    midboss: rejuv && U.IsCfgEnabled(cfg, "ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS"),
                    alt: U.IsCfgEnabled(cfg, "ENABLE_ALT_ZOOM"), tab: U.IsCfgEnabled(cfg, "ENABLE_TAB_ZOOM"),
                    fixedIcons: U.IsCfgEnabled(cfg, "MINIMAP_FIXED_ICON_SIZE"),
                    baseSize, altSize: size("MINIMAP_LARGE_SIZE_ALT"), tabSize: size("MINIMAP_LARGE_SIZE_TAB")
                };
            }

            const visibilityCache = new WeakMap();
            let lastBridgeLeftTransform = "";
            let lastBridgeRightTransform = "";

            function releaseOverlay() {
                teamChat.cancel();
                syncTimerInput(null);
                nativePlacement.clear();
                tree.clear();
                panels = null;
                panelsReady = false;
                layoutModel = null;
                signatures.clear();
                lastBridgeLeftTransform = "";
                lastBridgeRightTransform = "";
            }

            function discover(root) {
                const mp = Q.core.hud.getMinimapPanels(root);
                const nextHost = mp.persp, nextAnchor = mp.container, nextRenderer = mp.minimap;
                if (anchor !== nextAnchor) releaseOverlay();
                if (renderer !== nextRenderer) resetBridgeMarkers();
                host = nextHost;
                anchor = nextAnchor;
                renderer = nextRenderer;
                return P.isAlive(anchor);
            }

            function child(parent, type, panelId, classes = [], properties) {
                const panel = tree.child(parent, type, panelId, properties);
                if (!P.isAlive(panel)) return null;
                for (const className of classes) {
                    P.setClass(panel, className, true);
                    if (!panel.BHasClass(className)) return null;
                }
                return panel;
            }

            function ensureOverlay() {
                const intact = tree.sweep();
                if (intact && panelsReady) return panels;
                if (panels && P.findChild(anchor, "QOLMinimapTimersRoot") !== panels.root) releaseOverlay();
                const overlay = child(anchor, "Panel", "QOLMinimapTimersRoot");
                if (!overlay) return null;
                if (panels?.root !== overlay) show(overlay, false);
                const next = { root: overlay, docked: child(overlay, "Panel", "QOLMinimapDockedTimers") };
                for (const [prefix, suffix, image] of [
                    ["buff", "Buff", "icon_powerup.svg"], ["left", "BuffBridgeLeft", "icon_powerup.svg"],
                    ["right", "BuffBridgeRight", "icon_powerup.svg"], ["rejuv", "Rejuv", "icon_rejuvenator.svg"]
                ]) {
                    const parent = prefix === "buff" || prefix === "rejuv" ? next.docked : overlay;
                    next[prefix] = child(parent, "Button", "QOLMinimap" + suffix + "Timer", ["QOLMinimapTimer"]);
                    next[prefix + "Icon"] = child(next[prefix], "Image", "QOLMinimap" + suffix + "Icon", [], {
                        src: "s2r://panorama/images/hud/modifiers/" + image
                    });
                    next[prefix + "Time"] = child(next[prefix], "Label", "QOLMinimap" + suffix + "Time", ["QOLMinimapTimerLabel"]);
                }
                if (!panels || Object.keys(next).some(key => next[key] !== panels[key])) {
                    signatures.clear();
                    layoutModel = null;
                    lastBridgeLeftTransform = "";
                    lastBridgeRightTransform = "";
                }
                panels = next;
                panelsReady = Object.values(next).every(P.isAlive);
                if (!panelsReady) { hide(); return null; }
                return panels;
            }

            function style(panel, values) {
                if (!P.isAlive(panel)) return false;
                const { sig } = P.syncStyles(panel, values, signatures.get(panel));
                signatures.set(panel, sig);
                return sig !== null;
            }

            function show(panel, visible) {
                P.setClass(panel, "qol-hidden", !visible);
                if (!P.isAlive(panel)) return;
                const next = visible ? "visible" : "collapse";
                if (visibilityCache.get(panel) !== next) {
                    panel.style.visibility = next;
                    visibilityCache.set(panel, next);
                }
            }

            function hide() {
                teamChat.cancel();
                syncTimerInput(null);
                nativePlacement.clear();
                show(panels?.root, false);
                for (const role of ["buff", "left", "right", "rejuv"]) {
                    P.setClass(panels?.[role], "red", false);
                    P.setClass(panels?.[role], "yellow", false);
                }
            }

            function bridgeSide(panel) {
                let position = panel.style?.position;
                if (!position && panel.GetAttributeString) position = panel.GetAttributeString("style", "");
                const match = String(position || "").match(/(?:^\s*|(?:^|;)\s*position\s*:\s*)(\d+(?:\.\d+)?)%(?:\s|$)/i);
                const percent = match ? Number(match[1]) : NaN;
                if (percent > 0 && percent < 100 && percent !== 50) return percent < 50 ? "left" : "right";
                const offset = panel.actualxoffset;
                const width = renderer.actuallayoutwidth;
                if (offset > 0 && offset < width && offset !== width / 2) return offset < width / 2 ? "left" : "right";
                return null;
            }

            function resetBridgeMarkers() {
                bridgeMarkers = [];
                bridgeChildCount = -1;
                nextBridgeScan = 0;
            }

            function readBridgeMarkers() {
                if (!P.isAlive(renderer)) return [];
                const now = U.PerfNowMs();
                const count = renderer.GetChildCount();
                const lostMarker = bridgeMarkers.some(panel => !isBridgeMarker(panel) || panel.GetParent() !== renderer);
                // Recheck when a marker or count changes. A periodic pass also
                // catches new markers that reuse a slot without changing the count.
                if (count === bridgeChildCount && !lostMarker && now < nextBridgeScan) return bridgeMarkers;
                bridgeMarkers = [];
                bridgeChildCount = count;
                nextBridgeScan = now + 3000;
                // Native bridge markers are direct children in the minimap
                // layout and in the Debugger captures before and after pickup.
                for (let index = 0; index < count; index++) {
                    const panel = renderer.GetChild(index);
                    if (isBridgeMarker(panel)) bridgeMarkers.push(panel);
                }
                return bridgeMarkers;
            }

            function observe(root, model) {
                const second = Q.core.time.readObservedGameTime(root);
                const remaining = 300 - second % 300;
                const rejuvState = Q.state?.rejuvState;
                const spawn = Boolean(rejuvState?.spawnWaiting);
                const rejuvRemaining = Number(rejuvState?.counter) || 0;
                const activeBuffs = { left: false, right: false };
                const spawners = model.bridge ? readBridgeMarkers() : [];
                for (const spawner of spawners) {
                    // Native powerup type classes make the icon visible. Generic `active`
                    // does not undo the base powerup marker's opacity of zero.
                    if (!powerupClasses.some(cls => spawner.BHasClass(cls))) continue;
                    const side = bridgeSide(spawner);
                    if (side) activeBuffs[side] = true;
                }
                // Match minimap runtime's established Alt-before-Tab precedence.
                const alt = model.alt && (Q.core.hud.isClassActive("gDetailView") || hasClass(host, "gDetailView"));
                const tab = model.tab && Q.core.hud.isScoreboardOpen(root, host);
                const size = model.fixedIcons ? (alt ? model.altSize : tab ? model.tabSize : model.baseSize) : 400;
                return { remaining, rejuvRemaining, spawn, activeBuffs, size,
                    buffText: Q.core.time.formatSeconds(remaining), rejuvText: spawn ? "Spawn" : Q.core.time.formatSeconds(rejuvRemaining) };
            }

            function applyLayout(overlay, model, size) {
                // A stable map-sized canvas lets each plate own its position.
                // Peer's Mid Boss and Rift plates supply the ordinary pair's
                // right/left bottom insets. On Bridge keeps its map coordinates.
                let complete = style(overlay.root, { width: size + "px", height: size + "px", horizontalAlign: "center", verticalAlign: "center",
                    marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px", preTransformScale2d: "1.00, 1.00" });
                // Cancel the map's rotation over the whole docking canvas, so
                // the ordinary pair stays beside the friendly base on either team.
                complete = style(overlay.docked, { width: "100%", height: "100%", horizontalAlign: "center", verticalAlign: "center", ignoreParentFlow: "true" }) && complete;
                const plate = { margin: "0px", padding: "0px 6px", borderRadius: "5px", ignoreParentFlow: "true" };
                for (const role of ["buff", "rejuv"]) {
                    const midboss = role === "rejuv" && model.midboss;
                    const geometry = model.geometry[role];
                    const rejuv = role === "rejuv";
                    const placement = {
                        width: "100px", height: "35px", horizontalAlign: rejuv ? "right" : "left", verticalAlign: "bottom",
                        marginLeft: (rejuv ? 0 : 60) + "px", marginRight: (rejuv ? 103 : 0) + "px",
                        marginTop: "0px", marginBottom: "58px"
                    };
                    if (midboss) Object.assign(placement, {
                        width: "72px", height: "28px", horizontalAlign: "center", verticalAlign: "center",
                        marginLeft: "0px", marginRight: "0px", marginTop: "0px", marginBottom: "0px"
                    });
                    complete = style(overlay[role], { ...plate, ...placement,
                        x: geometry.x + "px", y: -geometry.y + "px",
                        uiScale: geometry.scale + "%", opacity: String(geometry.opacity) }) && complete;
                    complete = style(overlay[role + "Icon"], { width: midboss ? "16px" : "20px", height: midboss ? "16px" : "20px" }) && complete;
                    complete = style(overlay[role + "Time"], { fontSize: midboss ? "14px" : "15px" }) && complete;
                }
                for (const role of ["left", "right"]) {
                    const geometry = model.geometry[role];
                    complete = style(overlay[role], { width: "48px", height: "18px", margin: "0px", padding: "0px 3px", borderRadius: "4px",
                        horizontalAlign: "center", verticalAlign: "center",
                        ignoreParentFlow: "true", marginBottom: "0px", marginRight: "0px",
                        x: geometry.x + "px", y: -geometry.y + "px",
                        uiScale: geometry.scale + "%", opacity: String(geometry.opacity) }) && complete;
                    complete = style(overlay[role + "Time"], { fontSize: "11px" }) && complete;
                    show(overlay[role + "Icon"], false);
                }
                return complete;
            }

            function shareAllowed(root) {
                return !root.BHasClass("QOLCustomizeActive") &&
                    !hasClass(host, "gMinimapTargeting") && !hasClass(host, "gAbilityUpgradeMenu");
            }

            function shareTimer(overlay, role) {
                const root = rootOwner, panel = overlay[role];
                const parent = role === "buff" || role === "rejuv" ? overlay.docked : overlay.root;
                function current() {
                    if (!active || !panelsReady || overlay !== panels || !P.isAlive(root)) return false;
                    if (P.findHud($.GetContextPanel()) !== root || !shareAllowed(root)) return false;
                    if (!P.isAlive(panel) || !P.isAlive(parent) || panel.GetParent() !== parent) return false;
                    if (!P.isAlive(overlay.root) || overlay.root.GetParent() !== anchor) return false;
                    if (parent !== overlay.root && parent.GetParent() !== overlay.root) return false;
                    return Q.core.hud.getMinimapPanels(root).container === anchor &&
                        !panel.BHasClass("qol-hidden") && !overlay.root.BHasClass("qol-hidden");
                }
                if (inputOverlay !== overlay || !current()) return false;
                const time = Q.core.time;
                let message;
                if (role === "rejuv") {
                    const state = Q.state?.rejuvState;
                    if (!state?.running) return false;
                    const nativeContainer = P.findChild(anchor, "HudMinimapContainer");
                    const currentRenderer = P.findChild(nativeContainer, "hud_minimap");
                    const marker = P.findChildByClass(currentRenderer, "mid_boss");
                    if (hasClass(marker, "map_button") && marker.BHasClass("midboss_spawned")) {
                        message = $.Localize("#citadel_chatwheel_message_mid_boss_here");
                    } else {
                        if (state.counter <= 0) return false;
                        message = $.Localize("#Objective_MidBoss") + " " + time.formatSeconds(state.counter);
                    }
                } else {
                    const second = time.readObservedGameTimeSample(root);
                    if (second === null) return false;
                    message = $.Localize("#citadel_chatwheel_label_bridge_buff_here") + " " + time.formatSeconds(300 - second % 300);
                }
                return teamChat.send(root, message, current);
            }

            function syncTimerInput(overlay) {
                if (inputOverlay === overlay) return;
                if (inputOverlay) {
                    if (P.isAlive(inputOverlay.root)) inputOverlay.root.hittestchildren = false;
                    if (P.isAlive(inputOverlay.docked)) inputOverlay.docked.hittestchildren = false;
                    P.setClass(inputOverlay.root, "QOLMinimapTimerChatActive", false);
                    for (const role of timerRoles) {
                        const panel = inputOverlay[role];
                        if (!P.isAlive(panel)) continue;
                        panel.hittest = false;
                        if (typeof panel.ClearPanelEvent === "function") panel.ClearPanelEvent("onactivate");
                        else panel.SetPanelEvent("onactivate", () => false);
                    }
                }
                inputOverlay = overlay;
                if (!overlay) return;
                overlay.root.hittestchildren = true;
                overlay.docked.hittestchildren = true;
                P.setClass(overlay.root, "QOLMinimapTimerChatActive", true);
                for (const role of timerRoles) {
                    overlay[role].hittest = true;
                    overlay[role].SetPanelEvent("onactivate", () => shareTimer(overlay, role));
                }
            }

            function render(model, observed) {
                const overlay = ensureOverlay();
                if (!overlay) return;
                bridgeSize = observed.size;
                nativePlacement.retain([host, anchor]);
                for (const panel of [host, anchor]) if (P.isAlive(panel)) nativePlacement.apply(panel, {}, { QOLFreeMinimapTimers: model.freePlacement });
                if (layoutModel !== model || layoutSize !== observed.size) {
                    if (!applyLayout(overlay, model, observed.size)) { hide(); return; }
                    layoutModel = model;
                    layoutSize = observed.size;
                    if (!model.bridge) positionBridge(0);
                }
                if (model.bridge) positionBridge(model.spin ? Number.parseFloat(renderer?.style?.preTransformRotate2d) || 0 : 0);
                for (const role of ["left", "right"]) {
                    show(overlay[role], model.bridge && !observed.activeBuffs[role]);
                    P.setClass(overlay[role], "buff_spawned", model.bridge && observed.activeBuffs[role]);
                }
                show(overlay.buff, model.buff && !model.bridge);
                show(overlay.rejuv, model.rejuv);
                show(overlay.buffIcon, !model.bridge);
                show(overlay.rejuvIcon, !model.midboss);
                const buffRed = observed.remaining < 10 && observed.remaining % 2 === 1;
                const buffYellow = !buffRed && observed.remaining < 20 && observed.remaining % 2 === 1;
                const rejuvRed = observed.spawn || observed.rejuvRemaining < 10 && observed.rejuvRemaining % 2 === 1;
                const rejuvYellow = !observed.spawn && !rejuvRed && observed.rejuvRemaining < 20 && observed.rejuvRemaining % 2 === 1;
                for (const role of ["buff", "left", "right", "rejuv"]) {
                    const isRejuv = role === "rejuv";
                    const colored = isRejuv ? model.rejuv : role === "buff" ? model.buff && !model.bridge : model.bridge && !observed.activeBuffs[role];
                    P.setClass(overlay[role], "red", colored && (isRejuv ? rejuvRed : buffRed));
                    P.setClass(overlay[role], "yellow", colored && (isRejuv ? rejuvYellow : buffYellow));
                    const text = isRejuv ? observed.rejuvText : observed.buffText;
                    if (overlay[role + "Time"].text !== text) overlay[role + "Time"].text = text;
                }
                show(overlay.root, true);
                syncTimerInput(shareAllowed(rootOwner) ? overlay : null);
            }

            function positionBridge(degrees) {
                // Centered panel with marginLeft=d, marginRight=0 shifts by d/2; match the exact
                // pixel offset via GPU-composited translate3d so map rotation triggers zero relayouts.
                const angle = degrees * Math.PI / 180, halfDistance = 72 * bridgeSize / 400;
                const hx = Math.round(halfDistance * Math.cos(angle) * 2) / 2;
                const hy = Math.round(halfDistance * Math.sin(angle) * 2) / 2;
                const leftTf = `translate3d(${-hx}px, ${-hy}px, 0px)`;
                const rightTf = `translate3d(${hx}px, ${hy}px, 0px)`;
                if (lastBridgeLeftTransform !== leftTf) {
                    panels.left.style.transform = leftTf;
                    lastBridgeLeftTransform = leftTf;
                }
                if (lastBridgeRightTransform !== rightTf) {
                    panels.right.style.transform = rightTf;
                    lastBridgeRightTransform = rightTf;
                }
            }

            function onRotationChanged({ panel, degrees }) {
                if (!active || !model?.bridge || !model.spin || panel !== renderer || !panelsReady ||
                    !P.isAlive(panels?.root) || !P.isAlive(panels.left) || panels.left.GetParent() !== panels.root ||
                    !P.isAlive(panels.right) || panels.right.GetParent() !== panels.root) return;
                const ctxPanel = $.GetContextPanel();
                if (rootOwner !== ctxPanel && rootOwner !== P.findHud(ctxPanel)) return;
                positionBridge(Number.parseFloat(degrees) || 0);
            }

            function update() {
                if (!active) return;
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) {
                    releaseOverlay(); resetSources(); rootOwner = root;
                }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { releaseOverlay(); return; }
                if (Q.core.hud.isInHideout(root) || Q.isStreetBrawlModeActive?.(root) || !model.buff && !model.rejuv) {
                    tree.sweep();
                    hide(); return;
                }
                if (!discover(root)) { hide(); return; }
                render(model, observe(root, model));
            }

            function resetSources() {
                host = anchor = renderer = null;
                resetBridgeMarkers();
            }

            function refresh() {
                model = readModel();
                if (!model.bridge) resetBridgeMarkers();
                update();
            }

            function queueViewRefresh() {
                if (active && !viewRefresh) viewRefresh = Q.core.Scheduler.scheduleOnce(() => {
                    viewRefresh = null;
                    update();
                }, 0, id);
            }
            function scoreboardRefresh() { if (model?.fixedIcons && model.tab) queueViewRefresh(); }
            function detailViewRefresh() { if (model?.fixedIcons && model.alt) queueViewRefresh(); }

            function release() {
                active = false;
                ctx.events.off("ql_compass:minimap_rotation_changed", onRotationChanged);
                ctx.events.off("engine:scoreboard_toggle", scoreboardRefresh);
                ctx.events.off("engine:detail_view_changed", detailViewRefresh);
                ctx.events.off("engine:game_state_changed", update);
                Q.core.Scheduler.cancelAllForFeature(id);
                viewRefresh = null;
                if (unsubscribeSecond) { unsubscribeSecond(); unsubscribeSecond = null; }
                releaseOverlay();
                resetSources(); tree.dispose(); model = rootOwner = null;
            }

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("ql_compass:minimap_rotation_changed", onRotationChanged);
                    ctx.events.on("engine:scoreboard_toggle", scoreboardRefresh);
                    ctx.events.on("engine:detail_view_changed", detailViewRefresh);
                    ctx.events.on("engine:game_state_changed", update);
                    refresh();
                    unsubscribeSecond = Q.core.time.subscribeGameSecond(update, 1);
                },
                onDisable: release,
                onSettingsChanged: refresh
            };
        },
        test() {
            const minimap = P.findTraverse($.GetContextPanel(), "hud_minimap");
            return { passed: Boolean(minimap), name: "Minimap panel exists", message: minimap ? "" : "hud_minimap not found in HUD tree" };
        }
    });
})();
