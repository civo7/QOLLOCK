// OWNS: Rift warning/cooldown model and the QOL RiftTimer overlay (1 Hz, cached).
(() => {
    "use strict";
    const FEATURE_ID = "ql_urn_timer";
    const INITIAL_DELAY = 12 * 60 + 20;
    const RESPAWN_INTERVAL = 7 * 60;
    const EARLY_WARNING = 20;
    const SPAWN_JITTER = 60;
    const MODES = ["warning", "active", "idle"];

    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_URN_TIMER",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_URN_TIMER", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            const time = QOL.core.time;
            const tree = P.createOwnedTree();
            let active = false, enabled = false, unsubscribe = null;
            let root = null, networthParent = null, overlay = null, label = null, overlayVisible = null;
            let cachedMinimap = null, cachedMapCount = -1, nextMarkerScanMs = 0, captureButtons = [];
            let state = resetModel();

            function resetModel() {
                return { mode: "idle", accumulator: 0, warningAt: 0, gameSec: -1 };
            }

            function hideOverlay() {
                if (P.isAlive(overlay) && overlayVisible !== false) {
                    overlay.visible = false;
                    overlayVisible = false;
                }
            }

            function release() {
                hideOverlay();
                if (P.isAlive(overlay)) {
                    for (const m of MODES) P.setClass(overlay, "rift_" + m, false);
                }
                tree.clear();
                overlay = label = networthParent = null;
                overlayVisible = null;
                cachedMinimap = null; cachedMapCount = -1; nextMarkerScanMs = 0; captureButtons = [];
            }

            function readSource(hudRoot) {
                const minimap = QOL.core.hud.getMinimapPanels(hudRoot).minimap;
                if (!P.isAlive(minimap)) {
                    cachedMinimap = null; cachedMapCount = -1; nextMarkerScanMs = 0; captureButtons = [];
                    return { warning: false, active: false };
                }
                const now = QOL.utils.PerfNowMs();
                const count = minimap.GetChildCount();
                let markersValid = minimap === cachedMinimap && count === cachedMapCount && captureButtons.length > 0 && now < nextMarkerScanMs;
                if (markersValid) {
                    for (let i = 0; i < captureButtons.length; i++) {
                        const btn = captureButtons[i];
                        if (!P.isAlive(btn) || btn.GetParent() !== minimap || !P.hasClassToken(btn, "capture_point")) {
                            markersValid = false;
                            break;
                        }
                    }
                }
                if (!markersValid) {
                    cachedMinimap = minimap;
                    cachedMapCount = count;
                    captureButtons = [];
                    for (let i = 0; i < count; i++) {
                        const child = minimap.GetChild(i);
                        if (P.isAlive(child) && P.hasClassToken(child, "capture_point") && child.BHasClass("map_button")) {
                            captureButtons.push(child);
                        }
                    }
                    nextMarkerScanMs = now + (captureButtons.length > 0 ? 5000 : 1000);
                }
                let isActive = false;
                for (let i = 0; i < captureButtons.length; i++) {
                    const btn = captureButtons[i];
                    if (!P.isAlive(btn)) continue;
                    if (btn.BHasClass("koth_warning")) return { warning: true, active: false };
                    if (btn.BHasClass("active")) isActive = true;
                }
                return { warning: false, active: isActive };
            }

            function deriveModel(gameSec, source) {
                if (state.gameSec >= 0 && (gameSec + 5 < state.gameSec || (state.gameSec > 30 && gameSec <= 2))) {
                    state = resetModel();
                }
                state.gameSec = gameSec;
                if (!state.accumulator) {
                    const cycles = Math.max(0, Math.floor((gameSec - INITIAL_DELAY) / RESPAWN_INTERVAL));
                    state.accumulator = INITIAL_DELAY + cycles * RESPAWN_INTERVAL;
                }
                const prev = state.mode;
                if (source.warning) {
                    if (prev !== "warning") state.warningAt = gameSec;
                    state.mode = "warning";
                } else if (source.active) {
                    state.mode = "active";
                } else {
                    state.mode = "idle";
                    if (prev === "warning" || prev === "active") {
                        state.accumulator += RESPAWN_INTERVAL;
                        state.warningAt = 0;
                    } else {
                        while (gameSec > state.accumulator + SPAWN_JITTER) {
                            state.accumulator += RESPAWN_INTERVAL;
                        }
                    }
                }
                let text = "ACTIVE";
                if (state.mode === "warning") {
                    const remaining = Math.max(0, EARLY_WARNING - (gameSec - state.warningAt));
                    if (remaining > 0) text = time.formatSeconds(remaining);
                } else if (state.mode === "idle") {
                    const earliest = Math.max(0, state.accumulator - SPAWN_JITTER - gameSec);
                    const latest = Math.max(0, state.accumulator + SPAWN_JITTER - gameSec);
                    text = time.formatSeconds(earliest) + " - " + time.formatSeconds(latest);
                }
                return { mode: state.mode, text };
            }

            function ensureOverlay(hudRoot) {
                if (P.isAlive(overlay) && P.isAlive(label) && P.isAlive(networthParent)) return true;
                tree.clear();
                const core = P.findChildByClass(hudRoot, "HudCore");
                const top = P.findChild(core, "TopBar");
                networthParent = P.findChildByClass(top, "TeamNetworth");
                if (!P.isAlive(networthParent)) return false;
                overlay = tree.child(networthParent, "Panel", "RiftTimer", { "class": "RiftTimer" });
                if (!P.isAlive(overlay)) return false;
                hideOverlay();
                const icon = tree.child(overlay, "Panel", "RiftTimerRiftIcon", { "class": "RiftTimerRiftIcon" });
                label = tree.child(overlay, "Label", "RiftTimerLabel", { "class": "RiftTimerLabel" });
                return P.isAlive(icon) && P.isAlive(label);
            }

            function update() {
                if (!active) return;
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; state = resetModel(); }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) {
                    release(); state = resetModel(); return;
                }
                if (!enabled || QOL.core.hud.isInHideout(root)) {
                    hideOverlay(); state = resetModel(); return;
                }
                const gameSec = time.readObservedGameTime(root);
                if (gameSec <= 0) { hideOverlay(); return; }
                const model = deriveModel(gameSec, readSource(root));
                if (!ensureOverlay(root)) { hideOverlay(); return; }
                if (label.text !== model.text) label.text = model.text;
                for (const m of MODES) P.setClass(overlay, "rift_" + m, model.mode === m);
                if (overlayVisible !== true) {
                    overlay.visible = true;
                    overlayVisible = true;
                }
            }

            function refreshSettings() {
                enabled = Number(ctx.config.view().ENABLE_URN_TIMER) === 1;
                update();
            }

            return {
                onEnable() {
                    active = true;
                    enabled = Number(ctx.config.view().ENABLE_URN_TIMER) === 1;
                    unsubscribe = time.subscribeGameSecond(update, 1);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
                    release(); root = null; state = resetModel();
                    tree.dispose();
                }
            };
        },
        test() {
            const top = QOL.core.panel.findTraverse($.GetContextPanel(), "TopBar");
            if (!top) return null;
            return { passed: true, name: "Urn timer top bar panel exists", message: "", assertions: [{ passed: true, name: "TopBar panel exists" }] };
        }
    });
})();
