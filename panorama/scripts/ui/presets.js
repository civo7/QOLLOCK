// panorama/scripts/ui/presets.js
// =============================================================================
// QOLLOCK — Presets Subsystem & Tab Renderer (ES6)
// =============================================================================
// Manages base & community presets, applying preset configs, active preset
// matching & highlight, single-slot Restore Previous backup, and Presets tab.
// =============================================================================

(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : null);

    if (!Q?.ui) {
        $.Msg("[QOLLock] ui/presets: QOL.ui missing — aborting");
        return;
    }

    const BREAD_PRESET_NAME = "BreadRollius";
    const LEGACY_BREAD_PRESET_NAME = "Bread";
    const PRESET_MATCH_EXCLUDED_KEYS = new Set(["DRAG_ENABLED", "AUTO_SAVE_CHANGES", "ACTIVE_PRESET_NAME", "ENABLE_UPDATE_CHECKER", "DEFAULT_HERO"]);
    const PREVIOUS_SETTINGS_KEY = "qollock_previous_settings";

    let _presetButtonRegistry = new Map();
    let _lastAppliedPresetName = "";
    let _highlightPollToken = 0;
    let _highlightPollRunning = false;

    const isAlive = Q.core.panel.isAlive;

    const getPresetsMap = () => {
        if (typeof globalThis !== "undefined" && globalThis.QOL_PRESETS) return globalThis.QOL_PRESETS;
        if (typeof globalThis !== "undefined" && globalThis.PRESETS) return globalThis.PRESETS;
        if (typeof QOL !== "undefined" && QOL.presets) return QOL.presets;
        return {};
    };

    const localize = Q.ui.renderer.localize;

    const compareLabels = (a, b) => {
        const left = a.toLowerCase(), right = b.toLowerCase();
        return left < right ? -1 : left > right ? 1 : 0;
    };

    const NORMALIZERS = [
        "NormalizeNeutralCampFlags",
        "NormalizeItemCooldownModeConfig",
        "NormalizeAmmoScaleConfig",
        "NormalizeVoiceTypeConfig",
        "NormalizeHealthbarTypeConfig",
        "NormalizeColorWarningConfig",
        "NormalizeEnemyColorWarningConfig",
        "NormalizeAllyColorWarningConfig",
        "NormalizeTopbarEnemyHpWarningConfig",
        "NormalizeTopbarAllyHpWarningConfig",
        "NormalizeShopItemNotificationsConfig",
        "NormalizeQuickbuyDependencyConfig",
        "NormalizeConfig",
    ];

    const runNormalizers = (target, refData) => {
        for (const fnName of NORMALIZERS) {
            if (typeof globalThis[fnName] === "function") {
                globalThis[fnName](target, refData);
            }
        }
    };

    const isBreadPresetName = (name) => {
        const str = String(name || "");
        return str === BREAD_PRESET_NAME || str === LEGACY_BREAD_PRESET_NAME;
    };

    const normalizeBreadPresetName = (name) => {
        return isBreadPresetName(name) ? BREAD_PRESET_NAME : String(name || "");
    };

    const buildCommunityPresetEntries = () => {
        const names = [
            "Saiah", "Basil", "Vegas", "Poshy", "Goober", "Piggy", "BSQTT",
            BREAD_PRESET_NAME, "Saintmxsm", "Tuna", "Sneed", "iKaritzu", "Scuffed",
            "Gyzeh", "bonclide", "Zer0", "Pops", "Wouwei", "Nairshark", "Satanael",
            "Kr1stux", "Wrvth", "Jared", "Profitable", "Bubsito", "Gambler", "Hikyo",
            "Chjcago", "Starjadian", "Predi", "Shark", "Neonvoid", "Fenmore",
            "Deethirty", "Jerboa", "RiChew", "Soramikali", "Jaundice", "Xavier",
            "Spookyy", "Specty", "Wirdly", "Radiant", "Chumba", "FakeThread", "7eventy7",
            "XD_HECTICC", "Enova", "Boredom", "PrivateProf", "Munfins", "Gmanc2", "Keta",
            "Torque", "iMicro", "TW1G", "Veradox", "Antetheosis", "k49", "ninjabladeJr",
            "FlintSnow", "Fiizypopdrinkk", "Steqdyy", "Synapses_", "Gerglee", "Dappa",
            "Seyer", "T1FF4NNY", "Joey", "Zyartic", "billyyy", "mituu", "qlt",
            "munchkinman", "Blank2762", "Valerie", "Rosalia", "notah", "Anguish",
            "_ZODUK_", "nkonin.me", "loony", "leah", "Thorkizzle", "Wouks"
        ];

        const entries = names.map((name) => {
            let label = name;
            let preset = name;
            if (name === "munchkinman") label = "munchkin";
            else if (name === "ninjabladeJr") label = "ninjabladejr";
            else if (name === BREAD_PRESET_NAME || name === LEGACY_BREAD_PRESET_NAME) {
                label = "Bread";
                preset = "Bread";
            }
            return {
                label,
                preset,
                available: name !== "Predi",
            };
        });

        return entries.sort((a, b) => compareLabels(a.label, b.label));
    };

    const resolvePresetConfigByName = (presetName) => {
        if (!presetName) return null;
        let normName = normalizeBreadPresetName(presetName);
        const presets = getPresetsMap();
        const defConfig = globalThis.DEFAULT_CONFIG || globalThis.QOL_DEFAULT_CONFIG || {};

        if (normName !== "Default" && !Object.prototype.hasOwnProperty.call(presets, normName)) {
            if (Object.prototype.hasOwnProperty.call(presets, presetName)) {
                normName = presetName;
            } else if (normName === "Bread" && Object.prototype.hasOwnProperty.call(presets, "BreadRollius")) {
                normName = "BreadRollius";
            } else if (normName === "BreadRollius" && Object.prototype.hasOwnProperty.call(presets, "Bread")) {
                normName = "Bread";
            } else {
                return null;
            }
        }

        const resolved = Object.assign({}, defConfig);
        if (normName !== "Default") {
            const presetData = presets[normName];
            if (presetData) {
                Object.assign(resolved, presetData);
            }
            runNormalizers(resolved, presetData || resolved);
        } else {
            runNormalizers(resolved, resolved);
        }
        return resolved;
    };

    const preservedUiPreferences = config => {
        const result = { DRAG_ENABLED: config.DRAG_ENABLED, AUTO_SAVE_CHANGES: config.AUTO_SAVE_CHANGES };
        if (config.ENABLE_UPDATE_CHECKER !== undefined) result.ENABLE_UPDATE_CHECKER = config.ENABLE_UPDATE_CHECKER;
        return result;
    };

    const buildPresetCandidateConfigByName = name => {
        const resolved = resolvePresetConfigByName(name);
        return resolved ? Object.assign(resolved, preservedUiPreferences(globalThis.MOD_CONFIG || {})) : null;
    };

    const isPresetValueMatch = (currentValue, presetValue) => {
        if (typeof currentValue === "number" && typeof presetValue === "number") {
            return Math.abs(currentValue - presetValue) <= 0.0001;
        }
        return currentValue === presetValue;
    };

    const snapshotsMatch = (left, right) => {
        if (!left || !right) return false;
        const defConfig = globalThis.DEFAULT_CONFIG || globalThis.QOL_DEFAULT_CONFIG || {};
        for (const key of Object.keys(defConfig)) {
            if (PRESET_MATCH_EXCLUDED_KEYS.has(key)) continue;
            if (!isPresetValueMatch(left[key], right[key])) return false;
        }
        return true;
    };

    const doesCurrentConfigMatchPreset = (presetName, modConfig = globalThis.MOD_CONFIG) => {
        const resolved = resolvePresetConfigByName(presetName);
        if (!resolved || !modConfig) return false;

        for (const key of Object.keys(resolved)) {
            if (PRESET_MATCH_EXCLUDED_KEYS.has(key)) continue;
            if (!Object.prototype.hasOwnProperty.call(modConfig, key)) continue;
            if (!isPresetValueMatch(modConfig[key], resolved[key])) {
                return false;
            }
        }
        return true;
    };

    // Single-slot backup of the configuration prior to the most recent preset/import apply.
    let previousBackupRaw = "";
    let previousBackupLoaded = false;
    let previousBackupSaveWork = Promise.resolve();
    let previousBackupRenderGen = 0;
    let previousRestoreSection = null;

    const serializeConfigForBackup = (config) => {
        if (!config || typeof config !== "object") return "";
        if (typeof globalThis.WrapConfigForStorage === "function" && typeof Q.parseStoredConfig === "function") {
            return globalThis.WrapConfigForStorage(Q.parseStoredConfig(globalThis.WrapConfigForStorage(config)));
        }
        return JSON.stringify(config);
    };

    const parseBackupSnapshot = (raw) => {
        if (!raw || typeof raw !== "string") return null;
        try {
            if (typeof Q.parseStoredConfig === "function") return Q.parseStoredConfig(raw);
            const parsed = JSON.parse(raw);
            return parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
        } catch {
            return null;
        }
    };

    const refreshPreviousRestoreVisibility = () => {
        if (!isAlive(previousRestoreSection)) return;
        const hasBackup = !!parseBackupSnapshot(previousBackupRaw);
        previousRestoreSection.visible = hasBackup;
        previousRestoreSection.SetHasClass("Visible", hasBackup);
    };

    const capturePreviousSnapshot = (nextConfig = null) => {
        const current = globalThis.MOD_CONFIG;
        if (!current) return;
        if (nextConfig && snapshotsMatch(current, nextConfig)) return;
        let raw;
        try {
            raw = serializeConfigForBackup(current);
        } catch {
            return;
        }
        if (!raw) return;
        previousBackupRaw = raw;
        previousBackupLoaded = true;
        refreshPreviousRestoreVisibility();
        const storage = Q.core?.storageBridge;
        if (storage?.save) {
            previousBackupSaveWork = previousBackupSaveWork
                .then(() => storage.save(PREVIOUS_SETTINGS_KEY, raw))
                .catch(err => $.Msg(`[QOLLock][presets] backup save failed: ${err?.message || err}`));
        }
    };

    const applyPresetConfig = (presetData) => {
        if (!presetData) return false;
        const modConfig = globalThis.MOD_CONFIG;
        const defConfig = globalThis.DEFAULT_CONFIG || globalThis.QOL_DEFAULT_CONFIG || {};
        if (!modConfig) return false;

        const preserved = preservedUiPreferences(modConfig);

        for (const key of Object.keys(defConfig)) {
            modConfig[key] = defConfig[key];
        }
        for (const key of Object.keys(presetData)) {
            modConfig[key] = presetData[key];
        }

        runNormalizers(modConfig, presetData);

        Object.assign(modConfig, preserved);
        return true;
    };

    const applyPresetSnapshot = (presetData, normName = "", recordBackup = true) => {
        const prevLang = typeof globalThis.GetSettingsLanguage === "function" ? globalThis.GetSettingsLanguage() : "english";
        if (recordBackup) capturePreviousSnapshot(presetData);
        if (!applyPresetConfig(presetData)) return false;

        if (globalThis.MOD_CONFIG) {
            globalThis.MOD_CONFIG.ACTIVE_PRESET_NAME = isBreadPresetName(normName) ? BREAD_PRESET_NAME : "";
        }
        _lastAppliedPresetName = String(normName || "");

        if (typeof globalThis.SetRuntimePresetName === "function") {
            globalThis.SetRuntimePresetName(normName);
        }
        if (typeof globalThis.SaveAndSync === "function") {
            globalThis.SaveAndSync();
        }
        if (typeof globalThis.RefreshSettingsLanguageUiAfterConfigChange === "function") {
            globalThis.RefreshSettingsLanguageUiAfterConfigChange(prevLang);
        }
        return true;
    };

    const applyPresetByName = (presetName) => {
        let normName = normalizeBreadPresetName(presetName);
        const presets = getPresetsMap();
        const defConfig = globalThis.DEFAULT_CONFIG || globalThis.QOL_DEFAULT_CONFIG || {};

        if (normName !== "Default" && !Object.prototype.hasOwnProperty.call(presets, normName)) {
            if (Object.prototype.hasOwnProperty.call(presets, presetName)) {
                normName = presetName;
            } else if (normName === "Bread" && Object.prototype.hasOwnProperty.call(presets, "BreadRollius")) {
                normName = "BreadRollius";
            } else if (normName === "BreadRollius" && Object.prototype.hasOwnProperty.call(presets, "Bread")) {
                normName = "Bread";
            }
        }

        const presetData = normName === "Default" ? defConfig : presets[normName];
        return applyPresetSnapshot(presetData, normName);
    };

    const refreshActivePresetConfigMarkerBeforeSave = (modConfig = globalThis.MOD_CONFIG) => {
        if (!modConfig || !Object.prototype.hasOwnProperty.call(modConfig, "ACTIVE_PRESET_NAME")) return;
        const activePresetName = String(modConfig.ACTIVE_PRESET_NAME || "");
        if (!activePresetName) {
            if (doesCurrentConfigMatchPreset(BREAD_PRESET_NAME, modConfig)) {
                modConfig.ACTIVE_PRESET_NAME = BREAD_PRESET_NAME;
            }
            return;
        }
        if (isBreadPresetName(activePresetName) && doesCurrentConfigMatchPreset(BREAD_PRESET_NAME, modConfig)) {
            modConfig.ACTIVE_PRESET_NAME = BREAD_PRESET_NAME;
            return;
        }
        modConfig.ACTIVE_PRESET_NAME = "";
        if (Object.prototype.hasOwnProperty.call(modConfig, "DEFAULT_HERO")) {
            delete modConfig.DEFAULT_HERO;
        }
    };

    const resetPresetButtonRegistry = () => {
        _presetButtonRegistry.clear();
    };

    const registerPresetButton = (presetName, button, labelPanel, originalText) => {
        if (!presetName || !isAlive(button)) return;
        _presetButtonRegistry.set(presetName, {
            button,
            label: labelPanel,
            text: originalText || presetName,
        });
    };

    const setExplicitActivePresetButton = (activeButton) => {
        for (const entry of _presetButtonRegistry.values()) {
            if (isAlive(entry?.button)) {
                entry.button.SetHasClass("PresetActive", entry.button === activeButton);
            }
        }
    };

    const refreshActivePresetHighlight = () => {
        let matchedPreset = null;
        if (_lastAppliedPresetName) {
            const entry = _presetButtonRegistry.get(_lastAppliedPresetName);
            if (isAlive(entry?.button) && doesCurrentConfigMatchPreset(_lastAppliedPresetName)) {
                matchedPreset = _lastAppliedPresetName;
            } else {
                _lastAppliedPresetName = "";
            }
        }

        if (!matchedPreset) {
            for (const [name, entry] of _presetButtonRegistry.entries()) {
                if (!isAlive(entry?.button)) continue;
                if (doesCurrentConfigMatchPreset(name)) {
                    matchedPreset = name;
                    break;
                }
            }
        }

        for (const [name, entry] of _presetButtonRegistry.entries()) {
            if (isAlive(entry?.button)) {
                entry.button.SetHasClass("PresetActive", name === matchedPreset);
            }
        }
    };

    const isSettingsWindowVisible = () => {
        if (typeof Q.ui.window?.isOpen === "function") {
            return Q.ui.window.isOpen();
        }
        if (typeof globalThis.IsSettingsWindowVisible === "function") {
            return globalThis.IsSettingsWindowVisible();
        }
        const win = $.GetContextPanel()?.FindChildTraverse("SettingsWindow");
        return !!(win && isAlive(win) && win.BHasClass && win.BHasClass("Visible"));
    };

    const shouldRunPresetHighlightPolling = () => {
        const curTab = globalThis.currentTab;
        const curSearch = globalThis.currentSearchQuery;
        return isSettingsWindowVisible() && curTab === "Presets" && !curSearch && _presetButtonRegistry.size > 0;
    };

    const stopPresetHighlightPolling = () => {
        _highlightPollToken += 1;
        _highlightPollRunning = false;
    };

    const startPresetHighlightPolling = () => {
        if (_highlightPollRunning) return;
        _highlightPollRunning = true;
        const token = ++_highlightPollToken;
        const poll = () => {
            if (token !== _highlightPollToken) return;
            if (!shouldRunPresetHighlightPolling()) {
                _highlightPollRunning = false;
                return;
            }
            refreshActivePresetHighlight();
            if (typeof $.Schedule === "function") {
                $.Schedule(1.0, poll);
            }
        };
        if (typeof $.Schedule === "function") {
            $.Schedule(0.1, poll);
        }
    };

    const updatePresetHighlightPollingState = () => {
        if (shouldRunPresetHighlightPolling()) {
            startPresetHighlightPolling();
        } else {
            stopPresetHighlightPolling();
        }
    };

    const queueActivePresetHighlightRefresh = (delaySec = 0.02) => {
        if (typeof $.Schedule === "function") {
            $.Schedule(delaySec, refreshActivePresetHighlight);
        } else {
            refreshActivePresetHighlight();
        }
    };

    const showPresetApplySuccess = (button, labelPanel, originalText) => {
        if (!isAlive(button) || !isAlive(labelPanel)) return;
        const fallbackText = originalText || labelPanel.text || "";

        button.AddClass("PresetApplySuccess");
        setExplicitActivePresetButton(button);
        labelPanel.text = localize("SUCCESS", true);
        queueActivePresetHighlightRefresh(0.01);

        if (typeof $.Schedule === "function") {
            $.Schedule(0.6, () => {
                if (isAlive(labelPanel)) labelPanel.text = fallbackText;
                if (isAlive(button)) button.RemoveClass("PresetApplySuccess");
                queueActivePresetHighlightRefresh(0.01);
            });
        }
    };

    const createPresetGrid = (parent, title, entries, columns = 6, variant = "custom") => {
        if (!isAlive(parent)) return null;

        const titleLabel = $.CreatePanel("Label", parent, "");
        if (titleLabel) {
            titleLabel.AddClass("SectionTitle");
            titleLabel.AddClass("MainSectionTitle");
            if (variant === "custom") titleLabel.AddClass("MainSectionTitleCustom");
            titleLabel.text = title;
        }

        const grid = $.CreatePanel("Panel", parent, "");
        if (grid) {
            grid.AddClass("PresetCategoryGrid");
            if (variant === "custom") grid.AddClass("PresetCategoryGridCustom");
        }

        if (!grid) return { titleLabel, grid: null };

        const cols = columns || 6;
        let index = 0;

        while (index < entries.length) {
            const rowCount = Math.min(cols, entries.length - index);
            const row = $.CreatePanel("Panel", grid, "");
            if (row) row.AddClass("PresetGridRow");
            const rowInner = $.CreatePanel("Panel", row, "");
            if (rowInner) rowInner.AddClass("PresetGridRowInner");

            for (let c = 0; c < rowCount; c++) {
                const entry = entries[index + c];
                if (!entry) continue;

                const btn = $.CreatePanel("Button", rowInner, "");
                if (btn) {
                    btn.AddClass("PresetGridBtn");
                    if (entry.label) {
                        btn.AddClass(`PresetGridBtn_${String(entry.label).replace(/[^A-Za-z0-9_]/g, "")}`);
                    }
                    const entryVariant = entry.variant || variant || "";
                    if (entryVariant === "base") btn.AddClass("PresetGridBtnBase");
                    else if (entryVariant === "great") btn.AddClass("PresetGridBtnGreat");
                    else if (entryVariant === "custom") {
                        btn.AddClass("PresetGridBtnCustom");
                        if (entry.available !== false) btn.AddClass("PresetGridBtnCustomActive");
                    }

                    const lbl = $.CreatePanel("Label", btn, "");
                    if (lbl) lbl.text = entry.label;

                    if (entry.available === false) {
                        btn.AddClass("PresetGridBtnUnavailable");
                        btn.SetPanelEvent("onmouseover", () => {
                            $.DispatchEvent("UIShowTextTooltip", btn, localize("Preset configuration has not been added yet.", true));
                        });
                        btn.SetPanelEvent("onmouseout", () => $.DispatchEvent("UIHideTextTooltip"));
                    } else {
                        if (entry.preset) {
                            registerPresetButton(entry.preset, btn, lbl, entry.label);
                        }

                        btn.SetPanelEvent("onactivate", () => {
                            if (typeof globalThis.BuildPresetCandidateConfigByName === "function" &&
                                typeof globalThis.BuildConfigDiffRows === "function" &&
                                typeof globalThis.OpenConfigDiffPreviewModal === "function") {
                                const candidate = globalThis.BuildPresetCandidateConfigByName(entry.preset);
                                if (!candidate) return;
                                const diffRows = globalThis.BuildConfigDiffRows(globalThis.MOD_CONFIG, candidate);
                                globalThis.OpenConfigDiffPreviewModal({
                                    title: localize("Settings Changes", true),
                                    summary: localize("Changes: {count}", true).replace("{count}", String(diffRows.length)),
                                    rows: diffRows,
                                    previewConfig: candidate,
                                    previewName: entry.label,
                                    applyText: localize("Confirm", true),
                                    cancelText: localize("Cancel", true),
                                    onApply: () => {
                                        const didApply = applyPresetByName(entry.preset);
                                        if (didApply) {
                                            showPresetApplySuccess(btn, lbl, entry.label);
                                        }
                                        return didApply;
                                    },
                                });
                            } else {
                                const didApply = applyPresetByName(entry.preset);
                                if (didApply) {
                                    showPresetApplySuccess(btn, lbl, entry.label);
                                }
                            }
                        });
                    }
                }
            }

            index += rowCount;
        }

        return { titleLabel, grid };
    };

    const renderPreviousRestoreSection = (container) => {
        const generation = ++previousBackupRenderGen;
        const section = $.CreatePanel("Panel", container, "PreviousPresetSection");
        section.AddClass("PreviousPresetSection");
        previousRestoreSection = section;

        const row = $.CreatePanel("Panel", section, "PreviousPresetRow");
        row.AddClass("PreviousPresetCard");

        const info = $.CreatePanel("Panel", row, "");
        info.AddClass("PreviousPresetInfo");

        const title = $.CreatePanel("Label", info, "");
        title.AddClass("PreviousPresetTitle");
        title.text = localize("Previous settings", true);

        const hint = $.CreatePanel("Label", info, "");
        hint.AddClass("PreviousPresetHint");
        hint.text = localize("Saved automatically before your last preset change.", true);

        const restoreBtn = $.CreatePanel("Button", row, "PreviousPresetRestoreBtn");
        restoreBtn.AddClass("SettingActionBtn");
        restoreBtn.AddClass("PreviousPresetRestoreBtn");
        const restoreLbl = $.CreatePanel("Label", restoreBtn, "");
        restoreLbl.AddClass("SettingActionBtnLabel");
        restoreLbl.text = localize("Restore previous", true);

        const current = () => generation === previousBackupRenderGen && isAlive(section) && section.GetParent() === container;

        restoreBtn.SetPanelEvent("onactivate", () => {
            if (!current()) return;
            const prevConfig = parseBackupSnapshot(previousBackupRaw);
            if (!prevConfig) return;
            const candidate = Object.assign({}, prevConfig, preservedUiPreferences(globalThis.MOD_CONFIG || {}));
            if (typeof globalThis.OpenConfigDiffPreviewModal === "function" && typeof globalThis.BuildConfigDiffRows === "function") {
                const diffRows = globalThis.BuildConfigDiffRows(globalThis.MOD_CONFIG, candidate);
                globalThis.OpenConfigDiffPreviewModal({
                    title: localize("Settings Changes", true),
                    details: localize("Previous settings", true),
                    rows: diffRows,
                    previewConfig: candidate,
                    previewName: localize("Previous settings", true),
                    applyText: localize("Confirm", true),
                    cancelText: localize("Cancel", true),
                    onApply: () => {
                        if (!current()) return false;
                        const ok = applyPresetSnapshot(prevConfig, prevConfig.ACTIVE_PRESET_NAME || "");
                        if (ok) refreshActivePresetHighlight();
                        return ok;
                    },
                });
            } else {
                const ok = applyPresetSnapshot(prevConfig, prevConfig.ACTIVE_PRESET_NAME || "");
                if (ok) refreshActivePresetHighlight();
            }
        });

        refreshPreviousRestoreVisibility();

        const storage = Q.core?.storageBridge;
        if (!previousBackupLoaded && storage?.load) {
            void previousBackupSaveWork.then(() => storage.load(PREVIOUS_SETTINGS_KEY)).then((loadedRaw) => {
                if (!previousBackupLoaded && typeof loadedRaw === "string" && parseBackupSnapshot(loadedRaw)) {
                    previousBackupRaw = loadedRaw;
                }
                previousBackupLoaded = true;
                if (current()) refreshPreviousRestoreVisibility();
            }).catch((err) => {
                $.Msg(`[QOLLock][presets] backup load failed: ${err?.message || err}`);
            });
        }
    };

    const renderPresetsTab = (container) => {
        const collecting = globalThis.gSearchCollectMode && globalThis.gSearchCollectState;
        if (!collecting && !isAlive(container)) return;

        const presetsTitle = localize("Presets", true);

        const basePresetEntries = [
            { label: localize("Default", true), preset: "Default", variant: "base" },
            { label: "16:10", preset: "16:10", variant: "base" },
            { label: "4:3", preset: "4:3", variant: "base" },
            { label: "Clean", preset: "Clean", variant: "base" },
            { label: "Enhanced", preset: "Enhanced", variant: "base" },
            { label: "Maximum", preset: "Maximum", variant: "base", dividerAfter: true },
        ];

        const customEntries = basePresetEntries.concat(buildCommunityPresetEntries());
        if (collecting) {
            Q.ui.controls.createSectionTitle(container, presetsTitle);
            for (const entry of customEntries) {
                if (!entry || entry.available === false) continue;
                Q.ui.controls.createRow(container, entry.label, entry.preset ? "SEARCH_PRESET:" + entry.preset : "SEARCH_TAB:Presets", "actionbutton", null, null, null, [{ label: entry.preset ? "Apply" : "Open" }], "Preset");
            }
            return;
        }
        resetPresetButtonRegistry();

        createPresetGrid(container, presetsTitle, customEntries, 6, "custom");

        renderPreviousRestoreSection(container);

        refreshActivePresetHighlight();
    };

    // Auto-register with settings window manager
    if (Q.ui.window?.registerTabRenderer) {
        Q.ui.window.registerTabRenderer("Presets", renderPresetsTab);
    }

    // Export API on Q.ui.presets
    Q.ui.presets = {
        applyPresetConfig,
        applyPresetSnapshot,
        applyPresetByName,
        capturePreviousSnapshot,
        preservedUiPreferences,
        snapshotsMatch,
        buildCommunityPresetEntries,
        resolvePresetConfigByName,
        buildPresetCandidateConfigByName,
        doesCurrentConfigMatchPreset,
        refreshActivePresetConfigMarkerBeforeSave,
        refreshActivePresetHighlight,
        queueActivePresetHighlightRefresh,
        startPresetHighlightPolling,
        stopPresetHighlightPolling,
        updatePresetHighlightPollingState,
        shouldRunPresetHighlightPolling,
        resetPresetButtonRegistry,
        registerPresetButton,
        showPresetApplySuccess,
        createPresetGrid,
        renderPresetsTab,
    };

    // Backward compatibility globals
    globalThis.ApplyPresetConfig = applyPresetConfig;
    globalThis.ApplyPresetByName = applyPresetByName;
    globalThis.BuildCommunityPresetEntries = buildCommunityPresetEntries;
    globalThis.ResolvePresetConfigByName = resolvePresetConfigByName;
    globalThis.BuildPresetCandidateConfigByName = buildPresetCandidateConfigByName;
    globalThis.DoesCurrentConfigMatchPreset = doesCurrentConfigMatchPreset;
    globalThis.RefreshActivePresetConfigMarkerBeforeSave = refreshActivePresetConfigMarkerBeforeSave;
    globalThis.RefreshActivePresetHighlight = refreshActivePresetHighlight;
    globalThis.QueueActivePresetHighlightRefresh = queueActivePresetHighlightRefresh;
    globalThis.StartPresetHighlightPolling = startPresetHighlightPolling;
    globalThis.StopPresetHighlightPolling = stopPresetHighlightPolling;
    globalThis.UpdatePresetHighlightPollingState = updatePresetHighlightPollingState;
    globalThis.ShouldRunPresetHighlightPolling = shouldRunPresetHighlightPolling;
    globalThis.ResetPresetButtonRegistry = resetPresetButtonRegistry;
    globalThis.RegisterPresetButton = registerPresetButton;
    globalThis.SetExplicitActivePresetButton = setExplicitActivePresetButton;
    globalThis.ShowPresetApplySuccess = showPresetApplySuccess;
    globalThis.CreatePresetGrid = createPresetGrid;
})();
