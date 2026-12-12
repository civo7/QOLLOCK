// OWNS: Souls container geometry, opacity and visibility (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_souls",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_souls"),
            { key: "HUD_SOULS_ENABLED", type: "toggle" },
            { key: "SOULS_OPACITY", type: "slider" },
            { key: "SOULS_X_OFFSET", type: "slider" },
            { key: "SOULS_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = QOL.panelCache.createIdResolver("gold_and_ap_container", {
                refreshMs: 0,
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "StatsAndModsContainer", "LowerLeft"]
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" }, releasePosition: true });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const enabled = cfg.HUD_SOULS_ENABLED === undefined || cfg.HUD_SOULS_ENABLED === true || Number(cfg.HUD_SOULS_ENABLED) === 1;
                const x = Math.round(Number(cfg.SOULS_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.SOULS_Y_OFFSET)) || 0;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.SOULS_OPACITY ?? 1, 1);
                const next = {};
                if (enabled) {
                    if (x !== 0) next.x = x + "px";
                    if (y !== 0) next.y = -y + "px";
                    if (Math.abs(opacity - 1) > 0.0001) next.opacity = opacity.toFixed(2);
                } else {
                    next.visibility = "collapse";
                }
                const customized = !enabled || Object.keys(next).length > 0 || QOL.presentation.hasStateHiding("souls", cfg);
                return { enabled, styles: next, customized };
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
                styles.retain([panel]);
                styles.apply(panel, QOL.presentation.visibilityStyles("souls", QOL.presentation.visibilityConfig(ctx), root, model.styles), { "qol-hidden": !model.enabled });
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
                    ctx.events.on("engine:scoreboard_toggle", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("engine:scoreboard_toggle", onEvent);
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    styles.clear();
                    resolver.reset();
                    model = null;
                }
            }, update);
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "gold_and_ap_container");
            return panel ? { passed: true, name: "Souls panel exists", message: "" } : null;
        }
    });
})();
