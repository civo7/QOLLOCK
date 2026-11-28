// OWNS: Crosshair modifier mirror rows, layout and native-polarity filtering.
// DOES NOT OWN: hudActivePlayerStats or gameplay values and native feedback.
// Verified owners: active-player-stats XML plus the current Debugger capture.
(() => {
    "use strict";
    const SOURCE_PANEL_ID = "hudActivePlayerStats";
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
            { key: "CROSSHAIR_STATS_SHOW_FIRERATE", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_MOVESPEED", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_HEALAMP", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_BULLETRESIST", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_TECHRESIST", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_TECHLIFESTEAL", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_WEAPONPOWER", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_SPIRIT", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_RANGE", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_DURATION", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_CLIPSIZE", type: "toggle" },
            { key: "CROSSHAIR_STATS_SHOW_REGEN", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel;
            const _isAlive = P.isAlive;
            const _findChild = P.findChild;
            const BASE_X = 135, BASE_Y = 0, VALUE_BFS_LIMIT = 200;
            const DISCOVERY_RETRY_MS = 800;
            const OVERLAY_ORDER_CHECK_MS = 500;
            const STAT_DEFS = [
                { id: "fireRateContainer",        key: "fireRate",      icon: "FireRate",                cfg: "CROSSHAIR_STATS_SHOW_FIRERATE", expectsPostfix: true },
                { id: "speedDisplayContainer",    key: "moveSpeed",     icon: "MoveSpeed",               cfg: "CROSSHAIR_STATS_SHOW_MOVESPEED", expectsPostfix: true },
                { id: "healingAmpContainer",      key: "healAmp",       icon: "HealingReduction",        cfg: "CROSSHAIR_STATS_SHOW_HEALAMP", expectsPostfix: true },
                { id: "bulletResistContainer",    key: "bulletResist",  icon: "ResistBullet",            cfg: "CROSSHAIR_STATS_SHOW_BULLETRESIST", expectsPostfix: true },
                { id: "techResistContainer",      key: "techResist",    icon: "ResistSpirit",            cfg: "CROSSHAIR_STATS_SHOW_TECHRESIST", expectsPostfix: true },
                { id: "bulletLifeStealContainer", key: "bulletLifesteal", icon: "HealthStealingBullets", cfg: "CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL", expectsPostfix: true },
                { id: "techLifeStealContainer",   key: "techLifesteal", icon: "HealthStealingSpirit",    cfg: "CROSSHAIR_STATS_SHOW_TECHLIFESTEAL", expectsPostfix: true },
                { id: "weaponPowerContainer",     key: "weaponPower",   icon: "DamageWeapon",            cfg: "CROSSHAIR_STATS_SHOW_WEAPONPOWER", deltaSelector: true, deltaPostfix: "%" },
                { id: "spiritContainer",          key: "spirit",        icon: "Spirit",                  cfg: "CROSSHAIR_STATS_SHOW_SPIRIT", deltaSelector: true, deltaPrefix: "+" },
                { id: "abilityRangeContainer",    key: "range",         icon: "Range",                   cfg: "CROSSHAIR_STATS_SHOW_RANGE", expectsPostfix: true },
                { id: "abilityDurationContainer", key: "duration",      icon: "Duration",                cfg: "CROSSHAIR_STATS_SHOW_DURATION", expectsPostfix: true },
                { id: "clipSizeContainer",        key: "clipSize",      icon: "AmmoClipSize",            cfg: "CROSSHAIR_STATS_SHOW_CLIPSIZE" },
                { id: "regenPerSecondContainer",  key: "regen",         icon: "HealthRegen",             cfg: "CROSSHAIR_STATS_SHOW_REGEN", expectsPostfix: true }
            ];

            const SOURCE_PATHS = [
                ["StatList", "WeaponColumn"],
                ["StatList", "SpiritColumn"],
                ["StatList", "VitalityColumn"],
                ["HudStatBlock", "CoreStats", "Weapon"],
                ["HudStatBlock", "CoreStats", "Spirit"]
            ];
            const rowEntries = STAT_DEFS.map(def => ({ id: "QOLCrosshairStatRow_" + def.key }));
            const SOURCE_OWNER = {
                fireRate: "WeaponColumn", clipSize: "WeaponColumn", bulletLifesteal: "WeaponColumn",
                range: "SpiritColumn", duration: "SpiritColumn", techLifesteal: "SpiritColumn",
                moveSpeed: "VitalityColumn", healAmp: "VitalityColumn", bulletResist: "VitalityColumn",
                techResist: "VitalityColumn", regen: "VitalityColumn", weaponPower: "Weapon", spirit: "Spirit"
            };

            // Current hud.xml and the native Debugger capture place both owners
            // directly under HudCore. A miss stays local to this owner.
            const tree = P.createOwnedTree();
            let active = false, rootOwner = null, model = null, loop = null, overlay = null, overlayParent = null;
            const rows = new Map();
            let layoutSignature = null, nextOverlayOrderCheck = 0;
            let sourceScopes = {}, discoveryNextMs = {};
            let scopeParents = {}, scopeNextMs = {};
            const state = { sourcePanel: null, sourceContainers: {}, sourceValueRefs: {} };
            let nextSourceCheck = 0;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const number = key => QOL.settings.readNumber(key, cfg[key]);
                return {
                    enabled: Number(cfg.ENABLE_CROSSHAIR_STATS) === 1,
                    showBuffs: Number(cfg.CROSSHAIR_STATS_SHOW_BUFFS) === 1,
                    showDebuffs: Number(cfg.CROSSHAIR_STATS_SHOW_DEBUFFS) === 1,
                    rows: new Set(STAT_DEFS.filter(def => Number(cfg[def.cfg]) === 1).map(def => def.key)),
                    styles: {
                        marginLeft: BASE_X + "px",
                        marginTop: BASE_Y + "px",
                        x: number("CROSSHAIR_STATS_X_OFFSET") + "px",
                        y: -number("CROSSHAIR_STATS_Y_OFFSET") + "px",
                        uiScale: number("CROSSHAIR_STATS_SCALE") + "%",
                        opacity: number("CROSSHAIR_STATS_OPACITY").toFixed(2)
                    }
                };
            }

            function _resetDiscovery() {
                sourceScopes = {}; discoveryNextMs = {};
                scopeParents = {}; scopeNextMs = {};
                state.sourceContainers = {}; state.sourceValueRefs = {};
            }

            function _isDirectChild(panel, parent, id) {
                if (!_isAlive(panel) || !_isAlive(parent)) return false;
                try { return panel.GetParent() === parent && panel.id === id; } catch (_) { return false; }
            }

            function _belongsToSource(panel, source) {
                try {
                    for (let depth = 0; depth < 64 && _isAlive(panel); depth++) {
                        if (panel === source) return true;
                        panel = panel.GetParent();
                    }
                } catch (_) {}
                return false;
            }

            function readSource(core, now) {
                if (now < nextSourceCheck && _isDirectChild(state.sourcePanel, core, SOURCE_PANEL_ID)) return state.sourcePanel;
                const source = P.findChild(core, SOURCE_PANEL_ID);
                nextSourceCheck = now + DISCOVERY_RETRY_MS;
                if (source !== state.sourcePanel) {
                    _resetDiscovery();
                    state.sourcePanel = source;
                }
                return source;
            }
            function _refreshSourceOwners(st, source, nowMs) {
                const checked = {};
                let changed = false;
                for (const path of SOURCE_PATHS) {
                    let parent = source;
                    for (const id of path) {
                        if (!checked[id]) {
                            const previous = sourceScopes[id];
                            let panel = previous;
                            if (!_isDirectChild(panel, parent, id)) {
                                if (previous || scopeParents[id] !== parent) scopeNextMs[id] = 0;
                                panel = null;
                            }
                            // Recheck native first-match ordering at the discovery
                            // cadence while attached sources supply live values.
                            if (nowMs >= (scopeNextMs[id] || 0)) {
                                panel = _findChild(parent, id);
                                scopeNextMs[id] = nowMs + DISCOVERY_RETRY_MS;
                            }
                            if ((previous || null) !== (panel || null)) changed = true;
                            sourceScopes[id] = panel || null;
                            scopeParents[id] = parent;
                            checked[id] = true;
                        }
                        parent = sourceScopes[id];
                    }
                }
                if (changed) {
                    st.sourceContainers = {}; st.sourceValueRefs = {};
                    discoveryNextMs = {};
                }
            }
            function _getSourceContainer(st, def, nowMs) {
                const owner = sourceScopes[SOURCE_OWNER[def.key]];
                const previous = st.sourceContainers[def.key];
                if (nowMs < (discoveryNextMs[def.key] || 0)) {
                    if (!previous) return null;
                    if (_isDirectChild(previous, owner, def.id)) return previous;
                }
                discoveryNextMs[def.key] = nowMs + DISCOVERY_RETRY_MS;
                const current = _findChild(owner, def.id);
                st.sourceContainers[def.key] = current;
                if (current !== previous) st.sourceValueRefs[def.key] = null;
                return current;
            }

            const _HTML_ENTITY_MAP = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">" };
            const _ENTITY_REGEX = /&(?:nbsp|amp|lt|gt);/g;
            const _TAG_REGEX = /<[^>]*>/g;
            const _SPACE_REGEX = /\s+/g;

            function _stripHtml(s) {
                if (!s) return "";
                if (s.indexOf("<") === -1 && s.indexOf("&") === -1) return s.replace(_SPACE_REGEX, " ").trim();
                return s.replace(_TAG_REGEX, "")
                        .replace(_ENTITY_REGEX, match => _HTML_ENTITY_MAP[match] || match)
                        .replace(_SPACE_REGEX, " ")
                        .trim();
            }
            function _readBfs(root) {
                let queue = []; try { if (root.Children) queue = (root.Children() || []).slice(); } catch(e) { return ""; }
                let guard = 0;
                while (guard < queue.length && guard < VALUE_BFS_LIMIT) { let node = queue[guard]; guard++; if (!node) continue;
                    try { if (node.id === "casterList") continue; } catch(e) {}
                    try { if (typeof node.text === "string") { let t = node.text; if (t && t.length && t.charAt(0) !== "#") return t; } } catch(e) {}
                    try { if (node.Children) { let kids = node.Children() || []; for (let i = 0; i < kids.length; i++) queue.push(kids[i]); } } catch(e) {}
                }
                return "";
            }
            function _firstByClass(panel, className) {
                if (!_isAlive(panel) || !panel.FindChildrenWithClassTraverse) return null;
                try {
                    const first = QOL.utils.FindFirstPanelByClass(panel, className);
                    if (!first || _belongsToSource(first, panel)) return first;
                    let matches = panel.FindChildrenWithClassTraverse(className) || [];
                    return matches.find(match => _isAlive(match) && _belongsToSource(match, panel)) || null;
                } catch(e) { return null; }
            }
            function _readPanelText(panel) {
                if (!_isAlive(panel)) return "";
                try { return (typeof panel.text === "string") ? panel.text : ""; } catch(e) { return ""; }
            }
            function _getSourceValueRefs(st, container, def) {
                let refs = st.sourceValueRefs[def.key];
                let current = refs && refs.container === container && _isAlive(refs.core) && refs.core.BHasClass("miniModifierCore");
                if (current && def.deltaSelector) {
                    current = _isAlive(refs.statNumberDelta) && refs.statNumberDelta.BHasClass("statNumberDelta");
                } else if (current) {
                    current = _isAlive(refs.statNumber) && refs.statNumber.BHasClass("statNumber");
                    if (current && def.expectsPostfix) current = _isAlive(refs.statPostfix) && refs.statPostfix.BHasClass("statPostfix");
                    else if (current && refs.statPostfix) current = _isAlive(refs.statPostfix) && refs.statPostfix.BHasClass("statPostfix");
                }

                // Validate the common direct/nested value owners without walking
                // their full ancestry; other layouts use discovery below.
                if (current && Date.now() < refs.nextRefresh) {
                    const validParents = (refs.core.GetParent?.() === container) &&
                        (!refs.statNumber || refs.statNumber.GetParent?.() === refs.core || refs.statNumber.GetParent?.()?.GetParent?.() === refs.core) &&
                        (!refs.statPostfix || refs.statPostfix.GetParent?.() === refs.core || refs.statPostfix.GetParent?.()?.GetParent?.() === refs.core) &&
                        (!refs.statNumberDelta || refs.statNumberDelta.GetParent?.() === refs.core || refs.statNumberDelta.GetParent?.()?.GetParent?.() === refs.core);
                    if (validParents) return refs;
                }

                let core = _firstByClass(container, "miniModifierCore");
                refs = {
                    container: container,
                    nextRefresh: Date.now() + DISCOVERY_RETRY_MS,
                    core: core,
                    statNumber: core && !def.deltaSelector ? _firstByClass(core, "statNumber") : null,
                    statPostfix: core && !def.deltaSelector ? _firstByClass(core, "statPostfix") : null,
                    statNumberDelta: core && def.deltaSelector ? _firstByClass(core, "statNumberDelta") : null
                };
                st.sourceValueRefs[def.key] = refs;
                return refs;
            }
            function _formatDelta(def, value) {
                if (!value) return "";
                let first = value.charAt(0);
                let prefix = (def.deltaPrefix && first !== "+" && first !== "-" && first !== "−") ? def.deltaPrefix : "";
                return prefix + value + (def.deltaPostfix || "");
            }
            function _readModifierValue(st, container, def) {
                if (!_isAlive(container)) return "";
                let refs = _getSourceValueRefs(st, container, def);
                if (!refs.core) return _readBfs(container);
                if (def.deltaSelector) {
                    let hasDelta = false;
                    try { hasDelta = container.BHasClass("has_delta"); } catch(e) { hasDelta = false; }
                    if (!hasDelta) return "";
                    return _formatDelta(def, _stripHtml(_readPanelText(refs.statNumberDelta)));
                }
                let number = _stripHtml(_readPanelText(refs.statNumber));
                let postfix = _stripHtml(_readPanelText(refs.statPostfix));
                return number || postfix ? number + postfix : _readBfs(refs.core);
            }
            function _classifyBySign(txt) {
                if (!txt) return 0;
                for (let i = 0; i < txt.length; i++) { let ch = txt.charAt(i); if (ch === "-" || ch === "−") return -1; if (ch === "+") return 1; if (ch >= "0" && ch <= "9") return 0; }
                return 0;
            }
            function _classifyByGameClass(container) {
                try { if (container.BHasClass("isNegative") || container.BHasClass("IsNegative")) return -1; if (container.BHasClass("isPositive") || container.BHasClass("IsPositive")) return 1; } catch(e) {}
                return 0;
            }

            function removeOverlay() {
                hideOverlay();
                tree.clear();
                overlay = null; overlayParent = null; rows.clear(); layoutSignature = null;
                nextOverlayOrderCheck = 0;
            }

            function sweepOverlay() {
                const now = Date.now();
                const checkOrder = now >= nextOverlayOrderCheck;
                if (checkOrder) nextOverlayOrderCheck = now + OVERLAY_ORDER_CHECK_MS;
                const complete = tree.sweep(checkOrder);
                if (!complete) rows.clear();
                return complete;
            }

            function ensureOverlay(parent, content) {
                const completeTree = sweepOverlay();
                if (!_isAlive(parent)) { removeOverlay(); return false; }
                if (overlayParent !== parent) {
                    removeOverlay();
                    overlayParent = parent;
                }
                const previous = overlay;
                if (!completeTree || !_isAlive(overlay) || overlay.hittest !== false || overlay.hittestchildren !== false) {
                    overlay = tree.child(parent, "Panel", "QOLCrosshairStatsOverlay");
                }
                if (previous !== overlay) { rows.clear(); layoutSignature = null; }
                if (!_isAlive(overlay)) return false;
                let complete = true;
                const rowPanels = rows.size === STAT_DEFS.length ? null : tree.children(overlay, "Panel", rowEntries);
                for (let index = 0; index < STAT_DEFS.length; index++) {
                    const def = STAT_DEFS[index], id = rowEntries[index].id;
                    const cached = rows.get(def.key);
                    const row = rowPanels ? rowPanels[index] : cached.row;
                    if (!_isAlive(row)) { complete = false; continue; }
                    // Keep row order stable. Create the icon and label on first
                    // use, and retain them across later hide/show transitions.
                    if (!content.has(def.key)) {
                        if (cached?.row !== row) {
                            P.setClass(row, "QOLCrosshairStatRow", true);
                            rows.set(def.key, { row, icon: null, value: null });
                        }
                        continue;
                    }
                    P.setClass(row, "QOLCrosshairStatRow", true);
                    const icon = cached?.row === row && cached.icon?.hittest === false && cached.icon.hittestchildren === false
                        ? cached.icon : tree.child(row, "Panel", id + "_icon");
                    const value = cached?.row === row && cached.value?.hittest === false && cached.value.hittestchildren === false
                        ? cached.value : tree.child(row, "Label", id + "_value");
                    if (!_isAlive(icon) || !_isAlive(value)) { complete = false; continue; }
                    for (const name of ["QOLCrosshairStatIcon", "statIcon", "PropertiesIcon", def.icon]) P.setClass(icon, name, true);
                    P.setClass(value, "QOLCrosshairStatValue", true);
                    if (cached?.row !== row || cached.icon !== icon || cached.value !== value) rows.set(def.key, { row, icon, value });
                }
                // Retain partial construction for the next tick, but never show
                // an incomplete overlay or cache it as completely rendered.
                return complete;
            }

            function readContent(source, now) {
                if (source) _refreshSourceOwners(state, source, now);
                const content = new Map();
                for (const def of STAT_DEFS) {
                    if (!model.rows.has(def.key)) continue;
                    const container = source ? _getSourceContainer(state, def, now) : null;
                    if (!_isAlive(container) || !container.BHasClass("shouldShow")) continue;
                    const text = _stripHtml(_readModifierValue(state, container, def));
                    if (!text) continue;
                    const polarity = _classifyByGameClass(container) || _classifyBySign(text);
                    const negative = polarity < 0;
                    if (negative ? !model.showDebuffs : !model.showBuffs) continue;
                    content.set(def.key, { text, negative });
                }
                return content;
            }

            function render(content) {
                layoutSignature = P.syncStyles(overlay, model.styles, layoutSignature).sig;
                for (const [key, panels] of rows) {
                    const entry = content.get(key);
                    P.setClass(panels.row, "qol-hidden", !entry);
                    if (!entry) continue;
                    P.setClass(panels.row, "isDebuff", entry.negative);
                    P.setClass(panels.row, "isBuff", !entry.negative && !entry.neutral);
                    if (panels.value.text !== entry.text) panels.value.text = entry.text;
                }
                hideOverlay(content.size === 0);
            }

            function hideOverlay(hidden = true) {
                if (!_isAlive(overlay)) return;
                P.setClass(overlay, "qol-hidden", hidden);
                QOL.utils.SetStyleIfChanged(overlay, "visibility", hidden ? "collapse" : "visible");
            }

            function update() {
                if (!active || !model) return;
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) {
                    removeOverlay(); _resetDiscovery(); state.sourcePanel = null;
                    rootOwner = root;
                }
                if (!_isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { removeOverlay(); return; }
                if (!model.enabled) { removeOverlay(); return; }
                const preview = QOL.presentation.preview.selected(root, "activeStats");
                const hidden = QOL.presentation.shouldHide("activeStats", QOL.presentation.visibilityConfig(ctx), root);
                const gameplay = !hidden && !preview ? QOL.core.hud.findShownGameplayHud(root) : null;
                if (hidden || (!preview && !gameplay)) {
                    sweepOverlay();
                    hideOverlay();
                    return;
                }
                const core = gameplay ? gameplay.GetParent() : P.findChildByClass(root, "HudCore");
                const now = Date.now();
                const content = readContent(readSource(core, now), now);
                if (preview && !content.size) {
                    // Keep the real owned row tree editable when the hero has
                    // no active modifiers. No native value or filter is changed.
                    const key = model.rows.values().next().value || STAT_DEFS[0].key;
                    content.set(key, { text: "--", negative: false, neutral: true });
                }
                if (!content.size && !_isAlive(overlay)) return;
                const parent = gameplay || P.findChild(core, "gameplay_hud");
                if (!ensureOverlay(parent, content)) { hideOverlay(); return; }
                render(content);
            }

            function refreshSettings() {
                model = readModel();
                nextSourceCheck = 0;
                discoveryNextMs = {}; scopeNextMs = {};
                update();
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    model = readModel();
                    // rate-exempt: 10Hz preserves responsive live crosshair modifiers.
                    loop = QOL.core.Scheduler.createPollLoop(update, 0.1, "ql_crosshair_stats");
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (loop) { loop.stop(); loop = null; }
                    removeOverlay(); _resetDiscovery();
                    state.sourcePanel = null; model = null;
                    tree.dispose(); rootOwner = null;
                }
            }, update);
        },
        test() {
            const stats = QOL.core.panel.findTraverse($.GetContextPanel(), SOURCE_PANEL_ID);
            if (!stats) return null;
            const modifier = QOL.core.panel.findTraverse(stats, "fireRateContainer");
            return { passed: !!modifier, name: "Crosshair stats source exists",
                message: modifier ? "" : "fireRateContainer not found",
                assertions: [{ passed: true, name: "hudActivePlayerStats panel exists" }, { passed: !!modifier, name: "active modifier rows exist" }] };
        }
    });
})();
