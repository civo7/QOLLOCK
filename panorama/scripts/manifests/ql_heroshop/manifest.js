// OWNS: Shop MainPanel and stats presentation, visibility & local classes (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_heroshop",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_heroshop"),
            { key: "HUD_SHOP_ENABLED", type: "toggle" },
            { key: "ENABLE_HERO_SCENE_PANEL", type: "toggle", label: "Hero", description: "Shows your character in the shop menu." },
            { key: "DISABLE_QUICK_BUY", type: "toggle", invert: true, label: "Quick Buy", description: "The item buying auto queue system in the shop menu." },
            { key: "ENABLE_ENHANCED_QUICKBUY", type: "toggle" },
            { key: "ENHANCED_QUICKBUY_COUNT", type: "slider", label: "Enhanced Count", description: "Controls how many enhanced quickbuy preview items are shown." },
            { key: "ENABLE_QUICKBUY_CLICK_TO_NOTIFY", type: "toggle", label: "Click to Notify", description: "Notify your teammates in chat about how close you are to a quickbuy purchase." },
            { key: "SHOP_OFFSET_X", type: "slider" },
            { key: "SHOP_OFFSET_Y", type: "slider" },
            { key: "SHOP_OPACITY", type: "slider" },
            { key: "SHOP_SCALE", type: "slider" },
            { key: "ENABLE_SIMPLIFY_SHOP", type: "toggle" },
            { key: "ENABLE_SIMPLIFY_ITEMS", type: "toggle" },
            { key: "DISABLE_SHOP_BLUE", type: "toggle" },
            { key: "ENABLE_SHOP_STATS", type: "toggle" },
            { key: "ENABLE_SIMPLIFY_SHOP_STATS", type: "toggle" },
            { key: "SHOP_STATS_X_OFFSET", type: "slider" },
            { key: "SHOP_STATS_Y_OFFSET", type: "slider" },
            { key: "SHOP_STATS_SCALE", type: "slider" },
            { key: "SHOP_STATS_OPACITY", type: "slider" },
            { key: "ENABLE_SHOP_RECENT_PURCHASES", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const U = QOL.utils;
            const S = QOL.core.Scheduler;
            const shopResolver = QOL.panelCache.createIdResolver("CitadelHudHeroShop", {
                retryMs: 1000, ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }], validateOwnerPath: true
            });
            const mainResolver = QOL.panelCache.createIdResolver("MainPanel", {
                retryMs: 1000, ownerPath: ["Shop"], validateOwnerPath: true
            });
            const owners = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            let shop = null, model = null, pending = null, retry = null, enabled = false;

            const number = (cfg, key) => QOL.settings.readNumber(key, cfg[key]);
            const on = (cfg, key) => Number(cfg[key] === undefined ? QOL_DEFAULT_CONFIG[key] : cfg[key]) === 1;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const x = number(cfg, "SHOP_OFFSET_X"), y = number(cfg, "SHOP_OFFSET_Y");
                const scale = number(cfg, "SHOP_SCALE"), opacity = U.NormalizeOpacityNumber(cfg.SHOP_OPACITY ?? 1, 1);
                const hidden = !on(cfg, "HUD_SHOP_ENABLED");
                const styles = {};
                if (x !== 0) styles.x = x + "px";
                if (y !== 0) styles.y = -y + "px";
                if (scale !== 1) styles.uiScale = Math.round(scale * 100) + "%";
                if (opacity !== 1) styles.opacity = opacity.toFixed(2);
                if (hidden) styles.visibility = "collapse";

                const statsEnabled = on(cfg, "ENABLE_SHOP_STATS");
                const statsStyles = {};
                if (statsEnabled) {
                    const statsX = number(cfg, "SHOP_STATS_X_OFFSET"), statsY = number(cfg, "SHOP_STATS_Y_OFFSET");
                    const statsScale = number(cfg, "SHOP_STATS_SCALE"), statsOpacity = number(cfg, "SHOP_STATS_OPACITY");
                    if (statsX !== 0) statsStyles.x = statsX + "px";
                    if (statsY !== 0) statsStyles.y = -statsY + "px";
                    if (statsScale !== 100) statsStyles.uiScale = statsScale + "%";
                    if (statsOpacity !== 1) statsStyles.opacity = statsOpacity.toFixed(2);
                }

                const classes = {};
                if (statsEnabled && on(cfg, "ENABLE_SIMPLIFY_SHOP_STATS")) classes.simplify_shop_stats_active = true;
                if (on(cfg, "ENABLE_SIMPLIFY_SHOP")) classes.simplify_shop_active = true;
                if (on(cfg, "ENABLE_SIMPLIFY_ITEMS")) classes.simplify_items_active = true;
                if (on(cfg, "DISABLE_SHOP_BLUE")) classes.disable_shop_blue_active = true;
                if (on(cfg, "ENABLE_SHOP_RECENT_PURCHASES")) classes.shop_recent_purchases_active = true;

                const customized = hidden || Object.keys(styles).length > 0 || Object.keys(statsStyles).length > 0 ||
                    Object.keys(classes).length > 0 || QOL.presentation.hasStateHiding("shop", cfg);
                return { hidden, styles, statsStyles: Object.keys(statsStyles).length ? statsStyles : null, classes, customized };
            }

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }

            function update(force = false) {
                if (!enabled || !model) return;
                if (!model.customized) { stopRetry(); owners.clear(); return; }
                const root = P.findHud($.GetContextPanel());
                const currentShop = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud") ?
                    shopResolver.resolve(root, force) : null;
                if (currentShop !== shop) {
                    shop = currentShop;
                    mainResolver.reset();
                }
                if (!P.isAlive(shop)) {
                    owners.clear();
                    if (!retry) retry = S.scheduleOnce(() => { retry = null; update(true); }, 1.0, ctx.id);
                    return;
                }
                stopRetry();
                const main = mainResolver.resolve(shop, force);
                // Stats are optional and may move while still valid. This runs on
                // settings/native transitions, not a per-frame lookup.
                const stats = model.statsStyles ? P.findChild(P.findChild(P.findChild(shop, "Shop"), "NavPanel"), "TestPanel") : null;
                owners.retain([shop, main, stats].filter(P.isAlive));
                owners.apply(shop, {}, model.classes);
                if (P.isAlive(main)) owners.apply(main, QOL.presentation.visibilityStyles("shop", QOL.presentation.visibilityConfig(ctx), root, model.styles), { "qol-hidden": model.hidden });
                if (P.isAlive(stats) && model.statsStyles) owners.apply(stats, model.statsStyles);
            }

            function refreshSettings() {
                if (!enabled) return;
                model = readModel();
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update(true);
            }

            function onShopTransition() {
                if (!enabled || !model?.customized || pending) return;
                pending = S.scheduleOnce(() => { pending = null; update(true); }, 0, ctx.id);
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    enabled = true;
                    ctx.events?.on("engine:shop_opened", onShopTransition);
                    ctx.events?.on("engine:shop_closed", onShopTransition);
                    ctx.events?.on("engine:game_state_changed", onShopTransition);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    enabled = false;
                    ctx.events?.off("engine:shop_opened", onShopTransition);
                    ctx.events?.off("engine:shop_closed", onShopTransition);
                    ctx.events?.off("engine:game_state_changed", onShopTransition);
                    if (pending) { pending.stop(); pending = null; }
                    stopRetry();
                    owners.clear();
                    shop = model = null;
                    shopResolver.reset(); mainResolver.reset();
                }
            }, update);
        },
        test() {
            const shop = QOL.core.panel.findTraverse($.GetContextPanel(), "CitadelHudHeroShop");
            return shop ? { passed: true, name: "Hero shop panel exists", message: "" } : null;
        }
    });
})();
