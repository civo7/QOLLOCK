(function() {
    'use strict';
    var exports = {};

    /**
     * Returns false for absent, destroyed, or invalidated panel handles.
     */
    function IsPanelValid(panel) {
        try {
            return !!(panel && typeof panel.IsValid === "function" && panel.IsValid());
        } catch (e) { return false; }
    }
    exports.IsPanelValid = IsPanelValid;

    // Profile labels may carry Steam account notation or punctuation. The
    // universe/type prefix in [U:1:<account>] is not part of the account ID.
    function ParseAccountId(value) {
        if (value === undefined || value === null) return "";
        const input = String(value);
        const steam = input.match(/\[U:1:(\d+)\]/i);
        if (!steam && /\[[a-z]:/i.test(input)) return "";
        const digits = steam ? steam[1] : input.replace(/[^0-9]/g, "");
        return digits.length >= 1 && digits.length <= 10 ? digits : "";
    }
    exports.ParseAccountId = ParseAccountId;

    /**
     * Safely read a string attribute from a panel.
     * Returns defaultValue (or "") if the panel is invalid or the read fails.
     */
    function SafeGetAttribute(panel, attrName, defaultValue) {
        var def = defaultValue !== undefined ? String(defaultValue) : "";
        try {
            if (panel && typeof panel.GetAttributeString === "function") {
                return String(panel.GetAttributeString(String(attrName || ""), def) || def);
            }
        } catch (e) { /* SafeGetAttribute: panel may not support GetAttributeString */ }
        return def;
    }
    exports.SafeGetAttribute = SafeGetAttribute;

    /**
     * Safely write a string attribute to a panel.
     * Returns true on success, false if the panel is invalid or the write fails.
     */
    function SafeSetAttribute(panel, attrName, value) {
        try {
            if (panel && typeof panel.SetAttributeString === "function") {
                panel.SetAttributeString(String(attrName || ""), String(value != null ? value : ""));
                return true;
            }
        } catch (e) { /* SafeSetAttribute: panel may not support SetAttributeString */ }
        return false;
    }
    exports.SafeSetAttribute = SafeSetAttribute;

    function FindPanelsByClass(root, className) {
        try {
            if (root && className && typeof root.FindChildrenWithClassTraverse === "function") {
                return root.FindChildrenWithClassTraverse(className) || [];
            }
        } catch (e) { /* Panel may disappear while resolving descendants. */ }
        return [];
    }
    exports.FindPanelsByClass = FindPanelsByClass;

    /**
     * Find the first valid panel with the given class, traversing children.
     */
    function FindFirstPanelByClass(root, className) {
        // Native class results visit direct children first (October 17 probe).
        // Resolve a breadcrumb without collecting every descendant on a hit.
        try {
            if (root && className && typeof root.GetChildCount === "function") {
                const count = root.GetChildCount();
                for (let index = 0; index < count; index++) {
                    const child = root.GetChild(index);
                    if (IsPanelValid(child) && child.BHasClass(className)) return child;
                }
            }
        } catch (_) { /* Native children can disappear; retain traversal recovery. */ }
        const panels = FindPanelsByClass(root, className);
        for (const panel of panels) {
            if (IsPanelValid(panel)) return panel;
        }
        return null;
    }
    exports.FindFirstPanelByClass = FindFirstPanelByClass;

    /**
     * Walk up the panel hierarchy to find an ancestor with the given class.
     * Returns the ancestor panel or null.
     */
    function FindAncestorWithClass(panel, className) {
        var current = panel;
        while (current) {
            try {
                if (current.BHasClass && current.BHasClass(className)) return current;
                current = (typeof current.GetParent === "function") ? current.GetParent() : null;
            } catch (_) { return null; }
        }
        return null;
    }
    exports.FindAncestorWithClass = FindAncestorWithClass;

    function FindDocumentRoot(panel) {
        for (let depth = 0; depth < 80 && IsPanelValid(panel); depth++) {
            const parent = panel.GetParent();
            if (!IsPanelValid(parent) || parent === panel) return panel;
            panel = parent;
        }
        return null;
    }
    exports.FindDocumentRoot = FindDocumentRoot;

    /**
     * Check if a panel or any ancestor has the given class.
     * Uses native C++ BAscendantHasClass when available (O(1) V8->C++ crossing).
     */
    function HasClassInHierarchy(panel, className) {
        if (!IsPanelValid(panel) || !className) return false;
        try {
            if (typeof panel.BAscendantHasClass === "function") {
                return Boolean(panel.BAscendantHasClass(className));
            }
        } catch (_) {}
        return FindAncestorWithClass(panel, className) !== null;
    }
    exports.HasClassInHierarchy = HasClassInHierarchy;

    var errorThrottles = {};

    /**
     * Log an error with per-source throttling.
     * Only logs once per throttleMs (default 2000ms) per source.
     */
    function LogError(source, err, throttleMs) {
        var now = Date.now ? Date.now() : (new Date()).getTime();
        var key = "err_" + source;
        var nextMs = Number(errorThrottles[key]) || 0;
        if (now < nextMs) return;
        errorThrottles[key] = now + (Number(throttleMs) || 2000);

        var msg = "unknown";
        if (err && err.message) msg = String(err.message);
        else if (err !== undefined && err !== null) msg = String(err);
        var stack = (err && err.stack) ? ("\n" + String(err.stack)) : "";
        $.Msg("[QOLLock][" + source + "] runtime error: " + msg + stack);
    }
    exports.LogError = LogError;

    /**
     * Current time in milliseconds. Uses Date.now() if available.
     */
    function PerfNowMs() {
        return Date.now ? Date.now() : (new Date()).getTime();
    }
    exports.PerfNowMs = PerfNowMs;

    /**
     * Returns true if a config key is enabled (strictly 1).
     */
    function IsCfgEnabled(cfg, key) {
        return Number(cfg && cfg[key]) === 1;
    }
    exports.IsCfgEnabled = IsCfgEnabled;

    /**
     * Clamp a numeric value (typically from a config key) to [min, max],
     * with a fallback used when value is NaN or non-finite.
     * Pass shouldRound=true to Math.round the result before clamping.
     */
    function ClampConfigNumber(value, fallback, min, max, shouldRound) {
        var n = Number(value);
        if (!isFinite(n)) n = Number(fallback);
        if (!isFinite(n)) n = 0;
        if (shouldRound) n = Math.round(n);
        if (!isFinite(n)) return n;
        if (n < min) n = min;
        if (n > max) n = max;
        return n;
    }
    exports.ClampConfigNumber = ClampConfigNumber;

    /**
     * Perform a basic health check on a config object.
     * Returns an array of issue strings (empty = healthy).
     */

    /**
     * Clamp a value to [0, 1] with a configurable fallback.
     */
    function NormalizeOpacityNumber(value, fallback) {
        var n = Number(value);
        if (!isFinite(n)) n = Number(fallback);
        if (!isFinite(n)) n = 1.0;
        if (n < 0) n = 0;
        if (n > 1) n = 1;
        return n;
    }
    exports.NormalizeOpacityNumber = NormalizeOpacityNumber;

    /**
     * Round a pixel-offset value to an integer with safe fallback.
     */
    function NormalizeHudOffsetNumber(value, fallback) {
        var n = Math.round(Number(value));
        if (!isFinite(n)) n = Math.round(Number(fallback) || 0);
        if (!isFinite(n)) n = 0;
        return n;
    }
    exports.NormalizeHudOffsetNumber = NormalizeHudOffsetNumber;

    /**
     * Format a HUD offset as a CSS pixel string.
     */
    function FormatHudPx(value, fallback) {
        return String(NormalizeHudOffsetNumber(value, fallback)) + "px";
    }
    exports.FormatHudPx = FormatHudPx;

    /**
     * Clamp a scale value to [0.5, 1.5] with a configurable fallback.
     */
    function NormalizeHudScaleNumber(value, fallback) {
        var n = Number(value);
        if (!isFinite(n)) n = Number(fallback);
        if (!isFinite(n)) n = 1.0;
        if (n < 0.5) n = 0.5;
        if (n > 1.5) n = 1.5;
        return n;
    }
    exports.NormalizeHudScaleNumber = NormalizeHudScaleNumber;

    /**
     * Normalize an angle to [0, 360).
     */
    function NormalizeDegrees360(rawDeg) {
        var out = rawDeg % 360;
        if (out < 0) out += 360;
        if (out >= 360) out -= 360;
        return out;
    }
    exports.NormalizeDegrees360 = NormalizeDegrees360;

    /**
     * Normalize an angle to (-180, 180]. Exactly opposite directions use +180.
     */
    function NormalizeDegrees180(rawDeg) {
        var out = NormalizeDegrees360(rawDeg);
        if (out > 180) out -= 360;
        return out;
    }
    exports.NormalizeDegrees180 = NormalizeDegrees180;

    /**
     * Shortest signed delta between two angles in degrees.
     */
    function ShortestDegreesDelta(fromDeg, toDeg) {
        var from = NormalizeDegrees180(fromDeg);
        var to = NormalizeDegrees180(toDeg);
        var delta = to - from;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        return delta;
    }
    exports.ShortestDegreesDelta = ShortestDegreesDelta;

    /**
     * Set a CSS style property on a panel with null guards and try/catch.
     */
    function SetStyleSafe(panel, prop, value) {
        if (!panel || !prop) return;
        try {
            if (!panel.style) return;
            panel.style[prop] = value;
        } catch (e) { /* SetStyleSafe: panel may be deleted mid-frame */ }
    }
    exports.SetStyleSafe = SetStyleSafe;

    /**
     * Set a CSS style property only when the panel does not already hold that value.
     *
     * Panorama does not compare before acting on a style assignment: writing the
     * value a panel already has still marks it dirty and queues a re-layout of its
     * subtree. A loop that re-asserts the same geometry every tick therefore pays
     * full price for doing nothing, and at 20Hz across several panels that is real
     * frame time.
     *
     * Deliberately a separate function rather than a compare added inside
     * SetStyleSafe. Reading a style property back does not always return the string
     * that was written — the engine may normalize it — so folding the compare into
     * SetStyleSafe would make it an inert guard in some places and, worse, could skip
     * a write whose read-back matches while the engine's own state differs. Opt in at
     * sites where the redundancy has actually been measured.
     *
     * Returns true when a write was performed.
     */
    function SetStyleIfChanged(panel, prop, value) {
        if (!panel || !prop) return false;
        try {
            if (!panel.style) return false;
            if (panel.style[prop] === value) return false;
            panel.style[prop] = value;
            return true;
        } catch (e) { /* SetStyleIfChanged: panel may be deleted mid-frame */ }
        return false;
    }
    exports.SetStyleIfChanged = SetStyleIfChanged;

    // Panorama Lab STYLE_RESET: a member write and its CSS clear use different keys.
    const styleFamilies = new Map();
    function family(name, ...members) {
        for (const key of [name, ...members]) styleFamilies.set(key, name);
    }
    const sides = ["Top", "Right", "Bottom", "Left"];
    for (const name of ["margin", "padding"]) family(name, ...sides.map(side => name + side));
    family("position", "x", "y", "z");
    family("align", "horizontalAlign", "verticalAlign");
    family("uiScale", "uiScaleX", "uiScaleY", "uiScaleZ");
    for (const side of ["", ...sides]) {
        family("border", ...["", "Color", "Width", "Style"].map(kind => "border" + side + kind));
    }
    family("borderRadius", "borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius");
    family("borderImage", "borderImageSource", "borderImageOutset", "borderImageRepeat", "borderImageSlice", "borderImageWidth");
    family("backgroundImage", "backgroundPosition", "backgroundRepeat", "backgroundSize", "backgroundTextureSize");
    family("backgroundColor", "backgroundColorOpacity");
    family("opacityMask", "opacityMaskPosition", "opacityMaskScale", "opacityMaskThreshold");
    family("font", "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch");
    family("animation", "animationName", "animationDuration", "animationTimingFunction", "animationDelay",
        "animationIterationCount", "animationDirection", "animationFillMode", "animationFrameTime");
    family("transition", "transitionProperty", "transitionDuration", "transitionTimingFunction", "transitionDelay",
        "transitionFrameTime", "transitionHighFramerate");

    exports.StyleFamily = key => styleFamilies.get(key);
    const NativeStylePropertyName = property => {
        const key = String(property).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        return (styleFamilies.get(key) || key).replace(/[A-Z]/g, c => "-" + c.toLowerCase());
    };
    exports.NativeStylePropertyName = NativeStylePropertyName;

    function ClearStyleSafe(panel, prop) {
        if (!panel || !prop) return;
        try {
            if (typeof panel.ClearPropertyFromCode === "function") {
                if (panel.ClearPropertyFromCode(NativeStylePropertyName(prop)) !== false) return;
            }
        } catch (e) { /* Older/stale native handles may not support clearing. */ }
        try { delete panel.style[prop]; } catch (e0) { /* delete panel.style[prop] may throw in strict mode */ }
        try { panel.style[prop] = null; } catch (e1) { /* panel.style[prop] = null may throw on frozen objects */ }
        try { panel.style[prop] = ""; } catch (e2) { /* panel.style[prop] = "" may throw on frozen objects */ }
    }
    exports.ClearStyleSafe = ClearStyleSafe;

    /**
     * Safely set panel opacity with bounds clamping and fallback.
     * Returns the opacity text that was applied, or empty text on failure.
     */
    function SetPanelOpacitySafe(panel, value, fallback) {
        if (!IsPanelValid(panel)) return "";
        var text = NormalizeOpacityNumber(value, fallback).toFixed(2);
        try {
            if (panel.style.opacity !== text) panel.style.opacity = text;
        } catch (e0) { return ""; }
        return text;
    }
    exports.SetPanelOpacitySafe = SetPanelOpacitySafe;

    /**
     * Returns true if every panel in the list is valid.
     */
    function IsPanelListValid(list) {
        if (!Array.isArray(list) || list.length === 0) return false;
        for (var i = 0; i < list.length; i++) {
            if (!IsPanelValid(list[i])) return false;
        }
        return true;
    }
    exports.IsPanelListValid = IsPanelListValid;

    /**
     * Safely read a panel layout offset, rejecting FLT_MAX and non-finite values.
     */
    function ReadSafePanelLayoutOffset(rawValue) {
        var n = Number(rawValue);
        if (!isFinite(n)) return null;
        if (Math.abs(n) > 100000) return null;
        return n;
    }
    exports.ReadSafePanelLayoutOffset = ReadSafePanelLayoutOffset;

    /**
     * Calculate a panel's (x, y) position relative to an ancestor by walking
     * the parent chain and summing actualxoffset / actualyoffset.
     * Returns null if the ancestor is not reached within 64 steps.
     */
    function GetPanelPositionRelativeToAncestor(panel, ancestor) {
        if (!panel || !ancestor) return null;
        var x = 0;
        var y = 0;
        var p = panel;
        var guard = 0;
        try {
            while (p && p !== ancestor && guard < 64) {
                var ox = ReadSafePanelLayoutOffset(p.actualxoffset);
                var oy = ReadSafePanelLayoutOffset(p.actualyoffset);
                if (ox === null || oy === null) return null;
                x += ox;
                y += oy;
                p = p.GetParent ? p.GetParent() : null;
                guard++;
            }
        } catch (_) { return null; }
        if (p !== ancestor) return null;
        return { x: x, y: y };
    }
    exports.GetPanelPositionRelativeToAncestor = GetPanelPositionRelativeToAncestor;

    /**
     * Safely check if a panel has a CSS class, with null guard.
     */
    function PanelHasClass(panel, className) {
        try { return !!(panel && panel.BHasClass && panel.BHasClass(className)); }
        catch (_) { return false; }
    }
    exports.PanelHasClass = PanelHasClass;

    /**
     * Return an array if the value is one, or an empty array.
     */
    function SafeArray(val) {
        return Array.isArray(val) ? val : [];
    }
    exports.SafeArray = SafeArray;

    /**
     * Safely set panel visibility with null guard and no-op on same value.
     */
    function SetPanelVisibility(panel, visible) {
        // Class-based state is Panorama's recommended pattern (per knowledge base).
        if (!panel) return;
        var shouldHide = !visible;
        try {
            if (typeof panel.SetHasClass === "function") {
                if (typeof panel.BHasClass === "function" &&
                    !!panel.BHasClass("qol-hidden") === shouldHide) return;
                panel.SetHasClass("qol-hidden", shouldHide);
            } else if (panel.style) {
                // Fallback for panels without SetHasClass (rare edge case)
                var value = visible ? "visible" : "collapse";
                if (panel.style.visibility !== value) panel.style.visibility = value;
            }
        } catch (_) { /* Panel may disappear while checking or changing visibility. */ }
    }
    exports.SetPanelVisibility = SetPanelVisibility;

    var DEBUG_ENABLED = false;
    var _logThrottles = {};
    var _DEFAULT_LOG_THROTTLE_MS = 2000;

    function _log(level, category, message) {
        var now = PerfNowMs();
        var key = level + "_" + category;
        var nextMs = Number(_logThrottles[key]) || 0;
        if (now < nextMs) return;
        _logThrottles[key] = now + _DEFAULT_LOG_THROTTLE_MS;
        $.Msg("[QOLLock][" + level + "][" + category + "] " + message);
    }

    /**
     * Debug-level log. Only fires when debug mode is enabled.
     * Use for per-tick diagnostics and verbose output.
     */
    function DebugLog(category, message) {
        if (!DEBUG_ENABLED) return;
        _log("DEBUG", category, message);
    }
    exports.DebugLog = DebugLog;

    /**
     * Info-level log. For significant state changes (feature enabled/disabled, config loaded).
     * Always logged but throttled.
     */
    function InfoLog(category, message) {
        _log("INFO", category, message);
    }
    exports.InfoLog = InfoLog;

    /**
     * Warning-level log. For unexpected but recoverable situations.
     * Always logged but throttled.
     */
    function WarnLog(category, message) {
        _log("WARN", category, message);
    }
    exports.WarnLog = WarnLog;

    /**
     * Error-level log. For actual errors. Always logged but throttled.
     */
    function ErrorLog(category, message) {
        _log("ERROR", category, message);
    }
    exports.ErrorLog = ErrorLog;

    /**
     * Safely execute a function, logging errors at debug level when debug mode is on.
     * Returns the function's result on success, or null on failure.
     * Use for converting try { ... } catch(e) {} into auditable operations:
     *   SafeLog(function() { panel.style.opacity = "1.00"; }, "style.opacity");
     */
    var _safeLogThrottles = {};
    var _SAFELOG_THROTTLE_MS = 5000;
    function SafeLog(fn, label) {
        try {
            return fn();
        } catch (e) {
            if (DEBUG_ENABLED) {
                var now = PerfNowMs();
                var nextMs = Number(_safeLogThrottles[label] || 0);
                if (now >= nextMs) {
                    _safeLogThrottles[label] = now + _SAFELOG_THROTTLE_MS;
                    $.Msg("[QOLLock][DEBUG][SafeLog] " + (label || "unnamed") + ": " + (e && e.message ? e.message : String(e)));
                }
            }
            return null;
        }
    }
    exports.SafeLog = SafeLog;

    /**
     * Enable or disable debug-level logging at runtime.
     */
    function SetDebugEnabled(enabled) {
        DEBUG_ENABLED = !!enabled;
    }
    exports.SetDebugEnabled = SetDebugEnabled;

    /**
     * Check if debug logging is currently enabled.
     */
    function IsDebugEnabled() {
        return DEBUG_ENABLED;
    }
    exports.IsDebugEnabled = IsDebugEnabled;

    /**
     * Parse a revision number from an arbitrary value.
     * Returns Math.floor(n) for finite non-negative numbers, 0 otherwise.
     */
    function ParseRevisionNumber(v) {
        var n = Number(v);
        if (!isFinite(n) || n < 0) return 0;
        return Math.floor(n);
    }
    exports.ParseRevisionNumber = ParseRevisionNumber;

    /**
     * Push a panel to an array if it's not already present.
     * Null-guards both the array and panel.
     */
    function PushUnique(arr, panel) {
        if (!arr || !panel) return;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] === panel) return;
        }
        arr.push(panel);
    }
    exports.PushUnique = PushUnique;

    /**
     * Lightweight function call profiler with per-dump intervals.
     * Call ProfileHit("functionName") at the top of hot functions.
     * Dumps top callers every 10s (configurable).
     *
     * Off by default — QOL_UTILS.SetProfilerEnabled(true)
     */
    var _profilerEnabled = false;
    var _profilerHits = Object.create(null); // name -> count since previous dump
    var _profilerLastDumpMs = 0;
    var _PROFILER_DUMP_INTERVAL_MS = 10000;
    var _PROFILER_TOP_N = 15;

    function ProfileHit(name) {
        if (!_profilerEnabled) return;
        _profilerHits[name] = (Number(_profilerHits[name]) || 0) + 1;
    }
    exports.ProfileHit = ProfileHit;

    function SetProfilerEnabled(enabled) {
        if (!!enabled !== _profilerEnabled) {
            _profilerHits = Object.create(null);
            _profilerLastDumpMs = PerfNowMs();
        }
        _profilerEnabled = !!enabled;
    }
    exports.SetProfilerEnabled = SetProfilerEnabled;

    function DumpProfile() {
        if (!_profilerEnabled) return;
        var now = PerfNowMs();
        if (now - _profilerLastDumpMs < _PROFILER_DUMP_INTERVAL_MS) return;
        var elapsedSec = (now - _profilerLastDumpMs) / 1000;
        _profilerLastDumpMs = now;

        var entries = [];
        for (var k in _profilerHits) {
            if (Object.prototype.hasOwnProperty.call(_profilerHits, k)) {
                entries.push({ name: k, count: _profilerHits[k] });
            }
        }
        entries.sort(function(a, b) { return b.count - a.count; });

        $.Msg("[QOLLock][PROFILE] === Top " + _PROFILER_TOP_N + " called (last " +
            elapsedSec.toFixed(1) + "s, minimum dump interval " +
            Math.round(_PROFILER_DUMP_INTERVAL_MS / 1000) + "s) ===");
        var limit = Math.min(_PROFILER_TOP_N, entries.length);
        for (var i = 0; i < limit; i++) {
            $.Msg("[QOLLock][PROFILE] " + (i + 1) + ". " + entries[i].name +
                " — " + entries[i].count + " calls (" +
                Math.round(entries[i].count / elapsedSec) + "/s)");
        }
        _profilerHits = Object.create(null);
    }
    exports.DumpProfile = DumpProfile;

    // FPS / FRAME-TIMING DIAGNOSTICS

    /**
     * Frame budget tracker with rolling 60s window, dumping every 10s.
     * Call TimeFeature('name', startMs) to record feature duration.
     * Call RecordFrameTime(elapsedMs) for overall tick timing.
     *
     * Off by default — QOL_UTILS.SetTimingEnabled(true)
     */
    var _timingEnabled = false;
    var _timingSamples = {};      // { name: [{elapsedMs, timeMs}] }
    var _timingFrameSamples = []; // [{elapsedMs, timeMs}]
    var _timingLastDumpMs = 0;
    var _TIMING_WINDOW_MS = 60000;
    var _TIMING_DUMP_INTERVAL_MS = 10000;
    var _TIMING_TOP_N = 15;

    function _pruneSamples(arr, now) {
        var cutoff = now - _TIMING_WINDOW_MS;
        var writeIdx = 0;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].timeMs >= cutoff) {
                arr[writeIdx] = arr[i];
                writeIdx++;
            }
        }
        arr.length = writeIdx;
    }

    function TimeFeature(name, startMs) {
        if (!_timingEnabled) return;
        var now = PerfNowMs();
        var elapsed = now - startMs;
        var arr = _timingSamples[name];
        if (!arr) { arr = []; _timingSamples[name] = arr; }
        arr.push({ elapsedMs: elapsed, timeMs: now });
    }
    exports.TimeFeature = TimeFeature;

    function RecordFrameTime(elapsedMs) {
        if (!_timingEnabled) return;
        _timingFrameSamples.push({ elapsedMs: elapsedMs, timeMs: PerfNowMs() });
    }
    exports.RecordFrameTime = RecordFrameTime;

    function SetTimingEnabled(enabled) {
        _timingEnabled = !!enabled;
        if (!enabled) {
            _timingSamples = {};
            _timingFrameSamples = [];
        }
    }
    exports.SetTimingEnabled = SetTimingEnabled;

    function DumpTiming() {
        if (!_timingEnabled) return;
        var now = PerfNowMs();
        if (now - _timingLastDumpMs < _TIMING_DUMP_INTERVAL_MS) return;
        _timingLastDumpMs = now;

        // Prune everything outside the rolling window
        _pruneSamples(_timingFrameSamples, now);
        for (var k in _timingSamples) {
            if (_timingSamples.hasOwnProperty(k)) _pruneSamples(_timingSamples[k], now);
        }

        // Frame budget summary
        var frames = _timingFrameSamples;
        if (frames.length > 0) {
            var totalMs = 0, maxMs = 0, over50 = 0, over100 = 0;
            for (var fi = 0; fi < frames.length; fi++) {
                var ms = frames[fi].elapsedMs;
                totalMs += ms;
                if (ms > maxMs) maxMs = ms;
                if (ms > 50) over50++;
                if (ms > 100) over100++;
            }
            var avgMs = Math.round(totalMs / frames.length * 100) / 100;
            $.Msg("[QOLLock][TIMING] === Frame budget (rolling " +
                Math.round(_TIMING_WINDOW_MS / 1000) + "s) ===");
            $.Msg("[QOLLock][TIMING] Ticks: " + frames.length +
                " | avg: " + avgMs + "ms | max: " + Math.round(maxMs * 100) / 100 + "ms" +
                " | >50ms: " + over50 + " | >100ms: " + over100);
            if (over50 > 0) {
                $.Msg("[QOLLock][TIMING] WARNING: " + over50 +
                    " ticks exceeded 50ms — visible stutter at 60fps");
            }
        }

        // Feature breakdown by total time
        var entries = [];
        for (var k2 in _timingSamples) {
            if (_timingSamples.hasOwnProperty(k2)) {
                var samples = _timingSamples[k2];
                if (samples.length === 0) continue;
                var tTotal = 0, tMax = 0;
                for (var si = 0; si < samples.length; si++) {
                    tTotal += samples[si].elapsedMs;
                    if (samples[si].elapsedMs > tMax) tMax = samples[si].elapsedMs;
                }
                entries.push({
                    name: k2,
                    avgMs: Math.round(tTotal / samples.length * 100) / 100,
                    maxMs: Math.round(tMax * 100) / 100,
                    count: samples.length,
                    totalMs: Math.round(tTotal * 100) / 100
                });
            }
        }
        entries.sort(function(a, b) { return b.totalMs - a.totalMs; });

        $.Msg("[QOLLock][TIMING] === Top " + _TIMING_TOP_N + " features by total time ===");
        var limit = Math.min(_TIMING_TOP_N, entries.length);
        for (var i = 0; i < limit; i++) {
            var e = entries[i];
            $.Msg("[QOLLock][TIMING] " + (i + 1) + ". " + e.name +
                " — " + e.totalMs + "ms total, avg " + e.avgMs + "ms, max " + e.maxMs + "ms (" + e.count + " calls)");
        }
    }
    exports.DumpTiming = DumpTiming;

    // HP threshold percentages for colored healthbar warning levels.
    var COLORED_HEALTHBAR_LOW_HP_THRESHOLD = 25;
    var COLORED_HEALTHBAR_MID_HP_THRESHOLD = 65;
    var COLORED_HEALTHBAR_HIGH_HP_THRESHOLD = 75;
    var COLORED_HEALTHBAR_PULSE_STEP = 0.1;
    var COLORED_HEALTHBAR_COLOR_RED = [255, 0, 0];
    var COLORED_HEALTHBAR_COLOR_DARK_RED = [222, 0, 0];
    var COLORED_HEALTHBAR_COLOR_ORANGE = [255, 177, 0];
    var COLORED_HEALTHBAR_COLOR_YELLOW = [255, 240, 120];
    var COLORED_HEALTHBAR_COLOR_WHITE = [255, 255, 255];
    exports.COLORED_HEALTHBAR_LOW_HP_THRESHOLD = COLORED_HEALTHBAR_LOW_HP_THRESHOLD;
    exports.COLORED_HEALTHBAR_MID_HP_THRESHOLD = COLORED_HEALTHBAR_MID_HP_THRESHOLD;
    exports.COLORED_HEALTHBAR_HIGH_HP_THRESHOLD = COLORED_HEALTHBAR_HIGH_HP_THRESHOLD;
    exports.COLORED_HEALTHBAR_PULSE_STEP = COLORED_HEALTHBAR_PULSE_STEP;
    exports.COLORED_HEALTHBAR_COLOR_RED = COLORED_HEALTHBAR_COLOR_RED;
    exports.COLORED_HEALTHBAR_COLOR_DARK_RED = COLORED_HEALTHBAR_COLOR_DARK_RED;
    exports.COLORED_HEALTHBAR_COLOR_ORANGE = COLORED_HEALTHBAR_COLOR_ORANGE;
    exports.COLORED_HEALTHBAR_COLOR_YELLOW = COLORED_HEALTHBAR_COLOR_YELLOW;
    exports.COLORED_HEALTHBAR_COLOR_WHITE = COLORED_HEALTHBAR_COLOR_WHITE;

    function ToRgbString(rgb) {
        return "rgb(" + rgb[0] + ", " + rgb[1] + ", " + rgb[2] + ")";
    }
    exports.ToRgbString = ToRgbString;

    function BlendRgb(a, b, t) {
        return [
            Math.round(a[0] + ((b[0] - a[0]) * t)),
            Math.round(a[1] + ((b[1] - a[1]) * t)),
            Math.round(a[2] + ((b[2] - a[2]) * t))
        ];
    }
    exports.BlendRgb = BlendRgb;

    function SetWashColorSafe(panel, color) {
        if (color) {
            exports.SetStyleSafe(panel, "washColor", String(color));
        } else {
            exports.ClearStyleSafe(panel, "washColor");
        }
    }
    exports.SetWashColorSafe = SetWashColorSafe;

    const QOL_WASH_COLOR_PALETTE = [
        "",
        "#f7f4e8",
        "#bfc7cf",
        "#33363f",
        "#ff3b47",
        "#ff6f61",
        "#ff8a2a",
        "#ffb52e",
        "#ffe45c",
        "#a8f04f",
        "#45d66b",
        "#63f0b5",
        "#24c6a8",
        "#44e3ff",
        "#64bfff",
        "#3f78ff",
        "#6157ff",
        "#9b5cff",
        "#c15cff",
        "#ff4de3",
        "#ff78bd",
        "#ff5d89",
        "#9a6743",
        "#d9a441",
        "#8cff4f",
        "#7c4dff",
        "#b8142f",
        "#b9f4ff",
        "#d7b2ff",
        "#05070a"
    ];
    exports.QOL_WASH_COLOR_PALETTE = QOL_WASH_COLOR_PALETTE;

    // Keep legacy palette indices intact. The reserved band stores an RGB
    // payload plus a tag, so literal black differs from native/default (0).
    const CUSTOM_RGB_TAG = 0x1000000;
    const CUSTOM_RGB_MAX = 0x1ffffff;
    const customColorKeys = new Set(["ITEMS_WASH_COLOR", "STAMINA_CHARGE_COLOR", "AMMO_TEXT_COLOR", "AMMO_VISUAL_COLOR",
        "BOTTOM_BAR_WASH_COLOR", "KEYBOARD_OVERLAY_WASH_COLOR", "PLAYER_HEALTHBAR_ACCENT_COLOR", "MINIMAP_ICON_COLOR",
        "CUSTOM_HITMARKER_COLOR", "CUSTOM_HITMARKER_CRIT_COLOR"]);
    exports.SupportsCustomColor = key => customColorKeys.has(key);
    exports.IsCustomColor = value => Number.isInteger(value) && value >= CUSTOM_RGB_TAG && value <= CUSTOM_RGB_MAX;
    exports.EncodeHexColor = text => {
        const hex = String(text ?? "").trim();
        return /^#?[\da-f]{6}$/i.test(hex) ? CUSTOM_RGB_TAG + parseInt(hex.replace(/^#/, ""), 16) : null;
    };
    exports.DecodeHexColor = value => exports.IsCustomColor(value)
        ? "#" + ("000000" + (value - CUSTOM_RGB_TAG).toString(16)).slice(-6).toUpperCase() : "";
    function NormalizePaletteColorIndex(value) {
        const numeric = Math.round(Number(value));
        if (exports.IsCustomColor(numeric)) return numeric;
        return Number.isFinite(numeric) && numeric >= 0 && numeric < QOL_WASH_COLOR_PALETTE.length ? numeric : 0;
    }
    exports.NormalizePaletteColorIndex = NormalizePaletteColorIndex;

    function ResolveWashColorFromPalette(value) {
        var index = NormalizePaletteColorIndex(value);
        if (exports.IsCustomColor(index)) return exports.DecodeHexColor(index);
        var color = QOL_WASH_COLOR_PALETTE[index] || "";
        return color ? String(color) : "";
    }
    exports.ResolveWashColorFromPalette = ResolveWashColorFromPalette;

    // ---- Rank Badge ----

    // [top, left] of the numeral. Deadlock's own offsets put some numerals off their plate, and a
    // reused badge keeps them, so every painted rank sets its margin.
    const RANK_NUMERAL_MARGINS = { 2: [62, -2], 7: [42, -2], 9: [46, 5], 10: [35, 6], 11: [16, -6] };
    const DEFAULT_RANK_NUMERAL_MARGIN = [68, -2];
    const paintedRankBadges = new WeakMap();
    function PaintRankBadge(badge, rank) {
        if (!IsPanelValid(badge) || !rank) return false;
        const painted = `${rank.rank}.${rank.subRank}`;
        if (paintedRankBadges.get(badge) === painted) return true;
        badge.rank = rank.rank;
        badge.subRank = rank.subRank;
        const labels = badge.FindChildrenWithClassTraverse("Subrank");
        if (labels.length === 1) {
            const [top, left] = RANK_NUMERAL_MARGINS[rank.rank] || DEFAULT_RANK_NUMERAL_MARGIN;
            labels[0].style.margin = `${top}px 0px 0px ${left}px`;
            paintedRankBadges.set(badge, painted);
        } else {
            paintedRankBadges.delete(badge);
        }
        return true;
    }
    exports.PaintRankBadge = PaintRankBadge;

    if (typeof globalThis !== "undefined") {
        globalThis.QOL_UTILS = exports;
    }
    if (typeof window !== "undefined") {
        window.QOL_UTILS = exports;
    }
    // Note: ql_shared_presets.js (loaded after us) attaches QOL_UTILS
    // to the QOL bridge namespace as QOL.utils — see QOL namespace setup.
})();
