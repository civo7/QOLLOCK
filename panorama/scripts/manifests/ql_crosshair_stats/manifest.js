(() => {
    "use strict";
    const SOURCE_PANEL_ID = "hudActivePlayerStats";
    const BASE_X = 135, BASE_Y = 0, MISS_BACKOFF_MS = 1000;
    const STAT_DEFS = [
        { id: "fireRateContainer",        key: "fireRate",        icon: "FireRate",              cfg: "CROSSHAIR_STATS_SHOW_FIRERATE", expectsPostfix: true },
        { id: "speedDisplayContainer",    key: "moveSpeed",       icon: "MoveSpeed",             cfg: "CROSSHAIR_STATS_SHOW_MOVESPEED", expectsPostfix: true },
        { id: "healingAmpContainer",      key: "healAmp",         icon: "HealingReduction",      cfg: "CROSSHAIR_STATS_SHOW_HEALAMP", expectsPostfix: true },
        { id: "bulletResistContainer",    key: "bulletResist",    icon: "ResistBullet",          cfg: "CROSSHAIR_STATS_SHOW_BULLETRESIST", expectsPostfix: true },
        { id: "techResistContainer",      key: "techResist",      icon: "ResistSpirit",          cfg: "CROSSHAIR_STATS_SHOW_TECHRESIST", expectsPostfix: true },
        { id: "bulletLifeStealContainer", key: "bulletLifesteal", icon: "HealthStealingBullets", cfg: "CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL", expectsPostfix: true },
        { id: "techLifeStealContainer",   key: "techLifesteal",   icon: "HealthStealingSpirit",  cfg: "CROSSHAIR_STATS_SHOW_TECHLIFESTEAL", expectsPostfix: true },
        { id: "weaponPowerContainer",     key: "weaponPower",     icon: "DamageWeapon",          cfg: "CROSSHAIR_STATS_SHOW_WEAPONPOWER", deltaSelector: true, deltaPostfix: "%" },
        { id: "spiritContainer",          key: "spirit",          icon: "Spirit",                cfg: "CROSSHAIR_STATS_SHOW_SPIRIT", deltaSelector: true, deltaPrefix: "+" },
        { id: "abilityRangeContainer",    key: "range",           icon: "Range",                 cfg: "CROSSHAIR_STATS_SHOW_RANGE", expectsPostfix: true },
        { id: "abilityDurationContainer", key: "duration",        icon: "Duration",              cfg: "CROSSHAIR_STATS_SHOW_DURATION", expectsPostfix: true },
        { id: "clipSizeContainer",        key: "clipSize",        icon: "AmmoClipSize",          cfg: "CROSSHAIR_STATS_SHOW_CLIPSIZE" },
        { id: "regenPerSecondContainer",  key: "regen",           icon: "HealthRegen",           cfg: "CROSSHAIR_STATS_SHOW_REGEN", expectsPostfix: true }
    ];
    const SOURCE_OWNER = {
        fireRate: "WeaponColumn", clipSize: "WeaponColumn", bulletLifesteal: "WeaponColumn",
        range: "SpiritColumn", duration: "SpiritColumn", techLifesteal: "SpiritColumn",
        moveSpeed: "VitalityColumn", healAmp: "VitalityColumn", bulletResist: "VitalityColumn",
        techResist: "VitalityColumn", regen: "VitalityColumn", weaponPower: "Weapon", spirit: "Spirit"
    };
    const ENTITY_MAP = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">" };
    const ENTITY_RE = /&(?:nbsp|amp|lt|gt);/g;
    const TAG_RE = /<[^>]*>/g;
    const SPACE_RE = /\s+/g;

    function stripHtml(s) {
        if (!s) return "";
        if (s.indexOf("<") === -1 && s.indexOf("&") === -1) return s.replace(SPACE_RE, " ").trim();
        return s.replace(TAG_RE, "").replace(ENTITY_RE, m => ENTITY_MAP[m] || m).replace(SPACE_RE, " ").trim();
    }

    function readLabel(binding) {
        if (!binding?.panel) return "";
        try {
            const text = binding.panel.text;
            if (typeof text !== "string") return "";
            if (binding.lastRaw === text) return binding.lastStripped;
            binding.lastRaw = text;
            binding.lastStripped = stripHtml(text);
            return binding.lastStripped;
        } catch (_) { return ""; }
    }

    function formatDelta(def, value) {
        if (!value) return "";
        const c = value.charAt(0);
        const prefix = def.deltaPrefix && c !== "+" && c !== "-" && c !== "−" ? def.deltaPrefix : "";
        return prefix + value + (def.deltaPostfix || "");
    }

    function classifyBySign(txt) {
        for (let i = 0; i < txt.length; i++) {
            const ch = txt.charAt(i);
            if (ch === "-" || ch === "−") return -1;
            if (ch === "+") return 1;
            if (ch >= "0" && ch <= "9") return 0;
        }
        return 0;
    }

    function isDebuff(container, text) {
        try {
            if (container.BHasClass("isNegative") || container.BHasClass("IsNegative")) return true;
            return classifyBySign(text) < 0 && !container.BHasClass("isPositive") && !container.BHasClass("IsPositive");
        } catch (_) { return classifyBySign(text) < 0; }
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_crosshair_stats",
        enableKey: "ENABLE_CROSSHAIR_STATS",
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_crosshair_stats"),
            { key: "ENABLE_CROSSHAIR_STATS", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_DEBUFFS", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_BUFFS", type: "toggle" },
            { key: "CROSSHAIR_STATS_SCALE", type: "slider" },
            { key: "CROSSHAIR_STATS_OPACITY", type: "slider" },
            { key: "CROSSHAIR_STATS_X_OFFSET", type: "slider" },
            { key: "CROSSHAIR_STATS_Y_OFFSET", type: "slider" },
            ...STAT_DEFS.map(def => ({ key: def.cfg, type: "toggle" }))
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const tree = P.createOwnedTree();
            let active = false, rootOwner = null, model = null, loop = null;
            let overlay = null, layoutSig = null, appliedStyles = null, overlayHidden = null;
            const rows = new Map();
            const content = new Map();
            let sourceRoot = null;
            let nextVisCheckMs = 0, cachedHidden = false, lastShopOpen = false;

            function removeOverlay() {
                if (P.isAlive(overlay)) {
                    P.setClass(overlay, "qol-hidden", true);
                    QOL.utils.SetStyleIfChanged(overlay, "visibility", "collapse");
                }
                tree.clear();
                overlay = layoutSig = appliedStyles = overlayHidden = lastRenderSig = null;
                rows.clear();
            }

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const num = key => QOL.settings.readNumber(key, cfg[key]);
                // Partition once per settings change. Cache paths, never live slot values.
                const columns = new Map(), stats = new Map();
                let firstKey;
                for (const def of STAT_DEFS) {
                    if (Number(cfg[def.cfg]) !== 1) continue;
                    firstKey ??= def.key;
                    const name = SOURCE_OWNER[def.key];
                    const group = def.deltaSelector ? stats : columns;
                    if (!group.has(name)) group.set(name, []);
                    group.get(name).push(def);
                }
                return {
                    enabled: Number(cfg.ENABLE_CROSSHAIR_STATS) === 1,
                    showBuffs: Number(cfg.CROSSHAIR_STATS_SHOW_BUFFS) === 1,
                    showDebuffs: Number(cfg.CROSSHAIR_STATS_SHOW_DEBUFFS) === 1,
                    columns, stats, firstKey,
                    styles: {
                        marginLeft: BASE_X + "px",
                        marginTop: BASE_Y + "px",
                        x: num("CROSSHAIR_STATS_X_OFFSET") + "px",
                        y: -num("CROSSHAIR_STATS_Y_OFFSET") + "px",
                        uiScale: num("CROSSHAIR_STATS_SCALE") + "%",
                        opacity: num("CROSSHAIR_STATS_OPACITY").toFixed(2)
                    }
                };
            }

            // Verified stable stat containers stay cached while valid until
            // game-state change, settings refresh, or HUD replacement.
            function resolveChild(owner, name, now, find = P.findChild) {
                if (!owner) return null;
                let ref = owner.children[name];
                if (ref) {
                    if (ref.panel) {
                        if (P.isAlive(ref.panel)) return ref;
                    } else if (now < ref.checkAt) {
                        return null;
                    }
                }
                const panel = find(owner.panel, name);
                if (!ref || ref.panel !== panel) {
                    ref = { panel, children: {} };
                    owner.children[name] = ref;
                }
                ref.checkAt = panel ? Infinity : now + MISS_BACKOFF_MS;
                return panel ? ref : null;
            }

            function readModifierValue(container, def, now) {
                if (def.deltaSelector && !container.panel.BHasClass("has_delta")) return "";
                const core = resolveChild(container, "miniModifierCore", now, P.findChildByClass);
                const name = def.deltaSelector ? "statNumberDelta" : "statNumber";
                const value = readLabel(resolveChild(core, name, now, P.findChildByClass));
                if (!value) return "";
                if (def.deltaSelector) return formatDelta(def, value);
                if (!def.expectsPostfix) return value;
                return value + readLabel(resolveChild(core, "statPostfix", now, P.findChildByClass));
            }

            function readGroup(root, groups, now) {
                if (!root) return;
                for (const [name, defs] of groups) {
                    const owner = resolveChild(root, name, now);
                    if (!owner) continue;
                    for (const def of defs) {
                        const container = resolveChild(owner, def.id, now);
                        if (!container?.panel.BHasClass("shouldShow")) continue;
                        const text = readModifierValue(container, def, now);
                        if (!text) continue;
                        const negative = isDebuff(container.panel, text);
                        if (negative ? model.showDebuffs : model.showBuffs) content.set(def.key, { text, negative });
                    }
                }
            }

            function stillOwned(panel, parent) {
                try { return P.isAlive(panel) && panel.GetParent() === parent; }
                catch (_) { return false; }
            }

            function ensureRow(def, nextRow) {
                const prev = rows.get(def.key);
                if (prev && stillOwned(prev.row, overlay) && stillOwned(prev.icon, prev.row) &&
                    stillOwned(prev.value, prev.row)) return prev;

                const id = "QOLCrosshairStatRow_" + def.key;
                const row = tree.child(overlay, "Panel", id);
                if (!row) { rows.delete(def.key); return null; }
                if (row !== prev?.row && nextRow) overlay.MoveChildBefore(row, nextRow);
                const icon = tree.child(row, "Panel", id + "_icon");
                const value = tree.child(row, "Label", id + "_value");
                if (!icon || !value) {
                    tree.remove(id);
                    rows.delete(def.key);
                    return null;
                }
                if (prev && icon !== prev.icon && value === prev.value) row.MoveChildBefore(icon, value);
                P.setClass(row, "QOLCrosshairStatRow", true);
                P.setClass(icon, "QOLCrosshairStatIcon", true);
                P.setClass(icon, "statIcon", true);
                P.setClass(icon, "PropertiesIcon", true);
                P.setClass(icon, def.icon, true);
                P.setClass(value, "QOLCrosshairStatValue", true);
                const entry = { row, icon, value, lastText: null, lastHidden: null, lastDebuff: null, lastBuff: null };
                rows.set(def.key, entry);
                return entry;
            }

            let lastRenderSig = null, nextOverlayCheck = 0;

            function renderOverlay(parent, content, now) {
                if (!P.isAlive(parent)) { removeOverlay(); return; }
                const current = tree.child(parent, "Panel", "QOLCrosshairStatsOverlay");
                if (current !== overlay) {
                    overlay = current;
                    layoutSig = appliedStyles = null;
                    overlayHidden = null;
                    lastRenderSig = null;
                    rows.clear();
                }
                if (!overlay) return;
                if (appliedStyles !== model.styles) {
                    const synced = P.syncStyles(overlay, model.styles, layoutSig);
                    if (synced.changed) lastRenderSig = null;
                    layoutSig = synced.sig;
                    if (layoutSig) appliedStyles = model.styles;
                }
                let renderSig = "";
                for (const [k, entry] of content) {
                    renderSig += k + ":" + entry.text + ":" + (entry.negative ? 1 : 0) + (entry.neutral ? 1 : 0) + "|";
                }
                if (renderSig === lastRenderSig && overlayHidden === false) {
                    if (now < nextOverlayCheck) return;
                    nextOverlayCheck = now + 500;
                    if (tree.sweep()) return;
                }
                nextOverlayCheck = now + 500;
                lastRenderSig = null;
                // Insert late or repaired rows before their next sibling in stat order.
                let nextRow = null, shown = false, complete = true;
                for (let i = STAT_DEFS.length - 1; i >= 0; i--) {
                    const def = STAT_DEFS[i];
                    const entry = content.get(def.key);
                    if (!entry && !rows.has(def.key)) continue;
                    const r = ensureRow(def, nextRow);
                    if (!r) { complete = false; continue; }
                    nextRow = r.row;
                    const isHidden = !entry;
                    if (r.lastHidden !== isHidden) {
                        P.setClass(r.row, "qol-hidden", isHidden);
                        r.lastHidden = isHidden;
                    }
                    if (!entry) continue;
                    shown = true;
                    const isDebuff = !!entry.negative;
                    const isBuff = !entry.negative && !entry.neutral;
                    if (r.lastDebuff !== isDebuff) {
                        P.setClass(r.row, "isDebuff", isDebuff);
                        r.lastDebuff = isDebuff;
                    }
                    if (r.lastBuff !== isBuff) {
                        P.setClass(r.row, "isBuff", isBuff);
                        r.lastBuff = isBuff;
                    }
                    if (r.lastText !== entry.text) {
                        r.value.text = entry.text;
                        r.lastText = entry.text;
                    }
                }
                hideOverlay(!shown);
                if (complete) lastRenderSig = renderSig;
            }

            function hideOverlay(hidden) {
                if (!P.isAlive(overlay)) return;
                if (overlayHidden === hidden) return;
                P.setClass(overlay, "qol-hidden", hidden);
                overlay.style.visibility = hidden ? "collapse" : "visible";
                overlayHidden = hidden;
            }

            const POLL_SEC = typeof __hostNowMs !== "undefined" ? 0.15 : 0.20;
            function syncLoop(runningWanted) {
                if (runningWanted) {
                    if (!loop) loop = QOL.core.Scheduler.createPollLoop(update, POLL_SEC, "ql_crosshair_stats");
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update() {
                if (!active || !model) { syncLoop(false); return; }
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) {
                    removeOverlay();
                    sourceRoot = null;
                    nextVisCheckMs = 0;
                    rootOwner = root;
                }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) {
                    removeOverlay(); syncLoop(false); return;
                }
                const preview = QOL.presentation.preview.selected(root, "activeStats");
                if (!preview && (!model.firstKey || (!model.showBuffs && !model.showDebuffs) ||
                    QOL.core.hud.isInHideout(root))) {
                    removeOverlay(); syncLoop(false); return;
                }
                syncLoop(true);
                const now = QOL.utils.PerfNowMs();
                const shopOpen = root.BHasClass("gShopOpen");
                if (shopOpen !== lastShopOpen) {
                    lastShopOpen = shopOpen;
                    nextVisCheckMs = 0;
                }
                if (now >= nextVisCheckMs) {
                    cachedHidden = QOL.presentation.shouldHide("activeStats", QOL.presentation.visibilityConfig(ctx), root);
                    nextVisCheckMs = now + 300;
                }
                const hidden = cachedHidden;
                const gameplay = !hidden && !preview ? QOL.core.hud.findShownGameplayHud(root) : null;
                if (hidden || (!preview && !gameplay)) { hideOverlay(true); return; }

                const core = gameplay ? gameplay.GetParent() : P.findChildByClass(root, "HudCore");
                if (sourceRoot?.panel !== core) sourceRoot = { panel: core, children: {} };
                const source = resolveChild(sourceRoot, SOURCE_PANEL_ID, now, P.findChild);
                content.clear();
                if (source) {
                    if (model.columns.size) readGroup(resolveChild(source, "StatList", now), model.columns, now);
                    if (model.stats.size) {
                        const block = resolveChild(source, "HudStatBlock", now);
                        readGroup(resolveChild(block, "CoreStats", now), model.stats, now);
                    }
                }
                if (preview && !content.size) {
                    const key = model.firstKey || STAT_DEFS[0].key;
                    content.set(key, { text: "--", negative: false, neutral: true });
                }
                if (!content.size) {
                    if (P.isAlive(overlay)) hideOverlay(true);
                    return;
                }
                const parent = gameplay || P.findChild(core, "gameplay_hud");
                renderOverlay(parent, content, now);
            }

            function refreshSettings() {
                model = readModel();
                sourceRoot = null;
                nextVisCheckMs = 0;
                update();
            }

            function onGameStateChanged() {
                sourceRoot = null;
                nextVisCheckMs = 0;
                update();
            }

            function onVisibilityEvent() {
                nextVisCheckMs = 0;
                update();
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    model = readModel();
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    ctx.events.on("presentation:preview_changed", onVisibilityEvent);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    ctx.events.off("presentation:preview_changed", onVisibilityEvent);
                    syncLoop(false);
                    removeOverlay();
                    sourceRoot = model = rootOwner = null;
                    nextVisCheckMs = 0;
                    tree.dispose();
                }
            }, onVisibilityEvent);
        },
        test() {
            const stats = QOL.core.panel.findTraverse($.GetContextPanel(), SOURCE_PANEL_ID);
            if (!stats) return null;
            const modifier = QOL.core.panel.findTraverse(stats, "fireRateContainer");
            return {
                passed: !!modifier,
                name: "Crosshair stats source exists",
                message: modifier ? "" : "fireRateContainer not found",
                assertions: [{ passed: true, name: "hudActivePlayerStats panel exists" }, { passed: !!modifier, name: "active modifier rows exist" }]
            };
        }
    });
})();
