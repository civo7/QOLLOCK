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

    function findHudPanel() {
        try {
            const root = Q.core?.persistence?.getUIRoot?.() || Q.core?.panel?.findRoot?.();
            return Q.core?.panel?.findHud?.(root) || null;
        } catch (_) {
            return null;
        }
    }

    function copyDiagnosticsToClipboard(container, button) {
        let diagText = "";
        try {
            const hud = findHudPanel();
            if (hud && Q.bridge?.requestDiagnostic) {
                try { Q.bridge.requestDiagnostic(hud, String(Date.now())); } catch (_) {}
            }
            const dumpFn = Q.dumpDiagnostics || globalThis.QOL_DumpDiagnostics;
            diagText = typeof dumpFn === "function" ?
                dumpFn() :
                "=== QOLLOCK Diagnostics ===\n(No diagnostic dump function available)\n";
        } catch (e) {
            diagText = `=== QOLLOCK Diagnostics ===\nError: ${String(e?.message || e)}\n`;
        }

        const hiddenEntry = $.CreatePanel("TextEntry", container, "DiagCopyTextEntry");
        hiddenEntry.text = diagText;
        hiddenEntry.multiline = true;
        hiddenEntry.maxchars = Math.max(diagText.length + 100, 1000);
        hiddenEntry.SetPanelEvent("onfocus", () => {
            try { hiddenEntry.SelectAll(); } catch (_) {}
        });

        const tryCopy = Q.ui?.configTab?.tryCopyTextToClipboard || globalThis.TryCopyTextToClipboard;
        const copied = typeof tryCopy === "function" ? tryCopy(diagText, hiddenEntry) : false;

        if (isAlive(hiddenEntry)) {
            try { hiddenEntry.DeleteAsync(0); } catch (_) {}
        }

        const setFeedback = Q.ui?.configTab?.setLocalizedConfigFeedbackMessage || globalThis.SetLocalizedConfigFeedbackMessage;
        if (copied) {
            if (isAlive(button)) {
                button.RemoveClass("FailureState");
                button.AddClass("SuccessState");
            }
            if (typeof setFeedback === "function") setFeedback("Diagnostic logs copied.", "success", 2200);
            $.Schedule(0.6, () => {
                if (isAlive(button)) button.RemoveClass("SuccessState");
            });
        } else {
            if (isAlive(button)) {
                button.RemoveClass("SuccessState");
                button.AddClass("FailureState");
            }
            if (typeof setFeedback === "function") setFeedback("Clipboard copy failed.", "error", 2200);
            $.Schedule(0.5, () => {
                if (isAlive(button)) button.RemoveClass("FailureState");
            });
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
        render: renderDevTab
    };

    if (typeof globalThis === "object" && globalThis) {
        globalThis.RenderDevTabContent = renderDevTab;
    }
})();
