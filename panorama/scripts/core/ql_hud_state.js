// Shared native HUD observations; available in HUD and settings contexts.
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const STATS_ID = "StatsAndModsContainer";
    const LISTENER_ID = "DamageReportGlobalClassListener";
    const STATS_ORDER_CHECK_MS = 2500;
    let statsOwner = null, listenerOwner = null, nextStatsCheck = 0;

    function findWrapped(parent, wrapperId, childId) {
        const direct = P.findChild(parent, childId);
        if (direct) return direct;
        const wrap = P.findChild(parent, wrapperId);
        return P.isAlive(wrap) ? P.findChild(wrap, childId) : null;
    }

    function findStationaryListener(core) {
        const now = Date.now();
        const statsParent = P.isAlive(statsOwner) ? statsOwner.GetParent() : null;
        const validParent = statsParent === core || (P.isAlive(statsParent) && statsParent.id === "QOLRateSrc_low" && statsParent.GetParent() === core);
        if (now >= nextStatsCheck || !P.isAlive(statsOwner) || !validParent || statsOwner.id !== STATS_ID) {
            statsOwner = findWrapped(core, "QOLRateSrc_low", STATS_ID);
            listenerOwner = P.findChild(statsOwner, LISTENER_ID);
            nextStatsCheck = now + STATS_ORDER_CHECK_MS;
        } else if (!P.isAlive(listenerOwner) || listenerOwner.GetParent() !== statsOwner || listenerOwner.id !== LISTENER_ID) {
            listenerOwner = P.findChild(statsOwner, LISTENER_ID);
        }
        return listenerOwner;
    }
    // A toggle event only requests a refresh. Read the current native class.
    const isScoreboardOpen = (root, anchor) => {
        const hud = P.findHud(root);
        if (!P.isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) { statsOwner = null; return false; }
        const has = panel => QOL_UTILS.HasClassInHierarchy(panel, "gScoreboardOpen");
        if (has(hud)) return true;
        const core = P.findChildByClass(hud, "HudCore");
        const stableListener = findStationaryListener(core);
        if (P.isAlive(stableListener)) return has(stableListener);
        if (P.isAlive(anchor) && has(anchor)) return true;
        const gameplay = P.findChild(core, "gameplay_hud");
        const listener = findWrapped(P.findChildByClass(gameplay, "clamp_width"), "QOLRateSrc_map", "minimap_persp");
        return has(listener);
    };

    Q.hudState = { isScoreboardOpen };
})();
