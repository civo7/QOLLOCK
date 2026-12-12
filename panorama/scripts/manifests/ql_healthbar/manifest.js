// OWNS: Healthbar settings model, variant routing, 0Hz for static variants (0/1/3).
(() => {
    "use strict";
    const H = QOL.healthbar;
    const P = QOL.core.panel;

    QOL.core.FeatureRegistry.register({
        id: "ql_healthbar",
        enabledByDefault: true,
        settings: [
            ...QOL.presentation.stateSettings("ql_healthbar"),
            { key: "HEALTHBAR_TYPE", type: "dropdown", options: [0, 1, 2, 3, 4, 5] },
            { key: "ENABLE_MINECRAFT_HEALTH_NUMBERS", type: "toggle", label: "Health Numbers", description: "Show current / max HP numbers over the Minecraft hearts." },
            { key: "PLAYER_HEALTHBAR_SCALE", type: "slider" },
            { key: "PLAYER_HEALTHBAR_OPACITY", type: "slider" },
            { key: "PLAYER_HEALTHBAR_X_OFFSET", type: "slider" },
            { key: "PLAYER_HEALTHBAR_Y_OFFSET", type: "slider" },
            { key: "PLAYER_HEALTHBAR_ACCENT_COLOR", type: "palette" },
            { key: "MINIMALIST_HEALTHBAR_X_OFFSET", type: "slider" },
            { key: "MINIMALIST_HEALTHBAR_Y_OFFSET", type: "slider" },
            { key: "ENABLE_COLORED_HEALTHBAR", type: "toggle" },
            { key: "ENABLE_COLOR_WARNING_25", type: "toggle" },
            { key: "ENABLE_COLOR_WARNING_65", type: "toggle" },
            { key: "ENABLE_COLOR_WARNING_75", type: "toggle" }
        ],
        create(ctx) {
            const accent = H.accent.create(ctx);
            const shared = H.minimalist.create({ id: ctx.id, accent });
            const budhud = H.budhud.create(ctx);
            const fg = H.fg.create(ctx);
            const mc = H.mc.create(ctx);
            const owners = [shared, accent, budhud, fg, mc];
            let model = null, loop = null, active = false;

            function readModel() {
                const cfg = { ...QOL.presentation.captureVisibility(ctx, ctx.config.view()) };
                return { cfg, type: Number(cfg.HEALTHBAR_TYPE) || 0, accentEnabled: H.accent.readIndex(cfg) !== 0 };
            }

            function desiredInterval(type, hideout, mcGameplay, preview, mounted) {
                const mountRetry = mounted ? 0 : 0.5;
                if (type === 5) return hideout && !mcGameplay && !preview ? 0.5 : 0.05;
                if (type === 2 || type === 4) {
                    if (hideout && !preview) return model.accentEnabled ? mountRetry : 0;
                    return type === 4 ? 0.1 : (fg.hasHero && fg.hasHero() ? 2.0 : 0.25);
                }
                if (preview) return 0.25;
                return mountRetry;
            }

            function syncLoop(interval) {
                if (interval <= 0) {
                    if (loop) { loop.stop(); loop = null; }
                } else if (!loop) {
                    // rate-exempt: animated Minecraft hearts use 20Hz; Budhud 10Hz; FG 4Hz.
                    loop = QOL.core.Scheduler.createPollLoop(() => update(true), interval, ctx.id);
                } else {
                    loop.reschedule(interval);
                }
            }

            function update(fromPoll = false) {
                if (!active || !model) return;
                const root = $.GetContextPanel();
                if (!P.isAlive(root)) return;
                const type = model.type;
                const hideout = QOL.core.hud.isInHideout(root);
                const preview = QOL.presentation.preview.selected(P.findHud(root), "healthbar");
                const mcGameplay = type === 5 && (!hideout || QOL.core.hud.isGameplayHudShown(root));
                // A tick that may stop the loop cannot leave a cached miss to expire later.
                const reuseSource = fromPoll === true && desiredInterval(type, hideout, mcGameplay, preview, true) > 0;
                const mounted = shared.update(root, model.cfg, type === 1, reuseSource);

                if ((type === 2 && !hideout) || (type === 2 && preview)) fg.update(root, model.cfg);
                else if (fg.isActive()) fg.release();

                if (type === 4 && (!hideout || preview)) budhud.update(root, model.cfg, type, QOL.utils.PerfNowMs());
                else if (budhud.isActive()) budhud.release();

                if (type === 5) {
                    if (mcGameplay || preview) mc.update(root, model.cfg, QOL.utils.PerfNowMs(), true);
                    else if (mc.isActive()) mc.release();
                } else if (mc.isActive()) {
                    mc.release();
                }

                syncLoop(desiredInterval(type, hideout, mcGameplay, preview, mounted));
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update();
            }

            function release() {
                let error = null;
                for (const owner of owners) {
                    try { owner.release(); } catch (failure) { if (!error) error = failure; }
                }
                model = null;
                if (error) throw error;
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    if (loop) { loop.stop(); loop = null; }
                    release();
                }
            }, update);
        },
        test() {
            const container = P.findTraverse($.GetContextPanel(), "health_and_abilities_container");
            return {
                passed: !!container,
                name: "Healthbar container panel exists",
                message: container ? "" : "health_and_abilities_container not found",
                assertions: [{ passed: !!container, name: "health_and_abilities_container panel exists" }]
            };
        }
    });
})();
