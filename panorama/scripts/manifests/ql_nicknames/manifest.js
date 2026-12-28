(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_nicknames",
        enableKey: "ENABLE_NICKNAMES",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_NICKNAMES", type: "toggle" }],
        create(ctx) {
            return QOL.core.hud.createTopBarPlayerFeature(ctx, ({ row, tree }) => {
                tree.child(row.player, "Label", "QOLPlayerName", {
                    class: "AlwaysPlayerName", text: "{s:player_name}"
                });
            });
        },
        test() {
            try {
                const root = $.GetContextPanel();
                const topBar = QOL.core.panel.findTraverse(root, "TopBar");
                return { passed: !!topBar, name: "Top bar nicknames check",
                    message: topBar ? "TopBar found" : "TopBar not found",
                    assertions: [{ passed: !!topBar, name: "TopBar exists" }] };
            } catch (e) {
                return { passed: false, name: "Nicknames test", message: e.message || String(e) };
            }
        }
    });
})();
