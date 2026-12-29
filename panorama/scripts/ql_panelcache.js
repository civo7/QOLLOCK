// Named HUD lookups and feature-local lookups share the same resolver.
(() => {
    "use strict";

    const valid = QOL_UTILS.IsPanelValid;
    const panels = new Map();
    const legacyLookup = { retryMs: 0 };

    const findStep = QOL.core.panel.lookupStep;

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
        return findStep(owner, id);
    }

    function isOwnedBy(child, owner) {
        const parent = child.GetParent();
        if (parent === owner) return true;
        return valid(parent) && typeof parent.id === "string" &&
            parent.id.startsWith("QOLRateSrc_") && parent.GetParent() === owner;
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
            if (!valid(child) || !isOwnedBy(child, owner)) return false;
            if (stepId ? child.id !== stepId : !child.BHasClass(step.className)) return false;
            owner = child;
        }
        return panel.id === id && isOwnedBy(panel, owner);
    }

    const cache = {
        clear() {
            panels.clear();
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
                try {
                    if (!force && (nextSearchMs === Infinity || Date.now() < nextSearchMs)) {
                        if (!panel) return null;
                        if (valid(panel) && current()) return panel;
                    }
                    if (owners) owners.length = 0;
                    const found = ownerPath
                        ? walkPath(root, ownerPath, id, owners)
                        : root.FindChildTraverse?.(id);
                    panel = valid(found) ? found : null;
                } catch (_) {
                    panel = null;
                }
                if (!panel && owners) owners.length = 0;
                const delay = panel ? refreshMs : retryMs;
                nextSearchMs = delay === Infinity ? Infinity : Date.now() + delay;
                return panel;
            }

            return { resolve, reset, id, options, get panel() { return panel; } };
        }
    };

    QOL.panelCache = cache;
})();
