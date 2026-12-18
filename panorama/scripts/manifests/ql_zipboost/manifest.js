// OWNS: Zip Boost overlay, cooldown/ready/active state and ready flash.
// DOES NOT OWN: Native hints, status effects or the zipline ability itself.
// A visible ready hint is readiness evidence, never active-boost evidence.
// Overlay parent: native hud.xml HudCore > gameplay_hud.
(() => {
    "use strict";
    const SEARCH_MS = 1500;
    const READY_FLASH_MS = 2000;
    QOL.core.FeatureRegistry.register({
        id: "ql_zipboost",
        enableKey: "ENABLE_ZIP_BOOST",
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_zipboost"),
            { key: "ENABLE_ZIP_BOOST", type: "toggle" },
            { key: "ZIP_BOOST_OPACITY", type: "slider" },
            { key: "ZIP_BOOST_SCALE", type: "slider" },
            { key: "ZIP_BOOST_X_OFFSET", type: "slider" },
            { key: "ZIP_BOOST_Y_OFFSET", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const H = QOL.core.hud;
            const gameplayResolver = QOL.panelCache.createIdResolver("gameplay_hud", {
                retryMs: SEARCH_MS, validateOwnerPath: true,
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }]
            });
            const tree = P.createOwnedTree();
            const presentation = P.createNativeStyleOwner();
            // Native button hints can move between directional buckets.
            const hint = QOL.panelCache.createIdResolver("citadel_ability_zipline_boost_", { retryMs: SEARCH_MS });
            let running = false, rootOwner = null, loop = null, model = null, overlay = null, textContainer = null, titleLabel = null, stateLabel = null;
            let alive = null, crosshair = null, hints = null, effects = null;
            let activeEndMs = 0, cooldownEndMs = 0, wasInUse = false, lastState = null, readyFlashUntilMs = 0;
            let cachedContextSource = null, cachedContextLabel = null, lastContextText = null, lastContextSec = null;
            let lastVisOverlay = null, lastVisHidden = null, lastVisModel = null;
            let nextVisCheckMs = 0, cachedVisHidden = false;
            let lastHintsOwner = null, lastHintsSig = null, nextHintFallbackMs = 0, lastHintSource = null, nextCooldownHintScanMs = 0;

            function hintsBucketSig(container) {
                if (!P.isAlive(container)) return "";
                const n = container.GetChildCount();
                let sig = String(n);
                for (let i = 0; i < n; i++) {
                    const bucket = container.GetChild(i);
                    if (!P.isAlive(bucket)) continue;
                    const bn = bucket.GetChildCount();
                    sig += ":" + bn;
                    for (let j = 0; j < bn; j++) {
                        const sub = bucket.GetChild(j);
                        if (P.isAlive(sub)) sig += "," + sub.GetChildCount();
                    }
                }
                return sig;
            }

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.ZIP_BOOST_OPACITY ?? 1, 1);
                return { enabled: Number(cfg.ENABLE_ZIP_BOOST) === 1, styles: {
                    ...(opacity !== 1 ? { opacity: opacity.toFixed(2) } : {}),
                    x: (Math.round(Number(cfg.ZIP_BOOST_X_OFFSET)) || 0) + "px",
                    y: -(Math.round(Number(cfg.ZIP_BOOST_Y_OFFSET)) || 0) + "px",
                    uiScale: Math.round(Number(cfg.ZIP_BOOST_SCALE) || 100) + "%"
                } };
            }

            function findNumericText(panel) {
                const queue = [panel];
                let best = "", visited = 0;
                while (queue.length && visited++ < 15) {
                    const current = queue.shift();
                    if (!P.isAlive(current)) continue;
                    const text = typeof current.text === "string" ? current.text.trim() : "";
                    const match = text.match(/(\d+(?:\.\d+)?)/);
                    if (match && (!best || match[1].length <= best.length)) {
                        best = match[1];
                        if (text.length <= 2) return best;
                    }
                    const childCount = current.GetChildCount ? current.GetChildCount() : 0;
                    for (let i = 0; i < childCount; i++) queue.push(current.GetChild(i));
                }
                return best;
            }

            function cooldownSeconds(panel) {
                if (!P.isAlive(panel)) return null;
                if (cachedContextSource !== panel || (cachedContextLabel && !P.isWithin(cachedContextLabel, panel))) {
                    cachedContextSource = panel;
                    cachedContextLabel = P.findTraverse(panel, "context_label");
                    lastContextText = null;
                    lastContextSec = null;
                }
                if (P.isAlive(cachedContextLabel) && typeof cachedContextLabel.text === "string") {
                    if (cachedContextLabel.text === lastContextText) return lastContextSec;
                    lastContextText = cachedContextLabel.text;
                    const match = lastContextText.match(/Countdown[^>]*>\s*(\d+(?:\.\d+)?)/i) ||
                        lastContextText.match(/\b(\d+(?:\.\d+)?)\s*s\b/i) || lastContextText.match(/\b(\d{1,4})\b/);
                    const value = match ? Number(match[1]) : NaN;
                    lastContextSec = value > 0 && value <= 600 ? value : null;
                    if (lastContextSec !== null) return lastContextSec;
                }
                if (typeof panel.text === "string") {
                    const match = panel.text.match(/Countdown[^>]*>\s*(\d+(?:\.\d+)?)/i) ||
                        panel.text.match(/\b(\d+(?:\.\d+)?)\s*s\b/i) || panel.text.match(/\b(\d{1,4})\b/);
                    const value = match ? Number(match[1]) : NaN;
                    if (value > 0 && value <= 600) return value;
                }
                const value = Number(findNumericText(panel));
                return value > 0 && value <= 600 ? value : null;
            }

            let lastEffectsOwner = null, lastEffectsCount = -1, cachedBuff = null;
            let lastTitleSet = false, lastStateText = null;

            function release(resetTracking = true) {
                presentation.clear();
                tree.clear();
                overlay = null; textContainer = null; titleLabel = null; stateLabel = null;
                lastTitleSet = false; lastStateText = null;
                lastVisOverlay = null; lastVisHidden = null; lastVisModel = null;
                nextVisCheckMs = 0;
                if (resetTracking) {
                    rootOwner = null;
                    alive = crosshair = hints = effects = null;
                    lastEffectsOwner = null; lastEffectsCount = -1; cachedBuff = null;
                    cachedContextSource = null; cachedContextLabel = null; lastContextText = null; lastContextSec = null;
                    lastHintsOwner = null; lastHintsSig = null; nextHintFallbackMs = 0; lastHintSource = null; nextCooldownHintScanMs = 0;
                    gameplayResolver.reset();
                    hint.reset();
                    activeEndMs = 0; cooldownEndMs = 0; wasInUse = false; lastState = null; readyFlashUntilMs = 0;
                }
            }

            function currentChild(parent, child, id) {
                if (parent && P.isAlive(child) && child.GetParent() === parent && child.id === id) return child;
                return P.findChild(parent, id);
            }

            function ensureOverlay(parent) {
                if (!P.isAlive(parent)) { release(false); return false; }
                if (P.isAlive(overlay) && overlay.GetParent() === parent &&
                    P.isAlive(textContainer) && textContainer.GetParent() === overlay &&
                    P.isAlive(titleLabel) && titleLabel.GetParent() === textContainer &&
                    P.isAlive(stateLabel) && stateLabel.GetParent() === textContainer) {
                    return true;
                }
                if (!P.isAlive(overlay) || overlay.GetParent() !== parent) {
                    release(false);
                }
                const prevTitle = titleLabel, prevState = stateLabel;
                overlay = tree.child(parent, "Panel", "QOLZipBoostOverlay");
                if (!overlay) return false;
                const icon = tree.child(overlay, "Panel", "QOLZipBoostIcon");
                textContainer = tree.child(overlay, "Panel", "QOLZipBoostTextContainer");
                titleLabel = tree.child(textContainer, "Label", "QOLZipBoostLabel");
                stateLabel = tree.child(textContainer, "Label", "QOLZipBoostState");
                if (titleLabel !== prevTitle) lastTitleSet = false;
                if (stateLabel !== prevState) lastStateText = null;
                return !!(icon && textContainer && titleLabel && stateLabel);
            }

            function update() {
                if (!running) return;
                const root = P.findHud($.GetContextPanel());
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) { release(); return; }
                if (rootOwner !== root) { release(); rootOwner = root; }
                const gameplay = gameplayResolver.resolve(root);
                if (!ensureOverlay(gameplay)) return;
                const inHideout = H.isInHideout(root);
                P.setClass(overlay, "qol-hidden", inHideout);
                if (inHideout) {
                    for (const cls of ["on_cooldown", "in_use", "ready_flash"]) P.setClass(overlay, cls, false);
                    lastState = null; readyFlashUntilMs = 0;
                    return;
                }
                const now = QOL.utils.PerfNowMs();
                if (now >= nextVisCheckMs || lastVisOverlay !== overlay || lastVisModel !== model) {
                    cachedVisHidden = QOL.presentation.shouldHide("zipBoost", QOL.presentation.visibilityConfig(ctx), root);
                    nextVisCheckMs = now + 1000;
                }
                const visHidden = cachedVisHidden;
                if (lastVisOverlay !== overlay || lastVisHidden !== visHidden || lastVisModel !== model) {
                    presentation.apply(overlay, visHidden ? { ...model.styles, opacity: "0.00" } : model.styles);
                    lastVisOverlay = overlay;
                    lastVisHidden = visHidden;
                    lastVisModel = model;
                }
                alive = currentChild(gameplay, alive, "gameplay_hud_alive");
                crosshair = currentChild(alive, crosshair, "crosshair");
                hints = currentChild(crosshair, hints, "button_hints_container");
                effects = currentChild(alive, effects, "StatusEffects");
                let source = null;
                if (P.isAlive(hints)) {
                    if (P.isAlive(lastHintSource) && lastHintSource.id === "citadel_ability_zipline_boost_" && P.isWithin(lastHintSource, hints)) {
                        source = lastHintSource;
                    } else {
                        lastHintSource = null;
                        const longCooldown = cooldownEndMs > now + 5000 && !wasInUse;
                        if (!longCooldown || now >= nextCooldownHintScanMs) {
                            const hSig = hintsBucketSig(hints);
                            const sigChanged = hints !== lastHintsOwner || hSig !== lastHintsSig;
                            if (sigChanged) {
                                lastHintsOwner = hints;
                                lastHintsSig = hSig;
                                source = hint.resolve(hints, true);
                                nextHintFallbackMs = now + 3000;
                            } else {
                                source = hint.resolve(hints, false);
                                if (!source && now >= nextHintFallbackMs) {
                                    source = hint.resolve(hints, true);
                                    nextHintFallbackMs = now + 3000;
                                }
                            }
                            if (source && !P.isWithin(source, hints)) source = hint.resolve(hints, true);
                            lastHintSource = source || null;
                            if (longCooldown) nextCooldownHintScanMs = now + 1500;
                        }
                    }
                } else {
                    lastHintsOwner = null;
                    lastHintsSig = null;
                    nextHintFallbackMs = 0;
                    lastHintSource = null;
                    nextCooldownHintScanMs = 0;
                    hint.reset();
                }
                let buff = null;
                if (P.isAlive(effects)) {
                    const count = effects.GetChildCount();
                    if (effects === lastEffectsOwner && count === lastEffectsCount &&
                        (!cachedBuff || P.isWithin(cachedBuff, effects))) {
                        buff = cachedBuff;
                    } else {
                        lastEffectsOwner = effects;
                        lastEffectsCount = count;
                        let found = count > 0 ? P.findChild(effects, "status_citadel_ability_zipline_boost") : null;
                        if (!found && count > 0) {
                            for (let i = 0; i < count; i++) {
                                const child = effects.GetChild(i);
                                if (!P.isAlive(child) || child.GetChildCount() === 0) continue;
                                found = P.findChild(child, "status_citadel_ability_zipline_boost");
                                if (found) break;
                            }
                        }
                        cachedBuff = found;
                        buff = found;
                    }
                } else {
                    lastEffectsOwner = null;
                    lastEffectsCount = -1;
                    cachedBuff = null;
                }
                const buttonReady = source && source.BHasClass("active");
                const buttonInUse = source && source.BHasClass("in_use");
                const buttonCooldown = source && (source.BHasClass("on_cooldown") || source.BHasClass("cooling_down"));
                const inUse = P.isAlive(buff) || buttonInUse;
                let onCooldown = false, status = "READY";
                if (buttonReady && !buttonCooldown && !inUse) cooldownEndMs = 0;
                if (inUse) {
                    if (!wasInUse) { activeEndMs = now + 32000; cooldownEndMs = now + 360000; }
                    status = "ACTIVE " + Math.max(0, Math.ceil((activeEndMs - now) / 1000)) + "s";
                }
                if (buttonCooldown) {
                    const seconds = cooldownSeconds(source);
                    if (seconds !== null) cooldownEndMs = now + seconds * 1000;
                    else if (!cooldownEndMs || cooldownEndMs <= now) cooldownEndMs = now + 360000;
                }
                if (!inUse) {
                    if (cooldownEndMs > now) {
                        onCooldown = true;
                        status = "COOLDOWN " + Math.ceil((cooldownEndMs - now) / 1000) + "s";
                    } else if (buttonCooldown) { onCooldown = true; status = "COOLDOWN"; }
                }
                wasInUse = inUse;
                const state = inUse ? "in_use" : onCooldown ? "cooldown" : "ready";
                if (state === "ready" && lastState !== "ready") readyFlashUntilMs = now + READY_FLASH_MS;
                lastState = state;
                P.setClass(overlay, "on_cooldown", onCooldown);
                P.setClass(overlay, "in_use", inUse);
                P.setClass(overlay, "ready_flash", state === "ready" && now < readyFlashUntilMs);
                if (!lastTitleSet) {
                    titleLabel.text = "Zip Boost";
                    lastTitleSet = true;
                }
                if (lastStateText !== status) {
                    stateLabel.text = status;
                    lastStateText = status;
                }
            }

            function refreshSettings() {
                model = readModel();
                nextVisCheckMs = 0;
                update();
            }

            function onVisibilityEvent() {
                nextVisCheckMs = 0;
                update();
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    refreshSettings();
                    loop = QOL.core.Scheduler.createPollLoop(update, 0.4, ctx.id);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    if (loop) { loop.stop(); loop = null; }
                    release();
                    model = null;
                    tree.dispose();
                }
            }, onVisibilityEvent);
        },
        test() {
            try {
                const P = QOL.core.panel;
                const gp = P.findChild(P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore"), "gameplay_hud");
                return { passed: !!gp, name: "ZipBoost anchor panel exists", message: gp ? "" : "gameplay_hud not found in HUD tree",
                    assertions: [{ passed: !!gp, name: "gameplay_hud panel exists" }] };
            } catch (e) {
                return { passed: false, name: "ZipBoost panel check", message: e.message || String(e) };
            }
        }
    });
})();
