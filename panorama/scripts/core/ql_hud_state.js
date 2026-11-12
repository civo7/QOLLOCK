// Shared native HUD observations; available in HUD and settings contexts.
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    // Read persistent native class state; an engine toggle notification is only
    // a reason to refresh it. Prefer the stationary GlobalClassListener because
    // minimap_persp can be reparented by Tab zoom's Draw Over UI option.
    const isScoreboardOpen = (root, anchor) => {
        const hud = P.findHud(root);
        if (!P.isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) return false;
        const has = panel => QOL_UTILS.HasClassInHierarchy(panel, "gScoreboardOpen");
        if (has(hud)) return true;
        const core = P.findChildByClass(hud, "HudCore");
        const stableListener = P.findChild(P.findChild(core, "StatsAndModsContainer"), "DamageReportGlobalClassListener");
        if (P.isAlive(stableListener)) return has(stableListener);
        if (P.isAlive(anchor) && has(anchor)) return true;
        const gameplay = P.findChild(core, "gameplay_hud");
        const listener = P.findChild(P.findChildByClass(gameplay, "clamp_width"), "minimap_persp");
        return has(listener);
    };

    Q.hudState = { isScoreboardOpen };
})();
