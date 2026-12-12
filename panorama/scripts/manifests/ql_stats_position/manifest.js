// OWNS: Shared x/y offsets and visibility of native stats panels (0 Hz event-driven).
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    Q.core.FeatureRegistry.register({
        id: "ql_stats_position",
        enabledByDefault: true,
        isEnabled: cfg => Number(cfg.ENABLE_STATS_POSITION) === 1 || Q.presentation.hasStateHiding("playerStats", cfg),
        settings: [
            { key: "ENABLE_STATS_POSITION", type: "toggle" },
            { key: "STATS_POSITION_X_OFFSET", type: "slider" },
            { key: "STATS_POSITION_Y_OFFSET", type: "slider" },
            { key: "STATS_POSITION_HIDE_NORMAL", type: "toggle" },
            { key: "STATS_POSITION_HIDE_SCOREBOARD", type: "toggle" }
        ],
        create(ctx) {
            const path = [{ id: "Hud", optional: true }, { className: "HudCore" }];
            const retryMs = 750;
            const activeResolver = Q.panelCache.createIdResolver("hudActivePlayerStats", {
                retryMs, validateOwnerPath: true, ownerPath: path
            });
            const legacyResolver = Q.panelCache.createIdResolver("hudPlayerStats", {
                retryMs, validateOwnerPath: true, ownerPath: [...path, "StatsAndModsContainer", "LowerLeft"]
            });
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            let model = null, retry = null, running = false;
            let hadActive = false, hadLegacy = false;

            function readModel() {
                const cfg = ctx.config.view();
                const x = Number(cfg.ENABLE_STATS_POSITION) === 1 ? QOL.settings.readNumber("STATS_POSITION_X_OFFSET", cfg.STATS_POSITION_X_OFFSET) : 0;
                const y = Number(cfg.ENABLE_STATS_POSITION) === 1 ? QOL.settings.readNumber("STATS_POSITION_Y_OFFSET", cfg.STATS_POSITION_Y_OFFSET) : 0;
                const customized = x !== 0 || y !== 0 || Q.presentation.hasStateHiding("playerStats", cfg);
                return { x, y, customized, visibilityConfig: cfg };
            }

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function scheduleRetry() {
                if (retry || !running || !model?.customized) return;
                retry = Q.core.Scheduler.scheduleOnce(() => { retry = null; update(true); }, retryMs / 1000, ctx.id);
            }

            function release() {
                stopRetry();
                styles.clear();
                activeResolver.reset();
                legacyResolver.reset();
                hadActive = false;
                hadLegacy = false;
            }

            function update(forceMissing = false) {
                if (!running || !model) return;
                if (!model.customized) { release(); return; }
                const root = P.findHud($.GetContextPanel());
                const validRoot = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud");
                const legacyPanel = validRoot ? legacyResolver.resolve(root, forceMissing && !hadLegacy) : null;
                const activePanel = validRoot ? activeResolver.resolve(root, forceMissing && !hadActive) : null;
                const owners = [legacyPanel, activePanel].filter(P.isAlive);
                const lostOwner = (hadActive && !activePanel) || (hadLegacy && !legacyPanel);
                hadActive = !!activePanel;
                hadLegacy = !!legacyPanel;

                // Only a new loss starts a fresh backoff; a lone owner can be a stable layout.
                if (lostOwner || owners.length === 2) stopRetry();
                if (lostOwner || !owners.length) scheduleRetry();
                styles.retain(owners);
                if (!owners.length) return;
                const panel = Q.presentation.chooseStatsPanel(legacyPanel, activePanel);
                const hidden = Q.presentation.shouldHide("playerStats", model.visibilityConfig, root);
                const properties = {};
                if (model.x) properties.x = model.x + "px";
                if (model.y) properties.y = -model.y + "px";
                for (const owner of owners) {
                    styles.apply(owner, hidden && owner === panel ? { ...properties, opacity: "0" } : properties);
                }
            }

            function refreshSettings() {
                if (!running) return;
                model = readModel();
                update();
            }

            const onEvent = () => { if (running && model?.customized) update(); };

            return {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:scoreboard_toggle", onEvent);
                    ctx.events.on("engine:game_state_changed", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:scoreboard_toggle", onEvent);
                    ctx.events.off("engine:game_state_changed", onEvent);
                    release();
                    model = null;
                }
            };
        },
        test() {
            const root = Q.core.hud.findHud();
            const panel = Q.presentation.chooseStatsPanel(P.findTraverse(root, "hudPlayerStats"), P.findTraverse(root, "hudActivePlayerStats"));
            return { passed: !!panel, name: "Player stats panel exists", message: panel ? "" : "Native player stats owner not found" };
        }
    });
})();
