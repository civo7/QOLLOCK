// =============================================================================
// QOLLOCK — core/ql_config_store.js
// =============================================================================
// OWNS: Flat configuration store, feature key subscriptions, and change events.
// Replaces the legacy 51-bucket ConfigStore + regex ConfigAdapter pipeline.
// =============================================================================

(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL) ?
        globalThis.QOL :
        (typeof QOL !== "undefined" ? QOL : null);
    if (!Q?.core?.EventBus) {
        $.Msg("[QOLLock] core/ql_config_store: QOL.core.EventBus not found — aborting.");
        return;
    }

    const EventBus = Q.core.EventBus;
    const flat = {};
    const schemas = {};
    const keyToFeatures = new Map();
    const featureKeys = new Map();
    let defaultsSeeded = false;

    const seedDefaults = () => {
        if (defaultsSeeded) return;
        const defaults = (typeof QOL_DEFAULT_CONFIG === "object" && QOL_DEFAULT_CONFIG) ?
            QOL_DEFAULT_CONFIG :
            Q.defaultConfig;
        if (!defaults || typeof defaults !== "object") return;
        for (const key in defaults) {
            if (Object.prototype.hasOwnProperty.call(defaults, key) && !Object.prototype.hasOwnProperty.call(flat, key)) {
                flat[key] = defaults[key];
            }
        }
        defaultsSeeded = true;
    };

    const bindKey = (featureId, key) => {
        if (!key || typeof key !== "string") return;
        if (!keyToFeatures.has(key)) keyToFeatures.set(key, new Set());
        keyToFeatures.get(key).add(featureId);
        if (!featureKeys.has(featureId)) featureKeys.set(featureId, new Set());
        featureKeys.get(featureId).add(key);
    };

    const normalizeValue = (key, value) => {
        if (typeof value === "boolean") return value ? 1 : 0;
        if (Q.settings?.get?.(key)) {
            const normalized = Q.settings.normalize(key, value);
            if (normalized !== null && normalized !== undefined) return normalized;
        }
        return value;
    };

    const registerSchema = (featureId, schema) => {
        if (typeof featureId !== "string" || !featureId || !schema) return false;
        seedDefaults();
        schemas[featureId] = schema;

        if (schema.enableKey) bindKey(featureId, schema.enableKey);
        if (Array.isArray(schema.enableKeys)) {
            for (const key of schema.enableKeys) bindKey(featureId, key);
        }
        if (Array.isArray(schema.settings)) {
            for (const setting of schema.settings) {
                if (!setting?.key) continue;
                bindKey(featureId, setting.key);
                if (!Object.prototype.hasOwnProperty.call(flat, setting.key) &&
                    Object.prototype.hasOwnProperty.call(setting, "default")) {
                    flat[setting.key] = normalizeValue(setting.key, setting.default);
                }
                if (setting.type === "multitoggle" && Array.isArray(setting.options)) {
                    for (const opt of setting.options) {
                        if (!opt?.key) continue;
                        bindKey(featureId, opt.key);
                        if (!Object.prototype.hasOwnProperty.call(flat, opt.key) &&
                            Object.prototype.hasOwnProperty.call(opt, "default")) {
                            flat[opt.key] = normalizeValue(opt.key, opt.default);
                        }
                    }
                }
            }
        }
        return true;
    };

    const get = (featureId, key) => {
        seedDefaults();
        return flat[key];
    };

    const set = (featureId, key, value) => {
        if (!key || typeof key !== "string") return false;
        seedDefaults();
        const next = normalizeValue(key, value);
        if (Object.is(flat[key], next)) return true;
        flat[key] = next;
        const owners = keyToFeatures.get(key);
        if (owners) {
            const changes = { [key]: next };
            for (const fid of owners) {
                EventBus.emit("config:changed", { featureId: fid, key, value: next, changes });
            }
        } else if (featureId) {
            EventBus.emit("config:changed", { featureId, key, value: next, changes: { [key]: next } });
        }
        return true;
    };

    const loadFromFlat = (flatConfig) => {
        if (!flatConfig || typeof flatConfig !== "object") return;
        seedDefaults();

        const nextFlat = { ...flatConfig };
        delete nextFlat.DEFAULT_HERO;
        if (Object.prototype.hasOwnProperty.call(nextFlat, "AMMO_PANEL_SCALE")) {
            const ammoScale = Number(nextFlat.AMMO_PANEL_SCALE) || 100;
            if (!Object.prototype.hasOwnProperty.call(nextFlat, "AMMO_CURRENT_SCALE")) nextFlat.AMMO_CURRENT_SCALE = ammoScale;
            if (!Object.prototype.hasOwnProperty.call(nextFlat, "AMMO_TOTAL_SCALE")) nextFlat.AMMO_TOTAL_SCALE = ammoScale;
        }

        const dirtyByFeature = new Map();
        for (const key in nextFlat) {
            if (!Object.prototype.hasOwnProperty.call(nextFlat, key)) continue;
            const nextVal = normalizeValue(key, nextFlat[key]);
            if (Object.is(flat[key], nextVal)) continue;
            flat[key] = nextVal;
            const owners = keyToFeatures.get(key);
            if (!owners) continue;
            for (const fid of owners) {
                let changes = dirtyByFeature.get(fid);
                if (!changes) {
                    changes = {};
                    dirtyByFeature.set(fid, changes);
                }
                changes[key] = nextVal;
            }
        }

        for (const [fid, changes] of dirtyByFeature) {
            const keys = Object.keys(changes);
            EventBus.emit("config:changed", {
                featureId: fid,
                key: keys[0],
                value: changes[keys[0]],
                changes
            });
        }
    };

    const view = () => {
        seedDefaults();
        return flat;
    };

    const all = () => {
        seedDefaults();
        return { ...flat };
    };

    const exportToFlat = () => {
        seedDefaults();
        return { ...flat };
    };

    const canonicalSetting = (setting) => {
        if (!setting || typeof setting !== "object") return setting;
        seedDefaults();
        const result = { ...setting };
        if (Object.prototype.hasOwnProperty.call(flat, setting.key)) {
            result.default = flat[setting.key];
        }
        return result;
    };

    const configStoreApi = {
        registerSchema,
        canonicalSetting,
        hasSchema: (featureId) => Object.prototype.hasOwnProperty.call(schemas, featureId),
        getSchema: (featureId) => schemas[featureId] || null,
        get,
        set,
        view,
        all,
        load: loadFromFlat,
        loadFromFlat,
        exportToFlat,
        exportAll: exportToFlat
    };

    Q.core.ConfigStore = configStoreApi;
    Q.core.ConfigAdapter = { loadFromFlat, exportToFlat };
})();
