// Named HUD lookups and feature-local lookups share the same resolver.
(() => {
    "use strict";

    const valid = QOL_UTILS.IsPanelValid;
    const validList = QOL_UTILS.IsPanelListValid;
    const panels = new Map();
    const legacyLookup = { retryMs: 0 };
    const lists = new Map();
    const data = new Map();

    function findStep(owner, stepId, className) {
        // A failed native lookup must not look like an absent optional step.
        if (stepId) return owner.FindChild ? owner.FindChild(stepId) : null;
        if (!className || !owner.GetChildCount) return null;
        const count = owner.GetChildCount();
        for (let i = 0; i < count; i++) {
            const child = owner.GetChild(i);
            if (valid(child) && child.BHasClass && child.BHasClass(className)) return child;
        }
        return null;
    }

    function walkPath(searchRoot, ownerPath, id, owners) {
        let owner = searchRoot;
        for (let s = 0; s < ownerPath.length; s++) {
            const step = ownerPath[s];
            const stepId = typeof step === "string" ? step : step.id;
            if (stepId && owner.id === stepId) continue;
            const child = findStep(owner, stepId, step.className);
            if (!valid(child)) {
                if (step.optional) continue;
                return null;
            }
            if (owners) owners[s] = child;
            owner = child;
        }
        return owner.FindChild ? owner.FindChild(id) : null;
    }

    function pathIsCurrent(root, ownerPath, owners, panel, id) {
        let owner = root;
        for (let s = 0; s < ownerPath.length; s++) {
            const step = ownerPath[s];
            const stepId = typeof step === "string" ? step : step.id;
            if (stepId && owner.id === stepId) continue;
            const child = owners[s];
            if (!child) {
                // A previously absent optional wrapper may now own the branch.
                if (!step.optional || valid(findStep(owner, stepId, step.className))) return false;
                continue;
            }
            if (!valid(child) || child.GetParent() !== owner) return false;
            if (stepId ? child.id !== stepId : !child.BHasClass(step.className)) return false;
            owner = child;
        }
        return panel.id === id && panel.GetParent() === owner;
    }

    const cache = {
        getPanel(key) {
            const entry = panels.get(key);
            if (valid(entry?.panel)) return entry.panel;
            // Keep a pending miss until its retry deadline or explicit invalidation.
            if (entry?.panel) panels.delete(key);
            return null;
        },
        setPanel(key, panel) {
            if (valid(panel)) panels.set(key, { panel });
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
            for (const [key, { panel }] of panels) if (panel && !valid(panel)) { panels.delete(key); swept++; }
            for (const [key, list] of lists) if (!validList(list)) { lists.delete(key); swept++; }
            return swept;
        },
        clear() {
            panels.clear();
            lists.clear();
            data.clear();
        },
        resolve(parent, key, id, options = legacyLookup, force = false) {
            let entry = panels.get(key);
            if (!entry || entry.id !== id || entry.options !== options) {
                entry = cache.createIdResolver(id, options);
                panels.set(key, entry);
            }
            return entry.resolve(parent, force);
        },
        createIdResolver(id, options = {}) {
            const retryMs = options.retryMs === undefined ? 1000 : Math.max(0, Number(options.retryMs) || 0);
            const refreshMs = options.refreshMs === undefined ? Infinity : Math.max(0, Number(options.refreshMs) || 0);
            const ownerPath = Array.isArray(options.ownerPath) ? options.ownerPath : null;
            const owners = ownerPath && options.validateOwnerPath ? [] : null;
            let root = null;
            let panel = null;
            let nextSearchMs = 0;

            function reset() {
                root = null;
                panel = null;
                if (owners) owners.length = 0;
                nextSearchMs = 0;
            }

            function current() {
                if (!ownerPath) return panel.id === id && QOL.core.panel.isWithin(panel, root);
                return !owners || pathIsCurrent(root, ownerPath, owners, panel, id);
            }

            function resolve(searchRoot, force) {
                if (!valid(searchRoot)) { reset(); return null; }
                if (root !== searchRoot) { reset(); root = searchRoot; }
                const now = Date.now();
                if (!force && !panel && now < nextSearchMs) return null;
                try {
                    if (!force && now < nextSearchMs && valid(panel) && current()) return panel;
                    if (owners) owners.length = 0;
                    const found = ownerPath
                        ? walkPath(root, ownerPath, id, owners)
                        : root.FindChildTraverse?.(id);
                    panel = valid(found) ? found : null;
                } catch (_) {
                    panel = null;
                }
                if (!panel && owners) owners.length = 0;
                nextSearchMs = now + (panel ? refreshMs : retryMs);
                return panel;
            }

            return { resolve, reset, id, options, get panel() { return panel; } };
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
