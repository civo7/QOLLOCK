// OWNS: Optional HUD block refresh-rate caching (30/60 Hz) and on-demand CitadelHudActivePlayerStats.
// DOES NOT OWN: Native HUD child presentation (handled by individual feature manifests).
// Sources: hud.xml (#QOLRateNull, #QOLRateSrc_*, #QOLRateMir_*, #hudActivePlayerStats holder).
(() => {
    "use strict";

    const ID = "ql_optimization";
    const RATE_HZ_BY_OPTION = [0, 30, 60];
    const PAINT_OPACITY = "0.01";
    const HOLD_MASK = 'url("panel://QOLRateNull")';
    const OPEN_MASK = 'url("panel://QOLRateNone")';
    const PASS_CLASSES = [
        "gShopOpen", "gScoreboardOpen", "gDetailView", "gEditingBuilds",
        "gBrowsingBuilds", "gMinimapTargeting", "gItemDraftOpen",
        "gRosterScreenshotMode", "ShowEscapeMenu",
        "QOLCustomizeActive", "QOLCustomizeLiveHud", "QOLVisualCheckActive"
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

    let globalClassListenerBound = false;
    const globalClasses = Object.create(null);
    let activeGlobalHandler = null;

    function ensureGlobalClassListener() {
        if (globalClassListenerBound) return;
        globalClassListenerBound = true;
        try {
            $.RegisterForUnhandledEvent("GlobalClassChanged", (name, state) => {
                if (!name) return;
                globalClasses[name] = !!state;
                if (activeGlobalHandler) activeGlobalHandler(name, !!state);
            });
        } catch (_) { /* test harness may not register all unhandled events */ }
    }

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
            { key: "ENABLE_LAZY_STATS_PANEL", type: "toggle" }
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
            let afterHandle = null;
            let serial = 0;
            let occlusionDisabled = false;

            let statsHolder = null;
            let statsReal = null;
            let statsDropTask = null;
            let statsFxCreated = false;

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
                    lazyStats: Number(cfg.ENABLE_LAZY_STATS_PANEL) === 1
                };
            }

            function cancelRateSchedules() {
                if (tickHandle !== null) {
                    try { $.CancelScheduled(tickHandle); } catch (_) {}
                    tickHandle = null;
                }
                if (afterHandle !== null) {
                    try { $.CancelScheduled(afterHandle); } catch (_) {}
                    afterHandle = null;
                }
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
                part.on = want;
                part.src.style.opacity = want ? PAINT_OPACITY : "1.0";
                part.src.style.opacityMask = want ? HOLD_MASK : OPEN_MASK;
                part.mir.style.visibility = want ? "visible" : "collapse";
                part.shown = -1;
                part.next = now + (activeCount > 0 ? (index * part.period / activeCount) : 0);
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
            }

            function disableOcclusionOnce() {
                if (occlusionDisabled) return;
                occlusionDisabled = true;
                try { $.DispatchEvent("CitadelConCommand", "panorama_panel_occlusion 0"); } catch (_) {}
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
                            next: 0
                        });
                    }
                }
                parts = next;
            }

            function afterTick(expectedSerial) {
                afterHandle = null;
                if (!running) return;
                for (let i = 0; i < parts.length; i++) {
                    const part = parts[i];
                    if (part.on && part.shown === expectedSerial) {
                        setMask(part, false);
                        part.shown = -1;
                    }
                }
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
                let shownAny = false;
                let activeCount = 0;
                for (let i = 0; i < parts.length; i++) {
                    if (parts[i].hz > 0) activeCount++;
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
                    if (now >= part.next) {
                        part.next += part.period;
                        if (part.next < now) part.next = now + part.period;
                        setMask(part, true);
                        part.shown = currentSerial;
                        shownAny = true;
                    }
                    if (part.next < due) due = part.next;
                }
                const delaySec = Math.max(0, due - now) / 1000;
                try { tickHandle = $.Schedule(delaySec, rateTick); } catch (_) { tickHandle = null; }
                if (shownAny) {
                    try { afterHandle = $.Schedule(0, () => afterTick(currentSerial)); } catch (_) { afterHandle = null; }
                }
            }

            // Lazy CitadelHudActivePlayerStats controller
            function resolveStatsHolder() {
                const core = alive(root) ? P.findChildByClass(root, "HudCore") : null;
                const holder = alive(core) ? P.findChild(core, "hudActivePlayerStats") : null;
                if (holder !== statsHolder) {
                    statsHolder = holder;
                    statsReal = null;
                    statsFxCreated = false;
                }
                return statsHolder;
            }

            function isStatsHolderPanel(holder) {
                return alive(holder) && holder.paneltype !== "CitadelHudActivePlayerStats";
            }

            function ensureStatsFx(holder) {
                if (statsFxCreated || !isStatsHolderPanel(holder)) return;
                if (P.findChild(holder, "QOLStatsFxKeep")) {
                    statsFxCreated = true;
                    return;
                }
                const box = P.createPanel("Panel", holder, "QOLStatsFxKeep", { hittest: "false", hittestchildren: "false" });
                if (!alive(box)) return;
                box.style.visibility = "collapse";
                for (let i = 0; i < STATS_FX.length; i++) {
                    P.createPanel("ParticleScenePanel", box, "", {
                        particleName: "particles/ui/ui_player_" + STATS_FX[i] + ".vpcf",
                        hittest: "false"
                    });
                }
                statsFxCreated = true;
            }

            function findRealStats(holder) {
                if (alive(statsReal) && statsReal.GetParent() === holder) return statsReal;
                const count = holder.GetChildCount ? holder.GetChildCount() : 0;
                for (let i = 0; i < count; i++) {
                    const child = holder.GetChild(i);
                    if (alive(child) && child.paneltype === "CitadelHudActivePlayerStats") {
                        statsReal = child;
                        return child;
                    }
                }
                statsReal = null;
                return null;
            }

            function mountRealStats(holder) {
                if (!isStatsHolderPanel(holder)) return;
                if (findRealStats(holder)) return;
                const created = P.createPanel("CitadelHudActivePlayerStats", holder, "hudActivePlayerStats");
                if (!alive(created)) return;
                statsReal = created;
                for (let i = 0; i < STATS_TRACKED_CLASSES.length; i++) {
                    const cls = STATS_TRACKED_CLASSES[i];
                    if (globalClasses[cls] || (alive(root) && root.BHasClass(cls))) {
                        created.SetHasClass(cls, true);
                    }
                }
            }

            function unmountRealStats() {
                cancelStatsDrop();
                if (alive(statsReal)) P.deletePanel(statsReal);
                statsReal = null;
            }

            function wantStatsShownNow() {
                for (let i = 0; i < STATS_SHOW_CLASSES.length; i++) {
                    const cls = STATS_SHOW_CLASSES[i];
                    if (globalClasses[cls] || (alive(root) && root.BHasClass(cls))) return true;
                }
                return false;
            }

            function syncStatsPanel() {
                const holder = resolveStatsHolder();
                if (!isStatsHolderPanel(holder)) return;
                if (!model?.lazyStats) {
                    cancelStatsDrop();
                    mountRealStats(holder);
                    return;
                }
                ensureStatsFx(holder);
                if (wantStatsShownNow()) {
                    cancelStatsDrop();
                    mountRealStats(holder);
                } else if (findRealStats(holder) && !statsDropTask) {
                    statsDropTask = S.scheduleOnce(() => {
                        statsDropTask = null;
                        if (running && model?.lazyStats && !wantStatsShownNow()) unmountRealStats();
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
                    statsHolder = null;
                    statsReal = null;
                    statsFxCreated = false;
                    root = nextRoot;
                }
                if (!alive(root)) return;
                resolveParts();
                syncStatsPanel();
                const anyRate = model.rateEnabled && parts.some(p => p.hz > 0);
                if (anyRate) {
                    if (tickHandle === null) rateTick();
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
                    ensureGlobalClassListener();
                    activeGlobalHandler = onGlobalClassChanged;
                    ctx.events.on("engine:game_state_changed", syncAll);
                    ctx.events.on("engine:escape_menu_toggled", syncAll);
                    ctx.events.on("engine:scoreboard_toggle", syncAll);
                    ctx.events.on("presentation:preview_changed", syncAll);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    if (activeGlobalHandler === onGlobalClassChanged) activeGlobalHandler = null;
                    ctx.events.off("engine:game_state_changed", syncAll);
                    ctx.events.off("engine:escape_menu_toggled", syncAll);
                    ctx.events.off("engine:scoreboard_toggle", syncAll);
                    ctx.events.off("presentation:preview_changed", syncAll);
                    releaseRateParts();
                    cancelStatsDrop();
                    // Restore native active stats panel if holder is empty.
                    if (isStatsHolderPanel(statsHolder)) mountRealStats(statsHolder);
                    S.cancelAllForFeature(ctx.id);
                    parts = [];
                    root = model = statsHolder = statsReal = null;
                    statsFxCreated = false;
                }
            };
        },
        test() {
            const root = QOL.core.panel.findHud($.GetContextPanel());
            const core = QOL.core.panel.findChildByClass(root, "HudCore");
            return core ? { passed: true, name: "Optimization HUD core exists", message: "" } : null;
        }
    });
})();
