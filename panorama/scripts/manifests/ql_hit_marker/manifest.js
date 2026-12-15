// OWNS: Custom hit-marker lines and preview. Only owner recovery polls while enabled.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const OWNER_CHECK_SECONDS = 0.75;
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
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive", "crosshair", "gun", "gun_data"],
                validateOwnerPath: true, retryMs: OWNER_CHECK_SECONDS * 1000, refreshMs: OWNER_CHECK_SECONDS * 1000
            });
            const tree = P.createOwnedTree();
            const native = P.createNativeStyleOwner();
            const signatures = new Map();
            const groups = ["Normal", "Crit"].map(name => ({
                id: "QOLHitMarker" + name,
                entries: [0, 1, 2, 3].map(index => ({ id: "QOLHitMarker" + name + "Line" + index }))
            }));
            let running = false, host = null, model = null, root = null, ownerCheck = null, renderIncomplete = false;

            function release() {
                native.clear(); tree.clear(); signatures.clear(); host = null;
                renderIncomplete = false;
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

            function checkOwner(force = false) {
                const currentRoot = P.findHud($.GetContextPanel());
                const currentHost = P.isAlive(currentRoot) && (currentRoot.id === "Hud" || currentRoot.paneltype === "CitadelHud")
                    ? hostResolver.resolve(currentRoot, force) : null;
                if (currentRoot === root && currentHost === host) return false;
                release(); root = currentRoot; host = currentHost;
                return true;
            }

            function render() {
                if (!P.isAlive(host)) return;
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
                const applied = native.apply(host, preview ? { opacity: "1" } : {}, {
                    "qol-custom-hitmarker": complete, "qol-hitmarker-preview": preview
                });
                renderIncomplete = !complete || !applied;
            }

            function update(force = false) {
                if (!running || !model?.enabled) return;
                checkOwner(force);
                render();
            }

            function refresh() {
                if (!running) return;
                model = readModel();
                if (!model.enabled) { ownerCheck?.stop(); ownerCheck = null; release(); hostResolver.reset(); root = null; return; }
                update();
                if (!ownerCheck) ownerCheck = QOL.core.Scheduler.createPollLoop(() => {
                    if (checkOwner() || renderIncomplete) render();
                }, OWNER_CHECK_SECONDS, ctx.id);
            }

            const onGameState = () => update(true);
            const onPreview = () => update();

            return {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", onGameState);
                    ctx.events.on("presentation:preview_changed", onPreview);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", onGameState);
                    ctx.events.off("presentation:preview_changed", onPreview);
                    ownerCheck?.stop(); ownerCheck = null;
                    release(); tree.dispose(); hostResolver.reset(); model = root = null;
                }
            };
        }
    });
})();
