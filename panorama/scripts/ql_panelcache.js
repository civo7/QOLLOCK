// =============================================================================
// QOLLOCK — ql_panelcache.js
// =============================================================================
// OWNS: Simple live-handle panel cache and ID resolvers.
// Rule: If the cached panel is valid (IsValid), return it in O(1) — zero DOM walks.
//       On miss, back off for retryMs before searching again.
// =============================================================================

(() => {
    "use strict";

    const valid = QOL_UTILS.IsPanelValid;
    const validList = QOL_UTILS.IsPanelListValid;
    const panels = new Map();
    const lists = new Map();
    const data = new Map();

    function walkPath(searchRoot, ownerPath, id) {
        try {
            let owner = searchRoot;
            for (let s = 0; s < ownerPath.length; s++) {
                const step = ownerPath[s];
                const stepId = typeof step === "string" ? step : step.id;
                if (stepId && owner.id === stepId) continue;
                let child = null;
                if (stepId) {
                    child = owner.FindChild ? owner.FindChild(stepId) : null;
                } else if (step.className && owner.GetChildCount) {
                    const count = owner.GetChildCount();
                    for (let i = 0; i < count; i++) {
                        const candidate = owner.GetChild(i);
                        if (valid(candidate) && candidate.BHasClass && candidate.BHasClass(step.className)) {
                            child = candidate;
                            break;
                        }
                    }
                }
                if (!valid(child)) {
                    if (step.optional) continue;
                    return null;
                }
                owner = child;
            }
            const found = owner.FindChild ? owner.FindChild(id) : null;
            return valid(found) ? found : null;
        } catch (_) {
            return null;
        }
    }

    const cache = {
        getPanel(key) {
            const panel = panels.get(key);
            if (valid(panel)) return panel;
            panels.delete(key);
            return null;
        },
        setPanel(key, panel) {
            if (valid(panel)) panels.set(key, panel);
            else panels.delete(key);
        },
        getList(key) {
            const list = lists.get(key);
            if (validList(list)) return list;
            lists.delete(key);
            return null;
        },
        setList(key, list) {
            if (Array.isArray(list)) lists.set(key, list);
            else lists.delete(key);
        },
        getData: key => data.get(key),
        setData: (key, value) => { data.set(key, value); },
        sweep() {
            let swept = 0;
            for (const [key, panel] of panels) if (!valid(panel)) { panels.delete(key); swept++; }
            for (const [key, list] of lists) if (!validList(list)) { lists.delete(key); swept++; }
            return swept;
        },
        clear() {
            panels.clear();
            lists.clear();
            data.clear();
        },
        resolve(parent, key, id) {
            if (!valid(parent)) { panels.delete(key); return null; }
            let panel = panels.get(key);
            if (valid(panel)) return panel;
            try { panel = parent.FindChildTraverse ? parent.FindChildTraverse(id) : null; } catch (_) { panel = null; }
            if (valid(panel)) { panels.set(key, panel); return panel; }
            panels.delete(key);
            return null;
        },
        createIdResolver(id, options = {}) {
            const retryMs = options.retryMs === undefined ? 1000 : Math.max(0, Number(options.retryMs) || 0);
            const refreshMs = options.refreshMs === undefined ? Infinity : Math.max(0, Number(options.refreshMs) || 0);
            const ownerPath = Array.isArray(options.ownerPath) ? options.ownerPath : null;
            let root = null;
            let panel = null;
            let nextSearchMs = 0;

            function reset() {
                root = null;
                panel = null;
                nextSearchMs = 0;
            }

            function resolve(searchRoot, force) {
                if (!valid(searchRoot)) { reset(); return null; }
                if (root !== searchRoot) { reset(); root = searchRoot; }
                if (!force && valid(panel) && (refreshMs === Infinity || Date.now() < nextSearchMs)) return panel;

                const now = Date.now();
                if (!force && !panel && now < nextSearchMs) return null;

                if (ownerPath) {
                    panel = walkPath(root, ownerPath, id);
                } else {
                    try {
                        const found = root.FindChildTraverse ? root.FindChildTraverse(id) : null;
                        panel = valid(found) ? found : null;
                    } catch (_) {
                        panel = null;
                    }
                }
                nextSearchMs = now + (panel ? refreshMs : retryMs);
                return panel;
            }

            return { resolve, reset };
        }
    };

    QOL.panelCache = cache;
    Object.assign(QOL, {
        getPanel: cache.getPanel,
        setPanel: cache.setPanel,
        getList: cache.getList,
        setList: cache.setList,
        getData: cache.getData,
        setData: cache.setData,
        panelCacheSweep: cache.sweep,
        panelCacheClear: cache.clear,
        panelCacheResolve: cache.resolve,
        getCachedPanel: cache.getPanel,
        resolveCachedPanel: cache.resolve,
        clearPanelCache: cache.clear,
        sweepStalePanelCache: cache.sweep
    });
    QOL.setCachedPanel = (key, value) => {
        if (Array.isArray(value)) cache.setList(key, value);
        else cache.setPanel(key, value);
    };
    try { if (typeof window !== "undefined") window.PanelCache = cache; } catch (_) {}
    try { if (typeof globalThis !== "undefined") globalThis.PanelCache = cache; } catch (_) {}
})();
