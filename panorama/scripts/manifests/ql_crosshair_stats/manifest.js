// OWNS: Crosshair modifier mirror rows with cached native stat containers & value labels.
(() => {
    "use strict";
    const SOURCE_PANEL_ID = "hudActivePlayerStats";
    const BASE_X = 135, BASE_Y = 0, VALUE_BFS_LIMIT = 100, MISS_BACKOFF_MS = 1000;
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
    const ROW_ENTRIES = STAT_DEFS.map(def => ({ id: "QOLCrosshairStatRow_" + def.key }));
    const ENTITY_MAP = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">" };
    const ENTITY_RE = /&(?:nbsp|amp|lt|gt);/g;
    const TAG_RE = /<[^>]*>/g;
    const SPACE_RE = /\s+/g;

    function stripHtml(s) {
        if (!s) return "";
        if (s.indexOf("<") === -1 && s.indexOf("&") === -1) return s.replace(SPACE_RE, " ").trim();
        return s.replace(TAG_RE, "").replace(ENTITY_RE, m => ENTITY_MAP[m] || m).replace(SPACE_RE, " ").trim();
    }

    function readPanelText(panel) {
        if (!QOL.core.panel.isAlive(panel)) return "";
        try { return typeof panel.text === "string" ? panel.text : ""; } catch (_) { return ""; }
    }

    function readBfs(root) {
        let queue = [];
        try { if (root.Children) queue = (root.Children() || []).slice(); } catch (_) { return ""; }
        for (let i = 0; i < queue.length && i < VALUE_BFS_LIMIT; i++) {
            const node = queue[i];
            if (!node) continue;
            try { if (node.id === "casterList") continue; } catch (_) {}
            try {
                if (typeof node.text === "string" && node.text.length && node.text.charAt(0) !== "#") return node.text;
            } catch (_) {}
            try {
                if (node.Children) {
                    const kids = node.Children() || [];
                    for (let j = 0; j < kids.length; j++) queue.push(kids[j]);
                }
            } catch (_) {}
        }
        return "";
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
            let overlay = null, overlayParent = null, layoutSig = null;
            const rows = new Map();
            let sourcePanel = null, nextSourceMs = 0;
            let scopes = {}, containers = {}, valueRefs = {}, missNextMs = {};

            function resetSourceCache() {
                scopes = {}; containers = {}; valueRefs = {}; missNextMs = {};
            }

            function removeOverlay() {
                if (P.isAlive(overlay)) {
                    P.setClass(overlay, "qol-hidden", true);
                    QOL.utils.SetStyleIfChanged(overlay, "visibility", "collapse");
                }
                tree.clear();
                overlay = overlayParent = layoutSig = null;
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

            function resolveSource(core, now) {
                if (P.isAlive(sourcePanel)) return sourcePanel;
                if (now < nextSourceMs) return null;
                nextSourceMs = now + MISS_BACKOFF_MS;
                const found = P.findChild(core, SOURCE_PANEL_ID);
                if (found !== sourcePanel) { resetSourceCache(); sourcePanel = found; }
                return sourcePanel;
            }

            function resolveScope(source, scopeName) {
                let sc = scopes[scopeName];
                if (P.isAlive(sc)) return sc;
                sc = source;
                const path = SOURCE_PATHS[scopeName];
                for (let i = 0; i < path.length && sc; i++) sc = P.findChild(sc, path[i]);
                scopes[scopeName] = P.isAlive(sc) ? sc : null;
                return scopes[scopeName];
            }

            function resolveContainer(source, def, now) {
                const cached = containers[def.key];
                if (P.isAlive(cached)) return cached;
                if (now < (missNextMs[def.key] || 0)) return null;
                const scope = resolveScope(source, SOURCE_OWNER[def.key]);
                const found = P.findChild(scope, def.id);
                if (P.isAlive(found)) {
                    containers[def.key] = found;
                    valueRefs[def.key] = null;
                    return found;
                }
                missNextMs[def.key] = now + MISS_BACKOFF_MS;
                return null;
            }

            function readModifierValue(container, def) {
                let refs = valueRefs[def.key];
                const alive = refs && refs.container === container && P.isAlive(refs.core) &&
                    (def.deltaSelector ? P.isAlive(refs.delta) : P.isAlive(refs.num));
                if (!alive) {
                    const core = QOL.utils.FindFirstPanelByClass(container, "miniModifierCore");
                    refs = {
                        container,
                        core,
                        num: core && !def.deltaSelector ? QOL.utils.FindFirstPanelByClass(core, "statNumber") : null,
                        postfix: core && !def.deltaSelector ? QOL.utils.FindFirstPanelByClass(core, "statPostfix") : null,
                        delta: core && def.deltaSelector ? QOL.utils.FindFirstPanelByClass(core, "statNumberDelta") : null
                    };
                    valueRefs[def.key] = refs;
                }
                if (!P.isAlive(refs.core)) return readBfs(container);
                if (def.deltaSelector) {
                    if (!container.BHasClass("has_delta")) return "";
                    return formatDelta(def, stripHtml(readPanelText(refs.delta)));
                }
                const num = stripHtml(readPanelText(refs.num));
                const post = stripHtml(readPanelText(refs.postfix));
                return num || post ? num + post : readBfs(refs.core);
            }

            function ensureOverlay(parent, content) {
                if (!P.isAlive(parent)) { removeOverlay(); return false; }
                if (overlayParent !== parent || (overlay && !P.isAlive(overlay))) {
                    removeOverlay();
                    overlayParent = parent;
                }
                if (!P.isAlive(overlay)) {
                    overlay = tree.child(parent, "Panel", "QOLCrosshairStatsOverlay");
                    layoutSig = null;
                    rows.clear();
                }
                if (!P.isAlive(overlay)) return false;
                if (rows.size < STAT_DEFS.length) {
                    const panels = tree.children(overlay, "Panel", ROW_ENTRIES);
                    for (let i = 0; i < STAT_DEFS.length; i++) {
                        const def = STAT_DEFS[i], row = panels[i];
                        if (!P.isAlive(row)) return false;
                        P.setClass(row, "QOLCrosshairStatRow", true);
                        rows.set(def.key, { row, icon: null, value: null });
                    }
                }
                for (let i = 0; i < STAT_DEFS.length; i++) {
                    const def = STAT_DEFS[i];
                    if (!content.has(def.key)) continue;
                    const entry = rows.get(def.key);
                    if (!entry || !P.isAlive(entry.row)) return false;
                    if (!P.isAlive(entry.icon) || !P.isAlive(entry.value)) {
                        const id = ROW_ENTRIES[i].id;
                        entry.icon = tree.child(entry.row, "Panel", id + "_icon");
                        entry.value = tree.child(entry.row, "Label", id + "_value");
                        if (!P.isAlive(entry.icon) || !P.isAlive(entry.value)) return false;
                        P.setClass(entry.icon, "QOLCrosshairStatIcon", true);
                        P.setClass(entry.icon, "statIcon", true);
                        P.setClass(entry.icon, "PropertiesIcon", true);
                        P.setClass(entry.icon, def.icon, true);
                        P.setClass(entry.value, "QOLCrosshairStatValue", true);
                    }
                }
                return true;
            }

            function hideOverlay(hidden) {
                if (!P.isAlive(overlay)) return;
                P.setClass(overlay, "qol-hidden", hidden);
                QOL.utils.SetStyleIfChanged(overlay, "visibility", hidden ? "collapse" : "visible");
            }

            function syncLoop(runningWanted) {
                if (runningWanted) {
                    // rate-exempt: 10Hz preserves responsive live crosshair modifiers.
                    if (!loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.1, "ql_crosshair_stats");
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update() {
                if (!active || !model) { syncLoop(false); return; }
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) {
                    removeOverlay(); resetSourceCache(); sourcePanel = null; nextSourceMs = 0;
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
                const hidden = QOL.presentation.shouldHide("activeStats", QOL.presentation.visibilityConfig(ctx), root);
                const gameplay = !hidden && !preview ? QOL.core.hud.findShownGameplayHud(root) : null;
                if (hidden || (!preview && !gameplay)) { hideOverlay(true); return; }

                const core = gameplay ? gameplay.GetParent() : P.findChildByClass(root, "HudCore");
                const now = QOL.utils.PerfNowMs();
                const source = resolveSource(core, now);
                const content = new Map();
                if (source) {
                    const defs = model.enabledDefs;
                    for (let i = 0; i < defs.length; i++) {
                        const def = defs[i];
                        const container = resolveContainer(source, def, now);
                        if (!container || !container.BHasClass("shouldShow")) continue;
                        const text = stripHtml(readModifierValue(container, def));
                        if (!text) continue;
                        const pol = classifyByGameClass(container) || classifyBySign(text);
                        const negative = pol < 0;
                        if (negative ? !model.showDebuffs : !model.showBuffs) continue;
                        content.set(def.key, { text, negative });
                    }
                }
                if (preview && !content.size) {
                    const key = model.enabledDefs[0]?.key || STAT_DEFS[0].key;
                    content.set(key, { text: "--", negative: false, neutral: true });
                }
                if (!content.size && !P.isAlive(overlay)) return;
                const parent = gameplay || P.findChild(core, "gameplay_hud");
                if (!ensureOverlay(parent, content)) { hideOverlay(true); return; }
                layoutSig = P.syncStyles(overlay, model.styles, layoutSig).sig;
                for (const [key, r] of rows) {
                    const entry = content.get(key);
                    P.setClass(r.row, "qol-hidden", !entry);
                    if (!entry) continue;
                    P.setClass(r.row, "isDebuff", entry.negative);
                    P.setClass(r.row, "isBuff", !entry.negative && !entry.neutral);
                    if (r.value.text !== entry.text) r.value.text = entry.text;
                }
                hideOverlay(content.size === 0);
            }

            function refreshSettings() {
                model = readModel();
                missNextMs = {}; nextSourceMs = 0;
                update();
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    model = readModel();
                    ctx.events.on("engine:game_state_changed", update);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    syncLoop(false);
                    removeOverlay(); resetSourceCache();
                    sourcePanel = model = rootOwner = null;
                    tree.dispose();
                }
            }, update);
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
