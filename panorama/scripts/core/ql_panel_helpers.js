// =============================================================================
// QOLLOCK — core/ql_panel_helpers.js
// =============================================================================
// OWNS: Safe Panorama panel utilities, zero-readback style ownership (pure JS
//       shadow state), and lightweight owned-tree management without Children()
//       allocations or background deletion timers.
// =============================================================================

(() => {
    "use strict";

    if (!QOL || !QOL.core || !QOL.ui) {
        if (typeof $ !== "undefined" && $.Msg) {
            $.Msg("[QOLLock] core/ql_panel_helpers: namespace not found — aborting.");
        }
        return;
    }

    const isPanelAlive = QOL_UTILS.IsPanelValid;
    const nativeStylePropertyName = QOL_UTILS.NativeStylePropertyName;

    const safeCreatePanel = (type, parent, id, properties) => {
        if (!isPanelAlive(parent) || typeof type !== "string" || !type) return null;
        try {
            return properties ? $.CreatePanel(type, parent, id || "", properties) : $.CreatePanel(type, parent, id || "");
        } catch (e) {
            $.Msg(`[QOLLock][WARN][PanelHelpers] CreatePanel('${type}') threw: ${e?.message || e}`);
            return null;
        }
    };

    const safeDeletePanel = (panel) => {
        if (!isPanelAlive(panel)) return;
        try { panel.DeleteAsync(0); } catch (_) {}
    };

    const findChild = (parent, id) => {
        if (!isPanelAlive(parent) || !id) return null;
        try { return parent.FindChild ? parent.FindChild(id) : null; } catch (_) { return null; }
    };

    const hasClassToken = (panel, token) => {
        if (!isPanelAlive(panel) || !token) return false;
        try { return typeof panel.BHasClass === "function" && panel.BHasClass(token); } catch (_) { return false; }
    };

    const findChildByClass = (parent, className) => {
        if (!isPanelAlive(parent) || typeof className !== "string" || !className) return null;
        try {
            const count = parent.GetChildCount();
            for (let i = 0; i < count; i++) {
                const child = parent.GetChild(i);
                if (hasClassToken(child, className)) return child;
            }
        } catch (_) {}
        return null;
    };

    const findTraverse = (root, id) => {
        if (!isPanelAlive(root) || !id) return null;
        try { return root.FindChildTraverse ? root.FindChildTraverse(id) : null; } catch (_) { return null; }
    };

    const isWithin = (panel, owner, maxDepth = 64) => {
        if (!isPanelAlive(owner)) return false;
        try {
            for (let depth = 0; depth < maxDepth && isPanelAlive(panel); depth++) {
                if (panel === owner) return true;
                panel = panel.GetParent?.();
            }
        } catch (_) {}
        return false;
    };

    const findHud = (preferredRoot) => {
        try {
            const context = preferredRoot || $.GetContextPanel();
            let panel = context;
            for (let depth = 0; depth < 64 && isPanelAlive(panel); depth++) {
                if (panel.id === "Hud" || panel.paneltype === "CitadelHud") return panel;
                const parent = panel.GetParent?.();
                if (panel.id === "CitadelHudRoot" || !isPanelAlive(parent)) {
                    const hud = findChild(panel, "Hud");
                    if (isPanelAlive(hud)) return hud;
                    return context.BHasClass?.("WindowRoot") ? context : panel;
                }
                panel = parent;
            }
        } catch (_) {}
        return null;
    };

    const findRoot = (panel) => {
        try {
            let curr = panel || $.GetContextPanel();
            if (!isPanelAlive(curr)) return null;
            while (curr.GetParent) {
                const parent = curr.GetParent();
                if (!isPanelAlive(parent)) break;
                curr = parent;
            }
            return curr;
        } catch (_) { return null; }
    };

    const setClass = (panel, className, active) => {
        if (!isPanelAlive(panel) || typeof className !== "string" || !className) return false;
        try {
            const next = Boolean(active);
            if (panel.BHasClass(className) === next) return false;
            panel.SetHasClass(className, next);
            return true;
        } catch (_) { return false; }
    };

    const setVisible = (panel, visible) => {
        if (!isPanelAlive(panel)) return;
        try { panel.visible = Boolean(visible); } catch (_) {}
    };

    const syncStyles = (panel, styles, lastSig) => {
        if (!isPanelAlive(panel) || typeof styles !== "object" || !styles) {
            return { changed: false, sig: lastSig || "" };
        }
        const keys = Object.keys(styles);
        const parts = new Array(keys.length);
        for (let i = 0; i < keys.length; i++) parts[i] = `${keys[i]}=${styles[keys[i]]}`;
        const sig = parts.join(";");
        if (sig === lastSig) return { changed: false, sig };
        let ok = true;
        for (let i = 0; i < keys.length; i++) {
            try { panel.style[keys[i]] = styles[keys[i]]; } catch (_) { ok = false; }
        }
        return { changed: true, sig: ok ? sig : null };
    };

    const clearStyleProperty = (panel, prop) => {
        if (!isPanelAlive(panel) || typeof prop !== "string") return false;
        try {
            return panel.ClearPropertyFromCode(nativeStylePropertyName(prop)) !== false;
        } catch (_) { return false; }
    };

    // Pure JS shadow-state style owner: zero C++ style/class readback on settled ticks.
    const createNativeStyleOwner = ({ resetValues = {}, releasePosition = true, preserveClasses = false, preserveStyles = [] } = {}) => {
        const records = new Map();
        const resets = { ...resetValues };
        const preserved = new Set(preserveStyles.map(nativeStylePropertyName));

        const clearProp = (panel, record, prop) => {
            try {
                const canonical = nativeStylePropertyName(prop);
                if (preserved.has(canonical) && record.baselines.has(prop)) {
                    const orig = record.baselines.get(prop);
                    if (orig) { panel.style[prop] = orig; return; }
                }
                if (Object.prototype.hasOwnProperty.call(resets, prop)) {
                    panel.style[prop] = resets[prop];
                }
                clearStyleProperty(panel, prop);
                if (prop === "position") {
                    clearStyleProperty(panel, "x");
                    clearStyleProperty(panel, "y");
                } else if (releasePosition && (prop === "x" || prop === "y") &&
                    !Object.prototype.hasOwnProperty.call(record.styles, "x") &&
                    !Object.prototype.hasOwnProperty.call(record.styles, "y") &&
                    !Object.prototype.hasOwnProperty.call(record.styles, "position")) {
                    clearStyleProperty(panel, "position");
                }
            } catch (_) {}
        };

        const release = (panel) => {
            const record = records.get(panel);
            if (!record) return true;
            records.delete(panel);
            if (!isPanelAlive(panel)) return true;
            const prevStyles = record.styles;
            record.styles = {};
            for (const prop in prevStyles) {
                if (Object.prototype.hasOwnProperty.call(prevStyles, prop)) clearProp(panel, record, prop);
            }
            for (const cls in record.classes) {
                if (!Object.prototype.hasOwnProperty.call(record.classes, cls)) continue;
                const base = preserveClasses ? Boolean(record.classBaselines.get(cls)) : false;
                setClass(panel, cls, base);
            }
            return true;
        };

        const apply = (panel, styles = {}, classes = {}) => {
            if (!isPanelAlive(panel)) { records.delete(panel); return false; }
            let record = records.get(panel);

            // Fast path: pure JS comparison — ZERO C++ style or class readbacks!
            if (record) {
                let same = true;
                let sCount = 0;
                for (const prop in styles) {
                    if (!Object.prototype.hasOwnProperty.call(styles, prop)) continue;
                    if (!Object.prototype.hasOwnProperty.call(record.styles, prop) || record.styles[prop] !== styles[prop]) {
                        same = false; break;
                    }
                    sCount++;
                }
                if (same && sCount === record.styleCount) {
                    let cCount = 0;
                    for (const cls in classes) {
                        if (!Object.prototype.hasOwnProperty.call(classes, cls)) continue;
                        const val = Boolean(classes[cls]);
                        if (!Object.prototype.hasOwnProperty.call(record.classes, cls) || record.classes[cls] !== val) {
                            same = false; break;
                        }
                        cCount++;
                    }
                    if (same && cCount === record.classCount) return true;
                }
            }

            const styleKeys = Object.keys(styles);
            const classKeys = Object.keys(classes);
            if (!record && styleKeys.length === 0 && classKeys.length === 0) return true;
            if (!record) {
                record = { styles: {}, styleCount: 0, classes: {}, classCount: 0, baselines: new Map(), classBaselines: new Map() };
                records.set(panel, record);
            }

            // Clear dropped style properties
            for (const prop in record.styles) {
                if (Object.prototype.hasOwnProperty.call(record.styles, prop) &&
                    !Object.prototype.hasOwnProperty.call(styles, prop)) {
                    delete record.styles[prop];
                    clearProp(panel, record, prop);
                }
            }

            // Write changed style properties
            for (let i = 0; i < styleKeys.length; i++) {
                const prop = styleKeys[i];
                const nextVal = styles[prop];
                if (record.styles[prop] === nextVal) continue;
                const canonical = nativeStylePropertyName(prop);
                if (preserved.has(canonical) && !record.baselines.has(prop)) {
                    try {
                        const cur = panel.style[prop];
                        record.baselines.set(prop, cur === null || cur === undefined ? "" : String(cur));
                    } catch (_) { record.baselines.set(prop, ""); }
                }
                try {
                    panel.style[prop] = nextVal;
                    record.styles[prop] = nextVal;
                } catch (_) {}
            }
            record.styleCount = styleKeys.length;

            // Clear dropped classes
            for (const cls in record.classes) {
                if (Object.prototype.hasOwnProperty.call(record.classes, cls) &&
                    !Object.prototype.hasOwnProperty.call(classes, cls)) {
                    const base = preserveClasses ? Boolean(record.classBaselines.get(cls)) : false;
                    setClass(panel, cls, base);
                    delete record.classes[cls];
                }
            }

            // Apply changed classes
            for (let i = 0; i < classKeys.length; i++) {
                const cls = classKeys[i];
                const nextVal = Boolean(classes[cls]);
                if (preserveClasses && !record.classBaselines.has(cls)) {
                    try { record.classBaselines.set(cls, panel.BHasClass(cls)); } catch (_) { record.classBaselines.set(cls, false); }
                }
                if (record.classes[cls] === nextVal) continue;
                const effective = preserveClasses ? (record.classBaselines.get(cls) || nextVal) : nextVal;
                setClass(panel, cls, effective);
                record.classes[cls] = nextVal;
            }
            record.classCount = classKeys.length;

            if (record.styleCount === 0 && record.classCount === 0) records.delete(panel);
            return true;
        };

        const retain = (panels) => {
            if (!records.size) return true;
            const keep = new Set(panels);
            for (const panel of [...records.keys()]) {
                if (!keep.has(panel)) release(panel);
            }
            return true;
        };

        const clear = () => {
            for (const panel of [...records.keys()]) release(panel);
            return true;
        };

        const baseline = (panel, prop) => records.get(panel)?.baselines.get(prop) || "";

        return { apply, retain, clear, baseline, verify: () => true, isReleased: () => records.size === 0 };
    };

    // Lightweight owned-tree manager: zero parent.Children() allocations, zero background retry timers.
    const createOwnedTree = () => {
        const nodes = new Map();

        const retire = (panel) => {
            if (!isPanelAlive(panel)) return;
            setVisible(panel, false);
            safeDeletePanel(panel);
        };

        const discard = (key) => {
            const record = nodes.get(key);
            if (!record) return;
            nodes.delete(key);
            for (const [childKey, child] of [...nodes]) {
                if (child.parent === record.panel) discard(childKey);
            }
            retire(record.panel);
        };

        const sweep = () => {
            const previousSize = nodes.size;
            for (const [key, record] of [...nodes]) {
                let ok = false;
                try {
                    ok = isPanelAlive(record.panel) && isPanelAlive(record.parent) && record.panel.GetParent() === record.parent;
                } catch (_) {}
                if (!ok) discard(key);
            }
            return nodes.size === previousSize;
        };

        const child = (parent, type, id, properties) => {
            if (!id || !isPanelAlive(parent)) return null;
            const prev = nodes.get(id);
            if (prev && prev.parent === parent && isPanelAlive(prev.panel)) {
                try { if (prev.panel.GetParent() === parent) return prev.panel; } catch (_) {}
            }
            if (prev) discard(id);
            const existing = findChild(parent, id);
            if (isPanelAlive(existing)) retire(existing);
            const creation = { hittest: "false", hittestchildren: "false", ...properties };
            const panel = safeCreatePanel(type, parent, id, creation);
            if (!isPanelAlive(panel)) return null;
            nodes.set(id, { panel, parent });
            for (const key of ["hittest", "hittestchildren"]) {
                if ((creation[key] === false || creation[key] === "false") && panel[key] !== false) {
                    try { panel[key] = false; } catch (_) {}
                }
            }
            return panel;
        };

        const create = (type, parent, id = "", properties) => {
            const panel = safeCreatePanel(type, parent, id, properties);
            if (isPanelAlive(panel)) nodes.set(panel, { panel, parent, handle: true });
            return panel;
        };

        const children = (parent, type, entries) => entries.map(({ id, properties }) => child(parent, type, id, properties));

        const clear = () => {
            const list = [...nodes.values()].reverse();
            nodes.clear();
            for (const record of list) retire(record.panel);
        };

        return { create, child, children, sweep, remove: discard, clear, dispose: clear, isReleased: () => nodes.size === 0 };
    };

    const activate = (panel) => {
        if (!isPanelAlive(panel)) return false;
        try { $.DispatchEvent("Activated", panel, "mouse"); return true; } catch (_) {}
        try { $.DispatchEvent("Activated", panel); return true; } catch (_) {}
        return false;
    };

    const isVisible = (panel) => {
        if (!isPanelAlive(panel)) return false;
        try {
            if (panel.visible === false || panel.visible === "false") return false;
            if (panel.BHasClass && (panel.BHasClass("hidden") || panel.BHasClass("Hidden") || panel.BHasClass("Collapsed"))) {
                return false;
            }
            return true;
        } catch (_) { return false; }
    };

    const readText = (panel) => {
        if (!isPanelAlive(panel)) return "";
        try {
            if (typeof panel.text === "string") return panel.text;
            if (panel.GetAttributeString) return panel.GetAttributeString("text", "") || "";
        } catch (_) {}
        return "";
    };

    const readTextDeep = (panel, maxDepth = 4) => {
        if (!isPanelAlive(panel)) return "";
        const direct = readText(panel);
        if (direct) return direct;
        if (maxDepth <= 0 || !panel.GetChildCount) return "";
        try {
            const count = panel.GetChildCount();
            for (let i = 0; i < count; i++) {
                const t = readTextDeep(panel.GetChild(i), maxDepth - 1);
                if (t) return t;
            }
        } catch (_) {}
        return "";
    };

    const readId = (panel) => {
        if (!panel) return "";
        try { return panel.id ? String(panel.id) : ""; } catch (_) { return ""; }
    };

    const QOL_WASH_COLOR_PALETTE = QOL_UTILS.QOL_WASH_COLOR_PALETTE;
    const normalizePaletteIndex = QOL_UTILS.NormalizePaletteColorIndex;
    const resolvePaletteColor = QOL_UTILS.ResolveWashColorFromPalette;

    const setWashColor = (panel, color) => {
        if (!isPanelAlive(panel)) return false;
        try {
            if (color) {
                panel.style.washColor = String(color);
            } else {
                panel.ClearPropertyFromCode("wash-color");
                panel.style.washColor = "";
            }
            return true;
        } catch (_) { return false; }
    };

    const setWashColorFromPalette = (panel, value) => setWashColor(panel, resolvePaletteColor(value));

    const panelApi = {
        isAlive: isPanelAlive,
        isPanelAlive,
        create: safeCreatePanel,
        createPanel: safeCreatePanel,
        delete: safeDeletePanel,
        deletePanel: safeDeletePanel,
        createOwnedTree,
        createNativeStyleOwner,
        findRoot,
        findHud,
        findChild,
        findChildByClass,
        findTraverse,
        setClass,
        setVisible,
        syncStyles,
        clearStyleProperty,
        activate,
        isVisible,
        isWithin,
        readText,
        readTextDeep,
        readId,
        hasClassToken,
        setWashColor,
        setWashColorFromPalette,
        normalizePaletteIndex,
        resolvePaletteColor,
        washColorPalette: QOL_WASH_COLOR_PALETTE
    };

    QOL.core.panel = panelApi;
    QOL.core.PanelHelpers = panelApi;
    QOL.ui.PanelHelpers = panelApi;

    QOL.activatePanelSafe = activate;
    QOL.isPanelVisibleMaybe = isVisible;
    QOL.readPanelTextMaybe = readText;
    QOL.readPanelTextDeepMaybe = readTextDeep;
    QOL.readPanelIdTextMaybe = readId;
    QOL.panelHasClassToken = hasClassToken;
    QOL.setWashColorSafe = setWashColor;
    QOL.resolveWashColorFromPalette = resolvePaletteColor;
    QOL.normalizePaletteColorIndex = normalizePaletteIndex;
    QOL.washColorPalette = QOL_WASH_COLOR_PALETTE;
})();
