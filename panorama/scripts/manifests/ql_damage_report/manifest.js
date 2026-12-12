// OWNS: Native damage-report offsets & opacity (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_damage_report",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_damage_report"),
            { key: "DISABLE_DAMAGE_REPORT", type: "toggle" },
            { key: "DAMAGE_REPORT_OPACITY", type: "slider" },
            { key: "DAMAGE_REPORT_X_OFFSET", type: "slider", label: "Horizontal Offset" },
            { key: "DAMAGE_REPORT_Y_OFFSET", type: "slider", label: "Vertical Offset" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = QOL.panelCache.createIdResolver("CitadelHudDamageReport", {
                retryMs: 500, validateOwnerPath: true,
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }]
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const next = {};
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.DAMAGE_REPORT_OPACITY ?? 1, 1);
                if (opacity !== 1) next.opacity = opacity.toFixed(2);
                const x = Math.round(Number(cfg.DAMAGE_REPORT_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.DAMAGE_REPORT_Y_OFFSET)) || 0;
                if (x !== 0) next.x = x + "px";
                if (y !== 0) next.y = -y + "px";
                const customized = Object.keys(next).length > 0 || QOL.presentation.hasStateHiding("damageReport", cfg);
                return { styles: next, customized };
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
                styles.apply(panel, QOL.presentation.visibilityStyles("damageReport", QOL.presentation.visibilityConfig(ctx), root, model.styles));
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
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
                    styles.clear();
                    resolver.reset();
                    model = null;
                }
            }, update);
        },
        test() {
            const hud = QOL.core.panel.findHud();
            return hud ? { passed: true, name: "Damage report Hud panel exists", message: "" } : null;
        }
    });
})();
