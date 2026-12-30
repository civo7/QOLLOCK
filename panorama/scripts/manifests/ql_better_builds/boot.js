"use strict";

// The HUD owns the shop and worker panels. Retire synchronously before
// DeleteAsync so no outstanding callback can act on a newer session.
(() => {
    const feature = QOL.features.betterBuilds;
    const context = $.GetContextPanel();
    const root = QOL.core.panel.findRoot(context);
    const life = feature.createLifetime(() => QOL.core.panel.isAlive(context) &&
        context.GetParent() === root && !!feature.readLanguage(root), "ql_better_builds_service");
    feature.life = life;
    $.RegisterEventHandler("Activated", context, () => {
        if (context.GetAttributeInt("qol_builds_retire", 0)) life.dispose();
    });
})();
