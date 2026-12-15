// OWNS: Ability bar & active-item slot geometry/tint/visibility (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_bottom_bar",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_bottom_bar"),
            { key: "HUD_BOTTOM_BAR_ENABLED", type: "toggle" },
            { key: "BOTTOM_BAR_OPACITY", type: "slider" },
            { key: "BOTTOM_BAR_SCALE", type: "slider" },
            { key: "BOTTOM_BAR_X_OFFSET", type: "slider" },
            { key: "BOTTOM_BAR_Y_OFFSET", type: "slider" },
            { key: "BOTTOM_BAR_WASH_COLOR", type: "palette" },
            { key: "ACTIVE_ITEMS_SCALE", type: "slider" },
            { key: "ACTIVE_ITEMS_OPACITY", type: "slider" },
            { key: "ACTIVE_ITEMS_X_OFFSET", type: "slider" },
            { key: "ACTIVE_ITEMS_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px", opacity: "1.00" } });
            const barResolver = QOL.panelCache.createIdResolver("hud_signature", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "AbilitiesContainer"],
                validateOwnerPath: true
            });
            const itemsResolver = QOL.panelCache.createIdResolver("ActiveAbilitiesMenu", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "AbilitiesContainer"],
                validateOwnerPath: true
            });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const enabled = cfg.HUD_BOTTOM_BAR_ENABLED === undefined || cfg.HUD_BOTTOM_BAR_ENABLED === true || Number(cfg.HUD_BOTTOM_BAR_ENABLED) === 1;
                const x = Math.round(Number(cfg.BOTTOM_BAR_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.BOTTOM_BAR_Y_OFFSET)) || 0;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.BOTTOM_BAR_OPACITY ?? 1, 1);
                const scale = isFinite(Number(cfg.BOTTOM_BAR_SCALE)) ? Number(cfg.BOTTOM_BAR_SCALE) : 1;
                const washColor = enabled ? P.resolvePaletteColor(cfg.BOTTOM_BAR_WASH_COLOR) : "";
                const barStyles = {};
                if (enabled) {
                    if (x !== 0) barStyles.x = x + "px";
                    if (y !== 0) barStyles.y = -y + "px";
                    if (Math.abs(scale - 1) > 0.0001) barStyles.uiScale = Number((90 * scale).toFixed(2)) + "%";
                    if (Math.abs(opacity - 1) > 0.0001) barStyles.opacity = opacity.toFixed(2);
                    if (washColor) barStyles.washColor = washColor;
                } else {
                    barStyles.visibility = "collapse";
                }
                const itemScale = QOL.settings.readNumber("ACTIVE_ITEMS_SCALE", cfg.ACTIVE_ITEMS_SCALE);
                const itemX = QOL.settings.readNumber("ACTIVE_ITEMS_X_OFFSET", cfg.ACTIVE_ITEMS_X_OFFSET);
                const itemY = QOL.settings.readNumber("ACTIVE_ITEMS_Y_OFFSET", cfg.ACTIVE_ITEMS_Y_OFFSET);
                const itemOpacity = QOL.utils.NormalizeOpacityNumber(cfg.ACTIVE_ITEMS_OPACITY ?? 1, 1);
                const itemStyles = {};
                if (itemOpacity !== 1) itemStyles.opacity = itemOpacity.toFixed(2);
                if (itemScale !== 100) itemStyles.uiScale = itemScale + "%";
                if (itemX !== 0) itemStyles.x = itemX + "px";
                if (itemY !== 0) itemStyles.y = -itemY + "px";
                const customized = !enabled || Object.keys(barStyles).length > 0 || Object.keys(itemStyles).length > 0 ||
                    QOL.presentation.hasStateHiding("bottomBar", cfg) || QOL.presentation.hasStateHiding("activeItems", cfg);
                return { enabled, barStyles, itemStyles, customized };
            }

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function scheduleRetry() {
                if (retry || !active || !model?.customized) return;
                retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.5, ctx.id);
            }

            function update(force = false) {
                if (!active || !model) return;
                if (!model.customized) { stopRetry(); styles.clear(); return; }
                const root = P.findHud($.GetContextPanel());
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { styles.clear(); scheduleRetry(); return; }
                const bar = barResolver.resolve(root, force === true);
                const activeItems = itemsResolver.resolve(root, force === true);
                if (!bar && !activeItems) { styles.clear(); scheduleRetry(); return; }
                stopRetry();
                styles.retain([bar, activeItems].filter(Boolean));
                if (bar) styles.apply(bar, QOL.presentation.visibilityStyles("bottomBar", QOL.presentation.visibilityConfig(ctx), root, model.barStyles), { "qol-hidden": !model.enabled });
                if (activeItems) styles.apply(activeItems, QOL.presentation.visibilityStyles("activeItems", QOL.presentation.visibilityConfig(ctx), root, model.itemStyles));
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                update();
            }

            const onEvent = () => { if (active && model?.customized) update(true); };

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
                    barResolver.reset();
                    itemsResolver.reset();
                    model = null;
                }
            }, update);
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "hud_signature");
            return panel ? { passed: true, name: "Bottom bar hud_signature panel exists", message: "" } : null;
        }
    });
})();
