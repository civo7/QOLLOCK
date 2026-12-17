// Shared native HUD observations; available in HUD and settings contexts.
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const STATS_ID = "StatsAndModsContainer";
    const LISTENER_ID = "DamageReportGlobalClassListener";
    const STATS_ORDER_CHECK_MS = 2500;
    let statsOwner = null, listenerOwner = null, nextStatsCheck = 0;

    function findStationaryListener(core) {
        const now = Date.now();
        if (now >= nextStatsCheck || !P.isAlive(statsOwner) || statsOwner.GetParent() !== core || statsOwner.id !== STATS_ID) {
            statsOwner = P.findChild(core, STATS_ID);
            listenerOwner = P.findChild(statsOwner, LISTENER_ID);
            nextStatsCheck = now + STATS_ORDER_CHECK_MS;
        } else if (!P.isAlive(listenerOwner) || listenerOwner.GetParent() !== statsOwner || listenerOwner.id !== LISTENER_ID) {
            listenerOwner = P.findChild(statsOwner, LISTENER_ID);
        }
        return listenerOwner;
    }
    // Read persistent native class state; an engine toggle notification is only
    // a reason to refresh it. Prefer the stationary GlobalClassListener because
    // minimap_persp can be reparented by Tab zoom's Draw Over UI option.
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
        const listener = P.findChild(P.findChildByClass(gameplay, "clamp_width"), "minimap_persp");
        return has(listener);
    };

    Q.hudState = { isScoreboardOpen };
})();
