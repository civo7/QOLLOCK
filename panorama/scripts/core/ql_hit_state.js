// Native hit markers are shared by the visual and audio features.
// Each caller owns its polling cadence and its last observed state.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const path = ["gameplay_hud", "gameplay_hud_alive", "crosshair", "gun", "gun_data", "hit_markers"];

    function resolve(core) {
        let panel = core;
        for (const id of path) {
            panel = P.findChild(panel, id);
            if (!panel) return null;
        }
        return panel;
    }

    // Only observe the gun subtree, with critical hits taking priority
    // even when the two classes are on different ancestors.
    function read(host) {
        let hit = null;
        let panel = host;
        for (let depth = 0; depth < 3 && P.isAlive(panel); depth++) {
            if (panel.BHasClass("show_crit_hit_marker")) return "crit";
            if (panel.BHasClass("show_hit_marker")) hit = "normal";
            if (panel.id === "gun") break;
            panel = panel.GetParent();
        }
        return hit;
    }

    QOL.core.hitState = Object.freeze({ resolve, read });
})();
