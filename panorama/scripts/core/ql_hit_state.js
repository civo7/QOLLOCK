// Native hit markers are shared by the visual (ql_hit_marker) and audio (ql_hit_kill_sounds) features.
// Resolves the verified stable gun -> gun_data -> hit_markers chain once so hot reads perform zero GetParent() calls.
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

    function resolveChain(hud, force = false) {
        if (!P.isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) return null;
        const gunData = QOL.core.hud?.getGunData ? QOL.core.hud.getGunData(hud, force) : null;
        if (!P.isAlive(gunData)) return null;
        const host = P.findChild(gunData, "hit_markers");
        if (!P.isAlive(host)) return null;
        let gun = null;
        try {
            const parent = gunData.GetParent ? gunData.GetParent() : null;
            if (P.isAlive(parent) && parent.id === "gun") gun = parent;
        } catch (_) { gun = null; }
        return { host, gunData, gun };
    }

    function isChainAlive(chain) {
        return Boolean(chain && P.isAlive(chain.host) && P.isAlive(chain.gunData) && (!chain.gun || P.isAlive(chain.gun)));
    }

    // Zero-GetParent hot read over the cached gun -> gun_data -> hit_markers chain.
    function readChain(chain) {
        if (!chain) return null;
        let hit = null;
        const nodes = [chain.host, chain.gunData, chain.gun];
        for (let i = 0; i < nodes.length; i++) {
            const panel = nodes[i];
            if (!P.isAlive(panel)) continue;
            if (panel.BHasClass("show_crit_hit_marker")) return "crit";
            if (panel.BHasClass("show_hit_marker")) hit = "normal";
        }
        return hit;
    }

    // Legacy fallback for callers passing a bare hit_markers panel.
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

    QOL.core.hitState = Object.freeze({ resolve, resolveChain, isChainAlive, readChain, read });
})();
