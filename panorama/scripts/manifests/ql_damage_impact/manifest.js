// OWNS: Directional damage indicator offsets, scale, opacity & visibility (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_damage_impact",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_damage_impact"),
            { key: "ENABLE_DAMAGE_IMPACT", type: "toggle" },
            { key: "DAMAGE_IMPACT_SCALE", type: "slider" },
            { key: "DAMAGE_IMPACT_OPACITY", type: "slider" },
            { key: "DAMAGE_IMPACT_X_OFFSET", type: "slider" },
            { key: "DAMAGE_IMPACT_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = QOL.panelCache.createIdResolver("damage_impact", {
                retryMs: 500, validateOwnerPath: true,
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }]
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const next = {};
                const x = Math.round(Number(cfg.DAMAGE_IMPACT_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.DAMAGE_IMPACT_Y_OFFSET)) || 0;
                const scale = Number(cfg.DAMAGE_IMPACT_SCALE);
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.DAMAGE_IMPACT_OPACITY ?? 1, 1);
                if (x !== 0) next.x = x + "px";
                if (y !== 0) next.y = -y + "px";
                if (Number.isFinite(scale) && scale !== 1) next.uiScale = Number((scale * 80).toFixed(2)) + "%";
                if (opacity !== 1) next.opacity = opacity.toFixed(2);
                const hidden = Number(cfg.ENABLE_DAMAGE_IMPACT) !== 1;
                if (hidden) next.visibility = "collapse";
                const customized = hidden || Object.keys(next).length > 0 || QOL.presentation.hasStateHiding("damageImpact", cfg);
                return { hidden, styles: next, customized };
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
                styles.apply(panel, QOL.presentation.visibilityStyles("damageImpact", QOL.presentation.visibilityConfig(ctx), root, model.styles), { "qol-hidden": model.hidden });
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
                    styles.clear();
                    resolver.reset();
                    model = null;
                }
            }, update);
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "damage_impact");
            return panel ? { passed: true, name: "Damage impact panel exists", message: "" } : null;
        }
    });
})();
