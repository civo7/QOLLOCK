// OWNS: Native minimap district label geometry & visibility (0 Hz event-driven).
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_minimap_location",
        enabledByDefault: true,
        settings: [
            { key: "ENABLE_MINIMAP_LOCATION", type: "toggle" },
            { key: "MINIMAP_LOCATION_X_OFFSET", type: "slider" },
            { key: "MINIMAP_LOCATION_Y_OFFSET", type: "slider" },
            { key: "MINIMAP_LOCATION_ANGLE", type: "slider" },
            { key: "MINIMAP_LOCATION_SCALE", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const owned = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            let styles = null, retry = null, active = false;

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }

            function update() {
                if (!active) return;
                if (!styles) { stopRetry(); owned.clear(); return; }
                const minimap = QOL.core.hud.getMinimapPanels($.GetContextPanel());
                const panel = minimap?.location || null;
                if (!P.isAlive(panel)) {
                    owned.clear();
                    if (!retry) retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.75, ctx.id);
                    return;
                }
                stopRetry();
                owned.retain([panel]);
                owned.apply(panel, styles);
            }

            function refreshSettings() {
                if (!active) return;
                const cfg = ctx.config.view();
                const x = QOL.settings.readNumber("MINIMAP_LOCATION_X_OFFSET", cfg.MINIMAP_LOCATION_X_OFFSET);
                const y = QOL.settings.readNumber("MINIMAP_LOCATION_Y_OFFSET", cfg.MINIMAP_LOCATION_Y_OFFSET);
                const angle = QOL.settings.readNumber("MINIMAP_LOCATION_ANGLE", cfg.MINIMAP_LOCATION_ANGLE);
                const scale = QOL.settings.readNumber("MINIMAP_LOCATION_SCALE", cfg.MINIMAP_LOCATION_SCALE);
                const next = {};
                if (x !== 0) next.x = x + "px";
                if (y !== 0) next.y = -y + "px";
                if (angle !== QOL_DEFAULT_CONFIG.MINIMAP_LOCATION_ANGLE) next.transform = "rotateZ(" + angle + "deg)";
                if (scale !== 100) next.uiScale = scale + "%";
                if (Number(cfg.ENABLE_MINIMAP_LOCATION) !== 1) next.visibility = "collapse";
                styles = Object.keys(next).length ? next : null;
                update();
            }

            const onEvent = () => { if (active && styles) update(); };

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    owned.clear();
                    styles = null;
                }
            };
        }
    });
})();
