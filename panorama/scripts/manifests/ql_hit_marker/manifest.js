// OWNS: Custom hit-marker lines, presentation settings and native-host class leases.
// DOES NOT OWN: Native hit/crit state, hit duration or the gun/crosshair layout.
// Native element_gun.xml/css and October 3 capture establish gun_data > hit_markers.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const KEYS = ["CUSTOM_HITMARKER_SIZE", "CUSTOM_HITMARKER_CRIT_SIZE", "CUSTOM_HITMARKER_THICKNESS", "CUSTOM_HITMARKER_OFFSET"];
    const SWAY_NUMBERS = ["CUSTOM_HITMARKER_SWAY_ANGLE", "CUSTOM_HITMARKER_SWAY_DISTANCE", "CUSTOM_HITMARKER_SWAY_DURATION",
        "CUSTOM_HITMARKER_SWAY_SPEED", "CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER"];
    const POLL_RATE = 0.5;
    // rate-exempt: optional sway polls at frame rate to observe short native hit states and animate smoothly; it returns to POLL_RATE when off.
    const SWAY_FRAME_INTERVAL = 0.016;
    QOL.core.FeatureRegistry.register({
        id: "ql_hit_marker",
        enableKey: "ENABLE_CUSTOM_HITMARKER",
        enabledByDefault: false,
        settings: [
            ...["ENABLE_CUSTOM_HITMARKER", "ENABLE_CUSTOM_HITMARKER_SHADOW", "ENABLE_CUSTOM_HITMARKER_HIDE_GLOW"].map(key => ({ key, type: "toggle" })),
            ...KEYS.map(key => ({ key, type: "slider" })),
            ...["CUSTOM_HITMARKER_COLOR", "CUSTOM_HITMARKER_CRIT_COLOR"].map(key => ({ key, type: "palette" })),
            ...["ENABLE_CUSTOM_HITMARKER_SWAY", "CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION"].map(key => ({ key, type: "toggle" })),
            ...SWAY_NUMBERS.map(key => ({ key, type: "slider" }))
        ],
        create(ctx) {
            const tree = P.createOwnedTree(), native = P.createNativeStyleOwner(), signatures = new Map();
            let nextDiscovery = 0;
            const groups = ["Normal", "Crit"].map(name => ({ id: "QOLHitMarker" + name,
                entries: [0, 1, 2, 3].map(index => ({ id: "QOLHitMarker" + name + "Line" + index })) }));
            const animation = { active: false, crit: false, start: 0, direction: 1, scale: 1 };
            let running = false, host = null, model = null, loop = null, observedHit = null;

            function release() {
                native.clear();
                tree.clear();
                signatures.clear();
                for (const group of groups) {
                    group.panel = null;
                    group.lines = null;
                    group.moving = false;
                }
                host = null;
                observedHit = null;
                animation.active = false;
                nextDiscovery = 0;
            }

            function readModel() {
                const cfg = ctx.config.view(), number = key => QOL.settings.readNumber(key, cfg[key]);
                const offset = number("CUSTOM_HITMARKER_OFFSET"), thickness = number("CUSTOM_HITMARKER_THICKNESS");
                const outline = QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SHADOW") ? "fill #000000df 0px 0px 1px 2px" : "";
                const glow = !QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_HIDE_GLOW");
                const plans = [false, true].map(crit => {
                    const width = number(crit ? "CUSTOM_HITMARKER_CRIT_SIZE" : "CUSTOM_HITMARKER_SIZE");
                    const color = P.resolvePaletteColor(cfg[crit ? "CUSTOM_HITMARKER_CRIT_COLOR" : "CUSTOM_HITMARKER_COLOR"]) || (crit ? "yellow" : "white");
                    const shadow = [outline, crit && glow ? "fill #ff0000 0px 0px 10px 0px" : ""].filter(Boolean).join(", ") || "none";
                    // Match the native four corner transforms without letting a
                    // customized normal value cascade into the critical marker.
                    return [[45, -1, -1], [-45, 1, -1], [-45, -1, 1], [45, 1, 1]].map(([angle, x, y]) => ({
                        width: width + "px", height: thickness + "px", backgroundColor: color,
                        boxShadow: shadow,
                        transform: "rotateZ(" + angle + "deg) translateX(" + x * offset + "px) translateY(" + y * offset + "px)"
                    }));
                });
                const sway = {
                    enabled: QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SWAY"),
                    angle: number("CUSTOM_HITMARKER_SWAY_ANGLE"),
                    distance: number("CUSTOM_HITMARKER_SWAY_DISTANCE"),
                    durationMs: number("CUSTOM_HITMARKER_SWAY_DURATION") * 1000,
                    speed: number("CUSTOM_HITMARKER_SWAY_SPEED"),
                    critMultiplier: number("CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER"),
                    random: QOL.utils.IsCfgEnabled(cfg, "CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION")
                };
                return { enabled: QOL.utils.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER"), plans, sway };
            }

            function trigger(crit, now) {
                const sway = model.sway;
                // One roll picks both direction and a small strength variation, so
                // the spring does not look identical on every hit.
                const roll = sway.random ? Math.random() : 0.5;
                animation.active = true; animation.start = now; animation.crit = crit;
                animation.direction = roll < 0.5 ? -1 : 1;
                animation.scale = sway.random ? 0.82 + Math.abs(roll * 2 - 1) * 0.18 : 1;
            }

            function sample(now) {
                if (!animation.active) return null;
                const sway = model.sway;
                const elapsed = now - animation.start;
                if (!Number.isFinite(elapsed) || elapsed < 0) { animation.active = false; return null; }
                if (elapsed >= sway.durationMs) { animation.active = false; return null; }
                const t = elapsed / 1000, u = elapsed / sway.durationMs;
                const fade = (1 - u) * (1 - u), phase = 2 * Math.PI * sway.speed * t;
                const gain = (animation.crit ? sway.critMultiplier : 1) * animation.scale;
                const angle = sway.angle * gain, distance = sway.distance * gain;
                const wave = Math.sin(phase);
                const theta = animation.direction * angle * wave * fade;
                const tx = animation.direction * distance * wave * fade;
                const ty = animation.direction * distance * 0.55 * (1 - Math.cos(phase)) * fade;
                const splay = [0, 1, 2, 3].map(index => {
                    const tilt = wave + 0.32 * Math.sin(2 * phase + index * 0.65) - 0.32 * Math.sin(index * 0.65);
                    return (animation.direction * angle * 0.26 * fade * tilt).toFixed(2);
                });
                return { crit: animation.crit, transform: "translateX(" + tx.toFixed(2) + "px) translateY(" + ty.toFixed(2) + "px) rotateZ(" + theta.toFixed(2) + "deg)", splay };
            }

            function update() {
                if (!running || !model) return;
                if (!model.enabled) { release(); return; }
                const now = Date.now();
                const discover = !model.sway.enabled || now >= nextDiscovery || (host && !P.isAlive(host));
                if (discover) {
                    const root = P.findHud($.GetContextPanel());
                    const core = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud")
                        ? P.findChildByClass(root, "HudCore") : null;
                    const current = QOL.core.hitState.resolve(core);
                    if (current !== host) {
                        release();
                        host = current;
                    }
                    nextDiscovery = now + POLL_RATE * 1000;
                    if (host) reconcile(root);
                }
                if (!host || !model.sway.enabled) return;

                const hit = QOL.core.hitState.read(host);
                if (hit && hit !== observedHit) trigger(hit === "crit", now);
                observedHit = hit;
                if (animation.active) applyPose(sample(now));
            }

            // Frames only touch transforms. Native discovery, preview leases and
            // structural repairs keep the ordinary marker's slower cadence.
            function applyPose(pose) {
                for (let i = 0; i < groups.length; i++) {
                    const group = groups[i];
                    const motion = pose && pose.crit === (i === 1) ? pose : null;
                    if (!group.moving && !motion) continue;
                    if (!P.isAlive(group.panel) || !group.lines.every(P.isAlive)) {
                        continue;
                    }
                    const transform = motion ? motion.transform : "none";
                    if (group.lastTransform !== transform) {
                        group.panel.style.transform = transform;
                        group.lastTransform = transform;
                    }
                    for (let j = 0; j < group.lines.length; j++) {
                        const rest = model.plans[i][j].transform;
                        const value = motion ? rest + " rotateZ(" + motion.splay[j] + "deg)" : rest;
                        if (group.transforms[j] === value) continue;
                        group.lines[j].style.transform = value;
                        group.transforms[j] = value;
                    }
                    group.moving = Boolean(motion);
                }
            }

            function reconcile(root) {
                if (!tree.sweep()) signatures.clear();
                let complete = true;
                for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
                    const group = groups[groupIndex], parent = tree.child(host, "Panel", group.id);
                    if (!P.isAlive(parent)) { complete = false; continue; }
                    const lines = tree.children(parent, "Panel", group.entries);
                    if (parent !== group.panel) {
                        group.panel = parent;
                        parent.style.transform = "none";
                        group.lastTransform = "none";
                        group.moving = false;
                    }
                    group.lines = lines;
                    group.transforms = [];
                    for (let index = 0; index < lines.length; index++) {
                        const line = lines[index];
                        if (!P.isAlive(line)) { complete = false; continue; }
                        const plan = model.plans[groupIndex][index];
                        const result = P.syncStyles(line, plan, signatures.get(line));
                        signatures.set(line, result.sig);
                        if (result.sig === null) complete = false;
                    }
                }
                const preview = complete && QOL.presentation.preview.selected(root, "hitMarker");
                native.apply(host, preview ? { opacity: "1" } : {}, {
                    "qol-custom-hitmarker": complete, "qol-hitmarker-preview": preview
                });
            }

            function refresh() {
                if (!running) return;
                model = readModel();
                nextDiscovery = 0;
                if (!model.sway.enabled) {
                    observedHit = null;
                    animation.active = false;
                    applyPose(null);
                }
                if (loop) loop.reschedule(model.sway.enabled ? SWAY_FRAME_INTERVAL : POLL_RATE);
                update();
            }
            return {
                onEnable() {
                    running = true; refresh();
                    loop = QOL.core.Scheduler.createPollLoop(update, model.sway.enabled ? SWAY_FRAME_INTERVAL : POLL_RATE, ctx.id);
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = false; if (loop) loop.stop(); loop = null;
                    animation.active = false; release(); model = null; tree.dispose();
                }
            };
        }
    });
})();
