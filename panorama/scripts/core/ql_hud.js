// Shared HUD panel cache, state queries, native layout tweaks and root CSS projection.
(() => {
    "use strict";

    const Q = globalThis.QOL || (typeof QOL !== "undefined" ? QOL : null);
    if (!Q?.core) {
        $.Msg("[QOLLock] core/ql_hud: QOL.core not found — aborting.");
        return;
    }

    const P = Q.core.panel || Q.ui.PanelHelpers || {};
    const { findHud, isAlive } = Q.core.panel;
    const hasClassInHierarchy = QOL_UTILS.HasClassInHierarchy;

    const PANEL_ID_GAMEPLAY_HUD = "gameplay_hud";
    const CORE_PATH = [{ className: "HudCore" }];
    const CORE_LOOKUP = { ownerPath: CORE_PATH, retryMs: 500 };
    const GUN_LOOKUP = { ownerPath: [...CORE_PATH, "gameplay_hud", "gameplay_hud_alive", "crosshair", "gun"], retryMs: 0 };
    const DIRECT_LOOKUP = { ownerPath: [] };
    const QUICKBUY_LOOKUP = { ownerPath: [{ id: "Hud", optional: true }, ...CORE_PATH, "StatsAndModsContainer", "LowerLeft"], retryMs: 1000 };
    const HEALTH_LOOKUP = { ownerPath: [{ id: "Hud", optional: true }, ...CORE_PATH, "gameplay_hud"], retryMs: 1000 };

    const STREET_BRAWL_CLASSES = ["gamemode_streetbrawl", "StreetBrawlInterstitial", "StreetBrawlBuyPhase", "GameMode_StreetBrawl", "gStreetBrawl"];
    // Never read panel.visible on hot ticks: panorama.dll synchronously runs ApplyStyles when dirty.
    const HIDDEN_HUD_CLASSES = ["InHideout", "ShowEscapeMenu", "HudTakeoverEnabled", "inPostGame", "GameStatePostGame", "HudHiddenPanel", "gShopOpen"];

    const EMPTY_ROSTERS = Object.freeze({ topBar: null, teamsPanel: null, teams: Object.freeze([]) });
    const EMPTY_MINIMAP = Object.freeze({
        host: null, persp: null, location: null, container: null,
        frame: null, nativeContainer: null, renderer: null, minimap: null
    });

    // Transient CSS fallbacks when a feature's presentation is unavailable in FeatureRegistry.
    const PRESENTATION_RELEASE = [
        ["ql_healthbar", { HEALTHBAR_TYPE: 0 }],
        ["ql_recent_purchases", { ENABLE_SHOP_RECENT_PURCHASES: 0, ENABLE_SHOP_ITEM_NOTIFICATIONS: 0, ENABLE_HERO_PURCHASE_POPUPS: 0 }],
        ["ql_rejuv_hud", { ENABLE_REJUV_HUD: 0, ENABLE_BUFF_HUD: 0 }],
        ["ql_minimap_timers", { ENABLE_MINIMAP_BUFF_TIMER: 0, ENABLE_MINIMAP_REJUV_TIMER: 0 }],
        ["ql_zipboost", { ENABLE_ZIP_BOOST: 0 }],
        ["ql_unsecured_souls_timer", { ENABLE_UNSECURED_SOUL_TIMER: 0 }],
        ["ql_compass", { ENABLE_COMPASS: 0, ENABLE_COMPASS_SPEED: 0, ENABLE_SIMPLIFY_COMPASS: 0 }],
        ["ql_ult_cooldowns", { ENABLE_ULT_COOLDOWNS: 0 }],
        ["ql_keyboard", { ENABLE_KEYBOARD_OVERLAY: 0, ENABLE_FULL_KEYBOARD_LAYOUT: 0 }],
        ["ql_urn_tracker", { ENABLE_URN_DIFF: 0 }],
        ["ql_better_unsecured_hud", { ENABLE_BETTER_UNSECURED: 0 }],
        ["ql_color_warnings", { ENABLE_COLORED_HEALTHBAR: 0, ENABLE_COLOR_WARNING_25: 0, ENABLE_COLOR_WARNING_65: 0, ENABLE_COLOR_WARNING_75: 0 }],
        ["ql_heroshop", { ENABLE_HERO_SCENE_PANEL: 0, ENABLE_SHOP_STATS: 1, ENABLE_SIMPLIFY_SHOP: 0, ENABLE_SIMPLIFY_ITEMS: 0, ENABLE_ENHANCED_QUICKBUY: 0, ENABLE_QUICKBUY_CLICK_TO_NOTIFY: 0, DISABLE_QUICK_BUY: 0 }],
        ["ql_target_shapes", { ENABLE_RED_DIAMOND: 0, ENABLE_IMPROVED_HINT: 0 }],
        ["ql_damage_report", { DISABLE_DAMAGE_REPORT: 0 }],
        ["ql_damage_numbers", { ENABLE_CLEAN_DAMAGE_INDICATORS: 0, ENABLE_HIDE_SMALL_NUMBERS: 0, ENABLE_HIDE_TROOPER_DAMAGE: 0, ENABLE_DAMAGE_FOUNTAIN: 0, ENABLE_CUMULATIVE_DMG: 1 }],
        ["ql_ability_icons", { ENABLE_CLEAN_STACKS: 0, ENABLE_HIDE_ABILITY_SUGGESTION: 0, ENABLE_HIDE_COSMETIC_ABILITY: 0, ENABLE_SIMPLIFY_ABILITY_ICONS: 0 }],
        ["ql_disabled_abilities", { ENABLE_BETTER_DISABLED_ABILITIES: 0 }],
        ["ql_cast_failed_hint", { ENABLE_HIDE_FAILED_HINT: 0 }],
        ["ql_nicknames", { ENABLE_NICKNAMES: 0 }],
        ["ql_minimap_runtime", { MINIMAL_MINIMAP: 0, ENABLE_MINIMAP_ELEVATION_MARKERS: 0 }],
        ["ql_ui_controls", { SUPPORT_16_10: 0, SUPPORT_4_3: 0, ENABLE_HUD_SHIFT: 0, ENABLE_CENTER_ESC: 0, ENABLE_CENTER_FRIENDS_LIST: 0, ENABLE_HIDE_TESTING_TOOLS: 0, ENABLE_HIDE_BEHAVIOR_SUMMARY: 0, ENABLE_LEGACY_COOLDOWNS: 0 }]
    ];

    const isHud = p => isAlive(p) && (p.id === "Hud" || p.paneltype === "CitadelHud");
    const isOn = (cfg, key) => Number(cfg?.[key]) === 1;
    const isOff = (cfg, key) => cfg?.[key] != null && cfg[key] !== "" && Number(cfg[key]) === 0;
    const parentOf = p => { try { return isAlive(p) ? p.GetParent() : null; } catch (_) { return null; } };
    const hasAny = (panel, classes) => {
        if (!isAlive(panel)) return false;
        for (let i = 0; i < classes.length; i++) if (panel.BHasClass(classes[i])) return true;
        return false;
    };

    // --- Panel lookups & caches ---------------------------------------------

    const findCore = hud => P.findChildByClass(hud, "HudCore");
    const findLowerLeft = core => P.findChild(P.findChild(core, "StatsAndModsContainer"), "LowerLeft");
    const findGold = core => P.findChild(findLowerLeft(core), "gold_and_ap_container");

    let gunSource = null;
    const getGunData = (hud, force = false) => {
        if (!gunSource) gunSource = Q.panelCache.createIdResolver("gun_data", GUN_LOOKUP);
        return gunSource.resolve(hud, force);
    };
    const getAbilitiesContainer = (hud, force = false) =>
        Q.panelCache.resolve(hud, "abilitiesContainer", "AbilitiesContainer", CORE_LOOKUP, force);

    function resolveCachedPanel(root, cacheKey, childId, force = false) {
        if (childId === "active_reload_progress_bar") {
            return P.findChild(P.findChild(getGunData(findHud(root), force), "reticle_status"), childId);
        }
        const underCore = childId === PANEL_ID_GAMEPLAY_HUD || childId === "AbilitiesContainer";
        return Q.panelCache.resolve(underCore ? findHud(root) : (root || findHud()),
            cacheKey, childId, underCore ? CORE_LOOKUP : DIRECT_LOOKUP, force);
    }

    // Shared TopBar + 1 Hz team roster snapshot.
    let rosterSources = null, rosterHud = null, rosterSnapshot = EMPTY_ROSTERS;
    let rosterRows = new WeakMap(), rosterCheckAt = 0, rosterDirty = false;

    function getTopBar(hud, force = false) {
        const top = Q.panelCache.resolve(hud, "hudTopBar", "TopBar", CORE_LOOKUP, force);
        if (hud === rosterHud && top !== rosterSnapshot.topBar) rosterCheckAt = 0;
        return top;
    }

    function getTopBarRosters(hud, force = false) {
        const owner = isHud(hud) ? hud : null;
        if (owner !== rosterHud) {
            rosterHud = owner;
            rosterRows = new WeakMap();
            rosterCheckAt = 0;
        }
        if (!owner) return (rosterSnapshot = EMPTY_ROSTERS);
        const now = Date.now();
        const refresh = force || rosterDirty;
        if (!refresh && now < rosterCheckAt) return rosterSnapshot;

        if (!rosterSources) {
            const mk = (id, ownerPath) => Q.panelCache.createIdResolver(id, { ownerPath, retryMs: 500 });
            rosterSources = {
                teams: mk("TeamsContainer", []),
                rosters: ["TeamFriendly", "TeamEnemy"].map(id => mk("PlayersContainer", [id, "PlayerContents"]))
            };
        }
        const topBar = getTopBar(owner, force);
        const teamsPanel = rosterSources.teams.resolve(topBar, refresh);
        const teams = [];
        for (const resolver of rosterSources.rosters) {
            const roster = resolver.resolve(teamsPanel, refresh);
            if (!roster) continue;
            const team = parentOf(parentOf(roster));
            const players = [];
            const count = roster.GetChildCount ? roster.GetChildCount() : 0;
            for (let i = 0; i < count; i++) {
                const player = roster.GetChild(i);
                if (!isAlive(player) || player.paneltype !== "CitadelHudTopBarPlayer") continue;
                let slot = rosterRows.get(player);
                if (!slot || slot.roster !== roster) {
                    slot = { roster, details: null, refs: null };
                    rosterRows.set(player, slot);
                }
                const details = (!refresh && isAlive(slot.details)) ? slot.details : P.findChild(player, "PlayerDetailsContainer");
                slot.details = details;
                if (!slot.refs || slot.refs.details !== details) slot.refs = { player, details };
                players.push(slot.refs);
            }
            teams.push({ team, roster, players });
        }
        const same = rosterSnapshot !== EMPTY_ROSTERS &&
            rosterSnapshot.topBar === topBar &&
            rosterSnapshot.teamsPanel === teamsPanel &&
            rosterSnapshot.teams.length === teams.length &&
            teams.every((t, i) => {
                const p = rosterSnapshot.teams[i];
                return p.team === t.team && p.roster === t.roster &&
                    p.players.length === t.players.length &&
                    t.players.every((row, j) => row === p.players[j]);
            });
        if (!same) rosterSnapshot = { topBar, teamsPanel, teams };
        rosterCheckAt = now + 1000;
        rosterDirty = false;
        return rosterSnapshot;
    }

    function readTopBarSouls(row) {
        const box = P.findChildByClass(P.findChild(row.details, "HeroContents"), "SoulsValueContainer");
        return P.readText(P.findChild(box, "SoulsValue"));
    }

    function createTopBarPlayerFeature(ctx, updateRow, releaseRow, gate) {
        const entries = new Map();
        let topBar = null, unsubscribe = null;
        function sync(next) {
            const bar = next?.teamsPanel ? next.topBar : null;
            if (topBar !== bar) {
                if (gate) P.setClass(topBar, gate, false);
                topBar = bar;
                if (gate) P.setClass(topBar, gate, true);
            }
            for (const { players } of next?.teams || []) {
                for (const row of players) {
                    const entry = entries.get(row.player);
                    if (entry?.row === row) entry.current = next;
                }
            }
            for (const [player, entry] of entries) {
                if (entry.current === next) continue;
                if (gate) P.setClass(player, gate, false);
                releaseRow?.(entry);
                entry.tree.clear();
                entries.delete(player);
            }
            for (const { players } of next?.teams || []) {
                for (const row of players) {
                    let entry = entries.get(row.player);
                    if (!entry) {
                        entry = { row, current: next, tree: P.createOwnedTree() };
                        entries.set(row.player, entry);
                        if (gate) P.setClass(row.player, gate, true);
                    }
                    updateRow(entry);
                }
            }
        }
        const update = () => {
            const root = findHud($.GetContextPanel());
            sync(!isAlive(root) || isInHideout(root) ? null : getTopBarRosters(root));
        };
        const refresh = () => { Q.core.hud.refreshRootClasses($.GetContextPanel()); update(); };
        return {
            onEnable() {
                ctx.events.on("engine:game_state_changed", update);
                refresh();
                unsubscribe = Q.core.time.subscribeGameSecond(update, 1);
            },
            onSettingsChanged: refresh,
            onDisable() {
                ctx.events.off("engine:game_state_changed", update);
                unsubscribe?.();
                sync(null);
            }
        };
    }

    // Minimap hierarchy cache.
    let minimapHud = null, minimapCache = null, minimapRetryAt = 0;
    function getMinimapPanels(root, force = false) {
        const hud = (root && root === minimapHud && isAlive(root)) ? root : findHud(root || $.GetContextPanel());
        if (!hud) {
            minimapHud = minimapCache = null;
            minimapRetryAt = 0;
            return EMPTY_MINIMAP;
        }
        const now = Date.now();
        if (!force && hud === minimapHud) {
            if (!minimapCache) {
                if (now < minimapRetryAt) return EMPTY_MINIMAP;
            } else if (isAlive(minimapCache.host) &&
                (!minimapCache.location || isAlive(minimapCache.location)) &&
                (!minimapCache.container || isAlive(minimapCache.container)) &&
                (!minimapCache.frame || isAlive(minimapCache.frame)) &&
                (!minimapCache.nativeContainer || isAlive(minimapCache.nativeContainer)) &&
                (!minimapCache.renderer || isAlive(minimapCache.renderer)) &&
                ((minimapCache.renderer && minimapCache.location) || now < minimapRetryAt)) {
                return minimapCache;
            }
        }
        minimapHud = hud;
        const gameplay = P.findChild(findCore(hud), PANEL_ID_GAMEPLAY_HUD);
        const host = P.findChild(P.findChildByClass(gameplay, "clamp_width"), "minimap_persp");
        if (!isAlive(host)) {
            minimapCache = null;
            minimapRetryAt = now + 500;
            return EMPTY_MINIMAP;
        }
        const location = P.findChild(host, "minimap_location");
        const container = P.findChild(host, "minimap_container");
        const frame = P.findChild(container, "minimap_frame");
        const nativeContainer = P.findChild(container, "HudMinimapContainer");
        const renderer = P.findChild(nativeContainer, "hud_minimap");
        minimapCache = { host, persp: host, location, container, frame, nativeContainer, renderer, minimap: renderer };
        minimapRetryAt = (renderer && location) ? Infinity : now + 500;
        return minimapCache;
    }

    // --- State & visibility queries -----------------------------------------

    // Event-cached hideout state: zero C++ calls in a match/replay once settled.
    // While inside Hideout (connectedToHideout/InHideout), re-reads live so walking
    // into the practice range immediately updates without a game_state_changed event.
    let hideoutHud = null, hideoutKnown = false, hideoutValue = false, hideoutMatchAt = 0;
    const HIDEOUT_MATCH_TTL_MS = 2000;

    function invalidateHideoutCache() {
        hideoutKnown = false;
        hideoutMatchAt = 0;
    }

    function isInHideout(root) {
        try {
            if (hideoutKnown && !hideoutValue && isAlive(hideoutHud) && (!root || root === hideoutHud) && Date.now() < hideoutMatchAt) {
                return false;
            }
            const hud = (root && root === hideoutHud && isAlive(root)) ? root : findHud(root || $.GetContextPanel());
            const onHud = Boolean(hud && (hud.BHasClass("connectedToHideout") || hud.BHasClass("InHideout")));
            const onRoot = Boolean(root && root !== hud && isAlive(root) && (root.BHasClass("connectedToHideout") || root.BHasClass("InHideout")));
            const inHideout = onHud || onRoot;
            if (hud && (!root || root === hud)) {
                hideoutHud = hud;
                hideoutValue = inHideout;
                hideoutKnown = true;
                hideoutMatchAt = inHideout ? 0 : Date.now() + HIDEOUT_MATCH_TTL_MS;
            }
            return inHideout;
        } catch (_) {
            return false;
        }
    }

    let streetBrawlHud = null, streetBrawlAt = 0, streetBrawlResult = false;
    function isStreetBrawl(root) {
        const now = Date.now();
        const hud = (root && root === streetBrawlHud && isAlive(root)) ? root : findHud(root || $.GetContextPanel());
        if (hud && hud === streetBrawlHud && now - streetBrawlAt < 5000) return streetBrawlResult;

        let result = false;
        try {
            if (hud) {
                if (hasAny(hud, STREET_BRAWL_CLASSES)) {
                    result = true;
                } else {
                    const core = findCore(hud);
                    const topBar = P.findChild(core, "TopBar");
                    const counter = P.findChild(topBar, "StretBrawlContainer");
                    const gameplay = P.findChild(core, PANEL_ID_GAMEPLAY_HUD);
                    result = (isAlive(counter) && (counter.BHasClass("visible") || counter.style?.visibility === "visible")) ||
                        hasAny(topBar, STREET_BRAWL_CLASSES) ||
                        hasAny(gameplay, STREET_BRAWL_CLASSES);
                }
            }
            if (!result && isAlive(root)) {
                for (let cur = root; isAlive(cur); cur = parentOf(cur)) {
                    if (cur !== hud && hasAny(cur, STREET_BRAWL_CLASSES)) { result = true; break; }
                }
            }
        } catch (_) {}

        if (hud) {
            streetBrawlHud = hud;
            streetBrawlAt = now;
            streetBrawlResult = result;
        }
        return result;
    }

    function isHudClassActive(root, className) {
        if (!className) return false;
        const target = root || findHud();
        if (!target || (root && !isAlive(target))) return false;
        if (target.BHasClass(className)) return true;
        const hud = (target.id === "Hud" || target.paneltype === "CitadelHud") ? target : findHud(target);
        if (!hud) return false;
        const gameplay = Q.panelCache.resolve(hud, "gameplayHud", PANEL_ID_GAMEPLAY_HUD, CORE_LOOKUP, false);
        if (gameplay?.BHasClass(className)) return true;
        const abilities = Q.panelCache.resolve(hud, "abilitiesContainer", "AbilitiesContainer", CORE_LOOKUP, false);
        return Boolean(abilities?.BHasClass(className));
    }

    const isScoreboardOpen = (root, anchor) => Q.hudState.isScoreboardOpen(root, anchor);

    function findShownGameplayHud(root) {
        try {
            const hud = findHud(root);
            if (!hud || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) return null;
            for (let i = 0; i < HIDDEN_HUD_CLASSES.length; i++) if (hud.BHasClass(HIDDEN_HUD_CLASSES[i])) return null;
            if (!hud.BHasClass("joined_team") && !hasClassInHierarchy(hud, "joined_team")) return null;
            const gameplay = Q.panelCache.resolve(hud, "gameplayHud", PANEL_ID_GAMEPLAY_HUD, CORE_LOOKUP, false);
            if (!gameplay || gameplay.BHasClass("gShopOpen") || gameplay.BHasClass("HudHiddenPanel")) return null;
            return gameplay;
        } catch (_) {
            return null;
        }
    }

    const isGameplayHudShown = root => findShownGameplayHud(root) !== null;

    function isHudVisibleForTopBarRuntime(root, topBar) {
        if (!root) return true;
        const hasAnyHier = (panel, names) => isAlive(panel) && names.some(c => {
            try { return hasClassInHierarchy(panel, c); } catch (_) { return false; }
        });
        const preview = ["QOLVisualCheckActive", "QOLCustomizeActive"];
        const walkthrough = hasAnyHier(root, preview) || hasAnyHier(topBar, preview);
        const hiddenUi = (walkthrough || isInHideout(root)) ? ["HudTakeoverEnabled"] : ["ShowEscapeMenu", "HudTakeoverEnabled"];
        const hud = findHud(root);
        if (!walkthrough && hasAnyHier(hud, ["InHideout"])) return false;
        if (hasAnyHier(root, hiddenUi) || hasAnyHier(hud, hiddenUi)) return false;

        for (let cur = parentOf(topBar); isAlive(cur); cur = parentOf(cur)) {
            if (!P.isVisible(cur)) return false;
            const rawOp = cur.style?.opacity;
            const op = (rawOp !== null && rawOp !== undefined && String(rawOp).trim() !== "") ? Number(rawOp) : NaN;
            if (Number.isFinite(op) && op <= 0.01) return false;
            const wash = String(cur.style?.washColor || "").match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/i);
            if (wash && Number(wash[1]) <= 0.01) return false;
            if (cur === root) break;
        }
        return true;
    }

    function isCombatSignalActive(root, sources) {
        const hud = findHud(root || $.GetContextPanel());
        if (!hud) return false;
        const hasCombat = p => P.hasClassToken(p, "gInCombat");
        if (hasCombat(hud)) return true;

        const core = (sources && typeof sources === "object") ? sources.core : findCore(hud);
        if (hasCombat(core) || hasCombat(P.findChild(core, "QOLCombatStateListener"))) return true;

        const gameplay = (sources && typeof sources === "object") ? sources.gameplay : P.findChild(core, PANEL_ID_GAMEPLAY_HUD);
        if (hasCombat(P.findChild(gameplay, "CitadelHudGameAnnouncements"))) return true;

        const shop = P.findChild(core, "CitadelHudHeroShop");
        if (isAlive(shop) && shop.BHasClass("inCombat")) return true;
        const alert = P.findChild(P.findChild(P.findChild(shop, "Shop"), "NavPanel"), "InCombatAlert");
        if (isAlive(alert) && alert.BHasClass("Visible")) return true;
        for (const p of [root, hud]) {
            if (isAlive(p) && (p.BHasClass("InCombat") || p.BHasClass("in_combat"))) return true;
        }
        return false;
    }

    const isColorWarningEnabled = cfg =>
        isOn(cfg, "ENABLE_COLORED_HEALTHBAR") || isOn(cfg, "ENABLE_COLOR_WARNING_25") ||
        isOn(cfg, "ENABLE_COLOR_WARNING_65") || isOn(cfg, "ENABLE_COLOR_WARNING_75");

    const resolvePassiveCooldownMode = cfg =>
        !isOn(cfg, "ENABLE_PASSIVE_COOLDOWN") ? "default" : (isOn(cfg, "ENABLE_OLD_ITEM_COOLDOWNS") ? "basic" : "advanced");

    function getHighestRejuvChargeTokenOnPanel(panel) {
        if (!isAlive(panel)) return 0;
        for (let count = 4; count > 0; count--) if (panel.BHasClass(`RejuvCount_${count}`)) return count;
        return 0;
    }

    // --- Class cache, native arrangement & bridges --------------------------

    const rootClassCache = { panel: null, values: {} };
    const abilitiesClassCache = { panel: null, values: {} };
    let coreRootStaticSig = "", lastFountainClass = null, abilitiesClassSig = null;

    function releaseClassCache(cache) {
        if (isAlive(cache.panel)) {
            for (const cls of Object.keys(cache.values)) {
                if (cache.values[cls]) {
                    try { cache.panel.SetHasClass(cls, false); } catch (_) {}
                }
            }
        }
        cache.panel = null;
        cache.values = {};
    }

    function setClassCached(panel, cache, className, enabled) {
        if (!isAlive(panel) || !className) return false;
        if (cache.panel !== panel) {
            releaseClassCache(cache);
            cache.panel = panel;
        }
        const value = Boolean(enabled);
        if (cache.values[className] === value) return false;
        cache.values[className] = value;
        try { panel.SetHasClass(className, value); } catch (_) {}
        return true;
    }

    let arrangedTop = null, arrangedGold = null;
    function arrangeHud(hud) {
        const core = findCore(hud);
        const gold = findGold(core);
        if (gold && gold !== arrangedGold) {
            const level = P.findChild(gold, "PlayerLevelContainer");
            const wallet = P.findChild(gold, "hudGoldContainer");
            const passive = [
                P.findChild(level, "ToNextPanel"),
                P.findChildByClass(wallet, "hudItemGoldContainer"),
                P.findChildByClass(wallet, "hudDeathGoldContainer")
            ];
            if (level && wallet && passive.every(isAlive)) {
                level.hittest = wallet.hittest = false;
                for (const p of passive) p.hittest = p.hittestchildren = false;
                arrangedGold = gold;
            }
        }
        const top = P.findChild(core, "TopBar");
        if (!top || top === arrangedTop) return;
        const gradient = top.FindChild("GradientBacker");
        if (gradient) gradient.hittest = gradient.hittestchildren = false;
        const rank = top.FindChild("QOLRankTeamAverages");
        const objectives = top.FindChild("ObjectivesMap");
        const charges = top.FindChild("RejuvenatorCharges");
        const timers = ["BuffHUD", "RejuvHUD", "RejuvBuff"].map(id => top.FindChild(id));
        if (!gradient || !rank || !objectives || !charges || !timers.every(isAlive)) return;
        top.MoveChildBefore(rank, objectives);
        for (const timer of timers) top.MoveChildBefore(timer, charges);
        arrangedTop = top;
    }

    let lastQuickbuy = null, lastHealth = null;
    function projectNativeBridges(root, quickbuyCount, enhanced, notify, warning, force) {
        const quickbuy = Q.panelCache.resolve(root, "quickbuy", "CitadelHudQuickbuy", QUICKBUY_LOOKUP, force);
        const health = Q.panelCache.resolve(root, "healthContainer", "health_and_abilities_container", HEALTH_LOOKUP, force);
        if (lastQuickbuy && lastQuickbuy !== quickbuy && isAlive(lastQuickbuy)) {
            P.setClass(lastQuickbuy, "enhanced_quickbuy_active", false);
            P.setClass(lastQuickbuy, "shop_click_to_notify_active", false);
            QOL_UTILS.SafeSetAttribute(lastQuickbuy, "qol_enhanced_quickbuy_count", "");
        }
        if (lastHealth && lastHealth !== health && isAlive(lastHealth)) {
            QOL_UTILS.SafeSetAttribute(lastHealth, "QOL_COLORED_HEALTHBAR", "");
        }
        lastQuickbuy = quickbuy;
        lastHealth = health;
        const countAttr = String(quickbuyCount);
        for (const panel of [root, quickbuy]) {
            if (isAlive(panel) && QOL_UTILS.SafeGetAttribute(panel, "qol_enhanced_quickbuy_count", "") !== countAttr) {
                QOL_UTILS.SafeSetAttribute(panel, "qol_enhanced_quickbuy_count", countAttr);
            }
        }
        if (isAlive(quickbuy)) {
            P.setClass(quickbuy, "enhanced_quickbuy_active", enhanced);
            P.setClass(quickbuy, "shop_click_to_notify_active", notify);
        }
        if (isAlive(health)) {
            const value = warning ? "1" : "0";
            if (QOL_UTILS.SafeGetAttribute(health, "QOL_COLORED_HEALTHBAR", "") !== value) {
                QOL_UTILS.SafeSetAttribute(health, "QOL_COLORED_HEALTHBAR", value);
            }
        }
    }

    // --- Root CSS projection ------------------------------------------------

    function applyPresentationRelease(cfg) {
        const registry = Q.core.FeatureRegistry;
        if (!registry?.isPresentationAvailable) return cfg;
        let effective = cfg;
        for (const [id, release] of PRESENTATION_RELEASE) {
            if (registry.isPresentationAvailable(id)) continue;
            if (effective === cfg) effective = { ...cfg };
            Object.assign(effective, release);
        }
        return effective;
    }

    function computePlacementFlags(cfg) {
        const registry = Q.core.FeatureRegistry;
        const avail = id => !registry?.isPresentationAvailable || registry.isPresentationAvailable(id);
        const moved = keys => keys.some(k => Number.isFinite(Number(cfg?.[k])) && Number(cfg[k]) !== 0);
        const scaled = keys => keys.some(k => cfg?.[k] != null && Number(cfg[k]) !== 100);
        return {
            freeReticle: (avail("ql_ammo") && (
                moved(["AMMO_PANEL_X_OFFSET", "AMMO_PANEL_Y_OFFSET", "AMMO_CURRENT_X_OFFSET", "AMMO_CURRENT_Y_OFFSET", "AMMO_MAX_X_OFFSET", "AMMO_MAX_Y_OFFSET", "AMMO_VISUAL_X_OFFSET", "AMMO_VISUAL_Y_OFFSET"]) ||
                scaled(["AMMO_HUD_SCALE", "AMMO_CURRENT_SCALE", "AMMO_TOTAL_SCALE", "AMMO_VISUAL_SCALE"])
            )) || (avail("ql_reload_cooldown") && isOn(cfg, "ENABLE_RELOAD_COOLDOWN") && moved(["RELOAD_COOLDOWN_X_OFFSET", "RELOAD_COOLDOWN_Y_OFFSET"])),
            freeQuickbuy: avail("ql_presentation_scale") && (
                moved(["QUICKBUY_X_OFFSET", "QUICKBUY_Y_OFFSET", "SHOP_QUICKBUY_X_OFFSET", "SHOP_QUICKBUY_Y_OFFSET"]) ||
                scaled(["QUICKBUY_SCALE", "SHOP_QUICKBUY_SCALE"])
            ),
            freeInventory: (avail("ql_items") && moved(["ITEMS_X_OFFSET", "ITEMS_Y_OFFSET"])) ||
                (avail("ql_souls") && moved(["SOULS_X_OFFSET", "SOULS_Y_OFFSET"])) ||
                (avail("ql_presentation_scale") && scaled(["ITEMS_SCALE", "SOULS_SCALE"]))
        };
    }

    function computeFountainClass(cfg) {
        if (!isOn(cfg, "ENABLE_DAMAGE_FOUNTAIN")) return null;
        const pct = Math.round(Q.settings.readNumber("DAMAGE_FOUNTAIN_SIZE", cfg?.DAMAGE_FOUNTAIN_SIZE) * 100);
        const step = Math.max(50, Math.min(300, Math.round(pct / 5) * 5));
        return step !== 100 ? `damage_fountain_scale_${step}` : null;
    }

    function buildStaticRootRules(cfg, s) {
        const notDevTest = cfg?.QOLLOCK_DEV_CORE_ROOT_TEST_MODE !== 1;
        const mc = s.healthbarType === 5;
        return [
            ["red_diamond_active", s.redDiamond],
            ["qol_free_reticle_placement", s.placement.freeReticle],
            ["qol_free_quickbuy_placement", s.placement.freeQuickbuy],
            ["qol_free_inventory_placement", s.placement.freeInventory],
            ["hide_ammo_custom", isOff(cfg, "ENABLE_AMMO_STATUS")],
            ["hide_magazine_active", isOn(cfg, "ENABLE_HIDE_MAGAZINE")],
            ["hide_current_ammo_active", isOn(cfg, "ENABLE_HIDE_AMMO_ALL")],
            ["hide_reload_icon_active", isOn(cfg, "ENABLE_HIDE_RELOAD_ICON")],
            ["hide_reload_circle_active", isOn(cfg, "ENABLE_HIDE_RELOAD_CIRCLE")],
            ["improved_hint_active", isOn(cfg, "ENABLE_IMPROVED_HINT")],
            ["zip_boost_active", false],
            ["zip_boost_overlay_active", isOn(cfg, "ENABLE_ZIP_BOOST") && !s.hideout],
            ["unsecured_souls_overlay_active", isOn(cfg, "ENABLE_UNSECURED_SOUL_TIMER") && !s.hideout],
            ["center_esc_active", isOn(cfg, "ENABLE_CENTER_ESC")],
            ["center_friends_list_active", isOn(cfg, "ENABLE_CENTER_FRIENDS_LIST")],
            ["legacy_cooldowns_active", isOn(cfg, "ENABLE_LEGACY_COOLDOWNS")],
            ["minimal_pause_active", isOn(cfg, "ENABLE_MINIMALISTIC_PAUSE")],
            ["hide_testing_tools_active", isOn(cfg, "ENABLE_HIDE_TESTING_TOOLS")],
            ["specials_active", isOn(cfg, "ENABLE_SPECIALS")],
            ["hide_behavior_summary_active", isOn(cfg, "ENABLE_HIDE_BEHAVIOR_SUMMARY")],
            ["hud_shift_active", isOn(cfg, "ENABLE_HUD_SHIFT")],
            ["support_16_10_active", isOn(cfg, "SUPPORT_16_10")],
            ["support_4_3_active", isOn(cfg, "SUPPORT_4_3")],
            ["hide_failed_hint_active", notDevTest && isOn(cfg, "ENABLE_HIDE_FAILED_HINT")],
            ["hide_ability_suggestion_active", isOn(cfg, "ENABLE_HIDE_ABILITY_SUGGESTION")],
            ["hide_cosmetic_ability_active", notDevTest && isOn(cfg, "ENABLE_HIDE_COSMETIC_ABILITY")],
            ["simplify_ability_icons_active", notDevTest && isOn(cfg, "ENABLE_SIMPLIFY_ABILITY_ICONS")],
            ["better_disabled_abilities_active", isOn(cfg, "ENABLE_BETTER_DISABLED_ABILITIES")],
            ["clean_stacks_active", s.cleanStacks && !mc],
            ["minimalist_healthbar_active", s.healthbarType === 1],
            ["fg_healthbar_active", s.healthbarType === 2],
            ["klutz_healthbar_active", s.healthbarType === 3],
            ["budhud_healthbar_active", s.healthbarType === 4],
            ["minecraft_healthbar_active", mc],
            ["minecraft_health_numbers_disabled", mc && !isOn(cfg, "ENABLE_MINECRAFT_HEALTH_NUMBERS")],
            ["colored_healthbar_active", s.colorWarning && s.healthbarType === 0],
            ["compass_active", isOn(cfg, "ENABLE_COMPASS")],
            ["simplify_compass_active", isOn(cfg, "ENABLE_SIMPLIFY_COMPASS")],
            ["keyboard_overlay_active", isOn(cfg, "ENABLE_KEYBOARD_OVERLAY")],
            ["keyboard_overlay_full_active", isOn(cfg, "ENABLE_FULL_KEYBOARD_LAYOUT")],
            ["minimalist_minimap_active", isOn(cfg, "MINIMAL_MINIMAP")],
            ["qol_minimap_elevation_markers_active", isOn(cfg, "ENABLE_MINIMAP_ELEVATION_MARKERS")],
            ["minimap_buff_timer_disabled", !isOn(cfg, "ENABLE_MINIMAP_BUFF_TIMER")],
            ["minimap_rejuv_timer_disabled", !isOn(cfg, "ENABLE_MINIMAP_REJUV_TIMER")],
            ["buff_hud_disabled", !isOn(cfg, "ENABLE_BUFF_HUD")],
            ["rejuv_hud_disabled", !isOn(cfg, "ENABLE_REJUV_HUD")],
            ["ult_cooldowns_active", isOn(cfg, "ENABLE_ULT_COOLDOWNS")],
            ["obj_dmg_disabled", isOff(cfg, "ENABLE_OBJ_DMG")],
            ["obj_map_disabled", isOff(cfg, "ENABLE_OBJ_MAP")],
            ["urn_diff_disabled", !isOn(cfg, "ENABLE_URN_DIFF")],
            ["rift_timer_disabled", isOff(cfg, "ENABLE_URN_TIMER")],
            ["missing_hero_disabled", isOff(cfg, "ENABLE_MISSING_HERO")],
            ["nicknames_active", isOn(cfg, "ENABLE_NICKNAMES")],
            ["disable_player_name_blur_active", isOn(cfg, "DISABLE_PLAYER_NAME_BLUR")],
            ["better_unsecured_active", isOn(cfg, "ENABLE_BETTER_UNSECURED")],
            ["disable_damage_report_active", notDevTest && isOn(cfg, "DISABLE_DAMAGE_REPORT")],
            ["cumulative_dmg_disabled", isOff(cfg, "ENABLE_CUMULATIVE_DMG")],
            ["clean_damage_indicators_active", isOn(cfg, "ENABLE_CLEAN_DAMAGE_INDICATORS")],
            ["damage_fountain_active", isOn(cfg, "ENABLE_DAMAGE_FOUNTAIN")],
            ["hide_small_numbers_active", isOn(cfg, "ENABLE_HIDE_SMALL_NUMBERS")],
            ["hide_trooper_damage_active", isOn(cfg, "ENABLE_HIDE_TROOPER_DAMAGE")],
            ["hero_scene_panel_visible", isOn(cfg, "ENABLE_HERO_SCENE_PANEL")],
            ["shop_stats_disabled", isOff(cfg, "ENABLE_SHOP_STATS")],
            ["simplify_shop_active", isOn(cfg, "ENABLE_SIMPLIFY_SHOP")],
            ["simplify_items_active", isOn(cfg, "ENABLE_SIMPLIFY_ITEMS")],
            ["disable_quick_buy_active", isOn(cfg, "DISABLE_QUICK_BUY")],
            ["enhanced_quickbuy_active", s.enhancedQuickbuy],
            ["shop_click_to_notify_active", s.quickbuyNotify],
            ["shop_recent_purchases_active", isOn(cfg, "ENABLE_SHOP_RECENT_PURCHASES")],
            ["shop_recent_purchases_redux", isOn(cfg, "ENABLE_HERO_PURCHASE_POPUPS")],
            ["shop_item_notifications_active", isOn(cfg, "ENABLE_SHOP_ITEM_NOTIFICATIONS")]
        ];
    }

    function updateReloadCircleExceptionState(root, cfg) {
        if (!isOn(cfg, "ENABLE_HIDE_RELOAD_CIRCLE")) {
            setClassCached(root, rootClassCache, "hide_reload_circle_exception_active", false);
            return;
        }
        const bar = resolveCachedPanel(root, "activeReloadProgressBar", "active_reload_progress_bar");
        const active = Boolean(bar) &&
            (bar.BHasClass("has_active_reload") || hasClassInHierarchy(bar, "has_active_reload")) &&
            (root?.BHasClass?.("attack_delayed") || bar.BHasClass("attack_delayed") || hasClassInHierarchy(bar, "attack_delayed")) &&
            (root?.BHasClass?.("reloading") || bar.BHasClass("reloading") || hasClassInHierarchy(bar, "reloading"));
        setClassCached(root, rootClassCache, "hide_reload_circle_exception_active", active);
    }

    function applyRootClasses(root, cfg, nowMsLoop, hideoutConnected) {
        if (!root) return false;
        cfg = applyPresentationRelease(cfg);
        if (rootClassCache.panel !== root) {
            releaseClassCache(rootClassCache);
            coreRootStaticSig = "";
            lastFountainClass = null;
        }

        const redDiamond = Q.utils?.IsCfgEnabled ? Q.utils.IsCfgEnabled(cfg, "ENABLE_RED_DIAMOND") : isOn(cfg, "ENABLE_RED_DIAMOND");
        const healthbarType = Q.normalizeHealthbarTypeValue ? Q.normalizeHealthbarTypeValue(cfg?.HEALTHBAR_TYPE) : (Math.round(Number(cfg?.HEALTHBAR_TYPE)) || 0);
        const colorWarning = isColorWarningEnabled(cfg);
        const cleanStacks = isOn(cfg, "ENABLE_CLEAN_STACKS");
        const qbOff = isOn(cfg, "DISABLE_QUICK_BUY");
        const enhancedQuickbuy = isOn(cfg, "ENABLE_ENHANCED_QUICKBUY") && !qbOff;
        const quickbuyNotify = isOn(cfg, "ENABLE_QUICKBUY_CLICK_TO_NOTIFY") && !qbOff;
        const quickbuyCount = enhancedQuickbuy ? Math.max(1, Math.min(6, Math.round(Number(cfg?.ENHANCED_QUICKBUY_COUNT) || 3))) : 3;

        const rules = buildStaticRootRules(cfg, {
            hideout: Boolean(hideoutConnected),
            redDiamond, healthbarType, colorWarning, cleanStacks,
            enhancedQuickbuy, quickbuyNotify,
            placement: computePlacementFlags(cfg)
        });
        const targetFountain = computeFountainClass(cfg);
        const staticSig = `${rules.map(([, on]) => (on ? "1" : "0")).join("")}|${targetFountain || ""}|${quickbuyCount}|${colorWarning ? "1" : "0"}`;
        const shouldApplyStatic = coreRootStaticSig !== staticSig || rootClassCache.panel !== root;

        if (shouldApplyStatic) {
            for (const [cls, active] of rules) setClassCached(root, rootClassCache, cls, active);
            if (lastFountainClass && lastFountainClass !== targetFountain) setClassCached(root, rootClassCache, lastFountainClass, false);
            if (targetFountain) setClassCached(root, rootClassCache, targetFountain, true);
            lastFountainClass = targetFountain;
            coreRootStaticSig = staticSig;
        }

        arrangeHud(root);
        projectNativeBridges(root, quickbuyCount, enhancedQuickbuy, quickbuyNotify, colorWarning, shouldApplyStatic);
        if (isOn(cfg, "ENABLE_HIDE_RELOAD_CIRCLE") || shouldApplyStatic || rootClassCache.values.hide_reload_circle_exception_active) {
            updateReloadCircleExceptionState(root, cfg);
        }

        const hudOwner = (root.id === "Hud" || root.paneltype === "CitadelHud") ? root : findHud(root);
        const abilities = getAbilitiesContainer(hudOwner, shouldApplyStatic);
        if (abilitiesClassCache.panel !== abilities) {
            releaseClassCache(abilitiesClassCache);
            abilitiesClassSig = null;
        }
        const cleanStacksActive = cleanStacks && healthbarType !== 5;
        const nextAbilitiesSig = String(cleanStacksActive);
        if (abilities && abilitiesClassSig !== nextAbilitiesSig) {
            setClassCached(abilities, abilitiesClassCache, "clean_stacks_active", cleanStacksActive);
            abilitiesClassSig = nextAbilitiesSig;
        }
        return redDiamond;
    }

    function refreshRootClasses(root) {
        const target = root || findHud();
        const cfg = Q.core.ConfigStore ? Q.core.ConfigStore.view() : {};
        return applyRootClasses(target, cfg, QOL_UTILS.PerfNowMs(), isInHideout(target));
    }

    // --- Event invalidation & exports ---------------------------------------

    function invalidateStableHudCache() {
        rosterDirty = true;
        rosterCheckAt = 0;
        gunSource?.reset();
        if (rosterSources) {
            rosterSources.teams.reset();
            for (const resolver of rosterSources.rosters) resolver.reset();
        }
        minimapHud = minimapCache = null;
        minimapRetryAt = 0;
        streetBrawlHud = null;
        invalidateHideoutCache();
        Q.panelCache?.clear?.();
    }

    Q.core.EventBus?.on("engine:game_state_changed", invalidateStableHudCache);
    Q.core.EventBus?.on("engine:hideout_connection_changed", invalidateHideoutCache);
    Q.core.EventBus?.on("engine:street_brawl_changed", () => { streetBrawlHud = null; streetBrawlAt = 0; });
    Q.core.EventBus?.on("feature:presentation_changed", () => {
        if (!minimapCache) minimapRetryAt = 0;
        Q.core.hud.refreshRootClasses();
    });

    Q.core.hud = {
        PANEL_ID_GAMEPLAY_HUD,
        findHud, findLowerLeft, findGold,
        getGunData, getAbilitiesContainer, getTopBar, getTopBarRosters,
        createTopBarPlayerFeature, readTopBarSouls, getMinimapPanels, resolveCachedPanel,
        isInHideout, isConnectedToHideout: isInHideout, invalidateHideoutCache,
        isStreetBrawl, isHudClassActive, isClassActive: c => isHudClassActive(null, c),
        isScoreboardOpen, findShownGameplayHud, isGameplayHudShown,
        isHudVisibleForTopBarRuntime, isCombatSignalActive,
        isColorWarningEnabled, resolvePassiveCooldownMode, getHighestRejuvChargeTokenOnPanel,
        panelHasClassToken: P.hasClassToken,
        applyRootClasses, refreshRootClasses, updateReloadCircleExceptionState
    };
    Q.core.Hud = Q.core.hud;

    Q.isConnectedToHideout = isInHideout;
    Q.isStreetBrawlModeActive = isStreetBrawl;
    Q.isHudVisibleForTopBarRuntime = isHudVisibleForTopBarRuntime;
    Q.isColorWarningEnabled = isColorWarningEnabled;
    Q.getHighestRejuvChargeTokenOnPanel = getHighestRejuvChargeTokenOnPanel;
    Q.resolveCachedPanel = resolveCachedPanel;

    $.Msg("[QOLLock] core/ql_hud: attached to QOL.core.hud");
})();
