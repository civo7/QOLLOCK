// Sources: hud.xml > .HudCore > CitadelHudHeroShop > Shop > NavPanel;
// the native player badge and the hero label bound on that player.
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const S = Q.core.Scheduler;
    const SHORT_HISTORY_LIMIT = 16;
    const FADE_SEC = 0.4;
    const QUICK_ROW_SCALE = 0.75;
    // CSS baselines, not persistent setting defaults.
    const SHOP_SCALE = 130;
    const SCOREBOARD_SCALE = 85;
    const PURCHASE_CLASSES = [
        "isTier1Purchase", "isTier2Purchase", "isTier3Purchase", "isTier4Purchase",
        "isWeaponPurchase", "isArmorPurchase", "isTechPurchase", "isTeam1Purchase", "isTeam2Purchase"
    ];
    const FILTERS = [
        { id: "Tier1Toggle", label: "T1", group: "tier", purchaseClass: "isTier1Purchase" },
        { id: "Tier2Toggle", label: "T2", group: "tier", purchaseClass: "isTier2Purchase" },
        { id: "Tier3Toggle", label: "T3", group: "tier", purchaseClass: "isTier3Purchase" },
        { id: "Tier4Toggle", label: "T4", group: "tier", purchaseClass: "isTier4Purchase" },
        { id: "Team1OnlyToggle", label: "Hidden King", group: "team", spectator: true, purchaseClass: "isTeam1Purchase" },
        { id: "Team2OnlyToggle", label: "Archmother", group: "team", spectator: true, purchaseClass: "isTeam2Purchase" },
        { id: "MyTeamToggle", label: "My Team", group: "team", spectator: false, localTeam: true },
        { id: "EnemyTeamToggle", label: "Enemy Team", group: "team", spectator: false, localTeam: false }
    ];
    const enabled = value => Number(value) === 1;
    const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const scale = value => number(value, 1) > 0 ? number(value, 1) : 1;
    const opacity = value => Q.utils.NormalizeOpacityNumber(value, 1);
    const PURCHASE_TEXT_PARTS = ["recentModPurchaseName", "recentTimePurchased", "recentModPurchaserHero"];
    const PURCHASE_SHOP_PARTS = ["recentModPurchaseName", "mod_icon"];
    const PURCHASE_ALL_PARTS = [...PURCHASE_TEXT_PARTS, "mod_icon"];
    const rowPartsCache = new WeakMap();
    function purchaseParts(row, shop, notifications, slots) {
        const names = shop ? (notifications ? PURCHASE_ALL_PARTS : PURCHASE_SHOP_PARTS) : PURCHASE_TEXT_PARTS;
        let cached = rowPartsCache.get(row);
        if (!cached) {
            cached = {};
            rowPartsCache.set(row, cached);
        }
        const parts = {};
        let remaining = names.length;
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            const prev = cached[name];
            if (prev && P.isAlive(prev) && (prev.GetParent() === row || P.isWithin(prev, row)) && prev.BHasClass(name)) {
                parts[name] = prev;
                remaining--;
            }
        }
        if (remaining === 0) return parts;
        const count = row.GetChildCount();
        // Keep only slot hints; native rows can replace a live leaf in-place.
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            if (parts[name]) continue;
            const slot = slots[name];
            if (slot === undefined || slot >= count) continue;
            const child = row.GetChild(slot);
            if (P.hasClassToken(child, name)) {
                parts[name] = cached[name] = child;
                if (--remaining === 0) return parts;
            }
        }
        for (let i = 0; i < count; i++) {
            const child = row.GetChild(i);
            if (!P.isAlive(child)) continue;
            for (let j = 0; j < names.length; j++) {
                const name = names[j];
                if (parts[name] || !child.BHasClass(name)) continue;
                parts[name] = cached[name] = child;
                slots[name] = i;
                if (--remaining === 0) return parts;
            }
        }
        // Older nested layouts are still scoped to the current purchase row.
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            if (!parts[name]) {
                const found = row.FindChildrenWithClassTraverse(name)[0] || null;
                parts[name] = found;
                if (found) cached[name] = found;
            }
        }
        return parts;
    }
    const belongsTo = (panel, owner) => P.isWithin(panel, owner);
    function icons() {
        return Q.recentPurchasesIcons || (typeof MOD_ICONS !== "undefined" ? MOD_ICONS : {});
    }
    function heroPortrait(name) {
        const image = typeof HERO_IMAGES !== "undefined" ? HERO_IMAGES[name] : null;
        return typeof image === "string" ? image : "";
    }
    Q.core.FeatureRegistry.register({
        id: "ql_recent_purchases", enabledByDefault: false,
        enableKeys: ["ENABLE_SHOP_RECENT_PURCHASES", "ENABLE_SHOP_ITEM_NOTIFICATIONS", "ENABLE_HERO_PURCHASE_POPUPS"],
        settings: [
            ...QOL.presentation.stateSettings("ql_recent_purchases"),
            { key: "ENABLE_SHOP_RECENT_PURCHASES", type: "toggle" },
            { key: "ENABLE_SHOP_ITEM_NOTIFICATIONS", type: "toggle" },
            { key: "ENABLE_HERO_PURCHASE_POPUPS", type: "toggle" },
            { key: "RECENT_PURCHASES_PANEL_X_OFFSET", type: "number" },
            { key: "RECENT_PURCHASES_PANEL_Y_OFFSET", type: "number" },
            { key: "RECENT_PURCHASES_PANEL_OPACITY", type: "number" },
            { key: "RECENT_PURCHASES_PANEL_SCALE", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_X_OFFSET", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_Y_OFFSET", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_OPACITY", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_SCALE", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_MAX", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_DISPLAY_SEC", type: "number" },
            { key: "RECENT_PURCHASES_QUICK_REJUV", type: "toggle" },
            { key: "RECENT_PURCHASES_QUICK_SCOREBOARD", type: "toggle" },
            // Observe the existing owners' canonical settings for shared top-bar geometry.
            { key: "ENABLE_ULT_COOLDOWNS", type: "toggle" },
            { key: "ENABLE_OBJ_MAP", type: "toggle" },
            { key: "ENABLE_URN_DIFF", type: "toggle" }
        ],
        create(ctx) {
            const featureId = ctx.id || "ql_recent_purchases";
            const ownerCheckMs = 500;
            const resolver = (id, ownerPath) => Q.panelCache.createIdResolver(id, { ownerPath, retryMs: 2000 });
            const rejuvSource = resolver("RejuvenatorTimer", ["RejuvenatorCharges"]);
            const objectiveSource = resolver("ObjectivesMap", []);
            const urnSource = resolver("UrnTracker", []);
            const filters = FILTERS.map(filter => ({ ...filter, active: true }));
            const nativeStyles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" } });
            const nativeClasses = P.createNativeStyleOwner({ preserveClasses: true });
            const notificationTree = P.createOwnedTree(), controlTree = P.createOwnedTree();
            const overlayStyles = new Map();
            const tasks = new Set();
            const toggles = new Map();
            const heroPanels = new Map();
            const cardMap = new Map();
            const purchaseSlots = {};
            let running = false, loop = null, model = null, generation = 0, controlsGeneration = 0;
            let shop = null, container = null, topBar = null, rootPanel = null, hideout = null, mode = 0;
            let nextOwnerCheck = 0;
            const history = new Map();
            let quickPanel = null, quickEntries = [], historyReady = false, historyScan = 0, pendingPurchases = [];
            let sampleHost = null, sampleRows = [];
            const cards = new Map();
            let rosterSource = null, refreshRoster = false;
            let filterControlsReady = false, filtersVisible = true;
            let shopSample = null;
            let forceSearch = false, overlapPending = false;
            let lastPurchases = [], lastPurchasesContainer = null, lastPurchasesCount = -1;
            let lastFirstRow = null, lastLastRow = null, nextFullPurchaseScanMs = 0;
            let purchasesVersion = 0, lastShopRenderVersion = -1, lastCollectVersion = -1;
            let incompletePurchaseIndices = [], lastShopOpen = false;
            let lastSpectatorCheckMs = 0, cachedSpectator = false, cachedTeam = null, lastSyncedSpectator = null;
            let lastLoopRate = 0;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const max = Math.round(number(cfg.RECENT_PURCHASES_QUICK_MAX, 3));
                const display = Math.round(number(cfg.RECENT_PURCHASES_QUICK_DISPLAY_SEC, 5));
                return {
                    shop: enabled(cfg.ENABLE_SHOP_RECENT_PURCHASES),
                    mode: enabled(cfg.ENABLE_SHOP_ITEM_NOTIFICATIONS) ? (enabled(cfg.ENABLE_HERO_PURCHASE_POPUPS) ? 2 : 1) : 0,
                    shopX: number(cfg.RECENT_PURCHASES_PANEL_X_OFFSET, 0), shopY: number(cfg.RECENT_PURCHASES_PANEL_Y_OFFSET, 0),
                    shopOpacity: opacity(cfg.RECENT_PURCHASES_PANEL_OPACITY), shopScale: scale(cfg.RECENT_PURCHASES_PANEL_SCALE),
                    x: number(cfg.RECENT_PURCHASES_QUICK_X_OFFSET, 0), y: number(cfg.RECENT_PURCHASES_QUICK_Y_OFFSET, 0),
                    opacity: opacity(cfg.RECENT_PURCHASES_QUICK_OPACITY), scale: scale(cfg.RECENT_PURCHASES_QUICK_SCALE),
                    max: max >= 1 && max <= 5 ? max : 3, display: display >= 3 && display <= 15 ? display : 5,
                    rejuv: Number(cfg.RECENT_PURCHASES_QUICK_REJUV) !== 0,
                    scoreboard: Number(cfg.RECENT_PURCHASES_QUICK_SCOREBOARD) !== 0,
                    ult: enabled(cfg.ENABLE_ULT_COOLDOWNS), objectives: enabled(cfg.ENABLE_OBJ_MAP), urn: enabled(cfg.ENABLE_URN_DIFF)
                };
            }

            // Created notification panels are retired with their entire owned tree.
            // Keep partial presentation writes retryable until that deletion.
            function renderStyles(records, panel, styles) {
                if (!P.isAlive(panel)) return false;
                let record = records.get(panel);
                if (!record) { record = { properties: new Set(), sig: null }; records.set(panel, record); }
                let cleared = true;
                for (const property of record.properties) {
                    if (Object.prototype.hasOwnProperty.call(styles, property)) continue;
                    if (property === "x" || property === "y") P.syncStyles(panel, { [property]: "0px" }, null);
                    if (P.clearStyleProperty(panel, property)) record.properties.delete(property);
                    else cleared = false;
                    record.sig = null;
                }
                for (const property of Object.keys(styles)) record.properties.add(property);
                record.sig = P.syncStyles(panel, styles, record.sig).sig;
                return cleared && record.sig !== null;
            }
            function nativeClass(panel, className, active) { return nativeClasses.apply(panel, {}, { [className]: active }); }
            function releaseNative(usedStyles = new Set(), usedClasses = new Set()) {
                nativeStyles.retain(usedStyles);
                nativeClasses.retain(usedClasses);
            }
            function schedule(delay, callback) {
                const current = generation;
                const task = S.scheduleOnce(() => {
                    tasks.delete(task);
                    if (!running || current !== generation || (Q.core.hud.isInHideout($.GetContextPanel()) &&
                        !Q.presentation.preview.selected(rootPanel, "purchaseNotifications"))) return;
                    callback();
                }, delay, featureId);
                tasks.add(task);
                return task;
            }
            function resetNotifications() {
                generation++;
                for (const task of tasks) task.stop();
                tasks.clear();
                notificationTree.clear();
                quickPanel = null; quickEntries = []; heroPanels.clear(); overlayStyles.clear();
                sampleHost = null; sampleRows = [];
                history.clear(); historyReady = false; historyScan = 0; pendingPurchases = [];
                resetShopRows();
                lastPurchases = []; lastPurchasesContainer = null; lastPurchasesCount = -1;
                lastFirstRow = null; lastLastRow = null; nextFullPurchaseScanMs = 0;
                purchasesVersion++; lastShopRenderVersion = -1; lastCollectVersion = -1;
                incompletePurchaseIndices = []; lastShopOpen = false;
                cards.clear(); rosterSource = null; cardMap.clear(); overlapPending = false;
            }
            function removeControls() {
                controlsGeneration++;
                controlTree.clear(); toggles.clear(); filterControlsReady = false;
                shopSample = null;
                lastSpectatorCheckMs = 0; lastSyncedSpectator = null; cachedTeam = null;
            }
            function releaseShop() { removeControls(); releaseNative(); resetShopRows(); }
            function resetSources() {
                nextOwnerCheck = 0;
                for (const source of [rejuvSource, objectiveSource, urnSource]) source.reset();
            }
            function resolveSources(root) {
                const now = Q.utils.PerfNowMs();
                const allAlive = P.isAlive(shop) && P.isAlive(container) && (!model.mode || P.isAlive(topBar));
                const anyDead = (shop && !P.isAlive(shop)) || (container && !P.isAlive(container)) || (topBar && !P.isAlive(topBar));
                if (!forceSearch && (allAlive || (!anyDead && now < nextOwnerCheck))) return;
                const hud = P.findHud(root);
                const core = P.findChildByClass(hud, "HudCore");
                const heroShop = P.findChild(core, "CitadelHudHeroShop");
                const nav = P.findChild(P.findChild(heroShop, "Shop"), "NavPanel");
                const nextShop = P.findChild(nav, "RecentPurchasesPanel");
                forceSearch = false;
                const nextContainer = P.findChild(nextShop, "RecentPurchasesContainer");
                const nextTop = model.mode ? Q.core.hud.getTopBar(hud) : null;
                if (nextShop !== shop || nextContainer !== container) {
                    releaseShop(); resetNotifications();
                    shop = nextShop; container = nextContainer;
                }
                if (nextTop !== topBar) {
                    if (topBar) resetNotifications();
                    topBar = nextTop;
                    refreshRoster = mode === 2 && !!topBar;
                    rejuvSource.reset(); objectiveSource.reset(); urnSource.reset();
                }
                const allBound = P.isAlive(shop) && P.isAlive(container) && (!model.mode || P.isAlive(topBar));
                nextOwnerCheck = allBound ? Infinity : now + ownerCheckMs;
            }
            function readRowPurchase(row, previous) {
                if (!P.isAlive(row) || !row.BHasClass("recentPurchase")) return null;
                const parts = purchaseParts(row, model.shop, model.mode, purchaseSlots);
                const name = P.readText(parts.recentModPurchaseName).trim();
                const time = model.mode ? P.readText(parts.recentTimePurchased).trim() : "";
                const hero = model.mode ? P.readText(parts.recentModPurchaserHero).trim() : "";
                const icon = parts.mod_icon;
                if (previous?.row === row && previous.name === name && previous.time === time &&
                    previous.hero === hero && previous.icon === icon) return previous;
                return { row, name, time, hero, icon };
            }
            function isPurchaseIncomplete(entry) {
                if (!entry.name || (model.mode && (!entry.time || !entry.hero))) return true;
                if (model.shop) {
                    const styled = shopRows.get(entry.row);
                    if (!styled || styled.name !== entry.name || styled.icon !== entry.icon) return true;
                }
                return false;
            }
            function readPurchases() {
                if (!P.isAlive(container)) {
                    if (lastPurchases.length || lastPurchasesContainer !== null) purchasesVersion++;
                    lastPurchases = []; lastPurchasesContainer = null; lastPurchasesCount = -1;
                    lastFirstRow = null; lastLastRow = null; nextFullPurchaseScanMs = 0;
                    incompletePurchaseIndices = [];
                    return [];
                }
                const count = container.GetChildCount();
                const now = Q.utils.PerfNowMs();
                const shopOpen = !!(model.shop && rootPanel?.BHasClass("gShopOpen"));
                if (shopOpen && !lastShopOpen) {
                    nextFullPurchaseScanMs = 0;
                    nextShopRowsRefresh = 0;
                }
                lastShopOpen = shopOpen;
                const firstRow = count > 0 ? container.GetChild(0) : null;
                const lastRow = count > 1 ? container.GetChild(count - 1) : firstRow;
                // In late matches with 50-150+ historical rows, only the newest edges and
                // incomplete rows can change between periodic full verification sweeps.
                if (count > SHORT_HISTORY_LIMIT && historyReady && pendingPurchases.length === 0 &&
                    container === lastPurchasesContainer && count === lastPurchasesCount &&
                    firstRow === lastFirstRow && lastRow === lastLastRow &&
                    now < nextFullPurchaseScanMs && !shopOpen) {
                    const out = lastPurchases;
                    const len = out.length;
                    const edge = 3;
                    let anyChanged = false;
                    const checkIndex = (i) => {
                        const prev = out[i];
                        const fresh = readRowPurchase(prev.row, prev);
                        if (!fresh) return false;
                        if (fresh !== prev) {
                            out[i] = fresh;
                            anyChanged = true;
                        }
                        return isPurchaseIncomplete(out[i]);
                    };
                    const edgeEnd = Math.min(edge, len);
                    for (let i = 0; i < edgeEnd; i++) checkIndex(i);
                    const tailStart = Math.max(edgeEnd, len - edge);
                    for (let i = tailStart; i < len; i++) checkIndex(i);
                    if (incompletePurchaseIndices.length > 0) {
                        const nextIncomplete = [];
                        for (let k = 0; k < incompletePurchaseIndices.length; k++) {
                            const idx = incompletePurchaseIndices[k];
                            if (idx < edgeEnd || idx >= tailStart || idx >= len) continue;
                            if (checkIndex(idx)) nextIncomplete.push(idx);
                        }
                        incompletePurchaseIndices = nextIncomplete;
                    }
                    if (anyChanged) purchasesVersion++;
                    return out;
                }
                const out = [];
                const nextIncomplete = [];
                // A full sweep of a long history also refreshes native filter classes.
                let changed = count > SHORT_HISTORY_LIMIT || container !== lastPurchasesContainer;
                for (let i = 0; i < count; i++) {
                    const previous = lastPurchases[out.length];
                    const entry = readRowPurchase(container.GetChild(i), previous);
                    if (entry) {
                        if (entry !== previous) changed = true;
                        if (count > SHORT_HISTORY_LIMIT && isPurchaseIncomplete(entry)) nextIncomplete.push(out.length);
                        out.push(entry);
                    }
                }
                if (changed || out.length !== lastPurchases.length) purchasesVersion++;
                lastPurchases = out;
                lastPurchasesContainer = container;
                lastPurchasesCount = count;
                lastFirstRow = firstRow;
                lastLastRow = lastRow;
                incompletePurchaseIndices = nextIncomplete;
                nextFullPurchaseScanMs = now + (shopOpen ? 2000 : 6000);
                return out;
            }
            function createControls() {
                if (filterControlsReady || !P.isAlive(shop)) return;
                // Clear partially-created owned roots before retrying creation.
                removeControls();
                const current = controlsGeneration;
                try {
                    const collapse = controlTree.create("ToggleButton", shop, "FiltersCollapseToggle");
                    collapse.AddClass("PurchaseFilterToggle"); collapse.checked = filtersVisible;
                    controlTree.create("Label", collapse).text = "Show Filters";
                    const host = controlTree.create("Panel", shop, "PurchaseFiltersContainer");
                    collapse.SetPanelEvent("onactivate", () => {
                        if (!running || current !== controlsGeneration) return;
                        filtersVisible = !filtersVisible; collapse.checked = filtersVisible;
                        P.setClass(host, "filterButtonHidden", !filtersVisible);
                    });
                    const groups = new Map();
                    for (const filter of filters) {
                        if (!groups.has(filter.group)) {
                            const group = controlTree.create("Panel", host, "FilterGroup_" + filter.group);
                            group.AddClass("PurchaseFilterGroup"); groups.set(filter.group, group);
                        }
                        const toggle = controlTree.create("ToggleButton", groups.get(filter.group), filter.id);
                        toggle.AddClass("PurchaseFilterToggle"); toggle.checked = filter.active;
                        controlTree.create("Label", toggle).text = filter.label;
                        toggle.SetPanelEvent("onactivate", () => {
                            if (!running || current !== controlsGeneration) return;
                            filter.active = !filter.active; toggle.checked = filter.active;
                            nextFullPurchaseScanMs = 0;
                            lastSpectatorCheckMs = 0;
                            update();
                        });
                        toggles.set(filter.id, toggle);
                    }
                    P.setClass(host, "filterButtonHidden", !filtersVisible);
                    // Move only our controls. Native header/history retain their order and parent.
                    const first = shop.GetChild(0);
                    if (first && first !== collapse) { shop.MoveChildBefore(collapse, first); shop.MoveChildBefore(host, first); }
                    filterControlsReady = true;
                } catch (error) { removeControls(); throw error; }
            }
            function geometry(x, y, alpha, ratio, baseline) {
                const styles = {};
                if (x) styles.x = x + "px";
                if (y) styles.y = -y + "px";
                if (alpha !== 1) styles.opacity = alpha.toFixed(2);
                if (ratio !== 1) styles.uiScale = Math.round(baseline * ratio) + "%";
                return styles;
            }
            function renderShopSample(wanted) {
                if (!wanted) {
                    if (shopSample) controlTree.remove(shopSample);
                    shopSample = null;
                    return;
                }
                if (P.isAlive(shopSample) && shopSample.GetParent() === shop) return;
                if (shopSample) controlTree.remove(shopSample);
                shopSample = controlTree.create("Panel", shop, "QOLCustomizeRecentPurchasesSample");
                try {
                    for (const [name, tierName] of [["Mystic Burst", "T1"], ["Focus Lens", "T4"], ["Boundless Spirit", "T4"]]) {
                        const row = controlTree.create("Panel", shopSample);
                        row.AddClass("recentPurchase"); row.AddClass("isTechPurchase");
                        const time = controlTree.create("Label", row); time.AddClass("recentTimePurchased"); time.text = "00:00";
                        const icon = controlTree.create("Panel", row); icon.AddClass("mod_icon");
                        icon.style.backgroundImage = icons()[name]; icon.style.washColor = "none";
                        const label = controlTree.create("Label", row); label.AddClass("recentModPurchaseName"); label.text = name;
                        const tier = controlTree.create("Label", row); tier.AddClass("recentModTierCost"); tier.text = tierName;
                    }
                } catch (error) {
                    controlTree.remove(shopSample); shopSample = null;
                    throw error;
                }
            }
            function syncFilters(hasPurchases) {
                const now = Q.utils.PerfNowMs();
                if (now >= lastSpectatorCheckMs || lastSyncedSpectator === null) {
                    cachedSpectator = Q.utils.HasClassInHierarchy(container, "TeamSpectator");
                    cachedTeam = null;
                    lastSpectatorCheckMs = now + 1000;
                }
                const spectator = cachedSpectator;
                const updateToggles = lastSyncedSpectator !== spectator;
                const hidden = [];
                for (const filter of filters) {
                    const shown = filter.spectator === undefined || filter.spectator === spectator;
                    if (updateToggles) P.setClass(toggles.get(filter.id), "filterButtonHidden", !shown);
                    if (filter.active || !shown || !hasPurchases) continue;
                    if (filter.purchaseClass) {
                        hidden.push(filter.purchaseClass);
                        continue;
                    }
                    if (cachedTeam === null) {
                        cachedTeam = Q.utils.HasClassInHierarchy(container, "Team1") ? 1 :
                            Q.utils.HasClassInHierarchy(container, "Team2") ? 2 : 0;
                    }
                    if (cachedTeam) hidden.push("isTeam" + (filter.localTeam ? cachedTeam : 3 - cachedTeam) + "Purchase");
                }
                lastSyncedSpectator = spectator;
                return hidden;
            }
            let lastFilterKey = "";
            const iconStyleCache = new Map();
            let lastShopRenderKey = "", nextShopRowsRefresh = 0;
            let shopRows = new Map();

            function resetShopRows() {
                lastShopRenderKey = "";
                lastShopRenderVersion = -1;
                nextShopRowsRefresh = 0;
                shopRows.clear();
            }
            function iconStylePlan(image) {
                let plan = iconStyleCache.get(image);
                if (!plan) {
                    plan = { backgroundImage: image, washColor: "none" };
                    iconStyleCache.set(image, plan);
                }
                return plan;
            }
            function renderShop(purchases) {
                if (model.shop && P.isAlive(shop)) {
                    const shopStyles = Q.presentation.visibilityStyles("recentPurchases", QOL.presentation.visibilityConfig(ctx), rootPanel, geometry(model.shopX, model.shopY, model.shopOpacity, model.shopScale, SHOP_SCALE));
                    nativeStyles.apply(shop, shopStyles);
                    createControls();
                    const preview = Q.presentation.preview.selected(rootPanel, "recentPurchases") || Q.presentation.preview.selected(rootPanel, "shop");
                    renderShopSample(preview);
                    nativeClass(shop, "QOLCustomizeRecentPurchasesPreview", preview);
                    const hiddenClasses = (purchases.length > 0 || !lastFilterKey || preview) ? syncFilters(purchases.length > 0) : null;
                    const filterKey = hiddenClasses ? (hiddenClasses.join("|") || "none") : lastFilterKey;
                    const shopKey = `${filterKey}|${preview ? 1 : 0}|${purchases.length}`;
                    const now = Q.utils.PerfNowMs();
                    const matchesFilter = row => hiddenClasses?.some(cls => row.BHasClass(cls)) || false;
                    // Native filter classes can change independently of the row payload.
                    const versionUnchanged = purchasesVersion === lastShopRenderVersion &&
                        (lastPurchasesCount > SHORT_HISTORY_LIMIT || !hiddenClasses?.length);
                    const rowsStable = shopKey === lastShopRenderKey && now < nextShopRowsRefresh &&
                        purchases.length === shopRows.size && (versionUnchanged || purchases.every(({ row, name, icon }) => {
                            const previous = shopRows.get(row);
                            return previous && previous.name === name && previous.icon === icon &&
                                previous.hidden === matchesFilter(row);
                        }));
                    if (!rowsStable) {
                        const nextRows = new Map();
                        const usedStyles = new Set([shop]), usedClasses = new Set([shop]);
                        if (hiddenClasses) {
                            lastFilterKey = filterKey;
                            const imageMap = icons();
                            for (let i = 0; i < purchases.length; i++) {
                                const purchase = purchases[i];
                                const { row, icon, name } = purchase;
                                const hidden = matchesFilter(row);
                                const rowApplied = nativeClass(row, "filterHidden", hidden);
                                usedClasses.add(row);
                                const image = imageMap[name];
                                if (image) {
                                    if (!P.isAlive(icon)) continue;
                                    const complete = nativeStyles.apply(icon, iconStylePlan(image));
                                    const iconApplied = nativeClass(icon, "iconSet", complete);
                                    usedStyles.add(icon); usedClasses.add(icon);
                                    if (!complete || !iconApplied) continue;
                                }
                                if (rowApplied) nextRows.set(row, { name, icon, hidden });
                            }
                        }
                        releaseNative(usedStyles, usedClasses);
                        lastShopRenderKey = shopKey;
                        lastShopRenderVersion = purchasesVersion;
                        nextShopRowsRefresh = now + (lastShopOpen ? 1000 : 6000);
                        shopRows = nextRows;
                    }
                } else {
                    lastFilterKey = "";
                    releaseShop();
                }
            }
            function collectNew(purchases) {
                if (historyReady && purchasesVersion === lastCollectVersion && pendingPurchases.length === 0) return;
                const scan = ++historyScan;
                let seen = 0;
                for (const { row, name, time, hero } of purchases) {
                    if (!name || !time) continue;
                    seen++;
                    const previous = history.get(row);
                    // Only a continuous observation of the same direct row can complete an event.
                    if (previous && previous.name === name && previous.time === time &&
                        (!previous.hero || !hero || previous.hero === hero)) {
                        if (hero) previous.hero = hero;
                        previous.scan = scan;
                        continue;
                    }
                    const event = { name, time, hero, scan };
                    history.set(row, event);
                    if (historyReady && !row.BHasClass("filterHidden")) {
                        pendingPurchases.push({ event, classes: PURCHASE_CLASSES.filter(cls => row.BHasClass(cls)),
                            observedAt: Q.utils.PerfNowMs() });
                    }
                }
                if (seen !== history.size) {
                    for (const [row, event] of history) if (event.scan !== scan) history.delete(row);
                }
                historyReady = true;
                lastCollectVersion = purchasesVersion;
            }

            function laterImage(panel, readImage, attempts = 10) {
                schedule(0, () => {
                    if (!P.isAlive(panel)) return;
                    const image = readImage();
                    const complete = image && renderStyles(overlayStyles, panel, { backgroundImage: image, backgroundSize: "100% 100%" });
                    if (!complete && attempts > 0) schedule(0.05, () => laterImage(panel, readImage, attempts - 1));
                });
            }
            function forgetOverlay(panel) {
                for (const source of overlayStyles.keys()) if (!P.isAlive(source) || belongsTo(source, panel)) overlayStyles.delete(source);
                notificationTree.remove(panel);
            }
            function retireEntry(entry, list, fade) {
                const index = list.indexOf(entry);
                if (index >= 0) list.splice(index, 1);
                const { panel } = entry;
                if (!P.isAlive(panel)) return;
                if (fade) {
                    panel.AddClass("quickFading");
                    schedule(FADE_SEC, () => { forgetOverlay(panel); queueOverlaps(0); });
                } else { forgetOverlay(panel); queueOverlaps(0); }
            }
            function trimEntries(list) {
                for (let index = list.length - 1; index >= 0; index--) if (!P.isAlive(list[index].panel)) list.splice(index, 1);
                while (list.length > model.max) retireEntry(list[0], list, false);
            }
            function renderPortrait(entry) {
                if (!entry.heroIcon || !entry.event.hero) return;
                const name = entry.event.hero;
                laterImage(entry.heroIcon, () => heroPortrait(name));
                entry.heroIcon = null;
            }
            function createEntry({ event, classes }, host, central) {
                const entry = notificationTree.create("Panel", host);
                try {
                    entry.AddClass("quickPurchase");
                    for (const cls of classes) entry.AddClass(cls);
                    let heroIcon = null;
                    if (central) {
                        heroIcon = notificationTree.create("Panel", entry); heroIcon.AddClass("quickHeroIcon");
                    }
                    const info = notificationTree.create("Panel", entry); info.AddClass("quickItemInfo");
                    if (central) notificationTree.create("Panel", info).AddClass("quickItemTexture");
                    const image = icons()[event.name];
                    if (image) {
                        const icon = notificationTree.create("Panel", info); icon.AddClass("mod_icon");
                        laterImage(icon, () => image);
                    }
                    const label = notificationTree.create("Label", info); label.AddClass("quickPurchaseName"); label.text = event.name;
                    const row = { panel: entry, event, heroIcon };
                    renderPortrait(row);
                    return row;
                } catch (error) { forgetOverlay(entry); throw error; }
            }
            function addEntry(purchase, host, list, central) {
                while (list.length >= model.max) retireEntry(list[0], list, false);
                const entry = createEntry(purchase, host, central);
                list.push(entry);
                schedule(model.display, () => retireEntry(entry, list, true));
            }
            function clearSample() {
                if (P.isAlive(sampleHost)) sampleHost.RemoveClass("QOLCustomizePurchasePreview");
                for (const row of sampleRows) forgetOverlay(row);
                sampleHost = null; sampleRows = [];
            }
            function renderSample(root) {
                if (!mode || !Q.presentation.preview.selected(root, "purchaseNotifications")) { clearSample(); return; }
                const host = mode === 1 ? quickPanel : heroPanel(cardMap.keys().next().value)?.panel;
                if (!P.isAlive(host)) { clearSample(); return; }
                if (host !== sampleHost || sampleRows.some(row => !P.isAlive(row) || row.GetParent() !== host)) {
                    clearSample(); sampleHost = host;
                }
                host.AddClass("QOLCustomizePurchasePreview");
                while (sampleRows.length > model.max) forgetOverlay(sampleRows.pop());
                while (sampleRows.length < model.max) {
                    // External item/hero names and assets come from the shipped
                    // purchase dictionaries. Samples never enter native history
                    // or real notification lists and have no expiry deadline.
                    const { panel: row } = createEntry({
                        event: { name: "Mystic Burst", hero: "Bebop" }, classes: ["isTier1Purchase", "isTechPurchase"]
                    }, host, mode === 1);
                    row.AddClass("QOLCustomizePurchaseSample");
                    sampleRows.push(row);
                }
            }
            function overlayBottom(panel, fallback) {
                if (!P.isAlive(panel)) return 0;
                const height = Number(panel.actuallayoutheight), y = number(panel.actualyoffset, 0);
                return height > 0 ? y + height : fallback;
            }
            function renderCentral(purchases, root) {
                if (!P.isAlive(topBar)) return;
                if (!P.isAlive(quickPanel) || quickPanel.GetParent() !== topBar) {
                    resetNotifications(); quickPanel = notificationTree.create("Panel", topBar, "QuickPurchasesPanel");
                }
                const timer = rejuvSource.resolve(topBar);
                const hasRejuv = P.isAlive(timer) && timer.BHasClass("has_rejuv");
                P.setClass(quickPanel, "rp_quick_rejuv_active", model.rejuv);
                P.setClass(quickPanel, "has_rejuv", hasRejuv);
                P.setClass(quickPanel, "rp_quick_scoreboard_active", model.scoreboard);
                const scoreboard = model.scoreboard && Q.core.hud.isScoreboardOpen(root);
                let margin = scoreboard ? 175 : model.rejuv && hasRejuv ? 153 : 90;
                let bottom = 0;
                if (model.objectives) bottom = Math.max(bottom, overlayBottom(objectiveSource.resolve(topBar), 112));
                if (model.urn) bottom = Math.max(bottom, overlayBottom(urnSource.resolve(P.findChildByClass(topBar, "TeamNetworth")), 96));
                if (bottom > 0) margin = Math.max(margin, Math.round(bottom + 12));
                const styles = geometry(model.x, model.y, model.opacity, model.scale, scoreboard ? SCOREBOARD_SCALE : 100);
                styles.marginTop = margin + "px";
                renderStyles(overlayStyles, quickPanel, Q.presentation.visibilityStyles("purchaseNotifications", QOL.presentation.visibilityConfig(ctx), root, styles));
                trimEntries(quickEntries);
                if (P.isAlive(container)) collectNew(purchases);
                for (const entry of quickEntries) renderPortrait(entry);
                while (pendingPurchases.length) {
                    addEntry(pendingPurchases[0], quickPanel, quickEntries, true);
                    pendingPurchases.shift();
                }
            }
            function findHeroBadge(details) {
                const hero = P.findChild(details, "HeroContents");
                const area = P.findChild(hero, "HeroImageArea");
                const icon = P.findChildByClass(area, "HeroIconContainer");
                return P.findChild(icon, "HeroBadge");
            }
            function bindCard({ player, details }, roster, now) {
                let card = cards.get(player);
                if (!card) {
                    card = { player, badge: null, nextLabelCheck: 0 };
                    cards.set(player, card);
                }
                card.details = details;
                card.roster = roster;
                card.badge = findHeroBadge(details);
                if (now >= card.nextLabelCheck || (card.label &&
                    (!P.hasClassToken(card.label, "HeroNameHidden") || card.label.GetParent() !== player))) {
                    if (card.label && (!P.isAlive(card.label) || card.label.GetParent() !== player)) {
                        notificationTree.remove(card.label);
                    }
                    card.label = P.findChildByClass(player, "HeroNameHidden") ||
                        notificationTree.create("Label", player, "", {
                            class: "HeroNameHidden", text: "{g:citadel_hero_name:hero_id}", hittest: "false"
                        });
                    card.nextLabelCheck = now + (card.label ? 5000 : 1000);
                }
                return card;
            }
            function cardName(card, now) {
                if (!P.isAlive(card.player) || card.player.BHasClass("Empty") || !P.isAlive(card.badge)) return "";
                const id = card.badge.heroid;
                if (!Number.isInteger(id) || id <= 0) return "";
                if (card.id !== id) {
                    card.player.SetDialogVariableInt("hero_id", id);
                    card.id = id;
                }
                const text = P.readText(card.label);
                if (text !== card.text) {
                    card.text = text;
                    const name = text.trim();
                    card.name = name.toUpperCase();
                    card.portrait = heroPortrait(name);
                    card.changedAt = now;
                }
                if (!card.name) return "";
                const known = card.portrait && card.boundPortrait;
                const sameHero = known && card.portrait === card.boundPortrait;
                if (card.boundId !== id) {
                    if (card.name === card.boundName || sameHero) return "";
                    card.boundId = id;
                    card.boundPortrait = card.portrait;
                } else {
                    // A distinct portrait is a different hero, not a local rename.
                    if (known && !sameHero) return "";
                    // Uncatalogued labels have only the existing settling heuristic.
                    if (!sameHero && card.name !== card.boundName && now - card.changedAt < 300) return "";
                    if (card.portrait) card.boundPortrait = card.portrait;
                }
                card.boundName = card.name;
                return card.name;
            }
            let nextCardNameScanMs = 0;
            function syncCards(now) {
                const source = Q.core.hud.getTopBarRosters(P.findHud(rootPanel), refreshRoster);
                refreshRoster = false;
                const recheck = source !== rosterSource;
                // Resolve every possible buyer on delivery. Between deliveries only a
                // card with an existing popup needs to detect a swap on this tick.
                const fullScan = recheck || pendingPurchases.length > 0 || now >= nextCardNameScanMs;
                if (fullScan || heroPanels.size) {
                    if (fullScan) nextCardNameScanMs = now + 1000;
                    if (recheck) cardMap.clear();
                    for (const { roster, players } of source.teams) {
                        for (const row of players) {
                            let card = cards.get(row.player);
                            if (!fullScan && card && !heroPanels.has(card.mapped)) continue;
                            if (recheck || !card || card.details !== row.details || !P.isAlive(card.badge) ||
                                (fullScan && findHeroBadge(row.details) !== card.badge) ||
                                (card.label && (!P.isAlive(card.label) || card.label.GetParent() !== row.player)) ||
                                now >= card.nextLabelCheck) {
                                card = bindCard(row, roster, now);
                            }
                            card.source = source;
                            const name = cardName(card, now);
                            if (!recheck && name === card.mapped) continue;
                            if (cardMap.get(card.mapped) === card) cardMap.delete(card.mapped);
                            card.mapped = name;
                            if (name) cardMap.set(name, card);
                        }
                    }
                    if (recheck) for (const [player, card] of cards) {
                        if (card.source === source) continue;
                        notificationTree.remove(card.label);
                        cards.delete(player);
                    }
                    rosterSource = source;
                }
                for (const [name, item] of heroPanels) {
                    const card = cardMap.get(name);
                    if (card && P.isAlive(item.panel) && item.panel.GetParent() === card.player &&
                        card.player.GetParent() === card.roster) continue;
                    forgetOverlay(item.panel);
                    heroPanels.delete(name);
                }
            }
            function heroPanel(name) {
                const card = cardMap.get(name);
                if (!card || card.player.GetParent() !== card.roster || !belongsTo(card.roster, topBar) ||
                    !P.isAlive(card.details) || card.details.GetParent() !== card.player ||
                    !P.hasClassToken(card.label, "HeroNameHidden") || card.label.GetParent() !== card.player ||
                    !P.isAlive(card.badge) || findHeroBadge(card.details) !== card.badge) return null;
                let item = heroPanels.get(name);
                if (!item) {
                    const panel = notificationTree.create("Panel", card.player);
                    item = { panel, entries: [], latest: 0 }; heroPanels.set(name, item);
                    panel.AddClass("QuickPurchasesPanel");
                }
                return item;
            }
            function panelLeft(panel) {
                let x = 0;
                for (let depth = 0; P.isAlive(panel) && panel !== topBar && depth < 64; depth++) {
                    x += number(panel.actualxoffset, 0); panel = panel.GetParent();
                }
                return x;
            }
            function renderHeroOverlaps() {
                if (heroPanels.size === 0) return;
                const active = [];
                const styles = Q.presentation.visibilityStyles("purchaseNotifications", QOL.presentation.visibilityConfig(ctx), rootPanel, geometry(model.x, model.y, model.opacity, model.scale, 100));
                for (const item of heroPanels.values()) {
                    if (!P.isAlive(item.panel)) continue;
                    P.setClass(item.panel, "QuickPurchasesPanel", true);
                    trimEntries(item.entries);
                    let margin = 125;
                    const card = item.panel.GetParent();
                    if (card.BHasClass("UltimateUnlocked")) margin = model.ult && !card.BHasClass("UltimateCooldownReady") ? 172 : 152;
                    if (item.entries.length) active.push({ item, margin });
                    else renderStyles(overlayStyles, item.panel, { ...styles, marginTop: margin + "px" });
                }
                active.sort((a, b) => b.item.latest - a.item.latest);
                for (let index = 0; index < active.length; index++) {
                    const current = active[index];
                    const width = Math.max(1, number(current.item.panel.actuallayoutwidth, 0));
                    current.center = panelLeft(current.item.panel) + width / 2;
                    current.halfWidth = width * model.scale / 2;
                    for (let previous = 0; previous < index; previous++) {
                        const other = active[previous];
                        if (Math.abs(current.center - other.center) >= current.halfWidth + other.halfWidth) continue;
                        const height = number(other.item.panel.contentheight, 0) * QUICK_ROW_SCALE * model.scale;
                        current.margin = Math.max(current.margin, other.margin + height);
                    }
                    renderStyles(overlayStyles, current.item.panel, { ...styles, marginTop: current.margin + "px" });
                }
            }
            function queueOverlaps(delay) {
                if (mode !== 2 || overlapPending) return;
                overlapPending = true;
                schedule(delay, () => {
                    try { renderHeroOverlaps(); } finally { overlapPending = false; }
                });
            }
            function renderHeroes(purchases) {
                if (P.isAlive(container)) collectNew(purchases);
                const now = Q.utils.PerfNowMs();
                syncCards(now);
                const cutoff = now - model.display * 1000;
                for (let index = 0; index < pendingPurchases.length;) {
                    const purchase = pendingPurchases[index];
                    if (purchase.observedAt <= cutoff) {
                        pendingPurchases.splice(index, 1);
                        continue;
                    }
                    const { hero } = purchase.event;
                    const item = hero ? heroPanel(hero.toUpperCase()) : null;
                    if (!item) {
                        index++;
                        continue;
                    }
                    addEntry(purchase, item.panel, item.entries, false); item.latest = $.FrameTime();
                    pendingPurchases.splice(index, 1);
                    queueOverlaps(0.1);
                }
                renderHeroOverlaps();
            }
            function update() {
                if (!running || !model) return;
                const root = $.GetContextPanel();
                if (!P.isAlive(root)) return;
                const inHideout = Q.core.hud.isInHideout(root);
                if (root !== rootPanel || inHideout !== hideout) {
                    releaseShop(); resetNotifications(); resetSources();
                    shop = null; container = null; topBar = null; rootPanel = root; hideout = inHideout;
                }
                const targetRate = inHideout ? 0.5 : 0.2;
                if (loop && lastLoopRate !== targetRate) {
                    loop.reschedule(targetRate);
                    lastLoopRate = targetRate;
                }
                const preview = Q.presentation.preview.selected(root, "purchaseNotifications");
                const shopPreview = inHideout && (Q.presentation.preview.selected(root, "shop") ||
                    Q.presentation.preview.selected(root, "shopStats") || Q.presentation.preview.selected(root, "recentPurchases"));
                if (inHideout && !preview && !shopPreview) { clearSample(); releaseShop(); return; }
                if (mode !== model.mode) { resetNotifications(); mode = model.mode; }
                if (!model.shop && !mode) { releaseShop(); return; }
                resolveSources(root);
                const purchases = readPurchases();
                renderShop(purchases);
                // Shop editing in hideout must apply geometry without delivering purchases.
                if (inHideout && !preview) { clearSample(); return; }
                if (!P.isAlive(container) && !preview) { clearSample(); return; }
                if (mode === 1) renderCentral(purchases, root);
                else if (mode === 2) renderHeroes(purchases);
                renderSample(root);
            }
            function shopOpened() { forceSearch = true; nextFullPurchaseScanMs = 0; nextShopRowsRefresh = 0; lastSpectatorCheckMs = 0; }
            function onGameStateChanged() {
                forceSearch = true;
                refreshRoster = mode === 2;
                resetSources();
                update();
            }
            function refreshSettings() {
                if (!running) return;
                model = readModel(); forceSearch = true; nextFullPurchaseScanMs = 0; nextShopRowsRefresh = 0; lastSpectatorCheckMs = 0;
                Q.core.hud.refreshRootClasses($.GetContextPanel());
                update();
            }
            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    if (ctx.events && ctx.events.on) {
                        ctx.events.on("engine:shop_opened", shopOpened);
                        ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    }
                    refreshSettings();
                    lastLoopRate = 0.2;
                    loop = S.createPollLoop(update, 0.2, featureId);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    if (ctx.events && ctx.events.off) {
                        ctx.events.off("engine:shop_opened", shopOpened);
                        ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    }
                    if (loop) loop.stop();
                    loop = null; lastLoopRate = 0; resetNotifications(); releaseShop(); resetSources();
                    notificationTree.dispose(); controlTree.dispose();
                    shop = null; container = null; topBar = null; rootPanel = null; hideout = null; mode = 0; model = null; forceSearch = false;
                    for (const filter of filters) filter.active = true;
                    filtersVisible = true;
                    Q.core.hud.refreshRootClasses($.GetContextPanel());
                }
            }, update);
        },
        test() {
            const shop = P.findTraverse($.GetContextPanel(), "CitadelShop");
            if (!shop) return null;
            return { passed: true, name: "Shop panel exists for recent purchases", message: "",
                assertions: [{ passed: true, name: "CitadelShop panel exists" }] };
        }
    });
})();
