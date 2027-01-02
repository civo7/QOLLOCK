(() => {
    "use strict";

    if (!QOL || !QOL.core) {
        $.Msg("[QOLLock] core/ql_app: QOL.core not found — aborting.");
        return;
    }

    const { ConfigStore, ConfigAdapter, FeatureRegistry, Logger } = QOL.core;
    const PanelHelpers = QOL.ui?.PanelHelpers || QOL.core.panel;
    const _nowMs = (typeof QOL_UTILS !== "undefined" && QOL_UTILS.PerfNowMs) ?
        QOL_UTILS.PerfNowMs :
        (() => (Date.now ? Date.now() : (new Date()).getTime()));
    const _parseRev = (typeof QOL_UTILS !== "undefined" && QOL_UTILS.ParseRevisionNumber) ?
        QOL_UTILS.ParseRevisionNumber :
        ((v) => { const n = Number(v); return (!Number.isFinite(n) || n < 0) ? 0 : Math.floor(n); });

    if (!ConfigStore || !FeatureRegistry) {
        $.Msg(`[QOLLock] core/ql_app: dependencies missing (ConfigStore=${Boolean(ConfigStore)}, FeatureRegistry=${Boolean(FeatureRegistry)}) — aborting.`);
        return;
    }

    const _CONFIG_ATTRIBUTE = "Deadlock_Mod_Settings_v1";
    const _REV_ATTRIBUTE = (typeof QOL_USER_EDIT_REV_ATTR !== "undefined") ?
        QOL_USER_EDIT_REV_ATTR :
        ((typeof USER_EDIT_REV_ATTR !== "undefined") ? USER_EDIT_REV_ATTR : "QOL_USER_EDIT_REV");

    let _hudPanel = null;
    let _booted = false;
    let _lastConfigRaw = "";
    let _lastRevision = 0;
    let _sessionGeneration = 0;
    let _enableKeyMap = null;
    let _presentationTimer = null;
    let _bridgeTimer = null;
    let _previewExpiryTimer = null;
    let _previewRetryTimer = null;
    let _hideoutSettleTimers = [];
    const _pendingBridgeMessages = new Set();

    let _cachedSearchPanels = null;
    let _cachedSearchHud = null;
    let _cachedSearchContext = null;
    let _cachedSearchParents = [];

    let _engineEventsRegistered = false;
    let _engineEventGeneration = 0;
    const _engineEventHandles = [];

    const _getGlobalState = () => {
        if (typeof State !== "undefined" && State) return State;
        if (typeof globalThis !== "undefined" && globalThis.State) return globalThis.State;
        return null;
    };

    const _buildEnableKeyMap = () => {
        const map = {};
        const ids = FeatureRegistry.getRegisteredIds();
        for (let i = 0; i < ids.length; i++) {
            const m = FeatureRegistry.getManifest(ids[i]);
            if (!m) continue;
            if (m.enableKeys && m.enableKeys.length > 0) {
                map[ids[i]] = m.enableKeys;
            } else if (m.enableKey) {
                map[ids[i]] = m.enableKey;
            } else if (m.settings && m.settings.length > 0) {
                const detected = [];
                for (let s = 0; s < m.settings.length; s++) {
                    const k = m.settings[s].key;
                    if (m.settings[s].type === "toggle" && (k.includes("ENABLE") || k.includes("ENABLED") || k.startsWith("HUD_"))) {
                        detected.push(k);
                    }
                }
                if (detected.length === 1) map[ids[i]] = detected[0];
                else if (detected.length > 1) map[ids[i]] = detected;
            }
        }
        return map;
    };

    const _findHud = () => PanelHelpers?.findHud?.() || null;
    const _clearSearchPanels = () => {
        _cachedSearchPanels = _cachedSearchHud = _cachedSearchContext = null;
        _cachedSearchParents = [];
    };

    const _getSearchPanels = (hudPanel) => {
        const ctx = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;
        if (_cachedSearchPanels && _cachedSearchHud === hudPanel && _cachedSearchContext === ctx) {
            let current = ctx;
            let unchanged = true;
            for (const parent of _cachedSearchParents) {
                if (!current || !current.GetParent || current.GetParent() !== parent) { unchanged = false; break; }
                current = parent;
            }
            if (unchanged) return _cachedSearchPanels;
        }
        const panels = [];
        const parents = [];
        const seen = new Set();
        const add = (p) => {
            if (!p || typeof p.GetAttributeString !== "function" || seen.has(p)) return;
            seen.add(p);
            panels.push(p);
        };
        add(hudPanel);
        if (ctx) {
            add(ctx);
            let cur = ctx;
            for (let depth = 0; cur && cur.GetParent && depth < 64; depth++) {
                cur = cur.GetParent();
                parents.push(cur);
                add(cur);
            }
        }
        _cachedSearchPanels = panels;
        _cachedSearchHud = hudPanel;
        _cachedSearchContext = ctx;
        _cachedSearchParents = parents;
        return panels;
    };

    const _readBestConfig = (hudPanel) => {
        const panels = _getSearchPanels(hudPanel);
        let bestRaw = "";
        let bestRev = -1;
        let bestPanel = null;
        for (let i = 0; i < panels.length; i++) {
            const p = panels[i];
            try {
                const raw = p.GetAttributeString(_CONFIG_ATTRIBUTE, "");
                const rev = _parseRev(p.GetAttributeString(_REV_ATTRIBUTE, "0"));
                if (raw && (rev > bestRev || (rev === bestRev && !bestRaw))) {
                    bestRev = rev;
                    bestRaw = raw;
                    bestPanel = p;
                }
            } catch (_) {}
        }
        return { raw: bestRaw, rev: bestRev > 0 ? bestRev : 0, sourcePanel: bestPanel };
    };

    const _syncFeatureEnabledState = () => {
        const ids = FeatureRegistry.getRegisteredIds();
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const nowEnabled = typeof FeatureRegistry.isFeatureSupposedToBeEnabled === "function" ?
                FeatureRegistry.isFeatureSupposedToBeEnabled(id) :
                !!ConfigStore.get(id, "enabled");
            const wasEnabled = FeatureRegistry.isEnabled(id);
            if (nowEnabled && !wasEnabled) {
                FeatureRegistry.enable(id, { automatic: true });
            } else if (!nowEnabled && wasEnabled) {
                FeatureRegistry.disable(id, { automatic: true });
            }
        }
    };

    const _syncRootClasses = (hudPanel, flatConfig, reconcileNative = false) => {
        if (!hudPanel) hudPanel = _findHud();
        if (!hudPanel) return;
        if (!flatConfig) {
            const globalState = _getGlobalState();
            if (globalState?.lastConfig) flatConfig = globalState.lastConfig;
            else if (ConfigAdapter) flatConfig = ConfigAdapter.exportToFlat();
        }
        if (!flatConfig) return;
        flatConfig = QOL.presentation?.preview?.effective(flatConfig) || flatConfig;
        if (QOL?.core?.hud && typeof QOL.core.hud.applyRootClasses === "function") {
            try {
                const isHideout = (QOL.isConnectedToHideout && QOL.isConnectedToHideout(hudPanel)) || false;
                if (reconcileNative && typeof QOL.core.hud.reconcileRootPresentation === "function" &&
                    QOL.core.hud.reconcileRootPresentation(hudPanel, flatConfig, isHideout)) return;
                QOL.core.hud.applyRootClasses(hudPanel, flatConfig, _nowMs(), isHideout);
            } catch (e) {
                Logger?.logWarn?.("App", `applyRootClasses failed: ${e.message || e}`);
            }
        }
    };

    const _applyConfigUpdate = (raw, rev, hudPanel, sourcePanel) => {
        _lastConfigRaw = raw;
        if (rev > _lastRevision) _lastRevision = rev;

        if (hudPanel && sourcePanel && sourcePanel !== hudPanel && typeof hudPanel.SetAttributeString === "function") {
            try {
                hudPanel.SetAttributeString(_CONFIG_ATTRIBUTE, raw);
                hudPanel.SetAttributeString(_REV_ATTRIBUTE, String(_lastRevision));
            } catch (_) {}
        }

        const flatConfig = QOL.safeParseConfig(raw) || QOL.buildDefaultConfig();
        if (flatConfig) {
            const globalState = _getGlobalState();
            if (globalState) globalState.lastConfig = flatConfig;
            if (ConfigAdapter) {
                try {
                    ConfigAdapter.loadFromFlat(flatConfig, _enableKeyMap);
                    _syncFeatureEnabledState();
                } catch (e) {
                    Logger?.logWarn?.("App", `config adapter failed: ${e.message || e}`);
                }
            }
            _syncRootClasses(hudPanel, flatConfig);
        }
    };

    const _buildDiagSnapshot = (forceToken) => {
        const registered = FeatureRegistry.getRegisteredIds().sort();
        const enabled = FeatureRegistry.getEnabledIds().sort();
        const errors = FeatureRegistry.getErrorCounts();
        const disabledList = [];
        for (const id of registered) {
            if (!enabled.includes(id) && FeatureRegistry.isFeatureSupposedToBeEnabled(id)) {
                disabledList.push(id);
            }
        }
        return {
            features: registered,
            enabled,
            errors,
            disabled: disabledList,
            logs: (typeof __qolLogBuf !== "undefined" && __qolLogBuf) ? __qolLogBuf.slice() : [],
            diagToken: forceToken || ""
        };
    };

    const _writeDiagSnapshot = (hudPanel, forceToken) => {
        if (!hudPanel || typeof hudPanel.SetAttributeString !== "function") return;
        try {
            hudPanel.SetAttributeString("QOL_Diag", JSON.stringify(_buildDiagSnapshot(forceToken)));
        } catch (e) {
            Logger?.logWarn?.("App", `writeDiagSnapshot failed: ${e.message || e}`);
        }
    };

    const _syncPreview = (hud, allowRetry = true) => {
        const preview = QOL.presentation?.preview;
        if (!preview) return;
        const canonical = _getGlobalState()?.lastConfig || QOL.buildDefaultConfig();
        let rejected = false;
        const layer = preview.consume(hud, canonical, false);
        if (layer.changed) {
            try {
                ConfigAdapter?.loadFromFlat(layer.config, _enableKeyMap);
                _syncFeatureEnabledState();
                _syncRootClasses(hud, layer.config);
                rejected = !preview.commit(layer);
            } catch (error) {
                rejected = true;
                Logger?.logWarn?.("App", `preview delivery failed: ${error.message || error}`);
            }
        }
        if (rejected) {
            preview.reject(layer);
            if (allowRetry && _previewRetryTimer === null) {
                const generation = _sessionGeneration;
                _previewRetryTimer = $.Schedule(0.05, () => {
                    if (!_booted || generation !== _sessionGeneration) return;
                    _previewRetryTimer = null;
                    if (!_refreshHudOwner() && PanelHelpers.isPanelAlive(hud)) _syncPreview(hud, false);
                });
            }
        }
        const waitMs = preview.expiry(hud) - Date.now();
        if (_previewExpiryTimer !== null || !_booted || !(waitMs > 0)) return;
        const generation = _sessionGeneration;
        _previewExpiryTimer = $.Schedule((waitMs + 1) / 1000, () => {
            if (!_booted || generation !== _sessionGeneration) return;
            _previewExpiryTimer = null;
            if (!_refreshHudOwner() && PanelHelpers.isPanelAlive(hud)) _syncPreview(hud);
        });
    };

    const _syncPublishedConfig = (hud) => {
        const best = _readBestConfig(hud);
        const { raw, rev } = best;
        if (raw && (rev > _lastRevision || raw !== _lastConfigRaw)) {
            PanelHelpers.withHudReads(hud, () => _applyConfigUpdate(raw, rev, hud, best.sourcePanel));
        }
        _syncPreview(hud);
    };

    const _startPresentationRefresh = (hud) => {
        const generation = _sessionGeneration;
        const refresh = () => {
            if (!_booted || generation !== _sessionGeneration) return;
            _presentationTimer = null;
            if (_refreshHudOwner()) return;
            if (!PanelHelpers.isPanelAlive(hud)) { shutdown(); return; }
            // Keep a slow 5s watchdog for HUD lifetime / late-mounted reload circle;
            // all real config and state transitions are driven by engine events.
            const cfg = ConfigStore ? ConfigStore.view() : null;
            if (cfg && Number(cfg.ENABLE_HIDE_RELOAD_CIRCLE) === 1) {
                QOL.core.hud?.updateReloadCircleExceptionState?.(hud, cfg);
            }
            if (_booted && generation === _sessionGeneration) _presentationTimer = $.Schedule(5, refresh);
        };
        _presentationTimer = $.Schedule(5, refresh);
    };

    const _receiveBridgeMessage = (message) => {
        if (message !== "QOLLOCK:HUD:config" && message !== "QOLLOCK:HUD:preview" &&
            message !== "QOLLOCK:HUD:diagnostic") return;
        _pendingBridgeMessages.add(message);
        if (_bridgeTimer !== null) return;
        const generation = _sessionGeneration;
        _bridgeTimer = $.Schedule(0, () => {
            if (!_booted || generation !== _sessionGeneration) return;
            _bridgeTimer = null;
            const pending = new Set(_pendingBridgeMessages);
            _pendingBridgeMessages.clear();
            const rebound = _refreshHudOwner();
            const hud = _hudPanel;
            if (!PanelHelpers.isPanelAlive(hud)) return;
            if (!rebound) {
                if (pending.has("QOLLOCK:HUD:config")) _syncPublishedConfig(hud);
                else if (pending.has("QOLLOCK:HUD:preview")) _syncPreview(hud);
            }
            if (pending.has("QOLLOCK:HUD:diagnostic")) {
                _writeDiagSnapshot(hud, QOL.bridge.readAttr(hud, "QOL_DiagRequest", ""));
            }
        });
    };

    const _unregisterEngineEvents = () => {
        _engineEventGeneration++;
        _engineEventsRegistered = false;
        const handles = _engineEventHandles.splice(0, _engineEventHandles.length);
        if (typeof $.UnregisterForUnhandledEvent === "function") {
            for (const { eventName, handle } of handles) {
                if (handle !== null && handle !== undefined) {
                    try { $.UnregisterForUnhandledEvent(eventName, handle); } catch (_) {}
                }
            }
        }
    };

    const _registerEngineEvents = () => {
        if (_engineEventsRegistered || typeof $.RegisterForUnhandledEvent !== "function") return;
        _engineEventsRegistered = true;
        const generation = ++_engineEventGeneration;
        const wrap = (fn) => (...args) => {
            if (!_booted || generation !== _engineEventGeneration) return;
            fn(...args);
        };
        const track = (eventName, handle) => { _engineEventHandles.push({ eventName, handle }); };

        const _scheduleHideoutSettle = () => {
            for (const t of _hideoutSettleTimers) { try { $.CancelScheduled(t); } catch (_) {} }
            _hideoutSettleTimers = [];
            const sessionGen = _sessionGeneration;
            for (const delaySec of [1.0, 2.0]) {
                const h = $.Schedule(delaySec, () => {
                    if (!_booted || sessionGen !== _sessionGeneration) return;
                    _hideoutSettleTimers = _hideoutSettleTimers.filter(x => x !== h);
                    const hud = _hudPanel;
                    if (!PanelHelpers.isPanelAlive(hud)) return;
                    const wasInHideout = Boolean(QOL.core.hud?.isInHideout?.(hud));
                    QOL.core.hud?.invalidateHideoutCache?.();
                    const nowInHideout = Boolean(QOL.core.hud?.isInHideout?.(hud));
                    _syncRootClasses(hud);
                    if (nowInHideout !== wasInHideout) {
                        try { QOL.core.EventBus?.emit("engine:hideout_connection_changed"); } catch (_) {}
                        _emitGameStateChanged();
                    }
                });
                _hideoutSettleTimers.push(h);
            }
        };

        try { track("ClientUI_FireOutput", $.RegisterForUnhandledEvent("ClientUI_FireOutput", wrap(_receiveBridgeMessage))); } catch (_) {}
        try {
            track("CitadelGameStateChanged", $.RegisterForUnhandledEvent("CitadelGameStateChanged", wrap(() => {
                if (_refreshHudOwner()) return;
                const hud = _hudPanel;
                if (!PanelHelpers.isPanelAlive(hud)) { shutdown(); return; }
                try { QOL.panelCache?.clear?.(); } catch (_) {}
                QOL.core.hud?.invalidateHideoutCache?.();
                PanelHelpers.withHudReads(hud, () => {
                    _syncPublishedConfig(hud);
                    _syncRootClasses(hud);
                    _emitGameStateChanged();
                });
                _scheduleHideoutSettle();
            })));
        } catch (_) {}
        try {
            track("CitadelActiveHideoutConnectionChanged", $.RegisterForUnhandledEvent("CitadelActiveHideoutConnectionChanged", wrap(() => {
                if (_refreshHudOwner()) return;
                const hud = _hudPanel;
                if (!PanelHelpers.isPanelAlive(hud)) return;
                QOL.core.hud?.invalidateHideoutCache?.();
                try { QOL.core.EventBus?.emit("engine:hideout_connection_changed"); } catch (_) {}
                _syncRootClasses(hud);
                _scheduleHideoutSettle();
            })));
        } catch (_) {}
        try { track("CitadelOpenUpgradeShop", $.RegisterForUnhandledEvent("CitadelOpenUpgradeShop", wrap(() => { try { QOL.core.EventBus?.emit("engine:shop_opened"); } catch (_) {} }))); } catch (_) {}
        try { track("CitadelExitUpgradeShop", $.RegisterForUnhandledEvent("CitadelExitUpgradeShop", wrap(() => { try { QOL.core.EventBus?.emit("engine:shop_closed"); } catch (_) {} }))); } catch (_) {}
        try { track("CitadelScoreboardToggle", $.RegisterForUnhandledEvent("CitadelScoreboardToggle", wrap(() => { try { QOL.core.EventBus?.emit("engine:scoreboard_toggle"); } catch (_) {} }))); } catch (_) {}
        try {
            track("GlobalClassChanged", $.RegisterForUnhandledEvent("GlobalClassChanged", wrap((className, active) => {
                if (className === "gDetailView") {
                    try { QOL.core.EventBus?.emit("engine:detail_view_changed"); } catch (_) {}
                } else if (className === "gInCombat") {
                    try { QOL.core.EventBus?.emit("engine:combat_changed"); } catch (_) {}
                } else if (className === "gStreetBrawl") {
                    try { QOL.core.EventBus?.emit("engine:street_brawl_changed"); } catch (_) {}
                } else if (className === "gShopOpen") {
                    const open = typeof active === "boolean" ? active : Boolean(PanelHelpers.isPanelAlive(_hudPanel) && _hudPanel.BHasClass("gShopOpen"));
                    try { QOL.core.EventBus?.emit(open ? "engine:shop_opened" : "engine:shop_closed"); } catch (_) {}
                }
            })));
        } catch (_) {}
        try {
            track("CitadelToggleEscapeMenu", $.RegisterForUnhandledEvent("CitadelToggleEscapeMenu", wrap(() => {
                _refreshHudOwner();
                try { QOL.core.EventBus?.emit("engine:escape_menu_toggled"); } catch (_) {}
                if (PanelHelpers.isPanelAlive(_hudPanel)) _syncPublishedConfig(_hudPanel);
            })));
        } catch (_) {}
    };

    const _stopSessionTimers = () => {
        _sessionGeneration++;
        const timers = [_presentationTimer, _previewExpiryTimer, _previewRetryTimer, _bridgeTimer, ..._hideoutSettleTimers];
        _presentationTimer = _previewExpiryTimer = _previewRetryTimer = _bridgeTimer = null;
        _hideoutSettleTimers = [];
        _pendingBridgeMessages.clear();
        for (const timer of timers) {
            if (timer === null) continue;
            try { $.CancelScheduled(timer); } catch (_) {}
        }
    };

    const _emitGameStateChanged = () => {
        try { QOL.core.EventBus?.emit("engine:game_state_changed"); } catch (_) {}
    };

    const _refreshHudOwner = () => {
        const next = _findHud();
        const previous = _hudPanel;
        // A layout's temporary fallback root isn't a confirmed replacement Hud.
        if (next === previous || !PanelHelpers.isPanelAlive(next) || (next.id !== "Hud" && next.paneltype !== "CitadelHud")) return false;

        const pending = [..._pendingBridgeMessages];
        _stopSessionTimers();
        _hudPanel = next;
        _clearSearchPanels();
        QOL.panelCache?.clear();
        QOL.core.hud?.invalidateHideoutCache?.();

        const preview = QOL.presentation?.preview;
        const canonical = _getGlobalState()?.lastConfig || QOL.buildDefaultConfig();
        if (preview) {
            const hadDraft = preview.effective(canonical) !== canonical;
            preview.reset(previous);
            if (hadDraft) {
                ConfigAdapter?.loadFromFlat(canonical, _enableKeyMap);
                _syncFeatureEnabledState();
            }
        }

        // Read the new mailbox; never save a snapshot into the retired Hud.
        _syncPublishedConfig(next);
        _syncRootClasses(next);
        _emitGameStateChanged();
        _startPresentationRefresh(next);
        for (const message of pending) _receiveBridgeMessage(message);
        return true;
    };

    const boot = () => {
        if (_booted) {
            if (_refreshHudOwner() || PanelHelpers.isPanelAlive(_hudPanel)) return true;
            shutdown();
        }

        $.Msg(`[QOLLock] App: booting QOLLock v${QOL.VERSION || "?.?.?"}`);
        const hud = _findHud();
        if (!hud) {
            _unregisterEngineEvents();
            $.Msg("[QOLLock] App: Hud panel not found — cannot boot.");
            return false;
        }

        _hudPanel = hud;
        _registerEngineEvents();
        _enableKeyMap = _buildEnableKeyMap();

        const best = _readBestConfig(hud);
        _lastRevision = best.rev;
        _lastConfigRaw = best.raw;
        let flatConfig = null;
        if (best.raw && typeof QOL.safeParseConfig === "function") {
            flatConfig = QOL.safeParseConfig(best.raw);
            if (flatConfig && ConfigAdapter) ConfigAdapter.loadFromFlat(flatConfig, _enableKeyMap);
        }

        const globalState = _getGlobalState();
        if (globalState) {
            globalState.lastConfig = (flatConfig && Object.keys(flatConfig).length > 0) ?
                flatConfig :
                (ConfigAdapter ? ConfigAdapter.exportToFlat() : {});
        }

        PanelHelpers.withHudReads(hud, () => {
            FeatureRegistry.boot(ConfigStore.exportAll());
            _syncRootClasses(hud, flatConfig);
        });
        _writeDiagSnapshot(hud, "");
        _booted = true;
        _startPresentationRefresh(hud);

        const ids = FeatureRegistry.getRegisteredIds();
        const enabledCount = ids.filter(id => FeatureRegistry.isEnabled(id)).length;
        $.Msg(`[QOLLock] Boot health: ${ids.length} registered, ${enabledCount} enabled`);
        return true;
    };

    const shutdown = () => {
        _unregisterEngineEvents();
        if (!_booted) return;
        const hud = _hudPanel;
        _stopSessionTimers();
        _booted = false;
        if (QOL.presentation?.preview) {
            QOL.presentation.preview.reset(_hudPanel);
            ConfigAdapter?.loadFromFlat(_getGlobalState()?.lastConfig || QOL.buildDefaultConfig(), _enableKeyMap);
        }
        FeatureRegistry.shutdown();
        QOL.panelCache.clear();
        if (ConfigStore && PanelHelpers.isPanelAlive(hud) && typeof hud.SetAttributeString === "function") {
            try {
                const best = _readBestConfig(hud);
                if (best.rev <= _lastRevision && (!best.raw || best.raw === _lastConfigRaw)) {
                    const flatExport = ConfigAdapter ? ConfigAdapter.exportToFlat() : {};
                    hud.SetAttributeString(_CONFIG_ATTRIBUTE, JSON.stringify({
                        schema: QOL.schemaSemver || QOL.SCHEMA_SEMVER || "4.0.0",
                        data: flatExport
                    }));
                }
            } catch (e) {
                Logger?.logWarn?.("App", `config save failed: ${e.message || e}`);
            }
        }
        _clearSearchPanels();
        _hudPanel = null;
    };

    const appApi = {
        boot,
        shutdown,
        isBooted: () => _booted,
        getHud: () => PanelHelpers.isPanelAlive(_hudPanel) ? _hudPanel : _findHud(),
        syncRootClasses: _syncRootClasses,
        writeDiagSnapshot: _writeDiagSnapshot,
        buildDiagSnapshot: _buildDiagSnapshot
    };

    QOL.core.app = appApi;
    QOL.core.App = appApi;
    QOL.core.App.boot();
})();
