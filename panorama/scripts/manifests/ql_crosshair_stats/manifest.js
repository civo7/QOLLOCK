// OWNS: Crosshair modifier mirror rows with cached native stat containers & value labels.
(() => {
    "use strict";
    const SOURCE_PANEL_ID = "hudActivePlayerStats";
    const BASE_X = 135, BASE_Y = 0, REFRESH_MS = 2000, INNER_REFRESH_MS = 6000, MISS_BACKOFF_MS = 1000;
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
    const SOURCE_PATHS = {
        WeaponColumn: ["StatList", "WeaponColumn"],
        SpiritColumn: ["StatList", "SpiritColumn"],
        VitalityColumn: ["StatList", "VitalityColumn"],
        Weapon: ["HudStatBlock", "CoreStats", "Weapon"],
        Spirit: ["HudStatBlock", "CoreStats", "Spirit"]
    };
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

    function classifyByGameClass(container) {
        try {
            if (container.BHasClass("isNegative") || container.BHasClass("IsNegative")) return -1;
            if (container.BHasClass("isPositive") || container.BHasClass("IsPositive")) return 1;
        } catch (_) {}
        return 0;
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
            let overlay = null, layoutSig = null, overlayHidden = null;
            const rows = new Map();
            const content = new Map();
            let sourceRoot = null;
            let flatContainers = new Map();
            let flatSourcePanel = null;
            let nextVisCheckMs = 0, cachedHidden = false, lastShopOpen = false;
            const resolvedOwners = Object.create(null);

            function removeOverlay() {
                if (P.isAlive(overlay)) {
                    P.setClass(overlay, "qol-hidden", true);
                    QOL.utils.SetStyleIfChanged(overlay, "visibility", "collapse");
                }
                tree.clear();
                overlay = layoutSig = overlayHidden = lastRenderSig = null;
                rows.clear();
            }

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const num = key => QOL.settings.readNumber(key, cfg[key]);
                return {
                    enabled: Number(cfg.ENABLE_CROSSHAIR_STATS) === 1,
                    showBuffs: Number(cfg.CROSSHAIR_STATS_SHOW_BUFFS) === 1,
                    showDebuffs: Number(cfg.CROSSHAIR_STATS_SHOW_DEBUFFS) === 1,
                    enabledDefs: STAT_DEFS.filter(def => Number(cfg[def.cfg]) === 1),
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

            function stillOwned(panel, parent) {
                try { return P.isAlive(panel) && panel.GetParent() === parent; }
                catch (_) { return false; }
            }

            // A replaced owner drops its whole branch, including missing-label deadlines.
            function resolveChild(owner, name, now, find = P.findChild, refreshMs = INNER_REFRESH_MS) {
                if (!owner) return null;
                let ref = owner.children[name];
                if (ref && now < ref.checkAt) {
                    if (!ref.panel) return null;
                    if (stillOwned(ref.panel, owner.panel)) return ref;
                }
                // Periodic re-selection also follows a promoted sibling while both stay attached.
                const panel = find(owner.panel, name);
                if (!ref || ref.panel !== panel) {
                    ref = { panel, children: {} };
                    owner.children[name] = ref;
                }
                ref.checkAt = now + (panel ? refreshMs : MISS_BACKOFF_MS);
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

            let lastRenderSig = null;

            function renderOverlay(parent, content) {
                if (!P.isAlive(parent)) { removeOverlay(); return; }
                const current = tree.child(parent, "Panel", "QOLCrosshairStatsOverlay");
                if (current !== overlay) {
                    overlay = current;
                    layoutSig = null;
                    overlayHidden = null;
                    lastRenderSig = null;
                    rows.clear();
                }
                if (!overlay) return;
                const synced = P.syncStyles(overlay, model.styles, layoutSig);
                if (synced.changed) lastRenderSig = null;
                layoutSig = synced.sig;
                let renderSig = "";
                for (const [k, entry] of content) {
                    renderSig += k + ":" + entry.text + ":" + (entry.negative ? 1 : 0) + (entry.neutral ? 1 : 0) + "|";
                }
                if (renderSig === lastRenderSig && overlayHidden === false) return;
                lastRenderSig = renderSig;
                // Insert late or repaired rows before their next sibling in stat order.
                let nextRow = null, shown = false;
                for (let i = STAT_DEFS.length - 1; i >= 0; i--) {
                    const def = STAT_DEFS[i];
                    const entry = content.get(def.key);
                    if (!entry && !rows.has(def.key)) continue;
                    const r = ensureRow(def, nextRow);
                    if (!r) continue;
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
            }

            function hideOverlay(hidden) {
                if (!P.isAlive(overlay)) return;
                if (overlayHidden === hidden) return;
                overlayHidden = hidden;
                P.setClass(overlay, "qol-hidden", hidden);
                overlay.style.visibility = hidden ? "collapse" : "visible";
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
                    flatContainers.clear();
                    flatSourcePanel = null;
                    nextVisCheckMs = 0;
                    rootOwner = root;
                }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) {
                    removeOverlay(); syncLoop(false); return;
                }
                const preview = QOL.presentation.preview.selected(root, "activeStats");
                if (QOL.core.hud.isInHideout(root) && !preview) {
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
                const source = resolveChild(sourceRoot, SOURCE_PANEL_ID, now, P.findChild, REFRESH_MS);
                if (source?.panel !== flatSourcePanel) {
                    flatContainers.clear();
                    flatSourcePanel = source?.panel || null;
                }
                content.clear();
                if (source) {
                    // Resolve each shared column/core owner once per tick instead of repeating per stat.
                    resolvedOwners.WeaponColumn = resolvedOwners.SpiritColumn = resolvedOwners.VitalityColumn =
                        resolvedOwners.Weapon = resolvedOwners.Spirit = undefined;
                    const defs = model.enabledDefs;
                    for (let i = 0; i < defs.length; i++) {
                        const def = defs[i];
                        const ownerKey = SOURCE_OWNER[def.key];
                        let ownerRef = resolvedOwners[ownerKey];
                        if (ownerRef === undefined) {
                            let scope = source;
                            const path = SOURCE_PATHS[ownerKey];
                            for (let p = 0; p < path.length && scope; p++) scope = resolveChild(scope, path[p], now);
                            ownerRef = resolvedOwners[ownerKey] = scope;
                        }
                        if (!ownerRef) {
                            flatContainers.delete(def.key);
                            continue;
                        }
                        let entry = flatContainers.get(def.key);
                        let container;
                        if (entry && now < entry.checkAt && entry.parent === ownerRef.panel &&
                            stillOwned(entry.ref.panel, ownerRef.panel)) {
                            container = entry.ref;
                        } else {
                            container = resolveChild(ownerRef, def.id, now);
                            if (container) {
                                flatContainers.set(def.key, {
                                    ref: container,
                                    parent: ownerRef.panel,
                                    checkAt: now + INNER_REFRESH_MS
                                });
                            } else {
                                flatContainers.delete(def.key);
                            }
                        }
                        if (!container || !container.panel.BHasClass("shouldShow")) continue;
                        const text = readModifierValue(container, def, now);
                        if (!text) continue;
                        const pol = classifyByGameClass(container.panel) || classifyBySign(text);
                        const negative = pol < 0;
                        if (negative ? !model.showDebuffs : !model.showBuffs) continue;
                        content.set(def.key, { text, negative });
                    }
                }
                if (preview && !content.size) {
                    const key = model.enabledDefs[0]?.key || STAT_DEFS[0].key;
                    content.set(key, { text: "--", negative: false, neutral: true });
                }
                if (!content.size) {
                    if (P.isAlive(overlay)) hideOverlay(true);
                    return;
                }
                const parent = gameplay || P.findChild(core, "gameplay_hud");
                renderOverlay(parent, content);
            }

            function refreshSettings() {
                model = readModel();
                sourceRoot = null;
                flatContainers.clear();
                flatSourcePanel = null;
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
                    ctx.events.on("engine:game_state_changed", onVisibilityEvent);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", onVisibilityEvent);
                    syncLoop(false);
                    removeOverlay();
                    sourceRoot = model = rootOwner = flatSourcePanel = null;
                    flatContainers.clear();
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
