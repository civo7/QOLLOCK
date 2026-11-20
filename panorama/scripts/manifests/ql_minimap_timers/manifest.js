// OWNS: Objective overlay tree, settings-derived geometry and native minimap bindings.
// DOES NOT OWN: Rejuvenator phases, native objective classes or minimap scaling.
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const U = Q.utils;
    const id = "ql_minimap_timers";
    const powerupClasses = ["powerup_gun", "powerup_survival", "powerup_casting", "powerup_movement"];
    const geometryPrefixes = { rejuv: "MINIMAP_MID_BOSS_", buff: "MINIMAP_BUFF_", left: "MINIMAP_BRIDGE_LEFT_", right: "MINIMAP_BRIDGE_RIGHT_" };
    const ownerPath = [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", { className: "clamp_width" }];
    function hasClass(panel, className) {
        for (let depth = 0; depth < 32 && P.isAlive(panel); depth++) {
            if (panel.BHasClass(className)) return true;
            panel = panel.GetParent?.();
        }
        return false;
    }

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
            const hostResolver = Q.panelCache.createIdResolver("minimap_persp", { ownerPath });
            const tree = P.createOwnedTree();
            const nativePlacement = P.createNativeStyleOwner();
            const signatures = new Map();
            let active = false, model = null, rootOwner = null;
            let host = null, anchor = null, renderer = null, panels = null;
            let loop = null, unsubscribeSecond = null;
            let bridgeSize = 400;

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
                    geometry, buff, rejuv, bridge, spin: U.IsCfgEnabled(cfg, "MINIMAP_ROTATE_WITH_PLAYER"),
                    freePlacement: rejuv && customized("rejuv") || buff &&
                        (bridge ? customized("left") || customized("right") : customized("buff")),
                    midboss: rejuv && U.IsCfgEnabled(cfg, "ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS"),
                    alt: U.IsCfgEnabled(cfg, "ENABLE_ALT_ZOOM"), tab: U.IsCfgEnabled(cfg, "ENABLE_TAB_ZOOM"),
                    fixedIcons: U.IsCfgEnabled(cfg, "MINIMAP_FIXED_ICON_SIZE"),
                    baseSize, altSize: size("MINIMAP_LARGE_SIZE_ALT"), tabSize: size("MINIMAP_LARGE_SIZE_TAB")
                };
            }

            function releaseOverlay() {
                nativePlacement.clear();
                tree.clear();
                panels = null;
                signatures.clear();
            }

            function discover(root) {
                const nextHost = hostResolver.resolve(root);
                const nextAnchor = P.findChild(nextHost, "minimap_container") || nextHost;
                const nativeContainer = P.findChild(nextAnchor, "HudMinimapContainer");
                const nextRenderer = P.findChild(nativeContainer, "hud_minimap") || P.findChild(nextAnchor, "hud_minimap") || nextAnchor;
                if (anchor !== nextAnchor) releaseOverlay();
                host = nextHost;
                anchor = nextAnchor;
                renderer = nextRenderer;
                return P.isAlive(anchor);
            }

            function child(parent, type, panelId, classes = [], properties) {
                const panel = tree.child(parent, type, panelId, properties);
                if (!P.isAlive(panel)) return null;
                for (const className of classes) P.setClass(panel, className, true);
                return panel;
            }

            function ensureOverlay() {
                tree.sweep();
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
                    next[prefix] = child(parent, "Panel", "QOLMinimap" + suffix + "Timer", ["QOLMinimapTimer"]);
                    next[prefix + "Icon"] = child(next[prefix], "Image", "QOLMinimap" + suffix + "Icon", [], {
                        src: "s2r://panorama/images/hud/modifiers/" + image
                    });
                    next[prefix + "Time"] = child(next[prefix], "Label", "QOLMinimap" + suffix + "Time", ["QOLMinimapTimerLabel"]);
                }
                if (!panels || Object.keys(next).some(key => next[key] !== panels[key])) signatures.clear();
                panels = next;
                if (Object.values(next).some(panel => !P.isAlive(panel))) { hide(); return null; }
                return panels;
            }

            function style(panel, values) {
                if (!P.isAlive(panel)) return;
                signatures.set(panel, P.syncStyles(panel, values, signatures.get(panel)).sig);
            }

            function show(panel, visible) {
                P.setClass(panel, "qol-hidden", !visible);
                if (P.isAlive(panel)) U.SetStyleIfChanged(panel, "visibility", visible ? "visible" : "collapse");
            }

            function hide() {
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
                const match = String(position || "").match(/([+\-]?\d+(?:\.\d+)?)%/);
                if (match && Number.isFinite(Number(match[1]))) return Number(match[1]) < 50 ? "left" : "right";
                const offset = panel.actualxoffset;
                const width = panel.GetParent?.()?.actuallayoutwidth;
                if (Number.isFinite(offset) && width > 0) return offset < width / 2 ? "left" : "right";
                if (Number.isFinite(offset) && offset > 0) return offset < 200 ? "left" : "right";
                return null;
            }

            function observe(root, model) {
                const second = Q.core.time.readObservedGameTime(root);
                const remaining = 300 - second % 300;
                const rejuvState = Q.state?.rejuvState;
                const spawn = Boolean(rejuvState?.spawnWaiting);
                const rejuvRemaining = Number(rejuvState?.counter) || 0;
                const activeBuffs = { left: false, right: false };
                const spawners = [];
                if (model.bridge && P.isAlive(renderer)) {
                    // hud_minimap.xml snippets and the October 3 capture put
                    // native marker roots directly under the renderer.
                    const count = renderer.GetChildCount();
                    for (let index = 0; index < count; index++) {
                        const panel = renderer.GetChild(index);
                        if (P.hasClassToken(panel, "powerup_spawn")) spawners.push(panel);
                    }
                }
                for (const spawner of spawners) {
                    if (!P.isAlive(spawner) || !(powerupClasses.some(cls => spawner.BHasClass(cls)) || spawner.BHasClass("active"))) continue;
                    let side = bridgeSide(spawner);
                    if (!side && spawners.length >= 2) {
                        const firstLeft = (Number(spawners[0].actualxoffset) || 0) <= (Number(spawners[1].actualxoffset) || 0);
                        side = (spawner === spawners[0]) === firstLeft ? "left" : "right";
                    }
                    if (side) activeBuffs[side] = true;
                }
                // Match minimap runtime's established Alt-before-Tab precedence.
                const alt = model.alt && (Q.core.hud.isClassActive("gDetailView") || hasClass(host, "gDetailView"));
                const tab = model.tab && Q.core.hud.isScoreboardOpen(root, host);
                const size = model.fixedIcons ? (alt ? model.altSize : tab ? model.tabSize : model.baseSize) : 400;
                return { remaining, rejuvRemaining, spawn, activeBuffs, size,
                    buffText: Q.core.time.formatSeconds(remaining), rejuvText: spawn ? "Spawn" : Q.core.time.formatSeconds(rejuvRemaining) };
            }

            function render(model, observed) {
                const overlay = ensureOverlay();
                if (!overlay) return;
                bridgeSize = observed.size;
                nativePlacement.retain([host, anchor]);
                for (const panel of [host, anchor]) if (P.isAlive(panel)) nativePlacement.apply(panel, {}, { QOLFreeMinimapTimers: model.freePlacement });
                // A stable map-sized canvas lets each plate own its position.
                // Peer's Mid Boss and Rift plates supply the ordinary pair's
                // right/left bottom insets. On Bridge keeps its map coordinates.
                style(overlay.root, { width: observed.size + "px", height: observed.size + "px", horizontalAlign: "center", verticalAlign: "center",
                    marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px", preTransformScale2d: "1.00, 1.00" });
                // Cancel the map's rotation over the whole docking canvas, so
                // the ordinary pair stays beside the friendly base on either team.
                style(overlay.docked, { width: "100%", height: "100%", horizontalAlign: "center", verticalAlign: "center", ignoreParentFlow: "true" });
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
                    style(panels[role], { ...plate, ...placement,
                        x: geometry.x + "px", y: -geometry.y + "px",
                        uiScale: geometry.scale + "%", opacity: String(geometry.opacity) });
                    style(overlay[role + "Icon"], { width: midboss ? "16px" : "20px", height: midboss ? "16px" : "20px" });
                    style(overlay[role + "Time"], { fontSize: midboss ? "14px" : "15px" });
                }
                for (const [role, direction] of [["left", -1], ["right", 1]]) {
                    const geometry = model.geometry[role];
                    style(panels[role], { width: "48px", height: "18px", margin: "0px", padding: "0px 3px", borderRadius: "4px",
                        horizontalAlign: "center", verticalAlign: "center", ...bridgeMargins(direction),
                        ignoreParentFlow: "true", marginBottom: "0px", marginRight: "0px",
                        x: geometry.x + "px", y: -geometry.y + "px",
                        uiScale: geometry.scale + "%", opacity: String(geometry.opacity) });
                    style(overlay[role + "Time"], { fontSize: "11px" });
                    show(overlay[role + "Icon"], false);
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
            }

            function bridgeMargins(direction, degrees = null) {
                const rotation = model.spin ? Number.parseFloat(degrees ?? renderer?.style?.preTransformRotate2d) || 0 : 0;
                const angle = rotation * Math.PI / 180, distance = direction * 144 * bridgeSize / 400;
                const px = value => (Math.round(value * 1000) / 1000) + "px";
                return { marginLeft: px(distance * Math.cos(angle)), marginTop: px(distance * Math.sin(angle)) };
            }

            function onRotationChanged({ panel, degrees }) {
                if (!active || !model?.bridge || !model.spin || panel !== renderer ||
                    rootOwner !== P.findHud($.GetContextPanel()) || !P.isAlive(panels?.root)) return;
                for (const [role, direction] of [["left", -1], ["right", 1]]) {
                    for (const [key, value] of Object.entries(bridgeMargins(direction, degrees))) U.SetStyleIfChanged(panels[role], key, value);
                }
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
                hostResolver.reset();
            }

            function refresh() {
                model = readModel();
                hostResolver.reset();
                update();
            }

            function queueViewRefresh() {
                if (active && model?.fixedIcons) Q.core.Scheduler.scheduleOnce(update, 0, id);
            }
            function scoreboardRefresh() { if (model?.tab) queueViewRefresh(); }
            function detailViewRefresh() { if (model?.alt) queueViewRefresh(); }

            function release() {
                active = false;
                ctx.events.off("ql_compass:minimap_rotation_changed", onRotationChanged);
                ctx.events.off("engine:scoreboard_toggle", scoreboardRefresh);
                ctx.events.off("engine:detail_view_changed", detailViewRefresh);
                Q.core.Scheduler.cancelAllForFeature(id);
                if (unsubscribeSecond) { unsubscribeSecond(); unsubscribeSecond = null; }
                if (loop) { loop.stop(); loop = null; }
                releaseOverlay();
                resetSources(); tree.dispose(); model = rootOwner = null;
            }

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("ql_compass:minimap_rotation_changed", onRotationChanged);
                    ctx.events.on("engine:scoreboard_toggle", scoreboardRefresh);
                    ctx.events.on("engine:detail_view_changed", detailViewRefresh);
                    refresh();
                    unsubscribeSecond = Q.core.time.subscribeGameSecond(update, 1);
                    loop = Q.core.Scheduler.createPollLoop(update, 0.3, id);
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
