// OWNS: Custom hit-marker lines, styling and preview state (0 Hz event-driven).
(() => {
    "use strict";
    const P = QOL.core.panel;
    const KEYS = ["CUSTOM_HITMARKER_SIZE", "CUSTOM_HITMARKER_CRIT_SIZE", "CUSTOM_HITMARKER_THICKNESS", "CUSTOM_HITMARKER_OFFSET"];

    QOL.core.FeatureRegistry.register({
        id: "ql_hit_marker",
        enableKey: "ENABLE_CUSTOM_HITMARKER",
        enabledByDefault: false,
        settings: [
            ...["ENABLE_CUSTOM_HITMARKER", "ENABLE_CUSTOM_HITMARKER_SHADOW", "ENABLE_CUSTOM_HITMARKER_HIDE_GLOW"].map(key => ({ key, type: "toggle" })),
            ...KEYS.map(key => ({ key, type: "slider" })),
            ...["CUSTOM_HITMARKER_COLOR", "CUSTOM_HITMARKER_CRIT_COLOR"].map(key => ({ key, type: "palette" }))
        ],
        create(ctx) {
            const hostResolver = QOL.panelCache.createIdResolver("hit_markers", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive", "crosshair", "gun", "gun_data"]
            });
            const tree = P.createOwnedTree();
            const native = P.createNativeStyleOwner();
            const signatures = new Map();
            const groups = ["Normal", "Crit"].map(name => ({
                id: "QOLHitMarker" + name,
                entries: [0, 1, 2, 3].map(index => ({ id: "QOLHitMarker" + name + "Line" + index }))
            }));
            let running = false, host = null, model = null, retry = null;

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function release() {
                stopRetry();
                native.clear(); tree.clear(); signatures.clear(); host = null;
            }

            function readModel() {
                const cfg = ctx.config.view();
                const number = key => QOL.settings.readNumber(key, cfg[key]);
                const offset = number("CUSTOM_HITMARKER_OFFSET"), thickness = number("CUSTOM_HITMARKER_THICKNESS");
                const outline = QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SHADOW") ? "fill #000000df 0px 0px 1px 2px" : "";
                const glow = !QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_HIDE_GLOW");
                const plans = [false, true].map(crit => {
                    const width = number(crit ? "CUSTOM_HITMARKER_CRIT_SIZE" : "CUSTOM_HITMARKER_SIZE");
                    const color = P.resolvePaletteColor(cfg[crit ? "CUSTOM_HITMARKER_CRIT_COLOR" : "CUSTOM_HITMARKER_COLOR"]) || (crit ? "yellow" : "white");
                    const shadow = [outline, crit && glow ? "fill #ff0000 0px 0px 10px 0px" : ""].filter(Boolean).join(", ") || "none";
                    return [[45, -1, -1], [-45, 1, -1], [-45, -1, 1], [45, 1, 1]].map(([angle, x, y]) => ({
                        width: width + "px", height: thickness + "px", backgroundColor: color,
                        boxShadow: shadow,
                        transform: "rotateZ(" + angle + "deg) translateX(" + x * offset + "px) translateY(" + y * offset + "px)"
                    }));
                });
                return { enabled: QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER"), plans };
            }

            function update() {
                if (!running || !model) return;
                if (!model.enabled) { release(); return; }
                const root = P.findHud($.GetContextPanel());
                const current = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud") ? hostResolver.resolve(root) : null;
                if (current !== host) { release(); host = current; }
                if (!P.isAlive(host)) {
                    if (!retry) retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.75, ctx.id);
                    return;
                }
                stopRetry();
                if (!tree.sweep()) signatures.clear();
                let complete = true;
                for (let g = 0; g < groups.length; g++) {
                    const group = groups[g];
                    const parent = tree.child(host, "Panel", group.id);
                    const lines = tree.children(parent, "Panel", group.entries);
                    for (let i = 0; i < lines.length; i++) {
                        const line = lines[i];
                        if (!P.isAlive(line)) { complete = false; continue; }
                        const result = P.syncStyles(line, model.plans[g][i], signatures.get(line));
                        signatures.set(line, result.sig);
                        if (result.sig === null) complete = false;
                    }
                }
                const preview = complete && QOL.presentation.preview.selected(root, "hitMarker");
                native.apply(host, preview ? { opacity: "1" } : {}, {
                    "qol-custom-hitmarker": complete, "qol-hitmarker-preview": preview
                });
            }

            function refresh() { if (running) { model = readModel(); update(); } }
            const onEvent = () => { if (running) update(); };

            return {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    ctx.events.on("presentation:preview_changed", onEvent);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("presentation:preview_changed", onEvent);
                    release(); tree.dispose(); hostResolver.reset(); model = null;
                }
            };
        }
    });
})();
