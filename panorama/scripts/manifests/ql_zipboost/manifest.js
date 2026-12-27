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
            // Retry before the next 400 ms poll. Only the two native containers persist.
            const branch = { validateOwnerPath: true, retryMs: 350, refreshMs: 5000 };
            const hintsOwner = QOL.panelCache.createIdResolver("button_hints_container", {
                ...branch, ownerPath: ["gameplay_hud_alive", "crosshair"]
            });
            const effects = QOL.panelCache.createIdResolver("StatusEffects", {
                ...branch, ownerPath: ["gameplay_hud_alive"]
            });
            const tree = P.createOwnedTree();
            const presentation = P.createNativeStyleOwner();
            let running = false, rootOwner = null, loop = null, model = null, overlay = null, textContainer = null, titleLabel = null, stateLabel = null;
            let activeEndMs = 0, cooldownEndMs = 0, wasInUse = false, lastState = null, readyFlashUntilMs = 0;
            let lastVisOverlay = null, lastVisHidden = null, lastVisModel = null;
            let nextVisCheckMs = 0, cachedVisHidden = false;
            function findHint(hints) {
                if (!hints) return null;
                for (let d = 0, n = hints.GetChildCount(); d < n; d++) {
                    const direction = hints.GetChild(d);
                    if (!P.isAlive(direction)) continue;
                    for (let i = 0, count = direction.GetChildCount(); i < count; i++) {
                        const bucket = direction.GetChild(i);
                        const source = P.findChild(bucket, "citadel_ability_zipline_boost_");
                        if (source) return source;
                    }
                }
                return null;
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

            function parseSeconds(text) {
                if (typeof text !== "string") return null;
                const match = text.match(/Countdown[^>]*>\s*(\d+(?:\.\d+)?)/i) ||
                    text.match(/\b(\d+(?:\.\d+)?)\s*s\b/i) || text.match(/\b(\d{1,4})\b/);
                const value = match && Number(match[1]);
                return value > 0 && value <= 600 ? value : null;
            }

            function cooldownSeconds(panel) {
                const row = P.findChildByClass(panel, "buttonRow");
                return parseSeconds(P.findChild(row, "context_label")?.text) ??
                    parseSeconds(P.findChildByClass(panel, "cooldownNotice")?.text) ?? parseSeconds(panel.text);
            }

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
                    gameplayResolver.reset();
                    hintsOwner.reset();
                    effects.reset();
                    activeEndMs = 0; cooldownEndMs = 0; wasInUse = false; lastState = null; readyFlashUntilMs = 0;
                }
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
                const source = findHint(hintsOwner.resolve(gameplay));
                const host = effects.resolve(gameplay);
                const container = P.findChild(host, "StatusEffectContainer") || host;
                const buff = P.findChild(container, "status_citadel_ability_zipline_boost");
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
