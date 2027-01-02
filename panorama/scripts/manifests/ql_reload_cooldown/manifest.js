(() => {
    "use strict";
    const FEATURE_ID = "ql_reload_cooldown";
    // rate-exempt: 20Hz follows native radial animation only during a reload.
    const ACTIVE_SECONDS = 0.05;
    const IDLE_SECONDS = 0.5;
    const LABEL_ID = "QOLReloadCooldownText";

    function readAngle(panel) {
        let clip = "";
        try { clip = String(panel.style.clip || ""); } catch (_) {}
        if (!clip) {
            const attribute = QOL.utils.SafeGetAttribute(panel, "style", "");
            clip = /clip\s*:\s*([^;]+)/i.exec(attribute)?.[1] || "";
        }
        const match = /radial\s*\([^)]*?([+\-]?\d+(?:\.\d+)?)\s*deg/i.exec(clip) ||
            /,\s*([+\-]?\d+(?:\.\d+)?)\s*deg\s*\)/i.exec(clip);
        const angle = match ? Number(match[1]) : NaN;
        return Number.isFinite(angle) ? angle : null;
    }

    function hasReloadClass(panel, reticle, gun, gunHost, hud) {
        for (const target of [gunHost, gun, reticle, panel, hud]) {
            if (!target || !target.BHasClass) continue;
            if (target.BHasClass("has_active_reload") ||
                target.BHasClass("attack_delayed") ||
                target.BHasClass("reloading")) {
                return true;
            }
        }
        return false;
    }

    function createEstimate() {
        let lastAngle = null, lastTime = null, direction = 0, slope = null, displayLock = null;
        function reset() { lastAngle = lastTime = slope = displayLock = null; direction = 0; }
        function sample(angle, now) {
            if (lastAngle !== null && lastTime !== null) {
                const seconds = (now - lastTime) / 1000;
                const delta = lastAngle - angle;
                if (delta < -180 || delta > 360) {
                    slope = null; displayLock = null; direction = 0;
                } else if (seconds > 0.01 && seconds < 1 && Math.abs(delta) > 0.01) {
                    if (direction === 0 && Math.abs(delta) >= 0.05) direction = delta > 0 ? 1 : -1;
                    const progress = (direction >= 0 && delta > 0) || (direction <= 0 && delta < 0) ? Math.abs(delta) : 0;
                    const observedSlope = progress / seconds;
                    if (observedSlope > 0.001 && observedSlope < 5000) {
                        slope = slope === null ? observedSlope : slope * 0.75 + observedSlope * 0.25;
                    }
                }
            }
            lastAngle = angle; lastTime = now;
            if (slope === null || slope <= 0.001) return "";
            const remainingAngle = Math.max(0, direction < 0 ? 360 - angle : angle);
            let remaining = remainingAngle / slope;
            if (!Number.isFinite(remaining)) return "";
            if (displayLock !== null) remaining = Math.min(remaining, displayLock);
            displayLock = remaining >= 1 ? Math.ceil(remaining) : remaining;
            return remaining >= 1 ? String(displayLock) : (Math.round(remaining * 10) / 10).toFixed(1);
        }
        return { reset, sample };
    }

    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_RELOAD_COOLDOWN",
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_reload_cooldown"),
            { key: "ENABLE_RELOAD_COOLDOWN", type: "toggle" },
            { key: "ENABLE_HIDE_RELOAD_ICON", type: "toggle", invert: true, label: "Icon", description: "The icon that replaces your crosshair when reloading." },
            { key: "ENABLE_HIDE_RELOAD_CIRCLE", type: "toggle", invert: true, label: "Circle", description: "The circle countdown for when you are reloading." },
            { key: "RELOAD_COOLDOWN_OPACITY", type: "slider" },
            { key: "RELOAD_COOLDOWN_SIZE", type: "slider" },
            { key: "RELOAD_COOLDOWN_X_OFFSET", type: "slider" },
            { key: "RELOAD_COOLDOWN_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const estimate = createEstimate();
            const tree = P.createOwnedTree();
            let running = false, rootOwner = null;
            let gun = null, gunHost = null;
            let reticle = null, progress = null, label = null, model = null, signature = null, loop = null;
            let lastLabelText = null, lastLabelVis = "";

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                return {
                    enabled: Number(cfg.ENABLE_RELOAD_COOLDOWN) === 1,
                    styles: {
                        opacity: String(QOL.utils.NormalizeOpacityNumber(cfg.RELOAD_COOLDOWN_OPACITY, 0.6)),
                        fontSize: Math.round(Number(cfg.RELOAD_COOLDOWN_SIZE)) + "px",
                        x: Math.round(Number(cfg.RELOAD_COOLDOWN_X_OFFSET)) + "px",
                        y: -Math.round(Number(cfg.RELOAD_COOLDOWN_Y_OFFSET)) + "px"
                    }
                };
            }

            function renderText(text) {
                if (!P.isAlive(label)) return;
                if (lastLabelText !== text) {
                    label.text = text;
                    lastLabelText = text;
                }
                const visibility = text && !QOL.presentation.shouldHide("reload", QOL.presentation.visibilityConfig(ctx), rootOwner) ? "visible" : "collapse";
                if (lastLabelVis !== visibility) {
                    label.style.visibility = visibility;
                    lastLabelVis = visibility;
                }
            }

            function retireLabel() { tree.clear(); label = null; signature = null; lastLabelText = null; lastLabelVis = ""; }
            function releaseSources() { retireLabel(); estimate.reset(); gun = gunHost = reticle = progress = null; }

            function ensureLabel() {
                if (P.isAlive(label)) return true;
                label = tree.child(reticle, "Label", LABEL_ID);
                signature = null;
                lastLabelText = null;
                lastLabelVis = "";
                if (!P.isAlive(label)) return false;
                label.style.visibility = "collapse";
                lastLabelVis = "collapse";
                return true;
            }

            function update() {
                if (!running) return;
                const hud = P.findHud($.GetContextPanel());
                if (hud !== rootOwner) { releaseSources(); rootOwner = hud; }
                if (!model?.enabled || !P.isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) {
                    releaseSources();
                    loop?.reschedule(IDLE_SECONDS);
                    return;
                }
                const now = QOL.utils.PerfNowMs();
                if (!P.isAlive(gun)) {
                    retireLabel(); estimate.reset();
                    gun = QOL.core.hud.getGunData(hud);
                    gunHost = P.isAlive(gun) ? gun.GetParent() : null;
                    reticle = progress = null;
                }
                const nextReticle = P.isAlive(reticle) ? reticle : P.findChild(gun, "reticle_status");
                if (reticle !== nextReticle) {
                    retireLabel(); estimate.reset();
                    reticle = nextReticle;
                    progress = null;
                }
                const nextProgress = P.isAlive(progress) ? progress : P.findChild(reticle, "attack_delayed_progress_bar");
                if (progress !== nextProgress) { estimate.reset(); renderText(""); progress = nextProgress; }
                const preview = QOL.presentation.preview.selected(hud, "reload");
                if (!P.isAlive(reticle) || (!P.isAlive(progress) && !preview)) {
                    P.setClass(label, "QOLCustomizeSample", false);
                    renderText(""); estimate.reset();
                    loop?.reschedule(IDLE_SECONDS);
                    return;
                }
                if (!ensureLabel()) { loop?.reschedule(IDLE_SECONDS); return; }
                signature = P.syncStyles(label, model.styles, signature).sig;
                const wasPreview = label.BHasClass("QOLCustomizeSample");
                P.setClass(label, "QOLCustomizeSample", preview);
                if (preview) { renderText("2.5"); loop?.reschedule(IDLE_SECONDS); return; }
                if (wasPreview) estimate.reset();
                const active = hasReloadClass(progress, reticle, gun, gunHost, hud) ||
                    String(progress.style.visibility || "").toLowerCase() === "visible";
                if (!active) {
                    renderText(""); estimate.reset();
                    loop?.reschedule(IDLE_SECONDS);
                    return;
                }
                const angle = readAngle(progress);
                if (angle === null || angle <= 0.01) {
                    renderText(""); estimate.reset();
                    loop?.reschedule(IDLE_SECONDS);
                    return;
                }
                loop?.reschedule(ACTIVE_SECONDS);
                renderText(estimate.sample(angle, now));
            }

            function refreshOwner() {
                const hud = P.findHud($.GetContextPanel());
                const nextGun = P.isAlive(hud) ? QOL.core.hud.getGunData(hud, true) : null;
                if (nextGun !== gun) {
                    gun = nextGun;
                    gunHost = P.isAlive(gun) ? gun.GetParent() : null;
                    retireLabel(); estimate.reset();
                    reticle = progress = null;
                } else {
                    const nextReticle = P.findChild(gun, "reticle_status");
                    if (nextReticle !== reticle) {
                        retireLabel(); estimate.reset();
                        reticle = nextReticle;
                        progress = null;
                    } else {
                        const nextProgress = P.findChild(reticle, "attack_delayed_progress_bar");
                        if (nextProgress !== progress) {
                            estimate.reset();
                            renderText("");
                            progress = nextProgress;
                        }
                    }
                }
                update();
            }

            function refreshSettings() {
                if (!running) return;
                model = readModel();
                refreshOwner();
                QOL.core.hud.refreshRootClasses(P.findHud($.GetContextPanel()));
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", refreshOwner);
                    refreshSettings();
                    loop = QOL.core.Scheduler.createPollLoop(update, IDLE_SECONDS, ctx.id);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", refreshOwner);
                    if (loop) { loop.stop(); loop = null; }
                    releaseSources(); tree.dispose(); model = rootOwner = null;
                }
            }, update);
        },
        test(ctx) {
            const passed = ctx?.id === FEATURE_ID;
            return { passed, name: "ql_reload_cooldown manifest check", message: passed ? "" : "Invalid feature ID",
                assertions: [{ passed, name: "Feature ID matches" }] };
        }
    });
})();
