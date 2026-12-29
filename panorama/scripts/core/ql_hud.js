(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL) ? globalThis.QOL : (typeof QOL !== "undefined" ? QOL : null);
    if (!Q || !Q.core) {
        $.Msg("[QOLLock] core/ql_hud: QOL.core not found — aborting.");
        return;
    }

    const _panelHelpers = Q.core.panel || Q.ui.PanelHelpers || {};
    const findHud = Q.core.panel.findHud;
    const isAlive = Q.core.panel.isAlive;

    /**
     * Whether the player is in hideout / sandbox / hero testing mode.
     */
    const isInHideout = (root) => {
        try {
            const hud = findHud(root || $.GetContextPanel());
            if (isAlive(hud) && (hud.BHasClass("connectedToHideout") || hud.BHasClass("InHideout"))) {
                return true;
            }
            if (root !== hud && isAlive(root) && (root.BHasClass("connectedToHideout") || root.BHasClass("InHideout"))) {
                return true;
            }
        } catch (_) {}
        return false;
    };

    /**
     * Whether the match is in street brawl mode.
     */
    const STREET_BRAWL_CLASSES = [
        "gamemode_streetbrawl",
        "StreetBrawlInterstitial",
        "StreetBrawlBuyPhase",
        "GameMode_StreetBrawl"
    ];
    const hasBrawlClass = (p) => {
        if (!isAlive(p)) return false;
        for (let i = 0; i < STREET_BRAWL_CLASSES.length; i++) {
            if (p.BHasClass(STREET_BRAWL_CLASSES[i])) return true;
        }
        return false;
    };

    let _lastStreetBrawlCheckMs = 0;
    let _lastStreetBrawlResult = false;
    let _lastStreetBrawlHud = null;

    const isStreetBrawl = (root) => {
        const now = Date.now ? Date.now() : (new Date()).getTime();
        const hud = findHud(root || $.GetContextPanel());
        if (hud && hud === _lastStreetBrawlHud && (now - _lastStreetBrawlCheckMs < 5000)) {
            return _lastStreetBrawlResult;
        }

        let result = false;
        try {
            if (isAlive(hud)) {
                if (hasBrawlClass(hud)) {
                    result = true;
                } else {
                    // hud.xml owns TopBar/gameplay_hud under HudCore (optionally via QOLRateSrc_top);
                    // citadel_hud_top_bar.xml owns the round counter directly.
                    const core = _panelHelpers.findChildByClass(hud, "HudCore");
                    const topBar = findWrappedChild(core, "QOLRateSrc_top", "TopBar");
                    const sb = _panelHelpers.findChild(topBar, "StretBrawlContainer");
                    const gpHud = _panelHelpers.findChild(core, "gameplay_hud");
                    if (isAlive(sb) && (sb.BHasClass("visible") || sb.style?.visibility === "visible")) {
                        result = true;
                    } else if (hasBrawlClass(gpHud) || hasBrawlClass(topBar)) {
                        result = true;
                    }
                }
            }
            if (!result && isAlive(root)) {
                let current = root;
                while (isAlive(current)) {
                    if (current !== hud && hasBrawlClass(current)) {
                        result = true;
                        break;
                    }
                    current = current.GetParent ? current.GetParent() : null;
                }
            }
        } catch (_) {}

        if (hud) {
            _lastStreetBrawlHud = hud;
            _lastStreetBrawlCheckMs = now;
            _lastStreetBrawlResult = result;
        }
        return result;
    };

    const isHudClassActive = (root, className) => {
        const target = root || findHud();
        if (!isAlive(target) || !className) return false;
        if (target.BHasClass(className)) return true;
        const gameplayHud = resolveCachedPanel(target, "gameplayHud", "gameplay_hud");
        if (gameplayHud?.BHasClass(className)) return true;
        const abilities = resolveCachedPanel(target, "abilitiesContainer", "AbilitiesContainer");
        return !!abilities?.BHasClass(className);
    };

    const isScoreboardOpen = (root, anchor) => Q.hudState.isScoreboardOpen(root, anchor);

    // HUD presentation evidence, not an entity API or a local-player guarantee.
    // Ambiguous/missing classes and spectator/replay contexts stay unknown.
    const readHudLifeState = (root) => {
        const hud = findHud(root);
        if (!isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) return "unknown";
        const has = cls => QOL_UTILS.HasClassInHierarchy(hud, cls);
        if (["spec_mode", "replay_playback", "deathReplayActive", "InHideout", "connectedToHideout"].some(has)) return "unknown";
        const alive = has("alive");
        const dead = has("dead");
        return alive === dead ? "unknown" : (alive ? "alive" : "dead");
    };

    const PANEL_ID_GAMEPLAY_HUD = "gameplay_hud";
    const PANEL_ID_TOP_BAR = "TopBar";
    const PANEL_ID_GOLD_AP_CONTAINER = "gold_and_ap_container";

    /**
     * Ensures TopBar has feature CSS gate class (mirroring peer/thirdeye ensureTopBarGated).
     */
    const ensureTopBarGated = (featureId) => {
        const hud = findHud();
        if (!isAlive(hud)) return null;
        const topBar = getTopBar(hud);
        if (!isAlive(topBar)) return null;
        topBar.SetHasClass(`ql_${featureId}_enabled_active`, true);
        return topBar;
    };

    const readPanelOpacityMaybe = (panel) => {
        if (!panel || !isAlive(panel) || !panel.style) return NaN;
        const rawOpacity = panel.style.opacity;
        // Panorama may expose an unset inline property as "" or null. Neither
        // is evidence that CSS made this panel transparent (Number("") is 0).
        if (rawOpacity !== null && rawOpacity !== undefined && String(rawOpacity).trim() !== "") {
            const opacity = Number(rawOpacity);
            if (Number.isFinite(opacity)) return opacity;
        }
        const wash = String(panel.style.washColor || "");
        const m = wash.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/i);
        if (m) {
            const val = Number(m[1]);
            if (Number.isFinite(val)) return val;
        }
        return NaN;
    };

    const isPanelSuppressedMaybe = (panel) => {
        if (!panel || !isAlive(panel)) return true;
        if (typeof panel.id === "string" && panel.id.startsWith("QOLRateSrc_")) return false;
        const isVis = _panelHelpers.isVisible(panel);
        if (!isVis) return true;
        const opacity = readPanelOpacityMaybe(panel);
        if (Number.isFinite(opacity) && opacity <= 0.01) return true;
        return false;
    };

    const isPanelEffectivelyVisibleMaybe = (panel, stopAncestor) => {
        let current = panel;
        while (current && isAlive(current)) {
            if (isPanelSuppressedMaybe(current)) return false;
            if (stopAncestor && current === stopAncestor) break;
            current = current.GetParent ? current.GetParent() : null;
        }
        return true;
    };

    // Native hud.css gates. Avoid reading panel.visible on hot ticks — in panorama.dll
    // (P F2100 -> F0C40) panel.visible synchronously triggers ApplyStyles when dirty.
    const HIDDEN_HUD_CLASSES = ["InHideout", "ShowEscapeMenu", "HudTakeoverEnabled", "inPostGame", "GameStatePostGame", "HudHiddenPanel", "gShopOpen"];
    const findShownGameplayHud = (root) => {
        try {
            const hud = findHud(root);
            if (!isAlive(hud) || (hud.id !== "Hud" && hud.paneltype !== "CitadelHud")) return null;
            for (let i = 0; i < HIDDEN_HUD_CLASSES.length; i++) {
                if (hud.BHasClass(HIDDEN_HUD_CLASSES[i])) return null;
            }
            if (!hud.BHasClass("joined_team") && !QOL_UTILS.HasClassInHierarchy(hud, "joined_team")) return null;
            const panel = resolveCachedPanel(hud, "gameplayHud", PANEL_ID_GAMEPLAY_HUD);
            if (!isAlive(panel) || panel.BHasClass("gShopOpen") || panel.BHasClass("HudHiddenPanel")) return null;
            return panel;
        } catch (_) { /* native handles can disappear during transitions */ }
        return null;
    };
    const isGameplayHudShown = root => findShownGameplayHud(root) !== null;

    const isHudVisibleForTopBarRuntime = (root, topBar) => {
        if (!root) return true;
        const hasAnyClass = (panel, classNames) => {
            if (!panel || !classNames?.length) return false;
            for (const cls of classNames) {
                if (!cls) continue;
                try {
                    if (typeof QOL_UTILS !== "undefined" && QOL_UTILS.HasClassInHierarchy) {
                        if (QOL_UTILS.HasClassInHierarchy(panel, cls)) return true;
                    } else if (panel.BHasClass && panel.BHasClass(cls)) {
                        return true;
                    }
                } catch (_) {}
            }
            return false;
        };

        const walkthrough = hasAnyClass(root, ["QOLVisualCheckActive", "QOLCustomizeActive"]) || hasAnyClass(topBar, ["QOLVisualCheckActive", "QOLCustomizeActive"]);
        const inHideout = isInHideout(root);
        const hiddenUiClasses = (walkthrough || inHideout) ? ["HudTakeoverEnabled"] : ["ShowEscapeMenu", "HudTakeoverEnabled"];

        const hud = findHud(root);

        // Native hud.css hides and tints the main-hideout bar blue. Custom alpha
        // must not reveal it; the practice room only retains connectedToHideout.
        if (!walkthrough && hasAnyClass(hud, ["InHideout"])) return false;
        if (hasAnyClass(root, hiddenUiClasses)) return false;
        if (hasAnyClass(hud, hiddenUiClasses)) return false;
        // gameplay_hud is a sibling of TopBar in hud.xml: its suppression
        // (for example on death) says nothing about top-bar visibility. Inspect
        // TopBar's ancestors instead, excluding its own user-configured opacity.
        const parent = topBar?.GetParent ? topBar.GetParent() : null;
        if (parent && !isPanelEffectivelyVisibleMaybe(parent, root)) return false;

        return true;
    };

    const isColorWarningEnabled = (cfg) => {
        return ["ENABLE_COLORED_HEALTHBAR", "ENABLE_COLOR_WARNING_25", "ENABLE_COLOR_WARNING_65", "ENABLE_COLOR_WARNING_75"]
            .some(key => Number(cfg?.[key]) === 1);
    };

    const coreClassState = {
        rootClassCache: { panel: null, values: {} },
        abilitiesClassCache: { panel: null, values: {} },
        coreRootStaticSig: "",
        lastFountainClass: null
    };
    let abilitiesClassSig = null;
    const retiredClassOwners = new Map();
    function retireClasses(panel, names) {
        if (!isAlive(panel)) return;
        const pending = retiredClassOwners.get(panel) || new Set();
        for (const name of names) pending.add(name);
        retiredClassOwners.set(panel, pending);
    }
    function releaseRetiredClasses() {
        for (const [panel, names] of retiredClassOwners) {
            if (!isAlive(panel)) { retiredClassOwners.delete(panel); continue; }
            for (const name of names) {
                _panelHelpers.setClass(panel, name, false);
                try { if (!panel.BHasClass(name)) names.delete(name); } catch (_) {}
            }
            if (!names.size) retiredClassOwners.delete(panel);
        }
    }
    function bindClassOwner(cache, panel) {
        if (cache.panel === panel) return;
        retireClasses(cache.panel, Object.keys(cache.values));
        ensurePanelClassCache(cache, panel);
    }
    const directParent = panel => {
        try { return isAlive(panel) ? panel.GetParent() : null; } catch (_) { return null; }
    };

    function findWrappedChild(parent, wrapperId, childId) {
        if (!isAlive(parent)) return null;
        const direct = _panelHelpers.findChild(parent, childId);
        if (direct) return direct;
        const wrapper = _panelHelpers.findChild(parent, wrapperId);
        return isAlive(wrapper) ? _panelHelpers.findChild(wrapper, childId) : null;
    }

    function findLowerLeft(core) {
        return _panelHelpers.findChild(findWrappedChild(core, "QOLRateSrc_low", "StatsAndModsContainer"), "LowerLeft");
    }

    function findGold(core) {
        return _panelHelpers.findChild(findLowerLeft(core), PANEL_ID_GOLD_AP_CONTAINER);
    }

    // Children declared on the HUD instance are appended after Valve's layout.
    let arrangedTop = null, arrangedGold = null;
    function arrangeHud(hud) {
        const P = _panelHelpers;
        const core = P.findChildByClass(hud, "HudCore");
        const gold = findGold(core);
        if (gold && gold !== arrangedGold) {
            const level = P.findChild(gold, "PlayerLevelContainer");
            const wallet = P.findChild(gold, "hudGoldContainer");
            // Keep CurrentGoldAmount interactive for the native currency tooltip.
            const passive = [P.findChild(level, "ToNextPanel"), P.findChildByClass(wallet, "hudItemGoldContainer"),
                P.findChildByClass(wallet, "hudDeathGoldContainer")];
            if (level && wallet && passive.every(isAlive)) {
                level.hittest = wallet.hittest = false;
                for (const panel of passive) panel.hittest = panel.hittestchildren = false;
                arrangedGold = gold;
            }
        }
        const top = findWrappedChild(core, "QOLRateSrc_top", "TopBar");
        if (!top || top === arrangedTop) return;
        const gradient = top.FindChild("GradientBacker");
        if (gradient) {
            gradient.hittest = false;
            gradient.hittestchildren = false;
        }
        const rank = top.FindChild("QOLRankTeamAverages");
        const objectives = top.FindChild("ObjectivesMap");
        const charges = top.FindChild("RejuvenatorCharges");
        const timers = ["BuffHUD", "RejuvHUD", "RejuvBuff"].map(id => top.FindChild(id));
        if (!gradient || !rank || !objectives || !charges || !timers.every(isAlive)) return;
        top.MoveChildBefore(rank, objectives);
        for (const timer of timers) top.MoveChildBefore(timer, charges);
        arrangedTop = top;
    }

    const corePath = [{ className: "HudCore" }];
    const coreLookup = { ownerPath: corePath, retryMs: 500 };
    const topBarLookup = { ownerPath: [...corePath, { id: "QOLRateSrc_top", optional: true }], retryMs: 500 };
    const lowHudLookup = { ownerPath: [...corePath, { id: "QOLRateSrc_low", optional: true }], retryMs: 500 };
    const gunLookup = {
        ownerPath: [...corePath, "gameplay_hud", "gameplay_hud_alive", "crosshair", "gun"],
        retryMs: 0
    };
    const directLookup = { ownerPath: [] };

    let gunSource;
    function getGunData(hud, force = false) {
        if (!gunSource) gunSource = Q.panelCache.createIdResolver("gun_data", gunLookup);
        return gunSource.resolve(hud, force);
    }

    function getAbilitiesContainer(hud, force = false) {
        return Q.panelCache.resolve(hud, "abilitiesContainer", "AbilitiesContainer", lowHudLookup, force);
    }

    const resolveCachedPanel = (root, cacheKey, childId, force = false) => {
        if (childId === "active_reload_progress_bar") {
            const gun = getGunData(findHud(root), force);
            const reticle = _panelHelpers.findChild(gun, "reticle_status");
            return _panelHelpers.findChild(reticle, childId);
        }
        if (childId === "AbilitiesContainer") {
            return Q.panelCache.resolve(findHud(root), cacheKey, childId, lowHudLookup, force);
        }
        const underCore = childId === "gameplay_hud";
        return Q.panelCache.resolve(underCore ? findHud(root) : root || findHud(),
            cacheKey, childId, underCore ? coreLookup : directLookup, force);
    };

    // Share one discovery pass across consumers; stable TopBar/roster containers
    // live until HUD replacement, invalidation, or game-state transitions, while
    // player slot membership is refreshed once per second across all readers.
    const emptyRosters = Object.freeze({ topBar: null, teamsPanel: null, teams: Object.freeze([]) });
    let rosterSources = null, rosterHud = null, rosterSnapshot = emptyRosters;
    let rosterRows = new WeakMap(), rosterCheckAt = 0, rosterDirty = false;

    const rosterResolver = (id, ownerPath) => Q.panelCache.createIdResolver(id, {
        ownerPath, retryMs: 500
    });

    function getTopBar(hud, force = false) {
        const top = Q.panelCache.resolve(hud, "hudTopBar", PANEL_ID_TOP_BAR, topBarLookup, force);
        if (hud === rosterHud && top !== rosterSnapshot.topBar) rosterCheckAt = 0;
        return top;
    }

    function getTopBarRosters(hud, force = false) {
        const owner = isAlive(hud) && (hud.id === "Hud" || hud.paneltype === "CitadelHud") ? hud : null;
        if (owner !== rosterHud) {
            rosterHud = owner;
            rosterRows = new WeakMap();
            rosterCheckAt = 0;
        }
        if (!owner) {
            rosterSnapshot = emptyRosters;
            return rosterSnapshot;
        }
        const now = Date.now();
        const refresh = force || rosterDirty;
        if (!refresh && now < rosterCheckAt) return rosterSnapshot;

        if (!rosterSources) {
            rosterSources = {
                teams: rosterResolver("TeamsContainer", []),
                rosters: ["TeamFriendly", "TeamEnemy"].map(id => rosterResolver("PlayersContainer", [id, "PlayerContents"]))
            };
        }
        const topBar = getTopBar(owner, force);
        const teamsPanel = rosterSources.teams.resolve(topBar, refresh);
        const teams = [];
        for (const resolver of rosterSources.rosters) {
            const roster = resolver.resolve(teamsPanel, refresh);
            if (!roster) continue;
            const team = directParent(directParent(roster));
            const players = [];
            const childCount = roster.GetChildCount ? roster.GetChildCount() : 0;
            for (let i = 0; i < childCount; i++) {
                const player = roster.GetChild(i);
                if (!isAlive(player) || player.paneltype !== "CitadelHudTopBarPlayer") continue;
                let slot = rosterRows.get(player);
                if (!slot || slot.roster !== roster) {
                    slot = { roster, details: null, refs: null };
                    rosterRows.set(player, slot);
                }
                const details = (!refresh && isAlive(slot.details))
                    ? slot.details
                    : _panelHelpers.findChild(player, "PlayerDetailsContainer");
                slot.details = details;
                if (!slot.refs || slot.refs.details !== details) slot.refs = { player, details };
                players.push(slot.refs);
            }
            teams.push({ team, roster, players });
        }
        const unchanged = rosterSnapshot !== emptyRosters && rosterSnapshot.topBar === topBar &&
            rosterSnapshot.teamsPanel === teamsPanel && rosterSnapshot.teams.length === teams.length &&
            teams.every(({ team, roster, players }, index) => {
                const previous = rosterSnapshot.teams[index];
                return previous.team === team && previous.roster === roster && previous.players.length === players.length &&
                    players.every((row, i) => row === previous.players[i]);
            });
        if (!unchanged) rosterSnapshot = { topBar, teamsPanel, teams };
        rosterCheckAt = now + 1000;
        rosterDirty = false;
        return rosterSnapshot;
    }

    // Only the row membership is shared. Each feature owns and releases its own children.
    function createTopBarPlayerFeature(ctx, updateRow, releaseRow, gate) {
        const P = Q.core.panel;
        const entries = new Map();
        let top = null, unsubscribe;

        function sync(next) {
            const bar = next?.teamsPanel ? next.topBar : null;
            if (top !== bar) {
                if (gate) P.setClass(top, gate, false);
                top = bar;
                if (gate) P.setClass(top, gate, true);
            }
            // Retire old bindings before writing. A surviving panel can move to another team.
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

        function update() {
            const root = P.findHud($.GetContextPanel());
            sync(!P.isAlive(root) || isInHideout(root) ? null : getTopBarRosters(root));
        }

        function refresh() {
            Q.core.hud.refreshRootClasses($.GetContextPanel());
            update();
        }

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

    function readTopBarSouls(row) {
        const P = Q.core.panel;
        const hero = P.findChild(row.details, "HeroContents");
        const box = P.findChildByClass(hero, "SoulsValueContainer");
        return P.readText(P.findChild(box, "SoulsValue"));
    }

    function invalidateStableHudCache() {
        rosterDirty = true;
        rosterCheckAt = 0;
        gunSource?.reset();
        if (rosterSources) {
            rosterSources.teams.reset();
            for (const resolver of rosterSources.rosters) resolver.reset();
        }
        _minimapHud = null;
        _minimapCache = null;
        _minimapNextCheckMs = 0;
        _lastStreetBrawlHud = null;
        Q.panelCache?.clear?.();
    }

    Q.core.EventBus?.on("engine:game_state_changed", invalidateStableHudCache);

    let _minimapHud = null;
    let _minimapCache = null;
    let _minimapNextCheckMs = 0;
    const EMPTY_MINIMAP = Object.freeze({
        host: null, persp: null, location: null, container: null,
        frame: null, nativeContainer: null, renderer: null, minimap: null
    });

    const getMinimapPanels = (root, force = false) => {
        const hud = findHud(root || $.GetContextPanel());
        if (!isAlive(hud)) {
            _minimapHud = null;
            _minimapCache = null;
            _minimapNextCheckMs = 0;
            return EMPTY_MINIMAP;
        }
        const now = Date.now();
        if (!force && hud === _minimapHud) {
            const map = _minimapCache;
            if (!map) {
                if (now < _minimapNextCheckMs) return EMPTY_MINIMAP;
            } else if (isAlive(map.host) &&
                (!map.location || isAlive(map.location)) &&
                (!map.container || isAlive(map.container)) &&
                (!map.frame || isAlive(map.frame)) &&
                (!map.nativeContainer || isAlive(map.nativeContainer)) &&
                (!map.renderer || isAlive(map.renderer)) &&
                ((map.renderer && map.location) || now < _minimapNextCheckMs)) {
                return map;
            }
        }
        _minimapHud = hud;
        const core = _panelHelpers.findChildByClass(hud, "HudCore");
        const gameplay = _panelHelpers.findChild(core, "gameplay_hud");
        const clamp = _panelHelpers.findChildByClass(gameplay, "clamp_width");
        const host = findWrappedChild(clamp, "QOLRateSrc_map", "minimap_persp");
        if (!isAlive(host)) {
            _minimapCache = null;
            _minimapNextCheckMs = now + 500;
            return EMPTY_MINIMAP;
        }
        const location = _panelHelpers.findChild(host, "minimap_location");
        const container = _panelHelpers.findChild(host, "minimap_container");
        const frame = _panelHelpers.findChild(container, "minimap_frame");
        const nativeContainer = _panelHelpers.findChild(container, "HudMinimapContainer");
        const renderer = _panelHelpers.findChild(nativeContainer, "hud_minimap");
        _minimapCache = { host, persp: host, location, container, frame, nativeContainer, renderer, minimap: renderer };
        _minimapNextCheckMs = renderer && location ? Infinity : now + 500;
        return _minimapCache;
    };

    const ensureMinimapOverlayAnchor = (root) => {
        const m = getMinimapPanels(root);
        return m ? (m.container || m.host) : null;
    };

    const ensurePanelClassCache = (cacheObj, panel) => {
        if (!cacheObj) return;
        if (cacheObj.panel !== panel) {
            cacheObj.panel = panel;
            cacheObj.values = {};
            cacheObj.pending = new Set();
        }
    };

    const setPanelClassCached = (panel, cacheObj, className, enabled) => {
        if (!isAlive(panel) || !cacheObj || !className) return false;
        ensurePanelClassCache(cacheObj, panel);
        const value = Boolean(enabled);
        if (!cacheObj.pending) cacheObj.pending = new Set();
        if (cacheObj.values[className] === value && !cacheObj.pending.has(className)) return false;
        // Track attempts for retirement too; a rejected call may have partially
        // mutated its native owner before returning or throwing.
        cacheObj.values[className] = value;
        cacheObj.pending.add(className);
        if (panel.SetHasClass(className, value) === false || panel.BHasClass(className) !== value) return false;
        cacheObj.pending.delete(className);
        return true;
    };

    const setPanelClassIfChanged = (panel, className, enabled) => {
        if (!isAlive(panel) || !className || !panel.SetHasClass) return false;
        const value = Boolean(enabled);
        if (panel.BHasClass && panel.BHasClass(className) === value) return false;
        panel.SetHasClass(className, value);
        return true;
    };

    const bridgePath = [{ id: "Hud", optional: true }, ...corePath];
    const quickbuyLookup = { ...coreLookup, retryMs: 1000, ownerPath: [...bridgePath, { id: "QOLRateSrc_low", optional: true }, "StatsAndModsContainer", "LowerLeft"] };
    const healthLookup = { ...coreLookup, retryMs: 1000, ownerPath: [...bridgePath, "gameplay_hud"] };
    let quickbuyHost = null, healthBridgeHost = null;
    const retiredQuickbuyHosts = new Set(), retiredHealthHosts = new Set();
    const quickbuyClasses = ["enhanced_quickbuy_active", "shop_click_to_notify_active"];

    const clearBridgeAttribute = (panel, name) => {
        try {
            if (panel.GetAttributeString(name, "") === "") return true;
            return panel.SetAttributeString(name, "") !== false && panel.GetAttributeString(name, "") === "";
        } catch (_) { return false; }
    };

    const releaseBridgeHosts = () => {
        for (const panel of retiredQuickbuyHosts) {
            if (!isAlive(panel)) { retiredQuickbuyHosts.delete(panel); continue; }
            for (const name of quickbuyClasses) _panelHelpers.setClass(panel, name, false);
            const cleared = clearBridgeAttribute(panel, "qol_enhanced_quickbuy_count");
            if (cleared && quickbuyClasses.every(name => !panel.BHasClass(name))) retiredQuickbuyHosts.delete(panel);
        }
        for (const panel of retiredHealthHosts) {
            if (!isAlive(panel) || clearBridgeAttribute(panel, "QOL_COLORED_HEALTHBAR")) retiredHealthHosts.delete(panel);
        }
    };

    const projectNativeBridges = (root, cfg, enhanced, notify, warning, force) => {
        const quickbuy = Q.panelCache.resolve(root, "quickbuy", "CitadelHudQuickbuy", quickbuyLookup, force);
        const health = Q.panelCache.resolve(root, "healthContainer", "health_and_abilities_container", healthLookup, force);
        if (quickbuy !== quickbuyHost) {
            if (isAlive(quickbuyHost)) retiredQuickbuyHosts.add(quickbuyHost);
            quickbuyHost = quickbuy;
        }
        if (health !== healthBridgeHost) {
            if (isAlive(healthBridgeHost)) retiredHealthHosts.add(healthBridgeHost);
            healthBridgeHost = health;
        }
        // A host can return before a failed release finishes; current ownership
        // must win over that retirement record.
        retiredQuickbuyHosts.delete(quickbuy); retiredHealthHosts.delete(health);
        releaseBridgeHosts();
        const count = enhanced ? Math.max(1, Math.min(6, Math.round(Number(cfg?.ENHANCED_QUICKBUY_COUNT) || 3))) : 3;
        for (const panel of [root, quickbuy]) {
            if (isAlive(panel) && QOL_UTILS.SafeGetAttribute(panel, "qol_enhanced_quickbuy_count", "") !== String(count)) {
                QOL_UTILS.SafeSetAttribute(panel, "qol_enhanced_quickbuy_count", String(count));
            }
        }
        if (isAlive(quickbuy)) {
            _panelHelpers.setClass(quickbuy, "enhanced_quickbuy_active", enhanced);
            _panelHelpers.setClass(quickbuy, "shop_click_to_notify_active", notify);
        }
        if (isAlive(health)) {
            const value = warning ? "1" : "0";
            if (QOL_UTILS.SafeGetAttribute(health, "QOL_COLORED_HEALTHBAR", "") !== value) {
                QOL_UTILS.SafeSetAttribute(health, "QOL_COLORED_HEALTHBAR", value);
            }
        }
    };

    const hasGlobalCombatSignal = panel => _panelHelpers.hasClassToken(panel, "gInCombat");
    const isCombatSignalActive = (root, sources) => {
        const hud = findHud(root || $.GetContextPanel());
        if (!isAlive(hud)) return false;
        if (hasGlobalCombatSignal(hud)) return true;
        // Native active-player stats and unit indicators listen to gInCombat.
        // Our static listener remains available while the shop is absent.
        const hasSources = sources && typeof sources === "object";
        const core = hasSources ? sources.core : _panelHelpers.findChildByClass(hud, "HudCore");
        if (hasGlobalCombatSignal(core)) return true;
        const listener = _panelHelpers.findChild(core, "QOLCombatStateListener");
        if (hasGlobalCombatSignal(listener)) return true;
        const gameplay = hasSources ? sources.gameplay : _panelHelpers.findChild(core, "gameplay_hud");
        // Native announcements apply gInCombat to the listener's owner.
        const announcements = _panelHelpers.findChild(gameplay, "CitadelHudGameAnnouncements");
        if (hasGlobalCombatSignal(announcements)) return true;
        const shop = _panelHelpers.findChild(core, "CitadelHudHeroShop");
        if (isAlive(shop) && shop.BHasClass("inCombat")) return true;
        const nav = _panelHelpers.findChild(_panelHelpers.findChild(shop, "Shop"), "NavPanel");
        const alertPanel = _panelHelpers.findChild(nav, "InCombatAlert");
        try {
            if (isAlive(alertPanel) && alertPanel.BHasClass("Visible")) return true;
            for (const panel of [root, hud]) if (isAlive(panel) && (panel.BHasClass("InCombat") || panel.BHasClass("in_combat"))) return true;
        } catch (_) {}
        return false;
    };

    const hasClassInHierarchy = QOL_UTILS.HasClassInHierarchy;

    const findAncestorWithClass = QOL_UTILS.FindAncestorWithClass;

    const resolvePassiveCooldownMode = (cfg) => {
        const masterEnabled = Number(cfg?.ENABLE_PASSIVE_COOLDOWN) === 1;
        if (!masterEnabled) return "default";
        const advancedModeEnabled = Number(cfg?.ENABLE_OLD_ITEM_COOLDOWNS) !== 1;
        return advancedModeEnabled ? "advanced" : "basic";
    };

    const isPassiveCooldownBasicMode = (mode) => mode === "basic";

    const tryReadAccountIdFromKnownPartyPath = (root) => {
        if (!root) return "";
        const partyContainer = _panelHelpers.findChild(findHud(root), "CitadelPartyContainer");
        const party = _panelHelpers.findChild(partyContainer, "CitadelParty");
        const list = _panelHelpers.findChildByClass(party, "PartyList");
        const localPlayer = _panelHelpers.findChild(list, "LocalPlayer");
        const avatar = _panelHelpers.findChild(localPlayer, "AvatarImage");
        if (!avatar) return "";
        if (typeof Q.readAccountIdFromPanel === "function") return Q.readAccountIdFromPanel(avatar);
        try {
            const parsed = avatar.text || avatar.accountid || avatar.account_id || "";
            return String(parsed || "");
        } catch (_) {
            return "";
        }
    };

    const getAccountIdForBuildCategoryPayload = (root) => {
        return tryReadAccountIdFromKnownPartyPath(root);
    };

    const updateReloadCircleExceptionState = (root, cfg) => {
        const hideReloadCircleEnabled = Number(cfg?.ENABLE_HIDE_RELOAD_CIRCLE) === 1;
        const state = coreClassState;
        if (!hideReloadCircleEnabled) {
            setPanelClassCached(root, state.rootClassCache, "hide_reload_circle_exception_active", false);
            return;
        }

        const activeReloadBar = resolveCachedPanel(root, "activeReloadProgressBar", "active_reload_progress_bar");

        const exceptionActive = !!activeReloadBar && hasClassInHierarchy(activeReloadBar, "has_active_reload") &&
            (root?.BHasClass?.("attack_delayed") || hasClassInHierarchy(activeReloadBar, "attack_delayed")) &&
            (root?.BHasClass?.("reloading") || hasClassInHierarchy(activeReloadBar, "reloading"));
        setPanelClassCached(root, state.rootClassCache, "hide_reload_circle_exception_active", exceptionActive);
    };

    const getPanelClassTokens = (panel) => {
        if (!isAlive(panel)) return [];
        try {
            if (typeof panel.GetClasses === "function") {
                return String(panel.GetClasses() || "").split(/\s+/).filter(Boolean);
            }
        } catch (_) {}
        return [];
    };

    const panelHasClassToken = (panel, token) => {
        if (!isAlive(panel) || !token) return false;
        try {
            return typeof panel.BHasClass === "function" && panel.BHasClass(token);
        } catch (_) {
            return false;
        }
    };

    const getHighestRejuvChargeTokenOnPanel = (panel) => {
        if (!isAlive(panel)) return 0;
        // Valve styles the side with RejuvCount_N and its child .rejuvIcon.
        for (let count = 4; count > 0; count--) {
            if (panel.BHasClass(`RejuvCount_${count}`)) return count;
        }
        return 0;
    };

    // Runtime release values for centrally projected feature presentation.
    // These are transient native/CSS fallbacks, never setting defaults or config writes.
    const presentationRelease = [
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
        ["ql_heroshop", { ENABLE_HERO_SCENE_PANEL: 0, ENABLE_SHOP_STATS: 1, ENABLE_SIMPLIFY_SHOP: 0, ENABLE_SIMPLIFY_ITEMS: 0,
            ENABLE_ENHANCED_QUICKBUY: 0, ENABLE_QUICKBUY_CLICK_TO_NOTIFY: 0, DISABLE_QUICK_BUY: 0 }],
        ["ql_target_shapes", { ENABLE_RED_DIAMOND: 0, ENABLE_IMPROVED_HINT: 0 }],
        ["ql_damage_report", { DISABLE_DAMAGE_REPORT: 0 }],
        ["ql_damage_numbers", { ENABLE_CLEAN_DAMAGE_INDICATORS: 0, ENABLE_HIDE_SMALL_NUMBERS: 0,
            ENABLE_HIDE_TROOPER_DAMAGE: 0, ENABLE_DAMAGE_FOUNTAIN: 0, ENABLE_CUMULATIVE_DMG: 1 }],
        ["ql_ability_icons", { ENABLE_CLEAN_STACKS: 0, ENABLE_HIDE_ABILITY_SUGGESTION: 0, ENABLE_HIDE_COSMETIC_ABILITY: 0, ENABLE_SIMPLIFY_ABILITY_ICONS: 0 }],
        ["ql_disabled_abilities", { ENABLE_BETTER_DISABLED_ABILITIES: 0 }],
        ["ql_cast_failed_hint", { ENABLE_HIDE_FAILED_HINT: 0 }],
        ["ql_nicknames", { ENABLE_NICKNAMES: 0 }],
        ["ql_minimap_runtime", { MINIMAL_MINIMAP: 0, ENABLE_MINIMAP_ELEVATION_MARKERS: 0 }],
        ["ql_ui_controls", { SUPPORT_16_10: 0, SUPPORT_4_3: 0, ENABLE_HUD_SHIFT: 0,
            ENABLE_CENTER_ESC: 0, ENABLE_CENTER_FRIENDS_LIST: 0,
            ENABLE_HIDE_TESTING_TOOLS: 0, ENABLE_HIDE_BEHAVIOR_SUMMARY: 0, ENABLE_LEGACY_COOLDOWNS: 0 }]
    ];
    const presentationConfig = cfg => {
        const registry = Q.core.FeatureRegistry;
        if (!registry?.isPresentationAvailable) return cfg;
        let result = cfg;
        for (const [id, release] of presentationRelease) {
            if (registry.isPresentationAvailable(id)) continue;
            if (result === cfg) result = { ...cfg };
            Object.assign(result, release);
        }
        return result;
    };

    /** Root CSS synchronization uses accepted config plus transient owner availability. */
    const applyRootClasses = (root, cfg, nowMsLoop, hideoutConnected) => {
        if (!root) return false;
        cfg = presentationConfig(cfg);
        const state = coreClassState;
        if (state.rootClassCache.panel !== root) {
            state.coreRootStaticSig = "";
            state.lastFountainClass = null;
        }
        bindClassOwner(state.rootClassCache, root);
        releaseRetiredClasses();

        const redDiamondEnabled = (typeof QOL !== "undefined" && QOL.utils?.IsCfgEnabled)
            ? QOL.utils.IsCfgEnabled(cfg, "ENABLE_RED_DIAMOND")
            : (Number(cfg?.ENABLE_RED_DIAMOND) === 1);
        const hideTestingTools = Number(cfg?.ENABLE_HIDE_TESTING_TOOLS) === 1;
        const healthbarType = (typeof QOL !== "undefined" && QOL.normalizeHealthbarTypeValue)
            ? QOL.normalizeHealthbarTypeValue(cfg?.HEALTHBAR_TYPE)
            : (Math.round(Number(cfg?.HEALTHBAR_TYPE)) || 0);
        const minimalistHealthbarEnabled = healthbarType === 1;
        const fgHealthbarEnabled = healthbarType === 2;
        const klutzHealthbarEnabled = healthbarType === 3;
        const budhudHealthbarEnabled = healthbarType === 4;
        const minecraftHealthbarEnabled = healthbarType === 5;
        const enemyV2EnhancedEnabled = false;
        const colorWarningEnabled = isColorWarningEnabled(cfg);
        const cleanStacksEnabled = Number(cfg?.ENABLE_CLEAN_STACKS) === 1;
        const compassEnabled = Number(cfg?.ENABLE_COMPASS) === 1;
        const compassSpeedEnabled = Number(cfg?.ENABLE_COMPASS_SPEED) === 1;
        // Only unclamp the verified native reticle ancestors while geometry is
        // customized. Radial clipping belongs to their progress-bar children.
        const available = id => !Q.core.FeatureRegistry?.isPresentationAvailable || Q.core.FeatureRegistry.isPresentationAvailable(id);
        const moved = keys => keys.some(key => Number.isFinite(Number(cfg?.[key])) && Number(cfg[key]) !== 0);
        const freeReticlePlacement = (available("ql_ammo") && (
            moved(["AMMO_PANEL_X_OFFSET", "AMMO_PANEL_Y_OFFSET", "AMMO_CURRENT_X_OFFSET", "AMMO_CURRENT_Y_OFFSET", "AMMO_MAX_X_OFFSET", "AMMO_MAX_Y_OFFSET",
                "AMMO_VISUAL_X_OFFSET", "AMMO_VISUAL_Y_OFFSET"]) ||
            ["AMMO_HUD_SCALE", "AMMO_CURRENT_SCALE", "AMMO_TOTAL_SCALE", "AMMO_VISUAL_SCALE"].some(key => cfg?.[key] != null && Number(cfg[key]) !== 100)
        )) || (available("ql_reload_cooldown") && Number(cfg?.ENABLE_RELOAD_COOLDOWN) === 1 &&
            moved(["RELOAD_COOLDOWN_X_OFFSET", "RELOAD_COOLDOWN_Y_OFFSET"]));
        const freeQuickbuyPlacement = available("ql_presentation_scale") && (
            moved(["QUICKBUY_X_OFFSET", "QUICKBUY_Y_OFFSET"]) ||
            (cfg?.QUICKBUY_SCALE != null && Number(cfg.QUICKBUY_SCALE) !== 100));
        const freeInventoryPlacement = (available("ql_items") && moved(["ITEMS_X_OFFSET", "ITEMS_Y_OFFSET"])) ||
            (available("ql_souls") && moved(["SOULS_X_OFFSET", "SOULS_Y_OFFSET"])) ||
            (available("ql_presentation_scale") && ["ITEMS_SCALE", "SOULS_SCALE"].some(key => cfg?.[key] != null && Number(cfg[key]) !== 100));

        const staticSig = [
            freeReticlePlacement,
            freeQuickbuyPlacement,
            freeInventoryPlacement,
            hideoutConnected ? 1 : 0,
            cfg?.ENABLE_AMMO_STATUS,
            cfg?.ENABLE_HIDE_MAGAZINE,
            cfg?.ENABLE_HIDE_AMMO_ALL,
            cfg?.ENABLE_HIDE_RELOAD_ICON,
            cfg?.ENABLE_HIDE_RELOAD_CIRCLE,
            redDiamondEnabled ? 1 : 0,
            cfg?.ENABLE_IMPROVED_HINT,
            cfg?.ENABLE_ZIP_BOOST,
            cfg?.ENABLE_UNSECURED_SOUL_TIMER,
            cfg?.ENABLE_CENTER_ESC,
            cfg?.ENABLE_CENTER_FRIENDS_LIST,
            cfg?.ENABLE_LEGACY_COOLDOWNS,
            cfg?.ENABLE_MINIMALISTIC_PAUSE,
            hideTestingTools ? 1 : 0,
            cfg?.ENABLE_SPECIALS,
            cfg?.ENABLE_HERO_SCENE_PANEL,
            cfg?.ENABLE_HIDE_FAILED_HINT,
            cfg?.ENABLE_HIDE_ABILITY_SUGGESTION,
            cfg?.ENABLE_HIDE_COSMETIC_ABILITY,
            cfg?.ENABLE_SIMPLIFY_ABILITY_ICONS,
            cfg?.ENABLE_BETTER_DISABLED_ABILITIES,
            cfg?.ENABLE_HIDE_BEHAVIOR_SUMMARY,
            cfg?.ENABLE_BUFF_HUD,
            cfg?.ENABLE_REJUV_HUD,
            cfg?.ENABLE_MINIMAP_BUFF_TIMER,
            cfg?.ENABLE_MINIMAP_REJUV_TIMER,
            healthbarType,
            minecraftHealthbarEnabled ? 1 : 0,
            Number(cfg?.ENABLE_MINECRAFT_HEALTH_NUMBERS),
            colorWarningEnabled ? 1 : 0,
            cleanStacksEnabled ? 1 : 0,
            compassEnabled ? 1 : 0,
            cfg?.ENABLE_SIMPLIFY_COMPASS,
            cfg?.ENABLE_ULT_COOLDOWNS,
            cfg?.ENABLE_KEYBOARD_OVERLAY,
            cfg?.ENABLE_FULL_KEYBOARD_LAYOUT,
            cfg?.MINIMAL_MINIMAP,
            cfg?.ENABLE_MINIMAP_ELEVATION_MARKERS,
            cfg?.DISABLE_DAMAGE_REPORT,
            cfg?.DISABLE_QUICK_BUY,
            cfg?.ENABLE_ENHANCED_QUICKBUY,
            cfg?.ENHANCED_QUICKBUY_COUNT,
            cfg?.ENABLE_QUICKBUY_CLICK_TO_NOTIFY,
            cfg?.ENABLE_SHOP_ITEM_NOTIFICATIONS,
            cfg?.ENABLE_HERO_PURCHASE_POPUPS,
            cfg?.ENABLE_SHOP_RECENT_PURCHASES,
            cfg?.RECENT_PURCHASES_QUICK_MAX,
            cfg?.RECENT_PURCHASES_QUICK_DISPLAY_SEC,
            cfg?.RECENT_PURCHASES_QUICK_OPACITY,
            cfg?.RECENT_PURCHASES_PANEL_OPACITY,
            cfg?.ENABLE_HUD_SHIFT,
            cfg?.SUPPORT_16_10,
            cfg?.SUPPORT_4_3,
            cfg?.ACTIVE_PRESET_NAME,
            cfg?.ENABLE_BETTER_UNSECURED,
            cfg?.ENABLE_OBJ_DMG,
            cfg?.ENABLE_OBJ_MAP,
            cfg?.ENABLE_URN_DIFF,
            cfg?.ENABLE_URN_TIMER,
            cfg?.ENABLE_MISSING_HERO,
            cfg?.ENABLE_NICKNAMES,
            cfg?.DISABLE_PLAYER_NAME_BLUR,
            cfg?.ENABLE_CUMULATIVE_DMG,
            cfg?.ENABLE_CLEAN_DAMAGE_INDICATORS,
            cfg?.ENABLE_DAMAGE_FOUNTAIN,
            cfg?.DAMAGE_FOUNTAIN_SIZE,
            cfg?.ENABLE_HIDE_SMALL_NUMBERS,
            cfg?.ENABLE_HIDE_TROOPER_DAMAGE,
            cfg?.ENABLE_SHOP_STATS,
            cfg?.ENABLE_SIMPLIFY_SHOP,
            cfg?.ENABLE_SIMPLIFY_ITEMS
        ].join("|");

        const shouldApplyStaticClasses =
            state.coreRootStaticSig !== staticSig ||
            !state.rootClassCache ||
            state.rootClassCache.panel !== root;

        const legacyCooldownsEnabled = Number(cfg?.ENABLE_LEGACY_COOLDOWNS) === 1;
        const enhancedQuickbuyEnabled = Number(cfg?.ENABLE_ENHANCED_QUICKBUY) === 1 && Number(cfg?.DISABLE_QUICK_BUY) !== 1;
        const quickbuyClickToNotifyEnabled = Number(cfg?.ENABLE_QUICKBUY_CLICK_TO_NOTIFY) === 1 && Number(cfg?.DISABLE_QUICK_BUY) !== 1;
        const shopRecentPurchasesEnabled = Number(cfg?.ENABLE_SHOP_RECENT_PURCHASES) === 1;
        const shopRecentPurchasesRedux = Number(cfg?.ENABLE_HERO_PURCHASE_POPUPS) === 1;

        if (shouldApplyStaticClasses) {
            const rc = state.rootClassCache;
            const notDevTestMode = cfg?.QOLLOCK_DEV_CORE_ROOT_TEST_MODE !== 1;

            const staticRules = [
                ["qol_free_reticle_placement", freeReticlePlacement],
                ["qol_free_quickbuy_placement", freeQuickbuyPlacement],
                ["qol_free_inventory_placement", freeInventoryPlacement],
                ["hide_ammo_custom", cfg?.ENABLE_AMMO_STATUS === 0],
                ["hide_magazine_active", cfg?.ENABLE_HIDE_MAGAZINE === 1],
                ["hide_current_ammo_active", cfg?.ENABLE_HIDE_AMMO_ALL === 1],
                ["hide_reload_icon_active", cfg?.ENABLE_HIDE_RELOAD_ICON === 1],
                ["hide_reload_circle_active", cfg?.ENABLE_HIDE_RELOAD_CIRCLE === 1],
                ["improved_hint_active", Number(cfg?.ENABLE_IMPROVED_HINT) === 1],
                ["zip_boost_active", false],
                ["zip_boost_overlay_active", cfg?.ENABLE_ZIP_BOOST === 1 && !hideoutConnected],
                ["unsecured_souls_overlay_active", Number(cfg?.ENABLE_UNSECURED_SOUL_TIMER) === 1 && !hideoutConnected],
                ["center_esc_active", cfg?.ENABLE_CENTER_ESC === 1],
                ["center_friends_list_active", Number(cfg?.ENABLE_CENTER_FRIENDS_LIST) === 1],
                ["legacy_cooldowns_active", legacyCooldownsEnabled],
                ["minimal_pause_active", Number(cfg?.ENABLE_MINIMALISTIC_PAUSE) === 1],
                ["hide_testing_tools_active", hideTestingTools],
                ["specials_active", cfg?.ENABLE_SPECIALS === 1],
                ["hero_scene_panel_visible", cfg?.ENABLE_HERO_SCENE_PANEL === 1],
                ["hide_failed_hint_active", notDevTestMode && cfg?.ENABLE_HIDE_FAILED_HINT === 1],
                ["hide_ability_suggestion_active", cfg?.ENABLE_HIDE_ABILITY_SUGGESTION === 1],
                ["hide_cosmetic_ability_active", notDevTestMode && cfg?.ENABLE_HIDE_COSMETIC_ABILITY === 1],
                ["simplify_ability_icons_active", notDevTestMode && cfg?.ENABLE_SIMPLIFY_ABILITY_ICONS === 1],
                ["better_disabled_abilities_active", Number(cfg?.ENABLE_BETTER_DISABLED_ABILITIES) === 1],
                ["hide_behavior_summary_active", cfg?.ENABLE_HIDE_BEHAVIOR_SUMMARY === 1],
                ["buff_hud_disabled", Number(cfg?.ENABLE_BUFF_HUD) !== 1],
                ["rejuv_hud_disabled", Number(cfg?.ENABLE_REJUV_HUD) !== 1],
                ["minimap_buff_timer_disabled", Number(cfg?.ENABLE_MINIMAP_BUFF_TIMER) !== 1],
                ["minimap_rejuv_timer_disabled", Number(cfg?.ENABLE_MINIMAP_REJUV_TIMER) !== 1],
                ["minimalist_healthbar_active", minimalistHealthbarEnabled],
                ["fg_healthbar_active", fgHealthbarEnabled],
                ["klutz_healthbar_active", klutzHealthbarEnabled],
                ["budhud_healthbar_active", budhudHealthbarEnabled],
                ["minecraft_healthbar_active", minecraftHealthbarEnabled],
                ["minecraft_health_numbers_disabled", minecraftHealthbarEnabled && Number(cfg?.ENABLE_MINECRAFT_HEALTH_NUMBERS) !== 1],
                ["enemy_v2_enhanced_active", enemyV2EnhancedEnabled],
                ["enemy_v2_enhanced_off", !enemyV2EnhancedEnabled],
                ["colored_healthbar_active", colorWarningEnabled && healthbarType === 0],
                ["clean_stacks_active", cleanStacksEnabled && !minecraftHealthbarEnabled],
                ["clean_stacks_inactive", false],
                ["compass_active", compassEnabled],
                ["simplify_compass_active", cfg?.ENABLE_SIMPLIFY_COMPASS === 1],
                ["ult_cooldowns_active", cfg?.ENABLE_ULT_COOLDOWNS === 1],
                ["keyboard_overlay_active", cfg?.ENABLE_KEYBOARD_OVERLAY === 1],
                ["keyboard_overlay_full_active", cfg?.ENABLE_FULL_KEYBOARD_LAYOUT === 1],
                ["minimalist_minimap_active", cfg?.MINIMAL_MINIMAP === 1],
                ["qol_minimap_elevation_markers_active", Number(cfg?.ENABLE_MINIMAP_ELEVATION_MARKERS) === 1],
                ["disable_damage_report_active", notDevTestMode && cfg?.DISABLE_DAMAGE_REPORT === 1],
                ["disable_quick_buy_active", cfg?.DISABLE_QUICK_BUY === 1],
                ["hud_shift_active", cfg?.ENABLE_HUD_SHIFT === 1],
                ["support_16_10_active", cfg?.SUPPORT_16_10 === 1],
                ["support_4_3_active", cfg?.SUPPORT_4_3 === 1],
                ["better_unsecured_active", cfg?.ENABLE_BETTER_UNSECURED === 1],
                ["obj_dmg_disabled", cfg?.ENABLE_OBJ_DMG === 0],
                ["obj_map_disabled", cfg?.ENABLE_OBJ_MAP === 0],
                ["urn_diff_disabled", Number(cfg?.ENABLE_URN_DIFF) !== 1],
                ["rift_timer_disabled", cfg?.ENABLE_URN_TIMER === 0],
                ["missing_hero_disabled", cfg?.ENABLE_MISSING_HERO === 0],
                ["nicknames_active", Number(cfg?.ENABLE_NICKNAMES) === 1],
                ["disable_player_name_blur_active", Number(cfg?.DISABLE_PLAYER_NAME_BLUR) === 1],
                ["cumulative_dmg_disabled", cfg?.ENABLE_CUMULATIVE_DMG === 0],
                ["clean_damage_indicators_active", Number(cfg?.ENABLE_CLEAN_DAMAGE_INDICATORS) === 1],
                ["damage_fountain_active", cfg?.ENABLE_DAMAGE_FOUNTAIN === 1],
                ["hide_small_numbers_active", cfg?.ENABLE_HIDE_SMALL_NUMBERS === 1],
                ["hide_trooper_damage_active", cfg?.ENABLE_HIDE_TROOPER_DAMAGE === 1],
                ["shop_stats_disabled", cfg?.ENABLE_SHOP_STATS === 0],
                ["simplify_shop_active", cfg?.ENABLE_SIMPLIFY_SHOP === 1],
                ["simplify_items_active", cfg?.ENABLE_SIMPLIFY_ITEMS === 1],
                ["enhanced_quickbuy_active", enhancedQuickbuyEnabled],
                ["shop_click_to_notify_active", quickbuyClickToNotifyEnabled],
                ["shop_recent_purchases_active", shopRecentPurchasesEnabled],
                ["shop_recent_purchases_redux", shopRecentPurchasesRedux],
                ["shop_item_notifications_active", Number(cfg?.ENABLE_SHOP_ITEM_NOTIFICATIONS) === 1]
            ];

            setPanelClassCached(root, rc, "red_diamond_active", redDiamondEnabled);

            for (const [cls, active] of staticRules) {
                setPanelClassCached(root, rc, cls, active);
            }

            // Retry rejected removals even across further setting changes.
            for (const name of rc.pending) {
                if (name.startsWith("damage_fountain_scale_") && rc.values[name] === false) {
                    setPanelClassCached(root, rc, name, false);
                }
            }
            // Quantize to 5% steps (50..300) matching the compressed CSS rules.
            const rawFountainPct = cfg?.ENABLE_DAMAGE_FOUNTAIN === 1
                ? Math.round(QOL.settings.readNumber("DAMAGE_FOUNTAIN_SIZE", cfg?.DAMAGE_FOUNTAIN_SIZE) * 100) : 100;
            const fountainPercent = Math.max(50, Math.min(300, Math.round(rawFountainPct / 5) * 5));
            const targetFountainClass = (fountainPercent !== 100) ? "damage_fountain_scale_" + fountainPercent : null;

            if (state.lastFountainClass && state.lastFountainClass !== targetFountainClass) {
                setPanelClassCached(root, rc, state.lastFountainClass, false);
            }
            if (targetFountainClass) {
                setPanelClassCached(root, rc, targetFountainClass, true);
            }
            state.lastFountainClass = targetFountainClass;

            state.coreRootStaticSig = rc.pending.size ? "" : staticSig;
        }

        arrangeHud(root);
        projectNativeBridges(root, cfg, enhancedQuickbuyEnabled, quickbuyClickToNotifyEnabled, colorWarningEnabled, shouldApplyStaticClasses);

        if (Number(cfg?.ENABLE_HIDE_RELOAD_CIRCLE) === 1 || shouldApplyStaticClasses || state.rootClassCache.values.hide_reload_circle_exception_active) {
            updateReloadCircleExceptionState(root, cfg);
        }

        // Project onto the current first owner even while a retired sibling remains live.
        const abilitiesContainer = getAbilitiesContainer(findHud(root), true);
        const previousAbilities = state.abilitiesClassCache?.panel;
        if (previousAbilities !== abilitiesContainer) abilitiesClassSig = null;
        bindClassOwner(state.abilitiesClassCache, abilitiesContainer);
        releaseRetiredClasses();
        const nextAbilitiesClassSig = String(cleanStacksEnabled && !minecraftHealthbarEnabled);
        if (abilitiesContainer && abilitiesClassSig !== nextAbilitiesClassSig) {
            setPanelClassCached(abilitiesContainer, state.abilitiesClassCache, "clean_stacks_active", cleanStacksEnabled && !minecraftHealthbarEnabled);
            setPanelClassCached(abilitiesContainer, state.abilitiesClassCache, "clean_stacks_inactive", false);
            abilitiesClassSig = state.abilitiesClassCache.pending.size ? null : nextAbilitiesClassSig;
        }

        return redDiamondEnabled;
    };

    Q.core.hud = {
        findHud,
        isInHideout,
        isStreetBrawl,
        isHudClassActive,
        isScoreboardOpen,
        readHudLifeState,
        ensureTopBarGated,
        ensurePanelClassCache,
        setPanelClassCached,
        setPanelClassIfChanged,
        isCombatSignalActive,
        findLowerLeft,
        findGold,
        getGunData,
        getAbilitiesContainer,
        getTopBar,
        getTopBarRosters,
        createTopBarPlayerFeature,
        readTopBarSouls,
        getMinimapPanels,
        applyRootClasses,
        refreshRootClasses: (root) => {
            const target = root || findHud();
            const cfg = Q.core.ConfigStore ? Q.core.ConfigStore.view() : {};
            return applyRootClasses(target, cfg, QOL_UTILS.PerfNowMs(), isInHideout(target));
        },
        getPanelClassTokens,
        panelHasClassToken,
        getHighestRejuvChargeTokenOnPanel,
        isHudVisibleForTopBarRuntime,
        isGameplayHudShown,
        findShownGameplayHud,
        isColorWarningEnabled,
        updateReloadCircleExceptionState,
        resolvePassiveCooldownMode,
        isPassiveCooldownBasicMode,
        hasClassInHierarchy,
        findAncestorWithClass,
        tryReadAccountIdFromKnownPartyPath,
        getAccountIdForBuildCategoryPayload,
        isClassActive: (className) => isHudClassActive(null, className),
        isConnectedToHideout: isInHideout,
        resolveCachedPanel,
        ensureMinimapOverlayAnchor,
        PANEL_ID_GAMEPLAY_HUD,
        PANEL_ID_TOP_BAR,
        PANEL_ID_GOLD_AP_CONTAINER
    };
    Q.core.Hud = Q.core.hud;

    // Backward compat: alias on PanelHelpers if not already present
    if (Q.ui && Q.ui.PanelHelpers) {
        Q.ui.PanelHelpers.findHud = findHud;
    }
    if (Q.core.panel) {
        Q.core.panel.findHud = findHud;
    }

    // Direct backward compat on QOL root
    Q.findHud = findHud;
    Q.isInHideout = isInHideout;
    Q.isConnectedToHideout = isInHideout;
    Q.isClassActive = (className) => isHudClassActive(null, className);
    Q.isHudClassActive = isHudClassActive;
    Q.isStreetBrawlModeActive = isStreetBrawl;
    Q.applyCoreLoopRootClassesAndState = applyRootClasses;
    Q.resolveCachedPanel = resolveCachedPanel;
    Q.ensureMinimapOverlayAnchor = ensureMinimapOverlayAnchor;
    Q.setPanelClassCached = setPanelClassCached;
    Q.setPanelClassIfChanged = setPanelClassIfChanged;
    Q.updateReloadCircleExceptionState = updateReloadCircleExceptionState;
    Q.getPanelClassTokens = getPanelClassTokens;
    Q.panelHasClassToken = panelHasClassToken;
    Q.getHighestRejuvChargeTokenOnPanel = getHighestRejuvChargeTokenOnPanel;
    Q.isHudVisibleForTopBarRuntime = isHudVisibleForTopBarRuntime;
    Q.isColorWarningEnabled = isColorWarningEnabled;
    Q.isCombatSignalActive = isCombatSignalActive;
    Q.resolvePassiveCooldownMode = resolvePassiveCooldownMode;
    Q.isPassiveCooldownBasicMode = isPassiveCooldownBasicMode;
    Q.hasClassInHierarchy = hasClassInHierarchy;
    Q.findAncestorWithClass = findAncestorWithClass;
    Q.tryReadAccountIdFromKnownPartyPath = tryReadAccountIdFromKnownPartyPath;
    Q.getAccountIdForBuildCategoryPayload = getAccountIdForBuildCategoryPayload;
    Q.panelIdTopBar = PANEL_ID_TOP_BAR;
    Q.panelIdGoldApContainer = PANEL_ID_GOLD_AP_CONTAINER;

    Q.core.EventBus?.on("feature:presentation_changed", () => {
        if (!_minimapCache) _minimapNextCheckMs = 0;
        Q.core.hud.refreshRootClasses();
    });

    $.Msg("[QOLLock] core/ql_hud: attached to QOL.core.hud");
})();
