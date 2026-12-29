// OWNS: Custom hit-marker lines, presentation settings, optional sway animation and native-host class leases.
// DOES NOT OWN: Native hit/crit state, hit duration or the gun/crosshair layout.
// Runs at 0 Hz when sway is off; when sway is on, watches hits at 20 Hz (zero GetParent) and only runs 60 Hz during active sway motion.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const U = QOL.utils;
    const OWNER_CHECK_SECONDS = 0.75;
    // rate-exempt: sway watches short native hit states at 20 Hz and switches to 60 Hz only while animating (~0.42s).
    const SWAY_IDLE_INTERVAL = 0.05;
    const SWAY_FRAME_INTERVAL = 0.016;
    const KEYS = ["CUSTOM_HITMARKER_SIZE", "CUSTOM_HITMARKER_CRIT_SIZE", "CUSTOM_HITMARKER_THICKNESS", "CUSTOM_HITMARKER_OFFSET"];
    const SWAY_NUMBERS = [
        "CUSTOM_HITMARKER_SWAY_ANGLE", "CUSTOM_HITMARKER_SWAY_DISTANCE", "CUSTOM_HITMARKER_SWAY_DURATION",
        "CUSTOM_HITMARKER_SWAY_SPEED", "CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER"
    ];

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
            const tree = P.createOwnedTree();
            const native = P.createNativeStyleOwner();
            const signatures = new Map();
            const groups = ["Normal", "Crit"].map(name => ({
                id: "QOLHitMarker" + name,
                entries: [0, 1, 2, 3].map(index => ({ id: "QOLHitMarker" + name + "Line" + index })),
                panel: null,
                lines: null,
                transforms: [],
                lastTransform: "none",
                moving: false
            }));
            const animation = { active: false, crit: false, start: 0, direction: 1, scale: 1 };
            let running = false, root = null, hitChain = null, host = null, model = null;
            let ownerCheck = null, swayLoop = null, swayRate = 0, renderIncomplete = false, observedHit = null;

            function stopSwayLoop() {
                if (swayLoop) swayLoop.stop();
                swayLoop = null;
                swayRate = 0;
            }

            function release() {
                native.clear();
                tree.clear();
                signatures.clear();
                for (const group of groups) {
                    group.panel = null;
                    group.lines = null;
                    group.transforms = [];
                    group.lastTransform = "none";
                    group.moving = false;
                }
                hitChain = null;
                host = null;
                observedHit = null;
                animation.active = false;
                renderIncomplete = false;
            }

            function readModel() {
                const cfg = ctx.config.view();
                const number = key => QOL.settings.readNumber(key, cfg[key]);
                const offset = number("CUSTOM_HITMARKER_OFFSET"), thickness = number("CUSTOM_HITMARKER_THICKNESS");
                const outline = U.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SHADOW") ? "fill #000000df 0px 0px 1px 2px" : "";
                const glow = !U.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_HIDE_GLOW");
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
                const sway = {
                    enabled: U.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SWAY"),
                    angle: number("CUSTOM_HITMARKER_SWAY_ANGLE"),
                    distance: number("CUSTOM_HITMARKER_SWAY_DISTANCE"),
                    durationMs: number("CUSTOM_HITMARKER_SWAY_DURATION") * 1000,
                    speed: number("CUSTOM_HITMARKER_SWAY_SPEED"),
                    critMultiplier: number("CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER"),
                    random: U.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION")
                };
                return { enabled: U.IsCfgEnabled(cfg, "ENABLE_CUSTOM_HITMARKER"), plans, sway };
            }

            function trigger(crit, now) {
                const sway = model.sway;
                const roll = sway.random ? Math.random() : 0.5;
                animation.active = true;
                animation.start = now;
                animation.crit = crit;
                animation.direction = roll < 0.5 ? -1 : 1;
                animation.scale = sway.random ? 0.82 + Math.abs(roll * 2 - 1) * 0.18 : 1;
            }

            function sample(now) {
                if (!animation.active) return null;
                const sway = model.sway;
                const elapsed = now - animation.start;
                if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= sway.durationMs) {
                    animation.active = false;
                    return null;
                }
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
                return {
                    crit: animation.crit,
                    transform: "translateX(" + tx.toFixed(2) + "px) translateY(" + ty.toFixed(2) + "px) rotateZ(" + theta.toFixed(2) + "deg)",
                    splay
                };
            }

            function applyPose(pose) {
                for (let i = 0; i < groups.length; i++) {
                    const group = groups[i];
                    const motion = pose && pose.crit === (i === 1) ? pose : null;
                    if (!group.moving && !motion) continue;
                    if (!P.isAlive(group.panel) || !group.lines || !group.lines.every(P.isAlive)) continue;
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

            function checkOwner(force = false) {
                const currentRoot = P.findHud($.GetContextPanel());
                const nextChain = QOL.core.hitState.resolveChain(currentRoot, force);
                const currentHost = nextChain ? nextChain.host : null;
                if (currentRoot === root && currentHost === host && (!nextChain || nextChain.gun === hitChain?.gun)) return false;
                release();
                root = currentRoot;
                hitChain = nextChain;
                host = currentHost;
                return true;
            }

            function render() {
                if (!P.isAlive(host)) return;
                if (!tree.sweep()) signatures.clear();
                let complete = true;
                for (let g = 0; g < groups.length; g++) {
                    const group = groups[g];
                    const parent = tree.child(host, "Panel", group.id);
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
                    for (let i = 0; i < lines.length; i++) {
                        const line = lines[i];
                        if (!P.isAlive(line)) { complete = false; continue; }
                        const plan = model.plans[g][i];
                        const result = P.syncStyles(line, plan, signatures.get(line));
                        signatures.set(line, result.sig);
                        group.transforms[i] = plan.transform;
                        if (result.sig === null) complete = false;
                    }
                }
                const preview = complete && QOL.presentation.preview.selected(root, "hitMarker");
                const applied = native.apply(host, preview ? { opacity: "1" } : {}, {
                    "qol-custom-hitmarker": complete, "qol-hitmarker-preview": preview
                });
                renderIncomplete = !complete || !applied;
            }

            function syncSwayLoop() {
                const wanted = running && model?.enabled && model.sway.enabled && P.isAlive(host) && !renderIncomplete;
                if (!wanted) {
                    stopSwayLoop();
                    return;
                }
                const desiredRate = animation.active ? SWAY_FRAME_INTERVAL : SWAY_IDLE_INTERVAL;
                if (!swayLoop) {
                    swayRate = desiredRate;
                    swayLoop = QOL.core.Scheduler.createPollLoop(tickSway, desiredRate, ctx.id);
                } else if (swayRate !== desiredRate) {
                    swayRate = desiredRate;
                    swayLoop.reschedule(desiredRate);
                }
            }

            function tickSway() {
                if (!running || !model?.enabled || !model.sway.enabled) { stopSwayLoop(); return; }
                if (!QOL.core.hitState.isChainAlive(hitChain)) {
                    stopSwayLoop();
                    update(false);
                    return;
                }
                const now = U.PerfNowMs();
                const hit = QOL.core.hitState.readChain(hitChain);
                if (hit && hit !== observedHit) trigger(hit === "crit", now);
                observedHit = hit;
                if (animation.active) applyPose(sample(now));
                syncSwayLoop();
            }

            function syncOwnerCheck() {
                const needsRetry = running && model?.enabled && (!P.isAlive(host) || renderIncomplete);
                if (needsRetry) {
                    if (!ownerCheck) ownerCheck = QOL.core.Scheduler.createPollLoop(() => {
                        if (checkOwner() || renderIncomplete) render();
                        syncOwnerCheck();
                        syncSwayLoop();
                    }, OWNER_CHECK_SECONDS, ctx.id);
                } else if (ownerCheck) {
                    ownerCheck.stop();
                    ownerCheck = null;
                }
            }

            function update(force = false) {
                if (!running || !model?.enabled) return;
                checkOwner(force);
                render();
                syncOwnerCheck();
                syncSwayLoop();
            }

            function refresh() {
                if (!running) return;
                model = readModel();
                if (!model.enabled) {
                    ownerCheck?.stop(); ownerCheck = null;
                    stopSwayLoop();
                    release();
                    root = null;
                    return;
                }
                if (!model.sway.enabled) {
                    observedHit = null;
                    animation.active = false;
                    applyPose(null);
                    stopSwayLoop();
                }
                update();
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
                    stopSwayLoop();
                    release();
                    tree.dispose();
                    model = root = null;
                }
            };
        }
    });
})();
