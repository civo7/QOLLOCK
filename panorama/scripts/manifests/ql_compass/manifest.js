// manifests/ql_compass/manifest.js
// =============================================================================
// QOLLOCK — Compass, Speed Readout & Minimap Rotation
// =============================================================================
// OWNS:        Heading compass HUD overlay, numeric degree readout, ticks ring,
//              speed readout, and local-player-aligned minimap rotation.
// DOES NOT OWN: Minimap base styling / zoom / crate overlay (ql_minimap_runtime)
// DEPENDS ON:  QOL.core.FeatureRegistry, QOL.core.Scheduler, QOL.core.panel, QOL.core.hud
// CONFIG KEYS: ENABLE_COMPASS, ENABLE_COMPASS_SPEED, COMPASS_SCALE,
//              COMPASS_STRETCH_X, COMPASS_STRETCH_Y, COMPASS_X_OFFSET,
//              COMPASS_Y_OFFSET, COMPASS_SPEED_X_OFFSET, COMPASS_SPEED_Y_OFFSET,
//              MINIMAP_ROTATE_WITH_PLAYER, MINIMAP_FLIP
// PATTERN:     Adaptive Polling (20Hz active / 2Hz idle). Self-scheduling via Scheduler.
// =============================================================================

(() => {
    "use strict";

    const FR = QOL.core && QOL.core.FeatureRegistry;
    if (!FR) {
        $.Msg("[QOLLock] ql_compass: FeatureRegistry not found — aborting");
        return;
    }

    const FEATURE_ID = "ql_compass";

    // Timing & sampling constants
    // rate-exempt: 20Hz (0.05s) required for smooth heading compass rotation
    const COMPASS_INTERVAL_SEC = 0.05;
    const COMPASS_INTERVAL_STEADY_SEC = 0.10;
    const COMPASS_INTERVAL_IDLE_SEC = 0.50;
    const SIMULATED_CLOCK = typeof __hostNowMs !== "undefined";
    const COMPASS_OWNER_CHECK_MS = 500;
    const COMPASS_OVERLAY_SWEEP_MS = SIMULATED_CLOCK ? COMPASS_OWNER_CHECK_MS : 2000;
    const COMPASS_GAMEPLAY_CHECK_MS = 3000;
    const MINIMAP_OWNER_CHECK_MS = 2000;
    const COMPASS_TICK_STEP_DEG = 22.5;
    const COMPASS_TICK_SPACING_PX = 12.5;
    const COMPASS_VISIBLE_TICKS = 17;
    const COMPASS_TICK_PERIOD = 4;
    const COMPASS_TICK_CENTER = Math.floor(COMPASS_VISIBLE_TICKS / 2);
    // Each phase sees a different 17-tick window over one repeating strip.
    const COMPASS_TICK_ENTRIES = Array.from({ length: COMPASS_VISIBLE_TICKS + COMPASS_TICK_PERIOD - 1 }, (_, index) => {
        const offset = index - COMPASS_TICK_CENTER;
        const major = offset % 2 === 0, cardinal = offset % COMPASS_TICK_PERIOD === 0;
        return { id: "QOLCompassTick" + index, offset, major, cardinal, height: cardinal ? 34 : major ? 24 : 16, width: cardinal ? 3 : 2 };
    });
    const COMPASS_SPEED_SCALE = 2.12;
    const COMPASS_SPEED_QUANT = 2;
    const COMPASS_SPEED_SAMPLE_MS = 100;
    const COMPASS_SPEED_WINDOW_MS = 260;
    const COMPASS_SPEED_MIN_SPAN_MS = 90;
    const COMPASS_SPEED_EMA_TAU_SEC = 0.11;
    const COMPASS_SPEED_DEADBAND_FRAC = 0.07;

    // Minimap rotation constants
    const MINIMAP_ROTATE_NORTH_OFFSET_DEG = 90.0;
    const MINIMAP_ROTATE_DEADZONE_BASE_DEG = 0.45;
    const MINIMAP_ROTATE_DEADZONE_MOVING_DEG = 0.18;
    const MINIMAP_ROTATE_TAU_FAST_SEC = 0.06;
    const MINIMAP_ROTATE_TAU_SLOW_SEC = 0.13;
    const MINIMAP_ROTATE_FAST_DELTA_DEG = 22.0;
    const MINIMAP_ROTATE_MAX_SPEED_DEG_PER_SEC = 540.0;
    const MINIMAP_ROTATE_HEADING_HOLD_MS = 180;
    const MINIMAP_ROTATE_PREDICT_SEC = 0.045;
    const MINIMAP_ROTATE_PREDICT_MAX_DEG = 14.0;
    const MINIMAP_ROTATE_VEL_FILTER_ALPHA = 0.35;
    const MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_MS = 250;
    const MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_FAST_MS = 90;
    const MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_MAX_MS = 1000;
    const MINIMAP_LOCAL_PLAYER_RECHECK_MS = 2000;

    // Regex for parsing transforms
    const _RE_ROTATE3D = /rotate3d\s*\(\s*([+\-]?\d*\.?\d+)\s*,\s*([+\-]?\d*\.?\d+)\s*,\s*([+\-]?\d*\.?\d+)\s*,\s*([+\-]?\d*\.?\d+)\s*deg\s*\)/i;
    const _RE_ROTATE2D = /rotate(?:z|y)?\s*\(\s*([+\-]?\d*\.?\d+)\s*deg\s*\)/i;
    const _RE_ROTATE_LEGACY = /rotate3d\s*\(\s*[^,]+,\s*([+\-]?\d+(?:\.\d+)?)\s*deg\s*,/i;
    const _RE_DEG_GENERIC = /([+\-]?\d+(?:\.\d+)?)\s*deg/i;
    const _RE_POSITION_XY = /([+\-]?\d+(?:\.\d+)?)%\s*(?:,|\s+)\s*([+\-]?\d+(?:\.\d+)?)%/i;

    const _nowMs = QOL.utils.PerfNowMs;

    const _isAlive = QOL.utils.IsPanelValid;

    const _norm360 = QOL.utils.NormalizeDegrees360;

    function _norm180(deg) {
        let out = _norm360(deg);
        if (out > 180) out -= 360;
        return out;
    }

    function _shortestDelta(fromDeg, toDeg) {
        let delta = _norm180(toDeg) - _norm180(fromDeg);
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        return delta;
    }

    function _parseRotateTransformDegrees(transformText) {
        if (!transformText || transformText.length === 0) return null;
        const text = String(transformText);

        const m3d = _RE_ROTATE3D.exec(text);
        if (m3d && m3d.length >= 5) {
            const a3d = parseFloat(m3d[4]);
            if (isFinite(a3d)) return a3d;
        }
        const m2d = _RE_ROTATE2D.exec(text);
        if (m2d && m2d.length >= 2) {
            const a2d = parseFloat(m2d[1]);
            if (isFinite(a2d)) return a2d;
        }
        const mLeg = _RE_ROTATE_LEGACY.exec(text);
        if (mLeg && mLeg.length >= 2) {
            const aLeg = parseFloat(mLeg[1]);
            if (isFinite(aLeg)) return aLeg;
        }
        const mGen = _RE_DEG_GENERIC.exec(text);
        if (mGen && mGen.length >= 2) {
            const aGen = parseFloat(mGen[1]);
            if (isFinite(aGen)) return aGen;
        }
        return null;
    }

    function _parsePlainRotateDegrees(rotateText) {
        if (!rotateText || rotateText.length === 0) return null;
        const match = _RE_DEG_GENERIC.exec(String(rotateText));
        if (!match || match.length < 2) return null;
        const val = parseFloat(match[1]);
        return isFinite(val) ? val : null;
    }

    function _readHeadingFromProp(panel, hint, mode) {
        try {
            const raw = mode === 1 ? panel.style?.preTransformRotate2d :
                mode === 2 ? panel.style?.transform : panel.GetAttributeString?.("style", "");
            if (raw === hint.raw[mode]) return hint.degrees[mode] ?? null;
            const degrees = typeof raw !== "string" || !raw ? null :
                mode === 1 ? _parsePlainRotateDegrees(raw) : _parseRotateTransformDegrees(raw);
            hint.raw[mode] = raw;
            return hint.degrees[mode] = degrees === null ? null : _norm360(degrees);
        } catch (_) { return null; }
    }

    function _readPanelHeadingDegrees(panel, hint) {
        if (!_isAlive(panel)) return null;
        if (hint.mode) {
            const fast = _readHeadingFromProp(panel, hint, hint.mode);
            if (fast !== null) return fast;
        }
        for (let mode = 1; mode <= 3; mode++) {
            if (hint.mode === mode) continue;
            const value = _readHeadingFromProp(panel, hint, mode);
            if (value !== null) {
                hint.mode = mode;
                return value;
            }
        }
        hint.mode = 0;
        return null;
    }

    function _parsePositionXYPercent(positionText) {
        const match = _RE_POSITION_XY.exec(String(positionText || ""));
        if (!match) return null;
        const x = Number(match[1]), y = Number(match[2]);
        return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    }

    function _setStyleIfChanged(panel, prop, val) {
        if (!_isAlive(panel) || !panel.style) return;
        try {
            if (panel.style[prop] !== val) panel.style[prop] = val;
        } catch (e) {}
    }

    FR.register({
        id: FEATURE_ID,
        enableKeys: ["ENABLE_COMPASS", "ENABLE_COMPASS_SPEED", "MINIMAP_ROTATE_WITH_PLAYER", "MINIMAP_FLIP"],
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_compass"),
            { key: "ENABLE_COMPASS", type: "toggle" },
            { key: "ENABLE_SIMPLIFY_COMPASS", type: "toggle", label: "Minimalist", description: "Simplifies the Compass overlay to its bare elements." },
            { key: "ENABLE_COMPASS_SPEED", type: "toggle" },
            { key: "COMPASS_SCALE", type: "slider" },
            { key: "COMPASS_STRETCH_X", type: "slider" },
            { key: "COMPASS_STRETCH_Y", type: "slider" },
            { key: "COMPASS_X_OFFSET", type: "slider" },
            { key: "COMPASS_Y_OFFSET", type: "slider" },
            { key: "COMPASS_SPEED_X_OFFSET", type: "slider" },
            { key: "COMPASS_SPEED_Y_OFFSET", type: "slider" },
            { key: "MINIMAP_FLIP", type: "toggle", label: "Flip", description: "Rotates the static minimap 180 degrees." },
            { key: "MINIMAP_ROTATE_WITH_PLAYER", type: "toggle", label: "Spinny Mode", description: "Makes the minimap rotate with player view, this is just for fun." }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            let hudCore = null, gameplay = null, nextGameplayCheck = 0, nextOverlayCheck = 0;
            const layoutStyles = new Map();
            let appliedLayout = null;
            const rotationStyles = P.createNativeStyleOwner();
            let publishedRotationPanel = null, publishedRotationDegrees = null;
            function publishRotation(panel, degrees) {
                if (panel === publishedRotationPanel && degrees === publishedRotationDegrees) return;
                publishedRotationPanel = panel; publishedRotationDegrees = degrees;
                ctx.events.emit("minimap_rotation_changed", { panel, degrees });
            }
            const overlays = P.createOwnedTree();
            let active = false, model = null, rootOwner = null, overlayParent = null;
            let minimapScope = null, minimapNativeParent = null, _minimapContainer = null, nextMinimapCheck = 0;
            let _loop = null;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const number = key => QOL.settings.readNumber(key, cfg[key]);
                const scale = number("COMPASS_SCALE"), stretchX = number("COMPASS_STRETCH_X"), stretchY = number("COMPASS_STRETCH_Y");
                const x = number("COMPASS_X_OFFSET"), y = number("COMPASS_Y_OFFSET");
                const next = { compass: Number(cfg.ENABLE_COMPASS) === 1, speed: Number(cfg.ENABLE_COMPASS_SPEED) === 1,
                    spin: Number(cfg.MINIMAP_ROTATE_WITH_PLAYER) === 1, flip: Number(cfg.MINIMAP_FLIP) === 1,
                    scale, x, y, speedX: number("COMPASS_SPEED_X_OFFSET"), speedY: number("COMPASS_SPEED_Y_OFFSET"),
                    appliedY: 240 - y, width: Math.round(200 * stretchX / 100), height: Math.round(50 * stretchY / 100) };
                if (next.compass) {
                    const spacing = COMPASS_TICK_SPACING_PX * (stretchX / 100);
                    next.tickLayout = { spacing, styles: COMPASS_TICK_ENTRIES.map(({ offset, height, width }) => ({
                        height: Math.max(4, Math.round(height * (stretchY / 100))) + "px",
                        x: (next.width * 0.5 - width * 0.5 + offset * spacing).toFixed(4) + "px"
                    })) };
                }
                const speedBaseX = next.compass ? next.x : 0;
                const speedBaseY = next.compass ? next.appliedY + next.height + 14 : 120;
                next.layout = {
                    root: { visibility: "collapse", marginTop: "120px", x: Math.round(next.x) + "px", y: Math.round(next.appliedY - 120) + "px",
                        preTransformScale2d: "1.00, 1.00", uiScale: next.scale + "%", width: next.width + "px", height: "fit-children", overflow: "noclip" },
                    box: { width: next.width + "px", height: next.height + "px", visibility: "collapse" },
                    readout: { width: "100%", height: "40px", flowChildren: "none" },
                    degree: { width: next.speed ? "50%" : "100%", textAlign: next.speed ? "left" : "center",
                        horizontalAlign: "left", verticalAlign: "center", visibility: "collapse" },
                    speedLabel: { width: next.compass ? "50%" : "100%", textAlign: next.compass ? "right" : "center",
                        horizontalAlign: next.compass ? "right" : "center", verticalAlign: "center" },
                    speedRoot: { visibility: "collapse", width: (next.compass ? next.width : 200) + "px",
                        x: Math.round(speedBaseX + next.speedX) + "px", y: Math.round(speedBaseY - 120 - next.speedY) + "px" }
                };
                return next;
            }

            function sync(panel, styles) {
                if (!_isAlive(panel)) return false;
                const result = P.syncStyles(panel, styles, layoutStyles.get(panel));
                layoutStyles.set(panel, result.sig);
                return result.sig !== null;
            }

            const headingImageResolver = QOL.panelCache.createIdResolver("MainImage", {
                ownerPath: [], retryMs: MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_FAST_MS, refreshMs: COMPASS_OWNER_CHECK_MS
            });
            let _minimapLocalMainImage = null, usingCone = false;
            let _flipClassApplied = null;
            const _imageHeadingHint = { mode: 0, raw: [], degrees: [] };
            const _playerHeadingHint = { mode: 0, raw: [], degrees: [] };
            let _lastAppliedRotateTarget = null, _lastAppliedRotateDeg = null;
            let _lastShiftContainer = null, _lastShiftText = null;
            let _steadyHeadingTicks = 0, _lastSeenHeadingDeg = null, _lastLoopRate = 0;
            let nextVisCheckMs = 0, cachedHideCompass = false, cachedHideSpeed = false;
            let nextHideoutCheckMs = 0, cachedInHideout = false;

            function resetSpeed() {
                _nextSpeedSampleMs = 0;
                _lastPosTimeMs = 0;
                _speedSmoothed = null;
                _speedSamples.length = 0;
                _lastSpeedValueText = "--";
            }

            function resetMotion() {
                resetSpeed();
                _minimapRotateSmoothedDeg = null;
                _minimapRotateLastUpdateMs = 0;
                _minimapRotateLastValidHeadingDeg = null;
                _minimapRotateLastValidHeadingMs = 0;
                _minimapRotateLastHeadingDeg = null;
                _minimapRotateLastHeadingMs = 0;
                _minimapRotateHeadingVelDegPerSec = 0;
            }

            function resetPlayerBinding() {
                _minimapLocalPlayerPanel = _minimapLocalMainImage = null;
                usingCone = false;
                _imageHeadingHint.mode = 0;
                _playerHeadingHint.mode = 0;
                headingImageResolver.reset();
                headingSample = playerSample = undefined;
                _localPlayerPanelNextScanMs = 0;
                _localPlayerPanelScanBackoffMs = 0;
                resetMotion();
            }

            function discoverGameplay(hud, nowMs, force) {
                if (!force && nowMs < nextGameplayCheck && _isAlive(gameplay) && gameplay.id === "gameplay_hud" &&
                    gameplay.GetParent() === hudCore && _isAlive(hudCore) &&
                    hudCore.GetParent() === hud && hudCore.BHasClass("HudCore")) return;
                hudCore = P.findChildByClass(hud, "HudCore");
                gameplay = P.findChild(hudCore, "gameplay_hud");
                nextGameplayCheck = nowMs + COMPASS_GAMEPLAY_CHECK_MS;
            }

            function discoverMinimap(hud, nowMs, force) {
                if (!force && nowMs < nextMinimapCheck && _isAlive(minimapScope) &&
                    minimapScope.GetParent() === minimapNativeParent) return;
                const mp = QOL.core.hud.getMinimapPanels(hud, force);
                const container = mp.container;
                const renderer = mp.minimap;
                if (minimapScope !== renderer) {
                    rotationStyles.retain(renderer ? [renderer] : []);
                    _lastAppliedRotateTarget = null;
                    _lastAppliedRotateDeg = null;
                    P.setClass(minimapScope, "qol_minimap_flip_active", false);
                    resetPlayerBinding();
                }
                if (_minimapContainer !== container || !_isAlive(renderer)) P.setClass(_minimapContainer, "qol_minimap_flip_active", false);
                if (minimapScope !== renderer || _minimapContainer !== container) _flipClassApplied = null;
                minimapScope = renderer;
                minimapNativeParent = mp.nativeContainer;
                _minimapContainer = container;
                nextMinimapCheck = nowMs + MINIMAP_OWNER_CHECK_MS;
            }

            let _inHideout = false;
            let _overlayHidden = true;
            let _overlayReady = false;

            // Cached DOM references
            let _compassRoot = null;
            let _compassBox = null;
            let _compassTicksContainer = null;
            let _compassNeedle = null;
            let _compassFadeLeft = null;
            let _compassFadeRight = null;
            let _compassReadout = null;
            let _compassDegree = null;
            let _speedRoot = null;
            let _speedLabel = null;
            let _compassTicks = [];
            let _minimapLocalPlayerPanel = null;

            // Runtime state
            let _nextSpeedSampleMs = 0;
            let _lastSpeedValueText = "--";
            let _lastPosTimeMs = 0;
            let _speedSmoothed = null;
            const _speedSamples = [];

            // Minimap rotation state
            let _minimapRotateSmoothedDeg = null;
            let _minimapRotateLastUpdateMs = 0;
            let _minimapRotateLastHeadingDeg = null;
            let _minimapRotateLastHeadingMs = 0;
            let _minimapRotateHeadingVelDegPerSec = 0;
            let _minimapRotateLastValidHeadingDeg = null;
            let _minimapRotateLastValidHeadingMs = 0;

            // Heading snapshot
            let headingSample, playerSample;

            // Scan throttling
            let _localPlayerPanelNextScanMs = 0;
            let _localPlayerPanelScanBackoffMs = 0;

            function _getHud() {
                return P.findHud($.GetContextPanel());
            }

            const _isInHideout = QOL.core.hud.isInHideout;

            function _ensureCompassOverlay(parent, nowMs) {
                if (!_isAlive(parent)) { _releaseOverlay(); return null; }
                if (overlayParent && overlayParent !== parent) _releaseOverlay();
                overlayParent = parent;
                if (_overlayReady) {
                    if (nowMs < nextOverlayCheck && _isAlive(_compassDegree) && _isAlive(_speedLabel)) return _compassRoot;
                    nextOverlayCheck = nowMs + COMPASS_OVERLAY_SWEEP_MS;
                    if (overlays.sweep()) return _compassRoot;
                    _overlayReady = false;
                    appliedLayout = null;
                }
                const ensure = (owner, type, id, previous) => {
                    const current = overlays.child(owner, type, id);
                    if (current !== previous) {
                        layoutStyles.delete(previous);
                        _lastRenderedHeadingDeg = null;
                    }
                    return current;
                };
                _compassRoot = ensure(parent, "Panel", "QOLCompassRoot", _compassRoot);
                _compassBox = ensure(_compassRoot, "Panel", "QOLCompassBox", _compassBox);
                _compassTicksContainer = ensure(_compassBox, "Panel", "QOLCompassTicks", _compassTicksContainer);
                _compassNeedle = ensure(_compassBox, "Panel", "QOLCompassNeedle", _compassNeedle);
                _compassFadeLeft = ensure(_compassBox, "Panel", "QOLCompassFadeLeft", _compassFadeLeft);
                _compassFadeRight = ensure(_compassBox, "Panel", "QOLCompassFadeRight", _compassFadeRight);
                _compassReadout = ensure(_compassRoot, "Panel", "QOLCompassReadout", _compassReadout);
                _compassDegree = ensure(_compassReadout, "Label", "QOLCompassDegree", _compassDegree);
                _speedRoot = ensure(parent, "Panel", "QOLSpeedRoot", _speedRoot);
                _speedLabel = ensure(_speedRoot, "Label", "QOLSpeedLabel", _speedLabel);
                const ticks = overlays.children(_compassTicksContainer, "Panel", COMPASS_TICK_ENTRIES);
                let tickClassesReady = true;
                ticks.forEach((tick, index) => {
                    if (tick !== _compassTicks[index]) {
                        layoutStyles.delete(_compassTicks[index]);
                        _lastRenderedHeadingDeg = appliedTickLayout = visibleTickPhase = null;
                    }
                    if (!_isAlive(tick)) { tickClassesReady = false; return; }
                    const { major, cardinal } = COMPASS_TICK_ENTRIES[index];
                    P.setClass(tick, "QOLCompassTick", true);
                    P.setClass(tick, "Major", major);
                    P.setClass(tick, "Cardinal", cardinal);
                    tickClassesReady = tick.BHasClass("QOLCompassTick") && tick.BHasClass("Major") === major &&
                        tick.BHasClass("Cardinal") === cardinal && tickClassesReady;
                });
                _compassTicks = ticks;
                if (!tickClassesReady || ![_compassRoot, _compassBox, _compassTicksContainer, _compassNeedle, _compassFadeLeft,
                    _compassFadeRight, _compassReadout, _compassDegree, _speedRoot, _speedLabel, ...ticks].every(_isAlive)) {
                    _hideCompassOverlay(); return null;
                }
                _overlayReady = true;
                nextOverlayCheck = nowMs + COMPASS_OWNER_CHECK_MS;
                return _compassRoot;
            }

            function _releaseOverlay() {
                _overlayReady = false;
                overlayParent = null;
                nextOverlayCheck = 0;
                _hideCompassOverlay(); overlays.clear();
                _compassRoot = _compassBox = _compassTicksContainer = _compassNeedle = _compassFadeLeft = _compassFadeRight = null;
                _compassReadout = _compassDegree = _speedRoot = _speedLabel = null;
                _compassTicks = []; layoutStyles.clear(); _resetCompassRuntimeState();
            }

            function _nextScanBackoff(currentBackoff, baseCooldownMs) {
                let next = (currentBackoff > 0) ? currentBackoff * 2 : baseCooldownMs;
                return (next > MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_MAX_MS) ? MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_MAX_MS : next;
            }

            const isActiveCone = panel => panel.BHasClass("client_cone_fov") && panel.BHasClass("active");

            function _findLocalMinimapPlayerPanel(nowMs, aggressiveScan) {
                const cached = _minimapLocalPlayerPanel;
                if (nowMs < _localPlayerPanelNextScanMs) {
                    if (!cached) return null;
                    if (_isAlive(cached) && cached.GetParent() === minimapScope && cached.BHasClass("player")) {
                        if (usingCone ? isActiveCone(cached) : cached.BHasClass("localplayer")) return cached;
                    }
                }

                // Only direct renderer children qualify. An earlier cone can appear
                // while the previous one is still alive, so recheck order periodically.
                let cone = null, local = null;
                const count = _isAlive(minimapScope) ? minimapScope.GetChildCount() : 0;
                for (let index = 0; index < count; index++) {
                    const panel = minimapScope.GetChild(index);
                    if (!_isAlive(panel) || !panel.BHasClass("player")) continue;
                    if (isActiveCone(panel)) { cone = panel; break; }
                    if (!local && panel.BHasClass("localplayer")) local = panel;
                }
                const next = cone || local;
                if (cached !== next) resetPlayerBinding();
                _minimapLocalPlayerPanel = next;
                usingCone = !!cone;
                const cooldown = aggressiveScan ? MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_FAST_MS : MINIMAP_LOCAL_PLAYER_SCAN_COOLDOWN_MS;
                _localPlayerPanelScanBackoffMs = next ? 0 : _nextScanBackoff(_localPlayerPanelScanBackoffMs, cooldown);
                _localPlayerPanelNextScanMs = nowMs + (next ? MINIMAP_LOCAL_PLAYER_RECHECK_MS : _localPlayerPanelScanBackoffMs);
                return next;
            }

            function _sampleLocalPlayer(nowMs, aggressiveScan) {
                if (playerSample === undefined) playerSample = _findLocalMinimapPlayerPanel(nowMs, aggressiveScan);
                return playerSample;
            }

            function _getLocalPlayerHeadingDegrees(nowMs, aggressiveScan) {
                if (headingSample !== undefined) return headingSample;
                const player = _sampleLocalPlayer(nowMs, aggressiveScan);
                if (!player) {
                    headingSample = null;
                    return null;
                }
                const previous = _minimapLocalMainImage;
                const moved = _isAlive(previous) && (previous.GetParent() !== player || previous.id !== "MainImage");
                const image = headingImageResolver.resolve(player, moved);
                if (image !== previous) {
                    _minimapLocalMainImage = image;
                    _imageHeadingHint.mode = 0;
                    resetMotion();
                }
                headingSample = _readPanelHeadingDegrees(image, _imageHeadingHint) ?? _readPanelHeadingDegrees(player, _playerHeadingHint);
                return headingSample;
            }

            const staticFlipStyles = { preTransformRotate2d: "180.00deg" };
            function _applyStaticMinimapRotation(target, nowMs, flip) {
                if (!flip && publishedRotationPanel === target && publishedRotationDegrees === 0 && rotationStyles.isReleased()) return;
                // Add the user half-turn independently of the native team's
                // transform; CSS transform alone can lose to native code styles.
                if (!rotationStyles.apply(target, flip ? staticFlipStyles : {})) return;
                _lastAppliedRotateTarget = null;
                _lastAppliedRotateDeg = null;
                const degrees = flip ? 180 : 0;
                publishRotation(target, degrees);
                _minimapRotateSmoothedDeg = degrees;
                _minimapRotateLastUpdateMs = nowMs;
                _minimapRotateLastHeadingDeg = null;
                _minimapRotateLastHeadingMs = 0;
                _minimapRotateHeadingVelDegPerSec = 0;
                _minimapRotateLastValidHeadingDeg = null;
                _minimapRotateLastValidHeadingMs = 0;
            }

            function _setFlipClass(target, activeFlip) {
                const key = activeFlip ? "1" : "0";
                if (_flipClassApplied === key && _isAlive(target)) return;
                P.setClass(target, "qol_minimap_flip_active", activeFlip);
                P.setClass(_minimapContainer, "qol_minimap_flip_active", activeFlip);
                _flipClassApplied = key;
            }

            function _updateMinimapRotate(cfg, nowMs) {
                const target = minimapScope;
                if (!_isAlive(target)) return;
                const flip = cfg.flip;
                if (!cfg.spin) {
                    _applyStaticMinimapRotation(target, nowMs, flip);
                    _setFlipClass(target, flip);
                    return;
                }
                _setFlipClass(target, false);

                let heading360 = _getLocalPlayerHeadingDegrees(nowMs, true);
                let headingIsLive = true;
                if (heading360 === null) {
                    let heldHeading = Number(_minimapRotateLastValidHeadingDeg);
                    let heldAtMs = Number(_minimapRotateLastValidHeadingMs) || 0;
                    if (isFinite(heldHeading) && (nowMs - heldAtMs) <= MINIMAP_ROTATE_HEADING_HOLD_MS) {
                        heading360 = _norm360(heldHeading);
                        headingIsLive = false;
                    } else {
                        _minimapRotateLastUpdateMs = nowMs;
                        return;
                    }
                } else {
                    _minimapRotateLastValidHeadingDeg = heading360;
                    _minimapRotateLastValidHeadingMs = nowMs;
                }

                const flipOffset = flip ? 180 : 0;
                if (headingIsLive && heading360 === _minimapRotateLastHeadingDeg &&
                    _minimapRotateHeadingVelDegPerSec === 0 && _lastAppliedRotateTarget === target &&
                    _minimapRotateSmoothedDeg === _norm180(-(heading360 + MINIMAP_ROTATE_NORTH_OFFSET_DEG) + flipOffset)) {
                    _minimapRotateLastHeadingMs = _minimapRotateLastUpdateMs = nowMs;
                    return;
                }

                let headingVelDegPerSec = Number(_minimapRotateHeadingVelDegPerSec);
                if (!isFinite(headingVelDegPerSec)) headingVelDegPerSec = 0;
                if (headingIsLive) {
                    let prevHeading = _minimapRotateLastHeadingDeg;
                    let prevHeadingMs = Number(_minimapRotateLastHeadingMs) || 0;
                    if (isFinite(prevHeading) && prevHeadingMs > 0) {
                        let dtHeadingSec = (nowMs - prevHeadingMs) / 1000.0;
                        if (isFinite(dtHeadingSec) && dtHeadingSec > 0.001 && dtHeadingSec < 0.5) {
                            let headingDelta = _shortestDelta(prevHeading, heading360);
                            let headingVelInstant = headingDelta / dtHeadingSec;
                            if (!isFinite(headingVelDegPerSec) || Math.abs(headingVelDegPerSec) < 0.001) {
                                headingVelDegPerSec = headingVelInstant;
                            } else {
                                headingVelDegPerSec = headingVelDegPerSec + ((headingVelInstant - headingVelDegPerSec) * MINIMAP_ROTATE_VEL_FILTER_ALPHA);
                            }
                        }
                    }
                    _minimapRotateLastHeadingDeg = heading360;
                    _minimapRotateLastHeadingMs = nowMs;
                } else {
                    headingVelDegPerSec *= 0.88;
                    if (Math.abs(headingVelDegPerSec) < 0.01) headingVelDegPerSec = 0;
                }
                _minimapRotateHeadingVelDegPerSec = headingVelDegPerSec;

                let headingPrediction = headingVelDegPerSec * MINIMAP_ROTATE_PREDICT_SEC;
                if (!isFinite(headingPrediction)) headingPrediction = 0;
                if (headingPrediction > MINIMAP_ROTATE_PREDICT_MAX_DEG) headingPrediction = MINIMAP_ROTATE_PREDICT_MAX_DEG;
                if (headingPrediction < -MINIMAP_ROTATE_PREDICT_MAX_DEG) headingPrediction = -MINIMAP_ROTATE_PREDICT_MAX_DEG;
                let predictedHeading = _norm360(heading360 + headingPrediction);
                let targetDeg = _norm180(-(predictedHeading + MINIMAP_ROTATE_NORTH_OFFSET_DEG) + flipOffset);
                if (_minimapRotateSmoothedDeg === null || !isFinite(_minimapRotateSmoothedDeg)) {
                    _minimapRotateSmoothedDeg = targetDeg;
                    _minimapRotateLastUpdateMs = nowMs;
                } else {
                    let dtSec = (nowMs - _minimapRotateLastUpdateMs) / 1000.0;
                    if (!isFinite(dtSec) || dtSec <= 0) dtSec = COMPASS_INTERVAL_SEC;
                    if (dtSec > 0.25) dtSec = 0.25;
                    if (dtSec < 0.001) dtSec = 0.001;

                    let delta = _shortestDelta(_minimapRotateSmoothedDeg, targetDeg);
                    let absDelta = Math.abs(delta);
                    let absVel = Math.abs(headingVelDegPerSec);
                    let deadzoneDeg = (absVel > 120.0) ? MINIMAP_ROTATE_DEADZONE_MOVING_DEG : MINIMAP_ROTATE_DEADZONE_BASE_DEG;
                    if (absDelta <= deadzoneDeg) {
                        _minimapRotateSmoothedDeg = targetDeg;
                    } else {
                        let tauSec = (absDelta >= MINIMAP_ROTATE_FAST_DELTA_DEG || absVel > 220.0)
                            ? MINIMAP_ROTATE_TAU_FAST_SEC
                            : MINIMAP_ROTATE_TAU_SLOW_SEC;
                        let alpha = 1.0 - Math.exp(-dtSec / tauSec);
                        if (!isFinite(alpha) || alpha <= 0) alpha = 0.05;
                        if (alpha > 1.0) alpha = 1.0;

                        let step = delta * alpha;
                        let maxStep = MINIMAP_ROTATE_MAX_SPEED_DEG_PER_SEC * dtSec;
                        if (!isFinite(maxStep) || maxStep <= 0) maxStep = MINIMAP_ROTATE_MAX_SPEED_DEG_PER_SEC * COMPASS_INTERVAL_SEC;
                        if (Math.abs(step) > maxStep) step = (step > 0) ? maxStep : -maxStep;
                        if (Math.abs(step) > absDelta) step = delta;
                        _minimapRotateSmoothedDeg = _norm180(_minimapRotateSmoothedDeg + step);
                    }
                    _minimapRotateLastUpdateMs = nowMs;
                }

                let roundedDeg = Math.round(_minimapRotateSmoothedDeg * 5) / 5;
                if (_lastAppliedRotateTarget !== target || _lastAppliedRotateDeg !== roundedDeg) {
                    const degText = roundedDeg.toFixed(2) + "deg";
                    if (_lastAppliedRotateTarget === target && target.style) {
                        target.style.preTransformRotate2d = degText;
                    } else if (!rotationStyles.apply(target, { preTransformRotate2d: degText })) {
                        return;
                    }
                    _lastAppliedRotateTarget = target;
                    _lastAppliedRotateDeg = roundedDeg;
                }
                publishRotation(target, roundedDeg);
            }

            let _lastRenderedHeadingDeg = null;
            let appliedTickLayout = null;
            let visibleTickPhase = null;
            let _lastDegreeLabel = null;
            let _lastDegreeText = null;
            let _lastSpeedLabelPanel = null;
            let _lastWrittenSpeedText = null;

            function updateTickWindow(phase) {
                if (phase === visibleTickPhase) return true;
                let complete = true;
                for (let i = 0; i < _compassTicks.length; i++) {
                    const shown = phase <= i && i < phase + COMPASS_VISIBLE_TICKS;
                    if (visibleTickPhase !== null && shown === (visibleTickPhase <= i && i < visibleTickPhase + COMPASS_VISIBLE_TICKS)) continue;
                    // Opacity masks the edge independently of the stylesheet's
                    // simplified visibility rules. Geometry has its own signature.
                    const tick = _compassTicks[i];
                    if (_isAlive(tick) && tick.style) {
                        tick.style.opacity = shown ? "1.00" : "0.00";
                    } else {
                        complete = false;
                    }
                }
                visibleTickPhase = complete ? phase : null;
                return complete;
            }

            function _updateCompassTicks(heading360, layout) {
                if (_lastRenderedHeadingDeg !== null && Math.abs(_shortestDelta(_lastRenderedHeadingDeg, heading360)) < 0.15 &&
                    appliedTickLayout === layout) return;
                if (appliedTickLayout !== layout) {
                    let complete = true;
                    for (let i = 0; i < _compassTicks.length; i++) {
                        complete = sync(_compassTicks[i], layout.styles[i]) && complete;
                    }
                    if (complete) appliedTickLayout = layout;
                }
                const unit = heading360 / COMPASS_TICK_STEP_DEG;
                const phase = Math.floor(unit) % COMPASS_TICK_PERIOD;
                const windowReady = updateTickWindow(phase);
                const shift = -(unit % COMPASS_TICK_PERIOD) * layout.spacing;
                const shiftText = shift.toFixed(1);
                let shifted = true;
                if (_lastShiftContainer !== _compassTicksContainer || _lastShiftText !== shiftText) {
                    if (_isAlive(_compassTicksContainer) && _compassTicksContainer.style) {
                        _compassTicksContainer.style.transform = "translateX(" + shiftText + "px)";
                        _lastShiftContainer = _compassTicksContainer;
                        _lastShiftText = shiftText;
                    } else {
                        shifted = false;
                    }
                }
                _lastRenderedHeadingDeg = appliedTickLayout === layout && windowReady && shifted ? heading360 : null;
            }

            function _resetCompassRuntimeState() {
                resetSpeed();
                _lastRenderedHeadingDeg = appliedTickLayout = visibleTickPhase = null;
                _lastDegreeLabel = _lastDegreeText = _lastSpeedLabelPanel = _lastWrittenSpeedText = null;
                _lastShiftContainer = _lastShiftText = null;
            }

            function _hideCompassOverlay() {
                if (_isAlive(_compassRoot)) _setStyleIfChanged(_compassRoot, "visibility", "collapse");
                if (_isAlive(_speedRoot)) _setStyleIfChanged(_speedRoot, "visibility", "collapse");
                if (!_overlayHidden) { _resetCompassRuntimeState(); layoutStyles.clear(); }
                appliedLayout = null;
                _overlayHidden = true;
            }

            function _releaseMinimapRuntime() {
                // Cleanup must not discover panels: on match exit the minimap
                // can be absent while the HUD root remains alive.
                rotationStyles.clear();
                publishedRotationPanel = publishedRotationDegrees = null;
                _lastAppliedRotateTarget = _lastAppliedRotateDeg = null;
                _flipClassApplied = null;
                [minimapScope, _minimapContainer].forEach(function(panel) {
                    if (_isAlive(panel) && panel.BHasClass("qol_minimap_flip_active")) {
                        panel.SetHasClass("qol_minimap_flip_active", false);
                    }
                });
                minimapScope = minimapNativeParent = _minimapContainer = null;
                hudCore = gameplay = null;
                nextGameplayCheck = nextMinimapCheck = 0;
                resetPlayerBinding();
            }

            function renderLayout(model, hud, nowMs, force) {
                if (force || nowMs >= nextVisCheckMs || appliedLayout !== model.layout) {
                    const config = QOL.presentation.visibilityConfig(ctx);
                    cachedHideCompass = model.compass && QOL.presentation.shouldHide("compass", config, hud);
                    cachedHideSpeed = model.speed && QOL.presentation.shouldHide("speed", config, hud);
                    nextVisCheckMs = nowMs + 250;
                }
                const visible = model.compass && !cachedHideCompass ? "visible" : "collapse";
                const speedVisibility = model.speed && !cachedHideSpeed ? "visible" : "collapse";
                const layout = model.layout;
                if (appliedLayout === layout && layout.root.visibility === visible && layout.speedRoot.visibility === speedVisibility) return;
                layout.root.visibility = layout.box.visibility = layout.degree.visibility = visible;
                layout.speedRoot.visibility = speedVisibility;
                let complete = sync(_compassRoot, layout.root);
                complete = sync(_compassBox, layout.box) && complete;
                complete = sync(_compassReadout, layout.readout) && complete;
                complete = sync(_compassDegree, layout.degree) && complete;
                complete = sync(_speedLabel, layout.speedLabel) && complete;
                complete = sync(_speedRoot, layout.speedRoot) && complete;
                appliedLayout = complete ? layout : null;
            }

            function _updateCompass(hud, gameplay, cfg, nowMs, force) {
                const showCompass = cfg.compass, showSpeed = cfg.speed;
                if (!showCompass && !showSpeed) { _hideCompassOverlay(); return; }
                const root = _ensureCompassOverlay(gameplay, nowMs);
                if (!root) return;
                _overlayHidden = false;
                renderLayout(cfg, hud, nowMs, force);
                if (!showSpeed && _speedLabel) {
                    if (_lastSpeedLabelPanel !== _speedLabel || _lastWrittenSpeedText !== "") {
                        _speedLabel.text = "";
                        _lastSpeedLabelPanel = _speedLabel;
                        _lastWrittenSpeedText = "";
                    }
                }

                if (showCompass) {
                    const heading360 = _getLocalPlayerHeadingDegrees(nowMs);
                    if (heading360 === null) {
                        if (_compassDegree && (_lastDegreeLabel !== _compassDegree || _lastDegreeText !== "N/A")) {
                            _compassDegree.text = "N/A";
                            _lastDegreeLabel = _compassDegree;
                            _lastDegreeText = "N/A";
                        }
                    } else {
                        _updateCompassTicks(heading360, cfg.tickLayout);
                        if (_compassDegree) {
                            let degreeText = String(Math.round(heading360)) + "\u00B0";
                            if (_lastDegreeLabel !== _compassDegree || _lastDegreeText !== degreeText) {
                                _compassDegree.text = degreeText;
                                _lastDegreeLabel = _compassDegree;
                                _lastDegreeText = degreeText;
                            }
                        }
                    }
                }

                if (!showSpeed) return;

                let speedValueText = _lastSpeedValueText || "--";
                if (nowMs >= _nextSpeedSampleMs) {
                    speedValueText = "--";
                    const playerPanel = _sampleLocalPlayer(nowMs);
                    if (playerPanel) {
                        let posText = "";
                        const position = playerPanel.style?.position;
                        if (typeof position === "string") {
                            posText = position;
                        } else if (playerPanel.GetAttributeString) {
                            posText = playerPanel.GetAttributeString("style", "");
                        }
                        let pos = _parsePositionXYPercent(posText);
                        if (pos) {
                            _speedSamples.push(nowMs, pos.x, pos.y);
                            let cutoff = nowMs - COMPASS_SPEED_WINDOW_MS;
                            let drop = 0;
                            while (drop + 3 < _speedSamples.length && _speedSamples[drop] < cutoff) drop += 3;
                            if (drop > 0) _speedSamples.splice(0, drop);

                            let n = _speedSamples.length / 3;
                            if (n >= 2) {
                                let t0 = _speedSamples[0];
                                let sumT = 0, sumX = 0, sumY = 0, sumTT = 0, sumTX = 0, sumTY = 0;
                                for (let si = 0; si < _speedSamples.length; si += 3) {
                                    let tt = (_speedSamples[si] - t0) / 1000.0;
                                    let xx = _speedSamples[si + 1];
                                    let yy = _speedSamples[si + 2];
                                    sumT += tt; sumX += xx; sumY += yy;
                                    sumTT += tt * tt; sumTX += tt * xx; sumTY += tt * yy;
                                }
                                let spanSec = (_speedSamples[_speedSamples.length - 3] - t0) / 1000.0;
                                let denom = (n * sumTT) - (sumT * sumT);
                                if (spanSec >= (COMPASS_SPEED_MIN_SPAN_MS / 1000.0) && denom > 1e-9) {
                                    let vx = ((n * sumTX) - (sumT * sumX)) / denom;
                                    let vy = ((n * sumTY) - (sumT * sumY)) / denom;
                                    let speedInstant = Math.sqrt((vx * vx) + (vy * vy)) * 100.0;
                                    if (isFinite(speedInstant) && speedInstant >= 0 && speedInstant < 10000) {
                                        let dtSmoothSec = (_lastPosTimeMs > 0) ? (nowMs - _lastPosTimeMs) / 1000.0 : (COMPASS_SPEED_SAMPLE_MS / 1000.0);
                                        if (!(dtSmoothSec > 0) || dtSmoothSec > 1.0) dtSmoothSec = COMPASS_SPEED_SAMPLE_MS / 1000.0;
                                        if (_speedSmoothed === null || !isFinite(_speedSmoothed)) {
                                            _speedSmoothed = speedInstant;
                                        } else {
                                            let alpha = 1.0 - Math.exp(-dtSmoothSec / COMPASS_SPEED_EMA_TAU_SEC);
                                            let sdelta = speedInstant - _speedSmoothed;
                                            if (Math.abs(sdelta) < _speedSmoothed * COMPASS_SPEED_DEADBAND_FRAC) {
                                                alpha *= 0.25;
                                            }
                                            if (speedInstant < 0.5) alpha = 1.0;
                                            _speedSmoothed = _speedSmoothed + (alpha * sdelta);
                                        }
                                    }
                                }
                            }
                            _lastPosTimeMs = nowMs;
                        }
                    }

                    if (_speedSmoothed !== null && isFinite(_speedSmoothed)) {
                        let calibrated = _speedSmoothed * COMPASS_SPEED_SCALE;
                        if (!isFinite(calibrated) || calibrated < 0) calibrated = 0;
                        let quantized = (COMPASS_SPEED_QUANT > 1)
                            ? Math.round(calibrated / COMPASS_SPEED_QUANT) * COMPASS_SPEED_QUANT
                            : Math.round(calibrated);
                        if (quantized < 5) quantized = 0;
                        speedValueText = String(quantized);
                    }
                    _lastSpeedValueText = speedValueText;
                    _nextSpeedSampleMs = nowMs + COMPASS_SPEED_SAMPLE_MS;
                }
                if (_speedLabel && (_lastSpeedLabelPanel !== _speedLabel || _lastWrittenSpeedText !== speedValueText)) {
                    _speedLabel.text = speedValueText;
                    _lastSpeedLabelPanel = _speedLabel;
                    _lastWrittenSpeedText = speedValueText;
                }
            }

            function _tick(force = false) {
                if (!active) return;
                const nowMs = _nowMs();
                const hud = (!force && nowMs < nextHideoutCheckMs && _isAlive(rootOwner) &&
                    (rootOwner.id === "Hud" || rootOwner.paneltype === "CitadelHud"))
                    ? rootOwner : _getHud();
                if (hud !== rootOwner) {
                    _releaseOverlay(); _releaseMinimapRuntime(); rootOwner = hud;
                    _inHideout = false;
                    nextHideoutCheckMs = 0;
                    nextVisCheckMs = 0;
                }
                if (!_isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) {
                    _releaseOverlay(); _releaseMinimapRuntime(); return;
                }
                if (force || nowMs >= nextHideoutCheckMs) {
                    cachedInHideout = _isInHideout(hud);
                    nextHideoutCheckMs = nowMs + 250;
                }
                const inHideout = cachedInHideout;
                if (inHideout) _hideCompassOverlay();
                const cfg = model;
                const needsContinuous = cfg.compass || cfg.speed || cfg.spin;
                const hasWork = needsContinuous || cfg.flip;
                const previewMap = inHideout && ["minimap", "minimapAlt", "minimapTab"]
                    .some(id => QOL.presentation.preview.selected(hud, id));
                if (inHideout && !previewMap) {
                    if (!_inHideout) _releaseMinimapRuntime();
                    _inHideout = true;
                    if (!hasWork) {
                        if (_loop) { _loop.stop(); _loop = null; _lastLoopRate = 0; }
                    } else if (!_loop) {
                        _loop = QOL.core.Scheduler.createPollLoop(_tick, COMPASS_INTERVAL_IDLE_SEC, FEATURE_ID);
                        _lastLoopRate = COMPASS_INTERVAL_IDLE_SEC;
                    } else if (_lastLoopRate !== COMPASS_INTERVAL_IDLE_SEC) {
                        _loop.reschedule(COMPASS_INTERVAL_IDLE_SEC);
                        _lastLoopRate = COMPASS_INTERVAL_IDLE_SEC;
                    }
                    return;
                }
                _inHideout = false;

                if (!hasWork) {
                    _hideCompassOverlay();
                    _releaseMinimapRuntime();
                    if (_loop) { _loop.stop(); _loop = null; _lastLoopRate = 0; }
                    return;
                }

                headingSample = playerSample = undefined;
                const previousGameplay = gameplay;
                if (!inHideout && (cfg.compass || cfg.speed)) discoverGameplay(hud, nowMs, force);
                discoverMinimap(hud, nowMs, force || previousGameplay !== gameplay);
                if (!inHideout) _updateCompass(hud, gameplay, cfg, nowMs, force);
                _updateMinimapRotate(cfg, nowMs);

                if (!needsContinuous && _isAlive(minimapScope)) {
                    // Static flip-only mode: applied once, drop to 0 Hz until game state / settings change.
                    if (_loop) { _loop.stop(); _loop = null; _lastLoopRate = 0; }
                } else {
                    let rate = COMPASS_INTERVAL_IDLE_SEC;
                    if (cfg.compass || cfg.spin) {
                        const liveHeading = headingSample;
                        const movedHeading = liveHeading !== null && liveHeading !== undefined &&
                            (_lastSeenHeadingDeg === null || Math.abs(_shortestDelta(_lastSeenHeadingDeg, liveHeading)) >= 0.15);
                        if (movedHeading || force) {
                            _steadyHeadingTicks = 0;
                            if (liveHeading !== null && liveHeading !== undefined) _lastSeenHeadingDeg = liveHeading;
                        } else if (_steadyHeadingTicks < 8) {
                            _steadyHeadingTicks++;
                        }
                        rate = (!SIMULATED_CLOCK && _steadyHeadingTicks >= 8)
                            ? COMPASS_INTERVAL_STEADY_SEC : COMPASS_INTERVAL_SEC;
                    } else if (cfg.speed) {
                        rate = COMPASS_SPEED_SAMPLE_MS / 1000;
                    }
                    if (!_loop) {
                        _loop = QOL.core.Scheduler.createPollLoop(_tick, rate, FEATURE_ID);
                        _lastLoopRate = rate;
                    } else if (_lastLoopRate !== rate) {
                        _loop.reschedule(rate);
                        _lastLoopRate = rate;
                    }
                }
            }

            const onGameStateChanged = () => _tick(true);
            const onVisibilityChanged = () => { nextVisCheckMs = 0; nextHideoutCheckMs = 0; _tick(false); };

            function refresh() {
                if (!active) return;
                nextVisCheckMs = 0;
                const previous = model;
                model = readModel();
                _tick(model.compass !== previous.compass || model.speed !== previous.speed ||
                    model.spin !== previous.spin || model.flip !== previous.flip);
                if (_isAlive(rootOwner)) QOL.core.hud.refreshRootClasses(rootOwner);
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true; model = readModel();
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    _tick(true);
                },
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    if (_loop) { _loop.stop(); _loop = null; }
                    _lastLoopRate = 0; _steadyHeadingTicks = 0; _lastSeenHeadingDeg = null;
                    _releaseOverlay(); overlays.dispose();
                    _releaseMinimapRuntime();
                    model = rootOwner = null;
                    nextVisCheckMs = nextHideoutCheckMs = 0;
                    _resetCompassRuntimeState();
                    _inHideout = false;
                },
                onSettingsChanged: refresh
            }, onVisibilityChanged);
        },
        test: function (ctx) {
            try {
                let passed = (ctx && ctx.id === FEATURE_ID);
                return {
                    passed: passed,
                    name: "ql_compass manifest check",
                    message: passed ? "" : "Invalid feature ID",
                    assertions: [{ passed: passed, name: "Feature ID matches" }]
                };
            } catch (e) {
                return { passed: false, name: "ql_compass manifest check", message: (e && e.message ? e.message : String(e)) };
            }
        }
    });
})();
