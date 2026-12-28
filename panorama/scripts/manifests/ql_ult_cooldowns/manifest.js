(() => {
    "use strict";
    const FEATURE_ID = "ql_ult_cooldowns";
    const CLASS_NAME = "ult_cooldowns_active";

    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_ULT_COOLDOWNS",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_ULT_COOLDOWNS", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            function clear(entry) {
                if (P.isAlive(entry.shown)) entry.shown.text = "";
            }
            function update(entry) {
                const { row, tree } = entry;
                const status = P.findChild(row.details, "StatusRow");
                const bg = P.findChild(P.findChild(status, "UltimateStatus"), "UltimateStatusBG");
                if (entry.bg !== bg) tree.remove("UltimateCooldownTextHidden");
                if (entry.status !== status) tree.remove("UltimateCooldownTextShown");
                entry.bg = bg;
                entry.status = status;
                // The native variable updates only on the background.
                const input = P.findChild(bg, "UltimateCooldownTextHidden") ||
                    tree.child(bg, "Label", "UltimateCooldownTextHidden", { text: "{i:ult_cooldown}" });
                const shown = P.findChild(status, "UltimateCooldownTextShown") ||
                    tree.child(status, "Label", "UltimateCooldownTextShown");
                if (entry.shown !== shown) {
                    clear(entry);
                    entry.shown = shown;
                }
                if (!shown) return;
                const value = String(input?.text ?? "").trim();
                const text = Number(value) > 0 ? value : "";
                if (shown.text !== text) shown.text = text;
            }
            return QOL.core.hud.createTopBarPlayerFeature(ctx, update, clear, CLASS_NAME);
        },
        test() {
            const top = QOL.core.hud.getTopBarRosters(QOL.core.panel.findHud(), true).topBar;
            if (!top) return null;
            return { passed: true, name: "Ult cooldown top bar check", message: "", assertions: [{ passed: true, name: "TopBar exists" }] };
        }
    });
})();
