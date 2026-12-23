// =============================================================================
// QOLLOCK — ui/dev_tab.js
// =============================================================================
// OWNS: Developer settings tab: Performance Overlay toggles, HUD walkthrough,
//       and Copy Logs for bug reports.
// =============================================================================

(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL) ?
        globalThis.QOL :
        (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    const isAlive = Q.core.panel.isAlive;
    const localize = text => globalThis.LocalizeSettingsText(text, true);

    let copyGeneration = 0;
    let feedbackGeneration = 0;

    function findHudPanel() {
        const hud = Q.core.panel.findHud();
        return hud?.id === "Hud" || hud?.paneltype === "CitadelHud" ? hud : null;
    }

    function copyDiagnosticsToClipboard(container, button) {
        const generation = ++copyGeneration;
        const hud = findHudPanel();
        const win = Q.core.panel.findChild($.GetContextPanel(), "SettingsWindow");
        const parent = hud?.GetParent();
        let lastRaw = "";
        const token = `logs_${Date.now()}_${generation}`;
        const deadline = Date.now() + 6000;

        function finish(message, success = false) {
            Q.ui.configTab.setLocalizedConfigFeedbackMessage(message, success ? "success" : "error", 2200);
            if (!isAlive(button)) return;
            feedbackGeneration = generation;
            button.SetHasClass("SuccessState", success);
            button.SetHasClass("FailureState", !success);
            $.Schedule(0.6, () => {
                if (isAlive(button) && feedbackGeneration === generation) {
                    button.RemoveClass(success ? "SuccessState" : "FailureState");
                }
            });
        }

        function receive() {
            if (generation !== copyGeneration || !isAlive(win) || !win.BHasClass("Visible") ||
                Q.core.panel.findChild($.GetContextPanel(), "SettingsWindow") !== win ||
                !Q.core.panel.isWithin(container, win) || !Q.core.panel.isWithin(button, container)) return;
            if (!isAlive(hud) || hud.GetParent() !== parent || findHudPanel() !== hud) return finish("Open settings with a live HUD");
            if (Date.now() >= deadline) return finish("Timeout — no HUD report within 6s");
            const raw = Q.bridge.readAttr(hud, "QOL_Diag", "");
            try {
                const report = raw && raw !== lastRaw && JSON.parse(raw);
                lastRaw = raw;
                if (report?.diagToken !== token) {
                    $.Schedule(0.05, receive);
                    return;
                }
                const copied = copyReport(container, Q.dumpDiagnostics(report));
                finish(copied ? "HUD state report copied." : "Clipboard copy failed.", copied);
            } catch (error) {
                $.Msg("[QOLLock] Diagnostic copy failed: " + error.message);
                finish("Clipboard copy failed.");
            }
        }

        if (!hud) return finish("Open settings with a live HUD");
        try {
            Q.bridge.requestDiagnostic(hud, token);
            $.Schedule(0, receive);
        } catch (error) {
            $.Msg("[QOLLock] Diagnostic request failed: " + error.message);
            finish("Clipboard copy failed.");
        }
    }

    function copyReport(container, text) {
        const entry = $.CreatePanel("TextEntry", container, "DiagCopyTextEntry");
        if (!isAlive(entry)) return false;
        try {
            entry.multiline = true;
            entry.maxchars = Math.max(text.length + 100, 1000);
            entry.text = text;
            return Q.ui.configTab.tryCopyTextToClipboard(text, entry);
        } finally {
            entry.DeleteAsync(0);
        }
    }

    function createDevActionRow(parent, rowId, btnId, statusId, iconSrc, titleText, descText, btnText, onActivate) {
        const row = $.CreatePanel("Panel", parent, rowId || "");
        row.AddClass("SettingRow");
        row.AddClass("SettingRowAction");
        row.style.height = "fit-children";
        row.style.minHeight = "40px";
        row.style.padding = "6px 12px";
        row.style.flowChildren = "right";
        row.style.width = "100%";

        const labelWrap = $.CreatePanel("Panel", row, "");
        labelWrap.AddClass("SettingLabelContainer");
        labelWrap.style.flowChildren = "down";
        labelWrap.style.width = "fill-parent-flow(1.0)";
        labelWrap.style.verticalAlign = "center";

        const label = $.CreatePanel("Label", labelWrap, "");
        label.AddClass("SettingLabel");
        label.style.fontWeight = "bold";
        label.style.fontSize = "13px";
        label.style.color = "#e8ecea";
        label.text = localize(titleText);

        if (descText) {
            const desc = $.CreatePanel("Label", labelWrap, "");
            desc.AddClass("SettingDescription");
            desc.style.fontSize = "12px";
            desc.style.color = "#7c8480";
            desc.text = localize(descText);
        }

        const actionGroup = $.CreatePanel("Panel", row, "");
        actionGroup.AddClass("SettingActionGroup");
        actionGroup.style.flowChildren = "right";
        actionGroup.style.verticalAlign = "center";
        actionGroup.style.horizontalAlign = "right";

        let statusLbl = null;
        if (statusId) {
            statusLbl = $.CreatePanel("Label", actionGroup, statusId);
            statusLbl.text = localize("Idle");
            statusLbl.style.fontSize = "12px";
            statusLbl.style.color = "#7c8480";
            statusLbl.style.marginRight = "10px";
            statusLbl.style.verticalAlign = "center";
        }

        const btn = $.CreatePanel("Button", actionGroup, btnId);
        btn.AddClass("SettingActionBtn");
        btn.style.minWidth = "150px";
        btn.style.padding = "4px 12px";
        btn.style.verticalAlign = "center";

        const btnInner = $.CreatePanel("Panel", btn, "");
        btnInner.AddClass("SettingActionBtnInner");
        btnInner.style.flowChildren = "right";
        btnInner.style.horizontalAlign = "center";
        btnInner.style.verticalAlign = "center";

        if (iconSrc) {
            const icon = $.CreatePanel("Image", btnInner, "", {
                src: iconSrc,
                defaultsrc: "",
                scaling: "contain"
            });
            icon.AddClass("SettingActionBtnIcon");
            icon.style.width = "15px";
            icon.style.height = "15px";
            icon.style.marginRight = "6px";
            icon.style.verticalAlign = "center";
        }

        const btnLabel = $.CreatePanel("Label", btnInner, "");
        btnLabel.AddClass("SettingActionBtnLabel");
        btnLabel.style.fontSize = "12px";
        btnLabel.style.fontWeight = "bold";
        btnLabel.style.verticalAlign = "center";
        btnLabel.text = localize(btnText);

        if (typeof onActivate === "function") {
            btn.SetPanelEvent("onactivate", () => onActivate(statusLbl, btn));
        }

        return { row, btn, status: statusLbl, labelWrap };
    }

    function renderDevTab(list) {
        if (!list) return;

        const createTitle = typeof globalThis.CreateSectionTitle === "function" ?
            globalThis.CreateSectionTitle :
            ((p, t) => Q.ui?.renderer?.createSectionHeader?.(p, t));
        const createRow = typeof globalThis.CreateRow === "function" ? globalThis.CreateRow : null;
        const createSliderRow = typeof globalThis.CreateSliderRow === "function" ? globalThis.CreateSliderRow : null;
        const createSep = typeof globalThis.CreateSeparator === "function" ?
            globalThis.CreateSeparator :
            ((p) => Q.ui?.renderer?.createSeparator?.(p));

        createTitle(list, "Performance", "ENABLE_PERF_DEBUG");
        if (createRow) {
            createRow(list, "Perf Debug", "ENABLE_PERF_DEBUG", "toggle", null, null, null, null, "Enable performance tracking (required for overlay).");
            createRow(list, "Detailed Console", "ENABLE_PERF_DEBUG_DETAIL", "toggle", null, null, null, null, "Show full feature breakdown in console every 5s.");
            createRow(list, "Show Overlay", "ENABLE_PERF_OVERLAY", "toggle", null, null, null, null, "Show the performance overlay HUD in-game.");
        }
        if (createSliderRow) {
            createSliderRow(list, "Alert Threshold", "PERF_ALERT_THRESHOLD_MS", "alert_ms_1_50", "Console alert when any feature exceeds this ms threshold.");
            createSliderRow(list, "Overlay Opacity", "PERF_OVERLAY_OPACITY", "opacity_perf", "Opacity of the performance overlay panel.");
        }

        createSep(list);
        createTitle(list, "Diagnostics");

        createDevActionRow(
            list, "DevVisualCheckRow", "VisualCheckBtn", "VisualCheckStatus",
            "s2r://panorama/images/icons/icon_play.vsvg",
            "HUD settings walkthrough",
            "Open in a match or sandbox. Compare HUD changes and test gameplay. Stop restores settings without saving the test values.",
            "Start",
            (statusLbl) => {
                const started = Q.ui.visualCheck?.start(() => {
                    if (isAlive(statusLbl)) statusLbl.text = localize("Settings restored");
                });
                if (isAlive(statusLbl)) statusLbl.text = localize(started ? "Running" : "Open settings with a live HUD");
            }
        );

        createDevActionRow(
            list,
            "DevDiagCopyLogsRow",
            "DiagCopyLogsBtn",
            null,
            "s2r://panorama/images/icons/icon_copy.vsvg",
            "Diagnostics",
            "Copy QOLLock diagnostic logs to clipboard.",
            "Copy Logs",
            (_, btn) => copyDiagnosticsToClipboard(list, btn)
        );
    }

    if (Q.ui?.window?.registerTabRenderer) {
        Q.ui.window.registerTabRenderer("Dev", renderDevTab);
    }

    Q.ui.devTab = {
        findHudPanel,
        copyDiagnosticsToClipboard,
        onMenuClosed() { copyGeneration++; },
        render: renderDevTab
    };

    if (typeof globalThis === "object" && globalThis) {
        globalThis.RenderDevTabContent = renderDevTab;
    }
})();
