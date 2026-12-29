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

    // Only the native HUD spine is immutable during one settings or engine dispatch.
    // Never share feature-created children or player slots across callbacks.
    let reads = null;
    const withHudReads = (hud, work) => {
        if (!hud || reads?.hud === hud) return work();
        const previous = reads;
        reads = { hud, children: new Map() };
        try { return work(); }
        finally { reads = previous; }
    };

    const RATE_WRAPPER_BY_CHILD = {
        TopBar: "QOLRateSrc_top",
        DataFeed: "QOLRateSrc_low",
        StatsAndModsContainer: "QOLRateSrc_low",
        AbilitiesContainer: "QOLRateSrc_low",
        minimap_persp: "QOLRateSrc_map",
        ZiplineBoostIcon: "QOLRateSrc_map",
        hud_aura_modifiers: "QOLRateSrc_map"
    };

    function findChildOrWrapped(parent, id) {
        if (!parent.FindChild) return null;
        const direct = parent.FindChild(id);
        if (isPanelAlive(direct)) return direct;
        const wrapperId = RATE_WRAPPER_BY_CHILD[id];
        if (!wrapperId) return direct;
        const wrapper = parent.FindChild(wrapperId);
        return isPanelAlive(wrapper) && wrapper.FindChild ? wrapper.FindChild(id) : direct;
    }

    // Path resolvers must distinguish a missing optional step from a native read error.
    function lookupStep(parent, id, className) {
        if (id) {
            if (reads && (
                (parent === reads.core && (id === "gameplay_hud" || id === "TopBar" || id === "StatsAndModsContainer" || id === "AbilitiesContainer")) ||
                (id === "LowerLeft" && parent === reads.children.get("StatsAndModsContainer")) ||
                (id === "gold_and_ap_container" && parent === reads.children.get("LowerLeft"))
            )) {
                if (!reads.children.has(id)) reads.children.set(id, findChildOrWrapped(parent, id));
                return reads.children.get(id);
            }
            return findChildOrWrapped(parent, id);
        }
        if (!className || !parent.GetChildCount) return null;
        const shared = reads && parent === reads.hud && className === "HudCore";
        if (shared && reads.core !== undefined) return reads.core;
        let result = null;
        for (let i = 0, count = parent.GetChildCount(); i < count; i++) {
            const child = parent.GetChild(i);
            if (isPanelAlive(child) && child.BHasClass?.(className)) {
                result = child;
                break;
            }
        }
        if (shared) reads.core = result;
        return result;
    }

    const findChild = (parent, id) => {
        if (!isPanelAlive(parent) || !id) return null;
        try { return lookupStep(parent, id); } catch (_) { return null; }
    };

    const hasClassToken = (panel, token) => {
        if (!isPanelAlive(panel) || !token) return false;
        try { return typeof panel.BHasClass === "function" && panel.BHasClass(token); } catch (_) { return false; }
    };

    const findChildByClass = (parent, className) => {
        if (!isPanelAlive(parent) || typeof className !== "string" || !className) return null;
        try { return lookupStep(parent, null, className); } catch (_) { return null; }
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

    // A native family can span several owners (e.g. independent X and Y offsets).
    // Only reconcile on a changed request. The engine normalizes inline readbacks.
    const layers = new WeakMap();
    const familyOf = QOL_UTILS.StyleFamily;
    const baseKeys = {
        position: ["x", "y", "z"], align: ["horizontalAlign", "verticalAlign"],
        margin: ["marginTop", "marginRight", "marginBottom", "marginLeft"],
        padding: ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]
    };

    function inlineBase(name, value) {
        if (!value) return {};
        if (name === "uiScale" || (name === "backgroundColor" && /^#[\da-f]{8}$/i.test(value))) return { [name]: value };
        const keys = baseKeys[name];
        const parts = value.trim().split(/\s+/);
        if (!keys || parts.length !== keys.length) return null;
        const result = {};
        parts.forEach((v, i) => {
            if (v !== "none" && v !== "unset") result[keys[i]] = v;
        });
        return result;
    }

    function updateFamily(panel, owner, name, patch) {
        let groups = layers.get(panel);
        let group = groups?.get(name);
        const style = panel.style;
        const current = style[name];
        if (group && group.applied !== current) {
            // A newer engine write owns the whole family, including on teardown.
            groups.delete(name);
            group = null;
        }
        if (!group) {
            if (!patch) return;
            const base = inlineBase(name, current);
            if (!base) {
                // Remember the request without overwriting an opaque native declaration.
                Object.assign(owner.styles, patch);
                return;
            }
            if (!groups) layers.set(panel, groups = new Map());
            group = { base, owners: new Map(), applied: current };
            groups.set(name, group);
        }
        const previous = group.owners.get(owner);
        if (!previous && !patch) return;
        const rebuild = previous && (!patch || Object.keys(previous).some(k => !(k in patch)));
        if (rebuild && !clearStyleProperty(panel, name)) throw new Error("Cannot clear " + name);
        // Keep failed partial writes reachable for a retry or immediate disable.
        if (patch) {
            Object.assign(owner.styles, patch);
            group.owners.set(owner, patch);
        } else group.owners.delete(owner);
        try {
            if (rebuild) Object.assign(style, group.base);
            for (const fields of group.owners.values()) Object.assign(style, fields);
        } finally {
            group.applied = style[name];
            if (!group.owners.size) groups.delete(name);
        }
    }

    function matches(previous, next, count, boolean) {
        let seen = 0;
        for (const key in next) {
            if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
            if (previous[key] !== (boolean ? Boolean(next[key]) : next[key])) return false;
            seen++;
        }
        return count === seen;
    }

    const createNativeStyleOwner = ({ resetValues = {}, releasePosition = true, preserveClasses = false, preserveStyles = [] } = {}) => {
        const records = new Map();
        const preserved = new Set(preserveStyles);
        const family = key => !releasePosition && (key === "x" || key === "y") ? null : familyOf(key);

        function syncStylesForOwner(panel, record, styles) {
            const changed = new Set();
            for (const prop of Object.keys(record.styles)) {
                if (Object.prototype.hasOwnProperty.call(styles, prop)) continue;
                const name = family(prop);
                if (name) {
                    changed.add(name);
                    continue;
                }
                const original = record.baselines.get(prop);
                if (original) panel.style[prop] = original;
                else {
                    if (prop in resetValues) panel.style[prop] = resetValues[prop];
                    if (releasePosition || (prop !== "x" && prop !== "y")) clearStyleProperty(panel, prop);
                }
                record.baselines.delete(prop);
                delete record.styles[prop];
            }
            const keys = Object.keys(styles);
            for (const prop of keys) {
                if (record.styleCount >= 0 && record.styles[prop] === styles[prop]) continue;
                const name = family(prop);
                if (name) {
                    changed.add(name);
                    continue;
                }
                if (preserved.has(prop) && !record.baselines.has(prop)) record.baselines.set(prop, panel.style[prop] ?? "");
                panel.style[prop] = styles[prop];
                record.styles[prop] = styles[prop];
            }
            for (const name of changed) {
                const patch = {};
                for (const key of keys) if (family(key) === name) patch[key] = styles[key];
                updateFamily(panel, record, name, Object.keys(patch).length ? patch : null);
                for (const key of Object.keys(record.styles)) {
                    if (family(key) === name && !(key in patch)) delete record.styles[key];
                }
            }
            record.styleCount = keys.length;
        }

        function apply(panel, styles = {}, classes = {}) {
            if (!isPanelAlive(panel)) { records.delete(panel); return false; }
            let record = records.get(panel);
            if (record && matches(record.styles, styles, record.styleCount, false) &&
                matches(record.classes, classes, record.classCount, true)) return true;

            const classKeys = Object.keys(classes);
            if (!record) {
                if (!classKeys.length && !Object.keys(styles).length) return true;
                record = { styles: {}, styleCount: 0, classes: {}, classCount: 0, baselines: new Map(), classBaselines: new Map() };
                records.set(panel, record);
            }
            try {
                syncStylesForOwner(panel, record, styles);
                for (const cls of Object.keys(record.classes)) {
                    if (Object.prototype.hasOwnProperty.call(classes, cls)) continue;
                    setClass(panel, cls, record.classBaselines.get(cls) || false);
                    record.classBaselines.delete(cls);
                    delete record.classes[cls];
                }
                for (const cls of classKeys) {
                    const value = Boolean(classes[cls]);
                    if (record.classes[cls] === value) continue;
                    if (preserveClasses && !record.classBaselines.has(cls)) record.classBaselines.set(cls, panel.BHasClass(cls));
                    setClass(panel, cls, record.classBaselines.get(cls) || value);
                    record.classes[cls] = value;
                }
                record.classCount = classKeys.length;
                if (!record.styleCount && !record.classCount) records.delete(panel);
                return true;
            } catch (error) {
                record.styleCount = -1;
                $.Msg("[QOLLock] Style update failed: " + error);
                return false;
            }
        }

        function release(panel) {
            apply(panel);
            records.delete(panel);
        }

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
        // Activated has one source payload in addition to its optional target.
        try { $.DispatchEvent("Activated", panel, "mouse"); return true; } catch (_) { return false; }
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
        withHudReads,
        lookupStep,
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
