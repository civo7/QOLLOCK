// OWNS: Native inventory container geometry, wash color and child opacity (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_items",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_items"),
            { key: "HUD_ITEMS_ENABLED", type: "toggle" },
            { key: "ITEMS_OPACITY", type: "slider" },
            { key: "ITEMS_X_OFFSET", type: "slider" },
            { key: "ITEMS_Y_OFFSET", type: "slider" },
            { key: "ITEMS_WASH_COLOR", type: "palette" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = QOL.panelCache.createIdResolver("ModsContainer", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "StatsAndModsContainer", "LowerLeft"]
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px", washColor: "transparent" } });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const enabled = cfg.HUD_ITEMS_ENABLED === undefined || cfg.HUD_ITEMS_ENABLED === true || Number(cfg.HUD_ITEMS_ENABLED) === 1;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.ITEMS_OPACITY ?? 1, 1).toFixed(2);
                const next = {};
                const x = Math.round(Number(cfg.ITEMS_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.ITEMS_Y_OFFSET)) || 0;
                if (enabled && x) next.x = x + "px";
                if (enabled && y) next.y = -y + "px";
                const color = enabled ? P.resolvePaletteColor(cfg.ITEMS_WASH_COLOR) : "";
                if (color) next.washColor = color;
                if (!enabled) next.visibility = "collapse";
                return {
                    enabled, opacity, styles: next,
                    customized: Object.keys(next).length > 0 || opacity !== "1.00" || QOL.presentation.hasStateHiding("items", cfg)
                };
            }

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function scheduleRetry() {
                if (retry || !active || !model?.customized) return;
                retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.5, ctx.id);
            }

            function update() {
                if (!active || !model) return;
                if (!model.customized) { stopRetry(); styles.clear(); return; }
                const root = P.findHud($.GetContextPanel());
                const panel = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud") ? resolver.resolve(root) : null;
                if (!panel) { styles.clear(); scheduleRetry(); return; }
                stopRetry();
                const childTargets = [];
                if (model.enabled && model.opacity !== "1.00") {
                    const graph = P.findTraverse(panel, "BarGraphContainer");
                    if (graph) childTargets.push(graph);
                    for (const icon of QOL.utils.FindPanelsByClass(panel, "mod_icon_single_container")) childTargets.push(icon);
                }
                styles.retain([panel, ...childTargets]);
                styles.apply(panel, QOL.presentation.visibilityStyles("items", QOL.presentation.visibilityConfig(ctx), root, model.styles), { "qol-hidden": !model.enabled });
                for (let i = 0; i < childTargets.length; i++) styles.apply(childTargets[i], { opacity: model.opacity });
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                update();
            }

            const onEvent = () => { if (active && model?.customized) update(); };

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    ctx.events.on("engine:shop_closed", onEvent);
                    ctx.events.on("engine:scoreboard_toggle", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("engine:shop_closed", onEvent);
                    ctx.events.off("engine:scoreboard_toggle", onEvent);
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    styles.clear();
                    resolver.reset();
                    model = null;
                }
            }, update);
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "ModsContainer");
            return panel ? { passed: true, name: "Items mods panel exists", message: "" } : null;
        }
    });
})();
