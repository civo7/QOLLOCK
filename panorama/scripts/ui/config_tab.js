(() => {
    "use strict";

    const Q = globalThis.QOL;

    let gConfigFeedbackLabel = null;
    let gConfigFeedbackClearToken = 0;

    const isAlive = Q.core.panel.isAlive;

    const localize = Q.ui.renderer.localize;

    const format = (text, values) => Q.ui.theme.FormatSettingsText(text, values);
    const EXPORT_PREFIX = /^(?:\[QOL-\d+-\d+-\d+\])?\[QOL-\d+-\d+-\d+(?:-C)?\]:/i;

    const getCurrentExportSettingsString = (config) => {
        const conf = config || globalThis.MOD_CONFIG || {};
        const payload = Q.persistence.serializeSettingsCode(conf);
        return `[QOL-${Q.VERSION.replace(/\./g, "-")}]:${Q.persistence.toBase64Url(payload)}`;
    };

    const formatExportSettingsDisplayString = (rawExport) => {
        if (!rawExport) return "";
        const normalized = String(rawExport).replace(/\s+/g, "");
        const prefixMatch = normalized.match(EXPORT_PREFIX);
        const prefixLen = prefixMatch ? prefixMatch[0].length : 0;
        const payloadLen = normalized.length - prefixLen;
        if (payloadLen <= 24) return normalized;
        const firstPayloadLen = Math.ceil(payloadLen / 2);
        const breakIndex = prefixLen + firstPayloadLen;
        if (breakIndex <= 0 || breakIndex >= normalized.length) return normalized;
        return normalized.slice(0, breakIndex) + "\n" + normalized.slice(breakIndex);
    };

    const formatImportSettingsDisplayString = (rawImport) => {
        if (!rawImport) return "";
        const normalized = String(rawImport).replace(/\s+/g, "");
        if (!EXPORT_PREFIX.test(normalized)) {
            return rawImport;
        }
        return formatExportSettingsDisplayString(normalized);
    };

    const tryCopyTextToClipboard = (text, textEntryPanel) => {
        if (!text || text.length === 0) return false;
        let copied = false;
        const attempts = [
            () => { $.DispatchEvent("CopyStringToClipboard", text, text); },
            () => {
                if (!isAlive(textEntryPanel)) return;
                textEntryPanel.SetFocus();
                if (typeof textEntryPanel.SelectAll === "function") {
                    textEntryPanel.SelectAll();
                }
                $.DispatchEvent("TextEntryCopyToClipboard", textEntryPanel);
            },
        ];
        for (const attempt of attempts) {
            try {
                attempt();
                copied = true;
                break;
            } catch {
                // Try next method
            }
        }
        return copied;
    };

    const tryPasteTextFromClipboard = (textEntryPanel) => {
        if (!isAlive(textEntryPanel)) return false;
        textEntryPanel.SetFocus();
        if (typeof textEntryPanel.SelectAll === "function") {
            try { textEntryPanel.SelectAll(); } catch {}
        }
        let pasted = false;
        const attempts = [
            () => {
                if (typeof textEntryPanel.Paste === "function") {
                    textEntryPanel.Paste();
                    return;
                }
                throw new Error("Paste method unavailable");
            },
            () => {
                $.DispatchEvent("TextEntryInsertFromClipboard", textEntryPanel);
            },
        ];
        for (const attempt of attempts) {
            try {
                attempt();
                pasted = true;
                break;
            } catch {
                // Try next method
            }
        }
        return pasted;
    };

    const setConfigFeedbackMessage = (message, tone, holdMs) => {
        const label = gConfigFeedbackLabel;
        if (!isAlive(label)) return;

        const safeMessage = String(message || "");
        label.text = safeMessage;
        label.SetHasClass("FeedbackInfo", tone === "info");
        label.SetHasClass("FeedbackSuccess", tone === "success");
        label.SetHasClass("FeedbackWarning", tone === "warning");
        label.SetHasClass("FeedbackError", tone === "error");

        const token = ++gConfigFeedbackClearToken;
        const hold = Math.max(0, Math.round(Number(holdMs) || 0));
        if (hold <= 0) return;
        if (typeof $.Schedule === "function") {
            $.Schedule(hold / 1000.0, () => {
                if (token !== gConfigFeedbackClearToken) return;
                if (!isAlive(label) || gConfigFeedbackLabel !== label) return;
                gConfigFeedbackLabel.text = "";
                gConfigFeedbackLabel.SetHasClass("FeedbackInfo", true);
                gConfigFeedbackLabel.SetHasClass("FeedbackSuccess", false);
                gConfigFeedbackLabel.SetHasClass("FeedbackWarning", false);
                gConfigFeedbackLabel.SetHasClass("FeedbackError", false);
            });
        }
    };

    const setLocalizedConfigFeedbackMessage = (text, tone, durationMs) => {
        setConfigFeedbackMessage(localize(text, true), tone, durationMs);
    };

    const createSectionInlineIconButton = (titleLabel, buttonId, iconSrc, tooltipText) => {
        if (!isAlive(titleLabel)) return null;
        let titleHead = null;
        try { titleHead = titleLabel.GetParent ? titleLabel.GetParent() : null; } catch { titleHead = null; }
        if (!isAlive(titleHead)) return null;

        const button = $.CreatePanel("Button", titleHead, buttonId || "");
        button.AddClass("SectionTitleActionBtn");
        button.AddClass("ConfigSectionIconBtn");

        const icon = $.CreatePanel("Image", button, (buttonId || "") + "_icon", {
            src: iconSrc || "",
            defaultsrc: "",
            scaling: "contain",
        });
        icon.AddClass("SectionTitleActionIcon");
        icon.AddClass("ConfigSectionIconBtnIcon");

        if (tooltipText && Q.tooltip) {
            const showTooltip = () => {
                Q.tooltip.hideTextTooltip?.();
                Q.tooltip.showRowTooltip?.(
                    button,
                    "",
                    localize(tooltipText, true),
                    globalThis.PERF_IMPACT_TIER_NONE || "",
                    ""
                );
            };
            const hideTooltip = () => {
                Q.tooltip.hideTooltipDeferred?.(button);
            };
            button.SetPanelEvent("onmouseover", showTooltip);
            button.SetPanelEvent("onmouseout", hideTooltip);
            icon.SetPanelEvent("onmouseover", showTooltip);
            icon.SetPanelEvent("onmouseout", hideTooltip);
        }
        return button;
    };

    function renderConfigTab(list) {
        const { createSectionTitle, createRow, createSeparator, renderSections } = Q.ui.controls;
        const collecting = globalThis.gSearchCollectMode;
        if (collecting ? !globalThis.gSearchCollectState : !isAlive(list)) return;
        globalThis.gCurrentSettingsSectionTitle = "";
        if (!collecting) {
            gConfigFeedbackLabel = null;
            gConfigFeedbackClearToken++;
            renderDisabledWarning(list);
            list.AddClass("ConfigTabSurface");
        }

        function section(id, title, after) {
            if (collecting) {
                if (after) createSeparator(list);
                createSectionTitle(list, title);
                return list;
            }
            if (after) divider(list, after);
            const panel = card(list, id);
            createSectionTitle(panel, title);
            return panel;
        }

        const general = section("General", "General");
        createRow(general, "Auto-Save Changes", "AUTO_SAVE_CHANGES", "toggle", null, null, null, null, "Automatically save settings after changes.");
        createRow(general, "Update Checker", "ENABLE_UPDATE_CHECKER", "toggle", null, null, null, null, "Check for new QOLLOCK releases when opening settings.");
        createRow(general, "Language", "LANGUAGE", "dropdown", null, null, null, globalThis.SETTINGS_LANGUAGE_OPTIONS);
        createRow(general, "Theme", "SETTINGS_THEME", "buttongroup", null, null, null, globalThis.SETTINGS_THEME_OPTIONS);

        if (collecting) {
            section("", "Backup & Restore", "General");
            createRow(list, "Export String", "SEARCH_TAB:Config", "actionbutton", null, null, null, [
                { label: "Open Settings" },
            ], "Share your settings string");
            createRow(list, "Import String", "SEARCH_TAB:Config", "actionbutton", null, null, null, [
                { label: "Open Settings" },
            ], "Paste and apply an exported settings string");
        } else {
            divider(list, "General");
            renderExport(card(list, "Export"));
            divider(list, "Export");
            renderImport(card(list, "Import"));
        }

        const display = section("Display", "Display & Resolution", "Import");
        createRow(display, "16:10 Support", "SUPPORT_16_10", "toggle", null, null, null, null, "Hud Shift");
        createRow(display, "4:3 Support", "SUPPORT_4_3", "toggle", null, null, null, null, "Hud Shift");
        createRow(display, "21:9 Stream Fix", "ENABLE_HUD_SHIFT", "toggle", null, null, null, null, "Hud Shift");

        const system = section("GameInterface", "Game & Interface", "Display");
        createRow(system, "Lane with Party", "ENABLE_LANE_WITH_PARTY", "toggle", null, null, null, null, "Automatically selects 'With Party' in lane preference. Requires the party screen to be open.");
        createRow(system, "Centered ESC Menu", "ENABLE_CENTER_ESC", "toggle", null, null, null, null, "Easier Access");
        createRow(system, "Centered Friends List", "ENABLE_CENTER_FRIENDS_LIST", "toggle", null, null, null, null, "");
        createRow(system, "Minimalistic Pause", "ENABLE_MINIMALISTIC_PAUSE", "toggle", null, null, null, null, "Use the compact minimalistic pause screen instead of the default large one.");
        createRow(system, "Testing Tools", "ENABLE_HIDE_TESTING_TOOLS", "toggle", null, null, null, [{ invert: true }]);
        createRow(system, "Behavior Summary", "ENABLE_HIDE_BEHAVIOR_SUMMARY", "toggle", null, null, null, [{ invert: true }], "Metro Button");
        createRow(system, "Statlocker", "ENABLE_STATLOCKER", "toggle", null, null, null, null, "Adds a STAT button on profile rows that opens Statlocker for that account.");

        if (collecting) createSeparator(list);
        else divider(list, "GameInterface");
        const optimization = collecting ? list : card(list, "Optimization");
        renderSections(optimization, [
            {
                title: "Optimization",
                items: [
                    {
                        type: "toggle",
                        label: "HUD Refresh Rate Cap",
                        key: "ENABLE_HUD_RATE_LIMIT",
                        description: "Repaints fixed HUD blocks at 15, 30 or 60 Hz instead of every frame to reduce Panorama CPU load.",
                        children: [
                            {
                                type: "dropdown",
                                label: "Top Bar Rate",
                                key: "HUD_RATE_TOP_BAR",
                                description: "Refresh rate for the top bar in combat."
                            },
                            {
                                type: "dropdown",
                                label: "Lower HUD Rate",
                                key: "HUD_RATE_LOWER_HUD",
                                description: "Refresh rate for souls, items, abilities and feed."
                            },
                            {
                                type: "dropdown",
                                label: "Minimap Rate",
                                key: "HUD_RATE_MINIMAP",
                                description: "Refresh rate for the minimap block (60 Hz recommended)."
                            }
                        ]
                    }
                ]
            }
        ]);
    }

    function card(list, id) {
        const panel = $.CreatePanel("Panel", list, "ConfigCard" + id);
        panel.AddClass("ConfigTabCard");
        return panel;
    }

    function divider(list, after) {
        const panel = $.CreatePanel("Panel", list, "ConfigDividerAfter" + after);
        panel.AddClass("ConfigTabDivider");
        panel.AddClass("RowSeparator");
    }

    function renderDisabledWarning(list) {
        const filtered = Q.autoDisabledFeatures?.map(name => String(name).trim()).filter(Boolean);
        if (!filtered?.length) return;
        const warnSection = $.CreatePanel("Panel", list, "AutoDisableWarning");
        warnSection.AddClass("ConfigFeedbackPanel");
        warnSection.AddClass("AutoDisableWarning");
        const warnTitle = $.CreatePanel("Label", warnSection, "AutoDisableWarningTitle");
        warnTitle.AddClass("ConfigFeedbackLabel");
        warnTitle.text = localize("Some QOLLOCK features were auto-disabled due to errors:", true);
        const warnList = $.CreatePanel("Label", warnSection, "AutoDisableWarningList");
        warnList.AddClass("ConfigFeedbackText");
        warnList.text = filtered.join(", ");
        const warnHint = $.CreatePanel("Label", warnSection, "AutoDisableWarningHint");
        warnHint.AddClass("ConfigFeedbackText");
        warnHint.text = localize("Restart your game to re-enable these features.", true);
    }

    function renderExport(cardExport) {
        const exportHeader = Q.ui.controls.createSectionTitle(cardExport, "Export Settings");
        const copyBtn = createSectionInlineIconButton(
            exportHeader,
            "ConfigCopyBtn",
            "s2r://panorama/images/icons/icon_copy.vsvg",
            "Copy our settings code to clipboard."
        );
        const exportTextEntry = $.CreatePanel("TextEntry", cardExport, "ConfigExportTextEntry");
        exportTextEntry.AddClass("ConfigTextEntry");
        exportTextEntry.multiline = true;
        exportTextEntry.maxchars = 1000000;
        exportTextEntry.text = formatExportSettingsDisplayString(getCurrentExportSettingsString());
        exportTextEntry.SetPanelEvent("onfocus", () => {
            if (typeof exportTextEntry.SelectAll === "function") {
                exportTextEntry.SelectAll();
            }
        });

        if (copyBtn) {
            copyBtn.SetPanelEvent("onactivate", () => {
                const exportRaw = getCurrentExportSettingsString();
                exportTextEntry.text = formatExportSettingsDisplayString(exportRaw);
                const copied = tryCopyTextToClipboard(exportRaw, exportTextEntry);
                if (copied) {
                    copyBtn.RemoveClass("FailureState");
                    copyBtn.AddClass("SuccessState");
                    setLocalizedConfigFeedbackMessage("Export string copied.", "success", 1800);
                    if (typeof $.Schedule === "function") {
                        $.Schedule(0.6, () => {
                            if (isAlive(copyBtn)) copyBtn.RemoveClass("SuccessState");
                        });
                    }
                } else {
                    copyBtn.RemoveClass("SuccessState");
                    copyBtn.AddClass("FailureState");
                    setLocalizedConfigFeedbackMessage("Clipboard copy failed.", "error", 2200);
                    if (typeof $.Schedule === "function") {
                        $.Schedule(0.5, () => {
                            if (isAlive(copyBtn)) copyBtn.RemoveClass("FailureState");
                        });
                    }
                }
            });
        }
    }

    function renderImport(cardImport) {
        const importHeader = Q.ui.controls.createSectionTitle(cardImport, "Import Settings");
        const applyBtn = createSectionInlineIconButton(
            importHeader,
            "ConfigApplyBtn",
            "s2r://panorama/images/icons/icon_checkmark.vsvg",
            "Apply your settings code to your configuration."
        );

        const importTextEntry = $.CreatePanel("TextEntry", cardImport, "ConfigImportTextEntry");
        importTextEntry.AddClass("ConfigTextEntry");
        importTextEntry.multiline = true;
        importTextEntry.maxchars = 1000000;
        importTextEntry.text = "";
        let importFormattingInProgress = false;
        importTextEntry.SetPanelEvent("ontextentrychange", () => {
            if (importFormattingInProgress) return;
            const current = importTextEntry.text || "";
            const formatted = formatImportSettingsDisplayString(current);
            if (formatted !== current) {
                importFormattingInProgress = true;
                importTextEntry.text = formatted;
                importFormattingInProgress = false;
            }
        });

        const configFeedback = $.CreatePanel("Label", cardImport, "ConfigFeedbackLabel");
        configFeedback.AddClass("ConfigFeedbackLabel");
        gConfigFeedbackLabel = configFeedback;
        setConfigFeedbackMessage("", "info", 0);

        if (applyBtn) {
            applyBtn.SetPanelEvent("onactivate", () => {
                const raw = importTextEntry.text;
                if (!raw || raw.length === 0) return;
                try {
                    setLocalizedConfigFeedbackMessage("Import: parsing string...", "info", 0);
                    const importResult = Q.ui.modal.tryApplyImportStringWithDiagnostics(raw);
                    if (importResult?.requiresUpdate) {
                        const error = new Error("Unsupported settings code");
                        error.requiresUpdate = true;
                        throw error;
                    }
                    if (!importResult || importResult.ok !== true || !importResult.parsedConfig || !importResult.candidateConfig) {
                        throw new Error("Invalid import string");
                    }

                    const diffRows = Q.ui.modal.buildConfigDiffRows(Q.getSettingsConfig(), importResult.candidateConfig);
                    const schemaText = importResult.schemaVersion
                        ? (`[QOL-${String(importResult.schemaVersion).replace(/\./g, "-")}]`)
                        : "[unknown]";
                    const detailsText = format("Schema {schema} | clamped={clamped} | unknown={unknown}", {
                        schema: schemaText, clamped: importResult.clampedKeys, unknown: importResult.unknownKeys
                    });

                    Q.ui.modal.openConfigDiffPreviewModal({
                        title: "Settings Changes",
                        summary: format("Changes: {count}", { count: diffRows.length }),
                        details: detailsText,
                        rows: diffRows,
                        applyText: "Confirm",
                        cancelText: "Cancel",
                        onApply: () => {
                            if (!isAlive(applyBtn) || gConfigFeedbackLabel !== configFeedback) return false;
                            try {
                                setLocalizedConfigFeedbackMessage("Import: applying settings...", "info", 0);
                                const previousLanguage = globalThis.GetSettingsLanguage();
                                Q.ui.presets.capturePreviousSnapshot(importResult.candidateConfig);
                                const appliedDiag = Q.persistence.applyParsedConfigWithDiagnostics(
                                    importResult.parsedConfig,
                                    importResult.schemaVersion || globalThis.QOL_SCHEMA_SEMVER
                                );
                                globalThis.SaveAndSync();
                                const didRefreshLanguageUi = Q.ui.window.refreshSettingsLanguageUiAfterConfigChange(previousLanguage);
                                setLocalizedConfigFeedbackMessage("Import: refreshing UI...", "info", 0);
                                if (isAlive(importHeader)) {
                                    importHeader.text = localize("Import Settings", true);
                                    if (importHeader.style) importHeader.style.color = null;
                                }
                                applyBtn.RemoveClass("FailureState");
                                applyBtn.AddClass("SuccessState");
                                const diagText = format("Import {schema} applied. clamped={clamped} unknown={unknown}", {
                                    schema: schemaText, clamped: appliedDiag.clampedKeys, unknown: appliedDiag.unknownKeys
                                });
                                const diagTone = (appliedDiag.unknownKeys > 0 || appliedDiag.clampedKeys > 0) ? "warning" : "success";
                                setConfigFeedbackMessage(diagText, diagTone, 3000);
                                if (!didRefreshLanguageUi) Q.ui.window.requestSettingsListRefresh(0.02, true);
                                if (typeof $.Schedule === "function") {
                                    $.Schedule(0.6, () => {
                                        if (isAlive(applyBtn)) applyBtn.RemoveClass("SuccessState");
                                    });
                                }
                                return true;
                            } catch {
                                applyBtn.RemoveClass("SuccessState");
                                applyBtn.AddClass("FailureState");
                                setLocalizedConfigFeedbackMessage("Import failed.", "error", 2600);
                                if (typeof $.Schedule === "function") {
                                    $.Schedule(0.35, () => {
                                        if (isAlive(applyBtn)) applyBtn.RemoveClass("FailureState");
                                    });
                                }
                                return false;
                            }
                        },
                    });
                } catch (error) {
                    if (isAlive(importHeader)) {
                        importHeader.text = localize("ERROR: Invalid String", true);
                        if (importHeader.style) importHeader.style.color = "#ff4d4d";
                    }
                    applyBtn.RemoveClass("SuccessState");
                    applyBtn.AddClass("FailureState");
                    setLocalizedConfigFeedbackMessage(error.requiresUpdate
                        ? "Unsupported settings code. Update QOLLOCK and try again."
                        : "Invalid import string.", "error", 2600);
                    if (typeof $.Schedule === "function") {
                        $.Schedule(0.35, () => {
                            if (isAlive(applyBtn)) applyBtn.RemoveClass("FailureState");
                        });
                    }
                }
            });
        }
    }

    Q.ui.configTab = {
        render: renderConfigTab,
        getCurrentExportSettingsString,
        formatExportSettingsDisplayString,
        formatImportSettingsDisplayString,
        tryCopyTextToClipboard,
        tryPasteTextFromClipboard,
        setConfigFeedbackMessage,
        setLocalizedConfigFeedbackMessage,
        createSectionInlineIconButton,
    };

    // The schema validator loads the import/export helpers without a window.
    Q.ui.window?.registerTabRenderer("Config", renderConfigTab);

    globalThis.GetCurrentExportSettingsString = getCurrentExportSettingsString;
    globalThis.FormatExportSettingsDisplayString = formatExportSettingsDisplayString;
    globalThis.FormatImportSettingsDisplayString = formatImportSettingsDisplayString;
    globalThis.TryCopyTextToClipboard = tryCopyTextToClipboard;
    globalThis.TryPasteTextFromClipboard = tryPasteTextFromClipboard;
    globalThis.SetConfigFeedbackMessage = setConfigFeedbackMessage;
    globalThis.SetLocalizedConfigFeedbackMessage = setLocalizedConfigFeedbackMessage;
    globalThis.CreateSectionInlineIconButton = createSectionInlineIconButton;
    globalThis.RenderConfigTabContent = renderConfigTab;
})();
