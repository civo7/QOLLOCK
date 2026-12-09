// OWNS: Urn/networth difference overlay (1 Hz, cached score labels).
(() => {
    "use strict";
    const MOODS = ["good", "bad", "neutral"];

    QOL.core.FeatureRegistry.register({
        id: "ql_urn_tracker",
        enableKey: "ENABLE_URN_DIFF",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_URN_DIFF", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel, U = QOL.utils, model = QOL.features.urnDifferenceModel;
            const topResolver = QOL.panelCache.createIdResolver("TopBar", {
                retryMs: 1000,
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }]
            });
            const tree = P.createOwnedTree();
            let running = false, enabled = false, unsubscribe = null, root = null;
            let parent = null, overlay = null, label = null, icon = null, overlayVisible = null;
            let cachedScores = null; // { networth, friendly, enemy }

            function clearOverlay() {
                tree.clear();
                parent = overlay = label = icon = cachedScores = null;
                overlayVisible = null;
            }
            function release() { clearOverlay(); topResolver.reset(); root = null; }
            function hideOverlay() {
                if (P.isAlive(overlay) && overlayVisible !== false) {
                    P.setVisible(overlay, false);
                    overlayVisible = false;
                }
            }
            function ensure(nextParent) {
                if (parent === nextParent && P.isAlive(overlay) && P.isAlive(label) && P.isAlive(icon)) return true;
                clearOverlay();
                parent = nextParent;
                overlay = tree.child(parent, "Panel", "UrnTracker", { "class": "UrnTracker" });
                if (!P.isAlive(overlay)) return false;
                hideOverlay();
                label = tree.child(overlay, "Label", "UrnTrackerLabel", { "class": "UrnTrackerLabel" });
                icon = tree.child(overlay, "Panel", "UrnTrackerSoulIcon", { "class": "UrnTrackerSoulIcon" });
                return P.isAlive(label) && P.isAlive(icon);
            }
            function readSource(top, networth) {
                if (cachedScores && cachedScores.networth === networth &&
                    cachedScores.friendly.length && cachedScores.enemy.length &&
                    cachedScores.friendly.every(P.isAlive) && cachedScores.enemy.every(P.isAlive)) {
                    return cachedScores;
                }
                const labels = (owner, className) => P.isAlive(owner) ? U.FindPanelsByClass(owner, className) : [];
                const friendly = labels(P.findChild(networth, "TeamScoreFriendly"), "ScoreLabel");
                const enemy = labels(P.findChild(networth, "TeamScoreEnemy"), "ScoreLabel");
                if (friendly.length && enemy.length) {
                    cachedScores = { networth, friendly, enemy };
                    return cachedScores;
                }
                const teams = P.findChild(top, "TeamsContainer");
                const siblings = P.isAlive(teams) ? teams.Children().filter(P.isAlive) : [];
                const team = (preferred, fallback) => siblings.find(p => p.BHasClass(preferred)) || siblings.find(p => p.BHasClass(fallback));
                return {
                    friendly: labels(team("friend", "team1"), "hiddenGoldValue"),
                    enemy: labels(team("enemy", "team2"), "hiddenGoldValue")
                };
            }
            function update() {
                if (!running) return;
                const nextRoot = P.findHud($.GetContextPanel());
                if (root !== nextRoot) { release(); root = nextRoot; }
                if (!enabled || !P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") ||
                    QOL.core.hud.isInHideout(root)) { clearOverlay(); return; }
                const top = topResolver.resolve(root);
                if (!P.isAlive(top)) { clearOverlay(); return; }
                const networth = P.isAlive(parent) ? parent : P.findChildByClass(top, "TeamNetworth");
                if (!P.isAlive(networth)) { clearOverlay(); return; }
                const source = readSource(top, networth);
                const total = values => values.reduce((sum, panel) => sum + model.parse(panel.text), 0);
                const result = model.derive(total(source.friendly), total(source.enemy), QOL.core.time.readObservedGameTime(root));
                if (!ensure(networth)) { hideOverlay(); return; }
                if (label.text !== result.display) label.text = result.display;
                for (const mood of MOODS) P.setClass(overlay, mood, result.mood === mood);
                P.setClass(overlay, "show", true);
                if (overlayVisible !== true) {
                    P.setVisible(overlay, true);
                    overlayVisible = true;
                }
            }
            function refresh() {
                enabled = U.IsCfgEnabled(ctx.config.view(), "ENABLE_URN_DIFF");
                update();
            }
            return {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refresh();
                    unsubscribe = QOL.core.time.subscribeGameSecond(update, 1);
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = enabled = false;
                    ctx.events.off("engine:game_state_changed", update);
                    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
                    release(); tree.dispose();
                }
            };
        }
    });
})();
