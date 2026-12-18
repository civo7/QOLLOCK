// OWNS: Top bar geometry, scale, opacity and visibility (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_topbar",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_topbar"),
            { key: "HUD_TOP_BAR_ENABLED", type: "toggle" },
            { key: "ENABLE_OBJ_MAP", type: "toggle", label: "Objective Map", description: "Show a visual indicator in the top bar of the current Guardians, Walkers, and Base." },
            { key: "ENABLE_MISSING_HERO", type: "toggle", label: "Missing Hero Opaque", description: "Greys out heros in the top bar when missing on the map." },
            { key: "ENABLE_OBJ_DMG", type: "toggle", label: "Objective Damage", description: "Shows the individual player's objective damage in the top bar." },
            { key: "DISABLE_PLAYER_NAME_BLUR", type: "toggle", invert: true, label: "Top Bar Background", description: "The world blur behind player names in the top bar." },
            {
                key: "ENABLE_TOPBAR_ENEMY_HP_WARNING", type: "multitoggle", label: "Enemy HP Warning",
                description: "Colored enemy top-bar health warnings when at significant thresholds.",
                options: [
                    { label: "25%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_25" },
                    { label: "65%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_65" },
                    { label: "75%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_75" }
                ]
            },
            {
                key: "ENABLE_TOPBAR_ALLY_HP_WARNING", type: "multitoggle", label: "Ally HP Warning",
                description: "Colored ally top-bar health warnings when at significant thresholds.",
                options: [
                    { label: "25%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_25" },
                    { label: "65%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_65" },
                    { label: "75%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_75" }
                ]
            },
            { key: "TOP_BAR_OPACITY", type: "slider" },
            { key: "TOP_BAR_SCALE", type: "slider" },
            { key: "TOP_BAR_X_OFFSET", type: "slider" },
            { key: "TOP_BAR_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = QOL.panelCache.createIdResolver("TopBar", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }],
                validateOwnerPath: true
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px", opacity: "1.00" } });
            let model = null, retry = null, active = false;

            function readModel(cfg) {
                const enabled = cfg.HUD_TOP_BAR_ENABLED === undefined || cfg.HUD_TOP_BAR_ENABLED === true || Number(cfg.HUD_TOP_BAR_ENABLED) === 1;
                const x = QOL.settings.readNumber("TOP_BAR_X_OFFSET", cfg.TOP_BAR_X_OFFSET);
                const y = QOL.settings.readNumber("TOP_BAR_Y_OFFSET", cfg.TOP_BAR_Y_OFFSET);
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.TOP_BAR_OPACITY ?? 1, 1);
                const scale = isFinite(Number(cfg.TOP_BAR_SCALE)) ? Number(cfg.TOP_BAR_SCALE) : 1;
                const next = {};
                if (enabled) {
                    if (x !== 0) next.x = x + "px";
                    if (y !== 0) next.y = -y + "px";
                    if (Math.abs(scale - 1) > 0.0001) {
                        next.uiScale = Math.round(scale * 100) + "%";
                        next.overflow = "noclip";
                    }
                    if (Math.abs(opacity - 1) > 0.0001) next.opacity = opacity.toFixed(2);
                } else {
                    next.visibility = "collapse";
                }
                const customized = !enabled || Object.keys(next).length > 0 || QOL.presentation.hasStateHiding("topBar", cfg);
                return { enabled, styles: next, customized, needsVisibilityCheck: enabled && Object.keys(next).length > 0 };
            }

            function stopRetry() {
                if (retry) { retry.stop(); retry = null; }
            }

            function scheduleRetry() {
                if (retry || !active || !model?.customized) return;
                retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.5, ctx.id);
            }

            function update(force = false) {
                if (!active || !model) return;
                if (!model.customized) {
                    stopRetry();
                    styles.clear();
                    return;
                }
                const root = P.findHud($.GetContextPanel());
                const panel = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud") ? resolver.resolve(root, force === true) : null;
                if (!panel) {
                    styles.clear();
                    scheduleRetry();
                    return;
                }
                stopRetry();
                styles.retain([panel]);
                const suppress = model.needsVisibilityCheck && !QOL.isHudVisibleForTopBarRuntime(root, panel);
                styles.apply(panel, QOL.presentation.visibilityStyles("topBar", QOL.presentation.visibilityConfig(ctx), root, suppress ? {} : model.styles), { "qol-hidden": !model.enabled });
                if (suppress) scheduleRetry();
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel(QOL.presentation.captureVisibility(ctx, ctx.config.view()));
                update();
            }

            const onEvent = () => { if (active && model?.customized) update(true); };

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    ctx.events.on("engine:escape_menu_toggled", onEvent);
                    ctx.events.on("engine:scoreboard_toggle", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("engine:escape_menu_toggled", onEvent);
                    ctx.events.off("engine:scoreboard_toggle", onEvent);
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    styles.clear();
                    model = null;
                    resolver.reset();
                }
            }, update);
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "TopBar");
            return panel ? { passed: true, name: "Top bar panel exists", message: "" } : null;
        }
    });
})();
