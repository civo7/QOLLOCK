// OWNS: Optional HUD block refresh-rate caching (15/30/60 Hz) and on-demand CitadelHudActivePlayerStats.
// DOES NOT OWN: Native HUD child presentation (handled by individual feature manifests).
// Sources: hud.xml (#QOLRateNull, #QOLRateSrc_*, #QOLRateMir_*, native #hudActivePlayerStats).
(() => {
    "use strict";

    const ID = "ql_optimization";
    const RATE_HZ_BY_OPTION = [0, 15, 30, 60];
    const PAINT_OPACITY = "0.01";
    const HOLD_MASK = 'url("panel://QOLRateNull")';
    const OPEN_MASK = 'url("panel://QOLRateNone")';
    const PASS_CLASSES = [
        "gShopOpen", "gScoreboardOpen", "gDetailView", "gEditingBuilds",
        "gBrowsingBuilds", "gMinimapTargeting", "gItemDraftOpen",
        "gRosterScreenshotMode", "ShowEscapeMenu", "InHideout",
        "HideoutViewing", "HudTakeoverEnabled", "wants_scoreboard",
        "GameStatePreGame", "GameStatePreGameWait", "GameStatePostGame",
        "StreetBrawlInterstitial", "QOLCustomizeActive",
        "QOLCustomizeLiveHud", "QOLVisualCheckActive"
    ];
    const STATS_SHOW_CLASSES = ["gShopOpen", "gScoreboardOpen", "gDetailView", "QOLCustomizeActive", "QOLVisualCheckActive"];
    const STATS_TRACKED_CLASSES = [
        "gDetailView", "gScoreboardOpen", "gShopOpen",
        "gEditingBuilds", "gQuickbuyShopShowQueue", "gInCombat"
    ];
    const STATS_FX = [
        "weapon_stat_mid", "spirit_stat_mid", "vitality_stat_mid",
        "weapon_stat_max", "spirit_stat_max", "vitality_stat_max"
    ];
    const LAZY_UNLOAD_DELAY_SEC = 20;
    const BLUR_RESCAN_INTERVAL_MS = 1000;

    function optionToHz(raw) {
        const idx = Math.round(Number(raw));
        return (idx >= 0 && idx < RATE_HZ_BY_OPTION.length) ? RATE_HZ_BY_OPTION[idx] : 0;
    }

    QOL.core.FeatureRegistry.register({
        id: ID,
        enabledByDefault: true,
        settings: [
            { key: "ENABLE_HUD_RATE_LIMIT", type: "toggle" },
            { key: "HUD_RATE_TOP_BAR", type: "dropdown" },
            { key: "HUD_RATE_LOWER_HUD", type: "dropdown" },
            { key: "HUD_RATE_MINIMAP", type: "dropdown" },
            { key: "ENABLE_LAZY_STATS_PANEL", type: "toggle" },
            { key: "ENABLE_CROSSHAIR_STATS", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const S = QOL.core.Scheduler;
            const alive = P.isAlive;

            let running = false;
            let root = null;
            let model = null;
            let parts = [];
            let tickHandle = null;
            let serial = 0;
            let occlusionDisabled = false;
            let nextBlurRefreshMs = 0;

            const globalClasses = Object.create(null);
            let globalListenerHandle = null;
            let globalListenerRegistered = false;

            let statsDropTask = null;
            let statsFxPanel = null;
            let statsUnloadedByUs = false;
            let blurTopOwner = null;
            let blurLowOwner = null;
            let blurObjCtn = null;

            function registerGlobalClassListener() {
                if (globalListenerRegistered || typeof $.RegisterForUnhandledEvent !== "function") return;
                globalListenerRegistered = true;
                try {
                    globalListenerHandle = $.RegisterForUnhandledEvent("GlobalClassChanged", (name, state) => {
                        if (!running || !name) return;
                        globalClasses[name] = !!state;
                        onGlobalClassChanged(name);
                    });
                } catch (_) {
                    globalListenerHandle = null;
                }
            }

            function unregisterGlobalClassListener() {
                if (globalListenerRegistered && globalListenerHandle !== null && globalListenerHandle !== undefined &&
                    typeof $.UnregisterForUnhandledEvent === "function") {
                    try { $.UnregisterForUnhandledEvent("GlobalClassChanged", globalListenerHandle); } catch (_) {}
                }
                globalListenerHandle = null;
                globalListenerRegistered = false;
                for (const key of Object.keys(globalClasses)) delete globalClasses[key];
            }

            function syncBlurSuppression(topOn, lowOn, mapOn) {
                if (alive(root)) P.setClass(root, "qol_rate_limit_map", !!mapOn);

                const topBar = alive(root) ? QOL.core.hud.getTopBar(root) : null;
                if (blurTopOwner && blurTopOwner !== topBar) P.setClass(blurTopOwner, "qol_rate_limit_top", false);
                blurTopOwner = topBar;
                if (alive(blurTopOwner)) P.setClass(blurTopOwner, "qol_rate_limit_top", !!topOn);

                const objMap = alive(topBar) ? P.findChild(topBar, "ObjectivesMap") : null;
                const objCtn = alive(objMap) ? P.findChildByClass(objMap, "ObjectiveCtn") : null;
                if (blurObjCtn && blurObjCtn !== objCtn) {
                    if (alive(blurObjCtn)) blurObjCtn.style.worldBlur = null;
                }
                blurObjCtn = objCtn;
                if (alive(blurObjCtn)) {
                    const desiredBlur = topOn ? "none" : null;
                    if (blurObjCtn.style.worldBlur !== desiredBlur) blurObjCtn.style.worldBlur = desiredBlur;
                }

                const lowPart = parts.find(p => p.key === "low");
                let quickbuy = lowPart?.own && alive(lowPart.own) ? lowPart.own : null;
                if (!quickbuy && lowPart && alive(lowPart.src)) {
                    quickbuy = P.findTraverse(lowPart.src, "CitadelHudQuickbuy");
                    lowPart.own = quickbuy;
                }
                if (blurLowOwner && blurLowOwner !== quickbuy) P.setClass(blurLowOwner, "qol_rate_limit_low", false);
                blurLowOwner = quickbuy;
                if (alive(blurLowOwner)) P.setClass(blurLowOwner, "qol_rate_limit_low", !!lowOn);
            }

            function releaseBlurSuppression() {
                if (alive(root)) P.setClass(root, "qol_rate_limit_map", false);
                if (alive(blurTopOwner)) P.setClass(blurTopOwner, "qol_rate_limit_top", false);
                if (alive(blurLowOwner)) P.setClass(blurLowOwner, "qol_rate_limit_low", false);
                if (alive(blurObjCtn)) blurObjCtn.style.worldBlur = null;
                blurTopOwner = blurLowOwner = blurObjCtn = null;
                nextBlurRefreshMs = 0;
            }

            function readModel() {
                const cfg = ctx.config.view();
                const rateEnabled = Number(cfg.ENABLE_HUD_RATE_LIMIT) === 1;
                return {
                    rateEnabled,
                    rates: {
                        top: rateEnabled ? optionToHz(cfg.HUD_RATE_TOP_BAR) : 0,
                        low: rateEnabled ? optionToHz(cfg.HUD_RATE_LOWER_HUD) : 0,
                        map: rateEnabled ? optionToHz(cfg.HUD_RATE_MINIMAP) : 0
                    },
                    lazyStats: Number(cfg.ENABLE_LAZY_STATS_PANEL) === 1,
                    crosshairStatsActive: Number(cfg.ENABLE_CROSSHAIR_STATS) === 1
                };
            }

            function cancelPartAfter(part) {
                if (part && part.afterHandle !== null) {
                    try { $.CancelScheduled(part.afterHandle); } catch (_) {}
                    part.afterHandle = null;
                }
            }

            function cancelRateSchedules() {
                if (tickHandle !== null) {
                    try { $.CancelScheduled(tickHandle); } catch (_) {}
                    tickHandle = null;
                }
                for (let i = 0; i < parts.length; i++) cancelPartAfter(parts[i]);
            }

            function cancelStatsDrop() {
                if (statsDropTask) {
                    statsDropTask.stop();
                    statsDropTask = null;
                }
            }

            function passNow() {
                for (let i = 0; i < PASS_CLASSES.length; i++) {
                    const cls = PASS_CLASSES[i];
                    if (globalClasses[cls] || (alive(root) && root.BHasClass(cls))) return true;
                }
                return false;
            }

            function setMask(part, open) {
                if (alive(part.src)) part.src.style.opacityMask = open ? OPEN_MASK : HOLD_MASK;
            }

            function holdPart(part, want, now, index, activeCount) {
                if (!alive(part.src) || !alive(part.mir)) return;
                if (want === part.on) return;
                cancelPartAfter(part);
                part.on = want;
                part.src.style.opacity = want ? PAINT_OPACITY : "1.0";
                part.src.style.opacityMask = want ? HOLD_MASK : OPEN_MASK;
                part.mir.style.visibility = want ? "visible" : "collapse";
                part.shown = -1;
                part.next = now + (activeCount > 0 ? (index * part.period / activeCount) : 0);
            }

            function disableOcclusionOnce() {
                if (occlusionDisabled) return;
                occlusionDisabled = true;
                try { $.DispatchEvent("CitadelConCommand", "panorama_panel_occlusion 0"); } catch (_) {}
            }

            function restoreOcclusionIfDisabled() {
                if (!occlusionDisabled) return;
                occlusionDisabled = false;
                try { $.DispatchEvent("CitadelConCommand", "panorama_panel_occlusion 1"); } catch (_) {}
            }

            function releaseRateParts() {
                cancelRateSchedules();
                for (let i = 0; i < parts.length; i++) {
                    const part = parts[i];
                    if (part.on) {
                        holdPart(part, false, 0, i, 1);
                    } else if (alive(part.mir)) {
                        part.mir.style.visibility = "collapse";
                    }
                }
                releaseBlurSuppression();
                restoreOcclusionIfDisabled();
            }

            function resolveParts() {
                const defs = [
                    { key: "top", ownId: null, ownClass: null },
                    { key: "low", ownId: "CitadelHudQuickbuy", ownClass: "ShowQueue" },
                    { key: "map", ownId: null, ownClass: null }
                ];
                const core = alive(root) ? P.findChildByClass(root, "HudCore") : null;
                const gameplay = alive(core) ? P.findChild(core, "gameplay_hud") : null;
                const clamp = alive(gameplay) ? P.findChildByClass(gameplay, "clamp_width") : null;
                const next = [];
                for (let i = 0; i < defs.length; i++) {
                    const def = defs[i];
                    const container = def.key === "map" ? clamp : core;
                    const src = alive(container) ? P.findChild(container, "QOLRateSrc_" + def.key) : null;
                    const mir = alive(container) ? P.findChild(container, "QOLRateMir_" + def.key) : null;
                    if (!alive(src) || !alive(mir)) continue;
                    const prev = parts.find(p => p.key === def.key && p.src === src && p.mir === mir);
                    const hz = model?.rates?.[def.key] || 0;
                    const own = def.ownId ? P.findTraverse(src, def.ownId) : null;
                    if (prev) {
                        prev.hz = hz;
                        prev.period = hz > 0 ? 1000 / hz : 0;
                        prev.own = own;
                        next.push(prev);
                    } else {
                        next.push({
                            key: def.key,
                            src,
                            mir,
                            own,
                            ownClass: def.ownClass,
                            hz,
                            period: hz > 0 ? 1000 / hz : 0,
                            on: false,
                            shown: -1,
                            afterHandle: null,
                            next: 0
                        });
                    }
                }
                parts = next;
            }

            function afterPartTick(part, expectedSerial) {
                part.afterHandle = null;
                if (!running || !part.on || part.shown !== expectedSerial) return;
                setMask(part, false);
                part.shown = -1;
            }

            function rateTick() {
                tickHandle = null;
                if (!running || !model?.rateEnabled) {
                    releaseRateParts();
                    return;
                }
                if (!parts.length) return;
                const now = Date.now();
                const currentSerial = ++serial;
                const pass = passNow();
                let due = now + 50;
                let activeCount = 0;
                for (let i = 0; i < parts.length; i++) {
                    if (parts[i].hz > 0) activeCount++;
                }
                if (now >= nextBlurRefreshMs && (
                    (model.rates.top > 0 && !alive(blurObjCtn)) ||
                    (model.rates.low > 0 && !alive(blurLowOwner))
                )) {
                    syncBlurSuppression(model.rates.top > 0, model.rates.low > 0, model.rates.map > 0);
                    nextBlurRefreshMs = now + BLUR_RESCAN_INTERVAL_MS;
                }
                let activeIdx = 0;
                for (let i = 0; i < parts.length; i++) {
                    const part = parts[i];
                    const ownBlocked = !!(part.own && alive(part.own) && part.ownClass && part.own.BHasClass(part.ownClass));
                    const wantHold = part.hz > 0 && !pass && !ownBlocked;
                    holdPart(part, wantHold, now, activeIdx, activeCount || 1);
                    if (part.hz > 0) activeIdx++;
                    if (!part.on) continue;
                    disableOcclusionOnce();
                    if (now + 0.5 >= part.next) {
                        part.next += part.period;
                        if (part.next <= now + 0.5) part.next = now + part.period;
                        setMask(part, true);
                        part.shown = currentSerial;
                        cancelPartAfter(part);
                        try {
                            part.afterHandle = $.Schedule(0, () => afterPartTick(part, currentSerial));
                        } catch (_) {
                            part.afterHandle = null;
                        }
                    }
                    if (part.next < due) due = part.next;
                }
                const delaySec = Math.max(0.001, (due - now) / 1000);
                try { tickHandle = $.Schedule(delaySec, rateTick); } catch (_) { tickHandle = null; }
            }

            // Lazy CitadelHudActivePlayerStats controller operating directly on native HudCore > #hudActivePlayerStats.
            function getCore() {
                return alive(root) ? P.findChildByClass(root, "HudCore") : null;
            }

            function findNativeStats(core) {
                if (!alive(core)) return null;
                const panel = P.findChild(core, "hudActivePlayerStats");
                return alive(panel) ? panel : null;
            }

            function ensureStatsFx(core) {
                if (alive(statsFxPanel) && statsFxPanel.GetParent() === core) return;
                const existing = P.findChild(core, "QOLStatsFxKeep");
                if (alive(existing)) {
                    statsFxPanel = existing;
                    return;
                }
                const box = P.createPanel("Panel", core, "QOLStatsFxKeep", { hittest: "false", hittestchildren: "false" });
                if (!alive(box)) return;
                box.style.visibility = "collapse";
                for (let i = 0; i < STATS_FX.length; i++) {
                    P.createPanel("ParticleScenePanel", box, "", {
                        particleName: "particles/ui/ui_player_" + STATS_FX[i] + ".vpcf",
                        hittest: "false"
                    });
                }
                statsFxPanel = box;
            }

            function cleanupStatsFx() {
                if (alive(statsFxPanel)) P.deletePanel(statsFxPanel);
                statsFxPanel = null;
            }

            function mountNativeStats(core) {
                if (!alive(core)) return;
                if (findNativeStats(core)) {
                    statsUnloadedByUs = false;
                    return;
                }
                const created = P.createPanel("CitadelHudActivePlayerStats", core, "hudActivePlayerStats");
                if (!alive(created)) return;
                statsUnloadedByUs = false;
                // Restore original sibling order between CitadelHudHeroShop and CitadelHudDamageReport.
                const dmgReport = P.findChild(core, "CitadelHudDamageReport");
                const shop = P.findChild(core, "CitadelHudHeroShop");
                if (alive(dmgReport) && typeof core.MoveChildBefore === "function") {
                    try { core.MoveChildBefore(created, dmgReport); } catch (_) {}
                } else if (alive(shop) && typeof core.MoveChildAfter === "function") {
                    try { core.MoveChildAfter(created, shop); } catch (_) {}
                }
                for (let i = 0; i < STATS_TRACKED_CLASSES.length; i++) {
                    const cls = STATS_TRACKED_CLASSES[i];
                    if (globalClasses[cls] || (alive(root) && root.BHasClass(cls))) {
                        created.SetHasClass(cls, true);
                    }
                }
            }

            function unmountNativeStats(core) {
                cancelStatsDrop();
                const current = findNativeStats(core);
                if (alive(current)) {
                    P.deletePanel(current);
                    statsUnloadedByUs = true;
                }
            }

            function wantStatsShownNow() {
                if (Number(ctx.config.view().ENABLE_CROSSHAIR_STATS) === 1) return true;
                for (let i = 0; i < STATS_SHOW_CLASSES.length; i++) {
                    const cls = STATS_SHOW_CLASSES[i];
                    if (globalClasses[cls] || (alive(root) && root.BHasClass(cls))) return true;
                }
                return false;
            }

            function syncStatsPanel() {
                const core = getCore();
                if (!alive(core)) return;
                if (!model?.lazyStats) {
                    cancelStatsDrop();
                    if (statsUnloadedByUs) mountNativeStats(core);
                    cleanupStatsFx();
                    return;
                }
                ensureStatsFx(core);
                if (wantStatsShownNow()) {
                    cancelStatsDrop();
                    if (statsUnloadedByUs) mountNativeStats(core);
                } else if (findNativeStats(core) && !statsDropTask) {
                    statsDropTask = S.scheduleOnce(() => {
                        statsDropTask = null;
                        if (running && model?.lazyStats && !wantStatsShownNow()) {
                            unmountNativeStats(getCore());
                        }
                    }, LAZY_UNLOAD_DELAY_SEC, ctx.id);
                }
            }

            function syncAll() {
                if (!running || !model) return;
                const nextRoot = P.findHud($.GetContextPanel());
                if (nextRoot !== root) {
                    releaseRateParts();
                    cancelStatsDrop();
                    parts = [];
                    statsFxPanel = null;
                    statsUnloadedByUs = false;
                    root = nextRoot;
                }
                if (!alive(root)) return;
                resolveParts();
                syncStatsPanel();
                const anyRate = model.rateEnabled && parts.some(p => p.hz > 0);
                if (anyRate) {
                    syncBlurSuppression(model.rates.top > 0, model.rates.low > 0, model.rates.map > 0);
                    cancelRateSchedules();
                    rateTick();
                } else {
                    releaseRateParts();
                }
            }

            function onGlobalClassChanged(name) {
                if (!running) return;
                if (model?.lazyStats && STATS_TRACKED_CLASSES.includes(name)) {
                    syncStatsPanel();
                }
                if (model?.rateEnabled && PASS_CLASSES.includes(name)) {
                    cancelRateSchedules();
                    rateTick();
                }
            }

            function refreshSettings() {
                if (!running) return;
                model = readModel();
                cancelRateSchedules();
                syncAll();
            }

            return {
                onEnable() {
                    running = true;
                    registerGlobalClassListener();
                    ctx.events.on("engine:game_state_changed", syncAll);
                    ctx.events.on("engine:escape_menu_toggled", syncAll);
                    ctx.events.on("engine:scoreboard_toggle", syncAll);
                    ctx.events.on("presentation:preview_changed", syncAll);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    unregisterGlobalClassListener();
                    ctx.events.off("engine:game_state_changed", syncAll);
                    ctx.events.off("engine:escape_menu_toggled", syncAll);
                    ctx.events.off("engine:scoreboard_toggle", syncAll);
                    ctx.events.off("presentation:preview_changed", syncAll);
                    releaseRateParts();
                    cancelStatsDrop();
                    const core = getCore();
                    if (alive(core) && statsUnloadedByUs) mountNativeStats(core);
                    cleanupStatsFx();
                    S.cancelAllForFeature(ctx.id);
                    parts = [];
                    root = model = null;
                    statsUnloadedByUs = false;
                }
            };
        },
        test() {
            const P = QOL.core.panel;
            const root = P.findHud($.GetContextPanel());
            const core = P.findChildByClass(root, "HudCore");
            if (!P.isAlive(core)) return { passed: false, name: "Optimization HUD wiring", message: "HudCore not found" };
            const missing = [];
            if (!P.isAlive(P.findChild(root, "QOLRateNull"))) missing.push("QOLRateNull");
            if (!P.isAlive(P.findChild(core, "TopBar"))) missing.push("TopBar");
            if (!P.isAlive(P.findChild(core, "StatsAndModsContainer"))) missing.push("StatsAndModsContainer");
            if (!P.isAlive(P.findChild(core, "AbilitiesContainer"))) missing.push("AbilitiesContainer");
            return {
                passed: missing.length === 0,
                name: "Optimization HUD wiring",
                message: missing.length ? "Missing panels: " + missing.join(", ") : ""
            };
        }
    });
})();
