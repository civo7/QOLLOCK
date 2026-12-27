(() => {
    "use strict";
    function findChat(root) {
        const P = QOL.core.panel;
        if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) return null;
        return P.findChild(P.findChildByClass(root, "HudCore"), "Chat");
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_chat_geometry",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_chat_geometry"),
            { key: "ENABLE_CHAT", type: "toggle" },
            { key: "CHAT_OPACITY", type: "slider" },
            { key: "CHAT_SCALE", type: "slider", label: "Size", description: "Adjust size of the in-game chat." },
            { key: "CHAT_X_OFFSET", type: "slider", label: "Horizontal Offset", description: "Adjust horizontal position of the in-game chat." },
            { key: "CHAT_Y_OFFSET", type: "slider", label: "Vertical Offset", description: "Adjust vertical position of the in-game chat." }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const styles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px", uiScale: "100%" }, releasePosition: true });
            let model = null, retry = null, active = false;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const next = {};
                const shown = cfg.ENABLE_CHAT === undefined || Number(cfg.ENABLE_CHAT) === 1;
                const x = QOL.settings.readNumber("CHAT_X_OFFSET", cfg.CHAT_X_OFFSET);
                const y = QOL.settings.readNumber("CHAT_Y_OFFSET", cfg.CHAT_Y_OFFSET);
                const scale = QOL.settings.readNumber("CHAT_SCALE", cfg.CHAT_SCALE);
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.CHAT_OPACITY ?? 1, 1);
                if (opacity !== 1) next.opacity = opacity.toFixed(2);
                if (!shown) next.visibility = "collapse";
                else {
                    if (x) next.x = x + "px";
                    if (y) next.y = -y + "px";
                    if (scale !== 100) next.uiScale = scale + "%";
                }
                const customized = Object.keys(next).length > 0 || QOL.presentation.hasStateHiding("chat", cfg);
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
                if (retry) return;
                const root = P.findHud($.GetContextPanel());
                const panel = findChat(root);
                if (!panel) { styles.clear(); scheduleRetry(); return; }
                styles.retain([panel]);
                styles.apply(panel, QOL.presentation.visibilityStyles("chat", QOL.presentation.visibilityConfig(ctx), root, model.styles));
            }

            function refresh() {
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
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("engine:scoreboard_toggle", onEvent);
                    styles.clear();
                    model = null;
                }
            }, update);
        },
        test() {
            const panel = findChat(QOL.core.panel.findHud());
            return panel ? { passed: true, name: "Native chat panel exists", message: "" } : null;
        }
    });
})();
