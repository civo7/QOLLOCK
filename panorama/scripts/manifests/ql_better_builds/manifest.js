"use strict";

(() => {
    const panel = QOL.core.panel;
    const { readLanguage, writeLanguage } = QOL.features.betterBuilds;
    const shopLayout = "s2r://panorama/layout/ql_better_builds/shop.vxml_c";

    function retire(target) {
        if (!panel.isAlive(target)) return;
        target.SetAttributeInt("qol_builds_retire", 1);
        $.DispatchEvent("Activated", target, "mouse");
        panel.delete(target);
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_better_builds",
        name: "Better Builds",
        enableKey: "ENABLE_BETTER_BUILDS",
        settings: [
            { key: "ENABLE_BETTER_BUILDS", type: "toggle" },
            { key: "LANGUAGE", type: "slider" }
        ],
        create(ctx) {
            let publishedRoot = null;
            let shop = null;
            function release() {
                const root = publishedRoot;
                publishedRoot = null;
                if (panel.isAlive(root)) {
                    writeLanguage(root, "");
                    retire(panel.findChild(root, "QolBetterBuildsWorker"));
                    for (const cls of ["GemWholeOff", "GemAutoUpdate", "GemAutoRequeue", "GemRequeueChange"]) {
                        panel.setClass(root, cls, false);
                    }
                }
                retire(shop);
                shop = null;
            }
            function publish() {
                const root = panel.findRoot();
                if (root !== publishedRoot) release();
                if (!root) return;
                const language = String(ctx.config.get("LANGUAGE"));
                if (readLanguage(root) !== language && !writeLanguage(root, language)) {
                    throw Error("Could not publish the build browser settings");
                }
                publishedRoot = root;
                if (panel.isAlive(shop) || typeof root.BLoadLayout !== "function") return;
                shop = $.CreatePanel("Panel", root, "QolBetterBuildsShop");
                shop.style.visibility = "collapse";
                try {
                    if (!shop.BLoadLayout(shopLayout, false, false)) throw Error("Could not load Better Builds shop context");
                } catch (error) {
                    release();
                    throw error;
                }
            }
            return { onEnable: publish, onSettingsChanged: publish, onDisable: release };
        }
    });
})();
