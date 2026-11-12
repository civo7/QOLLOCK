// Publishes the HUD setting to the independently loaded native profile page.
(() => {
    "use strict";
    const setting = "qol_statlocker_rows_enabled";
    QOL.core.FeatureRegistry.register({
        id: "ql_statlocker", enableKey: "ENABLE_STATLOCKER", enabledByDefault: false,
        settings: [{ key: "ENABLE_STATLOCKER", type: "toggle" }],
        create() {
            let doc = null;
            return {
                onEnable() {
                    doc = QOL.utils.FindDocumentRoot($.GetContextPanel());
                    if (QOL.core.panel.isAlive(doc)) doc.SetAttributeString(setting, "1");
                },
                onDisable() {
                    if (QOL.core.panel.isAlive(doc)) doc.SetAttributeString(setting, "");
                    doc = null;
                }
            };
        }
    });
})();
