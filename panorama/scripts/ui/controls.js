(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    // Shared Attributes & Constants
    const SETTING_ROW_RESET_KEYS_ATTR = "QOL_ROW_RESET_KEYS";
    const RUNTIME_ROW_KIND_ATTR = "QOL_RUNTIME_ROW_KIND";
    const RUNTIME_ROW_KEY_ATTR = "QOL_RUNTIME_ROW_KEY";
    const HERO_HINT_ATTR = "QOL_HERO_HINT";
    const PERF_IMPACT_TIER_NONE = "none";
    const SLIDER_FIELDS = Q.persistence?.buildSchemaFieldMap?.() || {};

    const RUNTIME_BUTTON_GROUP_DEFAULT_INDEX = {
        HITMARKERS_RUNTIME: 1,
        AUDIO_BEEP_TEST_RUNTIME: 1
    };

    // Slider Shapes Registry
    const SLIDER_SHAPES = {
        opacity:            { min: 0,   max: 1,    step: 0.05 },
        opacity_perf:       { min: 0.3, max: 1,    step: 0.05 },
        scale_0_5_1_5:      { min: 0.5, max: 1.5,  step: 0.05 },
        scale_0_5_3_0:      { min: 0.5, max: 3.0,  step: 0.05 },
        scale_0_5_2_0:      { min: 0.5, max: 2.0,  step: 0.05 },
        size_10_60:         { min: 10,  max: 60,   step: 1 },
        size_16_60:         { min: 16,  max: 60,   step: 1 },
        size_30_60:         { min: 30,  max: 60,   step: 1 },
        size_50_200:        { min: 50,  max: 200,  step: 1 },
        size_50_250:        { min: 50,  max: 250,  step: 1 },
        size_70_150:        { min: 70,  max: 150,  step: 1 },
        size_100_300:       { min: 100, max: 300,  step: 1 },
        size_50_200_s5:     { min: 50,  max: 200,  step: 5 },
        size_50_300_s5:     { min: 50,  max: 300,  step: 5 },
        size_200_1000_s5:   { min: 200, max: 1000, step: 5 },
        size_400_1200_s10:  { min: 400, max: 1200, step: 10 },
        offset_n75_75:      { min: -75,  max: 75,   step: 1 },
        offset_n50_50:      { min: -50,  max: 50,   step: 1 },
        offset_n200_200:    { min: -200, max: 200,  step: 5 },
        offset_n500_500:    { min: -500, max: 500,  step: 5 },
        offset_n500_500_s1: { min: -500, max: 500,  step: 1 },
        offset_n1000_1000:  { min: -1000,max: 1000, step: 5 },
        offset_n1500_1500:  { min: -1500,max: 1500, step: 5 },
        offset_n1500_1500_s1: { min: -1500,max: 1500, step: 1 },
        offset_n2000_2000:  { min: -2000,max: 2000, step: 5 },
        offset_n1500_200:   { min: -1500,max: 200,  step: 5 },
        offset_n1000_300:   { min: -1000,max: 300,  step: 5 },
        offset_n1000_2000:  { min: -1000,max: 2000, step: 5 },
        offset_n400_1000:   { min: -400, max: 1000, step: 5 },
        offset_n250_800:    { min: -250, max: 800,  step: 5 },
        offset_n100_1000:   { min: -100, max: 1000, step: 5 },
        offset_0_1000:      { min: 0,    max: 1000, step: 5 },
        offset_800_2000:    { min: 800,  max: 2000, step: 5 },
        count_1_5:          { min: 1,   max: 5,    step: 1 },
        sec_0_60:           { min: 0,   max: 60,   step: 1 },
        sec_3_15:           { min: 3,   max: 15,   step: 1 },
        sec_5_60:           { min: 5,   max: 60,   step: 1 },
        volume_0_100:       { min: 0,   max: 100,  step: 1 },
        angle_0_360:        { min: 0,   max: 360,  step: 1 },
        angle_n180_180:     { min: -180,max: 180,  step: 1 },
        alert_ms_1_50:      { min: 1,   max: 50,   step: 1 }
    };

    function getDropdownOptions(configId) {
        const field = Q.settings?.get?.(configId);
        if (!field || !Array.isArray(field.options)) return [];
        return field.options.map(([value, label]) => ({ value, label }));
    }

    function safeUiRun(contextLabel, fn) {
        try {
            return fn();
        } catch (err) {
            const msg = err && err.message ? err.message : String(err || "unknown error");
            if (typeof $.Msg === "function") $.Msg("[QOLLock][UI] " + contextLabel + " failed: " + msg);
            if (typeof globalThis.WarnLog === "function") globalThis.WarnLog("settings", contextLabel + " failed: " + msg);
            return null;
        }
    }

    // Option Metadata Tables
    const QOL_COLOR_PALETTE_OPTIONS = [
        { label: "Default", value: 0, hex: "" },
        { label: "White", value: 1, hex: "#f7f4e8" },
        { label: "Silver", value: 2, hex: "#bfc7cf" },
        { label: "Charcoal", value: 3, hex: "#33363f" },
        { label: "Brown", value: 22, hex: "#9a6743" },
        { label: "Gold", value: 23, hex: "#d9a441" },
        { label: "Red", value: 4, hex: "#ff3b47" },
        { label: "Coral", value: 5, hex: "#ff6f61" },
        { label: "Orange", value: 6, hex: "#ff8a2a" },
        { label: "Amber", value: 7, hex: "#ffb52e" },
        { label: "Yellow", value: 8, hex: "#ffe45c" },
        { label: "Lime", value: 9, hex: "#a8f04f" },
        { label: "Poison", value: 24, hex: "#8cff4f" },
        { label: "Green", value: 10, hex: "#45d66b" },
        { label: "Mint", value: 11, hex: "#63f0b5" },
        { label: "Teal", value: 12, hex: "#24c6a8" },
        { label: "Cyan", value: 13, hex: "#44e3ff" },
        { label: "Sky", value: 14, hex: "#64bfff" },
        { label: "Blue", value: 15, hex: "#3f78ff" },
        { label: "Indigo", value: 16, hex: "#6157ff" },
        { label: "Void", value: 25, hex: "#7c4dff" },
        { label: "Violet", value: 17, hex: "#9b5cff" },
        { label: "Purple", value: 18, hex: "#c15cff" },
        { label: "Magenta", value: 19, hex: "#ff4de3" },
        { label: "Pink", value: 20, hex: "#ff78bd" },
        { label: "Rose", value: 21, hex: "#ff5d89" },
        { label: "Crimson", value: 26, hex: "#b8142f" },
        { label: "Ice", value: 27, hex: "#b9f4ff" },
        { label: "Lavender", value: 28, hex: "#d7b2ff" },
        { label: "Black", value: 29, hex: "#05070a" }
    ];

    const COLOR_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_COLOR_WARNING_25" },
        { label: "65%", key: "ENABLE_COLOR_WARNING_65" },
        { label: "75%", key: "ENABLE_COLOR_WARNING_75" }
    ];
    const TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_25" },
        { label: "65%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_65" },
        { label: "75%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_75" }
    ];
    const TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_25" },
        { label: "65%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_65" },
        { label: "75%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_75" }
    ];
    const NEUTRAL_CAMP_TIER_OPTIONS = [
        { label: "Tier 1", key: "ENABLE_ONE_TIME_TIER1" },
        { label: "Tier 2", key: "ENABLE_ONE_TIME_TIER2" },
        { label: "Tier 3", key: "ENABLE_ONE_TIME_TIER3" },
        { label: "Buff", key: "ENABLE_INTERVAL" }
    ];
    const BRIDGE_BUFF_FILTER_OPTIONS = [
        { label: "1st", key: "ENABLE_BUFF_SOUND_1" },
        { label: "2nd", key: "ENABLE_BUFF_SOUND_2" },
        { label: "3rd", key: "ENABLE_BUFF_SOUND_3" }
    ];
    const RECENT_PURCHASE_REPOSITION_OPTIONS = [
        { label: "Rejuvenator", key: "RECENT_PURCHASES_QUICK_REJUV" },
        { label: "Scoreboard", key: "RECENT_PURCHASES_QUICK_SCOREBOARD" }
    ];

    const localize = Q.ui.renderer.localize;
    const isRussianLanguage = Q.ui.renderer.isRussian;

    // ql_settings.js loads last. Read its replaceable state at render or event time.
    const getConfig = () => Q.getSettingsConfig();

    // Value Normalization & Config Comparison
    function normalizeComparableConfigValue(value) {
        if (value === undefined || value === null) return "";
        if (typeof value === "boolean") return value ? "1" : "0";
        if (typeof value === "number") {
            if (!isFinite(value)) return "";
            return String(Math.round(value * 10000) / 10000);
        }
        return String(value);
    }

    function isConfigKeyChangedFromDefault(key) {
        if (!key) return false;
        const modCfg = getConfig();
        const defCfg = globalThis.DEFAULT_CONFIG;
        if (!modCfg || !Object.prototype.hasOwnProperty.call(modCfg, key)) return false;
        if (!defCfg || !Object.prototype.hasOwnProperty.call(defCfg, key)) return false;
        return normalizeComparableConfigValue(modCfg[key]) !== normalizeComparableConfigValue(defCfg[key]);
    }

    function hasAnyChangedConfigKeys(keys) {
        if (!Array.isArray(keys) || keys.length <= 0) return false;
        for (let i = 0; i < keys.length; i++) {
            if (isConfigKeyChangedFromDefault(keys[i])) return true;
        }
        return false;
    }

    function getRowResetKeys(rowPanel) {
        if (!rowPanel || !rowPanel.GetAttributeString) return [];
        let raw = "";
        try { raw = rowPanel.GetAttributeString(SETTING_ROW_RESET_KEYS_ATTR, ""); } catch (e0) { raw = ""; }
        if (!raw || raw.length === 0) return [];
        const parts = String(raw).split(",");
        const keys = [];
        const seen = {};
        for (let i = 0; i < parts.length; i++) {
            const key = String(parts[i] || "").trim();
            if (!key || seen[key]) continue;
            seen[key] = true;
            keys.push(key);
        }
        return keys;
    }

    function applyResetForConfigKeys(keys) {
        if (!Array.isArray(keys) || keys.length <= 0) return 0;
        const modCfg = getConfig();
        const defCfg = globalThis.DEFAULT_CONFIG;
        let changed = 0;
        for (let i = 0; i < keys.length; i++) {
            const key = String(keys[i] || "");
            if (!key || !Object.prototype.hasOwnProperty.call(modCfg, key) || !Object.prototype.hasOwnProperty.call(defCfg, key)) continue;
            if (normalizeComparableConfigValue(modCfg[key]) === normalizeComparableConfigValue(defCfg[key])) continue;
            modCfg[key] = defCfg[key];
            changed++;
        }
        return changed;
    }

    function resetAndSaveConfigKeys(keys, refreshSection = false) {
        const previousLanguage = getConfig().LANGUAGE;
        const changed = applyResetForConfigKeys(keys);
        if (!changed) return 0;

        globalThis.SaveAndSync();
        const languageRefreshed = Q.ui.window.refreshSettingsLanguageUiAfterConfigChange(previousLanguage);
        if (refreshSection && !languageRefreshed) Q.ui.window.requestSettingsListSoftRefresh(0);
        return changed;
    }

    function collectResetKeysFromPanel(panel, outKeys, seen) {
        if (!panel || !outKeys || !seen) return;
        try {
            if (panel.BHasClass && (panel.BHasClass("SettingRow") || panel.BHasClass("QOLCustomizeEntry"))) {
                const rowKeys = panel.BHasClass("QOLCustomizeEntry")
                    ? Q.ui.customize.entryKeys(panel.GetAttributeString("QOL_CUSTOMIZE_ELEMENT", "")) : getRowResetKeys(panel);
                for (let i = 0; i < rowKeys.length; i++) {
                    const key = rowKeys[i];
                    if (!key || seen[key]) continue;
                    seen[key] = true;
                    outKeys.push(key);
                }
            }
        } catch (e0) {
            globalThis.WarnLog("settings", "collectResetKeysFromPanel failed: " + (e0 && e0.message ? e0.message : String(e0 || "")));
        }

        let children = [];
        try { children = panel.Children ? panel.Children() : []; } catch (e1) { children = []; }
        for (let c = 0; c < children.length; c++) {
            collectResetKeysFromPanel(children[c], outKeys, seen);
        }
    }

    function collectResetKeysFromSectionTitleRow(titleRow) {
        const keys = [];
        const seen = {};
        if (!titleRow || !titleRow.GetParent) return keys;
        const parent = titleRow.GetParent();
        if (!parent || !parent.Children) return keys;

        let siblings = [];
        try { siblings = parent.Children() || []; } catch (e0) { siblings = []; }
        let startIndex = -1;
        for (let i = 0; i < siblings.length; i++) {
            if (siblings[i] === titleRow) {
                startIndex = i;
                break;
            }
        }
        if (startIndex < 0) return keys;
        collectResetKeysFromPanel(titleRow, keys, seen);

        for (let s = startIndex + 1; s < siblings.length; s++) {
            const sibling = siblings[s];
            if (!sibling || !sibling.IsValid || !sibling.IsValid()) continue;
            let isBoundary = false;
            try {
                if ((sibling.BHasClass && sibling.BHasClass("SectionTitleRow")) ||
                    (sibling.BHasClass && sibling.BHasClass("SectionTitle")) ||
                    (sibling.BHasClass && sibling.BHasClass("RowSeparator"))) {
                    isBoundary = true;
                }
            } catch (e1) { globalThis.WarnLog("settings", "op failed: " + (e1 && e1.message ? e1.message : String(e1 || ""))); }
            if (isBoundary) break;
            collectResetKeysFromPanel(sibling, keys, seen);
        }
        return keys;
    }

    function bindRowChangedState(row, labelContainer, configKeys, resetBtn) {
        if (!row || !row.IsValid || !row.IsValid()) return () => {};
        if (!labelContainer || !labelContainer.IsValid || !labelContainer.IsValid()) return () => {};
        if (!Array.isArray(configKeys) || configKeys.length <= 0) return () => {};

        const badge = $.CreatePanel("Panel", labelContainer, "");
        badge.AddClass("SettingChangedBadge");

        const refresh = () => {
            if (!row || !row.IsValid || !row.IsValid()) return;
            let changed = false;
            for (let i = 0; i < configKeys.length; i++) {
                if (isConfigKeyChangedFromDefault(configKeys[i])) {
                    changed = true;
                    break;
                }
            }
            row.SetHasClass("HasChanged", changed);
            if (badge && badge.IsValid && badge.IsValid()) {
                badge.SetHasClass("Visible", changed);
            }
            if (resetBtn && resetBtn.IsValid && resetBtn.IsValid()) {
                resetBtn.SetHasClass("Visible", changed);
            }
        };

        refresh();
        return refresh;
    }

    function collectRowConfigKeys(configId, type, options) {
        const keys = [];
        const modCfg = getConfig();
        const defCfg = globalThis.DEFAULT_CONFIG;
        if (type === "multitoggle" && Array.isArray(options)) {
            for (let i = 0; i < options.length; i++) {
                const opt = options[i];
                if (!opt || !opt.key) continue;
                if (!Object.prototype.hasOwnProperty.call(modCfg, opt.key) || !Object.prototype.hasOwnProperty.call(defCfg, opt.key)) continue;
                keys.push(String(opt.key));
            }
            return keys;
        }
        if (!configId || typeof configId !== "string") return keys;
        if (!Object.prototype.hasOwnProperty.call(modCfg, configId) || !Object.prototype.hasOwnProperty.call(defCfg, configId)) return keys;
        keys.push(configId);
        const checkbox = options && options.inlineCheckbox;
        if ((type === "slider" || type === "angle_slider") && checkbox &&
            Object.prototype.hasOwnProperty.call(modCfg, checkbox.key) && Object.prototype.hasOwnProperty.call(defCfg, checkbox.key)) {
            keys.push(checkbox.key);
        }
        return keys;
    }

    function optionsMatchExpectedKeys(options, expectedOptions) {
        if (!Array.isArray(options) || !Array.isArray(expectedOptions)) return false;
        if (options.length !== expectedOptions.length) return false;
        const expected = {};
        for (let i = 0; i < expectedOptions.length; i++) {
            const key = expectedOptions[i] && expectedOptions[i].key ? String(expectedOptions[i].key) : "";
            if (!key) continue;
            expected[key] = true;
        }
        let matched = 0;
        for (let j = 0; j < options.length; j++) {
            const optKey = options[j] && options[j].key ? String(options[j].key) : "";
            if (optKey && expected[optKey]) matched += 1;
        }
        return matched === expectedOptions.length;
    }

    const NEUTRAL_CAMP_ONLY_OPTIONS = [
        { label: "Tier 1", key: "ENABLE_ONE_TIME_TIER1" },
        { label: "Tier 2", key: "ENABLE_ONE_TIME_TIER2" },
        { label: "Tier 3", key: "ENABLE_ONE_TIME_TIER3" }
    ];
    const isNeutralCampTypeFilterOptions = (options) =>
        optionsMatchExpectedKeys(options, NEUTRAL_CAMP_TIER_OPTIONS) ||
        optionsMatchExpectedKeys(options, NEUTRAL_CAMP_ONLY_OPTIONS);
    const isColorWarningThresholdOptions = (options) => optionsMatchExpectedKeys(options, COLOR_WARNING_THRESHOLD_OPTIONS);
    const isEnemyColorWarningThresholdOptions = (options) => optionsMatchExpectedKeys(options, TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS);
    const isAllyColorWarningThresholdOptions = (options) => optionsMatchExpectedKeys(options, TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS);
    const isBridgeBuffFilterOptions = (options) => optionsMatchExpectedKeys(options, BRIDGE_BUFF_FILTER_OPTIONS);
    const isRecentPurchaseRepositionOptions = (options) => optionsMatchExpectedKeys(options, RECENT_PURCHASE_REPOSITION_OPTIONS);

    // Reset Buttons & Runtime Row Management
    function createSectionResetButton(titleRow, resolveKeysFn, includeEnableKey, parentPanel) {
        if (!titleRow || !titleRow.IsValid || !titleRow.IsValid()) return null;
        if (typeof resolveKeysFn !== "function") return null;

        let resetParent = titleRow;
        if (parentPanel && parentPanel.IsValid && parentPanel.IsValid()) {
            resetParent = parentPanel;
        }

        const resetBtn = $.CreatePanel("Button", resetParent, "");
        resetBtn.AddClass("SectionTitleActionBtn");
        resetBtn.AddClass("SectionResetBtn");
        const resetIcon = $.CreatePanel("Image", resetBtn, "", {
            src: "s2r://panorama/images/icons/icon_refresh.vsvg",
            defaultsrc: "",
            scaling: "contain"
        });
        resetIcon.AddClass("SectionTitleActionIcon");
        resetIcon.AddClass("SettingRowResetIcon");
        resetIcon.AddClass("QOLResetIcon");
        try { resetIcon.SetImage("s2r://panorama/images/icons/icon_refresh.vsvg"); } catch (eIcon) {
            globalThis.WarnLog("settings", "op failed: " + (eIcon && eIcon.message ? eIcon.message : String(eIcon || "")));
        }

        const buildResetKeys = () => {
            const keys = resolveKeysFn() || [];
            const seen = {};
            const merged = [];
            const modCfg = getConfig();
            const defCfg = globalThis.DEFAULT_CONFIG;
            for (let i = 0; i < keys.length; i++) {
                const k = String(keys[i] || "");
                if (!k || seen[k]) continue;
                if (!Object.prototype.hasOwnProperty.call(modCfg, k) || !Object.prototype.hasOwnProperty.call(defCfg, k)) continue;
                seen[k] = true;
                merged.push(k);
            }
            if (includeEnableKey) {
                const ek = String(includeEnableKey || "");
                if (ek && !seen[ek] && Object.prototype.hasOwnProperty.call(modCfg, ek) && Object.prototype.hasOwnProperty.call(defCfg, ek)) {
                    merged.push(ek);
                }
            }
            return merged;
        };

        const refreshBtnState = () => {
            if (!resetBtn || !resetBtn.IsValid || !resetBtn.IsValid()) return;
            const keys = buildResetKeys();
            const hasKeys = keys.length > 0;
            const hasChanges = hasKeys && hasAnyChangedConfigKeys(keys);
            resetBtn.SetHasClass("Hidden", !hasKeys);
            resetBtn.SetHasClass("HasChanges", hasChanges);
        };

        resetBtn.SetPanelEvent("onmouseover", () => {
            Q.tooltip.hideTextTooltip();
            Q.tooltip.showRowTooltip(
                resetBtn,
                "",
                localize("Reset section to defaults", true),
                PERF_IMPACT_TIER_NONE,
                ""
            );
        });
        resetBtn.SetPanelEvent("onmouseout", () => {
            Q.tooltip.hideTextTooltip();
            Q.tooltip.hideTooltipDeferred(resetBtn);
        });
        resetBtn.SetPanelEvent("onactivate", () => {
            const changed = resetAndSaveConfigKeys(buildResetKeys(), true);
            if (changed > 0) {
                Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                    ? ("\u0421\u0431\u0440\u043E\u0448\u0435\u043D\u043E \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A: " + String(changed))
                    : ("Section reset (" + String(changed) + " changed)."), "success", 1800);
            } else {
                Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                    ? "\u0421\u0435\u043A\u0446\u0438\u044F \u0443\u0436\u0435 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E."
                    : "Section already at defaults.", "info", 1400);
            }
        });

        refreshBtnState();
        $.Schedule(0.0, refreshBtnState);
        Q.ui.window.registerSettingsListRowSync(() => {
            if (!resetBtn || !resetBtn.IsValid || !resetBtn.IsValid()) return false;
            refreshBtnState();
            return true;
        });
        return resetBtn;
    }

    function getRuntimeButtonGroupDefaultIndex(runtimeGroupKey, explicitDefaultIndex) {
        const hasExplicitDefault = (explicitDefaultIndex !== undefined && explicitDefaultIndex !== null && String(explicitDefaultIndex) !== "");
        let nextDefault = Number(explicitDefaultIndex);
        if (hasExplicitDefault && isFinite(nextDefault)) {
            nextDefault = Math.max(0, Math.round(nextDefault));
            return nextDefault;
        }
        const key = String(runtimeGroupKey || "");
        if (Object.prototype.hasOwnProperty.call(RUNTIME_BUTTON_GROUP_DEFAULT_INDEX, key)) {
            return Math.max(0, Math.round(Number(RUNTIME_BUTTON_GROUP_DEFAULT_INDEX[key]) || 0));
        }
        return 0;
    }

    function applyRuntimeButtonGroupIndex(runtimeGroupKey, nextIndex, runCommand) {
        const key = String(runtimeGroupKey || "");
        if (!key) return false;
        const configMap = globalThis.gRuntimeButtonGroupConfig;
        const toggleMap = globalThis.gRuntimeToggleState;
        const refresherMap = globalThis.gRuntimeButtonGroupRefreshers;
        const meta = configMap[key];
        if (!meta || !Array.isArray(meta.options) || meta.options.length <= 0) return false;

        let clamped = Math.round(Number(nextIndex));
        if (!isFinite(clamped)) clamped = 0;
        if (clamped < 0) clamped = 0;
        if (clamped >= meta.options.length) clamped = meta.options.length - 1;

        let previous = Math.round(Number(toggleMap[key]));
        if (!isFinite(previous)) previous = -1;
        const changed = previous !== clamped;
        toggleMap[key] = clamped;

        const refreshFn = refresherMap[key];
        if (typeof refreshFn === "function") {
            try { refreshFn(); } catch (e0) { globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || ""))); }
        }

        const shouldRunAction = !!runCommand && (changed || !!meta.alwaysRunAction);
        if (shouldRunAction) {
            const opt = meta.options[clamped] || null;
            const commandToRun = opt && opt.command ? String(opt.command) : "";
            if (commandToRun) {
                Q.ui.consoleTab.runConsoleCommandBestEffort(commandToRun);
            }
            let soundEventToPlay = opt && opt.soundEvent ? String(opt.soundEvent) : "";
            if (soundEventToPlay) {
                if (soundEventToPlay.indexOf("BuffReminder.") === 0) {
                    soundEventToPlay = Q.ui.audio.resolveAnnouncerEventForVolume(soundEventToPlay);
                }
                try { $.DispatchEvent("PlaySoundEffect", soundEventToPlay); } catch (e0) {
                    globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || "")));
                }
            }
        }
        return changed;
    }

    function resetRuntimeButtonGroupToDefault(runtimeGroupKey, runCommand) {
        const key = String(runtimeGroupKey || "");
        const configMap = globalThis.gRuntimeButtonGroupConfig;
        const meta = configMap[key];
        if (!meta || !Array.isArray(meta.options) || meta.options.length <= 0) return false;
        let defaultIndex = getRuntimeButtonGroupDefaultIndex(key, meta.defaultIndex);
        if (defaultIndex >= meta.options.length) defaultIndex = 0;
        return applyRuntimeButtonGroupIndex(key, defaultIndex, runCommand);
    }

    function resetRuntimeRowsInSectionFromTitleRow(titleRow) {
        let changed = 0;
        if (!titleRow || !titleRow.GetParent) return changed;
        const parent = titleRow.GetParent();
        if (!parent || !parent.Children) return changed;

        let siblings = [];
        try { siblings = parent.Children() || []; } catch (e0) { siblings = []; }
        let startIndex = -1;
        for (let i = 0; i < siblings.length; i++) {
            if (siblings[i] === titleRow) {
                startIndex = i;
                break;
            }
        }
        if (startIndex < 0) return changed;

        const sliderResetters = globalThis.gRuntimeSliderResetters;
        const sliderState = globalThis.gRuntimeSliderState;

        for (let s = startIndex + 1; s < siblings.length; s++) {
            const sibling = siblings[s];
            if (!sibling || !sibling.IsValid || !sibling.IsValid()) continue;
            let isBoundary = false;
            try {
                if ((sibling.BHasClass && sibling.BHasClass("SectionTitleRow")) ||
                    (sibling.BHasClass && sibling.BHasClass("SectionTitle")) ||
                    (sibling.BHasClass && sibling.BHasClass("RowSeparator"))) {
                    isBoundary = true;
                }
            } catch (e1) { globalThis.WarnLog("settings", "op failed: " + (e1 && e1.message ? e1.message : String(e1 || ""))); }
            if (isBoundary) break;
            try {
                if (!(sibling.BHasClass && sibling.BHasClass("SettingRow"))) continue;
            } catch (e2) {
                continue;
            }
            let runtimeKind = "";
            let runtimeKey = "";
            try {
                runtimeKind = sibling.GetAttributeString ? String(sibling.GetAttributeString(RUNTIME_ROW_KIND_ATTR, "") || "") : "";
                runtimeKey = sibling.GetAttributeString ? String(sibling.GetAttributeString(RUNTIME_ROW_KEY_ATTR, "") || "") : "";
            } catch (e3) {
                runtimeKind = "";
                runtimeKey = "";
            }
            if (!runtimeKey) continue;

            if (runtimeKind === "runtime_buttongroup") {
                if (resetRuntimeButtonGroupToDefault(runtimeKey, true)) changed++;
            } else if (runtimeKind === "runtime_slider") {
                const resetFn = sliderResetters[runtimeKey];
                if (typeof resetFn === "function") {
                    const before = Number(sliderState[runtimeKey]);
                    try { resetFn(); } catch (e4) { globalThis.WarnLog("settings", "op failed: " + (e4 && e4.message ? e4.message : String(e4 || ""))); }
                    const after = Number(sliderState[runtimeKey]);
                    if (!isFinite(before) || !isFinite(after) || Math.abs(before - after) > 0.000001) changed++;
                }
            }
        }
        return changed;
    }

    function createRuntimeSectionTitle(parent, title) {
        const localizedTitle = localize(title || "");
        if (typeof gCurrentSettingsSectionTitle !== "undefined") {
            gCurrentSettingsSectionTitle = String(title || "");
        } else {
            globalThis.gCurrentSettingsSectionTitle = String(title || "");
        }
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            return createSectionTitle(parent, title);
        }

        const titleRow = $.CreatePanel("Panel", parent, "");
        titleRow.AddClass("SectionTitleRow");
        titleRow.AddClass("SectionTitleStaticRow");
        const titleHead = $.CreatePanel("Panel", titleRow, "");
        titleHead.AddClass("SectionTitleInlineHead");
        const titleLabel = $.CreatePanel("Label", titleHead, "");
        titleLabel.AddClass("SectionTitle");
        titleLabel.AddClass("SectionTitleInlineLabel");
        titleLabel.text = localizedTitle;
        Q.tooltip.bindSectionPerfTooltip(titleRow, title, "", globalThis.currentTab, "", "", null);

        const resetBtn = $.CreatePanel("Button", titleHead, "");
        resetBtn.AddClass("SectionTitleActionBtn");
        resetBtn.AddClass("SectionResetBtn");
        const resetIcon = $.CreatePanel("Image", resetBtn, "", {
            src: "s2r://panorama/images/icons/icon_refresh.vsvg",
            defaultsrc: "",
            scaling: "contain"
        });
        resetIcon.AddClass("SectionTitleActionIcon");
        resetIcon.AddClass("SettingRowResetIcon");
        resetIcon.AddClass("QOLResetIcon");
        try { resetIcon.SetImage("s2r://panorama/images/icons/icon_refresh.vsvg"); } catch (e5) {
            globalThis.WarnLog("settings", "op failed: " + (e5 && e5.message ? e5.message : String(e5 || "")));
        }

        resetBtn.SetPanelEvent("onmouseover", () => {
            Q.tooltip.hideTextTooltip();
            Q.tooltip.showRowTooltip(
                resetBtn,
                "",
                localize("Reset section runtime options", true),
                PERF_IMPACT_TIER_NONE,
                ""
            );
        });
        resetBtn.SetPanelEvent("onmouseout", () => {
            Q.tooltip.hideTextTooltip();
            Q.tooltip.hideTooltipDeferred(resetBtn);
        });
        resetBtn.SetPanelEvent("onactivate", () => {
            const changed = resetRuntimeRowsInSectionFromTitleRow(titleRow);
            if (changed > 0) {
                Q.ui.configTab.setConfigFeedbackMessage("Section reset (" + String(changed) + " changed).", "success", 1500);
            } else {
                Q.ui.configTab.setConfigFeedbackMessage("Section already at defaults.", "info", 1300);
            }
        });

        return titleLabel;
    }

    function applyDefaultHeroSelection(heroId) {
        const normalizedHeroId = String(heroId || "");
        if (!/^hero_[a-z0-9_]+$/i.test(normalizedHeroId)) return false;
        const command = "selecthero " + normalizedHeroId;
        const didDispatch = Q.ui.consoleTab.runConsoleCommandBestEffort(command);
        if (didDispatch) {
            try {
                const root = globalThis.FindRootPanel();
                if (root && root.SetAttributeString) {
                    root.SetAttributeString(HERO_HINT_ATTR, normalizedHeroId);
                    root.SetAttributeString("QOL_LAST_SELECTED_HERO_HINT", normalizedHeroId);
                }
            } catch (e1) {
                globalThis.WarnLog("settings", "op failed: " + (e1 && e1.message ? e1.message : String(e1 || "")));
            }
        }
        return didDispatch;
    }

    function applyHealthbarTypeSelection(rawValue) {
        const normalizeFn = (typeof NormalizeHealthbarTypeValue === "function")
            ? NormalizeHealthbarTypeValue
            : (typeof globalThis.NormalizeHealthbarTypeValue === "function" ? globalThis.NormalizeHealthbarTypeValue : ((v) => Math.round(Number(v) || 0)));
        const nextType = normalizeFn(rawValue);
        const modCfg = getConfig();
        modCfg.HEALTHBAR_TYPE = nextType;
        modCfg.ENABLE_MINIMALIST_HEALTHBAR = (nextType === 1) ? 1 : 0;
        modCfg.ENABLE_FG_HEALTHBAR = (nextType === 2) ? 1 : 0;
    }

    // Sliders & Helpers
    function forceCenterSliderValueInput(inputPanel) {
        if (!inputPanel || !inputPanel.IsValid || !inputPanel.IsValid()) return;

        const applyCenteredTextStyle = (panel, insetPx) => {
            if (!panel || !panel.IsValid || !panel.IsValid()) return;
            try { panel.style.padding = "0px"; } catch (e0) { globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || ""))); }
            try { panel.style.paddingLeft = String(insetPx) + "px"; } catch (e1) { globalThis.WarnLog("settings", "op failed: " + (e1 && e1.message ? e1.message : String(e1 || ""))); }
            try { panel.style.paddingRight = "0px"; } catch (e2) { globalThis.WarnLog("settings", "op failed: " + (e2 && e2.message ? e2.message : String(e2 || ""))); }
            try { panel.style.margin = "0px"; } catch (e3) { globalThis.WarnLog("settings", "op failed: " + (e3 && e3.message ? e3.message : String(e3 || ""))); }
            try { panel.style.marginLeft = "0px"; } catch (e4) { globalThis.WarnLog("settings", "op failed: " + (e4 && e4.message ? e4.message : String(e4 || ""))); }
            try { panel.style.marginRight = "0px"; } catch (e5) { globalThis.WarnLog("settings", "op failed: " + (e5 && e5.message ? e5.message : String(e5 || ""))); }
            try { panel.style.textAlign = "center"; } catch (e6) { globalThis.WarnLog("settings", "op failed: " + (e6 && e6.message ? e6.message : String(e6 || ""))); }
            try { panel.style.verticalAlign = "center"; } catch (e7) { globalThis.WarnLog("settings", "op failed: " + (e7 && e7.message ? e7.message : String(e7 || ""))); }
            try { panel.style.x = String(insetPx) + "px"; } catch (e8) { globalThis.WarnLog("settings", "op failed: " + (e8 && e8.message ? e8.message : String(e8 || ""))); }
        };

        const applyNow = () => {
            if (!inputPanel || !inputPanel.IsValid || !inputPanel.IsValid()) return;
            try {
                inputPanel.style.padding = "0px";
                inputPanel.style.paddingLeft = "3px";
                inputPanel.style.paddingRight = "0px";
                inputPanel.style.textAlign = "center";
            } catch (e0) { globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || ""))); }

            let textEntry = null;
            try { textEntry = inputPanel.FindChildTraverse("TextEntry"); } catch (e9) { textEntry = null; }
            if (textEntry && textEntry.IsValid && textEntry.IsValid()) {
                try { textEntry.style.width = "100%"; } catch (e10) { globalThis.WarnLog("settings", "op failed: " + (e10 && e10.message ? e10.message : String(e10 || ""))); }
                applyCenteredTextStyle(textEntry, 3);
            }

            let contents = null;
            try { contents = inputPanel.FindChildTraverse("Contents"); } catch (e11) { contents = null; }
            if (contents && contents.IsValid && contents.IsValid()) {
                try { contents.style.width = "100%"; } catch (e12) { globalThis.WarnLog("settings", "op failed: " + (e12 && e12.message ? e12.message : String(e12 || ""))); }
                applyCenteredTextStyle(contents, 0);
                try { contents.style.horizontalAlign = "left"; } catch (e13) { globalThis.WarnLog("settings", "op failed: " + (e13 && e13.message ? e13.message : String(e13 || ""))); }
            }

            let textContents = null;
            try { textContents = inputPanel.FindChildTraverse("TextEntryContents"); } catch (e14) { textContents = null; }
            if (textContents && textContents.IsValid && textContents.IsValid()) {
                try { textContents.style.width = "100%"; } catch (e15) { globalThis.WarnLog("settings", "op failed: " + (e15 && e15.message ? e15.message : String(e15 || ""))); }
                try { textContents.style.horizontalAlign = "left"; } catch (e16) { globalThis.WarnLog("settings", "op failed: " + (e16 && e16.message ? e16.message : String(e16 || ""))); }
                applyCenteredTextStyle(textContents, 3);

                let childCount = 0;
                try { childCount = textContents.GetChildCount ? textContents.GetChildCount() : 0; } catch (e17) { childCount = 0; }
                for (let ci = 0; ci < childCount; ci++) {
                    let textChild = null;
                    try { textChild = textContents.GetChild(ci); } catch (e18) { textChild = null; }
                    if (!textChild || !textChild.IsValid || !textChild.IsValid()) continue;
                    try { textChild.style.width = "100%"; } catch (e19) { globalThis.WarnLog("settings", "op failed: " + (e19 && e19.message ? e19.message : String(e19 || ""))); }
                    try { textChild.style.horizontalAlign = "center"; } catch (e20) { globalThis.WarnLog("settings", "op failed: " + (e20 && e20.message ? e20.message : String(e20 || ""))); }
                    applyCenteredTextStyle(textChild, 3);
                }
            }

            let placeholder = null;
            try { placeholder = inputPanel.FindChildTraverse("PlaceholderText"); } catch (e21) { placeholder = null; }
            if (placeholder && placeholder.IsValid && placeholder.IsValid()) {
                applyCenteredTextStyle(placeholder, 3);
            }

            let plainLabel = null;
            try { plainLabel = inputPanel.FindChildTraverse("Label"); } catch (e22) { plainLabel = null; }
            if (plainLabel && plainLabel.IsValid && plainLabel.IsValid()) {
                applyCenteredTextStyle(plainLabel, 3);
            }

            let cursor = null;
            try { cursor = inputPanel.FindChildTraverse("TextEntryCursor"); } catch (e23) { cursor = null; }
            if (cursor && cursor.IsValid && cursor.IsValid()) {
                applyCenteredTextStyle(cursor, 3);
            }
        };

        applyNow();
        $.Schedule(0.0, applyNow);
        $.Schedule(0.03, applyNow);
        $.Schedule(0.08, applyNow);

        inputPanel.SetPanelEvent("ontextentrychange", applyNow);
        inputPanel.SetPanelEvent("onfocus", applyNow);
        inputPanel.SetPanelEvent("onblur", applyNow);
    }

    function createSliderRow(parent, label, configId, shapeKey, description, isAngle, inlineCheckbox) {
        const shape = SLIDER_SHAPES[shapeKey];
        if (!shape) {
            $.Msg("[QOLLock] ERROR: missing slider shape '" + shapeKey + "' for " + configId);
            return createRow(parent, label, configId, "slider", 0, 1, 0.05, null, description || null);
        }
        const type = isAngle ? "angle_slider" : "slider";
        if (inlineCheckbox && globalThis.gSearchCollectMode) {
            createRow(parent, inlineCheckbox.label, inlineCheckbox.key, "toggle", null, null, null, null, inlineCheckbox.description);
        }
        return createRow(parent, label, configId, type, shape.min, shape.max, shape.step,
            inlineCheckbox ? { inlineCheckbox } : null, description || null);
    }

    function getDefaultHeroIconPath(heroId) {
        const normalizedHeroId = String(heroId || "");
        let heroAlias = normalizedHeroId.indexOf("hero_") === 0 ? normalizedHeroId.substring(5) : normalizedHeroId;
        if (!heroAlias) heroAlias = "werewolf";
        const heroIconAliasMap = {
            viper: "kali",
            krill: "digger",
            forge: "engineer",
            ghost: "spectre",
            orion: "archer",
            atlas: "bull",
            dynamo: "sumo"
        };
        if (Object.prototype.hasOwnProperty.call(heroIconAliasMap, heroAlias)) {
            heroAlias = heroIconAliasMap[heroAlias];
        }
        return "s2r://panorama/images/heroes/" + heroAlias + "_mm_psd.vtex";
    }

    function getLanguageIconPath(languageValue) {
        const normalizedValue = String(languageValue === undefined || languageValue === null ? "" : languageValue);
        let languageIconName = "english";
        const langMap = {
            "1": "russian",
            "2": "ukraine",
            "3": "poland",
            "4": "bulgaria",
            "11": "belarus",
            "5": "japan",
            "6": "chinese",
            "7": "french",
            "8": "portuguese",
            "9": "brazil",
            "10": "spanish",
            "12": "korean",
            "13": "italian",
            "14": "turkish"
        };
        if (Object.prototype.hasOwnProperty.call(langMap, normalizedValue)) {
            languageIconName = langMap[normalizedValue];
        }
        return "s2r://panorama/images/qollock/" + languageIconName + "_png.vtex";
    }

    // Separators, Section Titles & Collapsible Sections
    function createSeparator(parent) {
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            globalThis.gSearchCollectState.currentSection = null;
            return null;
        }
        const sep = $.CreatePanel("Panel", parent, "");
        sep.AddClass("RowSeparator");
        return sep;
    }

    function createSectionTitle(parent, title, configIdForPerf, customizeElement, sectionMeta) {
        const localizedTitle = localize(title || "");
        if (typeof gCurrentSettingsSectionTitle !== "undefined") {
            gCurrentSettingsSectionTitle = String(title || "");
        } else {
            globalThis.gCurrentSettingsSectionTitle = String(title || "");
        }
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            const aliases = Array.isArray(sectionMeta?.searchAliases)
                ? sectionMeta.searchAliases.flatMap(a => [a, localize(a)])
                : [];
            if (title) aliases.unshift(title);
            const section = {
                title: localizedTitle,
                aliases: aliases.filter(Boolean).map(a => String(a).toLowerCase()),
                rows: []
            };
            globalThis.gSearchCollectState.sections.push(section);
            globalThis.gSearchCollectState.currentSection = section;
            if (customizeElement) Q.ui.customize?.collectEntry(customizeElement);
            return null;
        }
        const titleRow = $.CreatePanel("Panel", parent, "");
        titleRow.AddClass("SectionTitleRow");
        titleRow.AddClass("SectionTitleStaticRow");
        const titleHead = $.CreatePanel("Panel", titleRow, "");
        titleHead.AddClass("SectionTitleInlineHead");
        const titleLabel = $.CreatePanel("Label", titleHead, "");
        titleLabel.AddClass("SectionTitle");
        titleLabel.AddClass("SectionTitleInlineLabel");
        titleLabel.text = localizedTitle;
        Q.tooltip.bindSectionPerfTooltip(titleRow, title, "", globalThis.currentTab, configIdForPerf || "", "toggle", null);
        const extraKeys = Array.isArray(sectionMeta?.resetKeys) ? sectionMeta.resetKeys : [];
        createSectionResetButton(titleRow, () => {
            const keys = collectResetKeysFromSectionTitleRow(titleRow);
            if (!extraKeys.length) return keys;
            const seen = Object.fromEntries(keys.map(k => [k, true]));
            for (const k of extraKeys) {
                if (k && !seen[k]) {
                    seen[k] = true;
                    keys.push(k);
                }
            }
            return keys;
        }, null, titleHead);
        if (customizeElement) Q.ui.customize?.createEntryAction(titleRow, customizeElement);
        return titleLabel;
    }

    function createSubGroupHeader(parent, title) {
        const localizedTitle = localize(title || "");
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            return null;
        }
        const row = $.CreatePanel("Panel", parent, "");
        row.AddClass("QOLSubGroupHeader");
        const lbl = $.CreatePanel("Label", row, "");
        lbl.AddClass("QOLSubGroupHeaderLabel");
        lbl.text = localizedTitle;
        return lbl;
    }

    function createCustomizeRow(parent, label, elementId, description, extraAliases) {
        const localizedLabel = localize(label || "");
        const localizedDescription = localize(description || "");
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            const element = Q.presentation?.elements?.find(item => item.id === elementId);
            const aliases = [
                label, localizedLabel, description, localizedDescription,
                ...(Array.isArray(extraAliases) ? extraAliases.flatMap(a => [a, localize(a)]) : []),
                ...(element ? [element.name, ...element.fields.flatMap(f => [f.key, f.label, localize(f.label)])] : [])
            ];
            Q.ui.search.getActiveSearchCollectSection().rows.push(Q.ui.search.buildSearchCollectedRow(
                localizedLabel,
                "",
                "customize",
                null,
                null,
                null,
                [{ elementId, rowLabel: localizedLabel }],
                localizedDescription || localize(element?.name || ""),
                aliases
            ));
            return null;
        }
        const row = $.CreatePanel("Panel", parent, "");
        if (globalThis.gSearchResultRenderMode) row.AddClass("SearchResultRow");
        row.AddClass("SettingRow");
        row.AddClass("RowTypeCustomize");
        const labelContainer = $.CreatePanel("Panel", row, "");
        labelContainer.AddClass("LabelContainer");
        const lbl = $.CreatePanel("Label", labelContainer, "");
        lbl.AddClass("SettingLabel");
        lbl.text = localizedLabel;
        if (localizedDescription) {
            row.SetPanelEvent("onmouseover", () => {
                Q.tooltip.showRowTooltip(row, "", localizedDescription, PERF_IMPACT_TIER_NONE, "");
            });
            row.SetPanelEvent("onmouseout", () => {
                Q.tooltip.hideTooltipDeferred(row);
            });
        }
        const action = Q.ui.customize?.createEntryAction(row, elementId);
        if (action) action.AddClass("SettingControlRoot");
        return row;
    }

    function createSectionInlineIconButton(titleLabel, buttonId, iconSrc, tooltipText) {
        if (typeof QOL !== "undefined" && QOL.ui && QOL.ui.configTab && typeof QOL.ui.configTab.createSectionInlineIconButton === "function") {
            return QOL.ui.configTab.createSectionInlineIconButton(titleLabel, buttonId, iconSrc, tooltipText);
        }
        if (typeof globalThis.CreateSectionInlineIconButton === "function" && globalThis.CreateSectionInlineIconButton !== createSectionInlineIconButton) {
            return globalThis.CreateSectionInlineIconButton(titleLabel, buttonId, iconSrc, tooltipText);
        }
        return null;
    }

    function createSectionTitleCheckboxToggle(titleHead, label, configId, toggleOptions) {
        if (!titleHead || !titleHead.IsValid || !titleHead.IsValid() || !configId) return null;
        const localizedLabel = localize(label || "");
        const invertToggle = !!(toggleOptions && toggleOptions.invert === true);
        const refreshListOnChange = !!(toggleOptions && toggleOptions.refreshListOnChange === true);
        const description = (toggleOptions && toggleOptions.description) ? String(toggleOptions.description) : "";
        const isAvailableFn = (toggleOptions && typeof toggleOptions.isAvailableFn === "function") ? toggleOptions.isAvailableFn : null;

        const getIsActive = () => {
            const rawActive = (getConfig()[configId] === 1);
            return invertToggle ? !rawActive : rawActive;
        };
        const getIsAvailable = () => {
            if (!isAvailableFn) return true;
            try { return isAvailableFn() === true; } catch (eAvail) { return true; }
        };

        const btn = $.CreatePanel("ToggleButton", titleHead, String(configId).replace(/[^A-Za-z0-9_]/g, "_") + "SectionTitleCheckbox");
        btn.AddClass("SectionTitleCheckboxToggle");
        btn.AddClass("InlineSecondaryCheckboxBtn");
        btn.AddClass("MultiCheckboxBtn");
        btn.AddClass("CitadelSettingsCheckbox");
        const lbl = $.CreatePanel("Label", btn, "");
        lbl.AddClass("SectionTitleCheckboxLabel");
        lbl.AddClass("MultiCheckboxLabel");
        lbl.text = localizedLabel;

        const update = () => {
            const isActive = getIsActive();
            const isAvailable = getIsAvailable();
            try { btn.SetSelected(isActive); } catch (eSel) {
                globalThis.WarnLog("settings", "op failed: " + (eSel && eSel.message ? eSel.message : String(eSel || "")));
            }
            btn.SetHasClass("selected", isActive);
            btn.SetHasClass("IsSelected", isActive);
            btn.SetHasClass("Active", isActive);
            btn.SetHasClass("Disabled", !isAvailable);
            btn.hittest = isAvailable;
            btn.hittestchildren = isAvailable;
        };
        update();

        btn.SetPanelEvent("onmouseover", () => {
            Q.tooltip.hideTextTooltip();
            Q.tooltip.showRowTooltip(
                btn,
                "",
                localize(description || label || configId, true),
                PERF_IMPACT_TIER_NONE,
                ""
            );
        });
        btn.SetPanelEvent("onmouseout", () => {
            Q.tooltip.hideTooltipDeferred(btn);
        });
        btn.SetPanelEvent("onactivate", () => {
            if (!getIsAvailable()) {
                update();
                return;
            }
            const nextActive = !getIsActive();
            getConfig()[configId] = invertToggle ? (nextActive ? 0 : 1) : (nextActive ? 1 : 0);
            if (toggleOptions && typeof toggleOptions.onToggle === "function") toggleOptions.onToggle(nextActive, getConfig());
            update();
            globalThis.SaveAndSync();
            if (refreshListOnChange) Q.ui.window.requestSettingsListRefresh(0, true);
            if (toggleOptions && typeof toggleOptions.onChanged === "function") toggleOptions.onChanged();
        });

        Q.ui.window.registerSettingsListRowSync(() => {
            if (!btn || !btn.IsValid || !btn.IsValid()) return false;
            update();
            return true;
        });
        btn.qolRefreshTitleCheckbox = update;
        return btn;
    }

    function createAnimatedInlineToggleSection(parent, title, enableConfigId, enableDescription, buildRowsFn, enableToggleOptions, sectionOptions) {
        const localizedTitle = localize(title || "");
        if (typeof gCurrentSettingsSectionTitle !== "undefined") {
            gCurrentSettingsSectionTitle = String(title || "");
        } else {
            globalThis.gCurrentSettingsSectionTitle = String(title || "");
        }
        const invertEnableToggle = !!(enableToggleOptions && enableToggleOptions.invert === true);
        const customIsEnabledFn = (sectionOptions && typeof sectionOptions.isEnabledFn === "function") ? sectionOptions.isEnabledFn : null;
        const customOnToggleFn = (sectionOptions && typeof sectionOptions.onToggleFn === "function") ? sectionOptions.onToggleFn : null;
        const keepExpandedWhenEmpty = !!(sectionOptions && sectionOptions.keepExpandedWhenEmpty === true);
        const getSectionEnabled = () => {
            if (customIsEnabledFn) return customIsEnabledFn(getConfig()) === true;
            return invertEnableToggle ? (getConfig()[enableConfigId] !== 1) : (getConfig()[enableConfigId] === 1);
        };

        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            createSectionTitle(parent, title, null, sectionOptions?.customizeElement, sectionOptions);
            if (enableConfigId) {
                const searchToggleOptions = invertEnableToggle ? [{ invert: true }] : null;
                createRow(parent, "Enable", enableConfigId, "toggle", null, null, null, searchToggleOptions, enableDescription || "");
            }
            if (buildRowsFn) {
                safeUiRun("Section[" + title + "] search collect", () => buildRowsFn(parent));
            }
            return null;
        }

        const safeTitleId = String(title || "Section").replace(/[^A-Za-z0-9]/g, "");
        const titleRow = $.CreatePanel("Panel", parent, safeTitleId + "SectionTitleRow");
        titleRow.AddClass("SectionTitleRow");

        const titleHead = $.CreatePanel("Panel", titleRow, safeTitleId + "SectionTitleHead");
        titleHead.AddClass("SectionTitleInlineHead");

        const titleLabel = $.CreatePanel("Label", titleHead, safeTitleId + "SectionTitle");
        titleLabel.AddClass("SectionTitle");
        titleLabel.AddClass("SectionTitleInlineLabel");
        titleLabel.text = localizedTitle;
        Q.tooltip.bindSectionPerfTooltip(titleRow, title, enableDescription || "", globalThis.currentTab, enableConfigId || "", "toggle", enableToggleOptions || null);

        const body = $.CreatePanel("Panel", parent, safeTitleId + "SectionBody");
        body.AddClass("SettingsSectionBody");

        createSectionResetButton(titleRow, () => {
            const keys = [...new Set(sectionOptions?.resetKeys || [])];
            const seen = Object.fromEntries(keys.map(key => [key, true]));
            collectResetKeysFromPanel(body, keys, seen);
            collectResetKeysFromPanel(titleRow, keys, seen);
            if (sectionOptions && sectionOptions.titleCheckbox && sectionOptions.titleCheckbox.configId && !seen[sectionOptions.titleCheckbox.configId]) {
                keys.push(sectionOptions.titleCheckbox.configId);
                seen[sectionOptions.titleCheckbox.configId] = true;
            }
            return keys;
        }, enableConfigId, titleHead);

        const toggleBtn = $.CreatePanel("Panel", titleRow, safeTitleId + "SectionToggle");
        toggleBtn.AddClass("SectionInlineToggleBtn");
        const toggleSwitchButton = $.CreatePanel("Button", toggleBtn, safeTitleId + "SectionToggleButton");
        toggleSwitchButton.AddClass("SwitchButton");
        const toggleHandle = $.CreatePanel("Panel", toggleSwitchButton, "handle");
        toggleHandle.AddClass("SectionInlineToggleHandle");

        if (sectionOptions?.customizeElement) Q.ui.customize?.createEntryAction(titleRow, sectionOptions.customizeElement);

        let titleCheckboxBtn = null;
        if (sectionOptions && sectionOptions.titleCheckbox) {
            sectionOptions.titleCheckbox.isAvailableFn = getSectionEnabled;
            titleCheckboxBtn = createSectionTitleCheckboxToggle(
                titleRow,
                sectionOptions.titleCheckbox.label,
                sectionOptions.titleCheckbox.configId,
                sectionOptions.titleCheckbox
            );
        }

        let animToken = 0;
        let lastAppliedEnabled = null;
        let lastAppliedBodyOpen = null;
        let userOpenedThisMount = false;
        const applyBodyState = (enabled, animate, forceBodyOpen) => {
            const bodyOpen = forceBodyOpen !== undefined ? forceBodyOpen : enabled;
            lastAppliedEnabled = enabled;
            toggleBtn.SetHasClass("Active", enabled);
            toggleBtn.SetHasClass("ToggleOn", enabled);
            toggleBtn.SetHasClass("ToggleOff", !enabled);
            if (titleCheckboxBtn && titleCheckboxBtn.qolRefreshTitleCheckbox) {
                titleCheckboxBtn.qolRefreshTitleCheckbox();
            }

            if (lastAppliedBodyOpen === bodyOpen && animate) return;
            lastAppliedBodyOpen = bodyOpen;
            animToken++;
            const token = animToken;

            if (!animate) {
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("Collapsed", !bodyOpen);
                body.hittest = bodyOpen;
                body.hittestchildren = bodyOpen;
                return;
            }

            if (bodyOpen) {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("ShowPrep", true);
                body.hittest = true;
                body.hittestchildren = true;
                $.Schedule(0.01, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("ShowPrep", false);
                });
            } else {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", true);
                body.hittest = false;
                body.hittestchildren = false;
                $.Schedule(0.17, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("Hiding", false);
                    body.SetHasClass("Collapsed", true);
                });
            }
        };
        const initialEnabled = getSectionEnabled();
        userOpenedThisMount = initialEnabled;
        applyBodyState(initialEnabled, false, initialEnabled);

        Q.ui.window.registerSettingsListRowSync(() => {
            if (!body || !body.IsValid || !body.IsValid()) return false;
            const currentEnabled = getSectionEnabled();
            const nextBodyOpen = keepExpandedWhenEmpty ? (currentEnabled || userOpenedThisMount) : currentEnabled;
            if (currentEnabled !== lastAppliedEnabled || nextBodyOpen !== lastAppliedBodyOpen) {
                applyBodyState(currentEnabled, false, nextBodyOpen);
            }
            return true;
        });

        toggleSwitchButton.SetPanelEvent("onactivate", () => {
            $.DispatchEvent("UIHideTextTooltip");
            const nextEnabled = !getSectionEnabled();
            if (customOnToggleFn) {
                customOnToggleFn(nextEnabled, getConfig());
            } else if (enableConfigId) {
                getConfig()[enableConfigId] = invertEnableToggle ? (nextEnabled ? 0 : 1) : (nextEnabled ? 1 : 0);
            }
            userOpenedThisMount = nextEnabled;
            applyBodyState(getSectionEnabled(), true, nextEnabled);
            globalThis.SaveAndSync();
            Q.ui.window.runSettingsListRowSync();
        });

        if (buildRowsFn) {
            safeUiRun("Section[" + title + "] build", () => buildRowsFn(body));
        }
        return body;
    }

    function createCollapsibleSubSection(parent, title, buildRowsFn) {
        const localizedTitle = localize(title || "");
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            if (buildRowsFn) buildRowsFn(parent);
            return null;
        }

        const safeTitleId = String(title || "SubSection").replace(/[^A-Za-z0-9]/g, "");
        const header = $.CreatePanel("Button", parent, safeTitleId + "SubSectionHeader");
        header.AddClass("QOLCollapsibleSubHeader");

        const chevron = $.CreatePanel("Panel", header, safeTitleId + "SubSectionChevron");
        chevron.AddClass("QOLCollapsibleSubChevron");

        const headLabel = $.CreatePanel("Label", header, safeTitleId + "SubSectionTitle");
        headLabel.AddClass("QOLCollapsibleSubLabel");
        headLabel.text = localizedTitle;

        const body = $.CreatePanel("Panel", parent, safeTitleId + "SubSectionBody");
        body.AddClass("SettingsSectionBody");

        let expanded = false;
        let animToken = 0;
        const applyBodyState = (open, animate) => {
            animToken++;
            const token = animToken;
            header.SetHasClass("Expanded", open);
            if (!animate) {
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("Collapsed", !open);
                body.hittest = open;
                body.hittestchildren = open;
                return;
            }
            if (open) {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("ShowPrep", true);
                body.hittest = true;
                body.hittestchildren = true;
                $.Schedule(0.01, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("ShowPrep", false);
                });
            } else {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", true);
                body.hittest = false;
                body.hittestchildren = false;
                $.Schedule(0.17, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("Hiding", false);
                    body.SetHasClass("Collapsed", true);
                });
            }
        };
        applyBodyState(false, false);

        header.SetPanelEvent("onactivate", () => {
            $.DispatchEvent("UIHideTextTooltip");
            expanded = !expanded;
            applyBodyState(expanded, true);
        });

        if (buildRowsFn) buildRowsFn(body);
        return body;
    }

    function createDependentGroup(parent, isVisibleFn, buildRowsFn, groupOptions) {
        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            if (buildRowsFn) safeUiRun("DependentGroup search collect", () => buildRowsFn(parent));
            return null;
        }
        const opts = groupOptions || {};
        const body = $.CreatePanel("Panel", parent, opts.id || "");
        body.AddClass("SettingsSectionBody");
        if (opts.indent !== false) {
            body.AddClass("SettingSubGroup");
            if (opts.nested) body.AddClass("SettingSubGroupNested");
        }

        let animToken = 0;
        const evaluateVisible = () => {
            try { return isVisibleFn(getConfig()) === true; } catch (_) { return false; }
        };
        const applyBodyState = (visible, animate) => {
            animToken++;
            const token = animToken;
            if (!animate) {
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("Collapsed", !visible);
                body.hittest = visible;
                body.hittestchildren = visible;
                return;
            }
            if (visible) {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("Hiding", false);
                body.SetHasClass("ShowPrep", true);
                body.hittest = true;
                body.hittestchildren = true;
                $.Schedule(0.01, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("ShowPrep", false);
                });
            } else {
                body.SetHasClass("Collapsed", false);
                body.SetHasClass("ShowPrep", false);
                body.SetHasClass("Hiding", true);
                body.hittest = false;
                body.hittestchildren = false;
                $.Schedule(0.17, () => {
                    if (!body || !body.IsValid || !body.IsValid()) return;
                    if (animToken !== token) return;
                    body.SetHasClass("Hiding", false);
                    body.SetHasClass("Collapsed", true);
                });
            }
        };

        let lastVisible = evaluateVisible();
        applyBodyState(lastVisible, false);

        const syncVisibility = (animate) => {
            if (!body || !body.IsValid || !body.IsValid()) return false;
            const nextVisible = evaluateVisible();
            if (nextVisible !== lastVisible) {
                lastVisible = nextVisible;
                applyBodyState(nextVisible, animate);
            }
            return true;
        };

        if (Array.isArray(globalThis.gEnumSectionSyncCallbacks)) {
            globalThis.gEnumSectionSyncCallbacks.push(() => syncVisibility(true));
        }
        Q.ui.window.registerSettingsListRowSync(() => syncVisibility(true));

        if (buildRowsFn) {
            safeUiRun("DependentGroup build", () => buildRowsFn(body));
        }
        return body;
    }

    function createAnimatedInlineEnumSection(parent, title, configId, activeValue, buildRowsFn) {
        return createDependentGroup(
            parent,
            cfg => cfg[configId] === activeValue,
            buildRowsFn,
            { id: String(title || "Section").replace(/[^A-Za-z0-9]/g, "") + "EnumSectionBody" }
        );
    }

    function refreshEnumSections() {
        const callbacks = globalThis.gEnumSectionSyncCallbacks;
        if (!Array.isArray(callbacks)) return;
        for (let i = callbacks.length - 1; i >= 0; i--) {
            let keep = true;
            try {
                keep = (callbacks[i]() !== false);
            } catch (e) {
                keep = false;
                globalThis.WarnLog("settings", "op failed: " + (e && e.message ? e.message : String(e || "")));
            }
            if (!keep) callbacks.splice(i, 1);
        }
    }

    function collectSchemaItemKeys(items, outKeys) {
        if (!Array.isArray(items)) return outKeys;
        for (const item of items) {
            if (!item) continue;
            if (item.key) outKeys.push(item.key);
            if (item.type === "multitoggle" && Array.isArray(item.options)) {
                for (const opt of item.options) if (opt && opt.key) outKeys.push(opt.key);
            }
            if (item.customize) {
                const cKeys = Q.ui.customize?.entryKeys?.(item.customize) || [];
                for (const ck of cKeys) outKeys.push(ck);
            }
            if (item.type === "customize" && item.elementId) {
                const cKeys = Q.ui.customize?.entryKeys?.(item.elementId) || [];
                for (const ck of cKeys) outKeys.push(ck);
            }
            if (Array.isArray(item.resetKeys)) {
                for (const rk of item.resetKeys) outKeys.push(rk);
            }
            if (Array.isArray(item.children)) collectSchemaItemKeys(item.children, outKeys);
            if (Array.isArray(item.items)) collectSchemaItemKeys(item.items, outKeys);
        }
        return outKeys;
    }

    function renderSchemaItems(parent, items, inheritedAliases, depth) {
        if (!Array.isArray(items)) return;
        const level = depth || 0;
        const parentAliases = Array.isArray(inheritedAliases) ? inheritedAliases : [];

        for (const item of items) {
            if (!item) continue;
            safeUiRun("Item[" + String(item.label || item.title || item.key || item.type || "unknown") + "]", () => {
                const renderOne = (host) => {
                    const itemAliases = [
                        ...parentAliases,
                        ...(Array.isArray(item.searchAliases) ? item.searchAliases : [])
                    ];

                    if (item.type === "subgroup") {
                        if (item.collapsible) {
                            createCollapsibleSubSection(host, item.title, (subBody) => {
                                renderSchemaItems(subBody, item.items, itemAliases, level);
                            });
                        } else {
                            createSubGroupHeader(host, item.title);
                            renderSchemaItems(host, item.items, itemAliases, level);
                        }
                        return;
                    }

                    if (item.type === "customize") {
                        createCustomizeRow(host, item.label, item.elementId, item.description || "", itemAliases);
                        return;
                    }

                    if (item.type === "custom") {
                        if (typeof item.render === "function") item.render(host);
                        return;
                    }

                    const childKeys = Array.isArray(item.children) ? collectSchemaItemKeys(item.children, []) : [];
                    const rowMeta = {
                        customize: item.customize || null,
                        extraResetKeys: [
                            ...childKeys,
                            ...(Array.isArray(item.resetKeys) ? item.resetKeys : [])
                        ],
                        searchAliases: itemAliases,
                        onAfterChange: item.onAfterChange || null
                    };

                    let row = null;
                    if (item.type === "slider" || item.type === "angle_slider") {
                        const shape = item.shape ? SLIDER_SHAPES[item.shape] : null;
                        const min = shape ? shape.min : item.min;
                        const max = shape ? shape.max : item.max;
                        const step = shape ? shape.step : item.step;
                        row = createRow(host, item.label, item.key, item.type, min, max, step,
                            item.inlineCheckbox ? { inlineCheckbox: item.inlineCheckbox } : null,
                            item.description || null, rowMeta);
                    } else if (item.type === "dropdown") {
                        const opts = typeof item.options === "function"
                            ? item.options()
                            : (Array.isArray(item.options) ? item.options : getDropdownOptions(item.key));
                        row = createRow(host, item.label, item.key, "dropdown", null, null, null, opts, item.description || null, rowMeta);
                    } else if (item.type === "palette") {
                        row = createRow(host, item.label, item.key, "palette", null, null, null,
                            item.options || QOL_COLOR_PALETTE_OPTIONS, item.description || null, rowMeta);
                    } else if (item.type === "multitoggle") {
                        row = createRow(host, item.label, item.key || null, "multitoggle", null, null, null,
                            item.options || [], item.description || null, rowMeta);
                    } else if (item.type === "buttongroup") {
                        row = createRow(host, item.label, item.key, "buttongroup", null, null, null,
                            item.options || [], item.description || null, rowMeta);
                    } else if (item.type === "actionbutton") {
                        row = createRow(host, item.label, item.key, "actionbutton", null, null, null,
                            item.options || [], item.description || null, rowMeta);
                    } else {
                        const toggleOpts = item.invert ? [{ invert: true }] : (item.toggleOptions || null);
                        row = createRow(host, item.label, item.key, "toggle", null, null, null, toggleOpts, item.description || null, rowMeta);
                    }

                    if (row && typeof item.onMount === "function") {
                        safeUiRun("Item.onMount[" + String(item.label || item.key) + "]", () => item.onMount(row));
                    }

                    if (Array.isArray(item.children) && item.children.length > 0) {
                        const childVisible = typeof item.childWhen === "function"
                            ? item.childWhen
                            : (cfg => item.invert ? Number(cfg[item.key]) !== 1 : Number(cfg[item.key]) === 1);
                        const nextAliases = [...itemAliases, item.label].filter(Boolean);
                        createDependentGroup(host, childVisible, (subBody) => {
                            renderSchemaItems(subBody, item.children, nextAliases, level + 1);
                        }, { nested: level > 0, indent: item.indentChildren !== false });
                    }
                };

                if (typeof item.when === "function") {
                    createDependentGroup(parent, item.when, renderOne, { indent: item.indent === true, nested: level > 0 });
                } else {
                    renderOne(parent);
                }
            });
        }
    }

    function renderSections(parent, sections) {
        if (!Array.isArray(sections)) return;
        let renderedCount = 0;
        for (const section of sections) {
            if (!section) continue;
            if (renderedCount > 0) createSeparator(parent);
            renderedCount++;
            safeUiRun("Section[" + String(section.title || "unnamed") + "]", () => {
                const sectionMeta = {
                    customizeElement: section.customize || null,
                    resetKeys: Array.isArray(section.resetKeys) ? section.resetKeys : [],
                    searchAliases: Array.isArray(section.searchAliases) ? section.searchAliases : [],
                    isEnabledFn: section.isEnabledFn || null,
                    onToggleFn: section.onToggleFn || null,
                    keepExpandedWhenEmpty: section.keepExpandedWhenEmpty === true
                };
                const buildBody = (section.items || typeof section.render === "function")
                    ? (body) => {
                        if (Array.isArray(section.items)) renderSchemaItems(body, section.items, [], 0);
                        if (typeof section.render === "function") section.render(body);
                    }
                    : null;

                if (section.enableKey || typeof section.isEnabledFn === "function") {
                    const toggleOpts = section.invert ? { invert: true } : null;
                    createAnimatedInlineToggleSection(
                        parent,
                        section.title,
                        section.enableKey || "",
                        section.description || "",
                        buildBody,
                        toggleOpts,
                        sectionMeta
                    );
                } else {
                    createSectionTitle(parent, section.title, section.perfConfigId || null, section.customize || null, sectionMeta);
                    if (buildBody) buildBody(parent);
                }
            });
        }
    }

    // Main Procedural Row Builders
    function createRow(parent, label, configId, type, min, max, step, options, description, rowMeta) {
        const meta = (rowMeta && typeof rowMeta === "object") ? rowMeta : null;
        const tooltip = Q.tooltip;
        const localizedLabel = localize(label || "");
        const effectiveDescription = tooltip.getSettingDescriptionOverride(
            configId,
            label,
            description || "",
            tooltip.getCurrentCategoryKey()
        );
        const localizedDescription = localize(effectiveDescription || "");

        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            const extraAliases = [label];
            if (Array.isArray(meta?.searchAliases)) {
                for (const alias of meta.searchAliases) {
                    if (!alias) continue;
                    extraAliases.push(alias);
                    const locAlias = localize(alias);
                    if (locAlias && locAlias !== alias) extraAliases.push(locAlias);
                }
            }
            Q.ui.search.getActiveSearchCollectSection().rows.push(Q.ui.search.buildSearchCollectedRow(
                localizedLabel,
                configId,
                type,
                min,
                max,
                step,
                options,
                localizedDescription,
                extraAliases
            ));
            if (meta?.customize) Q.ui.customize?.collectEntry(meta.customize);
            return;
        }

        const perfImpactInfo = tooltip.buildPerfImpactLine(configId, type, options);
        const rowPerfTier = perfImpactInfo?.tier || PERF_IMPACT_TIER_NONE;
        const rowTooltipPerfLine = perfImpactInfo?.line || "";
        const rowCreatedBy = tooltip.getSettingCreatedBy(configId, label);
        const hasRowTooltip = tooltip.hasMeaningfulContent(rowPerfTier, localizedDescription, rowCreatedBy);

        const row = $.CreatePanel("Panel", parent, "");
        if (globalThis.gSearchResultRenderMode) row.AddClass("SearchResultRow");
        row.AddClass("SettingRow");
        if (configId) row.AddClass("SettingRow_" + String(configId).replace(/[^A-Za-z0-9_]/g, "_"));

        const isRuntimeSliderRow = (type === "runtime_slider");
        const isRuntimeButtonGroupRow = (type === "runtime_buttongroup");
        if (type === "slider" || type === "angle_slider" || isRuntimeSliderRow) row.AddClass("RowTypeSlider");
        else if (type === "multitoggle") row.AddClass("RowTypeMultiToggle");
        else if (type === "buttongroup") row.AddClass("RowTypeButtonGroup");
        else if (type === "palette") row.AddClass("RowTypePalette");
        else if (type === "runtime_buttongroup") row.AddClass("RowTypeButtonGroup");
        else if (type === "dropdown") row.AddClass("RowTypeDropDown");
        else if (type === "actionbutton") row.AddClass("RowTypeAction");
        else row.AddClass("RowTypeToggle");

        const labelContainer = $.CreatePanel("Panel", row, "");
        labelContainer.AddClass("LabelContainer");
        const lbl = $.CreatePanel("Label", labelContainer, "");
        lbl.AddClass("SettingLabel");
        lbl.text = localizedLabel;

        const rowConfigKeys = collectRowConfigKeys(configId, type, options);
        if (Array.isArray(meta?.extraResetKeys) && meta.extraResetKeys.length > 0) {
            const modCfg = getConfig();
            const defCfg = globalThis.DEFAULT_CONFIG;
            const seen = Object.fromEntries(rowConfigKeys.map(k => [k, true]));
            for (const extraKey of meta.extraResetKeys) {
                if (!extraKey || seen[extraKey]) continue;
                if (!Object.prototype.hasOwnProperty.call(modCfg, extraKey) || !Object.prototype.hasOwnProperty.call(defCfg, extraKey)) continue;
                seen[extraKey] = true;
                rowConfigKeys.push(extraKey);
            }
        }
        if (row && row.SetAttributeString) {
            try { row.SetAttributeString(SETTING_ROW_RESET_KEYS_ATTR, rowConfigKeys.join(",")); } catch (e0) {
                globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || "")));
            }
        }

        let rowResetBtn = null;
        const hooks = {};
        let showCustomRowTooltip = () => {};
        let hideCustomRowTooltip = () => {};

        if (rowConfigKeys.length > 0 || isRuntimeSliderRow || isRuntimeButtonGroupRow) {
            rowResetBtn = $.CreatePanel("Button", labelContainer, "");
            rowResetBtn.AddClass("SettingRowResetBtn");
            if (isRuntimeSliderRow || isRuntimeButtonGroupRow) {
                rowResetBtn.AddClass("RuntimeAlwaysVisible");
            }
            const rowResetIcon = $.CreatePanel("Image", rowResetBtn, "", {
                src: "s2r://panorama/images/icons/icon_refresh.vsvg",
                defaultsrc: "",
                scaling: "contain"
            });
            rowResetIcon.AddClass("SettingRowResetIcon");
            rowResetIcon.AddClass("QOLResetIcon");
            try { rowResetIcon.SetImage("s2r://panorama/images/icons/icon_refresh.vsvg"); } catch (eImg) {
                globalThis.WarnLog("settings", "op failed: " + (eImg && eImg.message ? eImg.message : String(eImg || "")));
            }
            rowResetBtn.SetPanelEvent("onmouseover", () => {
                hideCustomRowTooltip();
                Q.tooltip.hideTextTooltip();
                Q.tooltip.showRowTooltip(
                    rowResetBtn,
                    "",
                    localize((isRuntimeSliderRow || isRuntimeButtonGroupRow) ? "Reset to default value" : "Reset row to defaults", true),
                    PERF_IMPACT_TIER_NONE,
                    ""
                );
            });
            rowResetBtn.SetPanelEvent("onmouseout", () => {
                Q.tooltip.hideTextTooltip();
                Q.tooltip.hideTooltipDeferred(rowResetBtn);
            });
            rowResetBtn.SetPanelEvent("onactivate", () => {
                if (isRuntimeSliderRow || isRuntimeButtonGroupRow) {
                    hooks.reset?.();
                    return;
                }
                const changedCount = resetAndSaveConfigKeys(rowConfigKeys);
                if (changedCount > 0) {
                    syncRowVisualState();
                    Q.ui.window.runSettingsListRowSync();
                    Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                        ? ("\u0421\u0431\u0440\u043E\u0448\u0435\u043D\u0430 \u0441\u0442\u0440\u043E\u043A\u0430 (" + String(changedCount) + ").")
                        : ("Row reset (" + String(changedCount) + ")."), "success", 1400);
                } else {
                    Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                        ? "\u0421\u0442\u0440\u043E\u043A\u0430 \u0443\u0436\u0435 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E."
                        : "Row already at defaults.", "info", 1200);
                }
            });
        }

        const refreshRowChangedState = bindRowChangedState(row, labelContainer, rowConfigKeys, rowResetBtn);
        const syncRowVisualState = () => {
            if (!row.IsValid()) return false;
            hooks.sync?.();
            refreshRowChangedState();
            return true;
        };

        if (hasRowTooltip) {
            showCustomRowTooltip = () => {
                const livePerf = tooltip.buildPerfImpactLine(configId, type, options);
                const liveTier = livePerf?.tier || rowPerfTier;
                const liveLine = livePerf?.line || rowTooltipPerfLine;
                Q.tooltip.showRowTooltip(row, liveLine, localizedDescription, liveTier, rowCreatedBy);
            };
            hideCustomRowTooltip = () => {
                Q.tooltip.hideTooltipDeferred(row);
            };
            row.SetPanelEvent("onmouseover", () => { showCustomRowTooltip(); });
            row.SetPanelEvent("onmouseout", () => { hideCustomRowTooltip(); });
        }

        const context = { row, configId, label, type, min, max, step, options, modCfg: getConfig(),
            hideCustomRowTooltip, refreshRowChangedState, hooks, onAfterChange: meta?.onAfterChange || null };

        safeUiRun("mount[" + String(configId || label || type) + "]", () => {
            if (type === "slider" || type === "angle_slider") {
                mountSlider(context);
            } else if (type === "runtime_slider") {
                mountRuntimeSlider(context);
            } else if (type === "multitoggle" && Array.isArray(options)) {
                mountMultiToggle(context);
            } else if (type === "runtime_buttongroup" && Array.isArray(options)) {
                mountRuntimeButtonGroup(context);
            } else if (type === "buttongroup" && Array.isArray(options)) {
                mountButtonGroup(context);
            } else if (type === "palette" && Array.isArray(options)) {
                mountPalette(context);
            } else if (type === "dropdown" && Array.isArray(options)) {
                mountDropdown(context);
            } else if (type === "preset" && Array.isArray(options)) {
                mountPreset(context);
            } else if (type === "actionbutton") {
                mountAction(context);
            } else if (type === "runtime_toggle") {
                mountRuntimeToggle(context);
            } else {
                mountToggle(context);
            }
        });

        if (meta?.customize) {
            const customizeAction = Q.ui.customize?.createEntryAction(row, meta.customize);
            if (customizeAction) customizeAction.AddClass("QOLInlineCustomizeBtn");
        }

        Q.ui.window.registerSettingsListRowSync(syncRowVisualState);
        return row;
    }

    function mountSlider({ row, configId, type, min, max, step, options, modCfg, refreshRowChangedState, hooks }) {
        const checkboxOptions = options && options.inlineCheckbox;
        const sliderValueGroup = $.CreatePanel("Panel", row, "");
        sliderValueGroup.AddClass("SliderValueGroup");
        sliderValueGroup.AddClass("SettingControlRoot");
        const sliderContainer = $.CreatePanel("Panel", sliderValueGroup, "");
        sliderContainer.AddClass("SliderContainer");
        const slider = $.CreatePanel("Slider", sliderContainer, "", { direction: "horizontal" });
        slider.AddClass("HorizontalSlider");
        const isAngleSlider = (type === "angle_slider");
        const contract = Q.settings?.get(configId);
        const isFloat = (contract?.displayFactor || 1) === 100;
        const isPercentSlider = contract?.unit === "%";
        const isSecondsSlider = (configId === "BRIDGE_BUFF_START" || configId === "MINIMAP_REMINDER_INTERVAL" || configId === "RECENT_PURCHASES_QUICK_DISPLAY_SEC");
        // Slider travel is a UI range. Exact values use the independent setting contract.
        const catalogField = SLIDER_FIELDS[configId];
        const valueField = catalogField || { min, max, step };
        const displayValue = value => Q.presentation?.toDisplayValue ? Q.presentation.toDisplayValue(configId, value) : Number(value);
        const storedValue = value => Q.presentation?.fromDisplayValue ? Q.presentation.fromDisplayValue(configId, value) : Number(value);
        const lower = Math.max(min, valueField.min);
        const upper = Math.min(max, valueField.max);
        const displayBounds = Q.presentation?.displayBounds
            ? Q.presentation.displayBounds(configId, lower, upper) : { min: lower, max: upper };
        const commitValue = rawValue => {
            if (contract) return Q.settings.normalize(configId, storedValue(rawValue));
            const bounded = Math.max(lower, Math.min(upper, storedValue(rawValue)));
            return Number((valueField.min + Math.round((bounded - valueField.min) / valueField.step) * valueField.step).toFixed(6));
        };
        let syncingSlider = false;
        const syncSlider = value => {
            const shown = displayValue(value) * (contract?.displayFactor || 1);
            syncingSlider = true;
            try { slider.value = Math.max(slider.min, Math.min(slider.max, shown)); }
            finally { syncingSlider = false; }
        };

        const formatSliderInputValue = value => {
            const numeric = displayValue(value);
            const shown = Number((numeric * (contract?.displayFactor || 1)).toFixed(6));
            if (isPercentSlider) return String(shown) + "%";
            if (isSecondsSlider) return String(shown) + "s";
            if (isAngleSlider) return String(shown) + "°";
            return String(shown);
        };
        const parseSliderInputValue = text => {
            let raw = String(text ?? "").trim().replace(",", ".");
            if (isPercentSlider) raw = raw.replace(/%$/, "").trim();
            else if (isSecondsSlider) raw = raw.replace(/s$/, "").trim();
            else if (isAngleSlider) raw = raw.replace(/°$/, "").trim();
            if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) return null;
            const displayed = Number(raw) / (contract?.displayFactor || 1);
            const stored = storedValue(displayed);
            if (contract && Q.settings.normalize(configId, stored, false) === null) return null;
            return displayed;
        };

        slider.min = isFloat ? displayBounds.min * 100 : displayBounds.min;
        slider.max = isFloat ? displayBounds.max * 100 : displayBounds.max;
        slider.value = displayValue(modCfg[configId]) * (isFloat ? 100 : 1);
        const input = $.CreatePanel("TextEntry", sliderValueGroup, "");
        input.AddClass("ValueInput");
        input.text = formatSliderInputValue(modCfg[configId]);
        forceCenterSliderValueInput(input);

        slider.SetPanelEvent("onvaluechanged", () => {
            if (syncingSlider) return;
            const rawValue = Math.max(slider.min, Math.min(slider.max, Number(slider.value))) / (isFloat ? 100 : 1);
            if (!isFinite(rawValue)) return;
            const val = commitValue(rawValue);
            if (val !== modCfg[configId]) {
                input.text = formatSliderInputValue(val);
                modCfg[configId] = val;
                globalThis.MarkConfigDirty();
                refreshRowChangedState();
            }
        });

        const submitSliderInput = () => {
            const rawVal = parseSliderInputValue(input.text);
            if (rawVal === null || !isFinite(Number(rawVal))) {
                input.AddClass("Invalid");
                return;
            }
            input.RemoveClass("Invalid");
            const nextVal = commitValue(rawVal);
            const changed = nextVal !== modCfg[configId];
            modCfg[configId] = nextVal;
            syncSlider(nextVal);
            input.text = formatSliderInputValue(nextVal);
            if (changed) {
                input.RemoveClass("ValueSavedFlash");
                input.AddClass("ValueSavedFlash");
                globalThis.MarkConfigDirty();
                refreshRowChangedState();
            }
        };
        input.SetPanelEvent("oninputsubmit", submitSliderInput);
        input.SetPanelEvent("onblur", submitSliderInput);
        input.SetPanelEvent("onmousewheel", delta => {
            if (!delta) return false;
            const current = parseSliderInputValue(input.text);
            const raw = current === null ? Number(modCfg[configId]) : storedValue(current);
            const shown = displayValue(raw) + (delta > 0 ? 1 : -1) * valueField.step;
            input.text = formatSliderInputValue(commitValue(shown));
            submitSliderInput();
            return true;
        });

        const checkbox = checkboxOptions ? createSectionTitleCheckboxToggle(sliderValueGroup,
            checkboxOptions.label, checkboxOptions.key, {
                description: checkboxOptions.description,
                refreshListOnChange: checkboxOptions.refreshListOnChange === true,
                onToggle: checkboxOptions.onToggle,
                onChanged: refreshRowChangedState
            }) : null;
        if (checkbox) {
            checkbox.style.maxWidth = "220px";
            sliderValueGroup.style.width = "fit-children";
            sliderContainer.style.width = "140px";
        }
        hooks.sync = () => {
            const nextVal = contract ? Q.settings.readNumber(configId, modCfg[configId]) : Number(modCfg[configId]);
            syncSlider(nextVal);
            input.text = formatSliderInputValue(nextVal);
            if (checkbox) checkbox.qolRefreshTitleCheckbox();
        };
    }

    function mountRuntimeSlider({ row, configId, label, min, max, step, options, hooks }) {
        const runtimeConfig = (Array.isArray(options) && options.length > 0 && options[0]) ? options[0] : {};
        const runtimeCommand = String(runtimeConfig.command || "").trim();
        let runtimeMin = Number(min);
        let runtimeMax = Number(max);
        let runtimeStep = Number(step);
        let runtimeDefault = Number(runtimeConfig.defaultValue);
        if (!isFinite(runtimeMin)) runtimeMin = 0;
        if (!isFinite(runtimeMax)) runtimeMax = runtimeMin + 1;
        if (runtimeMax < runtimeMin) {
            const swapTmp = runtimeMax;
            runtimeMax = runtimeMin;
            runtimeMin = swapTmp;
        }
        if (!isFinite(runtimeStep) || runtimeStep <= 0) runtimeStep = 1;
        if (!isFinite(runtimeDefault)) runtimeDefault = runtimeMin;
        runtimeDefault = Math.max(runtimeMin, Math.min(runtimeMax, runtimeDefault));

        const stepText = String(runtimeStep);
        const stepDot = stepText.indexOf(".");
        let runtimePrecision = 0;
        if (stepDot !== -1) runtimePrecision = stepText.length - stepDot - 1;
        if (runtimePrecision < 0) runtimePrecision = 0;
        if (runtimePrecision > 6) runtimePrecision = 6;
        const runtimeScale = Math.pow(10, runtimePrecision);

        const quantizeRuntimeValue = (value) => {
            let numeric = Number(value);
            if (!isFinite(numeric)) numeric = runtimeDefault;
            numeric = Math.max(runtimeMin, Math.min(runtimeMax, numeric));
            let stepped = Math.round((numeric - runtimeMin) / runtimeStep) * runtimeStep + runtimeMin;
            stepped = Math.max(runtimeMin, Math.min(runtimeMax, stepped));
            if (runtimePrecision > 0) {
                stepped = Number(stepped.toFixed(runtimePrecision));
            } else {
                stepped = Math.round(stepped);
            }
            return stepped;
        };

        const formatRuntimeValue = (value) => {
            let numeric = Number(value);
            if (!isFinite(numeric)) numeric = runtimeDefault;
            if (runtimePrecision <= 0) return String(Math.round(numeric));
            let out = numeric.toFixed(runtimePrecision);
            out = out.replace(/\.?0+$/, "");
            if (out === "-0") out = "0";
            return out;
        };

        const runtimeKey = String(configId || runtimeCommand || label || "runtime_slider");
        if (row && row.SetAttributeString) {
            try { row.SetAttributeString(RUNTIME_ROW_KIND_ATTR, "runtime_slider"); } catch (eKind0) {
                globalThis.WarnLog("settings", "op failed: " + (eKind0 && eKind0.message ? eKind0.message : String(eKind0 || "")));
            }
            try { row.SetAttributeString(RUNTIME_ROW_KEY_ATTR, runtimeKey); } catch (eKey0) {
                globalThis.WarnLog("settings", "op failed: " + (eKey0 && eKey0.message ? eKey0.message : String(eKey0 || "")));
            }
        }

        const sliderState = globalThis.gRuntimeSliderState;
        let initialRuntimeValue = Number(sliderState[runtimeKey]);
        if (!isFinite(initialRuntimeValue)) initialRuntimeValue = runtimeDefault;
        initialRuntimeValue = quantizeRuntimeValue(initialRuntimeValue);
        sliderState[runtimeKey] = initialRuntimeValue;

        const runtimeGroup = $.CreatePanel("Panel", row, "");
        runtimeGroup.AddClass("SliderValueGroup");
        runtimeGroup.AddClass("SettingControlRoot");
        const runtimeSliderContainer = $.CreatePanel("Panel", runtimeGroup, "");
        runtimeSliderContainer.AddClass("SliderContainer");
        const runtimeSlider = $.CreatePanel("Slider", runtimeSliderContainer, "", { direction: "horizontal" });
        runtimeSlider.AddClass("HorizontalSlider");
        runtimeSlider.min = Math.round(runtimeMin * runtimeScale);
        runtimeSlider.max = Math.round(runtimeMax * runtimeScale);
        runtimeSlider.value = Math.round(initialRuntimeValue * runtimeScale);

        const runtimeInput = $.CreatePanel("TextEntry", runtimeGroup, "");
        runtimeInput.AddClass("ValueInput");
        runtimeInput.text = formatRuntimeValue(initialRuntimeValue);
        forceCenterSliderValueInput(runtimeInput);

        const applyRuntimeValue = (nextValue, runCommand) => {
            const quantized = quantizeRuntimeValue(nextValue);
            let previous = Number(sliderState[runtimeKey]);
            if (!isFinite(previous)) previous = runtimeDefault;
            const changed = Math.abs(previous - quantized) > 0.000001;
            sliderState[runtimeKey] = quantized;

            const sliderValue = Math.round(quantized * runtimeScale);
            if (Math.round(Number(runtimeSlider.value)) !== sliderValue) {
                runtimeSlider.value = sliderValue;
            }
            runtimeInput.text = formatRuntimeValue(quantized);

            if (changed && runCommand && runtimeCommand) {
                Q.ui.consoleTab.runConsoleCommandBestEffort(runtimeCommand + " " + formatRuntimeValue(quantized));
            }
            return changed;
        };

        runtimeSlider.SetPanelEvent("onvaluechanged", () => {
            let numericSliderValue = Number(runtimeSlider.value);
            if (!isFinite(numericSliderValue)) numericSliderValue = Math.round(runtimeDefault * runtimeScale);
            const desired = numericSliderValue / runtimeScale;
            applyRuntimeValue(desired, true);
        });

        runtimeInput.SetPanelEvent("oninputsubmit", () => {
            let raw = String(runtimeInput.text === undefined || runtimeInput.text === null ? "" : runtimeInput.text).trim();
            raw = raw.replace(",", ".");
            const parsed = parseFloat(raw);
            if (!isFinite(parsed)) {
                runtimeInput.text = formatRuntimeValue(sliderState[runtimeKey]);
                return;
            }
            const changed = applyRuntimeValue(parsed, true);
            if (changed) {
                runtimeInput.RemoveClass("ValueSavedFlash");
                runtimeInput.AddClass("ValueSavedFlash");
            }
        });

        hooks.reset = () => {
            const changed = applyRuntimeValue(runtimeDefault, true);
            if (!changed) {
                Q.ui.configTab.setConfigFeedbackMessage("Already at default value.", "info", 1200);
                return;
            }
            runtimeInput.RemoveClass("ValueSavedFlash");
            runtimeInput.AddClass("ValueSavedFlash");
            Q.ui.configTab.setConfigFeedbackMessage("Reset to default value.", "success", 1200);
        };
        globalThis.gRuntimeSliderResetters[runtimeKey] = hooks.reset;
    }

    function mountMultiToggle({ row, options, modCfg, refreshRowChangedState, hooks }) {
        row.AddClass("MultiToggleRow");
        let isItemCooldownFilterRow = false;
        const isColorWarningFilterRow = isColorWarningThresholdOptions(options) || isEnemyColorWarningThresholdOptions(options) || isAllyColorWarningThresholdOptions(options);
        const isBridgeBuffFilterRow = isBridgeBuffFilterOptions(options);
        if (options && options.length === 4) {
            let itemFilterKeyCount = 0;
            for (let mi = 0; mi < options.length; mi++) {
                const mk = options[mi] && options[mi].key ? String(options[mi].key) : "";
                if (mk.indexOf("ITEM_FILTER_") === 0) itemFilterKeyCount += 1;
            }
            isItemCooldownFilterRow = (itemFilterKeyCount === 4);
        }
        const isRecentPurchaseRepositionRow = isRecentPurchaseRepositionOptions(options);
        const useCheckboxStyle = isNeutralCampTypeFilterOptions(options) || isColorWarningFilterRow || isItemCooldownFilterRow || isBridgeBuffFilterRow || isRecentPurchaseRepositionRow;
        if (useCheckboxStyle) {
            row.AddClass("MultiCheckboxRow");
        }
        if (isColorWarningFilterRow || isRecentPurchaseRepositionRow) {
            row.AddClass("AnnouncerTypeFilterRow");
        }
        if (isBridgeBuffFilterRow) {
            row.AddClass("AnnouncerTypeFilterRow");
            row.AddClass("AnnouncerBuffFilterRow");
        }
        if (isItemCooldownFilterRow) {
            row.AddClass("ItemCooldownFilterRow");
        }
        const multiGroup = $.CreatePanel("Panel", row, "");
        multiGroup.AddClass("SettingButtonGroup");
        multiGroup.AddClass("MultiToggleGroup");
        multiGroup.AddClass("SettingControlRoot");
        if (useCheckboxStyle) {
            multiGroup.AddClass("MultiCheckboxGroup");
        }
        if (isItemCooldownFilterRow) {
            multiGroup.AddClass("ItemCooldownFilterGroup");
        }
        if (isBridgeBuffFilterRow) {
            multiGroup.AddClass("AnnouncerBuffFilterGroup");
        }
        const multiRefreshFns = [];
        let itemCooldownOptionLine = null;
        options.forEach((opt, optIndex) => {
            if (!opt || !opt.key) return;
            const key = opt.key;
            if (!Object.prototype.hasOwnProperty.call(modCfg, key)) return;

            let buttonParent = multiGroup;
            let optionWrap = null;
            if (isBridgeBuffFilterRow) {
                optionWrap = $.CreatePanel("Panel", multiGroup, "");
                optionWrap.AddClass("AnnouncerBuffFilterOptionWrap");
                buttonParent = optionWrap;
            }
            if (isItemCooldownFilterRow) {
                if (optIndex % 2 === 0 || !itemCooldownOptionLine) {
                    itemCooldownOptionLine = $.CreatePanel("Panel", multiGroup, "");
                    itemCooldownOptionLine.AddClass("ItemCooldownFilterLine");
                }
                buttonParent = itemCooldownOptionLine;
            }

            const multiBtn = useCheckboxStyle
                ? $.CreatePanel("ToggleButton", buttonParent, "")
                : $.CreatePanel("Button", buttonParent, "");
            if (!useCheckboxStyle) {
                multiBtn.AddClass("SegmentBtn");
                multiBtn.AddClass("MultiToggleBtn");
            } else {
                multiBtn.AddClass("MultiCheckboxBtn");
                multiBtn.AddClass("CitadelSettingsCheckbox");
            }
            if (isBridgeBuffFilterRow) {
                multiBtn.AddClass("AnnouncerBuffFilterMainBtn");
            }
            if (isItemCooldownFilterRow) {
                multiBtn.AddClass("ItemCooldownFilterBtn");
                if (optIndex < 2) {
                    multiBtn.AddClass("ItemCooldownTopRowBtn");
                } else {
                    multiBtn.AddClass("ItemCooldownBottomRowBtn");
                }
            }
            const multiBtnLbl = $.CreatePanel("Label", multiBtn, "");
            multiBtnLbl.AddClass(useCheckboxStyle ? "MultiCheckboxLabel" : "MultiToggleLabel");
            multiBtnLbl.text = localize(opt.label || key);
            let suppressNextOptionToggle = false;

            const updateMultiBtn = () => {
                const isActive = (modCfg[key] === 1);
                if (useCheckboxStyle) {
                    try { multiBtn.SetSelected(isActive); } catch (eSel) {
                        globalThis.WarnLog("settings", "op failed: " + (eSel && eSel.message ? eSel.message : String(eSel || "")));
                    }
                    multiBtn.SetHasClass("selected", isActive);
                    multiBtn.SetHasClass("IsSelected", isActive);
                }
                multiBtn.SetHasClass("Active", isActive);
            };
            updateMultiBtn();
            multiRefreshFns.push(updateMultiBtn);

            multiBtn.SetPanelEvent("onactivate", () => {
                if (suppressNextOptionToggle) {
                    suppressNextOptionToggle = false;
                    return;
                }
                if (isBridgeBuffFilterRow && modCfg[key] === 1) {
                    const activeCount = options.filter(o => o && o.key && Number(modCfg[o.key]) === 1).length;
                    if (activeCount <= 1) {
                        updateMultiBtn();
                        return;
                    }
                }
                modCfg[key] = (modCfg[key] === 1 ? 0 : 1);
                updateMultiBtn();
                globalThis.SaveAndSync();
                refreshRowChangedState();
                Q.ui.window.runSettingsListRowSync();
            });

            if (isBridgeBuffFilterRow && optionWrap) {
                let soundVariant = optIndex + 1;
                const keyText = String(key || "");
                if (keyText.indexOf("ENABLE_BUFF_SOUND_") === 0) {
                    const parsedVariant = parseInt(keyText.substring("ENABLE_BUFF_SOUND_".length), 10);
                    if (isFinite(parsedVariant) && parsedVariant >= 1 && parsedVariant <= 3) {
                        soundVariant = parsedVariant;
                    }
                }

                const testBtn = $.CreatePanel("Button", multiBtn, "");
                testBtn.AddClass("SectionTitleActionBtn");
                testBtn.AddClass("AnnouncerBuffFilterTestBtn");
                const testIcon = $.CreatePanel("Image", testBtn, "", {
                    src: "s2r://panorama/images/icons/icon_sound_on.vsvg",
                    defaultsrc: "",
                    scaling: "contain"
                });
                testIcon.AddClass("SectionTitleActionIcon");
                testIcon.AddClass("AnnouncerBuffFilterTestIcon");

                const testTooltipText = localize("Play Sound", true) + " " + localize(String(soundVariant), true);
                testBtn.SetPanelEvent("onmouseover", () => {
                    Q.tooltip.hideTextTooltip();
                    Q.tooltip.showRowTooltip(
                        testBtn,
                        "",
                        testTooltipText,
                        PERF_IMPACT_TIER_NONE,
                        ""
                    );
                });
                testBtn.SetPanelEvent("onmouseout", () => {
                    Q.tooltip.hideTooltipDeferred(testBtn);
                });
                testBtn.SetPanelEvent("onactivate", () => {
                    suppressNextOptionToggle = true;
                    Q.ui.audio.playAnnouncerBridgeVariantPreviewSound(soundVariant);
                    testBtn.AddClass("SuccessState");
                    $.Schedule(0.28, () => {
                        if (testBtn && testBtn.IsValid && testBtn.IsValid()) {
                            testBtn.RemoveClass("SuccessState");
                        }
                    });
                });
            }
        });
        hooks.sync = () => {
            for (let mr = 0; mr < multiRefreshFns.length; mr++) {
                const multiRefreshFn = multiRefreshFns[mr];
                if (typeof multiRefreshFn !== "function") continue;
                try { multiRefreshFn(); } catch (eMulti) {
                    globalThis.WarnLog("settings", "op failed: " + (eMulti && eMulti.message ? eMulti.message : String(eMulti || "")));
                }
            }
        };
    }

    function mountRuntimeButtonGroup({ row, configId, label, options, hooks }) {
        const runtimeGroup = $.CreatePanel("Panel", row, "");
        runtimeGroup.AddClass("SettingButtonGroup");
        runtimeGroup.AddClass("SettingControlRoot");
        runtimeGroup.AddClass("RuntimeOnOffGroup");
        const runtimeGroupKey = String(configId || label || "runtime_buttongroup");
        const isAudioBeepTestGroup = (runtimeGroupKey === "AUDIO_BEEP_TEST_RUNTIME");
        if (isAudioBeepTestGroup) {
            row.AddClass("RuntimeSoundTestRow");
            runtimeGroup.AddClass("RuntimeSoundTestGroup");
        }
        if (row && row.SetAttributeString) {
            try { row.SetAttributeString(RUNTIME_ROW_KIND_ATTR, "runtime_buttongroup"); } catch (eKind1) {
                globalThis.WarnLog("settings", "op failed: " + (eKind1 && eKind1.message ? eKind1.message : String(eKind1 || "")));
            }
            try { row.SetAttributeString(RUNTIME_ROW_KEY_ATTR, runtimeGroupKey); } catch (eKey1) {
                globalThis.WarnLog("settings", "op failed: " + (eKey1 && eKey1.message ? eKey1.message : String(eKey1 || "")));
            }
        }
        let defaultRuntimeIndex = getRuntimeButtonGroupDefaultIndex(runtimeGroupKey, null);
        if (defaultRuntimeIndex >= options.length) defaultRuntimeIndex = 0;
        globalThis.gRuntimeButtonGroupConfig[runtimeGroupKey] = {
            options: options,
            defaultIndex: defaultRuntimeIndex,
            alwaysRunAction: isAudioBeepTestGroup
        };
        const toggleState = globalThis.gRuntimeToggleState;
        let initialRuntimeIndex = Number(toggleState[runtimeGroupKey]);
        if (!isFinite(initialRuntimeIndex) || initialRuntimeIndex < 0 || initialRuntimeIndex >= options.length) {
            initialRuntimeIndex = defaultRuntimeIndex;
        }
        toggleState[runtimeGroupKey] = initialRuntimeIndex;
        const runtimeButtons = [];
        const refreshRuntimeButtons = () => {
            for (let rb = 0; rb < runtimeButtons.length; rb++) {
                const runtimeBtn = runtimeButtons[rb];
                if (!runtimeBtn || !runtimeBtn.IsValid || !runtimeBtn.IsValid()) continue;
                runtimeBtn.SetHasClass("Active", rb === toggleState[runtimeGroupKey]);
            }
        };
        options.forEach((opt, index) => {
            const runtimeBtn = $.CreatePanel("Button", runtimeGroup, "");
            runtimeBtn.AddClass("SegmentBtn");
            runtimeBtn.AddClass("RuntimeOnOffBtn");
            if (isAudioBeepTestGroup) {
                runtimeBtn.AddClass("RuntimeSoundTestBtn");
            }
            const runtimeBtnLbl = $.CreatePanel("Label", runtimeBtn, "");
            runtimeBtnLbl.text = localize((opt && opt.label) ? opt.label : String(index), true);
            runtimeButtons.push(runtimeBtn);
            runtimeBtn.SetPanelEvent("onactivate", () => {
                applyRuntimeButtonGroupIndex(runtimeGroupKey, index, true);
            });
        });
        globalThis.gRuntimeButtonGroupRefreshers[runtimeGroupKey] = refreshRuntimeButtons;
        hooks.reset = () => {
            const changed = resetRuntimeButtonGroupToDefault(runtimeGroupKey, true);
            if (!changed) {
                Q.ui.configTab.setConfigFeedbackMessage("Already at default value.", "info", 1200);
                return;
            }
            Q.ui.configTab.setConfigFeedbackMessage("Reset to default value.", "success", 1200);
        };
        refreshRuntimeButtons();
        hooks.sync = () => {
            refreshRuntimeButtons();
        };
    }

    function mountButtonGroup({ row, configId, options, modCfg, refreshRowChangedState, hooks }) {
        const group = $.CreatePanel("Panel", row, "");
        group.AddClass("SettingButtonGroup");
        group.AddClass("SettingControlRoot");
        if (configId === "VOICE_TYPE") {
            group.AddClass("CompactSegmentGroup");
        }
        if (configId === "LANGUAGE") {
            group.AddClass("LanguageSwitchGroup");
        }
        if (configId === "SETTINGS_THEME") {
            group.AddClass("ThemeSwitchGroup");
        }
        if (configId === "GAME_DEFAULT_DIFFICULTY") {
            group.AddClass("ArcadeDifficultyDefaultGroup");
        }
        const groupButtons = [];
        const buttonGroupRefreshFns = [];
        const themeClassNames = [
            "QOLThemeDefault",
            "QOLThemeCream",
            "QOLThemeKitten",
            "QOLThemeEmo",
            "QOLThemeOcean",
            "QOLThemePsycho",
            "QOLThemeMunfins"
        ];

        options.forEach((opt, index) => {
            const btn = $.CreatePanel("Button", group, "");
            btn.AddClass("SegmentBtn");
            if (configId === "LANGUAGE") {
                btn.AddClass("LanguageSwitchBtn");
            }
            if (configId === "SETTINGS_THEME") {
                btn.AddClass("ThemeSwitchBtn");
                btn.AddClass("QOLThemeSwatch");
                btn.AddClass("ThemeSwitchBtn_" + String(opt.label || "").replace(/[^A-Za-z0-9_]/g, ""));
                let themeSwatchIndex = Math.round(Number(opt.value));
                if (!isFinite(themeSwatchIndex)) themeSwatchIndex = 0;
                if (themeSwatchIndex < 0) themeSwatchIndex = 0;
                if (themeSwatchIndex >= themeClassNames.length) themeSwatchIndex = themeClassNames.length - 1;
                btn.AddClass(themeClassNames[themeSwatchIndex]);
            }
            if (configId === "GAME_DEFAULT_DIFFICULTY") {
                btn.AddClass("ArcadeDifficultyDefaultBtn");
            }
            const btnLbl = $.CreatePanel("Label", btn, "");
            btnLbl.text = localize(opt.label);
            groupButtons.push(btn);
            let optionConfigValue = index;
            if (configId === "SETTINGS_THEME") {
                optionConfigValue = Math.round(Number(opt.value));
                if (!isFinite(optionConfigValue)) optionConfigValue = 0;
                if (optionConfigValue < 0) optionConfigValue = 0;
                if (optionConfigValue > 6) optionConfigValue = 6;
            } else if (configId === "LANGUAGE") {
                optionConfigValue = Math.round(Number(opt.value));
                if (!isFinite(optionConfigValue)) optionConfigValue = 0;
                if (optionConfigValue < 0 || optionConfigValue > 14) optionConfigValue = 0;
            }
            const updateBtn = () => {
                btn.SetHasClass("Active", modCfg[configId] === optionConfigValue);
            };
            updateBtn();
            buttonGroupRefreshFns.push(updateBtn);
            btn.SetPanelEvent("onactivate", () => {
                const previousLanguage = modCfg.LANGUAGE;
                modCfg[configId] = optionConfigValue;
                for (let i = 0; i < buttonGroupRefreshFns.length; i++) {
                    try { buttonGroupRefreshFns[i](); } catch (eGroupRefresh) {
                        globalThis.WarnLog("settings", "op failed: " + (eGroupRefresh && eGroupRefresh.message ? eGroupRefresh.message : String(eGroupRefresh || "")));
                    }
                }
                globalThis.SaveAndSync();
                refreshRowChangedState();
                if (configId === "LANGUAGE") {
                    Q.ui.window.refreshSettingsLanguageUiAfterConfigChange(previousLanguage);
                } else if (configId === "SETTINGS_THEME") {
                    const applyTheme = (typeof ApplySettingsThemeClasses === "function")
                        ? ApplySettingsThemeClasses
                        : (typeof globalThis.ApplySettingsThemeClasses === "function" ? globalThis.ApplySettingsThemeClasses : (Q.ui && Q.ui.theme && Q.ui.theme.ApplySettingsThemeClasses));
                    if (typeof applyTheme === "function") applyTheme(null);
                    Q.ui.window.requestSettingsListRefresh(0, false);
                }
            });
        });
        hooks.sync = () => {
            for (let br = 0; br < buttonGroupRefreshFns.length; br++) {
                const buttonRefreshFn = buttonGroupRefreshFns[br];
                if (typeof buttonRefreshFn !== "function") continue;
                try { buttonRefreshFn(); } catch (eBtn) {
                    globalThis.WarnLog("settings", "op failed: " + (eBtn && eBtn.message ? eBtn.message : String(eBtn || "")));
                }
            }
        };
    }

    function mountPalette({ row, configId, options, modCfg, hideCustomRowTooltip, refreshRowChangedState, hooks }) {
        row.AddClass("PalettePickerRow");
        const paletteGroup = $.CreatePanel("Panel", row, "");
        paletteGroup.AddClass("SettingControlRoot");
        paletteGroup.AddClass("PalettePickerGroup");
        const paletteButtons = [];
        const paletteRefreshFns = [];
        const sanitizePaletteValue = (value) => {
            if (QOL_UTILS.SupportsCustomColor(configId) && QOL_UTILS.IsCustomColor(value)) return value;
            let numeric = Math.round(Number(value));
            if (!isFinite(numeric)) numeric = 0;
            if (numeric < 0) numeric = 0;
            if (numeric > 29) numeric = 29;
            return numeric;
        };
        const buildPaletteTooltip = (opt) => {
            const name = localize((opt && opt.label) ? opt.label : "Default", true);
            if (!opt || !opt.hex) return name + " - " + localize("No color wash", true);
            return name + " - " + String(opt.hex);
        };
        let paletteRowPanel = null;
        options.forEach((opt, optIndex) => {
            if (!opt) return;
            if (!paletteRowPanel || (optIndex % 10) === 0) {
                paletteRowPanel = $.CreatePanel("Panel", paletteGroup, "");
                paletteRowPanel.AddClass("PalettePickerSwatchRow");
            }
            const value = sanitizePaletteValue(opt.value);
            const swatch = $.CreatePanel("Button", paletteRowPanel, "");
            swatch.AddClass("PalettePickerSwatch");
            if (value === 0) swatch.AddClass("PalettePickerSwatchDefault");
            const colorChip = $.CreatePanel("Panel", swatch, "");
            colorChip.AddClass("PalettePickerSwatchChip");
            if (opt.hex) {
                try { colorChip.style.backgroundColor = String(opt.hex); } catch (eColor) {
                    globalThis.WarnLog("settings", "op failed: " + (eColor && eColor.message ? eColor.message : String(eColor || "")));
                }
                try { colorChip.style.border = "1px solid rgba(255, 255, 255, 0.28)"; } catch (eBorder) {
                    globalThis.WarnLog("settings", "op failed: " + (eBorder && eBorder.message ? eBorder.message : String(eBorder || "")));
                }
            } else {
                colorChip.AddClass("PalettePickerSwatchChipDefault");
            }
            const activeDot = $.CreatePanel("Panel", swatch, "");
            activeDot.AddClass("PalettePickerSwatchActiveDot");
            const updateSwatch = () => {
                const active = sanitizePaletteValue(modCfg[configId]) === value;
                swatch.SetHasClass("Active", active);
            };
            updateSwatch();
            paletteRefreshFns.push(updateSwatch);
            paletteButtons.push(swatch);
            swatch.SetPanelEvent("onmouseover", () => {
                hideCustomRowTooltip();
                Q.tooltip.hideTextTooltip();
                Q.tooltip.showRowTooltip(
                    swatch,
                    "",
                    buildPaletteTooltip(opt),
                    PERF_IMPACT_TIER_NONE,
                    ""
                );
            });
            swatch.SetPanelEvent("onmouseout", () => {
                Q.tooltip.hideTooltipDeferred(swatch);
            });
            swatch.SetPanelEvent("onactivate", () => {
                modCfg[configId] = value;
                for (let pi = 0; pi < paletteRefreshFns.length; pi++) {
                    try { paletteRefreshFns[pi](); } catch (eRefresh) {
                        globalThis.WarnLog("settings", "op failed: " + (eRefresh && eRefresh.message ? eRefresh.message : String(eRefresh || "")));
                    }
                }
                globalThis.SaveAndSync();
                refreshRowChangedState();
            });
        });
        hooks.sync = () => {
            modCfg[configId] = sanitizePaletteValue(modCfg[configId]);
            for (let pr = 0; pr < paletteRefreshFns.length; pr++) {
                try { paletteRefreshFns[pr](); } catch (ePaletteRefresh) {
                    globalThis.WarnLog("settings", "op failed: " + (ePaletteRefresh && ePaletteRefresh.message ? ePaletteRefresh.message : String(ePaletteRefresh || "")));
                }
            }
        };
    }

    function mountDropdown({ row, configId, options, modCfg, refreshRowChangedState, hooks }) {
        const dropdownId = String(configId || "dropdown") + "_dropdown";
        let dropdownParent = row;
        let languageIconPanel = null;
        if (configId === "VOICE_TYPE") {
            const voiceControlGroup = $.CreatePanel("Panel", row, "VoiceDropdownControlGroup");
            voiceControlGroup.AddClass("SettingControlRoot");
            voiceControlGroup.AddClass("VoiceDropdownControlGroup");
            dropdownParent = voiceControlGroup;
        } else if (configId === "LANGUAGE") {
            const languageControlGroup = $.CreatePanel("Panel", row, "LanguageDropdownControlGroup");
            languageControlGroup.AddClass("SettingControlRoot");
            languageControlGroup.AddClass("LanguageDropdownControlGroup");
            languageIconPanel = $.CreatePanel("Image", languageControlGroup, "LanguageDropdownIcon");
            languageIconPanel.AddClass("LanguageDropdownIcon");
            dropdownParent = languageControlGroup;
        }
        const dropdown = $.CreatePanel("DropDown", dropdownParent, dropdownId);
        dropdown.AddClass("SettingsDropDown");
        dropdown.AddClass("QOLSettingsDropDown");
        dropdown.AddClass("SettingControlRoot");
        if (configId === "VOICE_TYPE") {
            dropdown.AddClass("VoicePrimaryDropDown");
        }
        if (dropdown && dropdown.style) {
            dropdown.style.width = (configId === "VOICE_TYPE")
                ? "150px"
                : ((configId === "LANGUAGE") ? "130px" : "150px");
        }
        const syncLanguageIcon = (languageValue) => {
            if (!languageIconPanel || !languageIconPanel.IsValid || !languageIconPanel.IsValid()) return;
            try { languageIconPanel.SetImage(getLanguageIconPath(languageValue)); } catch (eLanguageIcon) {
                globalThis.WarnLog("settings", "op failed: " + (eLanguageIcon && eLanguageIcon.message ? eLanguageIcon.message : String(eLanguageIcon || "")));
            }
        };

        const valueByOptionId = {};
        const optionIdByValueKey = {};
        let selectedOptionId = "";
        const selectedConfigValue = modCfg[configId];
        const selectedConfigValueKey = String(selectedConfigValue === undefined || selectedConfigValue === null ? "" : selectedConfigValue);
        let suppressNextDropdownSubmit = false;

        for (let oi = 0; oi < options.length; oi++) {
            const opt = options[oi] || {};
            const optionValue = (opt.value !== undefined && opt.value !== null)
                ? opt.value
                : String(opt.label || "");
            const optionValueKey = String(optionValue === undefined || optionValue === null ? "" : optionValue);
            if (!optionValueKey || optionValueKey.length === 0) continue;
            const optionId = String(configId || "dropdown") + "_opt_" + String(oi);
            const optionPanel = $.CreatePanel("Label", dropdown, optionId);
            optionPanel.AddClass("QOLSettingsDropDownItem");
            optionPanel.AddClass("DropDownChild");
            if (configId === "LANGUAGE") {
                optionPanel.AddClass("LanguageDropDownItem");
                try { optionPanel.style.backgroundImage = 'url("' + getLanguageIconPath(optionValueKey) + '")'; } catch (eLangBgImg) {
                    globalThis.WarnLog("settings", "op failed: " + (eLangBgImg && eLangBgImg.message ? eLangBgImg.message : String(eLangBgImg || "")));
                }
                try { optionPanel.style.backgroundRepeat = "no-repeat"; } catch (eLangBgRepeat) {
                    globalThis.WarnLog("settings", "op failed: " + (eLangBgRepeat && eLangBgRepeat.message ? eLangBgRepeat.message : String(eLangBgRepeat || "")));
                }
                try { optionPanel.style.backgroundPosition = "10px 50%"; } catch (eLangBgPos) {
                    globalThis.WarnLog("settings", "op failed: " + (eLangBgPos && eLangBgPos.message ? eLangBgPos.message : String(eLangBgPos || "")));
                }
                try { optionPanel.style.backgroundSize = "18px 18px"; } catch (eLangBgSize) {
                    globalThis.WarnLog("settings", "op failed: " + (eLangBgSize && eLangBgSize.message ? eLangBgSize.message : String(eLangBgSize || "")));
                }
                ((optionIdRef, optionValueRef) => {
                    optionPanel.SetPanelEvent("onactivate", () => {
                        suppressNextDropdownSubmit = true;
                        selectedOptionId = optionIdRef;
                        $.Schedule(0, () => {
                            commitDropdownSelection(optionValueRef);
                        });
                    });
                })(optionId, optionValue);
            }

            const localizeOptionLabel = (configId !== "VOICE_TYPE" && configId !== "LANGUAGE");
            const optionLabelText = String(opt.label !== undefined && opt.label !== null ? opt.label : optionValueKey);
            optionPanel.text = localizeOptionLabel ? localize(optionLabelText, true) : optionLabelText;
            if (optionPanel.SetAttributeString) {
                optionPanel.SetAttributeString("data_value", optionValueKey);
            }

            if (configId === "VOICE_TYPE") {
                ((optionPanelRef, optionValueRef, rowAnchorRef) => {
                    const customSlotIndex = (Q.ui && Q.ui.audio && typeof Q.ui.audio.getCustomAnnouncerSlotIndexFromOptionValue === "function")
                        ? Q.ui.audio.getCustomAnnouncerSlotIndexFromOptionValue(optionValueRef)
                        : (typeof globalThis.GetCustomAnnouncerSlotIndexFromOptionValue === "function" ? globalThis.GetCustomAnnouncerSlotIndexFromOptionValue(optionValueRef) : 0);
                    if (customSlotIndex <= 0) return;
                    optionPanelRef.SetPanelEvent("onmouseover", () => {
                        Q.tooltip.hideTextTooltip();
                        const hoverInfo = (Q.ui && Q.ui.audio && typeof Q.ui.audio.buildCustomAnnouncerSlotMetadataHoverInfo === "function")
                            ? Q.ui.audio.buildCustomAnnouncerSlotMetadataHoverInfo(customSlotIndex)
                            : (typeof globalThis.BuildCustomAnnouncerSlotMetadataHoverInfo === "function" ? globalThis.BuildCustomAnnouncerSlotMetadataHoverInfo(customSlotIndex) : null);
                        Q.tooltip.showRowTooltip(
                            rowAnchorRef,
                            "",
                            "",
                            PERF_IMPACT_TIER_NONE,
                            "",
                            { voiceMeta: hoverInfo, trigger: optionPanelRef }
                        );
                    });
                    optionPanelRef.SetPanelEvent("onmouseout", () => {
                        Q.tooltip.hideTooltipDeferred(optionPanelRef);
                    });
                })(optionPanel, optionValue, row);
            }

            if (opt.description || opt.createdBy) {
                ((optionPanelRef, descriptionRef, createdByRef, rowAnchorRef) => {
                    optionPanelRef.SetPanelEvent("onmouseover", () => {
                        Q.tooltip.hideTextTooltip();
                        Q.tooltip.cancelHide();
                        Q.tooltip.showRowTooltip(rowAnchorRef, "", descriptionRef ? localize(descriptionRef) : "", PERF_IMPACT_TIER_NONE, createdByRef);
                    });
                    optionPanelRef.SetPanelEvent("onmouseout", () => {
                        Q.tooltip.hideTooltipDeferred("dropdown_option_mouseout");
                    });
                })(optionPanel, String(opt.description || ""), String(opt.createdBy || ""), row);
            }

            dropdown.AddOption(optionPanel);
            valueByOptionId[optionId] = optionValue;
            optionIdByValueKey[optionValueKey] = optionId;
            if (!selectedOptionId && selectedConfigValueKey === optionValueKey) {
                selectedOptionId = optionId;
            }
        }

        let firstOptionId = "";
        for (const optionKey in valueByOptionId) {
            firstOptionId = optionKey;
            break;
        }
        if (!selectedOptionId) selectedOptionId = firstOptionId;
        if (selectedOptionId) {
            try { dropdown.SetSelected(selectedOptionId); } catch (e0) {
                globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || "")));
            }
            if (modCfg[configId] === undefined || modCfg[configId] === null || modCfg[configId] === "") {
                modCfg[configId] = valueByOptionId[selectedOptionId];
            }
        }
        if (configId === "LANGUAGE") {
            syncLanguageIcon(modCfg[configId]);
        }

        let dropdownSyncMute = false;
        const commitDropdownSelection = (forcedValue) => {
            if (dropdownSyncMute) return;
            if (suppressNextDropdownSubmit && (forcedValue === undefined || forcedValue === null || String(forcedValue).length <= 0)) {
                suppressNextDropdownSubmit = false;
                return;
            }
            let selectedValue;
            let hasSelectedValue = false;
            if (forcedValue !== undefined && forcedValue !== null && String(forcedValue).length > 0) {
                selectedValue = forcedValue;
                hasSelectedValue = true;
            } else {
                let selectedPanel = null;
                try { selectedPanel = dropdown.GetSelected ? dropdown.GetSelected() : null; } catch (e1) { selectedPanel = null; }
                if (selectedPanel) {
                    let selectedId = "";
                    try { selectedId = selectedPanel.id ? String(selectedPanel.id) : ""; } catch (e2) { selectedId = ""; }
                    if (selectedId) selectedOptionId = selectedId;
                    if (selectedId && Object.prototype.hasOwnProperty.call(valueByOptionId, selectedId)) {
                        selectedValue = valueByOptionId[selectedId];
                        hasSelectedValue = true;
                    }
                    if (!hasSelectedValue && selectedPanel.GetAttributeString) {
                        try { selectedValue = String(selectedPanel.GetAttributeString("data_value", "") || ""); } catch (e3) { selectedValue = ""; }
                        hasSelectedValue = (selectedValue !== undefined && selectedValue !== null && String(selectedValue).length > 0);
                    }
                }
            }
            if (!hasSelectedValue && selectedOptionId && Object.prototype.hasOwnProperty.call(valueByOptionId, selectedOptionId)) {
                selectedValue = valueByOptionId[selectedOptionId];
                hasSelectedValue = true;
            }
            if (!hasSelectedValue) return;

            const currentValue = modCfg[configId];
            if (typeof currentValue === "number") {
                const asNumber = Number(selectedValue);
                if (!isFinite(asNumber)) return;
                selectedValue = Math.round(asNumber);
            }

            let selectionChanged = String(currentValue === undefined || currentValue === null ? "" : currentValue) !==
                String(selectedValue === undefined || selectedValue === null ? "" : selectedValue);
            if (configId === "HEALTHBAR_TYPE") {
                const previousTypeValue = currentValue;
                applyHealthbarTypeSelection(selectedValue);
                selectedValue = modCfg.HEALTHBAR_TYPE;
                selectionChanged = String(previousTypeValue === undefined || previousTypeValue === null ? "" : previousTypeValue) !==
                    String(selectedValue === undefined || selectedValue === null ? "" : selectedValue);
            }
            if (selectionChanged) {
                modCfg[configId] = selectedValue;
                globalThis.SaveAndSync();
                refreshRowChangedState();
                if (configId === "LANGUAGE") {
                    syncLanguageIcon(selectedValue);
                    Q.ui.window.refreshSettingsLanguageUiAfterConfigChange(currentValue);
                } else {
                    Q.ui.window.runSettingsListRowSync();
                }
            }
        };

        if (configId === "LANGUAGE") {
            dropdown.SetPanelEvent("oninputsubmit", () => {});
        } else {
            dropdown.SetPanelEvent("oninputsubmit", commitDropdownSelection);
        }

        if (configId === "VOICE_TYPE" && dropdownParent && dropdownParent.IsValid && dropdownParent.IsValid()) {
            const voiceTestBtn = $.CreatePanel("Button", dropdownParent, "VoiceDropdownTestBtn");
            voiceTestBtn.AddClass("SectionTitleActionBtn");
            voiceTestBtn.AddClass("VoiceDropdownTestBtn");

            const voiceTestIcon = $.CreatePanel("Image", voiceTestBtn, "VoiceDropdownTestBtnIcon", {
                src: "s2r://panorama/images/icons/icon_sound_on.vsvg",
                defaultsrc: "",
                scaling: "contain"
            });
            voiceTestIcon.AddClass("SectionTitleActionIcon");

            const voiceTestLabel = $.CreatePanel("Label", voiceTestBtn, "VoiceDropdownTestBtnLabel");
            voiceTestLabel.AddClass("SectionTitleActionLabel");
            voiceTestLabel.text = "";

            const voiceTestTooltipText = localize("Play current announcer voice.", true);
            voiceTestBtn.SetPanelEvent("onmouseover", () => {
                Q.tooltip.hideTextTooltip();
                Q.tooltip.showRowTooltip(
                    voiceTestBtn,
                    "",
                    voiceTestTooltipText,
                    PERF_IMPACT_TIER_NONE,
                    ""
                );
            });
            voiceTestBtn.SetPanelEvent("onmouseout", () => {
                Q.tooltip.hideTooltipDeferred(voiceTestBtn);
            });
            voiceTestBtn.SetPanelEvent("onactivate", () => {
                Q.ui.audio.playAnnouncerPreviewSound();
                voiceTestBtn.AddClass("SuccessState");
                $.Schedule(0.28, () => {
                    if (voiceTestBtn && voiceTestBtn.IsValid && voiceTestBtn.IsValid()) {
                        voiceTestBtn.RemoveClass("SuccessState");
                    }
                });
            });
        }

        hooks.sync = () => {
            const currentValueKey = String(modCfg[configId] === undefined || modCfg[configId] === null ? "" : modCfg[configId]);
            const targetOptionId = optionIdByValueKey[currentValueKey] || firstOptionId;
            if (targetOptionId) {
                selectedOptionId = targetOptionId;
                dropdownSyncMute = true;
                try { dropdown.SetSelected(targetOptionId); } catch (eSel) {
                    globalThis.WarnLog("settings", "op failed: " + (eSel && eSel.message ? eSel.message : String(eSel || "")));
                }
                dropdownSyncMute = false;
            }
            if (configId === "LANGUAGE") {
                syncLanguageIcon(modCfg[configId]);
            }
        };
    }

    function mountPreset({ row, options }) {
        const group = $.CreatePanel("Panel", row, "");
        group.AddClass("SettingButtonGroup");
        group.AddClass("SettingControlRoot");
        options.forEach((opt) => {
            const btn = $.CreatePanel("Button", group, "");
            btn.AddClass("SegmentBtn");
            const btnLbl = $.CreatePanel("Label", btn, "");
            btnLbl.text = opt.label;
            btn.SetPanelEvent("onactivate", () => {
                const presetList = (typeof PRESETS !== "undefined" && PRESETS) ? PRESETS : ((typeof globalThis !== "undefined" && (globalThis.QOL_PRESETS || globalThis.PRESETS)) ? (globalThis.QOL_PRESETS || globalThis.PRESETS) : {});
                const presetData = opt.label === "Default" ? globalThis.DEFAULT_CONFIG : presetList[opt.label];
                const applyPreset = globalThis.ApplyPresetConfig || (Q.ui && Q.ui.presets && Q.ui.presets.applyPresetConfig);
                if (applyPreset && presetData && applyPreset(presetData)) {
                    globalThis.SaveAndSync();
                    btn.AddClass("SuccessState");
                    $.Schedule(0.28, () => {
                        if (btn.IsValid()) btn.RemoveClass("SuccessState");
                        Q.ui.window.requestSettingsListSoftRefresh(0);
                    });
                }
            });
        });
    }

    function mountAction({ row, configId, options, modCfg }) {
        const actionConfig = (Array.isArray(options) && options.length > 0) ? options[0] : {};
        const isArcadePlayAction = (
            configId === "OPEN_MINESWEEPER" ||
            configId === "OPEN_FLAPPY_BIRD" ||
            configId === "OPEN_AIM_TRAINER" ||
            configId === "OPEN_TRAIN_TRACKING" ||
            configId === "OPEN_WHACK_A_REM" ||
            configId === "OPEN_BLACKJACK"
        );
        const actionGroup = $.CreatePanel("Panel", row, "");
        actionGroup.AddClass("SettingActionGroup");
        actionGroup.AddClass("SettingControlRoot");
        if (configId === "OPEN_OLD_ITEM_FILTERS_DOWNLOAD") {
            actionGroup.AddClass("OptimizeFiltersActionGroup");
        }
        if (isArcadePlayAction) {
            actionGroup.AddClass("ArcadePlayActionGroup");
        }

        const actionBtn = $.CreatePanel("Button", actionGroup, "");
        actionBtn.AddClass("SettingActionBtn");
        if (configId === "OPEN_OLD_ITEM_FILTERS_DOWNLOAD") {
            actionBtn.AddClass("OptimizeFiltersActionBtn");
        }
        if (isArcadePlayAction) {
            actionBtn.AddClass("ArcadePlayActionBtn");
        }
        const actionInner = $.CreatePanel("Panel", actionBtn, "");
        actionInner.AddClass("SettingActionBtnInner");

        const iconSrc = actionConfig.icon || "";
        if (iconSrc !== "") {
            const actionIcon = $.CreatePanel("Image", actionInner, "", {
                src: iconSrc,
                defaultsrc: "",
                scaling: "contain"
            });
            actionIcon.AddClass("SettingActionBtnIcon");
        }

        const actionLbl = $.CreatePanel("Label", actionInner, "");
        actionLbl.AddClass("SettingActionBtnLabel");
        actionLbl.text = localize(actionConfig.label || "Test");

        if (isArcadePlayAction && actionConfig.onDeathCheckbox) {
            let onDeathConfigKey = String(actionConfig.onDeathConfigKey || "");
            if (!onDeathConfigKey) onDeathConfigKey = "ENABLE_ON_DEATH_GAMES";
            const onDeathToggleBtn = $.CreatePanel("ToggleButton", actionGroup, "");
            onDeathToggleBtn.AddClass("CitadelSettingsCheckbox");
            onDeathToggleBtn.AddClass("MultiCheckboxBtn");
            onDeathToggleBtn.AddClass("ArcadeOnDeathCheckBtn");

            const onDeathLbl = $.CreatePanel("Label", onDeathToggleBtn, "");
            onDeathLbl.AddClass("MultiCheckboxLabel");
            onDeathLbl.AddClass("ArcadeOnDeathCheckLabel");
            onDeathLbl.text = localize("Play When On Death Enabled");

            const syncOnDeathToggleVisual = () => {
                if (!onDeathToggleBtn || !onDeathToggleBtn.IsValid || !onDeathToggleBtn.IsValid()) return false;
                const enabled = (Number(modCfg[onDeathConfigKey]) === 1);
                try { onDeathToggleBtn.SetSelected(enabled); } catch (eSel0) {
                    globalThis.WarnLog("settings", "op failed: " + (eSel0 && eSel0.message ? eSel0.message : String(eSel0 || "")));
                }
                onDeathToggleBtn.SetHasClass("selected", enabled);
                onDeathToggleBtn.SetHasClass("IsSelected", enabled);
                onDeathToggleBtn.SetHasClass("Active", enabled);
                return true;
            };
            syncOnDeathToggleVisual();
            globalThis.gArcadeOnDeathSyncFns.push(syncOnDeathToggleVisual);

            onDeathToggleBtn.SetPanelEvent("onactivate", () => {
                modCfg[onDeathConfigKey] = (Number(modCfg[onDeathConfigKey]) === 1) ? 0 : 1;
                globalThis.SaveAndSync();
                const deathFns = globalThis.gArcadeOnDeathSyncFns;
                for (let iSync = deathFns.length - 1; iSync >= 0; iSync--) {
                    const syncFn = deathFns[iSync];
                    let keep = true;
                    if (typeof syncFn !== "function") {
                        keep = false;
                    } else {
                        try { keep = (syncFn() !== false); } catch (eSync) { keep = false; }
                    }
                    if (!keep) deathFns.splice(iSync, 1);
                }
            });
        }

        if (actionConfig.tooltip) {
            const localizedTooltip = localize(actionConfig.tooltip);
            actionBtn.SetPanelEvent("onmouseover", () => {
                $.DispatchEvent("UIShowTextTooltip", actionBtn, localizedTooltip);
            });
            actionBtn.SetPanelEvent("onmouseout", () => {
                $.DispatchEvent("UIHideTextTooltip");
            });
        }

        actionBtn.SetPanelEvent("onactivate", () => {
            let handled = false;
            if (configId === "PREVIEW_ANNOUNCER") {
                Q.ui.audio.playAnnouncerPreviewSound();
                handled = true;
            } else if (configId === "OPEN_MINESWEEPER") {
                Q.arcade.openMinesweeper();
                handled = true;
            } else if (configId === "OPEN_FLAPPY_BIRD") {
                Q.arcade.openFlappy();
                handled = true;
            } else if (configId === "OPEN_AIM_TRAINER") {
                Q.arcade.openAimTrainer();
                handled = true;
            } else if (configId === "OPEN_TRAIN_TRACKING") {
                Q.arcade.openTrainTracking();
                handled = true;
            } else if (configId === "OPEN_WHACK_A_REM") {
                Q.arcade.openWhackRem();
                handled = true;
            } else if (configId === "OPEN_BLACKJACK") {
                Q.arcade.openBlackjack();
                handled = true;
            } else if (configId === "OPEN_OLD_ITEM_FILTERS_DOWNLOAD") {
                $.DispatchEvent("ExternalBrowserGoToURL", "https://gamebanana.com/mods/601444");
                handled = true;
            } else if (configId && configId.indexOf("SEARCH_PRESET:") === 0) {
                const presetName = configId.slice("SEARCH_PRESET:".length);
                const applyPresetName = globalThis.ApplyPresetByName || (Q.ui && Q.ui.presets && Q.ui.presets.applyPresetByName);
                handled = applyPresetName ? applyPresetName(presetName) : false;
            } else if (configId === "OPEN_COMMISSIONS") {
                $.DispatchEvent("ExternalBrowserGoToURL", "https://ko-fi.com/civocivocivo/commissions");
                handled = true;
            } else if (configId && configId.indexOf("SEARCH_TAB:") === 0) {
                const targetTab = configId.slice("SEARCH_TAB:".length);
                if (targetTab) {
                    const rootPanel = $.GetContextPanel();
                    if (typeof ClearSettingsSearchQuery === "function") ClearSettingsSearchQuery(rootPanel);
                    else if (typeof globalThis.ClearSettingsSearchQuery === "function") globalThis.ClearSettingsSearchQuery(rootPanel);
                    if (globalThis.currentTab === targetTab) {
                        const settingsList = rootPanel ? rootPanel.FindChildTraverse("SettingsList") : null;
                        if (settingsList && settingsList.IsValid && settingsList.IsValid()) {
                            Q.ui.window.requestSettingsListRefresh(0, false);
                        }
                    } else {
                        if (typeof SetActiveTabAndRefresh === "function") SetActiveTabAndRefresh(targetTab);
                        else if (typeof globalThis.SetActiveTabAndRefresh === "function") globalThis.SetActiveTabAndRefresh(targetTab);
                        else if (Q.ui && Q.ui.window && typeof Q.ui.window.setActiveTab === "function") Q.ui.window.setActiveTab(targetTab);
                    }
                    handled = true;
                }
            }
            if (!handled) return;
            actionBtn.AddClass("SuccessState");
            $.Schedule(0.28, () => {
                if (actionBtn.IsValid()) actionBtn.RemoveClass("SuccessState");
            });
        });
    }

    function mountRuntimeToggle({ row, configId, label, options, hooks }) {
        const runtimeConfig = (Array.isArray(options) && options.length > 0) ? options[0] : {};
        const runtimeKey = runtimeConfig.key || configId || label || "runtime_toggle";
        const toggleState = globalThis.gRuntimeToggleState;
        if (!Object.prototype.hasOwnProperty.call(toggleState, runtimeKey)) {
            toggleState[runtimeKey] = false;
        }
        const runtimeBtn = $.CreatePanel("Panel", row, "");
        runtimeBtn.AddClass("SettingToggleBtn");
        runtimeBtn.AddClass("SettingControlRoot");
        const runtimeSwitchButton = $.CreatePanel("Button", runtimeBtn, "");
        runtimeSwitchButton.AddClass("SwitchButton");
        const runtimeHandle = $.CreatePanel("Panel", runtimeSwitchButton, "handle");
        runtimeHandle.AddClass("SettingToggleHandle");
        const setRuntimeSwitchState = (isOn) => {
            runtimeBtn.SetHasClass("ToggleActive", isOn === true);
            runtimeBtn.SetHasClass("ToggleOn", isOn === true);
            runtimeBtn.SetHasClass("ToggleOff", isOn !== true);
        };
        const updateRuntimeBtn = () => {
            setRuntimeSwitchState(toggleState[runtimeKey] === true);
        };
        updateRuntimeBtn();
        const activateRuntimeToggle = () => {
            const nextState = !toggleState[runtimeKey];
            toggleState[runtimeKey] = nextState;
            updateRuntimeBtn();
            const commandToRun = nextState ? runtimeConfig.onCommand : runtimeConfig.offCommand;
            Q.ui.consoleTab.runConsoleCommandBestEffort(commandToRun || "");
        };
        runtimeSwitchButton.SetPanelEvent("onactivate", activateRuntimeToggle);
        hooks.sync = () => {
            updateRuntimeBtn();
        };
    }

    function mountToggle({ row, configId, options, modCfg, refreshRowChangedState, hooks, onAfterChange }) {
        let toggleConfig = null;
        if (Array.isArray(options) && options.length > 0 && options[0] && typeof options[0] === "object") {
            toggleConfig = options[0];
        } else if (options && typeof options === "object") {
            toggleConfig = options;
        }
        const invertToggle = !!(toggleConfig && toggleConfig.invert === true);
        const getToggleIsActive = () => {
            const baseState = (modCfg[configId] === 1);
            return invertToggle ? !baseState : baseState;
        };
        const initialToggleActive = getToggleIsActive();
        const btn = $.CreatePanel("Panel", row, "");
        btn.AddClass("SettingToggleBtn");
        btn.AddClass("SettingControlRoot");
        const setSwitchState = (isOn) => {
            btn.SetHasClass("ToggleActive", isOn === true);
            btn.SetHasClass("ToggleOn", isOn === true);
            btn.SetHasClass("ToggleOff", isOn !== true);
        };
        setSwitchState(initialToggleActive);
        const switchButton = $.CreatePanel("Button", btn, "");
        switchButton.AddClass("SwitchButton");
        const handlePanel = $.CreatePanel("Panel", switchButton, "handle");
        handlePanel.AddClass("SettingToggleHandle");
        const update = () => { setSwitchState(getToggleIsActive()); };
        if (!globalThis.gSearchResultRenderMode) update();

        const activateToggle = () => {
            const nextActive = !getToggleIsActive();
            modCfg[configId] = invertToggle ? (nextActive ? 0 : 1) : (nextActive ? 1 : 0);
            const enableKey = toggleConfig?.enableOnChange;
            if (enableKey && Object.prototype.hasOwnProperty.call(globalThis.DEFAULT_CONFIG, enableKey)) modCfg[enableKey] = 1;
            if (typeof onAfterChange === "function") onAfterChange(nextActive, modCfg);
            update();
            if (configId === "DRAG_ENABLED") {
                const settingsWindow = $.GetContextPanel().FindChildTraverse("SettingsWindow");
                if (settingsWindow && settingsWindow.IsValid && settingsWindow.IsValid()) {
                    const setupDrag = globalThis.SetupSettingsWindowDragging || (Q.ui && Q.ui.drag && Q.ui.drag.setupSettingsWindowDragging);
                    if (typeof setupDrag === "function") {
                        setupDrag(settingsWindow.FindChildTraverse("SettingsHeader"), settingsWindow);
                    }
                }
            }
            globalThis.SaveAndSync();
            refreshRowChangedState();
            Q.ui.window.runSettingsListRowSync();
        };
        switchButton.SetPanelEvent("onactivate", activateToggle);
        hooks.sync = () => {
            update();
        };
    }

    function createInlineSecondaryCheckboxToggleRow(parent, label, configId, secondaryLabel, secondaryConfigId, description, secondaryDescription, rowOptions) {
        rowOptions = rowOptions || {};
        const invertMain = rowOptions && rowOptions.invert === true;
        const tooltip = Q.tooltip;
        const localizedLabel = localize(label || "");
        const effectiveDescription = tooltip.getSettingDescriptionOverride(
            configId,
            label,
            description || "",
            tooltip.getCurrentCategoryKey()
        );
        const localizedDescription = localize(effectiveDescription || "");

        if (globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            const searchInlineOptions = [{
                inlineSecondaryCheckbox: secondaryConfigId || "",
                secondaryLabel: localize(secondaryLabel || ""),
                secondaryDescription: localize(secondaryDescription || ""),
                rowOptions: {
                    invert: invertMain,
                    clearSecondaryWhenDisabled: rowOptions.clearSecondaryWhenDisabled === true
                }
            }];
            Q.ui.search.getActiveSearchCollectSection().rows.push(Q.ui.search.buildSearchCollectedRow(
                localizedLabel,
                configId,
                "toggle",
                null,
                null,
                null,
                searchInlineOptions,
                localizedDescription,
                [label, secondaryLabel, secondaryConfigId, secondaryDescription,
                    searchInlineOptions[0].secondaryLabel, searchInlineOptions[0].secondaryDescription]
            ));
            return null;
        }

        const rowPerfTier = tooltip.maxPerfTier(
            tooltip.getEstimatedPerfTier(configId, "toggle", null),
            tooltip.getEstimatedPerfTier(secondaryConfigId, "toggle", null)
        );
        const rowTooltipPerfLine = tooltip.buildPerfLineForTier(rowPerfTier);
        const rowCreatedBy = tooltip.getSettingCreatedBy(configId, label);
        const hasRowTooltip = tooltip.hasMeaningfulContent(rowPerfTier, localizedDescription, rowCreatedBy);

        const row = $.CreatePanel("Panel", parent, "");
        if (globalThis.gSearchResultRenderMode) row.AddClass("SearchResultRow");
        row.AddClass("SettingRow");
        row.AddClass("RowTypeToggle");
        row.AddClass("InlineSecondaryCheckboxRow");

        const labelContainer = $.CreatePanel("Panel", row, "");
        labelContainer.AddClass("LabelContainer");
        const lbl = $.CreatePanel("Label", labelContainer, "");
        lbl.AddClass("SettingLabel");
        lbl.text = localizedLabel;

        const rowConfigKeys = [];
        if (configId) rowConfigKeys.push(configId);
        if (secondaryConfigId) rowConfigKeys.push(secondaryConfigId);
        if (row && row.SetAttributeString) {
            try { row.SetAttributeString(SETTING_ROW_RESET_KEYS_ATTR, rowConfigKeys.join(",")); } catch (e0) {
                globalThis.WarnLog("settings", "op failed: " + (e0 && e0.message ? e0.message : String(e0 || "")));
            }
        }

        let rowResetBtn = null;
        if (rowConfigKeys.length > 0) {
            rowResetBtn = $.CreatePanel("Button", labelContainer, "");
            rowResetBtn.AddClass("SettingRowResetBtn");
            const rowResetIcon = $.CreatePanel("Image", rowResetBtn, "", {
                src: "s2r://panorama/images/icons/icon_refresh.vsvg",
                defaultsrc: "",
                scaling: "contain"
            });
            rowResetIcon.AddClass("SettingRowResetIcon");
            rowResetIcon.AddClass("QOLResetIcon");
            try { rowResetIcon.SetImage("s2r://panorama/images/icons/icon_refresh.vsvg"); } catch (eImg) {
                globalThis.WarnLog("settings", "op failed: " + (eImg && eImg.message ? eImg.message : String(eImg || "")));
            }
            rowResetBtn.SetPanelEvent("onmouseover", () => {
                Q.tooltip.hideTextTooltip();
                Q.tooltip.showRowTooltip(
                    rowResetBtn,
                    "",
                    localize("Reset row to defaults", true),
                    PERF_IMPACT_TIER_NONE,
                    ""
                );
            });
            rowResetBtn.SetPanelEvent("onmouseout", () => {
                Q.tooltip.hideTextTooltip();
                Q.tooltip.hideTooltipDeferred(rowResetBtn);
            });
            rowResetBtn.SetPanelEvent("onactivate", () => {
                const changedCount = resetAndSaveConfigKeys(rowConfigKeys);
                if (changedCount > 0) {
                    syncRowVisualState();
                    Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                        ? ("\u0421\u0431\u0440\u043E\u0448\u0435\u043D\u0430 \u0441\u0442\u0440\u043E\u043A\u0430 (" + String(changedCount) + ").")
                        : ("Row reset (" + String(changedCount) + ")."), "success", 1400);
                } else {
                    Q.ui.configTab.setConfigFeedbackMessage(isRussianLanguage()
                        ? "\u0421\u0442\u0440\u043E\u043A\u0430 \u0443\u0436\u0435 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E."
                        : "Row already at defaults.", "info", 1200);
                }
            });
        }

        const refreshRowChangedState = bindRowChangedState(row, labelContainer, rowConfigKeys, rowResetBtn);
        let showCustomRowTooltip = () => {};
        let hideCustomRowTooltip = () => {};
        if (hasRowTooltip) {
            showCustomRowTooltip = () => {
                Q.tooltip.showRowTooltip(row, rowTooltipPerfLine, localizedDescription, rowPerfTier, rowCreatedBy);
            };
            hideCustomRowTooltip = () => {
                Q.tooltip.hideTooltipDeferred(row);
            };
            row.SetPanelEvent("onmouseover", () => { showCustomRowTooltip(); });
            row.SetPanelEvent("onmouseout", () => { hideCustomRowTooltip(); });
        }

        const controls = $.CreatePanel("Panel", row, "");
        controls.AddClass("SettingControlRoot");
        controls.AddClass("InlineSecondaryCheckboxControls");

        const btn = $.CreatePanel("Panel", controls, "");
        btn.AddClass("SettingToggleBtn");
        btn.AddClass("TogglePrimary");
        const setSwitchState = (isOn) => {
            btn.SetHasClass("ToggleActive", isOn === true);
            btn.SetHasClass("ToggleOn", isOn === true);
            btn.SetHasClass("ToggleOff", isOn !== true);
        };
        const switchButton = $.CreatePanel("Button", btn, "");
        switchButton.AddClass("SwitchButton");
        const handlePanel = $.CreatePanel("Panel", switchButton, "handle");
        handlePanel.AddClass("SettingToggleHandle");

        const checkboxWrap = $.CreatePanel("Panel", controls, "");
        checkboxWrap.AddClass("InlineSecondaryCheckboxWrap");
        const secondaryBtn = $.CreatePanel("Button", checkboxWrap, "");
        secondaryBtn.AddClass("InlineSecondaryCheckboxBtn");
        secondaryBtn.AddClass("CitadelSettingsCheckbox");
        secondaryBtn.AddClass("MultiCheckboxBtn");
        const tickBox = $.CreatePanel("Panel", secondaryBtn, "");
        tickBox.AddClass("TickBox");
        const secondaryLbl = $.CreatePanel("Label", secondaryBtn, "");
        secondaryLbl.AddClass("InlineSecondaryCheckboxLabel");
        secondaryLbl.AddClass("MultiCheckboxLabel");
        secondaryLbl.text = localize(secondaryLabel || "");

        const modCfg = getConfig();

        const update = () => {
            const mainEnabled = invertMain ? (modCfg[configId] !== 1) : (modCfg[configId] === 1);
            const secondaryEnabled = (modCfg[secondaryConfigId] === 1);
            setSwitchState(mainEnabled);
            checkboxWrap.SetHasClass("Disabled", !mainEnabled);
            secondaryBtn.enabled = mainEnabled;
            try { secondaryBtn.SetSelected(secondaryEnabled); } catch (eSel) {}
            secondaryBtn.SetHasClass("selected", secondaryEnabled);
            secondaryBtn.SetHasClass("IsSelected", secondaryEnabled);
            secondaryBtn.SetHasClass("Active", secondaryEnabled);
        };

        switchButton.SetPanelEvent("onactivate", () => {
            modCfg[configId] = (modCfg[configId] === 1) ? 0 : 1;
            const mainEnabled = invertMain ? (modCfg[configId] !== 1) : (modCfg[configId] === 1);
            if (!mainEnabled && rowOptions.clearSecondaryWhenDisabled === true) modCfg[secondaryConfigId] = 0;
            update();
            globalThis.SaveAndSync();
            refreshRowChangedState();
        });
        secondaryBtn.SetPanelEvent("onactivate", () => {
            const mainEnabled = invertMain ? (modCfg[configId] !== 1) : (modCfg[configId] === 1);
            if (!mainEnabled) return;
            modCfg[secondaryConfigId] = (modCfg[secondaryConfigId] === 1) ? 0 : 1;
            update();
            globalThis.SaveAndSync();
            refreshRowChangedState();
        });

        const syncRowVisualState = () => {
            if (!row || !row.IsValid || !row.IsValid()) return false;
            update();
            refreshRowChangedState();
            return true;
        };
        update();
        Q.ui.window.registerSettingsListRowSync(() => syncRowVisualState());
        return row;
    }

    const controlsApi = {
        SLIDER_SHAPES,
        QOL_COLOR_PALETTE_OPTIONS,
        COLOR_WARNING_THRESHOLD_OPTIONS,
        TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS,
        TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS,
        NEUTRAL_CAMP_TIER_OPTIONS,
        BRIDGE_BUFF_FILTER_OPTIONS,
        RECENT_PURCHASE_REPOSITION_OPTIONS,
        getDropdownOptions,
        safeUiRun,
        createSliderRow,
        createSeparator,
        createSectionTitle,
        createSubGroupHeader,
        createCustomizeRow,
        createDependentGroup,
        renderSections,
        createSectionInlineIconButton,
        createSectionTitleCheckboxToggle,
        createAnimatedInlineToggleSection,
        createCollapsibleSubSection,
        createAnimatedInlineEnumSection,
        refreshEnumSections,
        getRowResetKeys,
        applyResetForConfigKeys,
        collectResetKeysFromPanel,
        collectResetKeysFromSectionTitleRow,
        hasAnyChangedConfigKeys,
        createSectionResetButton,
        getRuntimeButtonGroupDefaultIndex,
        applyRuntimeButtonGroupIndex,
        resetRuntimeButtonGroupToDefault,
        resetRuntimeRowsInSectionFromTitleRow,
        createRuntimeSectionTitle,
        applyDefaultHeroSelection,
        applyHealthbarTypeSelection,
        forceCenterSliderValueInput,
        normalizeComparableConfigValue,
        isConfigKeyChangedFromDefault,
        collectRowConfigKeys,
        bindRowChangedState,
        createRow,
        createInlineSecondaryCheckboxToggleRow,
        getDefaultHeroIconPath,
        getLanguageIconPath
    };

    Q.ui.controls = controlsApi;

    if (typeof globalThis === "object" && globalThis) {
        globalThis.SLIDER_SHAPES = SLIDER_SHAPES;
        globalThis.QOL_COLOR_PALETTE_OPTIONS = QOL_COLOR_PALETTE_OPTIONS;
        globalThis.COLOR_WARNING_THRESHOLD_OPTIONS = COLOR_WARNING_THRESHOLD_OPTIONS;
        globalThis.TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS = TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS;
        globalThis.TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS = TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS;
        globalThis.NEUTRAL_CAMP_TIER_OPTIONS = NEUTRAL_CAMP_TIER_OPTIONS;
        globalThis.BRIDGE_BUFF_FILTER_OPTIONS = BRIDGE_BUFF_FILTER_OPTIONS;
        globalThis.RECENT_PURCHASE_REPOSITION_OPTIONS = RECENT_PURCHASE_REPOSITION_OPTIONS;
        globalThis.CreateSliderRow = createSliderRow;
        globalThis.CreateSeparator = createSeparator;
        globalThis.CreateSectionTitle = createSectionTitle;
        globalThis.CreateSectionInlineIconButton = createSectionInlineIconButton;
        globalThis.CreateSectionTitleCheckboxToggle = createSectionTitleCheckboxToggle;
        globalThis.CreateAnimatedInlineToggleSection = createAnimatedInlineToggleSection;
        globalThis.CreateCollapsibleSubSection = createCollapsibleSubSection;
        globalThis.CreateAnimatedInlineEnumSection = createAnimatedInlineEnumSection;
        globalThis.RefreshEnumSections = refreshEnumSections;
        globalThis.GetRowResetKeys = getRowResetKeys;
        globalThis.ApplyResetForConfigKeys = applyResetForConfigKeys;
        globalThis.CollectResetKeysFromPanel = collectResetKeysFromPanel;
        globalThis.CollectResetKeysFromSectionTitleRow = collectResetKeysFromSectionTitleRow;
        globalThis.HasAnyChangedConfigKeys = hasAnyChangedConfigKeys;
        globalThis.CreateSectionResetButton = createSectionResetButton;
        globalThis.GetRuntimeButtonGroupDefaultIndex = getRuntimeButtonGroupDefaultIndex;
        globalThis.ApplyRuntimeButtonGroupIndex = applyRuntimeButtonGroupIndex;
        globalThis.ResetRuntimeButtonGroupToDefault = resetRuntimeButtonGroupToDefault;
        globalThis.ResetRuntimeRowsInSectionFromTitleRow = resetRuntimeRowsInSectionFromTitleRow;
        globalThis.CreateRuntimeSectionTitle = createRuntimeSectionTitle;
        globalThis.ApplyDefaultHeroSelection = applyDefaultHeroSelection;
        globalThis.ApplyHealthbarTypeSelection = applyHealthbarTypeSelection;
        globalThis.ForceCenterSliderValueInput = forceCenterSliderValueInput;
        globalThis.NormalizeComparableConfigValue = normalizeComparableConfigValue;
        globalThis.IsConfigKeyChangedFromDefault = isConfigKeyChangedFromDefault;
        globalThis.CollectRowConfigKeys = collectRowConfigKeys;
        globalThis.BindRowChangedState = bindRowChangedState;
        globalThis.CreateRow = createRow;
        globalThis.CreateInlineSecondaryCheckboxToggleRow = createInlineSecondaryCheckboxToggleRow;
        globalThis.GetDefaultHeroIconPath = getDefaultHeroIconPath;
        globalThis.GetLanguageIconPath = getLanguageIconPath;
    }
})();
