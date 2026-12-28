// PUBLISHES: State.rejuvState {running, spawnWaiting, counter} for minimap timers.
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
                return { running: false, counter: 0, spawnWaiting: false, respawnAt: 0, claims: 0,
                    charged: false, nativeBuff: false, lastMidBoss: null, lastGameSec: -1,
                    buffUntil: 0, buffHideAt: 0, rotateUntil: 0 };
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
                const count = QOL.getHighestRejuvChargeTokenOnPanel(friendly) || QOL.getHighestRejuvChargeTokenOnPanel(enemy);
                // One side proves a charge, but both must be present to prove zero.
                const charged = count ? true : (friendly && enemy ? false : null);
                const nativeBuff = timer ? timer.BHasClass("has_rejuv") : null;
                // Valve can leave the hidden countdown frozen throughout an active buff.
                const cooldown = timer && !nativeBuff && !charged && timer.BHasClass("midboss_cooldown")
                    ? time.parseClockSeconds(P.findChild(timer, "MidbossTimerLabel")?.text) : 0;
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
                return { charged, nativeBuff, midBossActive, cooldown };
            }

            function updateTracker(gameSec, now, { charged, nativeBuff, midBossActive, cooldown }) {
                if (gameSec + 5 < tracker.lastGameSec) tracker = resetTracker();
                tracker.running = true;
                tracker.lastGameSec = gameSec;
                const newCharge = charged && !tracker.charged;
                const killed = tracker.lastMidBoss === true && midBossActive === false;
                if (killed || (newCharge && gameSec >= tracker.respawnAt)) {
                    tracker.claims = Math.min(tracker.claims + 1, PHASE_SECONDS.length - 1);
                    tracker.respawnAt = gameSec + PHASE_SECONDS[tracker.claims];
                    tracker.rotateUntil = now + 800;
                }
                if (midBossActive === true && !charged) {
                    tracker.respawnAt = 0;
                } else if (cooldown > 0) {
                    tracker.respawnAt = gameSec + cooldown;
                }
                tracker.counter = Math.max(0, tracker.respawnAt - gameSec);
                tracker.spawnWaiting = tracker.counter === 0;
                if (!tracker.buffUntil && (newCharge || (nativeBuff && !tracker.nativeBuff))) {
                    tracker.buffUntil = gameSec + CAPTURE_DURATION;
                    tracker.buffHideAt = 0;
                }
                // A missing side or timer cannot prove the buff ended.
                if (tracker.buffUntil && (gameSec >= tracker.buffUntil || (nativeBuff === false && charged === false))) {
                    tracker.buffUntil = 0;
                    tracker.buffHideAt = now + CAPTURE_FADE_MS;
                }
                if (charged !== null) tracker.charged = charged;
                if (nativeBuff !== null) tracker.nativeBuff = nativeBuff;
                if (midBossActive !== null) tracker.lastMidBoss = midBossActive;
                const bridgeRemaining = BRIDGE_DURATION - (gameSec % BRIDGE_DURATION);
                return {
                    rejuvText: tracker.spawnWaiting ? "Spawn" : time.formatSeconds(tracker.counter),
                    bridgeText: time.formatSeconds(bridgeRemaining), bridgeRemaining,
                    rejuvRemaining: tracker.counter,
                    reverse: !tracker.spawnWaiting, white: tracker.spawnWaiting,
                    rotating: !tracker.spawnWaiting && tracker.rotateUntil > now,
                    captureText: time.formatSeconds(Math.max(0, tracker.buffUntil - gameSec)),
                    captureVisible: tracker.buffUntil > 0 || now < tracker.buffHideAt - (CAPTURE_FADE_MS - CAPTURE_OPACITY_HOLD_MS),
                    captureMode: tracker.buffUntil ? "show" : now < tracker.buffHideAt ? "hide" : "hidden"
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
