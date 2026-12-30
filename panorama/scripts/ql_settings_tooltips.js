// Floating settings tooltips and the metadata used by settings controls.
(() => {
    "use strict";

    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const isAlive = QOL_UTILS.IsPanelValid;
    const tree = P.createOwnedTree();
    const ID = "QOLSettingsRowFloatingTooltip";
    const THEME_CLASS = "QOLSettingsTooltipThemeActive";
    const TIER_GAIN_HIGH = "gain_high";
    const TIER_GAIN_MEDIUM = "gain_medium";
    const TIER_GAIN_LOW = "gain_low";
    const TIER_NONE = "none";
    const TIER_LOW = "low";
    const TIER_MEDIUM = "medium";
    const TIER_HIGH = "high";
    const TIER_ORDER = { gain_high: -3, gain_medium: -2, gain_low: -1, none: 0, low: 1, medium: 2, high: 3 };
    const TIER_LABELS = { gain_high: "High", gain_medium: "Medium", gain_low: "Low", none: "None", low: "Low", medium: "Medium", high: "High" };
    const TIER_CLASS_SUFFIX = { gain_high: "GainHigh", gain_medium: "GainMedium", gain_low: "GainLow", none: "None", low: "Low", medium: "Medium", high: "High" };
    const isGainTier = tier => tier === TIER_GAIN_LOW || tier === TIER_GAIN_MEDIUM || tier === TIER_GAIN_HIGH;
    const HUD_RATE_KEYS = ["HUD_RATE_TOP_BAR", "HUD_RATE_LOWER_HUD", "HUD_RATE_MINIMAP"];
    const rateOptionToGainTier = (val) => {
        const idx = Math.round(Number(val));
        if (idx === 1) return TIER_GAIN_HIGH;
        if (idx === 2) return TIER_GAIN_MEDIUM;
        if (idx === 3) return TIER_GAIN_LOW;
        return TIER_NONE;
    };

    const SHOW_DELAY = 80;
    const HIDE_DELAY = 60;
    const WARM_TIME = 250;
    const SCROLL_QUIET_TIME = 250;
    const TRACK_INTERVAL = 30;
    const GAP = 8;
    const SCROLL_PROPERTIES = ["scrolloffset_y", "actualscrolloffset_y", "scrolloffsetY", "ScrollOffsetY"];
    const MOTION_FIELDS = ["anchorY", "listY", "hostY", "thumbY"];

    let owner = null;
    let panel = null;
    let hover = null;
    let pending = null;
    let lastVisible = -Infinity;
    let suppressUntil = 0;

    const localize = (text, keepRaw = true) => {
        if (!text) return "";
        if (typeof LocalizeSettingsText === "function") return LocalizeSettingsText(text, keepRaw);
        if (typeof $.Localize === "function" && String(text).startsWith("#")) return $.Localize(text);
        return String(text);
    };

    const scrollOffset = node => {
        if (!isAlive(node)) return null;
        for (const key of SCROLL_PROPERTIES) {
            const value = Number(node[key]);
            if (Number.isFinite(value) && value !== 0) return value;
        }
        const offset = Number(node.GetScrollOffset?.()?.[1]);
        return Number.isFinite(offset) && offset !== 0 ? offset : null;
    };

    const offset = (node, root, axis) => {
        const read = axis === "x" ? globalThis.GetPanelXOffsetWithinAncestor : globalThis.GetPanelYOffsetWithinAncestor;
        return Number(read?.(node, root)) || 0;
    };

    const pointY = point => {
        const y = Array.isArray(point) ? point[1] : point?.y;
        return Number.isFinite(y) && Math.abs(y) < 100000 ? y : null;
    };

    function cursorY() {
        try { return pointY(globalThis.GameUI?.GetCursorPosition?.()); }
        catch (_) { return null; }
    }

    function visualY(anchor, context) {
        try {
            const position = pointY(anchor.GetPositionWithinAncestor?.(context));
            if (position !== null) return position;
        } catch (_) { /* This context may only expose window coordinates. */ }
        try {
            const top = pointY(anchor.GetPositionWithinWindow?.());
            const origin = pointY(context.GetPositionWithinWindow?.());
            if (top !== null && origin !== null) return top - origin;
        } catch (_) { /* Use layout offsets when native geometry is unavailable. */ }
        return null;
    }

    // Keep the native scrollbar lookup inside the current list. The thumb is
    // also a motion signal when Panorama does not expose a list scroll offset.
    function scrollSample(request, now) {
        const { anchor, list, contentHost, context } = request;
        if (list && now >= request.nextThumbCheck) {
            request.nextThumbCheck = now + SCROLL_QUIET_TIME;
            request.bar = list.FindChildTraverse("VerticalScrollBar");
            request.thumb = isAlive(request.bar) ? request.bar.FindChildTraverse("ScrollThumb") : null;
        }
        return {
            anchorY: visualY(anchor, context),
            listY: scrollOffset(list),
            hostY: scrollOffset(contentHost),
            thumbY: isAlive(request.thumb) ? Number(request.thumb.actualyoffset) || 0 : null
        };
    }

    function estimatedScroll(request, thumbY) {
        const { list, bar, thumb } = request;
        if (!(thumbY > 0) || !isAlive(bar) || !isAlive(thumb)) return 0;
        const height = list.actuallayoutheight;
        const track = bar.actuallayoutheight - thumb.actuallayoutheight;
        if (!(height > 0 && track > 0)) return 0;

        let contentHeight = height;
        for (const child of list.Children()) {
            if (child !== bar && child.id !== "HorizontalScrollBar") {
                contentHeight = Math.max(contentHeight, Number(child.actuallayoutheight) || 0);
            }
        }
        return Math.min(1, thumbY / track) * (contentHeight - height);
    }

    const scale = (context, axis, dimension) => {
        const nativeScale = context["actualuiscale_" + axis];
        if (nativeScale > 0 && Number.isFinite(nativeScale)) return nativeScale;
        const actual = context["actuallayout" + dimension];
        const desired = context["desiredlayout" + dimension];
        return actual > 0 && desired > 0 ? actual / desired : 1;
    };

    function anchorCenter(request) {
        const { anchor, list, context, sample, hoverY } = request;
        const height = Number(anchor.actuallayoutheight) || 40;
        const listY = list ? offset(list, context, "y") - (sample.hostY ?? 0) : 0;
        const listHeight = Number(list?.actuallayoutheight);
        let top = sample.anchorY;
        if (top === null) {
            top = offset(anchor, context, "y");
            if (list && hoverY !== null && sample.listY === null && sample.hostY === null) {
                top = hoverY - height / 2;
            } else if (list) {
                top -= (sample.hostY ?? 0) + (sample.listY ?? estimatedScroll(request, sample.thumbY));
            } else {
                top -= sample.hostY ?? 0;
            }
        }
        if (listHeight > 0 && (top + height <= listY || top >= listY + listHeight)) return null;
        if (listHeight > 0 && hoverY !== null && (hoverY < listY - 4 || hoverY > listY + listHeight + 4)) return null;
        if (request.recheckCursor && request.trigger === anchor && hoverY !== null &&
            (hoverY < top - 4 || hoverY > top + height + 4)) return null;
        return list && hoverY !== null ? hoverY : top + height / 2;
    }

    function position(request, centerY) {
        const { anchor, context, window } = request;
        const box = request.inWindow ? window : anchor;
        const boxX = offset(box, context, "x");
        const right = boxX + (Number(box.actuallayoutwidth) || (request.inWindow ? 720 : 580)) + GAP;
        const tipWidth = Number(panel.actuallayoutwidth) || 280;
        const tipHeight = Number(panel.actuallayoutheight) || 90;
        const maxX = (Number(context.actuallayoutwidth) || 1920) - tipWidth - GAP;
        let rightLimit = maxX;
        const friends = P.findChild(context, "RightSide");
        if (isAlive(friends) && friends.actuallayoutwidth > 0) {
            const friendsX = offset(friends, context, "x");
            if (friendsX > right - GAP) rightLimit = Math.min(rightLimit, friendsX - tipWidth - GAP);
        }
        const left = boxX - tipWidth - GAP;
        let x = right;
        if (right > rightLimit) x = left >= GAP ? left : request.inWindow ? boxX + 160 : right;
        x = Math.max(GAP, Math.min(maxX, x));

        const windowY = isAlive(window) ? offset(window, context, "y") : 0;
        const windowHeight = isAlive(window) ? Number(window.actuallayoutheight) || 720 : Infinity;
        const minY = Math.max(GAP, windowY + GAP);
        const maxY = Math.min(Number(context.actuallayoutheight) || 1080, windowY + windowHeight) - tipHeight - GAP;
        const y = Math.max(minY, Math.min(maxY, centerY - tipHeight / 2));
        const styleX = Math.round(x / scale(context, "x", "width")) + "px";
        const styleY = Math.round(y / scale(context, "y", "height")) + "px";
        if (request.x !== styleX) { panel.style.x = styleX; request.x = styleX; }
        if (request.y !== styleY) { panel.style.y = styleY; request.y = styleY; }
    }

    function node(parent, type, suffix, cls) {
        const child = tree.child(parent, type, ID + suffix);
        if (!isAlive(child)) return null;
        P.setClass(child, cls, true);
        return child.BHasClass(cls) ? child : null;
    }

    function paint(request) {
        const { bodyText, perfTier, createdBy, options } = request;
        panel = node(request.context, "Panel", "", "QOLCustomRowTooltip");
        if (!panel) return false;

        const body = node(panel, "Label", "Text", "QOLCustomRowTooltipText");
        if (!body) return false;
        body.text = localize(bodyText);

        const tier = normalizePerfTier(perfTier);
        const author = String(options?.voiceMeta?.author || "").trim();
        const actor = String(options?.voiceMeta?.voiceActor || "").trim();
        const creator = String(createdBy || "").trim();
        const voice = !!(author || actor);
        const rows = [
            ["Perf", "Perf", isGainTier(tier) ? "FPS Gain:" : "FPS Impact:", getPerfDisplayLabel(tier)],
            ["Creator", "Creator", "Created By:", creator],
            ["VoiceMetaAuthor", "VoiceMeta", "Author:", author],
            ["VoiceMetaActor", "VoiceMeta", "Voice Actor:", actor]
        ];
        for (const [id, group, caption, text] of rows) {
            const row = node(panel, "Panel", id + "Row", "QOLCustomRowTooltip" + group + "Row");
            if (!row) return false;
            const prefix = node(row, "Label", id + "Prefix", "QOLCustomRowTooltip" + group + "Prefix");
            const value = node(row, "Label", id + "Value", "QOLCustomRowTooltip" + id + "Value");
            if (!prefix || !value) return false;
            prefix.text = localize(caption);
            value.text = text;
        }
        panel.SetHasClass("NoBody", !body.text);
        panel.SetHasClass("NoPerf", !perfTier || perfTier === "hidden" || perfTier === "suppress");
        panel.SetHasClass("NoCreator", !creator || voice);
        panel.SetHasClass("NoVoiceMeta", !voice);
        panel.SetHasClass("NoVoiceMetaAuthor", !author);
        panel.SetHasClass("NoVoiceMetaActor", !actor);
        panel.SetHasClass("FooterSaveWarningTooltip", !!options?.footerSaveWarning);
        for (const key of Object.keys(TIER_ORDER)) {
            panel.SetHasClass("Perf" + TIER_CLASS_SUFFIX[key], tier === key);
        }
        return true;
    }

    function scope(anchor, context, window) {
        let list = null;
        let contentHost = null;
        let inWindow = false;
        let depth = 0;
        for (let node = anchor; isAlive(node) && depth++ < 64; node = node.GetParent()) {
            if (node === context) return { list, contentHost, inWindow };
            if (node.visible === false || node.BHasClass("Hidden")) return null;
            if (node.id === "SettingsWindow") {
                if (node !== window) return null;
                inWindow = true;
            }
            if (node.id === "SettingsList") list = node;
            if (node.id === "SettingsContentHost") contentHost = node;
        }
        return null;
    }

    const isVisible = () => isAlive(panel) && panel.BHasClass("Visible");
    const hidePanel = () => {
        if (isVisible()) {
            P.setClass(panel, "Visible", false);
            lastVisible = Date.now();
        }
    };

    function cancelPending() {
        const task = pending;
        pending = null;
        if (task) {
            try { $.CancelScheduled(task.handle); } catch (_) { /* Stale callbacks check identity. */ }
        }
    }

    function hideRowTooltip() {
        hover = null;
        cancelPending();
        hidePanel();
    }

    function retire() {
        hideRowTooltip();
        tree.clear();
        panel = null;
        owner = null;
        lastVisible = -Infinity;
        suppressUntil = 0;
    }

    const suppressForMs = ms => { suppressUntil = Date.now() + Math.max(0, Number(ms) || 0); };
    const isSuppressed = () => Date.now() < suppressUntil;
    const cancelHide = () => { if (hover) hover.leaveAt = null; };

    function schedule(request, delay) {
        const task = { handle: null };
        pending = task;
        task.handle = $.Schedule(delay / 1000, () => {
            if (pending !== task || hover !== request) return;
            pending = null;
            update(request);
        });
    }

    function update(request) {
        try {
            const { anchor, context, window } = request;
            if (context !== $.GetContextPanel() || window !== P.findChild(context, "SettingsWindow")) {
                retire();
                return;
            }
            const current = scope(anchor, context, window);
            if (!current || !isAlive(request.trigger) || request.trigger.visible === false ||
                anchor.GetParent() !== request.parent || current.list !== request.list ||
                current.contentHost !== request.contentHost || current.inWindow !== request.inWindow) {
                retire();
                return;
            }

            const now = Date.now();
            if (request.leaveAt !== null) {
                if (now >= request.leaveAt) hideRowTooltip();
                else schedule(request, request.leaveAt - now);
                return;
            }

            const sample = scrollSample(request, now);
            const previous = request.sample;
            if (previous && MOTION_FIELDS.some(key =>
                Math.abs((previous[key] ?? 0) - (sample[key] ?? 0)) >= 1)) {
                suppressForMs(SCROLL_QUIET_TIME);
                hidePanel();
                request.recheckCursor = !!request.list;
            }
            request.sample = sample;
            if (isSuppressed() || now < request.showAt) {
                schedule(request, Math.min(TRACK_INTERVAL, Math.max(request.showAt, suppressUntil) - now));
                return;
            }

            if (request.painted && !tree.sweep(false)) {
                retire();
                return;
            }
            if (request.recheckCursor && request.trigger === anchor) request.hoverY = cursorY();
            const centerY = anchorCenter(request);
            request.recheckCursor = false;
            if (centerY === null) {
                hideRowTooltip();
                return;
            }
            if (!request.painted) {
                if (!paint(request)) {
                    hideRowTooltip();
                    return;
                }
                request.painted = true;
            }
            position(request, centerY);
            if (!isVisible()) {
                panel.SetHasClass("Visible", true);
                if (!isVisible()) throw Error("tooltip visibility did not apply");
            }
            schedule(request, TRACK_INTERVAL);
        } catch (error) {
            retire();
            QOL_UTILS.WarnLog("settings", "tooltip failed: " + (error?.message || String(error)));
        }
    }

    function showRowTooltip(anchor, _perfText, bodyText, perfTier, createdBy, options) {
        const context = $.GetContextPanel();
        const window = P.findChild(context, "SettingsWindow");
        if (owner?.context !== context || owner?.window !== window) retire();
        const binding = scope(anchor, context, window);
        if (!binding) return;
        if (!hasMeaningfulContent(perfTier, bodyText, createdBy, options)) {
            hideRowTooltip();
            return;
        }

        cancelPending();
        owner = { context, window };
        const now = Date.now();
        const warm = options?.immediate || isVisible() || now - lastVisible < WARM_TIME;
        const trigger = options?.trigger ?? anchor;
        hover = {
            ...binding, context, window, anchor, parent: anchor.GetParent(), trigger,
            hoverY: binding.list && trigger === anchor ? cursorY() : null, bodyText, perfTier, createdBy, options,
            showAt: warm ? now : now + SHOW_DELAY, leaveAt: null, nextThumbCheck: now
        };
        update(hover);
    }

    function hideTooltipDeferred(trigger) {
        if (!hover || (trigger && trigger !== hover.trigger)) return;
        hover.leaveAt = Date.now() + HIDE_DELAY;
        cancelPending();
        update(hover);
    }

    const setThemeActive = (isActive) => {
        const ctx = $.GetContextPanel ? $.GetContextPanel() : null;
        let root = ctx;
        while (root && root.GetParent && isAlive(root.GetParent())) root = root.GetParent();
        if (root?.SetHasClass) {
            root.SetHasClass(THEME_CLASS, !!isActive);
            const tooltipManager = root.FindChildTraverse ? root.FindChildTraverse("TooltipManager") : null;
            if (tooltipManager?.SetHasClass) {
                tooltipManager.SetHasClass(THEME_CLASS, !!isActive);
            }
        }
    };

    const setSettingsTooltipPerfTierClass = (perfTier) => {
        const tier = normalizePerfTier(perfTier);
        const isNone = tier === TIER_NONE;
        const isLow = tier === TIER_LOW;
        const isMedium = tier === TIER_MEDIUM;
        const isHigh = tier === TIER_HIGH;
        const ctx = $.GetContextPanel ? $.GetContextPanel() : null;
        let root = ctx;
        while (root && root.GetParent && isAlive(root.GetParent())) root = root.GetParent();
        if (root?.SetHasClass) {
            root.SetHasClass("QOLSettingsTooltipPerfNone", isNone);
            root.SetHasClass("QOLSettingsTooltipPerfLow", isLow);
            root.SetHasClass("QOLSettingsTooltipPerfMedium", isMedium);
            root.SetHasClass("QOLSettingsTooltipPerfHigh", isHigh);
        }
        const tooltipManager = root?.FindChildTraverse ? root.FindChildTraverse("TooltipManager") : null;
        if (tooltipManager?.SetHasClass) {
            tooltipManager.SetHasClass("QOLSettingsTooltipPerfNone", isNone);
            tooltipManager.SetHasClass("QOLSettingsTooltipPerfLow", isLow);
            tooltipManager.SetHasClass("QOLSettingsTooltipPerfMedium", isMedium);
            tooltipManager.SetHasClass("QOLSettingsTooltipPerfHigh", isHigh);
        }
    };

    const showTextTooltip = (anchor, text, perfTier) => {
        if (!isAlive(anchor) || !text) return;
        setSettingsTooltipPerfTierClass(perfTier || TIER_NONE);
        $.DispatchEvent("UIShowTextTooltip", anchor, text);
    };

    const hideTextTooltip = () => {
        setSettingsTooltipPerfTierClass(TIER_NONE);
        $.DispatchEvent("UIHideTextTooltip");
    };

    const normalizePerfTier = (val) => {
        const key = String(val || "").toLowerCase();
        return TIER_ORDER.hasOwnProperty(key) ? key : TIER_NONE;
    };

    const maxPerfTier = (a, b) => {
        const na = normalizePerfTier(a);
        const nb = normalizePerfTier(b);
        if (na === TIER_NONE && isGainTier(nb)) return nb;
        if (nb === TIER_NONE && isGainTier(na)) return na;
        if (isGainTier(na) && isGainTier(nb)) return (TIER_ORDER[nb] < TIER_ORDER[na]) ? nb : na;
        return (TIER_ORDER[nb] > TIER_ORDER[na]) ? nb : na;
    };

    const getPerfDisplayLabel = (tier) => {
        const t = normalizePerfTier(tier);
        return localize(TIER_LABELS[t] || "None", true);
    };

    const buildPerfLineForTier = (tier) => {
        const t = normalizePerfTier(tier);
        const caption = isGainTier(t) ? "FPS Gain:" : "FPS Impact:";
        return `${caption} ${getPerfDisplayLabel(t)}`;
    };

    const getPerfWeightForTier = (tier) => Math.max(0, TIER_ORDER[normalizePerfTier(tier)] || 0);

    const isPerfConfigEnabled = (configKey) => {
        const key = String(configKey || "");
        const cfg = (typeof MOD_CONFIG !== "undefined") ? MOD_CONFIG : null;
        if (!key || !cfg || !cfg.hasOwnProperty(key)) return false;
        const value = cfg[key];
        if (value === null || value === undefined) return false;
        if (typeof value === "boolean") return value === true;
        if (typeof value === "number") return Number(value) > 0;
        if (typeof value === "string") {
            const normalized = String(value).trim().toLowerCase();
            if (!normalized) return false;
            if (normalized === "0" || normalized === "false" || normalized === "off" || normalized === "none") return false;
            return true;
        }
        return !!value;
    };

    const getSummedPerfTier = (configKeys) => {
        if (!Array.isArray(configKeys) || configKeys.length === 0) return TIER_NONE;
        let totalWeight = 0;
        let maxTier = TIER_NONE;
        const seen = {};
        const tiers = globalThis.SETTING_PERF_IMPACT_TIERS || {};
        for (const rawKey of configKeys) {
            const key = String(rawKey || "");
            if (!key || seen[key]) continue;
            seen[key] = true;
            if (!tiers.hasOwnProperty(key)) continue;
            if (!isPerfConfigEnabled(key)) continue;
            const tier = normalizePerfTier(tiers[key]);
            totalWeight += getPerfWeightForTier(tier);
            maxTier = maxPerfTier(maxTier, tier);
        }
        if (totalWeight <= 0) return TIER_NONE;
        let sumTier = TIER_LOW;
        if (totalWeight >= 4) sumTier = TIER_HIGH;
        else if (totalWeight >= 2) sumTier = TIER_MEDIUM;
        return maxPerfTier(maxTier, sumTier);
    };

    const getDynamicPerfTier = (key) => {
        const cfg = (typeof Q.getSettingsConfig === "function" ? Q.getSettingsConfig() : null) ||
            (typeof MOD_CONFIG !== "undefined" ? MOD_CONFIG : null);
        if (!cfg) return null;
        if (HUD_RATE_KEYS.includes(key)) {
            return rateOptionToGainTier(cfg[key]);
        }
        if (key === "ENABLE_HUD_RATE_LIMIT") {
            let score = 0;
            let best = TIER_NONE;
            for (const rk of HUD_RATE_KEYS) {
                const idx = Math.round(Number(cfg[rk]));
                if (idx === 1) score += 3;
                else if (idx === 2) score += 2;
                else if (idx === 3) score += 1;
                best = maxPerfTier(best, rateOptionToGainTier(idx));
            }
            if (score >= 6) return TIER_GAIN_HIGH;
            if (score >= 3) return TIER_GAIN_MEDIUM;
            if (score >= 1) return TIER_GAIN_LOW;
            return best;
        }
        return null;
    };

    const getEstimatedPerfTier = (configId, _type, options) => {
        let tier = TIER_NONE;
        const tiers = globalThis.SETTING_PERF_IMPACT_TIERS || {};
        const key = String(configId || "");
        const dynamicTier = key ? getDynamicPerfTier(key) : null;
        if (dynamicTier) tier = maxPerfTier(tier, dynamicTier);
        else if (key && tiers[key]) tier = maxPerfTier(tier, tiers[key]);
        if (Array.isArray(options)) {
            for (const opt of options) {
                if (!opt?.key) continue;
                const optDyn = getDynamicPerfTier(opt.key);
                if (optDyn) tier = maxPerfTier(tier, optDyn);
                else if (tiers[opt.key]) tier = maxPerfTier(tier, tiers[opt.key]);
            }
        }
        return tier;
    };

    const buildPerfImpactLine = (configId, type, options) => {
        const tier = getEstimatedPerfTier(configId, type, options);
        return { tier, line: buildPerfLineForTier(tier) };
    };

    const buildSectionPerfLine = (_titleRow, enableConfigId, enableType, enableOptions) => {
        let tier = TIER_NONE;
        if (enableConfigId) tier = getEstimatedPerfTier(enableConfigId, enableType || "toggle", enableOptions);
        return { tier, line: buildPerfLineForTier(tier) };
    };

    const hasMeaningfulContent = (perfTier, bodyText, createdBy, options) => {
        if (perfTier && perfTier !== "hidden" && perfTier !== "suppress") return true;
        if (String(bodyText || "").trim().length > 0) return true;
        if (String(createdBy || "").trim().length > 0) return true;
        if (options?.voiceMeta && (options.voiceMeta.author || options.voiceMeta.voiceActor)) return true;
        return false;
    };

    const getSettingCreatedBy = (configId, label) => {
        const byConfig = globalThis.SETTING_CREATED_BY_BY_CONFIG || {};
        if (configId && byConfig[configId]) return String(byConfig[configId]);
        const byLabel = globalThis.SETTING_CREATED_BY_BY_LABEL || {};
        if (label && byLabel[label]) return String(byLabel[label]);
        return "";
    };

    const getSectionCreatedBy = (title) => {
        const byTitle = globalThis.SECTION_CREATED_BY_BY_TITLE || {};
        return (title && byTitle[title]) ? String(byTitle[title]) : "";
    };

    const getSectionDescriptionOverride = (tabName, title, fallback) => {
        const overrides = globalThis.SECTION_DESCRIPTION_OVERRIDE_BY_TAB_TITLE || {};
        const key = `${tabName}|${title}`;
        return overrides[key] ? String(overrides[key]) : String(fallback || "");
    };

    const getSettingDescriptionOverride = (configId, label, fallback, categoryKey) => {
        const catRowOverrides = globalThis.SETTING_DESCRIPTION_OVERRIDE_BY_CATEGORY_ROW || {};
        if (categoryKey && label && catRowOverrides[`${categoryKey}|${label}`]) {
            return String(catRowOverrides[`${categoryKey}|${label}`]);
        }
        if (label === "Size") return "Scales the element.";
        if (label === "Opacity") return "Changes the element's transparency.";
        if (label === "Horizontal Offset") return "Moves the element horizontally.";
        if (label === "Vertical Offset") return "Moves the element vertically.";
        const configOverrides = globalThis.SETTING_DESCRIPTION_OVERRIDE_BY_CONFIG || {};
        if (configId && configOverrides[configId]) return String(configOverrides[configId]);
        return String(fallback || "");
    };

    const getCurrentCategoryKey = () => {
        const tab = String(globalThis.currentTab || "");
        const sec = String(globalThis.gCurrentSettingsSectionTitle || "");
        return (tab && sec) ? `${tab} / ${sec}` : tab;
    };

    const getCreatedByFromConfigKeys = (configKeys) => {
        if (!Array.isArray(configKeys) || configKeys.length === 0) return "";
        const seen = {};
        const names = [];
        const createdByByConfig = globalThis.SETTING_CREATED_BY_BY_CONFIG || {};
        for (const rawKey of configKeys) {
            const key = String(rawKey || "");
            if (!key || seen[key]) continue;
            seen[key] = true;
            if (!createdByByConfig.hasOwnProperty(key)) continue;
            const name = String(createdByByConfig[key] || "").trim();
            if (!name) continue;
            if (names.indexOf(name) === -1) names.push(name);
        }
        return names.join(", ");
    };

    const bindSectionPerfTooltip = (titleRow, titleName, fallbackDesc, tabName, enableConfigId, enableType, enableOptions) => {
        if (!isAlive(titleRow) || !titleRow.SetPanelEvent) return;
        const author = getSectionCreatedBy(titleName) || getSettingCreatedBy(enableConfigId, titleName);
        const desc = getSectionDescriptionOverride(tabName, titleName, fallbackDesc || "");
        titleRow.SetPanelEvent("onmouseover", () => {
            const info = buildSectionPerfLine(titleRow, enableConfigId, enableType, enableOptions);
            const tier = info.tier || TIER_NONE;
            const localizedDesc = localize(desc);
            if (!hasMeaningfulContent(tier, localizedDesc, author)) {
                hideRowTooltip();
                return;
            }
            showRowTooltip(titleRow, "", localizedDesc, tier, author);
        });
        titleRow.SetPanelEvent("onmouseout", () => {
            hideTooltipDeferred(titleRow);
        });
    };

    Q.tooltip = {
        showRowTooltip,
        hideRowTooltip,
        dispose() { retire(); tree.dispose(); },
        hideTooltipDeferred,
        cancelHide,
        isVisible,
        showTextTooltip,
        hideTextTooltip,
        setThemeActive,
        buildPerfImpactLine,
        buildSectionPerfLine,
        bindSectionPerfTooltip,
        hasMeaningfulContent,
        getSettingCreatedBy,
        getSectionCreatedBy,
        getSectionDescriptionOverride,
        getSettingDescriptionOverride,
        getCurrentCategoryKey,
        getEstimatedPerfTier,
        getSummedPerfTier,
        normalizePerfTier,
        maxPerfTier,
        buildPerfLineForTier,
        getPerfDisplayLabel,
        isPerfConfigEnabled,
        getCreatedByFromConfigKeys,
        getPerfWeightForTier,
        suppressForMs,
        isSuppressed,
        TIER_GAIN_HIGH,
        TIER_GAIN_MEDIUM,
        TIER_GAIN_LOW,
        TIER_NONE,
        TIER_LOW,
        TIER_MEDIUM,
        TIER_HIGH
    };
})();
