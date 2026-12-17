// OWNS: Unsecured amount/icon/text mirror with cached source labels.
(() => {
    "use strict";
    const MISS_BACKOFF_MS = 1000;

    function parseSouls(valueText) {
        const raw = String(valueText || "").replace(/,/g, "").trim().toLowerCase();
        const suffix = raw.slice(-1);
        const mult = suffix === "k" ? 1000 : suffix === "m" ? 1000000 : suffix === "b" ? 1000000000 : 1;
        const num = parseFloat(raw) * mult;
        return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_better_unsecured_hud",
        enableKey: "ENABLE_BETTER_UNSECURED",
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_better_unsecured_hud"),
            { key: "ENABLE_BETTER_UNSECURED", type: "toggle" },
            { key: "UNSECURED_SOULS_HUD_OPACITY", type: "slider" },
            { key: "UNSECURED_SOULS_HUD_SCALE", type: "slider" },
            { key: "UNSECURED_SOULS_HUD_X_OFFSET", type: "slider" },
            { key: "UNSECURED_SOULS_HUD_Y_OFFSET", type: "slider" },
            { key: "ENABLE_BETTER_UNSECURED_SHOW_ICON", type: "toggle" },
            { key: "ENABLE_BETTER_UNSECURED_SHOW_TEXT", type: "toggle" },
            { key: "ENABLE_BETTER_UNSECURED_SHOW_ICON_TEXT", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const tree = P.createOwnedTree();
            const presentation = P.createNativeStyleOwner();
            let running = false, loop = null, rootOwner = null, model = null;
            let overlay = null, mirror = null, icon = null, text = null;
            let statsCache = null, containerCache = null, sourceCache = null, nativeLabelCache = null;
            let nextScanMs = 0;
            let lastSourceText = null, lastHasAmount = false, lastShown = null;
            let lastCaption = null, lastMirrorText = null, lastMirrorFontSize = null;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const scale = QOL.settings.readNumber("UNSECURED_SOULS_HUD_SCALE", cfg.UNSECURED_SOULS_HUD_SCALE);
                const x = Number(cfg.UNSECURED_SOULS_HUD_X_OFFSET);
                const y = Number(cfg.UNSECURED_SOULS_HUD_Y_OFFSET);
                const both = Number(cfg.ENABLE_BETTER_UNSECURED_SHOW_ICON_TEXT) === 1;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.UNSECURED_SOULS_HUD_OPACITY ?? 1, 1);
                return {
                    enabled: Number(cfg.ENABLE_BETTER_UNSECURED) === 1,
                    showIcon: both || Number(cfg.ENABLE_BETTER_UNSECURED_SHOW_ICON) === 1,
                    showText: both || Number(cfg.ENABLE_BETTER_UNSECURED_SHOW_TEXT) === 1,
                    fontSize: Math.max(1, Math.round(14 * scale / 100)) + "px",
                    styles: {
                        ...(opacity !== 1 ? { opacity: opacity.toFixed(2) } : {}),
                        marginLeft: "115px",
                        marginBottom: "130px",
                        x: Math.round(x - QOL_DEFAULT_CONFIG.UNSECURED_SOULS_HUD_X_OFFSET) + "px",
                        y: Math.round(y - QOL_DEFAULT_CONFIG.UNSECURED_SOULS_HUD_Y_OFFSET) + "px"
                    }
                };
            }

            function release(resetRoot = true) {
                presentation.clear();
                tree.clear();
                overlay = mirror = icon = text = null;
                statsCache = containerCache = sourceCache = nativeLabelCache = null;
                nextScanMs = 0;
                lastSourceText = lastCaption = lastMirrorText = lastMirrorFontSize = null;
                lastHasAmount = false; lastShown = null;
                if (resetRoot) rootOwner = null;
            }

            function resolveSources(root, now) {
                if (P.isAlive(statsCache) && P.isAlive(containerCache) && P.isAlive(sourceCache)) return true;
                if (now < nextScanMs) return false;
                nextScanMs = now + MISS_BACKOFF_MS;
                const core = P.findChildByClass(root, "HudCore");
                statsCache = P.findChild(core, "StatsAndModsContainer");
                const gold = P.findChild(P.findChild(statsCache, "LowerLeft"), "gold_and_ap_container");
                const body = P.findChild(gold, "hudGoldContainer");
                containerCache = P.findChildByClass(body, "hudDeathGoldContainer");
                sourceCache = P.findChild(containerCache, "hudDeathGoldLabel");
                nativeLabelCache = P.findChild(containerCache, "hudUnsecuredLabel");
                return P.isAlive(statsCache) && P.isAlive(containerCache);
            }

            function ensureOverlay(parent) {
                if (P.isAlive(overlay) && P.isAlive(icon) && P.isAlive(mirror) && P.isAlive(text)) return true;
                presentation.clear();
                tree.clear();
                lastCaption = lastMirrorText = lastMirrorFontSize = null;
                lastShown = null;
                if (!P.isAlive(parent)) return false;
                overlay = tree.child(parent, "Panel", "QOLBetterUnsecuredOverlay");
                if (!P.isAlive(overlay)) return false;
                icon = tree.child(overlay, "Panel", "QOLBetterUnsecuredMirrorIcon");
                mirror = tree.child(overlay, "Label", "QOLBetterUnsecuredMirrorLabel");
                text = tree.child(overlay, "Label", "QOLBetterUnsecuredMirrorText");
                if (!P.isAlive(icon) || !P.isAlive(mirror) || !P.isAlive(text)) return false;
                P.setClass(mirror, "death_penalty_gold", true);
                return true;
            }

            function syncLoop(wanted) {
                if (wanted) {
                    if (!loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.2, ctx.id);
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update() {
                if (!running || !model) { syncLoop(false); return; }
                const root = P.findHud($.GetContextPanel());
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) {
                    release(); syncLoop(false); return;
                }
                if (rootOwner !== root) { release(); rootOwner = root; }
                const preview = QOL.presentation.preview.selected(root, "unsecuredSouls");
                if (QOL.core.hud.isInHideout(root) && !preview) {
                    release(); syncLoop(false); return;
                }
                syncLoop(true);
                const now = QOL.utils.PerfNowMs();
                resolveSources(root, now);
                if (!P.isAlive(containerCache) && !preview) {
                    if (P.isAlive(overlay)) P.setClass(overlay, "qol-hidden", true);
                    return;
                }
                if (!ensureOverlay(statsCache)) return;
                const sourceText = P.isAlive(sourceCache) && P.hasClassToken(sourceCache, "death_penalty_gold") && typeof sourceCache.text === "string" ? sourceCache.text : "";
                if (sourceText !== lastSourceText) {
                    lastSourceText = sourceText;
                    lastHasAmount = parseSouls(sourceText) > 0;
                }
                const hasAmount = lastHasAmount;
                const shown = hasAmount || preview;
                if (lastShown !== shown) {
                    P.setClass(overlay, "qol-hidden", !shown);
                    lastShown = shown;
                }
                if (!shown) return;
                presentation.apply(overlay, QOL.presentation.visibilityStyles("unsecuredSouls", QOL.presentation.visibilityConfig(ctx), root, model.styles));
                P.setClass(icon, "qol-hidden", !model.showIcon);
                P.setClass(text, "qol-hidden", !model.showText);
                P.setClass(mirror, "qol-hidden", false);
                const caption = P.isAlive(nativeLabelCache) && typeof nativeLabelCache.text === "string" && nativeLabelCache.text ? nativeLabelCache.text : "UNSECURED";
                if (lastCaption !== caption) {
                    text.text = caption;
                    lastCaption = caption;
                }
                const amountText = hasAmount ? sourceText : "100";
                if (lastMirrorText !== amountText) {
                    mirror.text = amountText;
                    lastMirrorText = amountText;
                }
                if (lastMirrorFontSize !== model.fontSize) {
                    mirror.style.fontSize = model.fontSize;
                    lastMirrorFontSize = model.fontSize;
                }
            }

            function refreshSettings() { model = readModel(); nextScanMs = 0; update(); }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", update);
                    syncLoop(false);
                    release(); model = null; tree.dispose();
                }
            }, update);
        },
        test() {
            const gp = QOL.core.panel.findTraverse($.GetContextPanel(), "gameplay_hud");
            if (!gp) return null;
            return { passed: true, name: "Gameplay HUD exists for unsecured overlay", message: "",
                assertions: [{ passed: true, name: "gameplay_hud panel exists" }] };
        }
    });
})();
