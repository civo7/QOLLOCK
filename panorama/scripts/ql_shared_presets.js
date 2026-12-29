// Capture each context’s log before other scripts run so Copy Logs can merge both.
(function() {
    var _qolLogBuf = [];
    var _qolLogMax = 1000;
    var _qolOrigMsg = null;
    try {
        if (typeof $ !== "undefined" && $.Msg) {
            _qolOrigMsg = $.Msg;
            $.Msg = function() {
                try {
                    var _s = "";
                    for (var _i = 0; _i < arguments.length; _i++) {
                        if (_i) _s += " ";
                        _s += String(arguments[_i]);
                    }
                    if (_s.indexOf("[QOLLock]") === 0 || _s.indexOf("[QOL ") === 0 || _s.indexOf("[QOL]") === 0) {
                        _qolLogBuf.push(_s);
                        if (_qolLogBuf.length > _qolLogMax) _qolLogBuf.shift();
                    }
                } catch(_ignore) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (_ignore && _ignore.message ? _ignore.message : String(_ignore || ""))); }
                return _qolOrigMsg.apply($, arguments);
            };
        }
    } catch(_e) {
        try { if (_qolOrigMsg) $.Msg = _qolOrigMsg; } catch(_r) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (_r && _r.message ? _r.message : String(_r || ""))); }
        try { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock] $.Msg wrapper failed: " + (_e.message || String(_e))); } catch(_x) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (_x && _x.message ? _x.message : String(_x || ""))); }
    }
    try { __qolLogBuf = _qolLogBuf; } catch(_e) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (_e && _e.message ? _e.message : String(_e || ""))); }
})();

"use strict";

var QOL_SCHEMA_SEMVER = "4.0.5";
var QOL_SCHEMA_WIRE_VERSION = 2;

// Panel attributes share live settings. The storage bridge handles restarts.
var QOL_STORAGE_KEY = "Deadlock_Mod_Settings_v1";
var QOL_USER_EDIT_REV_ATTR = "QOL_USER_EDIT_REV";
var QOL_PANEL_ID_HUD = "Hud";

if (typeof WrapConfigForStorage !== "function") {
    var WrapConfigForStorage = function(config) {
        return JSON.stringify({ schema: QOL_SCHEMA_SEMVER, data: config });
    };
}
if (typeof UnwrapConfigFromStorage !== "function") {
    var UnwrapConfigFromStorage = function(raw) {
        if (!raw || raw === "") return null;
        try {
            var parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && typeof parsed.schema === "string" && typeof parsed.data === "object" && parsed.data !== null) {
                return { config: parsed.data, schema: parsed.schema, isEnveloped: true };
            }
            // Legacy format: the whole object IS the config
            return { config: parsed, schema: null, isEnveloped: false };
        } catch (e) {
            if (typeof $ !== "undefined" && $.Msg) {
                var preview = String(raw || "").substring(0, 120);
                $.Msg("[QOLLock] UnwrapConfigFromStorage: JSON parse failed: " +
                    (e && e.message ? e.message : String(e || "")) +
                    " | raw preview: " + preview + (raw && raw.length > 120 ? "..." : ""));
            }
            return null;
        }
    };
}

var QOL_CODEC = (typeof QOL_CODEC === "object" && QOL_CODEC) ? QOL_CODEC : {};

if (typeof QOL_CODEC.EncodeBase64Raw !== "function") {
    QOL_CODEC.EncodeBase64Raw = function(str) {
        var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
        var encoded = "";
        for (var i = 0; i < str.length; i += 3) {
            var a = str.charCodeAt(i);
            var b = i + 1 < str.length ? str.charCodeAt(i + 1) : NaN;
            var c = i + 2 < str.length ? str.charCodeAt(i + 2) : NaN;
            var b1 = (a >> 2) & 0x3F;
            var b2 = ((a & 0x3) << 4) | ((b >> 4) & 0xF);
            var b3 = ((b & 0xF) << 2) | ((c >> 6) & 0x3);
            var b4 = c & 0x3F;
            if (isNaN(b)) b3 = b4 = 64;
            else if (isNaN(c)) b4 = 64;
            encoded += chars.charAt(b1) + chars.charAt(b2) + chars.charAt(b3) + chars.charAt(b4);
        }
        return encoded;
    };
}

if (typeof QOL_CODEC.DecodeBase64 !== "function") {
    QOL_CODEC.DecodeBase64 = function(str) {
        var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
        var invalid = str.replace(/\s/g, "").replace(/[^A-Za-z0-9\+\/\=]/g, "");
        var decoded = "";
        for (var i = 0; i < invalid.length; i += 4) {
            var b1 = chars.indexOf(invalid.charAt(i));
            var b2 = chars.indexOf(invalid.charAt(i + 1));
            var b3 = chars.indexOf(invalid.charAt(i + 2));
            var b4 = chars.indexOf(invalid.charAt(i + 3));
            var a = (b1 << 2) | (b2 >> 4);
            var b = ((b2 & 15) << 4) | (b3 >> 2);
            var c = ((b3 & 3) << 6) | b4;
            decoded += String.fromCharCode(a);
            if (b3 !== 64) decoded += String.fromCharCode(b);
            if (b4 !== 64) decoded += String.fromCharCode(c);
        }
        return decoded;
    };
}

if (typeof QOL_CODEC.ToBase64Url !== "function") {
    QOL_CODEC.ToBase64Url = function(binaryStr) {
        // JSON uses ASCII escapes so the byte codec preserves all Unicode text.
        if (String(binaryStr).charAt(0) === "{") binaryStr = String(binaryStr).replace(/[^\x00-\x7f]/g, ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
        return QOL_CODEC.EncodeBase64Raw(binaryStr).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    };
}

if (typeof QOL_CODEC.FromBase64Url !== "function") {
    QOL_CODEC.FromBase64Url = function(urlStr) {
        var padded = String(urlStr || "").replace(/-/g, "+").replace(/_/g, "/");
        while (padded.length % 4 !== 0) padded += "=";
        return QOL_CODEC.DecodeBase64(padded);
    };
}

if (typeof QOL_CODEC.GetStepDecimals !== "function") {
    QOL_CODEC.GetStepDecimals = function(step) {
        var s = String(step);
        var idx = s.indexOf(".");
        return idx === -1 ? 0 : s.length - idx - 1;
    };
}

var QOL_SCHEMA_UTILS = (typeof QOL_SCHEMA_UTILS === "object" && QOL_SCHEMA_UTILS) ? QOL_SCHEMA_UTILS : {};

if (typeof QOL_SCHEMA_UTILS.CompareSchemaSemver !== "function") {
    QOL_SCHEMA_UTILS.CompareSchemaSemver = function(a, b) {
        var aa = String(a || "").split(".");
        var bb = String(b || "").split(".");
        for (var i = 0; i < 3; i++) {
            var av = Math.max(0, Math.round(Number(aa[i]) || 0));
            var bv = Math.max(0, Math.round(Number(bb[i]) || 0));
            if (av < bv) return -1;
            if (av > bv) return 1;
        }
        return 0;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeNeutralCampTierConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeNeutralCampTierConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget || {};
        var hasOwn = Object.prototype.hasOwnProperty;
        var tierKeys = ["ENABLE_ONE_TIME_TIER1", "ENABLE_ONE_TIME_TIER2", "ENABLE_ONE_TIME_TIER3"];
        var hasAnyTierInSource = false;
        for (var i = 0; i < tierKeys.length; i++) {
            if (source && hasOwn.call(source, tierKeys[i])) {
                hasAnyTierInSource = true;
                break;
            }
        }

        var legacyEnabled = Number(configTarget.ENABLE_ONE_TIME) === 1 ? 1 : 0;
        for (var j = 0; j < tierKeys.length; j++) {
            var key = tierKeys[j];
            if (hasAnyTierInSource) {
                configTarget[key] = Number(configTarget[key]) === 1 ? 1 : 0;
            } else {
                configTarget[key] = legacyEnabled;
            }
        }
        configTarget.ENABLE_ONE_TIME =
            (configTarget.ENABLE_ONE_TIME_TIER1 === 1 ||
             configTarget.ENABLE_ONE_TIME_TIER2 === 1 ||
             configTarget.ENABLE_ONE_TIME_TIER3 === 1) ? 1 : 0;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeAmmoScaleConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeAmmoScaleConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget || {};
        var hasOwn = Object.prototype.hasOwnProperty;
        var hasLegacyInSource = !!(source && hasOwn.call(source, "AMMO_PANEL_SCALE"));
        var hasCurrentInSource = !!(source && hasOwn.call(source, "AMMO_CURRENT_SCALE"));
        var hasTotalInSource = !!(source && hasOwn.call(source, "AMMO_TOTAL_SCALE"));

        var legacyScale = Number(configTarget.AMMO_PANEL_SCALE);
        if (!isFinite(legacyScale)) legacyScale = 100;
        var currentScale = Number(configTarget.AMMO_CURRENT_SCALE);
        var totalScale = Number(configTarget.AMMO_TOTAL_SCALE);
        if (!isFinite(currentScale)) currentScale = NaN;
        if (!isFinite(totalScale)) totalScale = NaN;

        if (!hasCurrentInSource) {
            if (hasLegacyInSource) currentScale = legacyScale;
            else if (hasTotalInSource) currentScale = totalScale;
        }
        if (!hasTotalInSource) {
            if (hasLegacyInSource) totalScale = legacyScale;
            else if (hasCurrentInSource) totalScale = currentScale;
        }

        if (!isFinite(currentScale)) currentScale = legacyScale;
        if (!isFinite(totalScale)) totalScale = legacyScale;
        if (!isFinite(currentScale)) currentScale = 100;
        if (!isFinite(totalScale)) totalScale = 100;

        currentScale = Math.round(currentScale);
        totalScale = Math.round(totalScale);
        if (currentScale < 50) currentScale = 50;
        if (currentScale > 300) currentScale = 300;
        if (totalScale < 50) totalScale = 50;
        if (totalScale > 300) totalScale = 300;

        configTarget.AMMO_CURRENT_SCALE = currentScale;
        configTarget.AMMO_TOTAL_SCALE = totalScale;
        configTarget.AMMO_PANEL_SCALE = currentScale;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeItemCooldownModeConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeItemCooldownModeConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget || {};
        var hasOwn = Object.prototype.hasOwnProperty;
        var oldYOffsetBase = 30;
        var sourceHasPassiveCooldown = !!(source && hasOwn.call(source, "ENABLE_PASSIVE_COOLDOWN"));
        var sourceHasOldMode = !!(source && hasOwn.call(source, "ENABLE_OLD_ITEM_COOLDOWNS"));

        var oldModeEnabled = Number(configTarget.ENABLE_OLD_ITEM_COOLDOWNS) === 1;
        if (oldModeEnabled && sourceHasOldMode && !sourceHasPassiveCooldown) {
            configTarget.ENABLE_PASSIVE_COOLDOWN = 1;
        }

        // Shared sliders are canonical; derive legacy fields for compatibility/export.
        var passiveSize = Number(configTarget.PASSIVE_COOLDOWN_SIZE);
        if (!isFinite(passiveSize)) passiveSize = 40;
        if (passiveSize < 30) passiveSize = 30;
        if (passiveSize > 60) passiveSize = 60;

        var passiveX = Number(configTarget.PASSIVE_COOLDOWN_X);
        if (!isFinite(passiveX)) passiveX = 0;
        if (passiveX < -50) passiveX = -50;
        if (passiveX > 50) passiveX = 50;

        var passiveY = Number(configTarget.PASSIVE_COOLDOWN_Y);
        if (!isFinite(passiveY)) passiveY = 0;
        if (passiveY < -50) passiveY = -50;
        if (passiveY > 50) passiveY = 50;

        var derivedOldScale = Math.round((passiveSize / 40) * 110);
        if (derivedOldScale < 50) derivedOldScale = 50;
        if (derivedOldScale > 200) derivedOldScale = 200;
        var derivedOldX = Math.round(passiveX * 20);
        if (derivedOldX < -1000) derivedOldX = -1000;
        if (derivedOldX > 1000) derivedOldX = 1000;
        var derivedOldY = Math.round((-passiveY) * 20);
        if (derivedOldY < -1000) derivedOldY = -1000;
        if (derivedOldY > 1000) derivedOldY = 1000;

        if (!hasOwn.call(source, "PASSIVE_COOLDOWN_SIZE") && hasOwn.call(source, "OLD_ITEM_COOLDOWNS_SCALE")) {
            // Legacy migration path if passive size was missing but old scale exists.
            passiveSize = (Number(configTarget.OLD_ITEM_COOLDOWNS_SCALE) / 110) * 40;
            if (!isFinite(passiveSize)) passiveSize = 40;
            if (passiveSize < 30) passiveSize = 30;
            if (passiveSize > 60) passiveSize = 60;
            configTarget.PASSIVE_COOLDOWN_SIZE = Math.round(passiveSize);
            derivedOldScale = Math.round((Number(configTarget.PASSIVE_COOLDOWN_SIZE) / 40) * 110);
            if (derivedOldScale < 50) derivedOldScale = 50;
            if (derivedOldScale > 200) derivedOldScale = 200;
        }

        if (!hasOwn.call(source, "PASSIVE_COOLDOWN_X") && hasOwn.call(source, "OLD_ITEM_COOLDOWNS_X_OFFSET")) {
            passiveX = Number(configTarget.OLD_ITEM_COOLDOWNS_X_OFFSET) / 20;
            if (!isFinite(passiveX)) passiveX = 0;
            if (passiveX < -50) passiveX = -50;
            if (passiveX > 50) passiveX = 50;
            configTarget.PASSIVE_COOLDOWN_X = Math.round(passiveX);
        }

        if (!hasOwn.call(source, "PASSIVE_COOLDOWN_Y") && hasOwn.call(source, "OLD_ITEM_COOLDOWNS_Y_OFFSET")) {
            passiveY = -((Number(configTarget.OLD_ITEM_COOLDOWNS_Y_OFFSET) - oldYOffsetBase) / 20);
            if (!isFinite(passiveY)) passiveY = 0;
            if (passiveY < -50) passiveY = -50;
            if (passiveY > 50) passiveY = 50;
            configTarget.PASSIVE_COOLDOWN_Y = Math.round(passiveY);
        }

        derivedOldX = Math.round(passiveX * 20);
        if (derivedOldX < -1000) derivedOldX = -1000;
        if (derivedOldX > 1000) derivedOldX = 1000;
        derivedOldY = Math.round(((-passiveY) * 20) + oldYOffsetBase);
        if (derivedOldY < -1000) derivedOldY = -1000;
        if (derivedOldY > 1000) derivedOldY = 1000;

        if (configTarget.hasOwnProperty("OLD_ITEM_COOLDOWNS_SCALE")) configTarget.OLD_ITEM_COOLDOWNS_SCALE = derivedOldScale;
        if (configTarget.hasOwnProperty("OLD_ITEM_COOLDOWNS_X_OFFSET")) configTarget.OLD_ITEM_COOLDOWNS_X_OFFSET = derivedOldX;
        if (configTarget.hasOwnProperty("OLD_ITEM_COOLDOWNS_Y_OFFSET")) configTarget.OLD_ITEM_COOLDOWNS_Y_OFFSET = derivedOldY;
    };
}

if (!QOL_SCHEMA_UTILS.ANNOUNCER_VOICE_TOKEN_BY_TYPE || typeof QOL_SCHEMA_UTILS.ANNOUNCER_VOICE_TOKEN_BY_TYPE !== "object") {
    QOL_SCHEMA_UTILS.ANNOUNCER_VOICE_TOKEN_BY_TYPE = {
        0: "Custom_Slot1",
        4: "Beep",
        5: "Custom_Slot2",
        6: "Custom_Slot3",
        7: "Custom_Slot4",
        8: "Custom_Slot5"
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeVoiceTypeValue !== "function") {
    QOL_SCHEMA_UTILS.NormalizeVoiceTypeValue = function(rawValue) {
        var asInt = Math.round(Number(rawValue));
        if (asInt === 3) asInt = 4; // legacy beep index
        if (QOL_SCHEMA_UTILS.ANNOUNCER_VOICE_TOKEN_BY_TYPE.hasOwnProperty(asInt)) return asInt;
        return 0;
    };
}

if (typeof QOL_SCHEMA_UTILS.GetAnnouncerVoiceToken !== "function") {
    QOL_SCHEMA_UTILS.GetAnnouncerVoiceToken = function(rawValue) {
        var normalized = QOL_SCHEMA_UTILS.NormalizeVoiceTypeValue(rawValue);
        return String(QOL_SCHEMA_UTILS.ANNOUNCER_VOICE_TOKEN_BY_TYPE[normalized] || "Custom_Slot1");
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeVoiceVolumeValue !== "function") {
    QOL_SCHEMA_UTILS.NormalizeVoiceVolumeValue = function(rawValue) {
        var asInt = Math.round(Number(rawValue));
        if (!isFinite(asInt)) asInt = 100;
        if (asInt < 0) asInt = 0;
        if (asInt > 100) asInt = 100;
        return asInt;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeBridgeBuffFilterConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeBridgeBuffFilterConfig = function(configTarget) {
        if (!configTarget) return;
        var keys = ["ENABLE_BUFF_SOUND_1", "ENABLE_BUFF_SOUND_2", "ENABLE_BUFF_SOUND_3"];
        var anyEnabled = false;
        for (var i = 0; i < keys.length; i++) {
            var key = keys[i];
            var enabled = Number(configTarget[key]) === 1 ? 1 : 0;
            configTarget[key] = enabled;
            if (enabled === 1) anyEnabled = true;
        }
        if (!anyEnabled) {
            configTarget.ENABLE_BUFF_SOUND_1 = 1;
            configTarget.ENABLE_BUFF_SOUND_2 = 1;
            configTarget.ENABLE_BUFF_SOUND_3 = 1;
        }
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeVoiceTypeConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeVoiceTypeConfig = function(configTarget) {
        if (!configTarget) return;
        configTarget.VOICE_TYPE = QOL_SCHEMA_UTILS.NormalizeVoiceTypeValue(configTarget.VOICE_TYPE);
        configTarget.VOICE_VOLUME = QOL_SCHEMA_UTILS.NormalizeVoiceVolumeValue(configTarget.VOICE_VOLUME);
        QOL_SCHEMA_UTILS.NormalizeBridgeBuffFilterConfig(configTarget);
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeQuickbuyDependencyConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeQuickbuyDependencyConfig = function(configTarget) {
        if (!configTarget) return;
        // Parent-child invariant and legacy migration: older settings UI could
        // persist Enhanced=1 while its parent Quick Buy toggle was disabled.
        // Enhanced is unreachable in that state, so normalize it to 0 on every
        // load/save/import. This is idempotent and leaves valid configs untouched.
        if (Number(configTarget.DISABLE_QUICK_BUY) === 1) {
            configTarget.ENABLE_ENHANCED_QUICKBUY = 0;
        }
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeShopItemNotificationsConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeShopItemNotificationsConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget || {};
        var hasOwn = Object.prototype.hasOwnProperty;
        // One-time migration: old key в†’ new key, only when new key is absent
        if (hasOwn.call(source, "ENABLE_SHOP_CLICK_TO_NOTIFY") &&
            !hasOwn.call(source, "ENABLE_SHOP_ITEM_NOTIFICATIONS")) {
            configTarget.ENABLE_SHOP_ITEM_NOTIFICATIONS = source.ENABLE_SHOP_CLICK_TO_NOTIFY;
        }
        // Keep old key in sync for compact-schema backward compatibility
        configTarget.ENABLE_SHOP_CLICK_TO_NOTIFY = configTarget.ENABLE_SHOP_ITEM_NOTIFICATIONS;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeHealthbarTypeValue !== "function") {
    QOL_SCHEMA_UTILS.NormalizeHealthbarTypeValue = function(rawValue) {
        var asInt = Math.round(Number(rawValue));
        if (asInt !== 1 && asInt !== 2 && asInt !== 3 && asInt !== 4 && asInt !== 5) return 0;
        return asInt;
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeHealthbarTypeConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeHealthbarTypeConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget || {};
        var hasOwn = Object.prototype.hasOwnProperty;
        var hasTypeInSource = !!(source && hasOwn.call(source, "HEALTHBAR_TYPE"));
        var normalizedType = 0;
        if (hasTypeInSource) {
            normalizedType = QOL_SCHEMA_UTILS.NormalizeHealthbarTypeValue(configTarget.HEALTHBAR_TYPE);
        } else {
            var legacyMinimal = Number(configTarget.ENABLE_MINIMALIST_HEALTHBAR) === 1;
            var legacyFg = Number(configTarget.ENABLE_FG_HEALTHBAR) === 1;
            normalizedType = legacyMinimal ? 1 : (legacyFg ? 2 : 0);
        }
        configTarget.HEALTHBAR_TYPE = normalizedType;
        configTarget.ENABLE_MINIMALIST_HEALTHBAR = (normalizedType === 1) ? 1 : 0;
        configTarget.ENABLE_FG_HEALTHBAR = (normalizedType === 2) ? 1 : 0;
    };
}

// в”Ђв”Ђ Healthbar warning threshold normalizer factory (deduplicates 5 near-identical functions)
(function() {
    function _make(thresholdPrefix, legacyKey) {
        return function(configTarget, sourceConfig) {
            if (!configTarget) return;
            var source = sourceConfig || configTarget || {};
            var hasOwn = Object.prototype.hasOwnProperty;
            var thresholdKeys = [thresholdPrefix + "25", thresholdPrefix + "65", thresholdPrefix + "75"];
            var hasAnyThresholdInSource = false;
            for (var i = 0; i < thresholdKeys.length; i++) {
                if (source && hasOwn.call(source, thresholdKeys[i])) {
                    hasAnyThresholdInSource = true;
                    break;
                }
            }
            var legacyEnabled = Number(configTarget[legacyKey]) === 1 ? 1 : 0;
            for (var j = 0; j < thresholdKeys.length; j++) {
                var key = thresholdKeys[j];
                if (hasAnyThresholdInSource) {
                    configTarget[key] = Number(configTarget[key]) === 1 ? 1 : 0;
                } else {
                    configTarget[key] = legacyEnabled;
                }
            }
            configTarget[legacyKey] =
                (configTarget[thresholdKeys[0]] === 1 ||
                 configTarget[thresholdKeys[1]] === 1 ||
                 configTarget[thresholdKeys[2]] === 1) ? 1 : 0;
        };
    }

    if (typeof QOL_SCHEMA_UTILS.NormalizeColorWarningConfig !== "function") {
        QOL_SCHEMA_UTILS.NormalizeColorWarningConfig = _make("ENABLE_COLOR_WARNING_", "ENABLE_COLORED_HEALTHBAR");
    }
    if (typeof QOL_SCHEMA_UTILS.NormalizeEnemyColorWarningConfig !== "function") {
        QOL_SCHEMA_UTILS.NormalizeEnemyColorWarningConfig = _make("ENABLE_ENEMY_COLOR_WARNING_", "ENABLE_ENEMY_COLORED_HEALTHBAR");
    }
    if (typeof QOL_SCHEMA_UTILS.NormalizeAllyColorWarningConfig !== "function") {
        QOL_SCHEMA_UTILS.NormalizeAllyColorWarningConfig = _make("ENABLE_ALLY_COLOR_WARNING_", "ENABLE_ALLY_COLORED_HEALTHBAR");
    }
    if (typeof QOL_SCHEMA_UTILS.NormalizeTopbarEnemyHpWarningConfig !== "function") {
        QOL_SCHEMA_UTILS.NormalizeTopbarEnemyHpWarningConfig = _make("ENABLE_TOPBAR_ENEMY_HP_WARNING_", "ENABLE_TOPBAR_ENEMY_HP_WARNING");
    }
    if (typeof QOL_SCHEMA_UTILS.NormalizeTopbarAllyHpWarningConfig !== "function") {
        QOL_SCHEMA_UTILS.NormalizeTopbarAllyHpWarningConfig = _make("ENABLE_TOPBAR_ALLY_HP_WARNING_", "ENABLE_TOPBAR_ALLY_HP_WARNING");
    }
})();

if (typeof QOL_SCHEMA_UTILS.MigrateSplitZoomKeys !== "function") {
    QOL_SCHEMA_UTILS.MigrateSplitZoomKeys = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        var source = sourceConfig || configTarget;
        var hasOwn = Object.prototype.hasOwnProperty;

        function assignIfMissing(newKey, legacyKey) {
            var hasNewInSource = source && hasOwn.call(source, newKey);
            var hasLegacyInTarget = configTarget[legacyKey] !== undefined && configTarget[legacyKey] !== null;
            if (!hasLegacyInTarget) return;
            if (hasNewInSource && configTarget[newKey] !== undefined && configTarget[newKey] !== null) return;
            configTarget[newKey] = configTarget[legacyKey];
        }

        assignIfMissing("MINIMAP_LARGE_SIZE_ALT", "MINIMAP_LARGE_SIZE");
        assignIfMissing("ZOOM_X_OFFSET_ALT", "ZOOM_X_OFFSET");
        assignIfMissing("ZOOM_Y_OFFSET_ALT", "ZOOM_Y_OFFSET");
        assignIfMissing("MINIMAP_LARGE_SIZE_TAB", "MINIMAP_LARGE_SIZE");
        assignIfMissing("ZOOM_X_OFFSET_TAB", "ZOOM_X_OFFSET");
        assignIfMissing("ZOOM_Y_OFFSET_TAB", "ZOOM_Y_OFFSET");
    };
}

if (typeof QOL_SCHEMA_UTILS.NormalizeDefaultHeroConfig !== "function") {
    QOL_SCHEMA_UTILS.NormalizeDefaultHeroConfig = function(configTarget, sourceConfig) {
        if (!configTarget) return;
        if (Object.prototype.hasOwnProperty.call(configTarget, "DEFAULT_HERO")) {
            delete configTarget.DEFAULT_HERO;
        }
        if (sourceConfig && Object.prototype.hasOwnProperty.call(sourceConfig, "DEFAULT_HERO")) {
            delete sourceConfig.DEFAULT_HERO;
        }
    };
}

var NormalizeDefaultHeroConfig = QOL_SCHEMA_UTILS.NormalizeDefaultHeroConfig;

// Independent current settings catalog. Historical compact tables are import-only.
// Coordinate sanity policy, independent of screen size. 2^20 leaves fractional
// precision for native float layout composition while admitting distant offsets.
var QOL_SETTING_LIMITS = { coordinate: 2 ** 20 };
var QOL_SETTINGS_FIELDS = [
    {"key":"MINIMAP_SMALL_SIZE","min":200,"max":1000,"step":1,"kind":"number","role":"size","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"MINIMAP_BASE_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"MINIMAL_MINIMAP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"MINIMAP_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"MINIMAP_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_MINIMAP_LOCATION","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_location"]},
    {"key":"MINIMAP_LOCATION_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_location"]},
    {"key":"MINIMAP_LOCATION_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_location"]},
    {"key":"MINIMAP_LOCATION_ANGLE","min":-180,"max":180,"step":1,"kind":"number","role":"rotation","unit":"В°","displayFactor":1,"owners":["ql_minimap_location"]},
    {"key":"QUICKBUY_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"QUICKBUY_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"MINIMAP_LOCATION_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_minimap_location"]},
    {"key":"QUICKBUY_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"SHOP_QUICKBUY_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"SHOP_QUICKBUY_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"SHOP_QUICKBUY_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"SHOP_QUICKBUY_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"MINIMAP_LARGE_SIZE","min":400,"max":1200,"step":1,"kind":"number","role":"size","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"ZOOM_X_OFFSET","min":-1000,"max":1000,"step":1,"kind":"number","role":"legacyAlias","unit":"px","displayFactor":1,"owners":[],"aliasOf":["ZOOM_X_OFFSET_ALT","ZOOM_X_OFFSET_TAB"]},
    {"key":"ZOOM_Y_OFFSET","min":-1000,"max":1000,"step":1,"kind":"number","role":"legacyAlias","unit":"px","displayFactor":1,"owners":[],"aliasOf":["ZOOM_Y_OFFSET_ALT","ZOOM_Y_OFFSET_TAB"]},
    {"key":"ENABLE_ALT_ZOOM","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"ALT_ZOOM_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_TAB_ZOOM","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"TAB_ZOOM_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_ONE_TIME","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_INTERVAL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"BRIDGE_BUFF_START","min":0,"max":60,"step":1,"kind":"number","role":"duration","unit":"s","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_AMMO_STATUS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"ENABLE_PASSIVE_COOLDOWN","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_passive_cooldown","ql_sigflash","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"PASSIVE_COOLDOWN_SIZE","min":30,"max":60,"step":1,"kind":"number","role":"referenceSize","unit":"","displayFactor":1,"owners":["ql_passive_cooldown","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"PASSIVE_COOLDOWN_Y","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"%","displayFactor":1,"owners":["ql_passive_cooldown","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"PASSIVE_COOLDOWN_X","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"%","displayFactor":1,"owners":["ql_passive_cooldown","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"PASSIVE_COOLDOWN_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_passive_cooldown","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"ITEM_FILTER_DEF_PASSIVE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"ITEM_FILTER_OFF_PASSIVE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"ITEM_FILTER_DEF_ACTIVE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"ITEM_FILTER_OFF_ACTIVE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"VOICE_TYPE","min":0,"max":8,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_HITSOUND","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_kill_sounds"]},
    {"key":"HITSOUND_TYPE","min":0,"max":5,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Quake 3"],[1,"CoD"],[2,"Minecraft"],[3,"Notes"],[4,"Retro"],[5,"Custom"]],"owners":["ql_hit_kill_sounds"]},
    {"key":"HITSOUND_VOLUME","min":0,"max":100,"step":1,"kind":"number","role":"volume","unit":"%","displayFactor":1,"owners":["ql_hit_kill_sounds"]},
    {"key":"ENABLE_KILLSOUND","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_kill_sounds"]},
    {"key":"KILLSOUND_TYPE","min":0,"max":5,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Quake 3"],[1,"CoD"],[2,"Minecraft"],[3,"Note"],[4,"Retro"],[5,"Custom"]],"owners":["ql_hit_kill_sounds"]},
    {"key":"KILLSOUND_VOLUME","min":0,"max":100,"step":1,"kind":"number","role":"volume","unit":"%","displayFactor":1,"owners":["ql_hit_kill_sounds"]},
    {"key":"ENABLE_COMPASS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_compass"]},
    {"key":"ENABLE_SIMPLIFY_COMPASS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_compass"]},
    {"key":"ENABLE_KEYBOARD_OVERLAY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"ENABLE_FULL_KEYBOARD_LAYOUT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"KEYBOARD_OVERLAY_THEME","min":0,"max":7,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Deadlock"],[1,"Citadel"],[2,"Keystrokes"],[3,"NohBoard"],[4,"KeyViewer"],[5,"Light"],[6,"Outline"],[7,"Minimal"]],"owners":["ql_keyboard"]},
    {"key":"KEYBOARD_OVERLAY_LAYOUT","min":0,"max":2,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Full"],[1,"Compact"],[2,"Grid"]],"owners":["ql_keyboard"]},
    {"key":"KEYBOARD_OVERLAY_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"KEYBOARD_OVERLAY_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"KEYBOARD_OVERLAY_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"ENABLE_MINIMAP_REMINDER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MINIMAP_REMINDER_INTERVAL","min":5,"max":60,"step":1,"kind":"number","role":"duration","unit":"s","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"DISABLE_DAMAGE_REPORT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_report"]},
    {"key":"DISABLE_QUICK_BUY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop","ql_presentation_scale"]},
    {"key":"ENABLE_HUD_SHIFT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"SUPPORT_4_3","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"ENABLE_OBJ_DMG","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"ENABLE_OBJ_MAP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases","ql_topbar"]},
    {"key":"ENABLE_URN_DIFF","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_urn_tracker","ql_recent_purchases"]},
    {"key":"ENABLE_MISSING_HERO","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"ENABLE_CUMULATIVE_DMG","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"ENABLE_SHOP_STATS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_SIMPLIFY_SHOP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"DAMAGE_NUMBER_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_damage_numbers"]},
    {"key":"ENABLE_ZIP_BOOST","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_zipboost"]},
    {"key":"ZIP_BOOST_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_zipboost"]},
    {"key":"ZIP_BOOST_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_zipboost"]},
    {"key":"ENABLE_CLEAN_STACKS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ability_icons"]},
    {"key":"ENABLE_CENTER_ESC","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"HUD_INDICATOR_SIZE","min":10,"max":60,"step":1,"kind":"number","role":"fontSize","unit":"px","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"ENABLE_RED_DIAMOND","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_target_shapes"]},
    {"key":"UNIT_TARGET_SIZE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_target_shapes"]},
    {"key":"UNIT_TARGET_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_target_shapes"]},
    {"key":"ENABLE_HERO_SCENE_PANEL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_HIDE_FAILED_HINT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_cast_failed_hint"]},
    {"key":"ENABLE_BETTER_DISABLED_ABILITIES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_disabled_abilities"]},
    {"key":"ENABLE_HIDE_ABILITY_SUGGESTION","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ability_icons"]},
    {"key":"ENABLE_SIMPLIFY_ABILITY_ICONS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ability_icons"]},
    {"key":"ENABLE_HIDE_BEHAVIOR_SUMMARY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"ENABLE_BUFF_HUD","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_rejuv_hud"]},
    {"key":"ENABLE_REJUV_HUD","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_rejuv_hud"]},
    {"key":"ENABLE_COLORED_HEALTHBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings","ql_healthbar"]},
    {"key":"ENABLE_COMPASS_SPEED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_STRETCH_X","kind":"number","role":"axisScale","unit":"%","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_STRETCH_Y","kind":"number","role":"axisScale","unit":"%","displayFactor":1,"owners":["ql_compass"]},
    {"key":"ZIP_BOOST_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_zipboost"]},
    {"key":"ENABLE_SIMPLIFY_ITEMS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"MINIMAP_LARGE_SIZE_ALT","min":400,"max":1200,"step":1,"kind":"number","role":"size","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"ZOOM_X_OFFSET_ALT","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ZOOM_Y_OFFSET_ALT","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"MINIMAP_LARGE_SIZE_TAB","min":400,"max":1200,"step":1,"kind":"number","role":"size","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"ZOOM_X_OFFSET_TAB","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ZOOM_Y_OFFSET_TAB","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"SUPPORT_16_10","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"DISABLE_SHOP_BLUE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"SHOP_OFFSET_X","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_HIDE_SMALL_NUMBERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"ENABLE_HIDE_MAGAZINE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_PANEL_SCALE","min":50,"max":300,"step":1,"kind":"number","role":"legacyAlias","unit":"%","displayFactor":1,"owners":["ql_ammo"],"aliasOf":"AMMO_CURRENT_SCALE"},
    {"key":"AMMO_PANEL_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_PANEL_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"ENABLE_ON_DEATH_GAMES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ENABLE_RELOAD_COOLDOWN","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"ENABLE_HIDE_RELOAD_ICON","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"ENABLE_HIDE_RELOAD_CIRCLE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"RELOAD_COOLDOWN_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_reload_cooldown"]},
    {"key":"RELOAD_COOLDOWN_SIZE","min":16,"max":60,"step":1,"kind":"number","role":"size","unit":"px","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"TAB_ZOOM_DRAW_OVER_UI","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ALT_ZOOM_DRAW_OVER_UI","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_HIDE_TROOPER_DAMAGE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"MINIMAP_ROTATE_WITH_PLAYER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime","ql_compass","ql_minimap_timers"]},
    {"key":"ENABLE_UNSECURED_SOUL_TIMER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_unsecured_souls_timer"]},
    {"key":"UNSECURED_SOUL_TIMER_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_unsecured_souls_timer"]},
    {"key":"UNSECURED_SOUL_TIMER_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_unsecured_souls_timer"]},
    {"key":"UNSECURED_SOUL_TIMER_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_unsecured_souls_timer"]},
    {"key":"ENABLE_MINIMALIST_HEALTHBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"RELOAD_COOLDOWN_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"RELOAD_COOLDOWN_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_reload_cooldown"]},
    {"key":"UNSECURED_SOULS_HUD_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"UNSECURED_SOULS_HUD_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"UNSECURED_SOULS_HUD_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_better_unsecured_hud"],"displayTransform":"nativeOriginUp"},
    {"key":"ENABLE_BETTER_UNSECURED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"ENABLE_BETTER_UNSECURED_SHOW_ICON_TEXT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"ENABLE_BETTER_UNSECURED_SHOW_ICON","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"ENABLE_BETTER_UNSECURED_SHOW_TEXT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_better_unsecured_hud"]},
    {"key":"ENABLE_ULT_COOLDOWNS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ult_cooldowns","ql_recent_purchases"]},
    {"key":"LANGUAGE","min":0,"max":14,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"owners":["ql_better_builds"]},
    {"key":"MINIMALIST_HEALTHBAR_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"MINIMALIST_HEALTHBAR_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"ENABLE_HIDE_TESTING_TOOLS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"ENABLE_HIDE_COSMETIC_ABILITY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ability_icons"]},
    {"key":"DAMAGE_REPORT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_damage_report"]},
    {"key":"DAMAGE_REPORT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_damage_report"]},
    {"key":"ENABLE_HIDE_AMMO_ALL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"ENABLE_OLD_ITEM_COOLDOWNS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_passive_cooldown","ql_legacy_audio_passive","ql_item_mirror"]},
    {"key":"OLD_ITEM_COOLDOWNS_SCALE","min":50,"max":200,"step":1,"kind":"number","role":"legacyAlias","unit":"%","displayFactor":1,"owners":[],"aliasOf":"PASSIVE_COOLDOWN_SIZE"},
    {"key":"OLD_ITEM_COOLDOWNS_X_OFFSET","min":-1000,"max":1000,"step":1,"kind":"number","role":"legacyAlias","unit":"px","displayFactor":1,"owners":[],"aliasOf":"PASSIVE_COOLDOWN_X"},
    {"key":"OLD_ITEM_COOLDOWNS_Y_OFFSET","min":-1000,"max":1000,"step":1,"kind":"number","role":"legacyAlias","unit":"px","displayFactor":1,"owners":[],"aliasOf":"PASSIVE_COOLDOWN_Y"},
    {"key":"ENABLE_LANE_WITH_PARTY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_lane_with_party"]},
    {"key":"ENABLE_ONE_TIME_TIER1","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_ONE_TIME_TIER2","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_ONE_TIME_TIER3","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_FG_HEALTHBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"HEALTHBAR_TYPE","min":0,"max":5,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Default"],[1,"Minimalist"],[2,"Fighting Game"],[3,"Klutz's Bar"],[4,"Budhud"],[5,"Minecraft"]],"owners":["ql_healthbar"]},
    {"key":"ENABLE_COLOR_WARNING_25","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings","ql_healthbar"]},
    {"key":"ENABLE_COLOR_WARNING_65","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings","ql_healthbar"]},
    {"key":"ENABLE_COLOR_WARNING_75","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings","ql_healthbar"]},
    {"key":"MINIMAP_MID_BOSS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_MID_BOSS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_MID_BOSS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_MID_BOSS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"","displayFactor":100,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BUFF_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BUFF_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BUFF_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BUFF_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"","displayFactor":100,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_LEFT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_LEFT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_LEFT_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_LEFT_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"","displayFactor":100,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_RIGHT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_RIGHT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_RIGHT_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"MINIMAP_BRIDGE_RIGHT_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"","displayFactor":100,"owners":["ql_minimap_timers"]},
    {"key":"ENABLE_MINIMAP_BUFF_TIMER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"ENABLE_MINIMAP_REJUV_TIMER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_rejuv_hud","ql_minimap_timers"]},
    {"key":"AMMO_CURRENT_SCALE","kind":"number","role":"fontScale","unit":"%","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_TOTAL_SCALE","kind":"number","role":"fontScale","unit":"%","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"ENABLE_IMPROVED_HINT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_target_shapes"]},
    {"key":"ENABLE_NICKNAMES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_nicknames"]},
    {"key":"MINIMAL_MINIMAP_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_DAMAGE_FOUNTAIN","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"DAMAGE_FOUNTAIN_SIZE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_damage_numbers"]},
    {"key":"PLAYER_HEALTHBAR_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"PLAYER_HEALTHBAR_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"PLAYER_HEALTHBAR_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"PLAYER_HEALTHBAR_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_healthbar"]},
    {"key":"VOICE_VOLUME","min":0,"max":100,"step":1,"kind":"number","role":"volume","unit":"%","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_BUFF_SOUND_1","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_BUFF_SOUND_2","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_BUFF_SOUND_3","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_ENEMY_COLORED_HEALTHBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings"]},
    {"key":"ENABLE_ENEMY_COLOR_WARNING_25","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_ENEMY_COLOR_WARNING_65","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_ENEMY_COLOR_WARNING_75","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ON_DEATH_GAME_MINESWEEPER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ON_DEATH_GAME_BLACKJACK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ON_DEATH_GAME_FLAPPY_BAT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ON_DEATH_GAME_GRAVES_TRAINER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ON_DEATH_GAME_ZERGGY_MANIA","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ON_DEATH_GAME_WHACK_A_REM","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_on_death_arcade"]},
    {"key":"ENABLE_CENTER_FRIENDS_LIST","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"ENABLE_GAME_AUDIO","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"GAME_DEFAULT_DIFFICULTY","min":0,"max":2,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_STATLOCKER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_statlocker"]},
    {"key":"CHAT_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_chat_geometry"]},
    {"key":"CHAT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_chat_geometry"]},
    {"key":"CHAT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_chat_geometry"]},
    {"key":"ENABLE_CHAT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_chat_geometry"]},
    {"key":"ENABLE_LEGACY_COOLDOWNS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls","ql_legacy_audio_passive"]},
    {"key":"MINIMAP_FLIP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime","ql_compass"]},
    {"key":"ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_timers"]},
    {"key":"ENABLE_IMAGES_IN_CHAT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_chat_images"]},
    {"key":"ENABLE_MINECRAFT_HEALTH_NUMBERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"DISABLE_PLAYER_NAME_BLUR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"ENABLE_TOPBAR_ENEMY_HP_WARNING","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"ENABLE_TOPBAR_ENEMY_HP_WARNING_25","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_TOPBAR_ENEMY_HP_WARNING_65","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_TOPBAR_ENEMY_HP_WARNING_75","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_TOPBAR_ALLY_HP_WARNING","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"ENABLE_TOPBAR_ALLY_HP_WARNING_25","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_TOPBAR_ALLY_HP_WARNING_65","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_TOPBAR_ALLY_HP_WARNING_75","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar","ql_color_warnings"]},
    {"key":"ENABLE_COMBAT_INDICATOR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_combat_indicator"]},
    {"key":"TOP_BAR_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_topbar"]},
    {"key":"TOP_BAR_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"TOP_BAR_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"BOTTOM_BAR_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_bottom_bar"]},
    {"key":"BOTTOM_BAR_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"BOTTOM_BAR_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"SHOP_OFFSET_Y","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"SHOP_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_heroshop"]},
    {"key":"HUD_TOP_BAR_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_topbar"]},
    {"key":"HUD_BOTTOM_BAR_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"HUD_ITEMS_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_items"]},
    {"key":"HUD_SOULS_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_souls"]},
    {"key":"HUD_SHOP_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ITEMS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_items"]},
    {"key":"ITEMS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_items"]},
    {"key":"ITEMS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_items"]},
    {"key":"SOULS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_souls"]},
    {"key":"SOULS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_souls"]},
    {"key":"SOULS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_souls"]},
    {"key":"ENABLE_MINIMAP_CRATE_OVERLAY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_SIMPLIFY_SHOP_STATS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_ENHANCED_QUICKBUY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_SHOP_CLICK_TO_NOTIFY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_SHOP_RECENT_PURCHASES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases","ql_heroshop"]},
    {"key":"ENABLE_MINIMAP_REM_TUNNELS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"MINIMAP_REM_TUNNELS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_MINIMAP_ELEVATION_MARKERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_MINIMAP_HERO_HEALTH","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_hero_health"]},
    {"key":"MINIMAP_HERO_HEALTH_STYLE","min":0,"max":2,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Bar"],[1,"Ring"],[2,"Colored Bar"]],"owners":["ql_minimap_hero_health"]},
    {"key":"TOP_BAR_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_topbar"]},
    {"key":"BOTTOM_BAR_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_bottom_bar"]},
    {"key":"SHOP_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_heroshop"]},
    {"key":"SHOP_STATS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"SHOP_STATS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"SHOP_STATS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"SHOP_STATS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_heroshop"]},
    {"key":"ENABLE_ALT_ZOOM_REM_TUNNELS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"ALT_ZOOM_REM_TUNNELS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_TAB_ZOOM_REM_TUNNELS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"TAB_ZOOM_REM_TUNNELS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_minimap_runtime"]},
    {"key":"ENABLE_DAMAGE_IMPACT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_impact"]},
    {"key":"DAMAGE_IMPACT_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_damage_impact"]},
    {"key":"DAMAGE_IMPACT_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_damage_impact"]},
    {"key":"DAMAGE_IMPACT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_damage_impact"]},
    {"key":"DAMAGE_IMPACT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_damage_impact"]},
    {"key":"SETTINGS_THEME","min":0,"max":6,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"owners":[]},
    {"key":"ITEMS_WASH_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_items"]},
    {"key":"PLAYER_HEALTHBAR_ACCENT_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_healthbar"]},
    {"key":"BOTTOM_BAR_WASH_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"KEYBOARD_OVERLAY_WASH_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_keyboard"]},
    {"key":"STAMINA_CHARGE_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_stamina"]},
    {"key":"ENABLE_CUSTOM_HITMARKER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"ENABLE_CUSTOM_HITMARKER_SHADOW","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"ENABLE_CUSTOM_HITMARKER_HIDE_GLOW","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SIZE","min":4,"max":40,"step":1,"kind":"number","role":"distance","unit":"px","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_CRIT_SIZE","min":4,"max":40,"step":1,"kind":"number","role":"distance","unit":"px","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_THICKNESS","min":1,"max":8,"step":1,"kind":"number","role":"distance","unit":"px","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_OFFSET","min":4,"max":40,"step":1,"kind":"number","role":"distance","unit":"px","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_CRIT_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"ENABLE_CUSTOM_HITMARKER_SWAY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_ANGLE","min":0,"max":15,"step":0.5,"kind":"number","role":"rotation","unit":"°","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_DISTANCE","min":0,"max":12,"step":0.5,"kind":"number","role":"distance","unit":"px","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_DURATION","min":0.15,"max":1.2,"step":0.01,"kind":"number","role":"duration","unit":"s","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_SPEED","min":1,"max":8,"step":0.1,"kind":"number","role":"duration","unit":"Hz","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER","min":1,"max":3,"step":0.05,"kind":"number","role":"count","unit":"×","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_hit_marker"]},
    {"key":"AMMO_CURRENT_FONT_STYLE","min":0,"max":2,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Default"],[1,"Stylized Ammo"],[2,"Legacy"]],"owners":["ql_ammo"]},
    {"key":"AMMO_TOTAL_FONT_STYLE","min":0,"max":4,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Default"],[1,"Stylized Ammo"],[2,"Stylized Alt"],[3,"Legacy"],[4,"Legacy Alt"]],"owners":["ql_ammo"]},
    {"key":"AMMO_TEXT_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"STAMINA_CHARGE_ANGLE","min":0,"max":360,"step":1,"kind":"number","role":"rotation","unit":"В°","displayFactor":1,"owners":["ql_stamina"],"displayTransform":"nativeAngleDelta"},
    {"key":"ENABLE_CLEAN_DAMAGE_INDICATORS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_damage_numbers"]},
    {"key":"MINIMAP_ICON_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_minimap_runtime"]},
    {"key":"RECENT_PURCHASES_QUICK_MAX","min":1,"max":5,"step":1,"kind":"number","role":"count","unit":"","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_DISPLAY_SEC","min":3,"max":15,"step":1,"kind":"number","role":"duration","unit":"s","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_REJUV","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_SCOREBOARD","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_QUICK_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_PANEL_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_PANEL_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_PANEL_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":100,"owners":["ql_recent_purchases"]},
    {"key":"ENABLE_SHOW_BUILD_ID","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_show_build_id"]},
    {"key":"ENABLE_BETTER_BUILDS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_better_builds"]},
    {"key":"ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_active_item_slots"]},
    {"key":"ACTIVE_ITEM_SLOTS","kind":"text","role":"text","unit":"","displayFactor":1,"owners":["ql_active_item_slots"]},
    {"key":"ACTIVE_ITEM_SLOTS_REPLACE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_active_item_slots"]},
    {"key":"ENABLE_SHOW_BUILD_ID_TITLE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_show_build_id"]},
    {"key":"ENABLE_DL4D_REMINDERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"DL4D_VOLUME","min":0,"max":100,"step":1,"kind":"number","role":"volume","unit":"%","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_SMALL_CAMPS_BOXES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_RUNE_MELEE_TROOPERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_MEDIUM_CAMPS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_BIG_CAMPS_SINNERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_MIDBOSS_URN_GOLD_RUNE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_LANE_GUARDIAN_WEAK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_RUNE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_WALKER_WEAK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_RUNE_FAST_TROOPERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_RUNE_GOLD_BUFFS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"MUTE_DL4D_RUNE_TROOPERS20_HP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_CAPTIONS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_SMALL_CAMPS_BOXES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_RUNE_MELEE_TROOPERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_MEDIUM_CAMPS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_BIG_CAMPS_SINNERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_MIDBOSS_URN_GOLD_RUNE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_LANE_GUARDIAN_WEAK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_RUNE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_WALKER_WEAK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_RUNE_FAST_TROOPERS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_RUNE_GOLD_BUFFS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_DL4D_RUNE_TROOPERS20_HP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_legacy_audio_passive"]},
    {"key":"ENABLE_QUICKBUY_CLICK_TO_NOTIFY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"RECENT_PURCHASES_QUICK_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_recent_purchases"]},
    {"key":"RECENT_PURCHASES_PANEL_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_recent_purchases"]},
    {"key":"ENHANCED_QUICKBUY_COUNT","min":1,"max":5,"step":1,"kind":"number","role":"count","unit":"","displayFactor":1,"owners":["ql_heroshop"]},
    {"key":"ENABLE_HERO_PURCHASE_POPUPS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"ENABLE_SHOP_ITEM_NOTIFICATIONS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_recent_purchases"]},
    {"key":"ENABLE_ALLY_COLORED_HEALTHBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_color_warnings"]},
    {"key":"ENABLE_ALLY_COLOR_WARNING_25","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_ALLY_COLOR_WARNING_65","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_ALLY_COLOR_WARNING_75","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_PERF_DEBUG","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_perf"]},
    {"key":"ENABLE_PERF_DEBUG_DETAIL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_perf"]},
    {"key":"ENABLE_PERF_OVERLAY","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_perf"]},
    {"key":"PERF_ALERT_THRESHOLD_MS","min":1,"max":50,"step":1,"kind":"number","role":"duration","unit":"ms","displayFactor":1,"owners":[]},
    {"key":"PERF_OVERLAY_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_perf"]},
    {"key":"ENABLE_SPECIALS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"DRAG_ENABLED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"AUTO_SAVE_CHANGES","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"UNIT_TARGET_HINT_SIZE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_target_shapes"]},
    {"key":"SHOW_RANK","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"SHOW_RANK_TOPBAR","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"SHOW_RANK_TEAM_AVERAGE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"TEAM_AVERAGE_RANK_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"TEAM_AVERAGE_RANK_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"TEAM_AVERAGE_RANK_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_showrank"]},
    {"key":"COMPASS_SPEED_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_compass"]},
    {"key":"COMPASS_SPEED_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_compass"]},
    {"key":"ENABLE_MINIMALISTIC_PAUSE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_URN_TIMER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_urn_timer"]},
    {"key":"AMMO_CLIP_ANGLE","min":0,"max":360,"step":1,"kind":"number","role":"rotation","unit":"В°","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_VISUAL_STYLE","min":0,"max":1,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Default"],[1,"Flat Bar"]],"owners":["ql_ammo"]},
    {"key":"AMMO_VISUAL_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_VISUAL_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_VISUAL_COLOR","min":0,"max":33554431,"step":1,"kind":"color","role":"color","unit":"","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_VISUAL_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"ENABLE_CROSSHAIR_STATS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_DEBUFFS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_BUFFS","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_crosshair_stats"]},
    {"key":"ENABLE_STATS_POSITION","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_stats_position"]},
    {"key":"STATS_POSITION_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_stats_position"]},
    {"key":"STATS_POSITION_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_stats_position"]},
    {"key":"STATS_POSITION_HIDE_NORMAL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_stats_position"]},
    {"key":"STATS_POSITION_HIDE_SCOREBOARD","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_stats_position"]},
    {"key":"CROSSHAIR_STATS_SHOW_FIRERATE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_MOVESPEED","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_HEALAMP","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_BULLETRESIST","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_TECHRESIST","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_TECHLIFESTEAL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_WEAPONPOWER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_SPIRIT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_RANGE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_DURATION","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_CLIPSIZE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"CROSSHAIR_STATS_SHOW_REGEN","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_crosshair_stats"]},
    {"key":"MINIMAP_FIXED_ICON_SIZE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_minimap_runtime","ql_minimap_timers"]},
    {"key":"ACTIVE_ITEMS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"ACTIVE_ITEMS_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"ACTIVE_ITEMS_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_bottom_bar"]},
    {"key":"SOULS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"ITEMS_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"STAMINA_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"STATS_POSITION_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"COMPASS_SPEED_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"AMMO_HUD_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_CURRENT_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_CURRENT_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_MAX_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AMMO_MAX_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_ammo"]},
    {"key":"AP_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"AP_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"AP_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"STAMINA_X_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"STAMINA_Y_OFFSET","min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"kind":"number","role":"position","unit":"px","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"DAMAGE_REPORT_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"ACTIVE_ITEMS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_bottom_bar"]},
    {"key":"AP_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"AMMO_HUD_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_ammo"]},
    {"key":"STAMINA_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"STATS_POSITION_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"COMPASS_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"COMPASS_SPEED_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"ZIP_BOOST_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_zipboost"]},
    {"key":"UNSECURED_SOUL_TIMER_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_unsecured_souls_timer"]},
    {"key":"UNSECURED_SOULS_HUD_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_better_unsecured_hud"]},
    {"key":"KEYBOARD_OVERLAY_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_presentation_scale"]},
    {"key":"DAMAGE_REPORT_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_damage_report"]},
    {"key":"CHAT_OPACITY","min":0,"max":1,"step":0.01,"kind":"number","role":"opacity","unit":"%","displayFactor":100,"owners":["ql_chat_geometry"]},
    {"key":"QOLLOCK_DEV_CORE_ROOT_TEST_MODE","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":[]},
    {"key":"DEFAULT_HERO","kind":"text","role":"text","unit":"","displayFactor":1,"owners":[]},
    {"key":"ACTIVE_PRESET_NAME","kind":"text","role":"text","unit":"","displayFactor":1,"owners":[]},
    {"key":"ENABLE_MINIMAP_TOUGH_CRATES","kind":"toggle","role":"toggle","unit":"","displayFactor":1,"min":0,"max":1,"step":1,"owners":["ql_minimap_loot"]},
    {"key":"ENABLE_MINIMAP_HEALING_SNACKS","kind":"toggle","role":"toggle","unit":"","displayFactor":1,"min":0,"max":1,"step":1,"owners":["ql_minimap_loot"]},
    {"key":"ENABLE_MINIMAP_STATUES","kind":"toggle","role":"toggle","unit":"","displayFactor":1,"min":0,"max":1,"step":1,"owners":["ql_minimap_loot"]},
    {"key":"MINIMAP_CAMP_NAMES","kind":"number","role":"enum","unit":"","displayFactor":1,"min":0,"max":2,"step":1,"owners":["ql_minimap_loot"]},
    {"key":"MINIMAP_LOOT_MARKER_SCALE","kind":"number","role":"size","unit":"%","displayFactor":1,"min":50,"max":150,"step":25,"owners":["ql_minimap_loot","ql_minimap_runtime"]},
    {"key":"MINIMAP_LOOT_OPACITY","kind":"number","role":"opacity","unit":"%","displayFactor":100,"min":0,"max":1,"step":0.01,"owners":["ql_minimap_loot","ql_minimap_runtime"]},
    {"key":"STATS_LIST_X_OFFSET","kind":"number","role":"position","unit":"px","displayFactor":1,"min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"owners":["ql_presentation_scale"]},
    {"key":"STATS_LIST_Y_OFFSET","kind":"number","role":"position","unit":"px","displayFactor":1,"min":-QOL_SETTING_LIMITS.coordinate,"max":QOL_SETTING_LIMITS.coordinate,"step":1,"owners":["ql_presentation_scale"]},
    {"key":"STATS_LIST_SCALE","kind":"number","role":"scale","unit":"%","displayFactor":1,"owners":["ql_presentation_scale"]},
    {"key":"STATS_LIST_OPACITY","kind":"number","role":"opacity","unit":"%","displayFactor":100,"min":0,"max":1,"step":0.01,"owners":["ql_presentation_scale"]},
    {"key":"ENABLE_UPDATE_CHECKER","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_ui_controls"]},
    {"key":"ENABLE_HUD_RATE_LIMIT","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_optimization"]},
    {"key":"HUD_RATE_TOP_BAR","min":0,"max":3,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Off"],[1,"15 Hz"],[2,"30 Hz"],[3,"60 Hz"]],"owners":["ql_optimization"]},
    {"key":"HUD_RATE_LOWER_HUD","min":0,"max":3,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Off"],[1,"15 Hz"],[2,"30 Hz"],[3,"60 Hz"]],"owners":["ql_optimization"]},
    {"key":"HUD_RATE_MINIMAP","min":0,"max":3,"step":1,"kind":"number","role":"enum","unit":"","displayFactor":1,"options":[[0,"Off"],[1,"15 Hz"],[2,"30 Hz"],[3,"60 Hz"]],"owners":["ql_optimization"]},
    {"key":"ENABLE_LAZY_STATS_PANEL","min":0,"max":1,"step":1,"kind":"toggle","role":"toggle","unit":"","displayFactor":1,"owners":["ql_optimization"]}
];

QOL_CODEC.SerializeSettings = config => WrapConfigForStorage(Object.assign({}, QOL_DEFAULT_CONFIG, QOL_CODEC.ReadSettingsEnvelope(WrapConfigForStorage(config))));

QOL_CODEC.ReadSettingsEnvelope = function(raw, expectedSemver) {
    const envelope = UnwrapConfigFromStorage(raw);
    if (!envelope || !envelope.isEnveloped || envelope.schema !== QOL_SCHEMA_SEMVER ||
        (expectedSemver && envelope.schema !== expectedSemver) || Array.isArray(envelope.config)) {
        throw new Error("Invalid settings envelope");
    }
    const config = {};
    for (const key of Object.keys(envelope.config)) {
        if (!Object.prototype.hasOwnProperty.call(QOL_DEFAULT_CONFIG, key)) continue;
        const value = envelope.config[key];
        if (value === null || typeof value === "object" || (typeof value === "number" && !Number.isFinite(value))) {
            throw new Error("Invalid settings envelope value");
        }
        const normalized = QOL.settings ? QOL.settings.normalize(key, value) : value;
        if (normalized === null) throw new Error("Invalid settings envelope value");
        config[key] = normalized;
    }
    if (!Object.keys(config).length) throw new Error("Empty settings envelope");
    return config;
};

QOL_CODEC.DeserializeSettings = (raw, expectedSemver) => String(raw).charAt(0) === "{"
    ? QOL_CODEC.ReadSettingsEnvelope(String(raw), expectedSemver)
    : QOL_CODEC.DeserializeLegacySettings(String(raw), expectedSemver);

var QOL = (typeof QOL !== "undefined") ? QOL : {};

// Attach QOL_UTILS (loaded before us by ql_utils.js) to the namespace
if (typeof QOL_UTILS !== "undefined") {
    QOL.utils = QOL_UTILS;
}

if (typeof QOL_DEFAULT_CONFIG === "object") QOL.defaultConfig = QOL_DEFAULT_CONFIG;
if (typeof QOL_PRESETS === "object") QOL.presets = QOL_PRESETS;
if (typeof QOL_SCHEMA_SEMVER === "string") QOL.schemaSemver = QOL_SCHEMA_SEMVER;
QOL.settingsFields = QOL_SETTINGS_FIELDS;
QOL.settingLimits = QOL_SETTING_LIMITS;
if (typeof QOL_CODEC === "object") QOL.codec = QOL_CODEC;

try { if (typeof window !== "undefined") window.QOL = QOL; } catch(e) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (e && e.message ? e.message : String(e || ""))); }
try { if (typeof globalThis !== "undefined") globalThis.QOL = QOL; } catch(e) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (e && e.message ? e.message : String(e || ""))); }

var QOL_DumpDiagnostics = function(snapshot) {
    var lines = [];
    lines.push("=== QOLLOCK Diagnostics ===");
    lines.push("Version: " + (typeof MOD_DISPLAY_VERSION !== "undefined" ? MOD_DISPLAY_VERSION : "?"));
    lines.push("Schema: " + (typeof QOL_SCHEMA_SEMVER !== "undefined" ? QOL_SCHEMA_SEMVER : "?"));
    lines.push("");

    let _diag = snapshot;
    if (!_diag) {
        const hud = QOL.core.panel.findHud();
        const raw = QOL.bridge.readAttr(hud, "QOL_Diag", "");
        if (raw) {
            try { _diag = JSON.parse(raw); }
            catch (error) { $.Msg("[QOLLock] Invalid HUD diagnostics: " + error.message); }
        }
    }

    if (_diag) {
        var _enabledList = Array.isArray(_diag.enabled) ? _diag.enabled : [];
        var _enabledSet = {};
        for (var _ei = 0; _ei < _enabledList.length; _ei++) { _enabledSet[_enabledList[_ei]] = true; }
        lines.push("--- Feature Manifests (" + (_diag.features ? _diag.features.length : 0) + " registered, " + _enabledList.length + " enabled) ---");
        if (_diag.features) {
            for (var _fi = 0; _fi < _diag.features.length; _fi++) {
                var _fid = _diag.features[_fi];
                var _fstatus = _enabledSet[_fid] ? "ON " : "OFF";
                var _ferr = (_diag.errors && _diag.errors[_fid]) ? (" (" + _diag.errors[_fid] + " errors)") : "";
                lines.push("  " + _fstatus + " " + _fid + _ferr);
            }
        }
        lines.push("");
        lines.push("--- Auto-Disabled Features ---");
        if (_diag.disabled && _diag.disabled.length > 0) {
            for (var _di = 0; _di < _diag.disabled.length; _di++) {
                var _dn = _diag.disabled[_di];
                var _dc = (_diag.errors && _diag.errors[_dn]) ? (" (" + _diag.errors[_dn] + " errors)") : "";
                lines.push("  " + _dn + _dc);
            }
        } else {
            lines.push("  (none)");
        }
        lines.push("");
        // Merge HUD-side logs (from panel attribute) with settings-side logs
        // (from local __qolLogBuf, captured by the $.Msg wrapper in this file).
        var _allLogs = [];
        if (_diag.logs && _diag.logs.length > 0) {
            for (var _li = 0; _li < _diag.logs.length; _li++) { _allLogs.push(_diag.logs[_li]); }
        }
        try {
            if (typeof __qolLogBuf !== "undefined" && __qolLogBuf && __qolLogBuf.length > 0) {
                for (var _lj = 0; _lj < __qolLogBuf.length; _lj++) {
                    var _entry = __qolLogBuf[_lj];
                    if (_allLogs.indexOf(_entry) === -1) _allLogs.push(_entry);
                }
            }
        } catch(e) { if (typeof $ !== "undefined" && $.Msg) $.Msg("[QOLLock][WARN][presets] op failed: " + (e && e.message ? e.message : String(e || ""))); }
        lines.push("--- QOL Console Logs (" + _allLogs.length + " messages) ---");
        if (_allLogs.length > 0) {
            for (var _lk = 0; _lk < _allLogs.length; _lk++) {
                lines.push(_allLogs[_lk]);
            }
        } else {
            lines.push("  (no logs captured yet)");
        }
    } else {
        lines.push("--- HUD Runtime State ---");
        lines.push("  (no HUD snapshot available)");
    }
    return lines.join("\n");
};
if (typeof QOL_DumpDiagnostics === "function") QOL.dumpDiagnostics = QOL_DumpDiagnostics;

var QOL_DEFAULT_CONFIG = {
    QOLLOCK_DEV_CORE_ROOT_TEST_MODE: 0,
    SHOW_RANK: 0,
    SHOW_RANK_TOPBAR: 1,
    SHOW_RANK_TEAM_AVERAGE: 0,
    TEAM_AVERAGE_RANK_X_OFFSET: 0,
    TEAM_AVERAGE_RANK_Y_OFFSET: 0,
    TEAM_AVERAGE_RANK_SCALE: 100,
    SETTINGS_THEME: 0,
    MINIMAP_SMALL_SIZE: 400,
    MINIMAP_FIXED_ICON_SIZE: 0,
        MINIMAP_BASE_OPACITY: 1.0,
        MINIMAL_MINIMAP: 0,
        MINIMAL_MINIMAP_OPACITY: 0.9,
        MINIMAP_FLIP: 0,
        MINIMAP_ROTATE_WITH_PLAYER: 0,
        ENABLE_MINIMAP_BUFF_TIMER: 0,
        MINIMAP_MID_BOSS_X_OFFSET: 32,
        MINIMAP_MID_BOSS_Y_OFFSET: -3,
        MINIMAP_MID_BOSS_SCALE: 100,
        MINIMAP_MID_BOSS_OPACITY: 1,
        MINIMAP_BUFF_X_OFFSET: -23,
        MINIMAP_BUFF_Y_OFFSET: -3,
        MINIMAP_BUFF_SCALE: 100,
        MINIMAP_BUFF_OPACITY: 1,
        MINIMAP_BRIDGE_LEFT_X_OFFSET: 0,
        MINIMAP_BRIDGE_LEFT_Y_OFFSET: 0,
        MINIMAP_BRIDGE_LEFT_SCALE: 100,
        MINIMAP_BRIDGE_LEFT_OPACITY: 1,
        MINIMAP_BRIDGE_RIGHT_X_OFFSET: 0,
        MINIMAP_BRIDGE_RIGHT_Y_OFFSET: 0,
        MINIMAP_BRIDGE_RIGHT_SCALE: 100,
        MINIMAP_BRIDGE_RIGHT_OPACITY: 1,
        ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE: 0,
        ENABLE_MINIMAP_REJUV_TIMER: 0,
        ENABLE_MINIMAP_TOUGH_CRATES: 0,
        ENABLE_MINIMAP_HEALING_SNACKS: 0,
        ENABLE_MINIMAP_STATUES: 0,
        MINIMAP_CAMP_NAMES: 0,
        MINIMAP_LOOT_MARKER_SCALE: 100,
        MINIMAP_LOOT_OPACITY: 1,
        ENABLE_MINIMAP_CRATE_OVERLAY: 0,
        ENABLE_MINIMAP_REM_TUNNELS: 0,
        MINIMAP_REM_TUNNELS_OPACITY: 0.75,
        ENABLE_MINIMAP_ELEVATION_MARKERS: 0,
        ENABLE_MINIMAP_HERO_HEALTH: 0,
        MINIMAP_HERO_HEALTH_STYLE: 0,
        MINIMAP_ICON_COLOR: 0,
        ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS: 0,
        MINIMAP_X_OFFSET: 0,
        MINIMAP_Y_OFFSET: 0,
        ENABLE_MINIMAP_LOCATION: 1,
        MINIMAP_LOCATION_X_OFFSET: 0,
        MINIMAP_LOCATION_Y_OFFSET: 0,
        MINIMAP_LOCATION_ANGLE: -30,
        QUICKBUY_X_OFFSET: 0,
        QUICKBUY_Y_OFFSET: 0,
        MINIMAP_LOCATION_SCALE: 100,
        QUICKBUY_SCALE: 100,
        SHOP_QUICKBUY_X_OFFSET: 0,
        SHOP_QUICKBUY_Y_OFFSET: 0,
        SHOP_QUICKBUY_SCALE: 100,
        SHOP_QUICKBUY_OPACITY: 1,
        MINIMAP_LARGE_SIZE: 750,
        ZOOM_X_OFFSET: 0,
        ZOOM_Y_OFFSET: 0,
        MINIMAP_LARGE_SIZE_ALT: 750,
        ZOOM_X_OFFSET_ALT: 0,
        ZOOM_Y_OFFSET_ALT: 0,
        MINIMAP_LARGE_SIZE_TAB: 750,
        ZOOM_X_OFFSET_TAB: 0,
        ZOOM_Y_OFFSET_TAB: 0,
        ENABLE_ALT_ZOOM: 0,
        ALT_ZOOM_OPACITY: 0.95,
        ALT_ZOOM_DRAW_OVER_UI: 0,
        ENABLE_ALT_ZOOM_REM_TUNNELS: 0,
        ALT_ZOOM_REM_TUNNELS_OPACITY: 0.75,
        ENABLE_TAB_ZOOM: 0,
        TAB_ZOOM_OPACITY: 0.70,
        TAB_ZOOM_DRAW_OVER_UI: 0,
        ENABLE_TAB_ZOOM_REM_TUNNELS: 0,
        TAB_ZOOM_REM_TUNNELS_OPACITY: 0.75,
        ENABLE_ONE_TIME: 0,
        ENABLE_ONE_TIME_TIER1: 0,
        ENABLE_ONE_TIME_TIER2: 0,
        ENABLE_ONE_TIME_TIER3: 0,
        ENABLE_INTERVAL: 0,
        ENABLE_BUFF_SOUND_1: 1,
        ENABLE_BUFF_SOUND_2: 1,
        ENABLE_BUFF_SOUND_3: 1,
        BRIDGE_BUFF_START: 30,
        ENABLE_AMMO_STATUS: 0,
        ENABLE_HIDE_AMMO_ALL: 0,
        ENABLE_HIDE_MAGAZINE: 0,
        AMMO_PANEL_SCALE: 100,
        AMMO_CURRENT_SCALE: 100,
        AMMO_TOTAL_SCALE: 100,
        AMMO_PANEL_X_OFFSET: 0,
        AMMO_PANEL_Y_OFFSET: 0,
        AMMO_CLIP_ANGLE: 0,
        ENABLE_CUSTOM_HITMARKER: 0,
        ENABLE_CUSTOM_HITMARKER_SHADOW: 0,
        ENABLE_CUSTOM_HITMARKER_HIDE_GLOW: 0,
        CUSTOM_HITMARKER_SIZE: 20,
        CUSTOM_HITMARKER_CRIT_SIZE: 20,
        CUSTOM_HITMARKER_THICKNESS: 2,
        CUSTOM_HITMARKER_OFFSET: 40,
        CUSTOM_HITMARKER_COLOR: 0,
        CUSTOM_HITMARKER_CRIT_COLOR: 0,
        ENABLE_CUSTOM_HITMARKER_SWAY: 0,
        CUSTOM_HITMARKER_SWAY_ANGLE: 4.5,
        CUSTOM_HITMARKER_SWAY_DISTANCE: 2,
        CUSTOM_HITMARKER_SWAY_DURATION: 0.42,
        CUSTOM_HITMARKER_SWAY_SPEED: 3.6,
        CUSTOM_HITMARKER_SWAY_CRIT_MULTIPLIER: 1.35,
        CUSTOM_HITMARKER_SWAY_RANDOM_DIRECTION: 1,
        AMMO_TEXT_COLOR: 0,
        AMMO_CURRENT_FONT_STYLE: 0,
        AMMO_TOTAL_FONT_STYLE: 0,
        ENABLE_RELOAD_COOLDOWN: 0,
        RELOAD_COOLDOWN_OPACITY: 0.6,
        RELOAD_COOLDOWN_SIZE: 28,
        RELOAD_COOLDOWN_X_OFFSET: 0,
        RELOAD_COOLDOWN_Y_OFFSET: 0,
        ENABLE_HIDE_RELOAD_ICON: 0,
        ENABLE_HIDE_RELOAD_CIRCLE: 0,
        ENABLE_CROSSHAIR_STATS: 0,
        CROSSHAIR_STATS_SHOW_DEBUFFS: 1,
        CROSSHAIR_STATS_SHOW_BUFFS: 1,
        CROSSHAIR_STATS_X_OFFSET: 0,
        CROSSHAIR_STATS_Y_OFFSET: 0,
        CROSSHAIR_STATS_SCALE: 100,
        CROSSHAIR_STATS_OPACITY: 1.0,
        // 3.1.8: per-stat visibility for the Active Stats overlay (all shown by default).
        CROSSHAIR_STATS_SHOW_FIRERATE: 1,
        CROSSHAIR_STATS_SHOW_MOVESPEED: 1,
        CROSSHAIR_STATS_SHOW_HEALAMP: 1,
        CROSSHAIR_STATS_SHOW_BULLETRESIST: 1,
        CROSSHAIR_STATS_SHOW_TECHRESIST: 1,
        CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL: 1,
        CROSSHAIR_STATS_SHOW_TECHLIFESTEAL: 1,
        CROSSHAIR_STATS_SHOW_WEAPONPOWER: 1,
        CROSSHAIR_STATS_SHOW_SPIRIT: 1,
        CROSSHAIR_STATS_SHOW_RANGE: 1,
        CROSSHAIR_STATS_SHOW_DURATION: 1,
        CROSSHAIR_STATS_SHOW_CLIPSIZE: 1,
        CROSSHAIR_STATS_SHOW_REGEN: 1,
        ENABLE_STATS_POSITION: 1,
        AMMO_HUD_SCALE: 100,
        AMMO_CURRENT_X_OFFSET: 0,
        AMMO_CURRENT_Y_OFFSET: 0,
        AMMO_MAX_X_OFFSET: 0,
        AMMO_MAX_Y_OFFSET: 0,
        AMMO_VISUAL_STYLE: 0,
        AMMO_VISUAL_X_OFFSET: 0,
        AMMO_VISUAL_Y_OFFSET: 0,
        AMMO_VISUAL_COLOR: 0,
        AMMO_VISUAL_SCALE: 100,
        ACTIVE_ITEMS_OPACITY: 1,
        AP_OPACITY: 1,
        AMMO_HUD_OPACITY: 1,
        STAMINA_OPACITY: 1,
        STATS_POSITION_OPACITY: 1,
        COMPASS_OPACITY: 1,
        COMPASS_SPEED_OPACITY: 1,
        ZIP_BOOST_OPACITY: 1,
        UNSECURED_SOUL_TIMER_OPACITY: 1,
        UNSECURED_SOULS_HUD_OPACITY: 1,
        KEYBOARD_OVERLAY_OPACITY: 1,
        DAMAGE_REPORT_OPACITY: 1,
        CHAT_OPACITY: 1,
        AP_SCALE: 100,
        AP_X_OFFSET: 0,
        AP_Y_OFFSET: 0,
        STAMINA_X_OFFSET: 0,
        STAMINA_Y_OFFSET: 0,
        DAMAGE_REPORT_SCALE: 100,
        SOULS_SCALE: 100,
        ITEMS_SCALE: 100,
        STAMINA_SCALE: 100,
        STATS_POSITION_SCALE: 100,
        STATS_LIST_X_OFFSET: 0,
        STATS_LIST_Y_OFFSET: 0,
        STATS_LIST_SCALE: 100,
        STATS_LIST_OPACITY: 1,
        COMPASS_SPEED_SCALE: 100,
        STATS_POSITION_X_OFFSET: 0,
        STATS_POSITION_Y_OFFSET: 0,
        STATS_POSITION_HIDE_NORMAL: 0,
        STATS_POSITION_HIDE_SCOREBOARD: 0,
        ENABLE_ULT_COOLDOWNS: 0,
        ENABLE_PASSIVE_COOLDOWN: 0,
        ENABLE_OLD_ITEM_COOLDOWNS: 1,
        OLD_ITEM_COOLDOWNS_SCALE: 110,
        OLD_ITEM_COOLDOWNS_X_OFFSET: 0,
        OLD_ITEM_COOLDOWNS_Y_OFFSET: 30,
        PASSIVE_COOLDOWN_SIZE: 40,
        PASSIVE_COOLDOWN_Y: 0,
        PASSIVE_COOLDOWN_X: 0,
        PASSIVE_COOLDOWN_OPACITY: 0.5,
        ITEM_FILTER_DEF_PASSIVE: 1,
        ITEM_FILTER_OFF_PASSIVE: 1,
        ITEM_FILTER_DEF_ACTIVE: 0,
        ITEM_FILTER_OFF_ACTIVE: 0,
        VOICE_TYPE: 4,
        VOICE_VOLUME: 100,
        ENABLE_HITSOUND: 0,
        HITSOUND_TYPE: 0,
        HITSOUND_VOLUME: 10,
        ENABLE_KILLSOUND: 0,
        KILLSOUND_TYPE: 0,
        KILLSOUND_VOLUME: 10,
        ENABLE_COMPASS: 0,
        ENABLE_SIMPLIFY_COMPASS: 0,
        ENABLE_COMPASS_SPEED: 0,
        COMPASS_SPEED_X_OFFSET: 0,
        COMPASS_SPEED_Y_OFFSET: 0,
        COMPASS_SCALE: 100,
        COMPASS_STRETCH_X: 100,
        COMPASS_STRETCH_Y: 100,
        COMPASS_X_OFFSET: 0,
        COMPASS_Y_OFFSET: 120,
        ENABLE_KEYBOARD_OVERLAY: 0,
        ENABLE_FULL_KEYBOARD_LAYOUT: 0,
        KEYBOARD_OVERLAY_THEME: 0,
        KEYBOARD_OVERLAY_LAYOUT: 0,
        KEYBOARD_OVERLAY_SCALE: 100,
        KEYBOARD_OVERLAY_X_OFFSET: 0,
        KEYBOARD_OVERLAY_Y_OFFSET: 0,
        KEYBOARD_OVERLAY_WASH_COLOR: 0,
        ENABLE_MINIMAP_REMINDER: 0,
        MINIMAP_REMINDER_INTERVAL: 15,
        ENABLE_DL4D_REMINDERS: 0,
        DL4D_VOLUME: 100,
        MUTE_DL4D: 0,
        MUTE_DL4D_SMALL_CAMPS_BOXES: 0,
        MUTE_DL4D_RUNE_MELEE_TROOPERS: 0,
        MUTE_DL4D_MEDIUM_CAMPS: 0,
        MUTE_DL4D_BIG_CAMPS_SINNERS: 0,
        MUTE_DL4D_MIDBOSS_URN_GOLD_RUNE: 0,
        MUTE_DL4D_LANE_GUARDIAN_WEAK: 0,
        MUTE_DL4D_RUNE: 0,
        MUTE_DL4D_WALKER_WEAK: 0,
        MUTE_DL4D_RUNE_FAST_TROOPERS: 0,
        MUTE_DL4D_RUNE_GOLD_BUFFS: 0,
        MUTE_DL4D_RUNE_TROOPERS20_HP: 0,
        ENABLE_DL4D_CAPTIONS: 1,
        ENABLE_DL4D_SMALL_CAMPS_BOXES: 1,
        ENABLE_DL4D_RUNE_MELEE_TROOPERS: 1,
        ENABLE_DL4D_MEDIUM_CAMPS: 1,
        ENABLE_DL4D_BIG_CAMPS_SINNERS: 1,
        ENABLE_DL4D_MIDBOSS_URN_GOLD_RUNE: 1,
        ENABLE_DL4D_LANE_GUARDIAN_WEAK: 1,
        ENABLE_DL4D_RUNE: 1,
        ENABLE_DL4D_WALKER_WEAK: 1,
        ENABLE_DL4D_RUNE_FAST_TROOPERS: 1,
        ENABLE_DL4D_RUNE_GOLD_BUFFS: 1,
        ENABLE_DL4D_RUNE_TROOPERS20_HP: 1,
        DISABLE_DAMAGE_REPORT: 0,
        DAMAGE_REPORT_X_OFFSET: 0,
        DAMAGE_REPORT_Y_OFFSET: 0,
        DISABLE_QUICK_BUY: 0,
        ENABLE_ENHANCED_QUICKBUY: 0,
        ENHANCED_QUICKBUY_COUNT: 3,
        ENABLE_QUICKBUY_CLICK_TO_NOTIFY: 0,
        ENABLE_SHOP_ITEM_NOTIFICATIONS: 0,
        ENABLE_SHOP_CLICK_TO_NOTIFY: 0,
        ENABLE_SHOP_RECENT_PURCHASES: 0,
        RECENT_PURCHASES_QUICK_MAX: 3,
        RECENT_PURCHASES_QUICK_DISPLAY_SEC: 10,
        RECENT_PURCHASES_QUICK_X_OFFSET: 0,
        RECENT_PURCHASES_QUICK_Y_OFFSET: 0,
        RECENT_PURCHASES_QUICK_REJUV: 1,
        RECENT_PURCHASES_QUICK_SCOREBOARD: 1,
        RECENT_PURCHASES_QUICK_OPACITY: 1,
        RECENT_PURCHASES_QUICK_SCALE: 1,
        RECENT_PURCHASES_PANEL_X_OFFSET: 0,
        RECENT_PURCHASES_PANEL_Y_OFFSET: 0,
        RECENT_PURCHASES_PANEL_OPACITY: 1,
        RECENT_PURCHASES_PANEL_SCALE: 1,
        ENABLE_HERO_PURCHASE_POPUPS: 0,
        ENABLE_SHOW_BUILD_ID: 0,
        ENABLE_BETTER_BUILDS: 0,
        ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS: 0,
        ACTIVE_ITEM_SLOTS: "",
        ACTIVE_ITEM_SLOTS_REPLACE: 0,
        ENABLE_SHOW_BUILD_ID_TITLE: 0,
        ENABLE_MINIMALISTIC_PAUSE: 0,
        ENABLE_HUD_SHIFT: 0,
        ENABLE_LANE_WITH_PARTY: 0,
        SUPPORT_16_10: 0,
        SUPPORT_4_3: 0,
        UNSECURED_SOULS_HUD_SCALE: 120,
        UNSECURED_SOULS_HUD_X_OFFSET: 120,
        UNSECURED_SOULS_HUD_Y_OFFSET: 925,
        ENABLE_BETTER_UNSECURED: 0,
        ENABLE_BETTER_UNSECURED_SHOW_ICON_TEXT: 0,
        ENABLE_BETTER_UNSECURED_SHOW_ICON: 0,
        ENABLE_BETTER_UNSECURED_SHOW_TEXT: 1,
        ENABLE_OBJ_DMG: 0,
        ENABLE_OBJ_MAP: 0,
        ENABLE_URN_DIFF: 0,
        ENABLE_URN_TIMER: 0,
        ENABLE_MISSING_HERO: 0,
        ENABLE_NICKNAMES: 0,
        HUD_TOP_BAR_ENABLED: 1,
        DISABLE_PLAYER_NAME_BLUR: 0,
        TOP_BAR_OPACITY: 1.0,
        TOP_BAR_SCALE: 1.0,
        TOP_BAR_X_OFFSET: 0,
        TOP_BAR_Y_OFFSET: 0,
        ENABLE_CUMULATIVE_DMG: 1,
        ENABLE_CLEAN_DAMAGE_INDICATORS: 0,
        ENABLE_DAMAGE_FOUNTAIN: 0,
        DAMAGE_FOUNTAIN_SIZE: 1,
        ENABLE_HIDE_SMALL_NUMBERS: 0,
        ENABLE_HIDE_TROOPER_DAMAGE: 0,
        ENABLE_DAMAGE_IMPACT: 1,
        DAMAGE_IMPACT_SCALE: 1.0,
        DAMAGE_IMPACT_OPACITY: 1.0,
        DAMAGE_IMPACT_X_OFFSET: 0,
        DAMAGE_IMPACT_Y_OFFSET: 0,
        ENABLE_GAME_AUDIO: 1,
        GAME_DEFAULT_DIFFICULTY: 1,
        ENABLE_ON_DEATH_GAMES: 0,
        ON_DEATH_GAME_MINESWEEPER: 0,
        ON_DEATH_GAME_BLACKJACK: 0,
        ON_DEATH_GAME_FLAPPY_BAT: 0,
        ON_DEATH_GAME_GRAVES_TRAINER: 0,
        ON_DEATH_GAME_ZERGGY_MANIA: 0,
        ON_DEATH_GAME_WHACK_A_REM: 0,
        ENABLE_SHOP_STATS: 0,
        ENABLE_SIMPLIFY_SHOP_STATS: 0,
        SHOP_STATS_X_OFFSET: 0,
        SHOP_STATS_Y_OFFSET: 0,
        SHOP_STATS_SCALE: 100,
        SHOP_STATS_OPACITY: 1,
        HUD_SHOP_ENABLED: 1,
        DISABLE_SHOP_BLUE: 0,
        SHOP_OFFSET_X: 0,
        SHOP_OFFSET_Y: 0,
        SHOP_OPACITY: 1.0,
        SHOP_SCALE: 1.0,
        ENABLE_SIMPLIFY_SHOP: 0,
        HUD_ITEMS_ENABLED: 1,
        ITEMS_OPACITY: 1.0,
        ITEMS_X_OFFSET: 0,
        ITEMS_Y_OFFSET: 0,
        ITEMS_WASH_COLOR: 0,
        ENABLE_SIMPLIFY_ITEMS: 0,
        DAMAGE_NUMBER_OPACITY: 1.0,
        ENABLE_ZIP_BOOST: 0,
        ZIP_BOOST_SCALE: 100,
        ZIP_BOOST_X_OFFSET: 0,
        ZIP_BOOST_Y_OFFSET: 0,
        ENABLE_UNSECURED_SOUL_TIMER: 0,
        UNSECURED_SOUL_TIMER_SCALE: 100,
        UNSECURED_SOUL_TIMER_X_OFFSET: -850,
        UNSECURED_SOUL_TIMER_Y_OFFSET: 40,
        ENABLE_CLEAN_STACKS: 0,
        ENABLE_CENTER_ESC: 0,
        ENABLE_CENTER_FRIENDS_LIST: 0,
        ENABLE_LEGACY_COOLDOWNS: 0,
        ENABLE_STATLOCKER: 1,
        ENABLE_CHAT: 1,
        ENABLE_IMAGES_IN_CHAT: 0,
        CHAT_SCALE: 100,
        CHAT_X_OFFSET: 0,
        CHAT_Y_OFFSET: 0,
        ENABLE_HIDE_TESTING_TOOLS: 0,
        HUD_INDICATOR_SIZE: 18,
        ENABLE_RED_DIAMOND: 0,
        ENABLE_IMPROVED_HINT: 0,
        STAMINA_CHARGE_ANGLE: 45,
        STAMINA_CHARGE_COLOR: 0,
        UNIT_TARGET_SIZE: 150,
        UNIT_TARGET_OPACITY: 1.0,
        UNIT_TARGET_HINT_SIZE: 100,
        ENABLE_HERO_SCENE_PANEL: 1,
        HUD_BOTTOM_BAR_ENABLED: 1,
        ENABLE_HIDE_FAILED_HINT: 0,
        ENABLE_HIDE_ABILITY_SUGGESTION: 0,
        ENABLE_BETTER_DISABLED_ABILITIES: 0,
        ENABLE_HIDE_COSMETIC_ABILITY: 0,
        BOTTOM_BAR_OPACITY: 1.0,
        BOTTOM_BAR_SCALE: 1.0,
        BOTTOM_BAR_X_OFFSET: 0,
        BOTTOM_BAR_Y_OFFSET: 0,
        BOTTOM_BAR_WASH_COLOR: 0,
        ACTIVE_ITEMS_SCALE: 100,
        ACTIVE_ITEMS_X_OFFSET: 0,
        ACTIVE_ITEMS_Y_OFFSET: 0,
        HUD_SOULS_ENABLED: 1,
        SOULS_OPACITY: 1.0,
        SOULS_X_OFFSET: 0,
        SOULS_Y_OFFSET: 0,
        ENABLE_SIMPLIFY_ABILITY_ICONS: 0,
        ENABLE_HIDE_BEHAVIOR_SUMMARY: 0,
        ENABLE_BUFF_HUD: 0,
        ENABLE_REJUV_HUD: 0,
        ENABLE_COMBAT_INDICATOR: 0,
        ENABLE_COLORED_HEALTHBAR: 0,
        ENABLE_COLOR_WARNING_25: 0,
        ENABLE_COLOR_WARNING_65: 0,
        ENABLE_COLOR_WARNING_75: 0,
        ENABLE_ENEMY_COLORED_HEALTHBAR: 0,
        ENABLE_ENEMY_COLOR_WARNING_25: 0,
        ENABLE_ENEMY_COLOR_WARNING_65: 0,
        ENABLE_ENEMY_COLOR_WARNING_75: 0,
        ENABLE_ALLY_COLORED_HEALTHBAR: 0,
        ENABLE_ALLY_COLOR_WARNING_25: 0,
        ENABLE_ALLY_COLOR_WARNING_65: 0,
        ENABLE_ALLY_COLOR_WARNING_75: 0,
        ENABLE_TOPBAR_ENEMY_HP_WARNING: 0,
        ENABLE_TOPBAR_ENEMY_HP_WARNING_25: 0,
        ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 0,
        ENABLE_TOPBAR_ENEMY_HP_WARNING_75: 0,
        ENABLE_TOPBAR_ALLY_HP_WARNING: 0,
        ENABLE_TOPBAR_ALLY_HP_WARNING_25: 0,
        ENABLE_TOPBAR_ALLY_HP_WARNING_65: 0,
        ENABLE_TOPBAR_ALLY_HP_WARNING_75: 0,
        ENABLE_FG_HEALTHBAR: 0,
        ENABLE_MINIMALIST_HEALTHBAR: 0,
        HEALTHBAR_TYPE: 0,
        ENABLE_MINECRAFT_HEALTH_NUMBERS: 0,
        PLAYER_HEALTHBAR_SCALE: 100,
        PLAYER_HEALTHBAR_OPACITY: 1.0,
        PLAYER_HEALTHBAR_X_OFFSET: 0,
        PLAYER_HEALTHBAR_Y_OFFSET: 0,
        PLAYER_HEALTHBAR_ACCENT_COLOR: 0,
        MINIMALIST_HEALTHBAR_X_OFFSET: 0,
        MINIMALIST_HEALTHBAR_Y_OFFSET: 0,
        ENABLE_PERF_DEBUG: 0,
        ENABLE_PERF_DEBUG_DETAIL: 0,
        ENABLE_PERF_OVERLAY: 0,
        PERF_ALERT_THRESHOLD_MS: 10,
        PERF_OVERLAY_OPACITY: 0.75,
        ENABLE_SPECIALS: 0,
        LANGUAGE: 0,
        DEFAULT_HERO: "hero_werewolf",
        DRAG_ENABLED: 1,
        AUTO_SAVE_CHANGES: 0,
        ACTIVE_PRESET_NAME: "",
        ENABLE_UPDATE_CHECKER: 1,
        ENABLE_HUD_RATE_LIMIT: 0,
        HUD_RATE_TOP_BAR: 2,
        HUD_RATE_LOWER_HUD: 2,
        HUD_RATE_MINIMAP: 3,
        ENABLE_LAZY_STATS_PANEL: 0
};

// Finalize common role policies after defaults are available. The historical
// raw Y coordinate derives a symmetric display range around its native origin.
QOL_SETTINGS_FIELDS.forEach(field => {
    // One editor policy for relative scale: retain the widest existing interval
    // for every owner. These are product bounds, not claimed engine limits.
    if (["scale", "axisScale", "fontScale"].includes(field.role)) {
        field.min = 50 / field.displayFactor;
        field.max = 300 / field.displayFactor;
        field.step = 1 / field.displayFactor;
    }
    if (field.key === "UNSECURED_SOULS_HUD_Y_OFFSET") {
        field.min = QOL_DEFAULT_CONFIG.UNSECURED_SOULS_HUD_Y_OFFSET - QOL_SETTING_LIMITS.coordinate;
        field.max = QOL_DEFAULT_CONFIG.UNSECURED_SOULS_HUD_Y_OFFSET + QOL_SETTING_LIMITS.coordinate;
    }
});

// State visibility is independent of placement and feature content. Defaults
// approved by the maintainer: neither normal nor TAB state adds suppression.
for (const [surfaces, prefix, owners] of [
    ["souls","SOULS_","ql_souls"],
    ["items","ITEMS_","ql_items"],
    ["topBar","TOP_BAR_","ql_topbar"],
    ["bottomBar","BOTTOM_BAR_","ql_bottom_bar"],
    ["activeItems","ACTIVE_ITEMS_","ql_bottom_bar"],
    ["abilityPoints","AP_","ql_presentation_scale"],
    ["ammo","AMMO_HUD_","ql_ammo"],
    ["stamina","STAMINA_","ql_presentation_scale"],
    ["playerStats","STATS_POSITION_","ql_stats_position"],
    ["activeStats","CROSSHAIR_STATS_","ql_crosshair_stats"],
    ["compass","COMPASS_","ql_compass"],
    ["speed","COMPASS_SPEED_","ql_compass"],
    ["zipBoost","ZIP_BOOST_","ql_zipboost"],
    ["unsecuredTimer","UNSECURED_SOUL_TIMER_","ql_unsecured_souls_timer"],
    ["unsecuredSouls","UNSECURED_SOULS_HUD_","ql_better_unsecured_hud"],
    ["keyboard","KEYBOARD_OVERLAY_","ql_keyboard"],
    ["reload","RELOAD_COOLDOWN_","ql_reload_cooldown"],
    [["cooldowns"],"PASSIVE_COOLDOWN_",["ql_passive_cooldown","ql_item_mirror"]],
    [["minimap","minimapAlt","minimapTab"],"MINIMAP_","ql_minimap_runtime"],
    ["shop","SHOP_","ql_heroshop"],
    ["recentPurchases","RECENT_PURCHASES_PANEL_","ql_recent_purchases"],
    ["purchaseNotifications","RECENT_PURCHASES_QUICK_","ql_recent_purchases"],
    ["healthbar","PLAYER_HEALTHBAR_","ql_healthbar"],
    ["damageImpact","DAMAGE_IMPACT_","ql_damage_impact"],
    ["damageReport","DAMAGE_REPORT_","ql_damage_report"],
    ["chat","CHAT_","ql_chat_geometry"]
]) {
    for (const [suffix, state] of [["NORMAL", "normal"], ["SCOREBOARD", "scoreboard"]]) {
        const key = prefix + "HIDE_" + suffix;
        QOL_DEFAULT_CONFIG[key] = 0;
        const existing = QOL_SETTINGS_FIELDS.find(field => field.key === key);
        const metadata = { key, min: 0, max: 1, step: 1, kind: "toggle", role: "stateVisibility", unit: "", displayFactor: 1,
            owners: Array.isArray(owners) ? owners : [owners], surfaces: Array.isArray(surfaces) ? surfaces : [surfaces], state };
        if (existing) Object.assign(existing, metadata);
        else QOL_SETTINGS_FIELDS.push(metadata);
    }
}

if (typeof QOL === "object" && QOL && typeof QOL_DEFAULT_CONFIG === "object") {
    QOL.defaultConfig = QOL_DEFAULT_CONFIG;
}
