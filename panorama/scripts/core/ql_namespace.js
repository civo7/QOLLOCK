(() => {
    "use strict";

    // Guard against double-initialization (script reload edge case).
    const existing = (typeof globalThis !== "undefined") ? globalThis.QOL : (typeof QOL !== "undefined" ? QOL : null);
    if (existing?.core?.__initialized) {
        $.Msg("[QOLLock] core/ql_namespace: already initialized, skipping.");
        return;
    }

    // Ensure QOL namespace exists (created by ql_shared_presets.js or prior init)
    const Q = existing || {};
    if (typeof globalThis !== "undefined") {
        globalThis.QOL = Q;
    }

    Q.VERSION = Q.VERSION || "4.2.0";
    try {
        const ctxId = $.GetContextPanel()?.id || "";
        Q.ROLE = (ctxId === "EscapeMenu") ? "em" : "hud";
    } catch (_) {
        Q.ROLE = "hud";
    }

    Q.core = Q.core || {};
    Q.ui = Q.ui || {};
    Q.features = Q.features || {};
    Q.adapters = Q.adapters || {};

    // Forward/backward compat aliases
    Q.core.panel = Q.core.panel || {};
    Q.ui.PanelHelpers = Q.core.panel;
    Q.core.PanelHelpers = Q.core.panel;
    Q.core.hud = Q.core.hud || {};
    Q.core.Hud = Q.core.hud;
    Q.core.time = Q.core.time || {};
    Q.core.perf = Q.core.perf || {};
    Q.core.Scheduler = Q.core.perf;
    Q.core.registry = Q.core.registry || {};
    Q.core.FeatureRegistry = Q.core.registry;
    Q.core.logger = Q.core.logger || {};
    Q.core.Logger = Q.core.logger;
    Q.core.app = Q.core.app || {};
    Q.core.App = Q.core.app;

    Q.core.__initialized = true;

    $.Msg(`[QOLLock] core/ql_namespace: buckets ready (core=${!!Q.core} ui=${!!Q.ui} features=${!!Q.features} adapters=${!!Q.adapters} role=${Q.ROLE})`);
})();
