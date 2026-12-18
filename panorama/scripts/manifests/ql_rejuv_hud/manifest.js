// OWNS: Rejuvenator phase/capture model and QOL topbar objective readouts.
// PUBLISHES: State.rejuvState {running, spawnWaiting, counter} for minimap timers.
// DOES NOT OWN: Native charges/mid-boss feedback or minimap overlay geometry.
// Source paths: citadel_hud_top_bar.xml and hud.xml's native minimap renderer.
(() => {
    "use strict";
    const FEATURE_ID = "ql_rejuv_hud";
    const BRIDGE_DURATION = 300, CAPTURE_DURATION = 180;
    // Keep the visibility gate through the full CSS pop-in animation.
    const CAPTURE_FADE_MS = 1000, CAPTURE_OPACITY_HOLD_MS = 500;
    const PHASE_SECONDS = [0, 420, 360, 300];
    const REJUV_OUTPUTS = ["RejuvHUD", "RejuvTimeHUD", "RejuvImgHUD"];
    const BRIDGE_OUTPUTS = ["BuffHUD", "BuffTimeHUD"];
    const CAPTURE_OUTPUTS = ["RejuvBuff", "RejuvTimeBuff"];
    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        // The producer must run for its minimap consumer without revealing HUD panels.
        enableKeys: ["ENABLE_REJUV_HUD", "ENABLE_BUFF_HUD", "ENABLE_MINIMAP_REJUV_TIMER"],
        enabledByDefault: false,
        settings: [
            { key: "ENABLE_REJUV_HUD", type: "toggle" },
            { key: "ENABLE_BUFF_HUD", type: "toggle" },
            { key: "ENABLE_MINIMAP_REJUV_TIMER", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const time = QOL.core.time;
            const State = QOL.state;
            const topResolver = QOL.panelCache.createIdResolver("TopBar", {
                ownerPath: [{ className: "HudCore" }], validateOwnerPath: true, refreshMs: 2000
            });
            const charges = new Map(), outputs = new Map();
            let active = false, settings = null, root = null, unsubscribe = null;
            let top = null;
            let mapOwner = null, midBoss = null, nextMidBossSearch = 0;
            let tracker = resetTracker();

            function resetTracker() {
                return { running: false, index: 0, phaseStart: 0, counter: 0, claimCount: 0, spawnWaiting: false,
                    lastCharges: 0, lastFound: false, lastMidBoss: null, nativeBuff: false,
                    buffStart: null, buffCounter: 0, captureMode: "hidden", buffHideAt: 0,
                    nextScan: 0, rotateUntil: 0, lastGameSec: -1, lastSampledMidBoss: null };
            }

            function readSettings() {
                const cfg = ctx.config.view();
                const rejuv = Number(cfg.ENABLE_REJUV_HUD) === 1;
                const bridge = Number(cfg.ENABLE_BUFF_HUD) === 1;
                return { rejuv, bridge, enabled: rejuv || bridge || Number(cfg.ENABLE_MINIMAP_REJUV_TIMER) === 1 };
            }

            function publish() {
                const next = { running: tracker.running, spawnWaiting: tracker.spawnWaiting, counter: tracker.counter };
                const previous = State.rejuvState;
                if (!previous || Object.keys(next).some(key => previous[key] !== next[key])) State.rejuvState = Object.freeze(next);
            }

            const isMidBossMarker = panel => P.hasClassToken(panel, "mid_boss") && panel.BHasClass("map_button");

            // Validate each direct edge once, including the readout parents shared by several labels.
            function child(bindings, owner, id, now) {
                const previous = bindings.get(id);
                if (!owner && !previous) return null;
                if (previous && previous.owner === owner && now < previous.refreshAt) {
                    const panel = previous.panel;
                    if (!panel) {
                        if (bindings !== outputs || !P.isAlive(owner) || owner.GetChildCount() === previous.ownerChildCount) return null;
                    } else if (P.isAlive(panel) && panel.GetParent() === owner) {
                        return panel;
                    }
                }
                const found = P.findChild(owner, id);
                const panel = P.isAlive(found) ? found : null;
                if (bindings === outputs && previous && previous.panel !== panel) releaseOutput(id, previous.panel);
                if (owner) {
                    const ttl = panel ? 5000 : (bindings === outputs ? 5000 : 1000);
                    const ownerChildCount = !panel && bindings === outputs && P.isAlive(owner) ? owner.GetChildCount() : -1;
                    bindings.set(id, { owner, panel, refreshAt: now + ttl, ownerChildCount });
                } else {
                    bindings.delete(id);
                }
                return panel;
            }

            function readSources(now, gameSec) {
                const hud = P.findHud(root);
                // A new clock owner can notify at the same second while the old TopBar is still attached.
                top = topResolver.resolve(hud, gameSec === tracker.lastGameSec);
                const owner = child(charges, top, "RejuvenatorCharges", now);
                const friendly = child(charges, owner, "RejuvenatorFriendly", now);
                const enemy = child(charges, owner, "RejuvenatorEnemy", now);
                const timer = child(charges, owner, "RejuvenatorTimer", now);
                const count = Math.max(QOL.getHighestRejuvChargeTokenOnPanel(friendly), QOL.getHighestRejuvChargeTokenOnPanel(enemy));
                // One side proves a charge, but both must be present to prove zero.
                const chargeCount = count || (friendly && enemy ? 0 : null);
                const nativeBuff = timer ? timer.BHasClass("has_rejuv") : null;
                const scope = QOL.core.hud.getMinimapPanels(hud).minimap;
                if (scope !== mapOwner) { mapOwner = scope; midBoss = null; nextMidBossSearch = 0; }
                if (midBoss && (!isMidBossMarker(midBoss) || midBoss.GetParent() !== scope)) { midBoss = null; nextMidBossSearch = 0; }
                if (P.isAlive(scope) && !P.isAlive(midBoss) && now >= nextMidBossSearch) {
                    nextMidBossSearch = now + 5000;
                    const count = scope.GetChildCount();
                    for (let index = 0; index < count; index++) {
                        const marker = scope.GetChild(index);
                        if (!isMidBossMarker(marker)) continue;
                        midBoss = marker;
                        break;
                    }
                }
                const midBossActive = P.isAlive(midBoss) ? midBoss.BHasClass("midboss_spawned") : null;
                return { chargeCount, nativeBuff, midBossActive };
            }

            function startPhase(index, gameSec, now) {
                tracker.index = Math.max(0, Math.min(PHASE_SECONDS.length - 1, index));
                tracker.phaseStart = gameSec;
                tracker.counter = PHASE_SECONDS[tracker.index];
                tracker.spawnWaiting = tracker.counter <= 0;
                tracker.lastFound = false;
                tracker.rotateUntil = tracker.spawnWaiting ? 0 : now + 800;
            }

            function startCapture(gameSec) {
                if (tracker.buffStart !== null && tracker.buffCounter > 0) return;
                tracker.buffStart = gameSec; tracker.buffCounter = CAPTURE_DURATION;
                tracker.captureMode = "show"; tracker.buffHideAt = 0;
            }

            function endCapture(now) {
                tracker.buffStart = null; tracker.buffCounter = 0;
                tracker.captureMode = "hide"; tracker.buffHideAt = now + CAPTURE_FADE_MS;
            }

            function updateTracker(gameSec, now, sources) {
                if (tracker.lastGameSec >= 0 && (gameSec + 5 < tracker.lastGameSec || (tracker.lastGameSec > 30 && gameSec <= 2))) tracker = resetTracker();
                if (!tracker.running) {
                    tracker.running = true;
                    startPhase(0, gameSec, now);
                    tracker.lastCharges = sources.chargeCount || 0;
                    tracker.lastMidBoss = sources.midBossActive;
                    tracker.nextScan = now + 1000;
                }
                tracker.lastGameSec = gameSec;
                if (sources.midBossActive !== null && sources.midBossActive !== tracker.lastSampledMidBoss) {
                    tracker.lastSampledMidBoss = sources.midBossActive;
                    tracker.nextScan = 0;
                }
                if (sources.nativeBuff === true && !tracker.nativeBuff) startCapture(gameSec);
                if (sources.nativeBuff !== null) tracker.nativeBuff = sources.nativeBuff;
                const remaining = Math.max(0, PHASE_SECONDS[tracker.index] - (gameSec - tracker.phaseStart));
                tracker.counter = remaining;
                tracker.spawnWaiting = remaining <= 0;
                if (tracker.spawnWaiting) tracker.rotateUntil = 0;
                if (tracker.buffStart !== null) {
                    tracker.buffCounter = Math.max(0, CAPTURE_DURATION - (gameSec - tracker.buffStart));
                    // An absent/replaced source is unknown. End early only after
                    // both authoritative native signals explicitly clear.
                    if (tracker.buffCounter <= 0 || (sources.nativeBuff === false && sources.chargeCount === 0)) endCapture(now);
                }
                if (now >= tracker.nextScan) {
                    const found = sources.chargeCount !== null && sources.chargeCount > 0;
                    if ((tracker.lastMidBoss === true && sources.midBossActive === false) ||
                        (tracker.spawnWaiting && found && !tracker.lastFound)) {
                        tracker.claimCount++;
                        startPhase(Math.min(3, tracker.claimCount), gameSec, now);
                    }
                    if (tracker.lastCharges === 0 && found) startCapture(gameSec);
                    if (sources.chargeCount !== null) { tracker.lastFound = found; tracker.lastCharges = sources.chargeCount; }
                    if (sources.midBossActive !== null) tracker.lastMidBoss = sources.midBossActive;
                    tracker.nextScan = now + ((tracker.spawnWaiting || tracker.buffStart !== null) ? 1000 : 3000);
                }
                if (tracker.captureMode === "hide" && now >= tracker.buffHideAt) tracker.captureMode = "hidden";
                const bridgeRemaining = BRIDGE_DURATION - (gameSec % BRIDGE_DURATION);
                return {
                    rejuvText: tracker.spawnWaiting ? "Spawn" : time.formatSeconds(tracker.counter),
                    bridgeText: time.formatSeconds(bridgeRemaining), bridgeRemaining,
                    rejuvRemaining: tracker.spawnWaiting ? 0 : tracker.counter,
                    reverse: !tracker.spawnWaiting, white: tracker.spawnWaiting,
                    rotating: tracker.rotateUntil > now,
                    captureText: time.formatSeconds(tracker.buffCounter),
                    captureVisible: tracker.buffStart !== null ||
                        (tracker.captureMode === "hide" && now < tracker.buffHideAt - (CAPTURE_FADE_MS - CAPTURE_OPACITY_HOLD_MS)),
                    captureMode: tracker.captureMode
                };
            }

            function releaseOutput(id, panel) {
                if (!P.isAlive(panel)) return;
                const classes = id === "RejuvBuff" ? ["pop-in", "pop-out"]
                    : id.includes("Img") ? ["rotating", "buff", "reverse", "white"]
                        : id === "RejuvHUD" || id === "BuffHUD" ? ["red", "yellow"] : [];
                for (const name of classes) P.setClass(panel, name, false);
                if (id === "RejuvBuff") QOL.utils.SetPanelOpacitySafe(panel, 0, 0);
            }

            function releaseOutputs(ids = outputs.keys()) {
                for (const id of ids) {
                    const binding = outputs.get(id);
                    if (!binding) continue;
                    releaseOutput(id, binding.panel);
                    outputs.delete(id);
                }
            }

            function release() {
                releaseOutputs();
                charges.clear();
                topResolver.reset();
                top = mapOwner = midBoss = null; nextMidBossSearch = 0;
            }

            function writeText(panel, text) { if (P.isAlive(panel) && panel.text !== text) panel.text = text; }
            function warning(panel, remaining, spawn = false) {
                const blink = remaining % 2 === 1;
                P.setClass(panel, "red", spawn || (remaining < 10 && blink));
                P.setClass(panel, "yellow", remaining >= 10 && remaining < 20 && blink);
            }

            function render(model, now) {
                if (!top || (!settings.rejuv && !settings.bridge)) {
                    if (outputs.size) releaseOutputs();
                    return;
                }
                if (settings.rejuv) {
                    const rejuv = child(outputs, top, "RejuvHUD", now);
                    writeText(child(outputs, rejuv, "RejuvTimeHUD", now), model.rejuvText);
                    const image = child(outputs, rejuv, "RejuvImgHUD", now);
                    P.setClass(image, "white", model.white);
                    P.setClass(image, "reverse", model.reverse);
                    P.setClass(image, "rotating", model.rotating);
                    P.setClass(image, "buff", false);
                    warning(rejuv, model.rejuvRemaining, model.white);
                }
                if (settings.bridge) {
                    const buff = child(outputs, top, "BuffHUD", now);
                    writeText(child(outputs, buff, "BuffTimeHUD", now), model.bridgeText);
                    warning(buff, model.bridgeRemaining);
                }
                if (model.captureMode === "hidden") {
                    if (outputs.has("RejuvBuff")) releaseOutputs(CAPTURE_OUTPUTS);
                    return;
                }
                const capture = child(outputs, top, "RejuvBuff", now);
                P.setClass(capture, "pop-out", model.captureMode === "show");
                P.setClass(capture, "pop-in", model.captureMode === "hide");
                QOL.utils.SetStyleIfChanged(capture, "opacity", model.captureVisible ? "1.00" : "0.00");
                writeText(child(outputs, capture, "RejuvTimeBuff", now), model.captureText);
            }

            function update() {
                if (!active || !settings) return;
                const currentRoot = $.GetContextPanel();
                if (currentRoot !== root) { release(); root = currentRoot; tracker = resetTracker(); }
                if (!P.isAlive(root)) return;
                if (!settings.enabled || QOL.core.hud.isInHideout(root) || QOL.isStreetBrawlModeActive(root)) {
                    if (tracker.running || outputs.size) release();
                    tracker = resetTracker(); publish();
                    return;
                }
                const gameSec = time.readObservedGameTimeSample(root);
                if (gameSec === null || gameSec <= 0) {
                    if (tracker.running || outputs.size) release();
                    // A missing TopBar also removes the clock, not the current encounter.
                    if (gameSec !== null) tracker = resetTracker();
                    publish();
                    return;
                }
                const now = QOL.utils.PerfNowMs();
                const sources = readSources(now, gameSec);
                const presentation = updateTracker(gameSec, now, sources);
                publish();
                render(presentation, now);
            }

            function refreshSettings() {
                const next = readSettings();
                if (settings?.rejuv && !next.rejuv) releaseOutputs(REJUV_OUTPUTS);
                if (settings?.bridge && !next.bridge) releaseOutputs(BRIDGE_OUTPUTS);
                settings = next;
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update();
            }

            return {
                onEnable() {
                    active = true; settings = readSettings();
                    ctx.events.on("engine:game_state_changed", update);
                    // Priority 0 so State.rejuvState is published before ql_minimap_timers (priority 1).
                    unsubscribe = time.subscribeGameSecond(update, 0);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
                    release(); tracker = resetTracker(); publish();
                    settings = null; root = null;
                }
            };
        },
        test() {
            const root = $.GetContextPanel();
            const top = QOL.core.panel.findTraverse(root, "TopBar") || QOL.core.panel.findTraverse(root, "CitadelHudTopBar");
            if (!top) return null;
            const hud = QOL.core.panel.findTraverse(top, "RejuvHUD");
            return { passed: !!hud, name: "Rejuv HUD panels exist", message: hud ? "" : "RejuvHUD not found",
                assertions: [{ passed: true, name: "CitadelHudTopBar exists" }, { passed: !!hud, name: "RejuvHUD exists" }] };
        }
    });
})();
