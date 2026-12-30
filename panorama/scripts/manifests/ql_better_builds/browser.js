"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
QOL.features.betterBuilds.mountBrowser = function mountBrowser(popup, native, root, life) {
    const BuildGemMine = (function () {
        const REDRAW_GAP_MS = 500;
        function rowView(r) {
            if (!r || r.sync) return "";
            if (r.my) return r.inUse ? "both" : "mine";
            return r.fav || r.valve || r.inUse ? "favorites" : "";
        }
        function inView(v, view) {
            return v === "both" ? view === "favorites" || view === "mine" : !!v && v === view;
        }
        function heroIds(pairs, heroId) {
            const out = [];
            const seen = {};
            if (!(heroId > 0) || !pairs || !pairs.length) return out;
            for (let i = 0; i < pairs.length; i++) {
                const p = pairs[i];
                if (!p || p[1] !== heroId || !(p[0] > 1000) || seen[p[0]]) continue;
                seen[p[0]] = true;
                out.push(p[0]);
            }
            return out;
        }
        function footLine(s) {
            if (!s) return null;
            if (s.state === "asking") return { text: BuildGemI18n.t("split.foot.loading"), busy: true, failed: false };
            if (s.state === "failed")
                return { text: BuildGemI18n.t("split.foot.failed", { retryIn: s.retryIn }), busy: false, failed: true };
            if (s.state === "ready" && s.have < s.total)
                return {
                    text: BuildGemI18n.t("split.foot.loadingCount", { have: String(s.have), total: String(s.total) }),
                    busy: true,
                    failed: false
                };
            return null;
        }
        function emptyLine(heroName) {
            return BuildGemI18n.t("split.empty.none", { hero: heroName });
        }
        function redrawDue(d) {
            return !!d.shown && d.have > d.drawnHave && d.now - d.drawnAt >= REDRAW_GAP_MS;
        }
        return { rowView, inView, heroIds, footLine, emptyLine, redrawDue, REDRAW_GAP_MS };
    })();

    const feature = QOL.features.betterBuilds;
    const { BuildGemI18n, BuildGemRes, BuildGemCheck, BUILD_GEM_ICONS, BUILD_GEM_ANNOTATIONS } = feature;
    const DATA = { ...feature.data };
    const sources = feature.sources(root);
    const { findChild, setClass } = QOL.core.panel;

    const CACHED_WAIT_MS = 70;
    const VEIL_AFTER_MS = 120;
    const SHOW_TIMEOUT_MS = 9000;
    const HOVER_SECONDS = 0.12;
    const PREFETCH_ROWS = 12;
    const PREFETCH_BELOW = 2;
    const SCROLL_FETCH_MS = 400;
    const FAVOURITE_CHECK_MS = 7000;
    const FAVOURITE_CONFIRM_MS = 20000;
    const HERO_ATTEMPTS = 30;
    const REGION_ORDER = ["NA", "EU", "ASIA", "SA", "OCE"];
    const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];

    const COLUMNS = [
        { key: "own", id: "GemColOwn", name: "Score" },
        { key: "updated", id: "GemColUpdated", name: "Updated" },
        { key: "notes", id: "GemColNotes", name: "Notes" },
        { key: "ability", id: "GemColAbility", name: "Maxed first" },
        { key: "used", id: "GemColUsed", name: "Run by" }
    ];
    const USERS_LINE = 4;
    const TOPS = [100, 500, 1000];
    const DEFAULT_TOP = 500;
    const USAGE_WEIGHT = 1.5;
    const SCORE_FULL = 15;
    const METER_STOPS = [
        [227, 154, 75],
        [229, 208, 92],
        [105, 231, 153]
    ];
    const METER_PALE = 0.2;
    const METER_GREEN = 0.7;
    const NARROW_PX = 700;

    const STARTED = Date.now();
    function error(s, e) {
        try {
            $.Msg("[BetterBuildBrowser] " + s + (e ? " (" + e + ")" : ""));
        } catch (x) {}
    }
    const valid = QOL.core.panel.isAlive;
    function byClass(p, cls) {
        try {
            return p.FindChildrenWithClassTraverse(cls)[0] || null;
        } catch (e) {
            return null;
        }
    }
    const child = QOL.core.panel.findTraverse;
    function digits(s) {
        return String(s || "").replace(/[^0-9]/g, "");
    }
    function click(p) {
        try {
            $.DispatchEvent("Activated", p, "mouse");
            return true;
        } catch (e) {
            return false;
        }
    }

    BuildGemI18n.bind(popup);
    const { selector, tabBar, main, list: nativeList, details, entry: searchEntry, loading: nativeLoading } = native;
    const searchTagList = findChild(native.tags, "SearchTagList");
    const stockTags = () => (valid(searchTagList) ? searchTagList.GetChildCount() : 0);
    const originalRows = new Map();
    const searchEnabled = searchEntry.enabled;
    let lastTab = selector.BHasClass("ShowMyBuilds") ? 1 : 2;
    const styles = new Map();
    let alive = true;
    let active = false;
    let workerPanel = null;
    let requestSeq = 0;
    let reopening = false;
    let closedOnce = false;

    function preserve(target, properties) {
        if (!valid(target) || styles.has(target)) return;
        const original = {};
        for (const key of properties) original[key] = target.style[key];
        styles.set(target, original);
    }
    function ownRow(row) {
        if (originalRows.has(row)) return;
        if (originalRows.size >= 128 && originalRows.size % 32 === 0) {
            for (const item of originalRows.keys()) if (!valid(item)) originalRows.delete(item);
            for (const item of styles.keys()) if (!valid(item)) styles.delete(item);
        }
        originalRows.set(row, row.BHasClass("ActiveBuild"));
        preserve(row, ["margin", "padding", "visibility", "backgroundColor", "backgroundImgOpacity", "washColor"]);
    }
    function restoreNative() {
        alive = false;
        requestSeq++;
        if (valid(workerPanel) && !workerPanel.GetAttributeInt("qol_builds_retire", 0) && !reopening && !closedOnce) {
            workerCall("leaving");
        }
        if (valid(popup)) {
            if (popup.gemRes) popup.RemoveClass(popup.gemRes);
            popup.gemRes = "";
        }
        if (valid(searchEntry)) searchEntry.enabled = searchEnabled;
        setClass(selector, "QolBuildsMounted", false);
        if (active) {
            setClass(selector, "ShowMyBuilds", lastTab === 1);
            setClass(selector, "ShowPublicBuilds", lastTab === 2);
        }
        for (const [row, marked] of originalRows) {
            if (!valid(row)) continue;
            if (valid(row.gemLine)) unwrapStock(row.gemLine.GetParent());
            if (row.gemActiveOverride !== undefined && row.BHasClass("ActiveBuild") === row.gemActiveOverride) {
                setClass(row, "ActiveBuild", marked);
            }
            for (const key of [
                "ActiveOverride",
                "Pad",
                "Line",
                "Title",
                "Vis",
                "Use",
                "UseOn",
                "Hooked",
                "Zebra",
                "SyncOwned",
                "SyncHidden",
                "Bot",
                "Bare",
                "AskPass",
                "RowAt",
                "RowId"
            ])
                row["gem" + key] = undefined;
            row.SetAttributeInt("gem_look", 0);
        }
        for (const [target, original] of styles) {
            if (!valid(target)) continue;
            for (const key of Object.keys(original)) {
                if (original[key] !== undefined && original[key] !== "") target.style[key] = original[key];
                else QOL.core.panel.clearStyleProperty(target, key);
            }
        }
    }
    life.onDispose(restoreNative);
    for (const list of [nativeList, nativeLoading]) preserve(list, ["margin", "backgroundColor"]);
    preserve(child(details, "BuildInfo"), ["opacity"]);
    const refreshCategories = feature.watchCategories(
        life,
        root,
        () => child(details, "ShopModsBuild"),
        () => false
    );

    // The native tabs have XML actions. Mount temporary siblings so a live
    // disable restores the original handlers without synthesizing XML callbacks.
    function stockTab(name, token) {
        const tab = life.own($.CreatePanelWithCurrentContext(tabBar));
        if (!tab.BLoadLayoutSnippet("QolBuildsTab")) throw Error("Could not load Better Builds tab");
        tab.AddClass(name);
        byClass(tab, "TabLabel").text = $.Localize(token);
        return tab;
    }
    const nativeTabs = [
        null,
        stockTab("MyBuilds", "#Citadel_HeroBuilds_Tab_MyBuilds"),
        stockTab("PublicBuilds", "#Citadel_HeroBuilds_Tab_PublicBuilds")
    ];
    setClass(selector, "QolBuildsMounted", true);
    BuildGemRes.tag(popup, popup.GetParent());
    const pointOrder = child(details, "AbilityBuildContainer");
    preserve(pointOrder, ["width", "minWidth"]);
    if (valid(pointOrder)) {
        pointOrder.style.width = "fit-children";
        pointOrder.style.minWidth = "500px";
    }
    DATA.groups = REGION_ORDER.filter(r => (DATA.config.regions || ["NA", "EU"]).indexOf(r) >= 0).map(label => ({
        kind: "region",
        label,
        sample: 0,
        size: 0
    }));
    DATA.circles = { top: { position: 100, sample: 0 }, dlns: { titles: 1, finals: 3, events: 0, sample: 0 } };
    DATA.heroes = [];
    DATA.authors = {};
    DATA.home = {};
    DATA.coached = {};
    DATA.analysed = {};
    DATA.site = {};
    DATA.ranks = [];
    DATA.items = [];
    DATA.itemActive = [];
    DATA.itemArt = [];
    DATA.curated = {};
    DATA.windowDays = 90;
    DATA.usageDays = 14;
    DATA.poolDays = 30;
    let relayUrl = DATA.config.relayUrl ? String(DATA.config.relayUrl) : "";
    const DATA_BUILD = Number(DATA.config.dataBuild) || 0;
    const hasPage = !!relayUrl;
    let viaBuilds = !hasPage && DATA_BUILD > 0;
    if (viaBuilds) relayUrl = "builds://" + DATA_BUILD;
    let pageState = "unknown";
    function shownHost(hasPage, viaBuilds) {
        if (hasPage) return "builds.blackmore.academy";
        return "";
    }
    const relayHost = shownHost(hasPage, viaBuilds);
    const pageHost = hasPage ? relayUrl.replace("https://", "").split("/")[0] : "";
    const dataHost = hasPage && DATA.config.dataHost ? String(DATA.config.dataHost) : "";
    function hostWords() {
        return { host: relayHost, mirror: viaBuilds ? "yes" : "no" };
    }
    function listWords() {
        return { host: relayHost, mirror: live.via === "mirror" ? "yes" : "no" };
    }
    function paneHost() {
        return viaBuilds && hasPage ? BuildGemI18n.t("list.host.tryingOther") : relayHost;
    }

    let hero = null;
    let heroTried = 0;
    let regionOn = {};
    (function () {
        const start = DATA.config.regionsOn || ["NA", "EU"];
        DATA.groups.forEach(g => {
            if (start.indexOf(g.label) >= 0) regionOn[g.label] = true;
        });
        if (!DATA.groups.some(g => regionOn[g.label]))
            DATA.groups.forEach(g => {
                regionOn[g.label] = true;
            });
    })();
    let top = DEFAULT_TOP;
    let withDlns = true;
    let sort = "own";
    let sortTurned = false;
    let selectedId = 0;
    let loadingId = 0;
    let stock = {};
    let stockMatchedAt = 0;
    let stockLoadedAt = 0;
    let stockSignature = "";
    const pendingFav = {};
    let activeId = 0;
    let rowPanels = {};
    let bylines = [];
    let titleFits = {};
    let authorLines = [];
    let picked = false;

    const memoryPanel = popup.GetParent();
    let chipsKept = false;
    let chipsUnsaved = false;
    function remember() {
        try {
            memoryPanel.SetAttributeString(
                "build_gem_state",
                JSON.stringify({
                    tab: active,
                    regions: regionsOn(),
                    top,
                    dlns: withDlns,
                    sort,
                    turned: sortTurned,
                    kept: chipsKept,
                    unsaved: chipsUnsaved
                })
            );
        } catch (e) {}
    }
    function recall() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString("build_gem_state", "") || "null");
        } catch (e) {
            return null;
        }
    }
    const VIEW_KEYS = [
        "myNames",
        "myRanks",
        "myCard",
        "pubNames",
        "pubRanks",
        "pubCard",
        "mmrRanks",
        "pubBots",
        "mmrBots",
        "heroAll",
        "nightAll",
        "previewNotes",
        "mySplit",
        "autoUpdate",
        "autoRequeue",
        "requeueChange",
        "mmrAbility",
        "mmrNotes",
        "wholeCats",
        "lang"
    ];
    const VIEW_DEFAULTS = {
        myNames: true,
        myRanks: false,
        myCard: true,
        pubNames: true,
        pubRanks: true,
        pubCard: true,
        mmrRanks: false,
        pubBots: true,
        mmrBots: false,
        heroAll: false,
        nightAll: false,
        previewNotes: false,
        mySplit: false,
        autoUpdate: false,
        autoRequeue: false,
        requeueChange: false,
        mmrAbility: true,
        mmrNotes: false,
        wholeCats: true,
        lang: ""
    };
    function cleanView(v) {
        const out = {};
        VIEW_KEYS.forEach(k => {
            const d = VIEW_DEFAULTS[k];
            const x = v ? v[k] : undefined;
            if (typeof d !== "string") {
                out[k] = typeof x === "boolean" ? x : d;
                return;
            }
            const names = typeof BuildGemI18n === "object" ? BuildGemI18n.languages().map(l => l.name) : [];
            out[k] = typeof x === "string" && (x === "" || x === "pseudo" || names.indexOf(x) >= 0) ? x : d;
        });
        return out;
    }
    function viewKey(v) {
        return Object.keys(v)
            .sort()
            .filter(k => v[k] !== "")
            .map(k => (typeof v[k] === "string" ? k + "=" + v[k] : k + (v[k] ? "1" : "0")))
            .join(",");
    }
    let view = cleanView(null);
    try {
        view = cleanView(JSON.parse(memoryPanel.GetAttributeString("build_gem_view", "") || "null"));
    } catch (e) {}
    function keepView() {
        try {
            memoryPanel.SetAttributeString("build_gem_view", JSON.stringify(view));
        } catch (e) {}
    }
    const LANGUAGE_SETTING = false;
    function langInUse() {
        return LANGUAGE_SETTING ? view.lang : "";
    }
    BuildGemI18n.store(popup, langInUse());
    function applyWhole() {
        setClass(root, "GemWholeOff", !view.wholeCats);
        refreshCategories();
        const shop = findChild(root, "QolBetterBuildsShop");
        if (shop) $.DispatchEvent("Activated", shop, "mouse");
    }
    applyWhole();
    function applyAutoUpdate() {
        try {
            let r = popup;
            while (valid(r) && valid(r.GetParent())) r = r.GetParent();
            if (valid(r)) r.SetHasClass("GemAutoUpdate", !!view.autoUpdate);
        } catch (e) {}
    }
    applyAutoUpdate();
    function applyAutoRequeue() {
        try {
            let r = popup;
            while (valid(r) && valid(r.GetParent())) r = r.GetParent();
            if (valid(r)) {
                r.SetHasClass("GemAutoRequeue", !!view.autoRequeue);
                r.SetHasClass("GemRequeueChange", !!view.autoRequeue && !!view.requeueChange);
            }
        } catch (e) {}
    }
    applyAutoRequeue();
    function requeueMode() {
        return !view.autoRequeue ? "off" : view.requeueChange ? "change" : "on";
    }
    function stockTabKey() {
        return selector.BHasClass("ShowMyBuilds") ? "my" : "pub";
    }
    function stockNames() {
        return view[stockTabKey() + "Names"];
    }
    function stockRanks() {
        return stockNames() && view[stockTabKey() + "Ranks"];
    }
    function stockCard() {
        return view[stockTabKey() + "Card"];
    }
    let cachedIds = {};
    try {
        cachedIds = JSON.parse(memoryPanel.GetAttributeString("build_gem_cached", "") || "{}") || {};
    } catch (e) {
        cachedIds = {};
    }
    function noteCached(id) {
        if (!(id > 0) || cachedIds[id]) return;
        cachedIds[id] = 1;
        try {
            memoryPanel.SetAttributeString("build_gem_cached", JSON.stringify(cachedIds));
        } catch (e) {}
    }
    const missingIds = {};
    function isGone(id) {
        return !!missingIds[id] && !stock[id];
    }
    function learnMissing(ids) {
        const gone = ids.length ? workerCall("missing", { ids }) || {} : {};
        const fresh = [];
        Object.keys(gone).forEach(key => {
            const id = Number(key);
            if (missingIds[id]) return;
            missingIds[id] = true;
            fresh.push(id);
        });
        if (fresh.length) {
            dropRows(fresh);
            reportGone(fresh);
        }
        return gone;
    }

    const ENTITIES = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">" };
    function escapeHtml(s) {
        return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    function buildMark(build, name) {
        return (
            '<span class="GemMarkName">' +
            escapeHtml(name || build.n) +
            '</span> <span class="GemMarkId">' +
            escapeHtml(build.id) +
            "</span>"
        );
    }
    function withBuild(text, build, mark) {
        if (!build) return text;
        return text.indexOf("{build}") >= 0 ? text.replace("{build}", mark) : text + " " + mark;
    }
    function markText(text, build, name) {
        const html = escapeHtml(text || "").replace(/\[\[([^\]]+)\]\]/g, '<span class="GemMarkWord">$1</span>');
        return withBuild(html, build, build ? buildMark(build, name) : "");
    }
    function plainText(s) {
        return String(s || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
            if (code.charAt(0) !== "#") return ENTITIES[code.toLowerCase()] || whole;
            const n = code.charAt(1).toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return n > 0 ? String.fromCharCode(n) : whole;
        });
    }
    function shownHeroName(cls) {
        let n = "";
        try {
            n = cls ? String($.Localize("#" + cls) || "") : "";
        } catch (e) {}
        return n && n.charAt(0) !== "#" ? n : cls || "";
    }
    let censorPanel = null;
    const censoredNames = {};
    function censored(s) {
        s = String(s || "");
        if (censoredNames.hasOwnProperty(s)) return censoredNames[s];
        let out = s;
        try {
            if (!valid(censorPanel)) {
                censorPanel = life.own($.CreatePanelWithCurrentContext(popup));
                censorPanel.style.visibility = "collapse";
            }
            censorPanel.SetDialogVariable("gem_name", s);
            out = String($.Localize("{g:citadel_filtered_string:gem_name}", censorPanel));
            if (out.indexOf("citadel_filtered_string") >= 0) out = s;
        } catch (e) {
            out = s;
        }
        return (censoredNames[s] = out);
    }
    function rowName(row) {
        try {
            return plainText($.Localize("{s:selected_hero_build_name}", row));
        } catch (e) {
            return "";
        }
    }
    function rowInfo(row) {
        let name = "";
        let author = "";
        try {
            name = plainText($.Localize("{s:selected_hero_build_name}", row));
        } catch (e) {}
        try {
            author = digits($.Localize("{d:build_creator}", row));
        } catch (e) {}
        return { panel: row, name, author };
    }
    function nativeRows() {
        const out = [];
        let n = 0;
        try {
            n = nativeList.GetChildCount();
        } catch (e) {}
        for (let i = 0; i < n; i++) {
            const row = nativeList.GetChild(i);
            if (valid(row) && row.BHasClass("HeroBuildListItem")) {
                ownRow(row);
                out.push(rowInfo(row));
            }
        }
        return out;
    }
    function detailsBuildId() {
        try {
            return Number(digits($.Localize("{d:selected_hero_build_id}", details))) || 0;
        } catch (e) {
            return 0;
        }
    }
    function detailsVersion() {
        try {
            return Number(digits($.Localize("{i:selected_hero_build_version}", details))) || 0;
        } catch (e) {
            return 0;
        }
    }

    let annBox = null;
    let annCache = {};
    let annOrder = [];
    const ANN_KEEP = 40;
    function annotationBox() {
        if (!valid(annBox)) {
            annBox = $.CreatePanel("TextEntry", host, "GemAnnBox", { multiline: true });
            try {
                annBox.style.width = "1px";
                annBox.style.height = "1px";
                annBox.style.opacity = "0";
                annBox.hittest = false;
            } catch (e) {}
        }
        return annBox;
    }
    function clipboardText(box) {
        box.text = "";
        $.DispatchEvent("TextEntryInsertFromClipboard", box);
        return String(box.text || "");
    }
    const quietCopy = feature.createQuietCopy(life, sources.selected);
    function readBuildCode() {
        const box = annotationBox();
        let code = "";
        try {
            $.DispatchEvent("CopyStringToClipboard", "", box);
            quietCopy(() => {
                $.DispatchEvent("CitadelCopySelectedBuildContentsToClipboard", details, 0);
            });
            code = clipboardText(box);
        } finally {
            $.DispatchEvent("CopyStringToClipboard", "", box);
            box.text = "";
        }
        return code;
    }
    function annotationsOf(id, version) {
        const k = id + ":" + version;
        return Object.prototype.hasOwnProperty.call(annCache, k) ? annCache[k] : undefined;
    }
    function keepAnnotations(k, build) {
        annCache[k] = build;
        annOrder = annOrder.filter(o => o !== k);
        annOrder.push(k);
        while (annOrder.length > ANN_KEEP) delete annCache[annOrder.shift()];
        const out = {};
        annOrder.forEach(o => {
            out[o] = annCache[o];
        });
        try {
            memoryPanel.SetAttributeString("build_gem_annotations", JSON.stringify(out));
        } catch (e) {}
    }
    function loadAnnotations() {
        annCache = {};
        annOrder = [];
        try {
            const kept = JSON.parse(memoryPanel.GetAttributeString("build_gem_annotations", "") || "{}") || {};
            Object.keys(kept).forEach(k => {
                annCache[k] = kept[k];
                annOrder.push(k);
            });
        } catch (e) {}
    }
    loadAnnotations();
    function readAnnotations() {
        if (!view.previewNotes || typeof BUILD_GEM_ANNOTATIONS === "undefined") return;
        const id = detailsBuildId();
        const version = detailsVersion();
        if (!(id > 0)) return;
        if (!SELL_LINE) {
            const inUse = hudInUse();
            if (inUse && inUse.id === id) return;
        }
        if (annotationsOf(id, version) !== undefined) return;
        let build = null;
        try {
            const code = readBuildCode();
            const b = code ? BUILD_GEM_ANNOTATIONS.decode(code) : null;
            if (b && b.id === id && b.version === version) build = b;
        } catch (e) {
            error("Failed to load the build's notes", e);
        }
        keepAnnotations(id + ":" + version, build);
    }

    let defaultNames = null;
    function buildDefaultNames() {
        defaultNames = {};
        const probe = life.own($.CreatePanelWithCurrentContext(popup));
        probe.style.visibility = "collapse";
        DATA.heroes.forEach(h => {
            try {
                const heroName = shownHeroName(h.cls);
                if (!heroName) return;
                probe.SetDialogVariable("hero_name", heroName);
                ["#Citadel_HeroBuilds_DefaultHeroBuild", "#Citadel_HeroBuilds_BeginnerHeroBuild"].forEach(token => {
                    const k = plainText($.Localize(token, probe));
                    const all = defaultNames[k] || (defaultNames[k] = []);
                    if (all.indexOf(h) < 0) all.push(h);
                });
            } catch (e) {}
        });
        probe.DeleteAsync(0);
    }
    function shopHeroAmong(heroes) {
        let shop = null;
        let i;
        try {
            shop = sources.shop();
        } catch (e) {}
        if (!valid(shop)) return null;
        for (i = 0; i < heroes.length; i++) {
            try {
                if (heroes[i].cls && shop.BHasClass(heroes[i].cls)) return heroes[i];
            } catch (e) {}
        }
        let id = 0;
        try {
            const scene = sources.scene(shop);
            id = valid(scene) ? Number(scene.heroid) || 0 : 0;
        } catch (e) {}
        if (id > 0) for (i = 0; i < heroes.length; i++) if (Number(heroes[i].id) === id) return heroes[i];
        return null;
    }
    function detectHero(rows) {
        if (!defaultNames) buildDefaultNames();
        let i;
        let valveRow = false;
        for (i = 0; i < rows.length; i++) {
            if (rows[i].author !== "0") continue;
            valveRow = true;
            const named = defaultNames[rows[i].name];
            if (!named) continue;
            if (named.length === 1) return named[0];
            const h = shopHeroAmong(named);
            return h;
        }
        const seen = {};
        let ids = rows.map(r => idOfRow(r.panel));
        if (ids.some(id => !id)) ids = askRowIds(rows);
        for (i = 0; i < ids.length; i++) if (ids[i]) seen[ids[i]] = true;
        for (let x = 0; x < DATA.heroes.length; x++) {
            const builds = DATA.heroes[x].builds;
            for (let b = 0; b < builds.length; b++) if (seen[builds[b].id]) return DATA.heroes[x];
        }
        const s = valveRow ? shopHeroAmong(DATA.heroes) : null;
        return s;
    }

    function author(id) {
        return DATA.authors[id] || (String(id) === VALVE_ID ? valveAuthor() : ["", 0, -1, 0, "", 0, 0]);
    }
    const VALVE_ID = "0";
    let VALVE_AUTHOR = null;
    function valveAuthor() {
        const name = BuildGemI18n.t("format.valve");
        if (!VALVE_AUTHOR || VALVE_AUTHOR[0] !== name) VALVE_AUTHOR = [name, 0, -1, 0, "", 0, 0];
        return VALVE_AUTHOR;
    }
    function valveAnswer() {
        return { b: 0, total: 0, last: 0, top: [], hero: [0, 0, 0], rc: 0, rtop: [], _kept: Date.now() };
    }
    function onBoard(a) {
        return a[2] >= 0 && a[3] > 0;
    }
    function boardOff(a) {
        return !!boardOf(a) && !regionOn[boardOf(a)];
    }
    function placeHome(home, authors) {
        Object.keys(home || {}).forEach(id => {
            DATA.home[id] = home[id];
            const a = DATA.authors[id];
            if (a && !(a[3] > 0)) a[2] = home[id];
        });
        Object.keys(authors || {}).forEach(id => {
            const h = DATA.home[id];
            const a = authors[id];
            if (h !== undefined && a && !(a[3] > 0)) a[2] = h;
        });
    }
    function placeCoached(coached, analysed) {
        Object.keys(coached || {}).forEach(id => {
            DATA.coached[id] = coached[id];
        });
        Object.keys(analysed || {}).forEach(id => {
            DATA.analysed[id] = analysed[id];
        });
    }
    function counts(a) {
        return !!a[6] && !boardOff(a) && ((top > 0 && onBoard(a) && a[3] <= cutFor(boardOf(a), top)) || (withDlns && dlnsStrong(a)));
    }
    function botAccount(id) {
        return !!DATA.site && DATA.site[String(id)] === 1;
    }
    function botsShown(tab) {
        return tab === "my" || !!view[tab + "Bots"];
    }
    function botBuild(b) {
        return !!b && (!!b.ai || botAccount(b.a));
    }
    function onTab(a) {
        return !!a[6] && ((onBoard(a) && a[3] <= cutFor(boardOf(a), TOPS[TOPS.length - 1])) || dlnsStrong(a));
    }
    function countsAlone(a) {
        return counts(a) && ((onBoard(a) && a[3] <= cutFor(boardOf(a), 100)) || dlnsStrong(a));
    }
    function cutFor(region, n) {
        for (let i = 0; i < DATA.groups.length; i++) {
            const g = DATA.groups[i];
            if (g.label === region) return g.cuts && g.cuts[n] > 0 ? g.cuts[n] : n;
        }
        return n;
    }
    function runs(a) {
        return counts(a);
    }
    function contribution(build, u) {
        return (u.length > 6 ? u[6] / 10 : 1) * Math.sqrt(((String(u[0]) === String(build.a) ? 0.5 : 1) * u[3]) / 10);
    }
    function usersOf(build) {
        return build.w.filter(u => runs(author(u[0]))).sort((x, y) => contribution(build, y) - contribution(build, x) || y[1] - x[1]);
    }
    function runsOtherMore(build, u) {
        return !u[4];
    }
    const HERO_MIN_WORTH = 3;
    const NIGHT_WORTH = 2;
    function playOf(build, id) {
        if (!hero) return null;
        if (build) return { m: build.m, g: build.g || 0, night: nightGames(build) };
        const g = id && hero.g && hero.g[id] > 0 ? hero.g[id] : 0;
        const night = id ? nightGamesOf(id) : 0;
        return g || night ? playFrom(g, night) : null;
    }
    function playFrom(g, night) {
        const main = g + NIGHT_WORTH * night >= HERO_MIN_WORTH;
        return { m: (main ? 1 : 0) | (main && night > 0 ? 2 : 0), g, night };
    }
    function runnerPlay(u) {
        const on = playFrom(u.length > 7 && u[7] > 0 ? u[7] : 0, nightGamesOf(u[0]));
        on.runner = true;
        return on;
    }
    function headGames(id, recent) {
        if (!view.heroAll) return recent;
        const all = allTimeOf(id);
        return all < 0 ? 0 : all > recent ? all : recent;
    }
    function nightHeadGames(id, recent) {
        if (!view.nightAll) return recent;
        if (!hero || !hero.pa) return 0;
        const all = hero.pa[id] > 0 ? hero.pa[id] : 0;
        return all > recent ? all : recent;
    }
    function allTimeOf(id) {
        if (!hero) return -1;
        if (hero.pv && hero.pv.indexOf(Number(id)) >= 0) return -1;
        if (hero.ga && hero.ga[id] > 0) return hero.ga[id];
        const p = playerAnswers[playerKey(id)];
        if (!p || p.pv || (p.x && p.x.indexOf("s") >= 0)) return -1;
        return p.hero && p.hero.length ? p.hero[0] || 0 : -1;
    }
    function usage(build) {
        return usersOf(build).reduce((t, u) => t + u[3], 0) / 10;
    }
    function gamesOn(build) {
        return usersOf(build).reduce((t, u) => t + u[2], 0);
    }
    function scoreOf(build) {
        if (!build.k) return { total: build.s, parts: false };
        let used = 0;
        usersOf(build).forEach(u => {
            used += contribution(build, u);
        });
        const by = counts(author(build.a)) ? build.k[0] : 0;
        const use = used > 0 ? (USAGE_WEIGHT * Math.log(1 + used)) / Math.LN2 : 0;
        return { total: by + build.k[1] + use, parts: true, author: by, build: build.k[1], use };
    }
    function regionsOn() {
        return DATA.groups.filter(g => regionOn[g.label]).map(g => g.label);
    }
    function badgeImage(badge) {
        const tier = Math.floor(badge / 10);
        const sub = badge % 10;
        if (tier < 1) return "s2r://panorama/images/ranked/badges/rank0/badge_sm_psd.vtex";
        return "s2r://panorama/images/ranked/badges/rank" + tier + "/badge_sm_subrank" + Math.max(1, Math.min(6, sub)) + "_psd.vtex";
    }
    function rankName(badge) {
        const tier = Math.floor(badge / 10);
        const sub = badge % 10;
        if (!badge || !DATA.ranks[tier]) return "";
        const name = DATA.ranks[tier];
        return ROMAN[sub] ? BuildGemI18n.t("format.rankSub", { rank: name, sub: ROMAN[sub] }) : name;
    }
    const SEASON1_SUB = [1000, 1000, 1000, 1000, 1000, 2000];
    function badgeFloor(badge) {
        const tier = Math.floor(badge / 10);
        const sub = badge % 10;
        const xp = DATA.badgeSub || SEASON1_SUB;
        if (tier < 1 || tier > 10 || sub < 1 || sub > xp.length) return -1;
        let perTier = 0;
        let into = 0;
        for (let i = 0; i < xp.length; i++) {
            perTier += xp[i];
            if (i < sub - 1) into += xp[i];
        }
        return (tier - 1) * perTier + into;
    }
    function boardOf(a) {
        return a[2] >= 0 && REGION_ORDER[a[2]] ? REGION_ORDER[a[2]] : "";
    }
    function boardText(a) {
        return boardOf(a) && a[3] > 0 ? boardOf(a) + " #" + a[3] : "";
    }
    function setWins(label, text) {
        label.text = text;
        label.SetHasClass("GemWinsOne", String(text).length === 2);
    }
    function setPlace(label, text) {
        label.text = text;
        label.SetHasClass("GemSpotLong", String(text).length > 2);
        label.SetHasClass("GemSpotThree", String(text).length === 4);
    }
    function nightGames(build) {
        const facts = build.k && build.k.length > 2 && build.k[2] ? build.k[2] : [];
        for (let i = 0; i < facts.length; i++) {
            if (facts[i][0] === "h" && facts[i].length > 3) return facts[i][3] || 0;
            if (facts[i][0] === "p") return facts[i][2] || 0;
        }
        return nightGamesOf(build.a);
    }
    function nightGamesOf(id) {
        return hero && hero.p && hero.p[id] ? hero.p[id] : 0;
    }
    function heroGamesText(games, night) {
        const n = { games, night, days: DATA.poolDays };
        if (!(night > 0)) return games > 0 ? BuildGemI18n.t("tips.score.heroGames.recent", n) : "";
        return BuildGemI18n.t(games > 0 ? "tips.score.heroGames.both" : "tips.score.heroGames.night", n);
    }
    const NAME_PANELS = 800;
    const gameNames = {};
    const nameAsked = {};
    let nameHolder = null;
    let namePanels = 0;
    let nameClock = 0;
    const sessionOwn = { names: {}, settled: {} };
    function session() {
        try {
            if (valid(workerPanel) && workerPanel.gemSession) return workerPanel.gemSession;
        } catch (e) {}
        return sessionOwn;
    }
    function gameName(id) {
        id = Number(id);
        if (!(id > 0)) return "";
        let p = gameNames[id];
        const known = session().names[id];
        if (known && !valid(p)) return known;
        nameAsked[id] = ++nameClock;
        if (!valid(p)) {
            if (namePanels >= NAME_PANELS) {
                const ids = Object.keys(gameNames)
                    .sort((x, y) => nameAsked[x] - nameAsked[y])
                    .slice(0, NAME_PANELS / 4);
                ids.forEach(old => {
                    if (valid(gameNames[old])) gameNames[old].DeleteAsync(0);
                    delete gameNames[old];
                    delete nameAsked[old];
                });
                namePanels -= ids.length;
            }
            if (!valid(nameHolder)) {
                nameHolder = life.own($.CreatePanel("Panel", popup, ""));
                nameHolder.AddClass("GemNames");
            }
            p = $.CreatePanel("CitadelUserName", nameHolder, "");
            try {
                p.accountid = id;
            } catch (e) {}
            gameNames[id] = p;
            namePanels++;
            return "";
        }
        for (let i = 0, n = p.GetChildCount(); i < n; i++) {
            const c = p.GetChild(i);
            if (c.paneltype === "Label") {
                const text = c.text && c.text !== "..." ? c.text : "";
                if (text) session().names[id] = text;
                return text;
            }
        }
        return "";
    }
    const AVATAR_AGAIN_MS = [400, 1000, 2000, 3500, 6000, 10000, 16000, 25000, 40000];
    const AVATAR_SCAN_MS = 100;
    const AVATAR_NAME_WAIT_MS = 40000;
    const AVATARS_A_FRAME = 6;
    let avatarWaiting = [];
    let avatarDue = [];
    let avatarScanAt = 0;
    let avatarsRunning = false;
    function faceOf(id) {
        const f = DATA.faces && DATA.faces[id];
        return f ? String(f) : String(id);
    }
    function showAvatar(panel, id) {
        id = Number(faceOf(id));
        panel.SetAccountID(id);
        if (!(id > 0) || session().settled[id]) return;
        const named = !!gameName(id);
        avatarWaiting.push({ panel, id, at: Date.now(), n: 0, named, renew: false });
        if (!avatarsRunning) {
            avatarsRunning = true;
            life.schedule(0, stepAvatars);
        }
    }
    function stepAvatars() {
        if (!alive || !valid(popup)) {
            avatarsRunning = false;
            return;
        }
        try {
            const now = Date.now();
            if (now - avatarScanAt >= AVATAR_SCAN_MS) {
                avatarScanAt = now;
                avatarWaiting = avatarWaiting.filter(w => {
                    if (!valid(w.panel)) return false;
                    if (!w.named) {
                        if (gameName(w.id)) {
                            w.named = true;
                            w.renew = true;
                            return true;
                        }
                        return now - w.at < AVATAR_NAME_WAIT_MS;
                    }
                    if (w.renew) return true;
                    if (w.n >= AVATAR_AGAIN_MS.length) {
                        session().settled[w.id] = true;
                        return false;
                    }
                    return true;
                });
                avatarDue = avatarWaiting.filter(w => w.renew || (w.named && now >= w.at + AVATAR_AGAIN_MS[w.n]));
            }
            for (let k = 0; k < AVATARS_A_FRAME && avatarDue.length; k++) {
                const w = avatarDue.shift();
                if (!valid(w.panel)) continue;
                w.panel.SetAccountID(0);
                w.panel.SetAccountID(w.id);
                w.n++;
                w.renew = false;
            }
        } catch (e) {
            error("Failed to load avatars", e);
        }
        if (avatarWaiting.length) {
            life.schedule(avatarDue.length ? 0 : AVATAR_SCAN_MS / 1000, stepAvatars);
            return;
        }
        avatarsRunning = false;
    }
    function ownName(a) {
        return a.length > 11 ? a[0] : "";
    }
    function knownName(a, id) {
        return ownName(a) || gameName(faceOf(id)) || a[0] || "";
    }
    function shownName(a, id, fallback) {
        return knownName(a, id) || fallback;
    }
    function gameNameBeside(a, id) {
        const own = ownName(a);
        if (!own) return "";
        const shown = gameName(faceOf(id)) || a[11] || "";
        return shown && String(shown).toLowerCase() !== own.toLowerCase() ? shown : "";
    }
    function dlnsOf(a) {
        return a.length > 7 && a[7] > 0 ? { editions: a[7], finals: a[8], titles: a[9], last: a[10] } : null;
    }
    function dlnsStrong(a) {
        const d = dlnsOf(a);
        return !!d && d.titles >= (DATA.circles.dlns.titles || 1);
    }
    function staffWord(a, id) {
        const d = dlnsOf(a);
        const coached = DATA.coached[id] || 0;
        if (!d || coached * 2 <= d.editions) return "";
        return (DATA.analysed[id] || 0) * 2 > coached ? "ANALYST" : "COACH";
    }
    function ago(unixSeconds) {
        if (!unixSeconds) return "-";
        const secs = Date.now() / 1000 - unixSeconds;
        if (secs < 60) return BuildGemI18n.t("format.age.now");
        if (secs < 3600) return BuildGemI18n.t("format.age.minutes", { n: Math.floor(secs / 60) });
        if (secs < 86400) return BuildGemI18n.t("format.age.hours", { n: Math.floor(secs / 3600) });
        const days = Math.floor(secs / 86400);
        if (days < 60) return BuildGemI18n.t("format.age.days", { n: days });
        if (days < 730) return BuildGemI18n.t("format.age.months", { n: Math.floor(days / 30) });
        return BuildGemI18n.t("format.age.years", { n: Math.floor(days / 365) });
    }
    function stamp(unixSeconds) {
        const d = new Date((unixSeconds + localShift(unixSeconds)) * 1000);
        const two = function (n) {
            return (n < 10 ? "0" : "") + n;
        };
        return BuildGemI18n.t("format.date.stamp", {
            date: day(unixSeconds),
            hours: two(d.getUTCHours()),
            minutes: two(d.getUTCMinutes())
        });
    }
    function day(unixSeconds) {
        const d = new Date((unixSeconds + localShift(unixSeconds)) * 1000);
        return BuildGemI18n.t("format.date.day", {
            day: String(d.getUTCDate()),
            month: BuildGemI18n.month(d.getUTCMonth() + 1),
            year: String(d.getUTCFullYear())
        });
    }
    const shifts = {};
    function localShift(unixSeconds) {
        const hour = Math.floor(unixSeconds / 3600);
        if (shifts[hour] !== undefined) return shifts[hour];
        const t = hour * 3600;
        const hint = -new Date(t * 1000).getTimezoneOffset() * 60;
        let shift = hint;
        try {
            const panel = $.GetContextPanel();
            const date = function (at) {
                panel.SetDialogVariableTime("gem_when", at);
                return $.Localize("{t:s:gem_when}", panel);
            };
            const today = date(t);
            const span = 26 * 3600;
            const first = function (lo, hi, test) {
                while (hi - lo > 1) {
                    const mid = Math.floor((lo + hi) / 2);
                    if (test(mid)) hi = mid;
                    else lo = mid;
                }
                return hi;
            };
            const near = function (midnight) {
                const s = -(midnight % 86400);
                return Math.abs(s + 86400 - hint) < Math.abs(s - hint) ? s + 86400 : s;
            };
            if (today.indexOf("{") < 0 && date(t - span) !== today && date(t + span) !== today) {
                const before = first(t - span, t, at => date(at) === today);
                const after = first(t, t + span, at => date(at) !== today);
                shift = near(before) !== near(after) && t - before < 3 * 3600 ? near(before) : near(after);
            }
        } catch (e) {}
        return (shifts[hour] = shift);
    }
    function thousands(n) {
        return BuildGemI18n.number(n);
    }
    function passes(build) {
        const a = author(build.a);
        if (boardOff(a)) return false;
        if (counts(a)) return true;
        const users = usersOf(build);
        return users.length >= 2 || users.some(u => countsAlone(author(u[0])));
    }
    function placeFact(build) {
        const facts = build && build.k && build.k.length > 2 && build.k[2] ? build.k[2] : [];
        for (let i = 0; i < facts.length; i++) if (facts[i][0] === "b") return facts[i];
        return null;
    }
    function show(panel, on) {
        panel.SetHasClass("GemShown", !!on);
    }
    function hand(panel) {
        try {
            panel.style.cursor = "pointer";
        } catch (e) {}
    }

    const gemTab = life.own($.CreatePanelWithCurrentContext(tabBar));
    gemTab.BLoadLayoutSnippet("GemTab");
    BuildGemI18n.fill(gemTab);
    hand(gemTab);
    gemTab.SetPanelEvent("onactivate", () => {
        activate();
    });

    let earBox = null;
    let popupEar = null;
    let selectorEar = null;
    let earHeard = 0;
    try {
        earBox = life.own($.CreatePanelWithCurrentContext(tabBar));
        earBox.AddClass("GemEarBox");
        popupEar = $.CreatePanel("Panel", earBox, "GemEar");
        selectorEar = $.CreatePanel("Panel", earBox, "GemSelEar");
        [earBox, popupEar, selectorEar].forEach(p => {
            p.hittest = false;
        });
    } catch (e) {
        error("Couldn't listen to the build browser", e);
        popupEar = null;
        selectorEar = null;
    }

    const host = life.own($.CreatePanelWithCurrentContext(main));
    host.BLoadLayoutSnippet("GemHost");
    BuildGemI18n.fill(host);
    main.MoveChildAfter(host, nativeLoading || nativeList);
    ["onactivate", "ondblclick", "oncontextmenu"].forEach(ev => {
        host.SetPanelEvent(ev, () => {});
    });
    const footer = byClass(host, "GemFooter");
    const FOOTER_PX = 22;
    const FOOT_PAD_LEFT = 7.2;
    const FOOT_PAD_RIGHT = 10.7;
    const stockFoot = life.own($.CreatePanelWithCurrentContext(main));
    stockFoot.AddClass("GemStockFoot");
    main.MoveChildAfter(stockFoot, host);
    ["onactivate", "ondblclick", "oncontextmenu"].forEach(ev => {
        stockFoot.SetPanelEvent(ev, () => {});
    });
    [nativeList, nativeLoading].forEach(p => {
        if (valid(p)) p.style.marginBottom = FOOTER_PX + "px";
    });
    if (valid(nativeLoading)) nativeLoading.style.backgroundColor = "#10130D";
    const pageNote = child(host, "GemPageNote");
    const stockHead = life.own($.CreatePanelWithCurrentContext(main));
    stockHead.AddClass("GemStockHead");
    main.MoveChildAfter(stockHead, host);
    ["onactivate", "ondblclick", "oncontextmenu"].forEach(ev => {
        stockHead.SetPanelEvent(ev, () => {});
    });
    let stockHeadPush = 0;
    let myBar = null;
    const headPushes = {};
    function headHolding() {
        const wanted = function (p) {
            return valid(p) && p.GetParent() === stockHead && p.BHasClass("GemShown");
        };
        const empty = valid(myBar) ? child(myBar, "GemMyEmpty") : null;
        return (wanted(pageNote) ? 1 : 0) + (wanted(myBar) ? 2 + (empty && empty.BHasClass("GemShown") ? 4 : 0) : 0);
    }
    const MY_BAR_PX = 30.4;
    function pressStockHead() {
        if (!valid(stockHead) || !valid(nativeList) || active) return;
        const sc = main.actualuiscale_y || 1;
        const holding = headHolding();
        let push = holding === 0 ? 0 : headPushes[holding + "@" + sc];
        if (push === undefined && holding === 2) push = Math.round(MY_BAR_PX * sc) / sc;
        if (push === undefined) return;
        show(stockHead, holding > 0);
        if (push !== stockHeadPush) {
            stockHeadPush = push;
            headPressedAt = Date.now();
            [nativeList, nativeLoading].forEach(p => {
                if (valid(p)) p.style.marginTop = push + "px";
            });
        }
    }
    let headPressedAt = 0;
    const HEAD_SETTLE_MS = 60;
    const stockCover = life.own($.CreatePanelWithCurrentContext(main));
    stockCover.AddClass("GemStockCover");
    stockCover.hittest = false;
    main.MoveChildAfter(stockCover, host);
    let coverOn = false;
    let coverSawLoad = false;
    let coverAt = 0;
    const COVER_WAIT_MS = 150;
    let coverGrowFrom = 0;
    function coverStock(on, fromPress, noLoad) {
        if (!valid(stockCover) || !valid(nativeList)) return;
        if (on) {
            const over = nativeList.actuallayoutheight > 0 ? nativeList : host;
            const push = over === nativeList ? stockHeadPush : 0;
            const sc = main.actualuiscale_y || 1;
            const m = main.GetPositionWithinWindow();
            const b = over.GetPositionWithinWindow();
            const x = Math.round(((b.x - m.x) / sc) * 1000) / 1000;
            const y = Math.round(((b.y - m.y) / sc - push) * 1000) / 1000;
            const w = Math.ceil(over.actuallayoutwidth / sc);
            const h = Math.ceil(over.actuallayoutheight / sc + push);
            if (!(isFinite(x) && isFinite(y) && w > 0 && h > 0)) return;
            stockCover.style.position = x + "px " + y + "px 0px";
            stockCover.style.width = w + "px";
            stockCover.style.height = h + "px";
            coverSawLoad = !fromPress || !!noLoad;
            coverGrowFrom = noLoad ? nativeList.GetChildCount() : 0;
            coverAt = Date.now();
            if (fromPress)
                life.schedule(COVER_WAIT_MS / 1000 + 0.02, () => {
                    if (alive && coverOn) listChanged();
                });
        }
        coverOn = !!on;
        show(stockCover, on);
    }
    const PUB_LOADED_KEY = "build_gem_pub_loaded";
    function pubLoaded(heroId) {
        try {
            return !!(JSON.parse(memoryPanel.GetAttributeString(PUB_LOADED_KEY, "") || "{}") || {})[heroId];
        } catch (e) {
            return false;
        }
    }
    function notePubLoaded(heroId) {
        try {
            const got = JSON.parse(memoryPanel.GetAttributeString(PUB_LOADED_KEY, "") || "{}") || {};
            if (got[heroId]) return;
            got[heroId] = true;
            memoryPanel.SetAttributeString(PUB_LOADED_KEY, JSON.stringify(got));
        } catch (e) {}
    }
    function placeStockHead() {
        if (!valid(stockHead) || !valid(pageNote) || !valid(nativeList)) return;
        if (active) {
            show(stockHead, false);
            return;
        }
        if (Date.now() - headPressedAt < HEAD_SETTLE_MS) return;
        const sc = main.actualuiscale_y || 1;
        const holding = headHolding() > 0;
        const push = holding && stockHead.actuallayoutheight > 0 ? Math.round((stockHead.actuallayoutheight / sc) * 1000) / 1000 : 0;
        if (push > 0 && stockHead.actuallayoutheight > 0) headPushes[headHolding() + "@" + sc] = push;
        const top = Math.max(
            0,
            Math.round((nativeList.GetPositionWithinWindow().y - main.GetPositionWithinWindow().y) / sc - stockHeadPush)
        );
        if (!isFinite(top)) return;
        const at = "0px " + top + "px 0px";
        if (stockHead.gemAt !== at) {
            stockHead.gemAt = at;
            stockHead.style.position = at;
        }
        if (!stockHead.gemFit) {
            stockHead.gemFit = true;
            stockHead.style.height = "fit-children";
        }
        show(stockHead, holding);
        if (push !== stockHeadPush) {
            stockHeadPush = push;
            [nativeList, nativeLoading].forEach(p => {
                if (valid(p)) p.style.marginTop = push + "px";
            });
        }
    }
    let hostWidth = 0;
    let hostWidthKey = "";
    function setHostWidth(width) {
        hostWidth = width;
        host.style.width = width + "px";
        stockFoot.style.width = width + "px";
        stockHead.style.width = width + "px";
    }
    (function () {
        try {
            const pm = popup.GetParent();
            hostWidthKey = Math.round(pm.actuallayoutwidth) + "x" + Math.round(pm.actuallayoutheight) + "@" + pm.actualuiscale_x;
            const kept = String(pm.GetAttributeString("build_gem_host_width", "")).split("=");
            if (kept[0] === hostWidthKey && Number(kept[1]) > 0) setHostWidth(Number(kept[1]));
        } catch (e) {}
    })();
    function fitHost() {
        const scale = host.actualuiscale_x || 1;
        const width = Math.round((main.actuallayoutwidth - details.actuallayoutwidth) / scale);
        if (width > 0 && width !== hostWidth) {
            setHostWidth(width);
            try {
                popup.GetParent().SetAttributeString("build_gem_host_width", hostWidthKey + "=" + width);
            } catch (e) {}
        }
        if (host.actuallayoutwidth > 0) host.SetHasClass("GemNarrow", host.actuallayoutwidth / scale < NARROW_PX);
    }
    const TOOLBAR_GAP = 10;
    const TOOLBAR_FIXED = 15.6;
    const toolbar = byClass(host, "GemToolbar");
    const regionsRow = child(toolbar, "GemRegions");
    const playersRow = child(toolbar, "GemPlayers");
    function fitToolbar() {
        if (!alive || !valid(toolbar) || !(toolbar.actuallayoutwidth > 0)) return;
        const need =
            (TOOLBAR_GAP + TOOLBAR_FIXED) * (toolbar.actualuiscale_x || 1) + regionsRow.desiredlayoutwidth + playersRow.desiredlayoutwidth;
        toolbar.SetHasClass("GemToolbarWrap", need > toolbar.actuallayoutwidth);
    }
    const listPanel = child(host, "GemList");
    const statusLabel = child(host, "GemStatus");
    markMessage();
    statusLabel.SetPanelEvent("onmouseover", () => {
        afterRest(statusLabel, () => {
            if (!statusPlain || (!statusCut && !statusLong)) return;
            showFoot(statusLabel, [statusPlain], { html: statusHtml, error: statusError });
        });
    });
    statusLabel.SetPanelEvent("onmouseout", () => {
        hideFoot();
    });

    const regionChips = {};
    const topChips = [];
    let dlnsChip = null;
    const headers = {};
    function barFor(n) {
        const g = DATA.groups[0];
        return g && g.bars && g.bars[n] > 0 ? g.bars[n] : 0;
    }
    function ptsFor(region, n) {
        for (let i = 0; i < DATA.groups.length; i++) {
            const g = DATA.groups[i];
            if (g.label === region) return g.pts && g.pts[n] > 0 ? g.pts[n] : 0;
        }
        return 0;
    }
    function chip(parent, label, tip, onClick) {
        const c = $.CreatePanel("Panel", parent, "");
        c.BLoadLayoutSnippet("GemChip");
        child(c, "GemChipLabel").text = label;
        if (tip) infoTip(c, tip);
        c.SetPanelEvent("onactivate", () => {
            onClick();
            if (tip && c.BHasHoverStyle()) showInfo(c, tip);
        });
        hand(c);
        return c;
    }
    (function buildToolbar() {
        const regions = regionsRow;
        const players = playersRow;
        DATA.groups.forEach(g => {
            regionChips[g.label] = chip(regions, regionShort(g.label), tipRegion(g), () => {
                toggleRegion(g.label);
            });
            regionChips[g.label].AddClass("GemRegion" + g.label);
        });
        const word = function (text) {
            const l = $.CreatePanel("Label", players, "");
            l.AddClass("GemChipWord");
            l.text = text;
        };
        const chipsAt = {
            "pill:dlns": function () {
                dlnsChip = chip(players, BuildGemI18n.t("format.dlns"), tipDlns, toggleDlns);
                dlnsChip.AddClass("GemChipDlns");
            },
            "pill:tops": function () {
                TOPS.forEach(n => {
                    const c = chip(players, BuildGemI18n.t("list.chip.top", { n: String(n) }), tipTop(n), () => {
                        setTop(n);
                    });
                    c.AddClass("GemChipTop");
                    c.AddClass("GemChipTop" + n);
                    topChips.push(c);
                });
            }
        };
        BuildGemI18n.parts("list.chip.either").forEach(p => {
            if (typeof p !== "string") {
                if (chipsAt[p.token]) chipsAt[p.token]();
            } else if (p.trim()) word(p.trim());
        });
        [regions, players].forEach(row => {
            const last = row.GetChild(row.GetChildCount() - 1);
            if (last) last.style.marginRight = "0px";
        });
        COLUMNS.forEach(col => {
            const h = child(host, col.id);
            headers[col.key] = h;
            if (col.key === "used") {
                h.SetPanelEvent("onmouseover", () => {
                    afterRest(h, () => {
                        showCover(h);
                    });
                });
                h.SetPanelEvent("onmouseout", hideCover);
            } else
                infoTip(
                    h,
                    { own: tipScoreHead, ability: tipAbilityHead, notes: tipNotesHead, updated: tipUpdatedHead }[col.key],
                    byClass(h, "GemColumnIcon")
                );
            h.SetPanelEvent("onactivate", () => {
                sortBy(col.key);
            });
            hand(h);
        });
    })();

    function nothingChosen() {
        const regions = regionsOn().length === 0;
        const players = top === 0 && !withDlns;
        return regions && players ? "both" : regions ? "regions" : players ? "players" : "";
    }
    function paintToolbar() {
        DATA.groups.forEach(g => {
            regionChips[g.label].SetHasClass("GemChipOn", !!regionOn[g.label]);
        });
        topChips.forEach((c, i) => {
            c.SetHasClass("GemChipOn", TOPS[i] === top);
        });
        dlnsChip.SetHasClass("GemChipOn", withDlns);
        COLUMNS.forEach(col => {
            headers[col.key].SetHasClass("GemColumnSorted", col.key === sortNow());
            headers[col.key].SetHasClass("GemColumnTurned", col.key === sortNow() && turnedNow());
        });
    }

    function minsAgo(unixSeconds) {
        const mins = unixSeconds ? Math.floor((Date.now() / 1000 - unixSeconds) / 60) : 0;
        return mins < 1
            ? BuildGemI18n.t("format.ago.justNow")
            : mins < 120
              ? BuildGemI18n.t("format.ago.minutes", { n: mins })
              : BuildGemI18n.t("format.ago.hours", { n: Math.floor(mins / 60) });
    }
    function loadingKind() {
        return chan.kind === "heroes" ? "heroes" : chan.kind === "registry" || chan.kind === "registryCache" ? "playerData" : "builds";
    }
    function stepWords(note) {
        let m;
        if ((m = /^(player registry|hero list) (\d+)(?: of (\d+))? KB$/.exec(note))) {
            return BuildGemI18n.t(m[3] ? "list.footer.step.download" : "list.footer.step.downloadSoFar", {
                what: m[1] === "player registry" ? "registry" : "heroes",
                got: m[2],
                total: m[3] || ""
            });
        }
        if ((m = /^fetching (\d+) missing parts?$/.exec(note))) return BuildGemI18n.t("list.footer.step.missing", { n: Number(m[1]) });
        return BuildGemI18n.t("list.footer.loading", { what: loadingKind() });
    }
    function updateFreshness() {
        const label = child(footer, "GemFreshness");
        if (!valid(label)) return;
        let text = "";
        let foot = null;
        let busy = false;
        let newer = false;
        const since = live.generated || live.at;
        const when = minsAgo(since);
        const failed = live.state === "failed" || heroes.state === "failed";
        const lost = heroes.state === "ready" && !hero && heroTried >= HERO_ATTEMPTS;
        planRetry();
        const mineLine =
            myShown() && myView === "mine"
                ? BuildGemMine.footLine({ state: mine.state, have: mine.have, total: mine.ids.length, retryIn: mineRetryIn() })
                : null;
        if (mineLine) {
            text = mineLine.text;
            busy = mineLine.busy;
        } else if (live.state === "live" && chan.busy && chan.key === "page-again") {
            text = BuildGemI18n.t("list.footer.reconnecting", { host: relayHost });
            busy = true;
            foot = function () {
                return [
                    BuildGemI18n.t("list.footTip.refreshed", { date: stamp(since) }),
                    BuildGemI18n.t("list.footTip.via", listWords()),
                    BuildGemI18n.t("list.footTip.tryingNow", { host: relayHost })
                ];
            };
        } else if (live.state === "live" && chan.busy && chan.kind === "hero" && !chan.quiet) {
            text = BuildGemI18n.t("list.footer.refreshing");
            busy = true;
            foot = function () {
                return [
                    BuildGemI18n.t("list.footTip.refreshed", { date: stamp(since) }),
                    BuildGemI18n.t("list.footTip.via", listWords()),
                    BuildGemI18n.t("list.footTip.onItsWay")
                ];
            };
        } else if (live.state === "live") {
            newer = !!laterAnswer && !live.failedBehind && active;
            text = live.failedBehind
                ? BuildGemI18n.t("list.footer.refreshFailed", { failed: minsAgo(live.failedAt), when })
                : BuildGemI18n.t("list.footer.refreshed", { when });
            foot = function () {
                return [
                    BuildGemI18n.t("list.footTip.refreshed", { date: stamp(since) }),
                    BuildGemI18n.t("list.footTip.via", listWords()),
                    live.failedBehind
                        ? BuildGemI18n.t("list.footTip.retrying", { retry: retryIn() })
                        : laterAnswer
                          ? BuildGemI18n.t("list.footTip.newerCame")
                          : viaBuilds && hasPage && pageAgain.at
                            ? BuildGemI18n.t("list.footTip.tryingAgain", { host: relayHost, retry: pageAgainIn() })
                            : viaBuilds && hasPage && pageAgainDue()
                              ? BuildGemI18n.t("list.footTip.tryingNow", { host: relayHost })
                              : ""
                ];
            };
        } else if (failed) {
            text = BuildGemI18n.t("list.footer.loadFailed", { what: heroes.state === "failed" ? "heroes" : "builds", retry: retryIn() });
        } else if (lost) {
            text = BuildGemI18n.t("list.footer.heroLost", { retry: retryIn() });
        } else if (heroes.state === "ready" && !hero) {
            text = BuildGemI18n.t("list.footer.findingHero");
            busy = true;
        } else if (chan.busy && (chan.waiting || !(chan.behind || chan.quiet))) {
            text = chan.waiting
                ? BuildGemI18n.t("list.footer.waiting", hostWords())
                : chan.note || BuildGemI18n.t("list.footer.loading", { what: loadingKind() });
            busy = true;
        } else {
            text = hero ? BuildGemI18n.t("list.footer.loading", { what: "builds" }) : BuildGemI18n.t("list.footer.starting");
            busy = true;
        }
        label.text = text;
        footer.SetHasClass("GemHasNewer", newer);
        const spinner = child(footer, "GemSpinner");
        if (valid(spinner)) show(spinner, busy);
        label.SetHasClass(
            "GemLiveFailed",
            mineLine ? mineLine.failed : (failed && live.state !== "live") || lost || heroes.state === "none"
        );
        label.SetHasClass("GemLiveWarn", !mineLine && live.state === "live" && !!live.failedBehind);
        if (foot) footTip(label, foot);
        else {
            label.SetPanelEvent("onmouseover", () => {});
            label.SetPanelEvent("onmouseout", () => {});
            try {
                $.DispatchEvent("UIHideTextTooltip", label);
            } catch (e) {}
            hideFoot();
        }
    }
    const RETRY_SECONDS = [10, 30, 60, 120, 300];
    const retry = { step: 0, at: 0, seq: 0 };
    function retryDue() {
        return (
            heroes.state === "failed" ||
            live.state === "failed" ||
            (live.state === "live" && !!live.failedBehind) ||
            (heroes.state === "ready" && !hero && heroTried >= HERO_ATTEMPTS)
        );
    }
    function planRetry() {
        if (retry.at || !retryDue()) return;
        const wait = RETRY_SECONDS[Math.min(retry.step, RETRY_SECONDS.length - 1)] * (0.85 + Math.random() * 0.3);
        retry.step++;
        retry.at = Date.now() + wait * 1000;
        const seq = ++retry.seq;
        const beat = function () {
            if (!alive || seq !== retry.seq) return;
            if (!retryDue()) {
                retry.at = 0;
                return;
            }
            if (Date.now() >= retry.at) {
                retry.at = 0;
                retryLive();
                return;
            }
            updateFreshness();
            countFailLine();
            life.schedule(1.0, beat);
        };
        life.schedule(1.0, beat);
    }
    function retryIn() {
        const s = Math.max(1, Math.ceil((retry.at - Date.now()) / 1000));
        return s < 60
            ? BuildGemI18n.t("browser.wait.in", { unit: "s", n: s })
            : BuildGemI18n.t("browser.wait.in", { unit: "min", n: Math.ceil(s / 60) });
    }
    function retryLive() {
        if (heroes.state === "failed") {
            heroes.state = "off";
            live.note = "";
            startData();
        } else if (live.state === "failed" || (live.state === "live" && live.failedBehind)) {
            live.failedBehind = "";
            if (live.state === "failed") {
                live.state = "off";
                live.note = "";
            }
            if (hero) startLive(true);
            else heroTried = 0;
        } else if (heroes.state === "ready" && !hero && heroTried >= HERO_ATTEMPTS) {
            heroTried = 0;
        } else return;
        updateFreshness();
        drawAgain();
    }

    const STATUS_SECONDS = 4;
    const STATUS_ERROR_SECONDS = 8;
    let statusSeq = 0;
    let statusPlain = "";
    let statusCut = false;
    let statusHtml = "";
    let statusError = false;
    let statusLong = false;
    let statusProbe = null;
    function measureStatus(seq, build) {
        if (!valid(statusProbe)) {
            statusProbe = life.own($.CreatePanelWithCurrentContext(popup));
            statusProbe.BLoadLayoutSnippet("GemStatusProbe");
            try {
                statusProbe.hittest = false;
            } catch (e) {}
        }
        child(statusProbe, "GemStatusProbeText").text = statusLabel.text;
        const bar = statusLabel.GetParent();
        const scale = bar.actualuiscale_x || 1;
        const takes = footRightTakes(scale);
        const room = bar.actuallayoutwidth - (FOOT_PAD_LEFT + FOOT_PAD_RIGHT) * scale - takes;
        statusLabel.style.maxWidth = build || !(room > 0) ? "100000px" : Math.floor(room / scale) + "px";
        life.schedule(0, () => {
            if (!alive || seq !== statusSeq || !valid(statusLabel) || !valid(statusProbe)) return;
            statusLong = room > 0 && child(statusProbe, "GemStatusProbeText").actuallayoutwidth > room + 2;
        });
    }
    function footRightTakes(scale) {
        const b = child(footer, "GemSettings");
        return valid(b) ? b.actuallayoutwidth + (14.7 - 8.1) * scale : 0;
    }
    function setStatus(text, isError, build) {
        const seq = ++statusSeq;
        statusPlain = withBuild(text || "", build, build ? build.n + " " + build.id : "");
        statusHtml = markText(text, build);
        statusError = !!isError;
        statusCut = false;
        statusLong = false;
        statusLabel.text = markText(text, build);
        statusLabel.SetHasClass("GemError", !!isError);
        statusLabel.SetHasClass("GemStatusFitting", !!build);
        markMessage();
        if (text) measureStatus(seq, build);
        if (build) fitStatus({ seq, text, build, n: build.n.length, whole: -1, lastN: -1, tries: 0 }, 0);
        if (text) expireStatus(seq, isError ? STATUS_ERROR_SECONDS : STATUS_SECONDS);
    }
    function fitStatus(f, waits) {
        life.schedule(0.0, () => {
            if (!alive || f.seq !== statusSeq || !valid(statusLabel)) return;
            const bar = statusLabel.GetParent();
            const scale = bar.actualuiscale_x || 1;
            const takes = footRightTakes(scale);
            const room = bar.actuallayoutwidth - (FOOT_PAD_LEFT + FOOT_PAD_RIGHT) * scale - takes;
            const whole = statusLabel.contentwidth;
            const over = whole - room;
            const full = f.build.n.length;
            if (whole === f.whole && waits < 8) {
                fitStatus(f, waits + 1);
                return;
            }
            const letter =
                f.lastN >= 0 && f.lastN !== f.n && whole !== f.whole
                    ? Math.abs(f.whole - whole) / Math.abs(f.lastN - f.n)
                    : whole / Math.max(1, statusPlain.length);
            let n = f.n;
            if (over > 0.5 && n > 1) n = Math.max(1, n - Math.ceil(over / letter));
            else if (statusCut && f.tries < 6 && n < full && -over > 1.5 * letter) n = Math.min(full, n + Math.floor(-over / letter - 0.5));
            if (n === f.n || f.tries >= 10) {
                statusLabel.RemoveClass("GemStatusFitting");
                markMessage();
                return;
            }
            f.lastN = f.n;
            f.whole = whole;
            f.n = n;
            f.tries++;
            statusCut = n < full;
            statusLabel.text = markText(f.text, f.build, statusCut ? f.build.n.slice(0, n).replace(/\s+$/, "") + "\u2026" : "");
            fitStatus(f, 0);
        });
    }
    function expireStatus(seq, wait) {
        life.schedule(wait, () => {
            if (!alive || seq !== statusSeq || !valid(statusLabel)) return;
            if (statusLabel.BHasHoverStyle()) {
                expireStatus(seq, 1);
                return;
            }
            statusLabel.text = statusPlain = "";
            statusCut = false;
            markMessage();
        });
    }
    let versionSaid = "";
    let versionRequired = false;
    const NOTICE_HOSTS = /(^|\.)(blackmore\.academy|gamebanana\.com)$/;
    function noticeTextOk(text) {
        if (typeof text !== "string" || !text || text.length > 300) return false;
        if (/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(text)) return false;
        if (/(^|[^0-9])[0-9]{1,3}(\.[0-9]{1,3}){3}(?![0-9])/.test(text)) return false;
        const hosts = text.toLowerCase().match(/([a-z0-9-]+\.)+[a-z][a-z0-9-]+(?![a-z0-9-])/g) || [];
        return hosts.every(h => NOTICE_HOSTS.test(h));
    }
    function seasonWords(p, key) {
        if (!p || typeof p !== "object") return "";
        const s = function (v) {
            return typeof v === "string" ? v : "";
        };
        if (!s(p.season)) return "";
        return BuildGemI18n.t(key, {
            season: s(p.season),
            next: s(p.next),
            start: s(p.start),
            end: s(p.end),
            started: p.started === "yes" ? "yes" : "no",
            until: p.until === "date" || p.until === "late" ? p.until : "open"
        });
    }
    function showNotice(json, kept) {
        const strip = pageNote;
        let notice = null;
        if (!valid(strip)) return;
        try {
            notice = JSON.parse(json);
        } catch (e) {}
        const update = notice && typeof notice.latest === "string" && /^[0-9.]+$/.test(notice.latest) ? notice.latest : "";
        const said = update ? "v" + update + (notice.required ? " required" : " available") : "";
        let text = notice && typeof notice.text === "string" && notice.text !== said ? notice.text : "";
        const worded = text ? seasonWords(notice.season, "list.season.notice") : "";
        if (worded) text = worded;
        const refused = !!text && !noticeTextOk(text);
        let refusedBefore = "";
        try {
            refusedBefore = memoryPanel.GetAttributeString("build_gem_notice_refused", "");
        } catch (e) {}
        if (refused && !kept && notice.text !== refusedBefore) error("Couldn't show the notice");
        if (refused) text = "";
        if (!kept) {
            try {
                memoryPanel.SetAttributeString("build_gem_notice_refused", refused ? notice.text : "");
            } catch (e) {}
        }
        const tone = notice && (notice.tone === "warning" || notice.tone === "danger") ? notice.tone : "info";
        if (!kept) {
            try {
                memoryPanel.SetAttributeString("build_gem_notice", said || text ? json : "");
            } catch (e) {}
        }
        const words = child(strip, "GemPageNoteWords");
        words.text = text;
        strip.SetHasClass("GemNoteWarning", tone === "warning");
        strip.SetHasClass("GemNoteDanger", tone === "danger");
        let closedFor = "";
        try {
            closedFor = memoryPanel.GetAttributeString("build_gem_notice_closed", "");
        } catch (e) {}
        const key = tone + "\n" + text;
        const close = child(strip, "GemPageNoteClose");
        if (valid(close) && !close.gemReady) {
            close.gemReady = true;
            hand(close);
            close.SetPanelEvent("onactivate", () => {
                try {
                    memoryPanel.SetAttributeString("build_gem_notice_closed", strip.gemKey || "");
                } catch (e) {}
                show(strip, false);
                life.schedule(0.0, placeStockHead);
            });
        }
        strip.gemKey = key;
        show(strip, !!text && closedFor !== key);
        if (text) life.schedule(0.0, placePageNote);
        life.schedule(0.0, placeStockHead);
        versionSaid = update ? BuildGemI18n.t("list.notice.version", { version: update, required: notice.required ? "yes" : "no" }) : "";
        versionRequired = !!update && !!notice.required;
        drawSync();
    }
    const NOTE_MULTI_TOPS = [
        [1, 0.75],
        [4 / 3, 1.12],
        [1.54074, 0.75],
        [2, 1.25]
    ];
    const NOTE_ONE_TOPS = [
        [1, -0.4],
        [4 / 3, 0.35],
        [1.54074, -0.4],
        [2, 0.1]
    ];
    function noteIconTop(t, sc) {
        if (sc <= t[0][0]) return t[0][1];
        for (let i = 1; i < t.length; i++)
            if (sc <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (sc - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
        return t[t.length - 1][1];
    }
    const NOTE_CLOSE_TOP = -5.08;
    const NOTE_CLOSE_RIGHT = -9.15;
    function placePageNote() {
        const strip = pageNote;
        if (!valid(strip) || !strip.BHasClass("GemShown")) return;
        try {
            const sc = strip.actualuiscale_y || 1;
            const line = child(strip, "GemPageNoteLine");
            const lineH = (1 / sc).toFixed(4) + "px";
            if (valid(line) && line.gemH !== lineH) {
                line.gemH = lineH;
                line.style.height = lineH;
            }
            const words = child(strip, "GemPageNoteWords");
            const multi = valid(words) && words.actuallayoutheight / sc > 25;
            strip.SetHasClass("GemNoteMulti", multi);
            const iconTop = noteIconTop(multi ? NOTE_MULTI_TOPS : NOTE_ONE_TOPS, sc).toFixed(3) + "px";
            const icon = strip.GetChild(0);
            if (valid(icon) && icon.gemTop !== iconTop) {
                icon.gemTop = iconTop;
                icon.style.marginTop = iconTop;
            }
            const close = child(strip, "GemPageNoteClose");
            const glyph = valid(close) ? close.GetChild(0) : null;
            if (!valid(icon) || !valid(glyph) || !(strip.actuallayoutwidth > 0) || !(glyph.actuallayoutwidth > 0)) return;
            const sx = strip.GetPositionWithinWindow().x;
            const ip = icon.GetPositionWithinWindow();
            const gp = glyph.GetPositionWithinWindow();
            const inset = ip.x - sx;
            const off = sx + strip.actuallayoutwidth - inset - (gp.x + glyph.actuallayoutwidth);
            const offY = Math.floor(ip.y + (icon.actuallayoutheight - glyph.actuallayoutheight) / 2) - gp.y;
            const right = (typeof close.gemRight === "number" ? close.gemRight : NOTE_CLOSE_RIGHT) - Math.round(off / sc);
            const top = (typeof close.gemTop === "number" ? close.gemTop : NOTE_CLOSE_TOP) + Math.round(offY / sc);
            const margin = top.toFixed(4) + "px " + right.toFixed(4) + "px -28px 0px";
            close.gemRight = right;
            close.gemTop = top;
            if (close.gemMargin !== margin) {
                close.gemMargin = margin;
                close.style.margin = margin;
            }
        } catch (e) {}
    }
    function markMessage() {
        const bar = statusLabel.GetParent();
        const unseen = statusLabel.BHasClass("GemStatusFitting");
        bar.SetHasClass("GemMessage", !!statusLabel.text && !unseen);
    }

    let scores = {};
    const LIST_CAP = 100;
    function visibleBuilds() {
        scores = {};
        if (!hero || nothingChosen()) return [];
        const bots = botsShown("mmr");
        let builds = hero.builds.filter(b => passes(b) && !isGone(b.id) && (bots || !botBuild(b)));
        const players = {};
        const games = {};
        builds.forEach(b => {
            scores[b.id] = scoreOf(b);
            if (sortNow() === "used") {
                players[b.id] = usersOf(b).length;
                games[b.id] = usage(b);
            }
        });
        const byScore = function (a, b) {
            return scores[b.id].total - scores[a.id].total || b.id - a.id;
        };
        if (builds.length > LIST_CAP) builds = builds.sort(byScore).slice(0, LIST_CAP);
        if (sortNow() === "ability") {
            const firstKey = {};
            builds.forEach(b => {
                const m = maxedOf(b);
                firstKey[b.id] = m.length ? m[0].slot : 99;
            });
            return builds.sort((a, b) => {
                const ka = firstKey[a.id];
                const kb = firstKey[b.id];
                if (ka !== kb) return ka === 99 ? 1 : kb === 99 ? -1 : sortTurned ? kb - ka : ka - kb;
                return byScore(a, b);
            });
        }
        if (sortNow() === "notes") {
            const shareOf = {};
            builds.forEach(b => {
                shareOf[b.id] = notesShareOf(b);
            });
            return builds.sort((a, b) => {
                const sa = shareOf[a.id];
                const sb = shareOf[b.id];
                if (sa !== sb) return sa < 0 ? 1 : sb < 0 ? -1 : sortTurned ? sa - sb : sb - sa;
                return byScore(a, b);
            });
        }
        const cmp =
            {
                own: byScore,
                used: function (a, b) {
                    return players[b.id] - players[a.id] || games[b.id] - games[a.id] || byScore(a, b);
                },
                updated: function (a, b) {
                    return b.u - a.u || byScore(a, b);
                }
            }[sortNow()] || byScore;
        builds.sort(cmp);
        return turnedNow() ? builds.reverse() : builds;
    }
    function meterColour(share) {
        const t = Math.max(0, Math.min(1, (share - METER_PALE) / (METER_GREEN - METER_PALE))) * (METER_STOPS.length - 1);
        const k = Math.min(METER_STOPS.length - 2, Math.floor(t));
        const from = METER_STOPS[k];
        const to = METER_STOPS[k + 1];
        return (
            "#" +
            [0, 1, 2]
                .map(i => {
                    const v = Math.round(from[i] + (to[i] - from[i]) * (t - k)).toString(16);
                    return v.length < 2 ? "0" + v : v;
                })
                .join("")
        );
    }
    const TIP_SCROLL_ROWS = 13;
    const TIP_ROWS = 20;
    const TIP_GAP = 4;
    const TIP_ARROW = 9.5;
    const TIP_CLEAR = 6;
    const TIP_EDGE = 8;
    const TIP_ARROW_IN = 18;
    const TIP_ARROW_MIN = 14;
    const TIP_BESIDE = 10;
    let tip = null;
    let tipSeq = 0;
    let tipShown = 0;
    let tipLeave = 0;
    const TIP_CROSS_S = 0.5;
    const TIP_LEAVE_S = 0.12;
    const TIP_HALO = 10;
    const TIP_OPEN_S = 0.15;
    const RUNBY_OPEN_S = TIP_OPEN_S;
    const TIP_WARM_S = 0.4;
    let tipCoolAt = 0;
    function tipsUp() {
        return [tip, tipSpare, infoPanel, infoSpare, card, cardSpare, footPanel, coverPanel].some(p => valid(p) && p.BHasClass("GemShown"));
    }
    function tipsWarm() {
        return tipsUp() || Date.now() < tipCoolAt;
    }
    function tipGone() {
        tipCoolAt = Date.now() + TIP_WARM_S * 1000;
    }
    const RETIRE_S = 0.25;
    let retired = [];
    let tipHandover = false;
    function retire(p) {
        if (!valid(p)) return;
        if (retired.indexOf(p) < 0) retired.push(p);
        life.schedule(RETIRE_S, () => {
            if (alive) flushRetired(null);
        });
    }
    function flushRetired(keep) {
        const going = retired;
        retired = [];
        going.forEach(p => {
            if (p === keep) return;
            if (valid(p)) {
                show(p, false);
                hideArrow(p);
            }
        });
    }
    function vanish(p) {
        if (tipHandover) retire(p);
        else {
            show(p, false);
            hideArrow(p);
        }
    }
    function swapOut(fn) {
        tipHandover = true;
        try {
            fn();
        } finally {
            tipHandover = false;
        }
    }
    function afterRest(panel, open) {
        const n = (panel.gemRest || 0) + 1;
        panel.gemRest = n;
        if (tipsWarm()) {
            open();
            return;
        }
        life.schedule(TIP_OPEN_S, () => {
            if (panel.gemRest === n && alive && valid(panel) && panel.BHasHoverStyle()) open();
        });
    }
    let tipSpare = null;
    function runByTip() {
        if (valid(tip)) return tip;
        const t = (tip = life.own($.CreatePanelWithCurrentContext(popup)));
        t.BLoadLayoutSnippet("GemRunByTip");
        try {
            t.hittest = true;
            t.hittestchildren = true;
        } catch (e) {}
        t.SetPanelEvent("onmouseover", () => {
            if (t === tip) tipLeave++;
        });
        t.SetPanelEvent("onmouseout", () => {
            if (t === tip) leaveRunBy(TIP_LEAVE_S);
        });
        life.listen("StyleFlagsChanged", t, p => {
            if (p === t && t === tip && tipWaitLeave && tipWaitLeave === tipLeave && !t.BHasHoverStyle()) {
                tipWaitLeave = 0;
                leaveRunBy(TIP_LEAVE_S);
            }
        });
        const tipRows = child(t, "GemTipRows");
        if (valid(tipRows))
            life.listen("PanelLayoutInvalidated", tipRows, p => {
                if (p === tipRows && t === tip) scrolled();
            });
        const head = child(t, "GemTipHead");
        if (head)
            try {
                head.hittest = false;
            } catch (e) {}
        [].slice.call(t.FindChildrenWithClassTraverse("GemTipColsStats")).forEach(p => {
            try {
                p.hittest = false;
            } catch (e) {}
        });
        const rows = child(t, "GemTipRows");
        rows.SetPanelEvent("onmouseover", () => {
            if (t === tip) tipLeave++;
        });
        rows.SetPanelEvent("onmouseout", () => {
            if (t === tip) leaveRunBy(TIP_LEAVE_S);
        });
        return t;
    }
    function hideRunBy() {
        tipShown = 0;
        tipSeq++;
        [tip, tipSpare].forEach(p => {
            if (!valid(p) || !p.BHasClass("GemShown")) return;
            if (p === tip) tipGone();
            vanish(p);
        });
    }
    function hideTips() {
        hideRunBy();
        hideCard();
        hideFoot();
        hideCover();
        hideInfo();
    }
    function fillWords(panel) {
        const lang = BuildGemI18n.language();
        if (!valid(panel) || panel.gemLang === lang) return;
        panel.gemLang = lang;
        BuildGemI18n.fill(panel);
    }
    let tipWaitLeave = 0;
    function leaveRunBy(grace) {
        const n = ++tipLeave;
        const check = function () {
            if (n !== tipLeave) return;
            if (valid(tip) && tip.BHasClass("GemShown") && tip.BHasHoverStyle()) {
                tipWaitLeave = n;
                return;
            }
            hideRunBy();
        };
        life.schedule(grace || TIP_CROSS_S, check);
    }
    function within(p, root) {
        if (!valid(root)) return false;
        for (let q = p; valid(q); q = q.GetParent()) if (q === root) return true;
        return false;
    }
    function passThrough(holder) {
        for (let i = 0; i < holder.GetChildCount(); i++) {
            const p = holder.GetChild(i);
            if (/ScrollBar$/.test(p.paneltype)) continue;
            try {
                p.hittest = false;
                p.hittestchildren = false;
            } catch (e) {}
        }
    }
    function scrollHome(holder) {
        try {
            if (holder.scrolloffset_y < 0 && holder.GetChildCount()) holder.GetChild(0).ScrollParentToMakePanelFit(1, true);
        } catch (e) {}
    }
    const SCROLL_STILL_MS = 400;
    const scrolls = { list: null, stock: null, tip: null };
    let scrolledAt = 0;
    let heldTip = null;
    let lastTip = null;
    function openedTip(anchor, open, over) {
        lastTip = { anchor: over || anchor, open };
    }
    function scrollers() {
        return {
            list: active && valid(listPanel) ? listPanel : null,
            stock: !active && valid(nativeList) ? nativeList : null,
            tip: valid(tip) && tip.BHasClass("GemShown") ? child(tip, "GemTipRows") : null
        };
    }
    function scrolledTo(list) {
        for (let i = 0; i < list.GetChildCount(); i++) {
            const row = list.GetChild(i);
            if (/ScrollBar$/.test(row.paneltype)) continue;
            return { row, y: row.GetPositionWithinWindow().y - list.GetPositionWithinWindow().y };
        }
        return null;
    }
    function slid(was, now) {
        return !!(was && now && was.row === now.row && Math.abs(now.y - was.y) > 0.01);
    }
    function followScrolls() {
        const now = scrollers();
        let moved = "";
        Object.keys(now).forEach(k => {
            let at = null;
            try {
                at = now[k] ? scrolledTo(now[k]) : null;
            } catch (e) {
                at = null;
            }
            if (slid(scrolls[k], at)) moved = moved || k;
            scrolls[k] = at;
        });
        if (moved) {
            const wasOpen =
                (cardOn && valid(card)) || (valid(infoPanel) && infoPanel.BHasClass("GemShown")) || (moved !== "tip" && tipShown);
            if (!heldTip && wasOpen && lastTip) heldTip = lastTip;
            scrolledAt = Date.now();
            hideCard();
            hideInfo();
            if (moved !== "tip") hideRunBy();
        } else if (heldTip && Date.now() - scrolledAt >= SCROLL_STILL_MS) {
            const held = heldTip;
            heldTip = null;
            if (valid(held.anchor) && held.anchor.BHasHoverStyle()) held.open();
        }
    }
    function scrollHolds(anchor, open, over) {
        const now = scrollers();
        let moving = Date.now() - scrolledAt < SCROLL_STILL_MS;
        Object.keys(now).forEach(k => {
            let at = null;
            try {
                at = now[k] ? scrolledTo(now[k]) : null;
            } catch (e) {
                at = null;
            }
            if (slid(scrolls[k], at)) moving = true;
        });
        if (!moving) return false;
        heldTip = { anchor: over || anchor, open };
        return true;
    }
    function showRunBy(build, anchor) {
        if (
            scrollHolds(anchor, () => {
                showRunBy(build, anchor);
            })
        )
            return;
        tipLeave++;
        const runBy = usersOf(build);
        if (!runBy.length || !valid(anchor)) {
            hideRunBy();
            return;
        }
        swapOut(() => {
            hideCard();
            hideInfo();
            hideFoot();
            hideCover();
        });
        openedTip(anchor, () => {
            showRunBy(build, anchor);
        });
        const same = tipShown === build.id && valid(tip) && tip.BHasClass("GemShown");
        if (!same && valid(tip) && tip.BHasClass("GemShown")) {
            const was = tip;
            tip = valid(tipSpare) ? tipSpare : null;
            tipSpare = was;
            retire(was);
            tipShown = 0;
        }
        const t = runByTip();
        const seq = ++tipSeq;
        if (tipShown !== build.id) {
            fillRunBy(t, build, runBy);
            askPlayersAhead(
                runBy.slice(0, TIP_ROWS + 1).map(u => ({ a: u[0] })),
                true
            );
        }
        tipShown = build.id;
        placeTip(
            t,
            anchor,
            () => seq === tipSeq,
            scale => {
                fitRunBy(t, scale, 0, seq);
            },
            same
        );
    }
    function fitRunBy(t, scale, tries, seq) {
        const rows = child(t, "GemTipRows");
        let done = true;
        for (let i = 0; i < rows.GetChildCount(); i++) {
            const line = byClass(rows.GetChild(i), "GemByline");
            if (line && !fitByline(line, child(line, "GemAuthor"), scale)) done = false;
        }
        if (!done && tries < 6)
            life.schedule(0, () => {
                if (alive && valid(t) && seq === tipSeq) fitRunBy(t, scale, tries + 1, seq);
            });
    }
    function listOf(anchor) {
        for (let p = anchor; p && valid(p); p = p.GetParent()) if (p === listPanel || p === nativeList) return p;
        return null;
    }
    const TIP_AWAY = "-4000px -4000px 0px";
    const TIP_LAYOUT_FRAMES = 8;
    const TIP_FOLLOW_FRAMES = 30;
    function placeTip(t, anchor, current, before, shown, frame, lastSize, settle) {
        frame = frame || 0;
        if (!frame) {
            t.gemHeld = false;
            if (!shown) {
                t.style.opacity = "1";
                t.style.position = TIP_AWAY;
                t.gemAway = true;
                hideArrow(t);
            }
            const r = retired.indexOf(t);
            if (r >= 0) retired.splice(r, 1);
            show(t, true);
            settle = settle > 0 ? Date.now() + settle * 1000 : 0;
        }
        life.schedule(0, () => {
            if (!current() || !alive || !valid(t) || !valid(anchor)) return;
            const tw = t.actuallayoutwidth;
            const th = t.actuallayoutheight;
            const sizeNow = tw + "x" + th;
            const following = Date.now() < (settle || 0);
            const held = frame < CHECK_HOLD_FRAMES && checkLabels.length > 0 && checkHeld(t);
            const laid = tw > 0 && th > 0;
            const unlaid = !laid && frame < TIP_LAYOUT_FRAMES;
            if (frame && sizeNow === lastSize && laid && !following && !held && !t.gemHeld) return;
            if (frame < 5 || following || held || unlaid || (frame < TIP_FOLLOW_FRAMES && (sizeNow !== lastSize || !laid)))
                placeTip(t, anchor, current, null, true, frame + 1, sizeNow, settle);
            const scale = popup.actualuiscale_x || 1;
            const at = anchor.GetPositionWithinWindow();
            const origin = popup.GetPositionWithinWindow();
            if (before) before(scale);
            if (t.gemAway && (held || unlaid)) {
                t.gemHeld = true;
                return;
            }
            const left = (at.x - origin.x) / scale;
            const top = (at.y - origin.y) / scale;
            const cell = anchor.actuallayoutheight / scale;
            const w = t.actuallayoutwidth / scale;
            const h = t.actuallayoutheight / scale;
            const roomW = popup.actuallayoutwidth / scale;
            const roomH = popup.actuallayoutheight / scale;
            const list = listOf(anchor);
            const beside = list ? (list.GetPositionWithinWindow().x - origin.x + list.actuallayoutwidth) / scale + TIP_BESIDE : -1;
            let x;
            let y;
            let side;
            const right = left + anchor.actuallayoutwidth / scale;
            const inTip = t !== tip && within(anchor, tip) ? tip : null;
            if (inTip) {
                const tipX = (inTip.GetPositionWithinWindow().x - origin.x) / scale;
                const tipY = (inTip.GetPositionWithinWindow().y - origin.y) / scale;
                const tipH = inTip.actuallayoutheight / scale;
                const under = tipY + tipH + TIP_CLEAR + TIP_ARROW;
                const over = tipY - TIP_CLEAR - TIP_ARROW - h;
                const roomUnder = roomH - TIP_EDGE - under;
                const roomOver = over + h - TIP_EDGE;
                x = Math.max(TIP_EDGE, Math.min(tipX, roomW - TIP_EDGE - w));
                if (roomUnder >= h || (roomOver < h && roomUnder >= roomOver)) {
                    y = Math.max(TIP_EDGE, Math.min(under, roomH - TIP_EDGE - h));
                    side = "top";
                } else {
                    y = Math.max(TIP_EDGE, over);
                    side = "bottom";
                }
            } else if (t === footPanel && right + TIP_BESIDE + w <= roomW - TIP_EDGE) {
                x = right + TIP_BESIDE;
                y = Math.max(TIP_EDGE, Math.min(top + (cell - h) / 2, roomH - TIP_EDGE - h));
                side = "left";
            } else if (t === footPanel) {
                x = left;
                x = Math.max(TIP_EDGE, Math.min(x, roomW - TIP_EDGE - w));
                y = Math.max(TIP_EDGE, top - TIP_CLEAR - TIP_ARROW - h);
                side = "bottom";
            } else if (beside > 0 && beside + w <= roomW - TIP_EDGE) {
                x = beside;
                const mid = top + cell / 2;
                y = h < 2 * TIP_ARROW_IN ? mid - h / 2 : top - TIP_GAP;
                y = Math.max(TIP_EDGE, Math.min(y, roomH - TIP_EDGE - h));
                side = "left";
            } else {
                y = top + cell + TIP_CLEAR + TIP_ARROW;
                side = "top";
                if (y + h > roomH - TIP_EDGE) {
                    y = Math.max(TIP_EDGE, top - TIP_CLEAR - TIP_ARROW - h);
                    side = "bottom";
                }
                const floor = within(anchor, host) ? Math.min(left, (host.GetPositionWithinWindow().x - origin.x) / scale) : 0;
                x = Math.max(TIP_EDGE, floor, Math.min(left, (left + right) / 2 - TIP_ARROW_IN, roomW - TIP_EDGE - w));
            }
            const sy = popup.actualuiscale_y || scale;
            x = Math.round(x * scale) / scale;
            y = Math.round(y * sy) / sy;
            t.style.position = x + "px " + y + "px 0px";
            t.gemAway = false;
            tipArrow(t, side, side === "left" ? top + cell / 2 - y : (left + right) / 2 - x, x, y, w, h);
            tipHalo(t, x, y, w, h);
            t.gemHeld = held;
            if (held) return;
            t.style.opacity = "1";
            if (retired.length) flushRetired(t);
            life.schedule(0, () => {
                if (alive && valid(t) && current()) snapLines(t);
            });
        });
    }
    const HAIR_MARGINS = { GemInfoPartHead: [5.4, 0, 0, 0], GemInfoRule: [6, 0, 5, 0] };
    function snapLines(t) {
        const sc = popup.actualuiscale_y || 1;
        const top = t.GetPositionWithinWindow().y;
        Object.keys(HAIR_MARGINS).forEach(cls => {
            const m = HAIR_MARGINS[cls];
            t.FindChildrenWithClassTraverse(cls).forEach(p => {
                let off = parseFloat(p.GetAttributeString("gem_hair", "0")) || 0;
                const rel = p.GetPositionWithinWindow().y - top;
                const f = rel - Math.round(rel);
                if (Math.abs(f) < 0.05) return;
                off -= f / sc;
                p.SetAttributeString("gem_hair", String(off));
                p.style.margin = m[0] + off + "px " + m[1] + "px " + (m[2] - off) + "px " + m[3] + "px";
            });
        });
    }
    const halos = [];
    function haloOf(t) {
        for (let i = 0; i < halos.length; i++) if (halos[i].t === t) return valid(halos[i].a) ? halos[i].a : null;
        const a = life.own($.CreatePanel("Panel", popup, ""));
        a.AddClass("GemTipHalo");
        if (t === tip || t === tipSpare) {
            a.SetPanelEvent("onmouseover", () => {
                if (t === tip) tipLeave++;
            });
            a.SetPanelEvent("onmouseout", () => {
                if (t === tip) leaveRunBy(TIP_LEAVE_S);
            });
        } else {
            a.SetPanelEvent("onmouseover", () => {
                if (t === infoPanel) infoLeave++;
            });
            a.SetPanelEvent("onmouseout", () => {
                if (t === infoPanel) leaveInfo(TIP_LEAVE_S);
            });
        }
        halos.push({ t, a });
        return a;
    }
    function tipHalo(t, x, y, w, h) {
        if (!(t === tip || (t === infoPanel && infoSticky))) {
            hideHalo(t);
            return;
        }
        const a = haloOf(t);
        a.style.width = Math.round(w + 2 * TIP_HALO) + "px";
        a.style.height = Math.round(h + 2 * TIP_HALO) + "px";
        a.style.position = Math.round(x - TIP_HALO) + "px " + Math.round(y - TIP_HALO) + "px 0px";
        show(a, true);
    }
    function hideHalo(t) {
        for (let i = 0; i < halos.length; i++) if (halos[i].t === t && valid(halos[i].a)) show(halos[i].a, false);
    }
    const arrows = [];
    function arrowOf(t) {
        for (let i = 0; i < arrows.length; i++) if (arrows[i].t === t) return valid(arrows[i].a) ? arrows[i].a : null;
        const a = life.own($.CreatePanel("Panel", popup, ""));
        a.AddClass("GemTipArrow");
        try {
            a.hittest = false;
        } catch (e) {}
        arrows.push({ t, a });
        return a;
    }
    function arrowAlong(along, len) {
        if (!(len > 0)) return null;
        if (len < 2 * TIP_ARROW_IN || !isFinite(along)) return len / 2;
        return Math.max(along < TIP_ARROW_IN ? TIP_ARROW_MIN : TIP_ARROW_IN, Math.min(along, len - TIP_ARROW_IN));
    }
    function arrowOff(t) {
        for (let i = 0; i < arrows.length; i++) if (arrows[i].t === t && valid(arrows[i].a)) show(arrows[i].a, false);
    }
    function tipArrow(t, side, along, x, y, w, h) {
        if (side === "none") {
            hideArrow(t);
            return;
        }
        along = arrowAlong(along, side === "left" ? h : w);
        if (along === null) {
            arrowOff(t);
            return;
        }
        const a = arrowOf(t);
        if (!a) return;
        ["left", "top", "bottom"].forEach(k => {
            a.SetHasClass("GemArrow_" + k, k === side);
        });
        const sc = popup.actualuiscale_x || 1;
        const at = Math.round((side === "left" ? y : x) * sc + (along - 12) * sc) / sc;
        a.style.position =
            side === "left"
                ? Math.round(x - 16) + "px " + at + "px 0px"
                : at + "px " + Math.round(side === "top" ? y - 16 : y + h - 8) + "px 0px";
        show(a, true);
    }
    function hideArrow(t) {
        for (let i = 0; i < arrows.length; i++) if (arrows[i].t === t && valid(arrows[i].a)) show(arrows[i].a, false);
        hideHalo(t);
    }
    let footPanel = null;
    let footSeq = 0;
    function footTip(label, lines) {
        const give =
            typeof lines === "function"
                ? lines
                : function () {
                      return lines;
                  };
        if (valid(footPanel) && footPanel.BHasClass("GemShown") && label.BHasHoverStyle()) {
            const now = give();
            child(footPanel, "GemFootWhen").text = now[0];
            child(footPanel, "GemFootMore").text = now[2] || "";
        }
        label.SetPanelEvent("onmouseover", () => {
            afterRest(label, () => {
                showFoot(label, give());
            });
        });
        label.SetPanelEvent("onmouseout", hideFoot);
    }
    function showFoot(label, lines, rich) {
        try {
            $.DispatchEvent("UIHideTextTooltip", label);
        } catch (e) {}
        swapOut(() => {
            hideRunBy();
            hideCard();
            hideInfo();
            hideCover();
        });
        if (!valid(footPanel)) {
            footPanel = life.own($.CreatePanelWithCurrentContext(popup));
            footPanel.BLoadLayoutSnippet("GemFootTip");
            try {
                footPanel.hittest = false;
                footPanel.hittestchildren = false;
            } catch (e) {}
        }
        footPanel.SetHasClass("GemFootWrap", !!rich);
        const when = child(footPanel, "GemFootWhen");
        const html = child(footPanel, "GemFootHtml");
        when.text = rich ? "" : lines[0];
        when.SetHasClass("GemNone", !!rich);
        html.text = rich ? rich.html : "";
        html.SetHasClass("GemNone", !rich);
        html.SetHasClass("GemError", !!(rich && rich.error));
        const via = child(footPanel, "GemFootVia");
        via.text = lines[1] || "";
        via.SetHasClass("GemNone", !via.text);
        const more = child(footPanel, "GemFootMore");
        more.text = lines[2] || "";
        show(more, !!more.text);
        const seq = ++footSeq;
        placeTip(footPanel, label, () => seq === footSeq);
    }
    function hideFoot() {
        footSeq++;
        if (valid(footPanel)) {
            if (footPanel.BHasClass("GemShown")) tipGone();
            vanish(footPanel);
        }
    }

    let infoPanel = null;
    let infoSeq = 0;
    let infoLeave = 0;
    let infoSticky = false;
    let infoWaitLeave = 0;
    let infoSpare = null;
    const INFO_LEAVE_S = 0.05;
    function makeInfoPanel() {
        const p = life.own($.CreatePanelWithCurrentContext(popup));
        p.BLoadLayoutSnippet("GemInfoTip");
        p.SetPanelEvent("onmouseover", () => {
            if (p === infoPanel) infoLeave++;
        });
        p.SetPanelEvent("onmouseout", () => {
            if (p === infoPanel) leaveInfo(TIP_LEAVE_S);
        });
        life.listen("StyleFlagsChanged", p, q => {
            if (q === p && p === infoPanel && infoWaitLeave && infoWaitLeave === infoLeave && !p.BHasHoverStyle()) {
                infoWaitLeave = 0;
                leaveInfo(TIP_LEAVE_S);
            }
        });
        const scroller = child(p, "GemInfoBody");
        scroller.SetPanelEvent("onmouseover", () => {
            if (p === infoPanel) infoLeave++;
        });
        scroller.SetPanelEvent("onmouseout", () => {
            if (p === infoPanel) leaveInfo(TIP_LEAVE_S);
        });
        return p;
    }
    function showInfo(anchor, fill, sticky, over) {
        if (
            scrollHolds(
                anchor,
                () => {
                    showInfo(anchor, fill, sticky, over);
                },
                over
            )
        )
            return;
        openedTip(
            anchor,
            () => {
                showInfo(anchor, fill, sticky, over);
            },
            over
        );
        infoLeave++;
        infoSticky = !!sticky;
        swapOut(() => {
            hideRunBy();
            hideCard();
            hideFoot();
            hideCover();
        });
        if (valid(infoPanel) && infoPanel.BHasClass("GemShown")) {
            const was = infoPanel;
            infoPanel = valid(infoSpare) ? infoSpare : null;
            infoSpare = was;
            retire(was);
        }
        if (!valid(infoPanel)) infoPanel = makeInfoPanel();
        try {
            infoPanel.hittest = infoSticky;
            infoPanel.hittestchildren = infoSticky;
            child(infoPanel, "GemInfoBody").hittest = infoSticky;
        } catch (e) {}
        const body = child(infoPanel, "GemInfoBody");
        body.RemoveAndDeleteChildren();
        infoPanel.RemoveClass("GemInfoSmall");
        ["GemInfoScore", "GemInfoTop", "GemInfoNotes", "GemInfoDesc"].forEach(k => {
            body.RemoveClass(k);
        });
        try {
            fill(body);
        } catch (e) {
            error("Couldn't show the tooltip", e);
        }
        passThrough(body);
        if (body.BHasClass("GemInfoNotes")) scrollHome(body);
        const seq = ++infoSeq;
        placeTip(infoPanel, anchor, () => seq === infoSeq, body.gemBefore || null);
        body.gemBefore = null;
    }
    function hideInfo() {
        infoSeq++;
        infoLeave++;
        [infoPanel, infoSpare].forEach(p => {
            if (!valid(p) || !p.BHasClass("GemShown")) return;
            if (p === infoPanel) tipGone();
            vanish(p);
        });
    }
    function leaveInfo(grace) {
        if (!infoSticky) {
            const m = ++infoLeave;
            life.schedule(INFO_LEAVE_S, () => {
                if (m === infoLeave && alive) hideInfo();
            });
            return;
        }
        const n = ++infoLeave;
        const check = function () {
            if (n !== infoLeave) return;
            if (valid(infoPanel) && infoPanel.BHasClass("GemShown") && infoPanel.BHasHoverStyle()) {
                infoWaitLeave = n;
                return;
            }
            hideInfo();
        };
        life.schedule(grace || TIP_CROSS_S, check);
    }
    const STICKY_PASS_S = 0.1;
    function stickyUp() {
        return (
            (!!tipShown && valid(tip) && tip.BHasClass("GemShown")) || (infoSticky && valid(infoPanel) && infoPanel.BHasClass("GemShown"))
        );
    }
    function hoverTip(panel, open, leave, delay) {
        let intent = 0;
        panel.SetPanelEvent("onmouseover", () => {
            const n = ++intent;
            const rest = delay > 0 ? delay : TIP_OPEN_S;
            const later = function (s) {
                life.schedule(s, () => {
                    if (n === intent && alive && valid(panel) && panel.BHasHoverStyle()) open();
                });
            };
            if (stickyUp()) {
                tipLeave++;
                infoLeave++;
                later(STICKY_PASS_S);
                return;
            }
            if (!(rest > 0) || tipsWarm()) {
                open();
                return;
            }
            later(rest);
        });
        panel.SetPanelEvent("onmouseout", () => {
            intent++;
            if (tipShown) leaveRunBy();
            leave();
        });
    }
    function infoTip(panel, fill, at) {
        hoverTip(
            panel,
            () => {
                showInfo(valid(at) ? at : panel, fill, false, panel);
            },
            () => {
                leaveInfo();
            }
        );
    }
    function piece(parent, type, cls, text) {
        const p = $.CreatePanel(type || "Panel", parent, "");
        if (cls)
            String(cls)
                .split(" ")
                .forEach(c => {
                    if (c) p.AddClass(c);
                });
        if (text !== undefined && text !== null) p.text = String(text);
        return p;
    }
    const DESIGN_SC = 1664 / 1080;
    function hairHeight(p) {
        const sc = (valid(popup) && popup.actualuiscale_y) || 1;
        p.style.height = Math.max(1, Math.round((Math.round(DESIGN_SC) * sc) / DESIGN_SC)) / sc + "px";
        return p;
    }
    function hairline(parent) {
        return hairHeight(piece(parent, "Panel", "GemInfoRule"));
    }
    function small(body) {
        body.GetParent().AddClass("GemInfoSmall");
    }
    function regionPill(parent, region, spot) {
        const box = piece(parent, "Panel", "GemBoard GemShown GemInfoPill GemRegion" + (region || "None"));
        const pill = piece(box, "Panel", "GemBoardPill");
        piece(
            pill,
            "Label",
            "GemBoardRegion" + (spot ? "" : " GemInfoPillAlone"),
            regionShort(region) || BuildGemI18n.t("card.pill.noRegion")
        );
        if (spot) setPlace(piece(pill, "Label", "GemBoardSpot", spot), spot);
        return box;
    }
    function botPill(parent) {
        const box = piece(parent, "Panel", "GemTagBox GemInlineBot");
        const pill = piece(box, "Panel", "GemPill GemPillAi GemShown");
        piece(pill, "Panel", "GemAiMark");
        piece(pill, "Label", "GemAiText", BuildGemI18n.t("list.author.ai"));
        box.hittest = false;
        return box;
    }
    function dlnsPill(parent, wins) {
        const box = piece(parent, "Panel", "GemDlns GemShown GemInfoPill");
        const pill = piece(box, "Panel", "GemDlnsPill");
        piece(pill, "Label", "GemDlnsWord" + (wins ? "" : " GemInfoPillAlone"), BuildGemI18n.t("format.dlns"));
        if (wins) setWins(piece(pill, "Label", "GemDlnsWins"), String(wins));
        return box;
    }
    function topPill(parent, n) {
        const box = piece(parent, "Panel", "GemTopPill GemInfoPill");
        piece(box, "Label", "GemTopPillWord", BuildGemI18n.t("list.chip.top", { n: String(n) }));
        return box;
    }
    function regionShort(code) {
        return code && BuildGemI18n.has("format.region." + code) ? BuildGemI18n.t("format.region." + code) : code;
    }
    const inlineWidths = {};
    const inlineWaiting = {};
    let inlineRefs = null;
    function inline(parent, make) {
        const pill = make(parent);
        pill.AddClass("GemInfoInline");
        const sc = Number(popup.actualuiscale_x) || 0;
        const word = inlineWord(pill);
        if (!(sc > 0) || !word) return pill;
        const key = word + "|" + sc.toFixed(4);
        if (inlineWidths[key] > 0) {
            inlineFit(pill, inlineWidths[key], sc);
            return pill;
        }
        if (inlineWaiting[key]) {
            inlineWaiting[key].push(pill);
            return pill;
        }
        inlineWaiting[key] = [pill];
        if (!valid(inlineRefs)) {
            inlineRefs = life.own($.CreatePanel("Panel", popup, ""));
            inlineRefs.AddClass("GemInlineRefs");
            inlineRefs.hittest = false;
            inlineRefs.hittestchildren = false;
        }
        const ref = make(inlineRefs);
        ref.AddClass("GemInfoInline");
        ref.style.margin = "0px";
        (function read(tries) {
            life.schedule(0, () => {
                const waiting = inlineWaiting[key] || [];
                const w = valid(ref) ? Number(ref.actuallayoutwidth) || 0 : 0;
                if (!(w > 0) && valid(ref) && tries < 5) {
                    read(tries + 1);
                    return;
                }
                delete inlineWaiting[key];
                if (valid(ref)) ref.DeleteAsync(0);
                if (!(w > 0)) return;
                inlineWidths[key] = Math.round(w);
                waiting.forEach(p => {
                    if (valid(p)) inlineFit(p, inlineWidths[key], sc);
                });
            });
        })(0);
        return pill;
    }
    function inlineWord(box) {
        for (let p = box; valid(p); p = p.GetChild(0)) {
            if (p.paneltype === "Label") return p.text || "";
            if (!p.GetChildCount()) break;
        }
        return "";
    }
    function inlineFit(box, w, sc) {
        const pill = box.BHasClass("GemTopPill") ? box : box.GetChild(0);
        const word = valid(pill) ? pill.GetChild(0) : null;
        if (!valid(word)) return;
        const len = ((w - 0.001) / sc).toFixed(4) + "px";
        pill.style.width = len;
        word.style.width = len;
    }
    function whoPills(parent) {
        if (top > 0 && withDlns) {
            BuildGemI18n.parts("tips.who.both").forEach(p => {
                if (typeof p !== "string") {
                    if (p.token === "pill:top") inline(parent, p => topPill(p, top));
                    else if (p.token === "pill:dlns") inline(parent, p => dlnsPill(p, null));
                } else if (p.trim()) sentenceWord(parent, parent.gemWordCls || "GemInfoLine", p.trim());
            });
        } else if (top > 0) inline(parent, p => topPill(p, top));
        else if (withDlns) inline(parent, p => dlnsPill(p, null));
    }
    function sentence(parent, parts, cls) {
        const row = piece(parent, "Panel", "GemInfoSentence");
        row.gemWordCls = cls || "GemInfoLine";
        parts.forEach(p => {
            if (typeof p === "function") p(row);
            else sentenceWord(row, cls || "GemInfoLine", p);
        });
        evenGaps(row, WORD_GAP);
        return row;
    }
    function sentenceWord(row, cls, words) {
        const l = piece(row, "Label", cls);
        l.html = true;
        l.text = htmlText(words) + "&#8288;" + slotImg("dot");
        l.gemWord = words;
        l.gemWordCls = cls;
        return l;
    }
    const WORD_GAP = 4;
    const wordSlack = {};
    const BOT_GAP = { 768: 5.625, 1200: 3.6, 1440: 3.75, 1600: 4.05, 1664: 4.5426, 2160: 4 };
    function resHeight() {
        const m = valid(popup) ? /GemRes(\d+)/.exec(RES_TAGS.filter(c => popup.BHasClass(c))[0] || "") : null;
        return m ? Number(m[1]) : 0;
    }
    const RES_TAGS = [
        "GemRes720",
        "GemRes768",
        "GemRes900",
        "GemRes1050",
        "GemRes1080",
        "GemRes1200",
        "GemRes1440",
        "GemRes1600",
        "GemRes1664",
        "GemRes2160"
    ];
    function inTopTip(p) {
        for (; valid(p); p = p.GetParent()) if (p.BHasClass("GemInfoTop")) return true;
        return false;
    }
    function evenGaps(row, gap) {
        if (!valid(row) || !valid(popup) || inTopTip(row)) return;
        const sc = Number(popup.actualuiscale_x) || 0;
        if (!(sc > 0)) return;
        for (let i = 0; i + 1 < row.GetChildCount(); i++) {
            const l = row.GetChild(i);
            const next = row.GetChild(i + 1);
            if (l.gemWord === undefined || next.paneltype === "Label") continue;
            evenWord(l, gap, sc, 0);
        }
    }
    function wordMargin(gap, slack, sc) {
        return "0px " + (Math.round((gap - slack) * sc) / sc).toFixed(4) + "px 0px 0px";
    }
    function evenWord(l, gap, sc, tries) {
        const key = l.gemWord + "|" + l.gemWordCls + "|" + sc.toFixed(4);
        if (wordSlack[key] !== undefined) {
            l.style.margin = wordMargin(gap, wordSlack[key], sc);
            return;
        }
        life.schedule(0, () => {
            if (!valid(l)) return;
            const n = l.GetChildCount();
            const mark = n ? l.GetChild(n - 1) : null;
            if (!mark || mark.paneltype !== "Image" || !(mark.actuallayoutwidth > 0) || !(l.actuallayoutwidth > 0)) {
                if (tries < 5) evenWord(l, gap, sc, tries + 1);
                return;
            }
            wordSlack[key] = Math.max(0, (l.actuallayoutwidth - mark.actualxoffset) / sc);
            l.style.margin = wordMargin(gap, wordSlack[key], sc);
        });
    }
    function sentenceOf(parent, key, values, at, cls) {
        return sentenceParts(parent, BuildGemI18n.parts(key, values), at, cls);
    }
    function sentenceParts(parent, parts, at, cls) {
        const row = piece(parent, "Panel", "GemInfoSentence");
        let rest = null;
        const inTop = inTopTip(parent);
        row.gemWordCls = typeof cls === "function" ? "GemInfoLine" : cls || "GemInfoLine";
        parts.forEach((p, i) => {
            if (rest !== null) {
                if (typeof p === "string") rest += p;
                return;
            }
            if (typeof p !== "string") {
                if (at && at[p.token]) at[p.token](row);
                return;
            }
            const cut = p.indexOf("\n");
            const words = (cut < 0 ? p : p.slice(0, cut)).trim();
            const c = typeof cls === "function" ? cls(words) : cls || "GemInfoLine";
            const pillNext = cut < 0 && parts.slice(i + 1).some(q => typeof q !== "string");
            if (words) {
                if (inTop || !pillNext) piece(row, "Label", c, words);
                else sentenceWord(row, c, words);
            }
            if (cut >= 0) rest = p.slice(cut + 1);
        });
        evenGaps(row, parent.gemGap === undefined ? WORD_GAP : parent.gemGap);
        return { row, rest };
    }
    function oneDecimal(n) {
        return n.toFixed(1).replace(".", BuildGemI18n.number(0.5).charAt(1));
    }
    function heroHead(parent) {
        try {
            const head = $.CreatePanel("CitadelHeroImage", parent, "", { heroimagestyle: "small", heroid: hero ? hero.id : 0 });
            head.AddClass("GemInfoHead");
            return head;
        } catch (e) {
            return null;
        }
    }
    function points(row, n) {
        const one = oneDecimal(Math.round(Math.abs(n) * 10) / 10);
        piece(
            row,
            "Label",
            "GemInfoPoints " + (n > 0.05 ? "GemInfoPlus" : n < -0.05 ? "GemInfoMinus" : "GemInfoNil"),
            n > 0.05 ? "+" + one : n < -0.05 ? "−" + one : "0"
        );
    }
    function regionName(code) {
        return BuildGemI18n.has("tips.region.name." + code) ? BuildGemI18n.t("tips.region.name." + code) : code;
    }
    const MAJOR_REGIONS = ["NA", "EU"];
    function tipRegion(g) {
        return function (body) {
            small(body);
            body.AddClass("GemInfoDesc");
            const head = piece(body, "Panel", "GemInfoHeadRow");
            regionPill(head, g.label, null);
            piece(head, "Label", "GemInfoName", regionName(g.label));
        };
    }
    function tipTop(n) {
        return function (body) {
            body.AddClass("GemInfoTop");
            body.AddClass("GemInfoDesc");
            small(body);
            const bar = barFor(n);
            const head = piece(body, "Panel", "GemInfoHeadRow");
            topPill(head, n);
            if (bar > 0) piece(head, "Label", "GemInfoName", BuildGemI18n.t("tips.top.mmr", { points: bar }));
            sentenceOf(
                body,
                "tips.top.who",
                { n: String(n) },
                {
                    "pill:first": function (r) {
                        inline(r, p => regionPill(p, MAJOR_REGIONS[0], null)).AddClass("GemInfoFirstPill");
                    },
                    "pill:second": function (r) {
                        inline(r, p => regionPill(p, MAJOR_REGIONS[1], null)).AddClass("GemInfoLastPill");
                    }
                },
                words => (words === "," ? "GemInfoLine GemInfoComma" : "GemInfoLine")
            );
            piece(body, "Label", "GemInfoLine GemInfoWrap", BuildGemI18n.t("tips.top.minor", { n: String(n) }));
            hairline(body);
            const pills = [];
            const cells = [];
            DATA.groups.forEach(g => {
                const cut = cutFor(g.label, n);
                const pts = ptsFor(g.label, n);
                const row = piece(body, "Panel", "GemInfoRow GemInfoReachRow");
                const cell = piece(row, "Panel", "GemInfoPillCell");
                cells.push(cell);
                pills.push(regionPill(cell, g.label, null));
                piece(row, "Label", "GemInfoReach", BuildGemI18n.t("card.place", { place: String(cut) }));
                const track = piece(row, "Panel", "GemInfoTrack");
                piece(track, "Panel", "GemInfoFill").style.width =
                    cut > 0 ? Math.max(2, Math.round((100 * Math.min(cut, n)) / n)) + "%" : "0px";
                piece(
                    row,
                    "Label",
                    "GemInfoCaption GemInfoPts",
                    cut > 0 && pts > 0 ? BuildGemI18n.t("tips.top.points", { points: pts }) : ""
                );
            });
            let tries = 0;
            body.gemBefore = function even(sc) {
                cells.forEach(c => {
                    c.style.marginRight = (Math.round(3 * sc) / sc).toFixed(4) + "px";
                });
                if (evenPills(pills, sc) || ++tries > 6) return;
                life.schedule(0, () => {
                    if (valid(popup)) even(popup.actualuiscale_x || 1);
                });
            };
        };
    }
    function evenPills(boxes, sc) {
        const pills = boxes.map(b => (valid(b) ? b.GetChild(0) : null));
        const labels = pills.map(p => (valid(p) ? p.GetChild(0) : null));
        if (labels.some(l => !valid(l))) return true;
        const now = pills.map(p => p.actuallayoutwidth);
        if (now.some(w => !(w > 0))) return false;
        const widest = Math.round(Math.max.apply(null, now));
        pills.forEach((p, i) => {
            p.style.width = (widest / sc).toFixed(4) + "px";
            labels[i].style.marginLeft = (Math.floor(Math.max(0, Math.round(widest - now[i])) / 2) / sc).toFixed(4) + "px";
        });
        return true;
    }

    function tipDlns(body) {
        const head = piece(body, "Panel", "GemInfoHeadRow");
        const need = (DATA.circles && DATA.circles.dlns && DATA.circles.dlns.titles) || 1;
        small(body);
        body.AddClass("GemInfoDesc");
        dlnsPill(head, null);
        piece(head, "Label", "GemInfoName", BuildGemI18n.t("tips.dlns.name"));
        piece(body, "Label", "GemInfoLine GemInfoItem", BuildGemI18n.t("tips.dlns.who", { n: need }));
    }
    function tipScoreHead(body) {
        body.AddClass("GemInfoDesc");
        piece(body, "Label", "GemInfoTitle", BuildGemI18n.t("tips.scoreHead.title"));
        piece(body, "Label", "GemInfoLine", BuildGemI18n.t("tips.scoreHead.intro"));
        const item = function (text, more) {
            const r = piece(body, "Panel", "GemInfoItemRow");
            piece(r, "Label", "GemInfoBullet", "•");
            const col = piece(r, "Panel", "GemInfoItemText");
            if (typeof text === "function") text(col);
            else piece(col, "Label", "GemInfoLine", text);
            if (more) piece(col, "Label", "GemInfoLine", more);
        };
        const games = top > 0 || withDlns;
        const ends = games ? ["listMore", "listMore", "listAnd", "listEnd"] : ["listMore", "listAnd", "listEnd"];
        const end = function (i, words) {
            return BuildGemI18n.t("tips.scoreHead." + ends[i], { item: words });
        };
        item(end(0, BuildGemI18n.t("tips.scoreHead.mmr")));
        item(end(1, BuildGemI18n.t("tips.scoreHead.hero")));
        if (games)
            item(col => {
                const s = sentenceOf(col, "tips.scoreHead.games", null, { "pill:who": whoPills });
                if (s.rest) piece(col, "Label", "GemInfoLine GemInfoWrap", end(2, s.rest.replace(/\s*\n\s*/g, " ")));
            });
        item(end(games ? 3 : 2, BuildGemI18n.t("tips.scoreHead.outdated")));
    }
    function tipUpdatedHead(body) {
        body.AddClass("GemInfoDesc");
        piece(body, "Label", "GemInfoTitle", BuildGemI18n.t("tips.updatedHead.title"));
        piece(body, "Label", "GemInfoLine", BuildGemI18n.t("tips.updatedHead.intro"));
        let row = piece(body, "Panel", "GemInfoRow GemInfoTagRow GemInfoFirst");
        tipPill(row, "ok", BuildGemI18n.t("list.updated.ok"));
        piece(row, "Label", "GemInfoLine GemInfoWrap", BuildGemI18n.t("tips.updatedHead.ok"));
        row = piece(body, "Panel", "GemInfoRow GemInfoTagRow");
        tipPill(row, "patch", BuildGemI18n.number(7));
        piece(row, "Label", "GemInfoLine GemInfoWrap", BuildGemI18n.t("tips.updatedHead.changes", { n: 7 }));
        row = piece(body, "Panel", "GemInfoRow GemInfoTagRow");
        tipPill(row, "gone", BuildGemI18n.number(2));
        piece(row, "Label", "GemInfoLine GemInfoWrap", BuildGemI18n.t("tips.updatedHead.gone", { n: 2 }));
    }
    function abilityOn() {
        return !!(view.mmrAbility && hero && hero.ab);
    }
    function notesOn() {
        return !!(view.mmrNotes && hero && hero.builds && hero.builds.some(b => !!b.nt));
    }
    function hiddenSort() {
        return (sort === "ability" && !abilityOn()) || (sort === "notes" && !notesOn());
    }
    function sortNow() {
        return hiddenSort() ? "own" : sort;
    }
    function turnedNow() {
        return hiddenSort() ? false : sortTurned;
    }
    function notesShareOf(build) {
        const nt = build && build.nt;
        return nt && nt[1] > 0 ? Math.max(0, Math.min(1, nt[0] / nt[1])) : -1;
    }
    function tipNotesHead(body) {
        small(body);
        piece(body, "Label", "GemInfoTitle", BuildGemI18n.t("tips.notesHead.title"));
        piece(body, "Label", "GemInfoLine", BuildGemI18n.t("tips.notesHead.intro"));
        piece(body, "Label", "GemInfoCaption GemInfoWrap GemInfoNote", BuildGemI18n.t("tips.abilityHead.note"));
    }
    function tipAbilityHead(body) {
        small(body);
        piece(body, "Label", "GemInfoTitle", BuildGemI18n.t("tips.abilityHead.title"));
        piece(body, "Label", "GemInfoLine", BuildGemI18n.t("tips.abilityHead.intro"));
        piece(body, "Label", "GemInfoCaption GemInfoWrap GemInfoNote", BuildGemI18n.t("tips.abilityHead.note"));
    }
    function tipAbility(body, build) {
        small(body);
        const strip = piece(body, "Panel", "GemAbStrip");
        const steps = orderOf(build);
        steps.forEach((x, i) => {
            abilityStep(strip, x, x.dim);
            if (i < steps.length - 1) chevron(strip, CHEV_CARD_MID, steps[i + 1].dim);
        });
        pointGrid(body, build);
    }
    const AP_COSTS = [1, 2, 5];
    const AP_FRAME = 25;
    const AP_GAP = 1;
    const AP_CELL = 19;
    function pointGrid(body, build) {
        const plan = String(build.ap || "");
        const slots = (hero && hero.ab) || [];
        const icons = typeof BUILD_GEM_ICONS !== "undefined" ? BUILD_GEM_ICONS : {};
        if (!plan || slots.length !== 4) return;
        const steps = plan.split("").filter(c => c >= "1" && c <= "8");
        hairline(body).AddClass("GemApRule");
        const grid = piece(body, "Panel", "GemApGrid");
        const barLeft = 17;
        const barWidth = AP_FRAME + AP_GAP + 1 + AP_CELL * steps.length - barLeft;
        const lines = [];
        const ups = [0, 0, 0, 0];
        slots.forEach((id, k) => {
            const row = piece(grid, "Panel", "GemApRow");
            const bar = piece(row, "Panel", "GemApBar " + (k % 2 ? "GemApEven" : "GemApOdd"));
            bar.style.marginLeft = barLeft + "px";
            bar.style.width = barWidth + "px";
            const line = piece(row, "Panel", "GemApLine");
            const frame = piece(line, "Panel", "GemApFrame");
            piece(frame, "Label", "GemApKey", String(k + 1));
            const glyph = piece(piece(frame, "Panel", "GemApTile"), "Image", "GemApGlyph");
            glyph.SetScaling("stretch-to-fit-preserve-aspect");
            if (icons[String(id)]) glyph.SetImage(icons[String(id)]);
            lines.push(piece(line, "Panel", "GemApCells"));
        });
        steps.forEach(c => {
            const d = Number(c);
            const unlock = d <= 4;
            const slot = unlock ? d : d - 4;
            for (let k = 0; k < 4; k++) {
                const cell = piece(lines[k], "Panel", "GemApCell");
                if (k !== slot - 1) continue;
                const chip = piece(cell, "Panel", "GemApChip" + (unlock ? " GemApUnlock" : ""));
                piece(chip, "Panel", "GemApPip");
                if (!unlock) piece(chip, "Label", "GemApCost", String(AP_COSTS[Math.min(2, ups[k]++)]));
            }
        });
    }
    const CHEV_CARD_MID = 18.5;
    const CHEV_GAP_L = 5;
    const CHEV_GAP_R = 7;
    const CHEV_W = 7;
    const CHEV_H = 13;
    const CHEV_TURN_X = 5.5;
    const CHEV_BOX_W = 6 * Math.sin((37 * Math.PI) / 180) + 2;
    function chevron(parent, mid, dim) {
        const box = piece(parent, "Panel", "GemAbChev" + (dim ? " GemAbDim" : ""));
        box.style.width = CHEV_W + "px";
        box.style.height = CHEV_H + "px";
        box.style.marginTop = mid - CHEV_H / 2 + "px";
        const sc = (valid(popup) && popup.actualuiscale_y) || 1;
        const left = Math.round(CHEV_GAP_L * sc) / sc + CHEV_BOX_W - CHEV_TURN_X;
        const whole = Math.round(left * sc) / sc;
        box.style.marginLeft = whole.toFixed(4) + "px";
        box.style.marginRight = (Math.round(CHEV_GAP_R * sc) / sc - (CHEV_W - CHEV_TURN_X) + (left - whole)).toFixed(4) + "px";
        return box;
    }
    function abilityStep(parent, x, dim) {
        const step = piece(parent, "Panel", "GemAbStep GemAbFramed" + (dim ? " GemAbDim" : ""));
        const tile = piece(step, "Panel", "GemAbilityTile GemAbTile");
        const glyph = piece(tile, "Image", "GemAbilityGlyph");
        glyph.SetScaling("stretch-to-fit-preserve-aspect");
        if (x.icon) glyph.SetImage(x.icon);
        piece(step, "Label", "GemAbKey", String(x.slot));
        return step;
    }
    function orderOf(build) {
        const maxed = maxedOf(build);
        const slots = (hero && hero.ab) || [];
        const icons = typeof BUILD_GEM_ICONS !== "undefined" ? BUILD_GEM_ICONS : {};
        const out = maxed.map(x => ({ icon: x.icon, slot: x.slot, dim: false }));
        slots.forEach((id, k) => {
            if (maxed.some(x => x.slot === k + 1)) return;
            const icon = icons[String(id)] || "";
            if (icon) out.push({ icon, slot: k + 1, dim: true });
        });
        return out;
    }
    function maxedOf(build) {
        const slots = (hero && hero.ab) || [];
        const icons = typeof BUILD_GEM_ICONS !== "undefined" ? BUILD_GEM_ICONS : {};
        return (build.o || [])
            .map(id => ({ icon: icons[String(id)] || "", slot: slots.indexOf(id) + 1 }))
            .filter(x => x.icon && x.slot > 0);
    }
    function tipPill(row, face, text) {
        const has = { patch: "GemHasPatch", gone: "GemHasGone", ok: "GemStateClear" }[face];
        const part = { patch: "GemStatePatch", gone: "GemStateGone", ok: "GemStateTick" }[face];
        const st = piece(row, "Panel", "GemState GemShown " + has);
        piece(piece(st, "Panel", "GemStatePart " + part), "Label", "GemStateNum", text);
    }
    const INFO_METER_PX = 312;
    const INFO_NOTCH_PX = 1;
    function tipScore(body, build) {
        body.AddClass("GemInfoScore");
        const s = scores[build.id] || scoreOf(build);
        const a = author(build.a);
        const head = piece(body, "Panel", "GemInfoHeadRow");
        piece(head, "Label", "GemInfoTitle", BuildGemI18n.t("tips.score.title"));
        piece(head, "Label", "GemInfoBig", oneDecimal(Math.round(s.total * 10) / 10));
        const facts = s.parts && build.k.length > 2 && build.k[2] ? build.k[2] : null;
        const authorIn = s.parts ? counts(a) : true;
        const on = [];
        let off = 0;
        if (!s.parts) {
            if (s.total > 0) on.push(s.total);
        } else if (facts)
            facts.forEach(f => {
                const authors = "tbnhps".indexOf(f[0]) >= 0;
                if (authors && !authorIn) return;
                if (f[1] > 0) on.push(f[1]);
                else off -= f[1];
            });
        else {
            if (authorIn && s.author > 0) on.push(s.author);
            if (s.build > 0) on.push(s.build);
            else off -= s.build;
        }
        if (s.use > 0) on.push(s.use);
        const sumOn = on.reduce((t, n) => t + n, 0);
        const cut = Math.min(off, sumOn);
        let tail = cut;
        let parts = on.slice();
        for (let i = parts.length - 1; i >= 0 && tail > 0; i--) {
            const take = Math.min(parts[i], tail);
            parts[i] -= take;
            tail -= take;
        }
        parts = parts.filter(n => n > 0.001);
        if (cut > 0.001) parts.push(-cut);
        const scale = (INFO_METER_PX - INFO_NOTCH_PX * Math.max(0, parts.length - 1)) / Math.max(SCORE_FULL, sumOn);
        const share = Math.max(0.02, Math.min(1, s.total / SCORE_FULL));
        const track = piece(body, "Panel", "GemInfoTrack GemInfoMeter");
        const green = meterColour(share);
        parts.forEach((n, k) => {
            const seg = piece(
                track,
                "Panel",
                "GemInfoFill GemInfoSeg" + (k === parts.length - 1 ? " GemInfoSegLast" : "") + (n < 0 ? " GemInfoSegOff" : "")
            );
            seg.style.width = (Math.abs(n) * scale).toFixed(2) + "px";
            if (n > 0) seg.style.backgroundColor = green;
        });
        if (!parts.length) piece(track, "Panel", "GemInfoFill GemInfoSeg GemInfoSegLast").style.width = "6px";
        hairline(body);
        const row = function (n) {
            const r = piece(body, "Panel", "GemInfoRow");
            const left = piece(r, "Panel", "GemInfoFact");
            points(r, n);
            return left;
        };
        const heroName = hero && hero.cls ? shownHeroName(hero.cls) : "";
        if (!s.parts) return;
        if (!authorIn)
            sentenceOf(body, "tips.score.notCounted", null, { "pill:who": whoPills }, "GemInfoCaption").row.AddClass("GemInfoNote");
        else if (facts)
            facts.forEach(f => {
                let left;
                switch (f[0]) {
                    case "t":
                        piece(row(f[1]), "Label", "GemInfoLine", BuildGemI18n.t("tips.score.criteria"));
                        break;
                    case "b":
                        left = row(f[1]);
                        if (boardOf(a) && f[2] > 0) regionPill(left, boardOf(a), BuildGemI18n.t("card.place", { place: String(f[2]) }));
                        piece(
                            left,
                            "Label",
                            "GemInfoLine",
                            f.length > 4 && f[4] > 0
                                ? BuildGemI18n.t("tips.score.mmr", { points: f[4] })
                                : BuildGemI18n.t("tips.score.place", { place: String(f[3] || f[2]) })
                        );
                        break;
                    case "n":
                        left = row(f[1]);
                        dlnsPill(left, BuildGemI18n.t("card.pill.wins", { titles: String(f[2]) }));
                        piece(left, "Label", "GemInfoLine", BuildGemI18n.t("tips.score.titles", { n: f[2] }));
                        break;
                    case "h":
                        left = row(f[1]);
                        heroHead(left);
                        piece(
                            left,
                            "Label",
                            "GemInfoLine",
                            heroGamesText(f[2], f.length > 3 ? f[3] : 0) || BuildGemI18n.t("tips.score.heroOne", { hero: heroName })
                        );
                        break;
                }
            });
        if (facts)
            facts.forEach(f => {
                let fact;
                switch (f[0]) {
                    case "a":
                        fact = row(f[1]);
                        fact.GetParent().AddClass("GemInfoLines");
                        ageText(f, build)
                            .split("\n")
                            .forEach(l => {
                                piece(fact, "Label", "GemInfoLine", l);
                            });
                        break;
                    case "d":
                        if (f[4] > 0) piece(row(f[1]), "Label", "GemInfoLine", BuildGemI18n.t("tips.updated.gone", { n: f[4] }));
                        break;
                }
            });
        const users = usersOf(build);
        if (users.length)
            piece(row(s.use), "Label", "GemInfoLine", BuildGemI18n.t("tips.score.runBy", { players: users.length, games: gamesOn(build) }));
        else {
            const notRun = sentenceOf(body, "tips.score.notRun", { days: DATA.usageDays }, { "pill:who": whoPills }, "GemInfoCaption");
            notRun.row.AddClass("GemInfoNote");
            if (notRun.rest)
                notRun.rest.split("\n").forEach(l => {
                    piece(body, "Label", "GemInfoCaption", l);
                });
        }
    }
    function ageText(f, build) {
        let others = 0;
        let last = f[3] ? 0 : build.u;
        (build.w || []).forEach(u => {
            if (String(u[0]) !== String(build.a)) others++;
            else if (f[3]) last = u[1];
        });
        const n = last > 0 ? Math.floor((Date.now() / 1000 - last) / 86400) : f[2];
        if (f[4] > 0 && others > 0) return BuildGemI18n.t(f[3] ? "tips.score.playedRun" : "tips.score.updatedRun", { n, players: others });
        return BuildGemI18n.t(f[3] ? "tips.score.playedUnrun" : "tips.score.updatedUnrun", { n });
    }
    function patchKnown(build) {
        if (!hero) return false;
        if (hero.pr) return build.u >= hero.pr[0];
        return !!hero.patched;
    }
    function tipUpdated(body, build) {
        const c = build.c;
        const ch = changesOf(build);
        const itemName = function (i) {
            return DATA.items[i] || "";
        };
        if (!ch.notes && !ch.gone) small(body);
        piece(body, "Label", "GemInfoLine GemInfoDate", BuildGemI18n.t("tips.updated.date", { date: stamp(build.u) }));
        if (!ch.notes && !ch.gone) {
            if (patchKnown(build)) partHead(body, BuildGemI18n.t("tips.updated.upToDate"), "ok");
            return;
        }
        body.AddClass("GemInfoNotes");
        const icons = DATA.itemArt.some(a => !!a);
        const noteRow = function (at, text, first) {
            const row = piece(body, "Panel", "GemInfoNoteRow GemInfoIndent" + (first ? " GemInfoFirstNote" : ""));
            piece(row, "Label", "GemInfoCaption GemInfoNoteDay", at > 0 ? noteDay(at) : "");
            const lines = String(text).split("\n");
            if (lines.length === 1) {
                piece(row, "Label", "GemInfoLine GemInfoWrap", text);
                return;
            }
            const col = piece(row, "Panel", "GemInfoNoteLines");
            lines.forEach(l => {
                const sub = /^•\s*(.*)$/.exec(l);
                if (!sub) {
                    piece(col, "Label", "GemInfoLine GemInfoWrap", l);
                    return;
                }
                const item = piece(col, "Panel", "GemInfoSub");
                piece(item, "Label", "GemInfoLine GemInfoSubDot", "•");
                piece(item, "Label", "GemInfoLine GemInfoWrap GemInfoSubWords", sub[1]);
            });
        };
        if (ch.gone) {
            partHead(body, BuildGemI18n.t("tips.updated.gone", { n: ch.gone }), true);
            c[4].forEach((i, k) => {
                let lines = null;
                const left = c.length > 5 && c[5] ? c[5][k] : 0;
                c[3].forEach(it => {
                    if (it[0] === i) lines = it;
                });
                noteRow(left > 0 ? left : lines ? lines[2] : 0, itemName(i), k === 0);
            });
        }
        if (ch.notes) {
            partHead(body, BuildGemI18n.t("tips.updated.changes", { notes: ch.notes, patches: c[0] }), false);
            let first = true;
            const shared = hero && hero.notes ? hero.notes : null;
            const since = function (lines) {
                return lines.filter(l => l[0] > build.u);
            };
            if (c[1] > 0) {
                changeGroup(body, hero && hero.name ? hero.name : "", c[1], icons ? "hero" : null, false, first);
                first = false;
                const heroLines = shared && shared.h ? since(shared.h) : c[2];
                heroLines.forEach(l => {
                    noteRow(l[0], l[1]);
                });
            }
            ch.items.forEach(i => {
                changeGroup(body, itemName(i[0]), i[1], icons ? DATA.itemArt[i[0]] || "" : null, DATA.itemActive[i[0]] === 1, first);
                first = false;
                let lines = i.length > 3 && i[3] ? i[3] : [];
                if (shared && shared.i && shared.i[i[0]]) lines = since(shared.i[i[0]]);
                lines.forEach(l => {
                    noteRow(l[0], l[1]);
                });
                if (!lines.length) piece(body, "Label", "GemInfoCaption GemInfoNoteMore GemInfoIndent", noteDay(i[2]));
            });
        }
    }
    function partHead(body, text, gone) {
        const head = piece(body, "Panel", "GemInfoPartHead" + (gone === "ok" ? " GemInfoPartOk" : gone ? " GemInfoPartGone" : ""));
        hairHeight(piece(head, "Panel", "GemInfoPartStub"));
        piece(head, "Label", "GemInfoLine GemInfoGroup GemInfoPartText", text);
        hairHeight(piece(head, "Panel", "GemInfoPartLine"));
    }
    function noteDay(unixSeconds) {
        if (yearOf(unixSeconds) === yearOf(Math.floor(Date.now() / 1000))) return shortDay(unixSeconds);
        const d = new Date((unixSeconds + localShift(unixSeconds)) * 1000);
        return BuildGemI18n.t("format.date.monthYear", {
            month: BuildGemI18n.month(d.getUTCMonth() + 1),
            year: String(d.getUTCFullYear()).slice(2)
        });
    }
    function changeGroup(body, name, n, icon, active, first) {
        const row = piece(body, "Panel", "GemInfoRow GemInfoChangeGroup" + (first ? " GemInfoFirstGroup" : ""));
        if (icon === "hero") {
            try {
                $.CreatePanel("CitadelHeroImage", row, "", { heroimagestyle: "small", heroid: hero ? hero.id : 0 }).AddClass(
                    "GemInfoChangeHero"
                );
            } catch (e) {}
        } else if (icon !== null && icon !== undefined) {
            const tile = piece(row, "Panel", "GemInfoChangeIcon" + (active ? " GemInfoChangeActive" : ""));
            if (icon && itemArtOk(icon)) {
                tile.style.backgroundImage = 'url("s2r://panorama/images/' + icon + '_psd.vtex")';
                tile.style.backgroundSize = "100% 100%";
            }
        }
        const head = piece(row, "Label", "GemInfoLine GemInfoChangeHead");
        head.html = true;
        head.text =
            "<span class='GemInfoGroup'>" +
            escapeHtml(name) +
            "</span>&nbsp; <span class='GemInfoCaption'>" +
            escapeHtml(BuildGemI18n.t("tips.updated.groupCount", { n })) +
            "</span>";
    }
    function changesOf(build) {
        const c = build.c;
        if (!c) return { notes: 0, gone: 0, items: [], goneSet: {} };
        const goneSet = {};
        c[4].forEach(i => {
            goneSet[i] = true;
        });
        const items = c[3].filter(i => !goneSet[i[0]]);
        return {
            notes: c[1] + items.reduce((t, i) => t + i[1], 0),
            gone: c[4].length,
            items,
            goneSet
        };
    }

    const COVER_BAR_PX = 40;
    function coverNow() {
        const c = hero && hero.cover;
        if (!c || !c.cells || nothingChosen()) return null;
        const days = c.days || 14;
        const out = { days, games: [], known: [] };
        for (let i = 0; i < days; i++) {
            out.games.push(0);
            out.known.push(0);
        }
        c.cells.forEach(cell => {
            const region = cell[0] >= 0 ? REGION_ORDER[cell[0]] : "";
            if (region && !regionOn[region]) return;
            if (!((top > 0 && cell[1] > 0 && TOPS[cell[1] - 1] <= top) || (withDlns && cell[2]))) return;
            for (let d = 0; d < days; d++) {
                out.games[d] += (cell[3] || [])[d] || 0;
                out.known[d] += ((cell[4] || [])[d] || 0) + ((cell[5] || [])[d] || 0);
            }
        });
        return out;
    }
    function sum(list) {
        let t = 0;
        for (let i = 0; i < list.length; i++) t += list[i];
        return t;
    }
    function yearOf(unixSeconds) {
        return new Date((unixSeconds + localShift(unixSeconds)) * 1000).getUTCFullYear();
    }
    function shortDay(unixSeconds) {
        const d = new Date((unixSeconds + localShift(unixSeconds)) * 1000);
        return BuildGemI18n.t("format.date.dayMonth", { day: String(d.getUTCDate()), month: BuildGemI18n.month(d.getUTCMonth() + 1) });
    }
    let coverPanel = null;
    let coverSeq = 0;
    function hideCover() {
        coverSeq++;
        if (valid(coverPanel)) {
            if (coverPanel.BHasClass("GemShown")) tipGone();
            vanish(coverPanel);
        }
    }
    function showCover(anchor) {
        try {
            $.DispatchEvent("UIHideTextTooltip", anchor);
        } catch (e) {}
        swapOut(() => {
            hideRunBy();
            hideCard();
            hideInfo();
            hideFoot();
        });
        if (!valid(coverPanel)) {
            coverPanel = life.own($.CreatePanelWithCurrentContext(popup));
            coverPanel.BLoadLayoutSnippet("GemCoverTip");
            try {
                coverPanel.hittest = false;
                coverPanel.hittestchildren = false;
            } catch (e) {}
        }
        fillWords(coverPanel);
        fillCover(coverPanel);
        const seq = ++coverSeq;
        placeTip(coverPanel, anchor, () => seq === coverSeq);
        (function fit(n) {
            life.schedule(0, () => {
                if (seq !== coverSeq || !alive || !valid(coverPanel)) return;
                fitCoverBars(coverPanel, popup.actualuiscale_x || 1);
                if (n < 5) fit(n + 1);
            });
        })(0);
    }
    function fillCover(t) {
        child(t, "GemCoverWhat").text = BuildGemI18n.t("tips.cover.what", { days: DATA.usageDays });
        child(t, "GemCoverDim").text = escapeHtml(BuildGemI18n.t("tips.cover.faded")).replace(
            /\[\[(.+?)\]\]/,
            "<font color='#FFEFD74D'>$1</font>"
        );
        const c = coverNow();
        const games = c ? sum(c.games) : 0;
        const known = c ? sum(c.known) : 0;
        ["GemCoverRule", "GemCoverHead", "GemCoverChart", "GemCoverAxis"].forEach(id => {
            show(child(t, id), games > 0);
        });
        if (!games) return;
        child(t, "GemCoverGames").text = thousands(games);
        child(t, "GemCoverGamesWord").text = BuildGemI18n.t("tips.cover.gamesWord", { n: games });
        fillCoverKey(child(t, "GemCoverKey"), known, games - known);
        fillCoverChart(child(t, "GemCoverChart"), c);
        const at = live.generated || Math.floor(Date.now() / 1000);
        child(t, "GemCoverFrom").text = shortDay(at - (c.days - 1) * 86400);
        child(t, "GemCoverTo").text = shortDay(at);
    }
    function fillCoverKey(key, known, missing) {
        key.RemoveAndDeleteChildren();
        [
            ["GemCoverSwatchFound", known, BuildGemI18n.t("tips.cover.analysed", { n: known })],
            ["GemCoverSwatchMissed", missing, BuildGemI18n.t("tips.cover.notAnalysed", { n: missing })]
        ].forEach(k => {
            const item = $.CreatePanel("Panel", key, "");
            item.AddClass("GemCoverKeyItem");
            const swatch = $.CreatePanel("Panel", item, "");
            swatch.AddClass("GemCoverSwatch");
            swatch.AddClass(k[0]);
            const n = $.CreatePanel("Label", item, "");
            n.AddClass("GemCoverKeyNumber");
            n.text = thousands(k[1]);
            const w = $.CreatePanel("Label", item, "");
            w.AddClass("GemCoverKeyWord");
            w.text = k[2];
            if (k[0] === "GemCoverSwatchMissed") item.style.marginRight = "0px";
        });
    }
    const COVER_GAP_PX = 3;
    function fitCoverBars(t, scale) {
        const chart = child(t, "GemCoverChart");
        const n = chart ? chart.GetChildCount() : 0;
        if (!n || !(chart.actuallayoutwidth > 0)) return;
        const gap = Math.round(COVER_GAP_PX * scale);
        const room = Math.round(chart.actuallayoutwidth) - gap * (n - 1);
        const each = Math.floor(room / n);
        const extra = room - each * n;
        let x = 0;
        for (let i = 0; i < n; i++) {
            const bar = chart.GetChild(i);
            const w = each + (i < extra ? 1 : 0);
            bar.style.width = w / scale + "px";
            bar.style.position = x / scale + "px 0px 0px";
            x += w + gap;
        }
    }
    function fillCoverChart(chart, c) {
        if (chart.GetChildCount() !== c.days) {
            chart.RemoveAndDeleteChildren();
            for (let i = 0; i < c.days; i++) {
                const day = $.CreatePanel("Panel", chart, "");
                day.AddClass("GemCoverDay");
                day.style.position = i * (16 + COVER_GAP_PX) + "px 0px 0px";
                $.CreatePanel("Panel", day, "").AddClass("GemCoverMissed");
                $.CreatePanel("Panel", day, "").AddClass("GemCoverFound");
            }
        }
        const most = Math.max.apply(null, c.games) || 1;
        for (let k = 0; k < c.days; k++) {
            const d = c.days - 1 - k;
            const games = c.games[d] || 0;
            const known = Math.min(games, c.known[d] || 0);
            const high = games ? Math.max(2, Math.round((COVER_BAR_PX * games) / most)) : 0;
            const low = games ? Math.round((high * known) / games) : 0;
            const bar = chart.GetChild(k);
            bar.SetHasClass("GemCoverEmpty", !games);
            bar.SetHasClass("GemCoverToday", d === 0);
            bar.GetChild(0).style.height = high + "px";
            bar.GetChild(1).style.height = low + "px";
        }
    }
    function stackHead(box, text) {
        box.RemoveAndDeleteChildren();
        text.split("\n").forEach((words, k) => {
            piece(box, "Label", "GemTipCol" + (k ? " GemTipColMore" : ""), words);
        });
    }
    function fillRunBy(t, build, runBy) {
        let title = "";
        let sum = "";
        let afterSlot = false;
        BuildGemI18n.parts("tips.runBy.title", { players: runBy.length, games: gamesOn(build), days: DATA.usageDays }).forEach(p => {
            if (typeof p !== "string") {
                if (p.token === "slot:sum") afterSlot = true;
            } else if (afterSlot) sum += p;
            else title += p;
        });
        child(t, "GemTipTitle").text = title;
        child(t, "GemTipSum").text = sum;
        stackHead(child(t, "GemTipColGames"), BuildGemI18n.t("tips.runBy.colGames", { days: DATA.usageDays }));
        stackHead(child(t, "GemTipColLast"), BuildGemI18n.t("tips.runBy.colLast"));
        const rows = child(t, "GemTipRows");
        rows.RemoveAndDeleteChildren();
        const n = runBy.length === TIP_ROWS + 1 ? runBy.length : Math.min(TIP_ROWS, runBy.length);
        t.SetHasClass("GemTipScrolls", n + (runBy.length > n ? 1 : 0) > TIP_SCROLL_ROWS);
        const rest = runBy.slice(n);
        runBy.slice(0, n).forEach((u, k) => {
            const row = $.CreatePanel("Panel", rows, "");
            row.BLoadLayoutSnippet("GemRunner");
            row.SetHasClass("GemAlt", k % 2 === 1);
            const other = runsOtherMore(build, u);
            row.SetHasClass("GemRunnerTried", other);
            try {
                showAvatar(child(row, "GemRunnerAvatar"), u[0]);
            } catch (e) {}
            try {
                row.hittestchildren = false;
            } catch (e) {}
            (function (row, id) {
                row.SetPanelEvent("onmouseover", () => {
                    showCard(id, build, row);
                });
                row.SetPanelEvent("onmouseout", () => {
                    leaveCard();
                });
            })(row, u[0]);
            fillByline(child(row, "GemRunnerLine"), author(u[0]), u[0], build, false, runnerPlay(u));
            child(row, "GemRunnerGames").text = String(u[2]);
            child(row, "GemRunnerLast").text = ago(u[1]);
        });
        if (rest.length) {
            const more = $.CreatePanel("Panel", rows, "");
            more.BLoadLayoutSnippet("GemRunnerMore");
            try {
                more.hittestchildren = false;
            } catch (e) {}
            more.SetPanelEvent("onmouseover", () => {
                tipLeave++;
            });
            more.SetPanelEvent("onmouseout", () => {
                leaveRunBy(TIP_LEAVE_S);
            });
            const count = child(more, "GemRunnerCountText");
            count.text = BuildGemI18n.t("tips.runBy.count", { n: rest.length });
            more.SetHasClass("GemRunnerCountLong", count.text.length > 3);
            child(more, "GemRunnerMoreWords").text = BuildGemI18n.t("tips.runBy.more", { n: rest.length });
            child(more, "GemRunnerGames").text = String(rest.reduce((s, u) => s + u[2], 0));
        }
        scrollHome(rows);
    }

    const CARD_PLAYERS_KEPT = 600;
    const NIGHT_HERO_DAYS = 14;
    const CARD_HEROES = 10;
    const CARD_HEROES_LINE = 5;
    const CARD_HERO_LINE_PX = 22;
    let playerAnswers = {};
    try {
        playerAnswers = JSON.parse(memoryPanel.GetAttributeString("build_gem_players", "") || "{}") || {};
    } catch (e) {
        playerAnswers = {};
    }
    const playerAsking = {};
    const playerFailed = {};
    const rankFailed = {};
    let card = null;
    let cardSeq = 0;
    let cardLeave = 0;
    let cardOn = null;
    let cardSpare = null;
    function playerKey(id) {
        return id + ":" + (hero ? hero.id : 0);
    }
    const CARD_FRESH_MS = 30 * 60 * 1000;
    function playerFresh(key) {
        const a = playerAnswers[key];
        return !!(
            a &&
            a._kept > 0 &&
            !lacking(a).length &&
            !rankMissing(key) &&
            Date.now() - a._kept < CARD_FRESH_MS &&
            (!live.pf || a._pf === live.pf)
        );
    }
    function cardRun(ask) {
        if (live.pf > 0) ask.pf = live.pf;
        return ask;
    }
    function cardsOfRun(got, data) {
        const pf = data && data.pf > 0 ? data.pf : 0;
        Object.keys(got || {}).forEach(id => {
            if (got[id] && typeof got[id] === "object") got[id]._pf = pf;
        });
    }
    function lacking(p) {
        if (!p) return ["s", "r", "k"];
        if (p.x) return p.x;
        const out = [];
        if (p.total === undefined) out.push("s");
        if (p.rc === undefined) out.push("r");
        return out;
    }
    function lacksStats(p) {
        const x = lacking(p);
        return x.indexOf("s") >= 0 || x.indexOf("r") >= 0;
    }
    function cardState(key) {
        const p = playerAnswers[key];
        if (p && !lacksStats(p)) return "ready";
        if (playerAsking[key] || playersQueued[key]) return "loading";
        if (!relayUrl || playerFailed[key] || Date.now() < look.until) return "failed";
        return "loading";
    }
    function knownBadge(p) {
        return p && (p.b > 0 || (p.b === 0 && lacking(p).indexOf("k") < 0)) ? p.b : -1;
    }
    function rankMissing(key) {
        const id = key.split(":")[0];
        return knownBadge(playerAnswers[key]) < 0 && badgeOf(author(id), id) < 0;
    }
    function cardRank(key) {
        if (!rankMissing(key)) return "ready";
        if (!playerAnswers[key] || playerAsking[key] || playersQueued[key]) return "loading";
        if (rankFailed[key] || Date.now() < rankLook.until) return "failed";
        return "loading";
    }
    function authorCard() {
        if (valid(card)) return card;
        card = life.own($.CreatePanelWithCurrentContext(popup));
        card.BLoadLayoutSnippet("GemAuthorTip");
        try {
            card.hittest = false;
            card.hittestchildren = false;
        } catch (e) {}
        return card;
    }
    function hideCard() {
        cardOn = null;
        cardSeq++;
        [card, cardSpare].forEach(p => {
            if (!valid(p) || !p.BHasClass("GemShown")) return;
            if (p === card) tipGone();
            vanish(p);
            if (!tipHandover) p.style.height = "fit-children";
        });
    }
    function leaveCard() {
        cardWant++;
        cardHush = null;
        const n = ++cardLeave;
        life.schedule(0.05, () => {
            if (n === cardLeave) hideCard();
        });
    }
    const CARD_OPEN_S = TIP_OPEN_S;
    let cardWant = 0;
    let cardHush = null;
    let cardAt = null;
    function rowPicked(p) {
        for (let k = 0; k < 7 && valid(p); k++, p = p.GetParent()) if (p.BHasClass("Selected") || p.BHasClass("GemSelected")) return true;
        return false;
    }
    function showCard(id, build, anchor, over) {
        const at = over || anchor;
        if (!valid(at) || cardHush === at) return;
        if (cardOn || tipsWarm()) {
            openCard(id, build, anchor, over);
            cardAt = at;
            return;
        }
        const n = ++cardWant;
        const picked = rowPicked(anchor);
        life.schedule(CARD_OPEN_S, () => {
            if (n !== cardWant || !alive || !valid(at) || !at.BHasHoverStyle()) return;
            if (!picked && rowPicked(anchor)) {
                cardHush = at;
                return;
            }
            openCard(id, build, anchor, over);
            cardAt = at;
        });
    }
    const CARD_INTENT_S = 0.15;
    function openCard(id, build, anchor, over) {
        cardLeave++;
        id = String(id);
        if (!(Number(id) > 0 || id === VALVE_ID) || !valid(anchor)) {
            hideCard();
            return;
        }
        if (cardOn && cardOn.anchor === anchor && cardOn.id === id) return;
        if (
            scrollHolds(
                anchor,
                () => {
                    openCard(id, build, anchor, over);
                },
                over
            )
        )
            return;
        swapOut(() => {
            if (!within(anchor, tip)) hideRunBy();
            else tipLeave++;
            hideInfo();
            hideFoot();
            hideCover();
        });
        if (valid(card) && card.BHasClass("GemShown")) {
            const was = card;
            card = valid(cardSpare) ? cardSpare : null;
            cardSpare = was;
            retire(was);
        }
        const t = authorCard();
        const seq = ++cardSeq;
        const key = playerKey(id);
        if (id === VALVE_ID) playerAnswers[key] = valveAnswer();
        cardOn = { id, build, anchor, key, seq, state: cardState(key), rank: cardRank(key), since: Date.now() };
        openedTip(
            anchor,
            () => {
                openCard(id, build, anchor, over);
            },
            over
        );
        t.style.transitionDuration = "0s";
        t.style.height = "fit-children";
        fillCard(t, id, build, false);
        placeTip(
            t,
            anchor,
            () => seq === cardSeq,
            scale => {
                fitCardHead(t, scale);
            }
        );
        if (id === VALVE_ID) return;
        life.schedule(CARD_INTENT_S, () => {
            if (cardOn && cardOn.seq === seq) askPlayer(id);
        });
        cardNews();
    }
    function refreshCard(key) {
        if (!cardOn || cardOn.key !== key || !valid(card)) return;
        const seq = cardSeq;
        const was = cardOn.state;
        const now = cardState(key);
        const rankWas = cardOn.rank;
        const rank = cardRank(key);
        const from = card.actuallayoutheight;
        cardOn.state = now;
        cardOn.rank = rank;
        holdHeight(card, from);
        fillCard(card, cardOn.id, cardOn.build, was !== "ready" && now === "ready", rankWas !== "ready" && rank === "ready");
        glideCard(card, seq);
        placeTip(
            card,
            cardOn.anchor,
            () => seq === cardSeq,
            scale => {
                fitCardHead(card, scale);
            },
            true,
            0,
            0,
            CARD_GLIDE_S + 0.1
        );
    }
    function cardNews() {
        if (cardOn) {
            const seq = cardOn.seq;
            soon("card", () => {
                cardTick(seq);
            });
        }
    }
    function cardTick(seq) {
        if (!alive || !cardOn || cardOn.seq !== seq || !valid(card)) return;
        const key = cardOn.key;
        let now = cardState(key);
        let rank = cardRank(key);
        const t = Date.now();
        const restOver = cardOn.since + CARD_INTENT_S * 1000 + 100;
        const quiet = !playerAsking[key] && !playersQueued[key] && t > restOver;
        if ((now === "failed" || (now === "loading" && quiet)) && relayUrl && t >= look.until && !playerAsking[key]) {
            delete playerFailed[key];
            askPlayer(cardOn.id);
        } else if (now === "ready" && (rank === "failed" || (rank === "loading" && quiet)) && t >= rankLook.until && !playerAsking[key]) {
            delete rankFailed[key];
            askPlayer(cardOn.id);
        }
        now = cardState(key);
        rank = cardRank(key);
        if (now !== cardOn.state || rank !== cardOn.rank) refreshCard(key);
        else if (now === "failed" || rank === "failed") cardCountdown(card);
        const due = [];
        if (now === "failed" || rank === "failed") {
            due.push(t + 1000);
            due.push((now === "ready" ? rankLook.until : look.until) + 20);
        }
        if ((now === "loading" || rank === "loading") && !playerAsking[key])
            due.push(Math.max(restOver + 20, (now === "ready" ? rankLook.until : look.until) + 20));
        const next = Math.min.apply(
            null,
            due.filter(d => d > t)
        );
        if (next < Infinity)
            after("card", next - t, () => {
                cardTick(seq);
            });
    }
    function askPlayer(id) {
        const key = playerKey(id);
        const had = playerAnswers[key];
        if (playerFresh(key) || playerAsking[key] || !relayUrl || !alive || !hero) return;
        if (Date.now() < (had && !lacksStats(had) && rankMissing(key) ? rankLook.until : look.until)) return;
        delete playerFailed[key];
        delete rankFailed[key];
        laneAsk({
            kind: "player",
            cmd: command("player", cardRun({ account: Number(id), hero: hero.id })),
            keys: [key],
            interactive: true,
            onAnswer: function (data) {
                const got = {};
                if (data.player) got[id] = data.player;
                cardsOfRun(got, data);
                tookPlayers(got, [key], data.wait, true, data.rankWait);
            },
            onFail: function (why, wait) {
                lookupFailed([key], wait, why, false);
            }
        });
        refreshCard(key);
    }
    function tookPlayers(got, keys, wait, interactive, rankWait) {
        const missed = [];
        const rankless = [];
        let ranked = false;
        keys.forEach(key => {
            const id = key.split(":")[0];
            const p = got[id];
            if (playerAsking[key] && playerAsking[key].done) delete playerAsking[key];
            delete playersQueued[key];
            if (p) keepPlayer(key, p, true);
            if (!p || lacksStats(p)) {
                missed.push(key);
                return;
            }
            delete playerFailed[key];
            if (rankMissing(key)) rankless.push(key);
            else {
                if (rankFailed[key] || badgeOf(author(id), id) < 0) ranked = true;
                delete rankFailed[key];
            }
        });
        savePlayers();
        if (awaitedCame()) badgesCame();
        if (missed.length) lookupFailed(missed, wait, "the page had no stats for " + missed.length + " of " + keys.length, !interactive);
        else if (interactive) {
            look.step = 0;
            look.until = 0;
        }
        if (rankless.length) rankLost(rankless, rankWait, !interactive);
        else if (interactive && ranked) {
            rankLook.step = 0;
            rankLook.until = 0;
        }
        keys.forEach(refreshCard);
        cardNews();
        if (
            view.heroAll &&
            hero &&
            keys.some(key => {
                const id = key.split(":")[0];
                return key === playerKey(id) && got[id] && got[id].hero && !(hero.ga && hero.ga[id] > 0);
            })
        ) {
            stockChanged();
            listChanged();
            if (active) refreshHeads();
        }
    }
    const LOOK_STEPS_S = [4, 8, 15, 30, 60];
    const look = { until: 0, step: 0 };
    function lookupFailed(keys, wait, why, background) {
        waitAfter(look, wait, background);
        const rankless = keys.filter(key => {
            const p = playerAnswers[key];
            return p && !lacksStats(p) && rankMissing(key);
        });
        if (rankless.length) rankLost(rankless, wait, background);
        keys.forEach(key => {
            if (playerAsking[key] && playerAsking[key].done) delete playerAsking[key];
            delete playersQueued[key];
            if (!background) playerFailed[key] = Date.now();
        });
        error("Failed to load player data", why);
        keys.forEach(refreshCard);
        cardNews();
    }
    function waitAfter(w, wait, background) {
        const step = background ? 0 : LOOK_STEPS_S[Math.min(w.step, LOOK_STEPS_S.length - 1)];
        if (!background) w.step++;
        const ms = Math.max(step * 1000 * (0.9 + Math.random() * 0.2), wait > 0 ? wait * 1000 + 500 : 0);
        if (ms > 0) w.until = Math.max(w.until, Date.now() + Math.round(ms));
    }
    const rankLook = { until: 0, step: 0 };
    function rankLost(keys, wait, background) {
        waitAfter(rankLook, wait, background);
        if (!background)
            keys.forEach(key => {
                rankFailed[key] = Date.now();
            });
        error("Failed to load ranks");
    }
    function keepPlayer(key, answer, later) {
        const had = playerAnswers[key];
        if (lacksStats(answer) && had && !lacksStats(had)) {
            if (knownBadge(answer) >= 0 && knownBadge(had) < 0) withRank(had, answer.b);
            if (!later) savePlayers();
            return;
        }
        if (knownBadge(had) >= 0 && knownBadge(answer) < 0) withRank(answer, had.b);
        delete playerAnswers[key];
        answer._kept = lacksStats(answer) ? 0 : Date.now();
        playerAnswers[key] = answer;
        linesStale();
        loadLogo(answer);
        if (!later) savePlayers();
    }
    function withRank(into, b) {
        into.b = b;
        if (into.x) {
            into.x = into.x.filter(k => k !== "k");
            if (!into.x.length) delete into.x;
        }
    }
    function savePlayers() {
        const keys = Object.keys(playerAnswers);
        keys.slice(0, Math.max(0, keys.length - CARD_PLAYERS_KEPT)).forEach(k => {
            delete playerAnswers[k];
        });
        try {
            memoryPanel.SetAttributeString("build_gem_players", JSON.stringify(playerAnswers));
        } catch (e) {}
    }
    const PLAYERS_AHEAD = 25;
    const playersQueued = {};
    function askPlayersAhead(builds, soon) {
        if (!hero || !relayUrl || !alive) return;
        const ids = [];
        const me = localAccount();
        builds.forEach(b => {
            const id = String(b.a);
            const key = playerKey(id);
            if (Number(id) > 0 && id !== me && !playerFresh(key) && !playerAsking[key] && !playersQueued[key] && ids.indexOf(id) < 0)
                ids.push(id);
        });
        for (let i = 0; i < ids.length; i += PLAYERS_AHEAD)
            (function (part) {
                const keys = part.map(playerKey);
                laneAsk({
                    kind: "players",
                    cmd: command("players", cardRun({ accounts: part.map(Number), hero: hero.id })),
                    keys,
                    interactive: false,
                    soon: !!soon,
                    onAnswer: function (data) {
                        cardsOfRun(data.players || {}, data);
                        tookPlayers(data.players || {}, keys, data.wait, false, data.rankWait);
                    },
                    onFail: function (why, wait) {
                        lookupFailed(keys, wait, "cards asked ahead: " + why, true);
                    }
                });
            })(ids.slice(i, i + PLAYERS_AHEAD));
    }

    const LANE_IDLE_S = 300;
    const LANE_SILENCE_MS = 12000;
    const LANE_LATE_MS = 60000;
    const LANE_AHEAD_OUT = 2;
    const LANE_GAP_MS = 40;
    const lane = { holder: null, view: null, ready: false, out: [], queue: [], lastAt: 0, sentAt: 0, watching: false, next: 8000000 };
    function laneAsk(r) {
        if (r.interactive) {
            lane.queue = lane.queue.filter(q => {
                if (!q.interactive) return true;
                q.keys.forEach(k => {
                    if (playerAsking[k] === q) delete playerAsking[k];
                });
                return false;
            });
            lane.queue.unshift(r);
        } else {
            let at = lane.queue.length;
            if (r.soon) {
                at = 0;
                while (at < lane.queue.length && (lane.queue[at].interactive || lane.queue[at].soon)) at++;
            }
            lane.queue.splice(at, 0, r);
        }
        r.keys.forEach(k => {
            if (r.interactive) playerAsking[k] = r;
            else playersQueued[k] = r;
        });
        lanePump();
    }
    function laneOut() {
        return lane.out.filter(q => !q.done);
    }
    function lanePump() {
        if (!alive || !lane.queue.length) return;
        const out = laneOut();
        if (!lane.ready && out.length) return;
        const next = lane.queue[0];
        if (!next.interactive && out.filter(q => !q.interactive).length >= LANE_AHEAD_OUT) return;
        if (Date.now() - lane.sentAt < LANE_GAP_MS) {
            life.schedule(LANE_GAP_MS / 1000, lanePump);
            return;
        }
        lane.queue.shift();
        laneSend(next);
        if (lane.queue.length) life.schedule(LANE_GAP_MS / 1000, lanePump);
    }
    const BUILDS_CARDS_WAIT_MS = 60000;
    function buildsLane(r) {
        r.cmd.id = ++lane.next;
        r.done = r.answered = false;
        r.sentAt = r.lastAt = lane.sentAt = Date.now();
        lane.out.push(r);
        lane.ready = true;
        const accounts = r.cmd.accounts || (r.cmd.account ? [r.cmd.account] : []);
        const settle = function () {
            lane.out = lane.out.filter(q => q !== r);
        };
        (function poll() {
            if (!alive || r.done) return;
            const res = workerCall("cards", { hero: r.cmd.hero, accounts, single: !r.cmd.accounts });
            if (res && res.state === "ready") {
                r.done = r.answered = true;
                settle();
                try {
                    r.onAnswer(res.answer || {});
                } catch (e) {
                    error("Failed to load player data", e);
                }
                lanePump();
                return;
            }
            if (!res || res.state === "failed") {
                settle();
                laneFail(r, res ? res.error : "the worker is not answering", (res && res.retryIn) || 0);
                return;
            }
            if (Date.now() - r.sentAt > BUILDS_CARDS_WAIT_MS) {
                settle();
                laneFail(r, "the cards have not come yet", 5);
                return;
            }
            r.lastAt = Date.now();
            life.schedule(0.2, poll);
        })();
    }
    function laneSend(r) {
        if (viaBuilds) {
            buildsLane(r);
            return;
        }
        r.cmd.id = ++lane.next;
        r.parts = null;
        r.have = 0;
        r.total = 0;
        r.resent = 0;
        r.done = false;
        r.sentAt = r.lastAt = lane.sentAt = Date.now();
        lane.out.push(r);
        try {
            if (!valid(lane.view)) {
                lane.holder = life.own($.CreatePanel("Panel", popup, ""));
                lane.holder.AddClass("GemRelay");
                lane.holder.style.visibility = "collapse";
                lane.view = $.CreatePanel("CitadelHTMLPanel", lane.holder, "");
                lane.view.style.width = "100%";
                lane.view.style.height = "100%";
                lane.ready = false;
                life.listen("HTMLTitle", lane.view, (panel, title) => {
                    try {
                        laneTitle(String(title));
                    } catch (e) {
                        error("Failed to load player data", e);
                    }
                });
                life.listen("HTMLURLChanged", lane.view, (panel, url) => {
                    if (String(url).indexOf("http://error/") === 0) laneLost(relayHost + " could not be reached");
                });
            }
            lane.view.SetURL(liveUrl(r.cmd));
        } catch (e) {
            laneFail(r, "the game's built-in browser is not available (" + e + ")");
            return;
        }
        if (!lane.watching) {
            lane.watching = true;
            life.schedule(1.0, laneWatch);
        }
    }
    function laneTitle(title) {
        if (title.indexOf(LIVE_PROTOCOL) !== 0) return;
        const first = title.indexOf("|", LIVE_PROTOCOL.length);
        const second = first < 0 ? -1 : title.indexOf("|", first + 1);
        if (second < 0) return;
        const id = Number(title.slice(LIVE_PROTOCOL.length, first));
        const kind = title.slice(first + 1, second);
        const text = title.slice(second + 1);
        lane.lastAt = Date.now();
        if (!lane.ready) {
            lane.ready = true;
            life.schedule(0, lanePump);
        }
        let r = null;
        for (let i = 0; i < lane.out.length; i++)
            if (lane.out[i].cmd.id === id && !lane.out[i].answered) {
                r = lane.out[i];
                break;
            }
        if (!r) return;
        r.lastAt = Date.now();
        if (kind === "e") {
            if (!r.done) laneFail(r, text);
            lane.out = lane.out.filter(q => q !== r);
            return;
        }
        const slash = kind.indexOf("/");
        if (slash < 0) return;
        const at = Number(kind.slice(0, slash));
        const n = Number(kind.slice(slash + 1));
        if (!Number.isInteger(n) || !Number.isInteger(at) || at < 0 || at >= n || text.length > 4096) return;
        if (r.parts && r.total !== n) return;
        if (n > MAX_PARTS) {
            if (!r.done) laneFail(r, "its answer was too big");
            lane.out = lane.out.filter(q => q !== r);
            return;
        }
        if (!r.parts) {
            r.parts = new Array(n);
            r.have = 0;
            r.total = n;
        }
        if (r.parts[at] === undefined) {
            r.parts[at] = text;
            r.have++;
        }
        if (r.have === n) laneDone(r);
    }
    function laneDone(r) {
        let data = null;
        try {
            data = JSON.parse(r.parts.join(""));
        } catch (e) {
            if (!r.done) laneFail(r, "its answer could not be read");
            return;
        }
        r.done = r.answered = true;
        lane.out = lane.out.filter(q => q !== r);
        try {
            r.onAnswer(data && typeof data === "object" ? data : {});
        } catch (e) {
            error("Failed to load player data", e);
        }
        lanePump();
    }
    function laneFail(r, why, wait) {
        if (r.done) return;
        r.done = true;
        r.failedAt = Date.now();
        try {
            r.onFail(why, wait || 0);
        } catch (e) {
            error("Failed to load player data", e);
        }
        lanePump();
    }
    function laneLost(why) {
        const all = laneOut().concat(lane.queue);
        lane.queue = [];
        laneDrop();
        all.forEach(r => {
            r.done = true;
            r.failedAt = Date.now();
            try {
                r.onFail(why, 0);
            } catch (e) {}
        });
    }
    function laneDrop() {
        try {
            if (valid(lane.holder)) lane.holder.DeleteAsync(0);
        } catch (e) {}
        lane.holder = lane.view = null;
        lane.ready = false;
        lane.out = [];
    }
    function laneWatch() {
        if (!alive) {
            lane.watching = false;
            return;
        }
        const t = Date.now();
        laneOut().forEach(r => {
            if (r.parts && r.have < r.total && t - r.lastAt > 3000 && r.resent < LIVE_RESENDS) {
                const missing = [];
                for (let i = 0; i < r.total && missing.length < 50; i++) if (r.parts[i] === undefined) missing.push(i);
                r.resent++;
                r.lastAt = t;
                try {
                    lane.view.SetURL(liveUrl({ v: 1, id: r.cmd.id * 100 + r.resent, cmd: "resend", of: r.cmd.id, parts: missing }));
                } catch (e) {}
            } else if (t - r.lastAt > LANE_SILENCE_MS) laneFail(r, "no answer from " + relayHost);
        });
        lane.out = lane.out.filter(r => !r.done || t - r.failedAt < LANE_LATE_MS);
        if (!lane.out.length && !lane.queue.length) {
            lane.watching = false;
            after("lane idle", LANE_IDLE_S * 1000 - (t - Math.max(lane.lastAt, lane.sentAt)), () => {
                if (!lane.watching && !lane.out.length && !lane.queue.length) laneDrop();
            });
            return;
        }
        life.schedule(1.0, laneWatch);
    }
    let logoHolder = null;
    const logosLoaded = {};
    function loadLogo(answer) {
        const url = answer && answer.team && answer.team[1];
        if (!url || !logoOk(url, pageHost) || logosLoaded[url] || !valid(popup)) return;
        try {
            cardLogo(authorCard(), url);
        } catch (e) {}
        try {
            if (!valid(logoHolder)) {
                logoHolder = life.own($.CreatePanel("Panel", popup, ""));
                logoHolder.AddClass("GemRelay");
            }
            const img = $.CreatePanel("Image", logoHolder, "", { src: url });
            img.style.width = "1px";
            img.style.height = "1px";
            logosLoaded[url] = true;
        } catch (e) {}
    }
    function since(unixSeconds, byDay) {
        if (!(unixSeconds > 0)) return "";
        const s = Math.max(0, Date.now() / 1000 - unixSeconds);
        const days = Math.floor(s / 86400);
        const t = BuildGemI18n.t;
        if (byDay && days < 1) return t("card.age.today");
        if (s < 3600) return t("card.age.minutes", { n: Math.max(1, Math.floor(s / 60)) });
        if (s < 86400) return t("card.age.hours", { n: Math.floor(s / 3600) });
        if (days < 14) return t("card.age.days", { n: days });
        if (days < 60) return t("card.age.weeks", { n: Math.floor(days / 7) });
        if (days < 730) return t("card.age.months", { n: Math.floor(days / 30) });
        return t("card.age.years", { n: String(Math.floor(days / 365)) });
    }
    function heroPlay(id, build) {
        const mine = build && String(build.a) === id ? build : listedBuildBy(id);
        if (mine) return { known: !!author(id)[6], g: mine.g || 0, night: nightGames(mine) };
        for (let i = 0, end = hero ? hero.builds.length : 0; i < end; i++) {
            const w = hero.builds[i].w;
            for (let j = 0; j < w.length; j++)
                if (String(w[j][0]) === id && w[j].length > 7 && w[j][7] >= 0) return { known: true, g: w[j][7], night: nightGamesOf(id) };
        }
        if (hero && hero.g && hero.g[id] >= 0) return { known: true, g: hero.g[id], night: nightGamesOf(id) };
        return { known: false, g: 0, night: nightGamesOf(id) };
    }
    function privateRows(p, id) {
        if (p && p.pv) return p.ow ? "all" : "both";
        return hero && hero.pv && id != null && hero.pv.indexOf(Number(id)) >= 0 ? "both" : "";
    }
    function mostRun(id) {
        let best = null;
        if (hero)
            hero.builds.forEach(b => {
                if (isGone(b.id)) return;
                b.w.forEach(u => {
                    if (String(u[0]) !== id) return;
                    if (!best || u[4] > best.main || (u[4] === best.main && u[2] > best.games))
                        best = { build: b, games: u[2], main: u[4], account: u[0] };
                });
            });
        return best;
    }
    function heroAllUnknown(p, priv) {
        return !!priv || !!(p && p.x && p.x.indexOf("s") >= 0);
    }
    function cardNote(stats, text) {
        const cell = cardStat(stats, text, "", "", "matches");
        cell.AddClass("GemCardWide");
        child(cell, "GemCardValue").AddClass("GemCardNote");
        return cell;
    }
    function cardRow(rows) {
        const row = $.CreatePanel("Panel", rows, "");
        row.BLoadLayoutSnippet("GemCardRow");
        return { key: child(row, "GemCardKey"), stats: child(row, "GemCardStats") };
    }
    const SKEL_PX = { count: 16, matches: 34, ago: 44, mmr: 48, edition: 30 };
    function cardStat(stats, value, caption, how, size) {
        const cell = $.CreatePanel("Panel", stats, "");
        cell.BLoadLayoutSnippet("GemCardStat");
        const label = child(cell, "GemCardValue");
        child(cell, "GemCardCaption").text = caption;
        if (how === "loading" || how === "failed") {
            label.text = "";
            label.style.width = "0px";
            skel(child(cell, "GemCardValueLine"), SKEL_PX[size] || SKEL_PX.matches, how === "failed");
        } else {
            label.text = value;
            if (how === "arrived") label.AddClass("GemCardArrive");
        }
        return cell;
    }
    function skel(parent, width, still, cls) {
        const bar = $.CreatePanel("Panel", parent, "");
        bar.AddClass("GemCardSkel");
        if (cls) bar.AddClass(cls);
        bar.SetHasClass("GemCardSkelStill", !!still);
        if (width) bar.style.width = width + "px";
        return bar;
    }
    function cardBoardPill(key, a) {
        cardPlacePill(key, boardOf(a), boardText(a) ? placeText(a[3]) : "");
    }
    function placeText(n) {
        return BuildGemI18n.t("card.place", { place: String(n) });
    }
    function cardPlacePill(key, region, spot) {
        const box = $.CreatePanel("Panel", key, "");
        const placed = !!spot;
        box.AddClass("GemBoard");
        box.AddClass("GemShown");
        box.AddClass("GemRegion" + (region || "None"));
        box.SetHasClass("GemBoardUnplaced", !placed);
        const pill = $.CreatePanel("Panel", box, "");
        pill.AddClass("GemBoardPill");
        const r = $.CreatePanel("Label", pill, "");
        r.AddClass("GemBoardRegion");
        r.text = region ? regionShort(region) : BuildGemI18n.t("card.pill.noRegion");
        const place = $.CreatePanel("Label", pill, "");
        place.AddClass("GemBoardSpot");
        setPlace(place, spot);
        return box;
    }
    function cardAccountLines(ac) {
        const lines = ac || [];
        return lines.length > 1 ? lines : [];
    }
    function cardAccountsRow(rows, kept, build) {
        const here = build ? String(build.a) : "";
        const lines = cardAccountLines(kept && kept.ac);
        if (!lines.length) return;
        const r = cardRow(rows);
        cardKeyText(r.key, BuildGemI18n.t("card.row.alts"), 0, "Alts");
        r.key.AddClass("GemCardAccountsKey");
        const box = $.CreatePanel("Panel", r.stats, "");
        box.AddClass("GemCardAccounts");
        lines.forEach(l => {
            const placed = l[5] > 0;
            const line = $.CreatePanel("Panel", box, "");
            const slot = $.CreatePanel("Panel", line, "");
            const head = placed ? $.CreatePanel("Panel", line, "") : line;
            const names = $.CreatePanel("Panel", head, "");
            line.AddClass("GemCardAccount");
            slot.AddClass("GemCardAccountSlot");
            if (placed) head.AddClass("GemCardAccountHead");
            names.AddClass("GemCardAccountNames");
            if (String(l[0]) === here) {
                const pointer = $.CreatePanel("Panel", slot, "");
                pointer.AddClass("GemCardAccountPointer");
                $.CreatePanel("Panel", pointer, "").AddClass("GemCardAccountPointerTip");
            }
            const name = $.CreatePanel("Label", names, "");
            name.AddClass("GemCardAccountName");
            name.text = gameName(String(l[0])) || l[1] || String(l[0]);
            if (!placed) return;
            const place = $.CreatePanel("Panel", head, "");
            place.AddClass("GemCardAccountPlace");
            cardPlacePill(place, l[2], placeText(l[3])).AddClass("GemCardAccountRegion");
            cardWorldPill(place, placeText(l[4]), "").AddClass("GemCardAccountWorld");
            const mmr = $.CreatePanel("Panel", line, "");
            const figure = $.CreatePanel("Panel", mmr, "");
            mmr.AddClass("GemCardAccountMmr");
            figure.AddClass("GemCardAccountFigure");
            const points = $.CreatePanel("Label", figure, "");
            points.AddClass("GemCardAccountPoints");
            points.text = BuildGemI18n.number(l[5]);
            const word = $.CreatePanel("Label", figure, "");
            word.AddClass("GemCardAccountWord");
            word.text = BuildGemI18n.t("card.alts.mmr");
        });
    }
    function cardWorldPill(key, text, how) {
        const box = $.CreatePanel("Panel", key, "");
        box.AddClass("GemBoard");
        box.AddClass("GemShown");
        box.AddClass("GemRegionAll");
        const pill = $.CreatePanel("Panel", box, "");
        pill.AddClass("GemBoardPill");
        const r = $.CreatePanel("Label", pill, "");
        r.AddClass("GemBoardRegion");
        r.text = BuildGemI18n.t("card.pill.all");
        const spot = $.CreatePanel("Label", pill, "");
        spot.AddClass("GemBoardSpot");
        const waiting = how === "loading" || how === "failed";
        setPlace(spot, waiting ? "" : text);
        spot.SetHasClass("GemCardSpotWaiting", waiting);
        spot.SetHasClass("GemCardSkelStill", how === "failed");
        if (how === "arrived") spot.AddClass("GemCardArrive");
        return box;
    }
    function cardDlnsPill(parent, titles) {
        const box = $.CreatePanel("Panel", parent, "");
        box.AddClass("GemDlns");
        box.AddClass("GemShown");
        const pill = $.CreatePanel("Panel", box, "");
        pill.AddClass("GemDlnsPill");
        const word = $.CreatePanel("Label", pill, "");
        word.AddClass("GemDlnsWord");
        word.text = BuildGemI18n.t("card.pill.dlns");
        const wins = $.CreatePanel("Label", pill, "");
        wins.AddClass("GemDlnsWins");
        setWins(wins, BuildGemI18n.t("card.pill.wins", { titles: String(titles) }));
    }
    function cardPillStat(stats, caption) {
        const cell = cardStat(stats, "", caption, "");
        const label = child(cell, "GemCardValue");
        label.style.width = "0px";
        cell.AddClass("GemCardPillStat");
        return child(cell, "GemCardValueLine");
    }
    function cardKeyText(key, text, heroId, icon) {
        if (icon) {
            const slot = $.CreatePanel("Panel", key, "");
            slot.AddClass("GemCardKeyIconSlot");
            const picture = $.CreatePanel("Panel", slot, "");
            picture.AddClass("GemCardKeyIcon");
            picture.AddClass("GemCardKeyIcon" + icon);
        }
        if (heroId > 0) {
            try {
                const head = $.CreatePanel("CitadelHeroImage", key, "", { heroimagestyle: "small", heroid: heroId });
                head.AddClass("GemCardKeyHead");
            } catch (e) {}
        }
        const label = $.CreatePanel("Label", key, "");
        label.AddClass("GemCardKeyText");
        label.text = text;
    }
    function fillCard(t, id, build, arriving, rankArriving) {
        let heroName;
        let play;
        let all;
        let recentOnHero;
        let noAll;
        const a = author(id);
        const key = playerKey(id);
        const kept = playerAnswers[key] || null;
        const state = cardState(key);
        const p = state === "ready" ? kept : null;
        const how = p ? (arriving ? "arrived" : "") : state;
        const partHow = kept ? (arriving ? "arrived" : "") : state;
        t.SetHasClass("GemCardIsLoading", state === "loading");
        const avatar = byClass(t, "GemCardAvatar");
        const valve = id === VALVE_ID;
        if (avatar.GetAttributeString("gem_id", "") !== id) {
            const fresh = $.CreatePanel(valve ? "Panel" : "CitadelAvatarImage", avatar.GetParent(), "");
            fresh.AddClass("GemCardAvatar");
            fresh.SetHasClass("GemCardAvatarValve", valve);
            avatar.GetParent().MoveChildBefore(fresh, avatar);
            avatar.RemoveClass("GemCardAvatar");
            avatar.DeleteAsync(0);
            if (!valve) showAvatar(fresh, id);
            fresh.SetAttributeString("gem_id", id);
        }
        const frozenText = seasonWords(DATA.frozenSeason, "card.season.frozen") || DATA.frozen || "";
        const frozenStrip = child(t, "GemCardFrozen");
        if (valid(frozenStrip)) {
            child(t, "GemCardFrozenText").text = frozenText;
            show(frozenStrip, !!frozenText && onBoard(a));
        }
        const steam = gameNameBeside(a, id);
        const sub = child(t, "GemCardSub");
        const cardName = knownName(a, id);
        t.gemPair = { label: child(t, "GemCardName"), tail: sub, cls: "GemCardAka", cut: true, unknown: !cardName };
        setPair(
            t.gemPair,
            cardName || BuildGemI18n.t("card.head.unknownPlayer"),
            steam ? BuildGemI18n.t("card.head.aka", { steamName: steam }) : ""
        );
        sub.style.maxWidth = "2000px";
        show(sub, !!steam);
        const team = kept && kept.team && kept.team[0] ? kept.team : null;
        const logo = child(t, "GemCardTeamLogo");
        show(child(t, "GemCardTeam"), !!team);
        show(child(t, "GemCardTeamRule"), !!team);
        child(t, "GemCardTeamName").text = team ? team[0] : "";
        show(logo, !!team);
        const current = team && logoOk(team[1], pageHost) ? cardLogo(t, team[1]) : null;
        for (let li = 0; li < logo.GetChildCount(); li++) logo.GetChild(li).style.opacity = logo.GetChild(li) === current ? "1" : "0";
        const listed = badgeOf(a, id);
        const known = knownBadge(kept);
        const badge = listed >= 0 ? listed : known;
        const rank = cardRank(key);
        pinBadge(id, badge);
        cardBadge(
            t,
            badge,
            badge >= 0
                ? listed < 0 && (arriving || rankArriving)
                    ? "arrived"
                    : ""
                : state !== "ready"
                  ? state
                  : rank === "failed"
                    ? "lost"
                    : "loading"
        );
        const rows = child(t, "GemCardRows");
        let r;
        rows.RemoveAndDeleteChildren();

        const runs = hero ? mostRun(id) : null;
        let idle = "";
        if (hero && !runs) {
            const idlePlay = heroPlay(id, build);
            if (idlePlay.known && !(idlePlay.g > 0)) idle = hero.cls ? shownHeroName(hero.cls) : hero.name || "";
        }
        cardRunsHead(child(t, "GemCardRuns"), runs, build, idle, id);

        const place = placeFact(build && String(build.a) === id ? build : listedBuildBy(id));
        const listPoints = place && place.length > 4 ? place[4] : 0;
        const listWorld = place && place[3] > 0 ? place[3] : 0;
        const points = kept && kept.pts > 0 ? kept.pts : listPoints;
        const inPool = onBoard(a) || points > 0;
        r = cardRow(rows);
        cardKeyText(r.key, BuildGemI18n.t("card.row.ranked"), 0, "Ranked");
        if (boardText(a) || inPool) {
            if (boardText(a)) cardBoardPill(cardPillStat(r.stats, BuildGemI18n.t("card.ranked.regionRank")), a);
            if (inPool) {
                const world = kept && kept.world > 0 ? kept.world : listWorld;
                if (world > 0 || !kept)
                    cardWorldPill(
                        cardPillStat(r.stats, BuildGemI18n.t("card.ranked.globalRank")),
                        world > 0 ? placeText(world) : "",
                        world > 0 ? (listWorld > 0 ? "" : partHow) : state
                    );
            }
        }
        const shownPoints =
            points > 0
                ? BuildGemI18n.number(points)
                : badge === 0
                  ? BuildGemI18n.t("card.ranked.unranked")
                  : kept && kept.rp > 0
                    ? BuildGemI18n.number(kept.rp)
                    : badge > 0 && badgeFloor(badge) >= 0
                      ? "~" + BuildGemI18n.number(badgeFloor(badge))
                      : "-";
        cardStat(
            r.stats,
            shownPoints,
            BuildGemI18n.t("card.ranked.mmr"),
            points > 0 ? (listPoints > 0 ? "" : partHow) : badge === 0 ? "" : partHow,
            "mmr"
        );
        cardStat(
            r.stats,
            p ? since(p.last) || BuildGemI18n.t(p.total > 0 ? "card.ranked.unknown" : "card.ranked.never") : "",
            BuildGemI18n.t("card.ranked.lastPlayed"),
            how,
            "ago"
        );
        const lastShown = true;

        const d = dlnsOf(a);
        if (d) {
            r = cardRow(rows);
            cardKeyText(r.key, BuildGemI18n.t("card.row.dlns"), 0, "Dlns");
            const staff = staffWord(a, id);
            const role = staff === "COACH" ? "coach" : staff === "ANALYST" ? "analyst" : "player";
            cardDlnsPill(cardPillStat(r.stats, BuildGemI18n.t("card.dlns.titlesWon", { titles: d.titles || 0 })), d.titles || 0);
            cardStat(r.stats, String(d.editions), BuildGemI18n.t("card.dlns.editions", { role, editions: d.editions }), "");
            const lastAt = kept && kept.dl && kept.dl[0] === d.last ? kept.dl[1] : 0;
            const timed = BuildGemI18n.t("card.dlns.lastAt", { role, edition: String(d.last) });
            if (lastAt) cardStat(r.stats, since(lastAt, true), timed, arriving ? "arrived" : "", "ago");
            else if (!kept && state === "loading") cardStat(r.stats, "", timed, "loading", "ago");
            else cardStat(r.stats, placeText(d.last), BuildGemI18n.t("card.dlns.last", { role }), "");
            if (d.titles > 0) {
                const title = kept && kept.dt ? kept.dt : null;
                if (title)
                    cardStat(
                        r.stats,
                        title[1] ? since(title[1], true) : placeText(title[0]),
                        title[1]
                            ? BuildGemI18n.t("card.dlns.lastWonAt", { edition: String(title[0]) })
                            : BuildGemI18n.t("card.dlns.lastWon"),
                        arriving ? "arrived" : "",
                        "ago"
                    );
                else cardStat(r.stats, kept ? "-" : "", BuildGemI18n.t("card.dlns.lastWon"), kept ? "" : state, "ago");
            }
        }
        cardAccountsRow(rows, kept, build);

        const priv = privateRows(p, id);
        if (hero) {
            ((heroName = hero.cls ? shownHeroName(hero.cls) : hero.name || ""),
                (play = heroPlay(id, build)),
                (all = p && p.hero ? p.hero : null));
            recentOnHero = play.known ? play.g : all && all.length > 2 ? all[2] : -1;
            if (priv === "both") recentOnHero = -1;
            noAll = heroAllUnknown(p, priv);
            if (all && !noAll && recentOnHero > all[0]) all = [recentOnHero].concat(all.slice(1));
            if (all && !noAll && !(all[0] > 0) && !(recentOnHero > 0) && !(play.night > 0) && !runs) heroName = "";
        }
        if (hero && heroName) {
            r = cardRow(rows);
            cardKeyText(r.key, heroName, hero.id);
            cardStat(
                r.stats,
                recentOnHero >= 0 ? String(recentOnHero) : "-",
                BuildGemI18n.t("card.hero.recent", { days: DATA.poolDays }),
                play.known ? "" : recentOnHero >= 0 || p ? how : state,
                "count"
            );
            if (play.night > 0)
                cardStat(r.stats, String(play.night), BuildGemI18n.t("card.hero.dlnsRecent", { days: NIGHT_HERO_DAYS }), "");
            cardStat(r.stats, all && !noAll ? String(all[0]) : "-", BuildGemI18n.t("card.hero.allTime"), how, "matches");
            cardStat(r.stats, all ? since(all[1]) || "-" : "-", BuildGemI18n.t("card.ranked.lastPlayed"), how, "ago");
        }

        const recentKnown = p && p.rc >= 0 && p.rtop;
        const recentAll = recentKnown ? Math.max(p.rc, recentOnHero > 0 ? recentOnHero : 0) : 0;
        if (state === "failed") {
            cardFailed(rows);
        } else {
            r = cardRow(rows);
            cardKeyText(r.key, BuildGemI18n.t("card.row.days", { days: p && p.rd ? p.rd : DATA.poolDays }), 0, "Days");
            if (priv === "both") cardNote(r.stats, BuildGemI18n.t("card.stat.private"));
            else {
                cardStat(r.stats, recentKnown ? String(recentAll) : "-", BuildGemI18n.t("card.stat.matches"), how, "matches");
                if (!lastShown) cardStat(r.stats, p ? since(p.last) || "-" : "", BuildGemI18n.t("card.ranked.lastPlayed"), how, "ago");
                if (recentKnown)
                    cardHeroes(r.stats, p.rtop.slice(0, lastShown ? CARD_HEROES : 6), lastShown ? CARD_HEROES_LINE : 3, arriving);
                else if (!p) cardHeroesSkel(r.stats, lastShown ? CARD_HEROES_LINE : 3, 1, state === "failed");
            }
            r = cardRow(rows);
            cardKeyText(r.key, BuildGemI18n.t("card.row.allTime"), 0, "All");
            if (priv) cardNote(r.stats, BuildGemI18n.t("card.stat.private"));
            else {
                cardStat(
                    r.stats,
                    p ? String(Math.max(p.total || 0, recentAll, all ? all[0] : 0)) : "",
                    BuildGemI18n.t("card.stat.matches"),
                    how,
                    "matches"
                );
                if (p && p.top && p.top.length) cardHeroes(r.stats, p.top.slice(0, CARD_HEROES), CARD_HEROES_LINE, arriving);
                else if (!p) cardHeroesSkel(r.stats, CARD_HEROES_LINE, 2, state === "failed");
            }
        }
        for (let ri = 0; ri < rows.GetChildCount(); ri++) {
            const stats = child(rows.GetChild(ri), "GemCardStats");
            const n = stats ? stats.GetChildCount() : 0;
            if (n) stats.GetChild(n - 1).AddClass("GemCardLast");
        }
    }
    function cardHeroes(stats, top, perLine, arriving) {
        if (!top.length) return;
        const line = cardHeroLine(stats, perLine || CARD_HEROES_LINE, Math.ceil(top.length / (perLine || CARD_HEROES_LINE)));
        top.forEach(h => {
            const holder = $.CreatePanel("Panel", line, "");
            holder.AddClass("GemCardHeroCount");
            if (arriving) holder.AddClass("GemCardArrive");
            try {
                $.CreatePanel("CitadelHeroImage", holder, "", { heroimagestyle: "small", heroid: h[0] });
            } catch (e) {}
            const n = $.CreatePanel("Label", holder, "");
            n.text = String(h[1]);
        });
    }
    function cardHeroLine(stats, perLine, lines) {
        const mains = cardStat(stats, "", "", "");
        mains.AddClass("GemCardWide");
        mains.AddClass("GemCardHeroes");
        const line = child(mains, "GemCardValueLine");
        child(mains, "GemCardValue").DeleteAsync(0);
        line.style.height = lines * CARD_HERO_LINE_PX + "px";
        line.style.width = perLine * 58 + "px";
        return line;
    }
    function cardHeroesSkel(stats, perLine, lines, still) {
        const line = cardHeroLine(stats, perLine, lines);
        for (let i = 0; i < perLine * lines; i++) {
            const holder = $.CreatePanel("Panel", line, "");
            holder.AddClass("GemCardHeroCount");
            skel(holder, 0, still, "GemCardSkelHead");
            skel(holder, 0, still, "GemCardSkelCount");
        }
    }
    function cardFailed(rows) {
        const row = $.CreatePanel("Panel", rows, "");
        row.AddClass("GemCardRow");
        row.AddClass("GemCardFailRow");
        $.CreatePanel("Label", row, "").AddClass("GemCardFailText");
        cardCountdown(card);
    }
    function cardCountdown(t) {
        if (!valid(t)) return;
        const label = byClass(t, "GemCardFailText");
        const what = byClass(t, "GemCardRankFailWhat");
        const when = byClass(t, "GemCardRankFailWhen");
        if (label)
            label.text = relayUrl
                ? BuildGemI18n.t("card.failed.player", { seconds: secondsLeft(look) })
                : BuildGemI18n.t("card.failed.playerNoPage");
        const rankLines = BuildGemI18n.t("card.failed.rank", { seconds: secondsLeft(rankLook) }).split("\n");
        if (what) what.text = rankLines[0];
        if (when) when.text = rankLines.slice(1).join(" ");
    }
    function secondsLeft(w) {
        return Math.max(1, Math.ceil((w.until - Date.now()) / 1000));
    }
    function cardBadge(t, badge, how) {
        const rank = child(t, "GemCardRank");
        const image = child(t, "GemCardBadge");
        const name = child(t, "GemCardRankName");
        const waiting = how === "loading" || how === "failed";
        const lost = how === "lost";
        show(rank, true);
        if (waiting && !byClass(rank, "GemCardBadgeSkel")) {
            skel(rank, 0, false, "GemCardBadgeSkel");
            skel(rank, 0, false, "GemCardRankSkel");
        }
        rank.FindChildrenWithClassTraverse("GemCardSkel").forEach(s => {
            s.SetHasClass("GemCardSkelGone", !waiting);
            s.SetHasClass("GemCardSkelStill", how === "failed");
        });
        let fail = byClass(rank, "GemCardRankFail");
        if (lost && !fail) {
            fail = $.CreatePanel("Panel", rank, "");
            fail.AddClass("GemCardRankFail");
            $.CreatePanel("Label", fail, "").AddClass("GemCardRankFailWhat");
            $.CreatePanel("Label", fail, "").AddClass("GemCardRankFailWhen");
        }
        if (fail) show(fail, lost);
        rank.SetHasClass("GemCardRankLost", lost);
        image.style.opacity = waiting || lost ? "0" : "1";
        name.style.opacity = waiting || lost ? "0" : "1";
        if (lost) cardCountdown(t);
        if (waiting || lost) return;
        if (image.GetAttributeInt("gem_badge", -1) !== badge) {
            image.SetImage(badgeImage(badge));
            image.SetAttributeInt("gem_badge", badge);
        }
        name.text = badge > 0 ? rankName(badge) : DATA.ranks[0] || BuildGemI18n.t("card.rank.none");
        [image, name].forEach(p => {
            p.RemoveClass("GemCardArrive");
            if (how === "arrived")
                life.schedule(0, () => {
                    if (valid(p)) p.AddClass("GemCardArrive");
                });
        });
    }
    const CARD_GLIDE_S = 0.18;
    function holdHeight(t, screenPx) {
        const sc = (valid(popup) && popup.actualuiscale_y) || 1;
        t.style.transitionDuration = "0s";
        if (screenPx > 0) t.style.height = screenPx / sc + "px";
    }
    function glideCard(t, seq) {
        life.schedule(0, () => {
            if (!alive || !valid(t) || seq !== cardSeq) return;
            const sc = (valid(popup) && popup.actualuiscale_y) || 1;
            const want = cardWants(t);
            if (!(want > 0) || Math.abs(want - t.actuallayoutheight) < 1) {
                t.style.height = "fit-children";
                return;
            }
            t.style.transitionProperty = "height";
            t.style.transitionTimingFunction = "ease-out";
            t.style.transitionDuration = CARD_GLIDE_S + "s";
            t.style.height = want / sc + "px";
            life.schedule(CARD_GLIDE_S + 0.04, () => {
                if (!alive || !valid(t) || seq !== cardSeq) return;
                t.style.transitionDuration = "0s";
                t.style.height = "fit-children";
            });
        });
    }
    const CARD_PAD_Y = 10 + 8 + 6;
    function cardWants(t) {
        const head = byClass(t, "GemCardHead");
        const rows = child(t, "GemCardRows");
        const sc = (valid(popup) && popup.actualuiscale_y) || 1;
        if (!head || !rows) return 0;
        return CARD_PAD_Y * sc + head.desiredlayoutheight + rows.desiredlayoutheight;
    }
    function cardRunsHead(box, runs, build, idle, id) {
        box.RemoveAndDeleteChildren();
        const mains = hero && hero.mains ? hero.mains : {};
        if (!runs && mains[String(id)]) runs = { account: id, main: false, games: 0, build: { id: -1 } };
        show(box, !!runs || !!idle);
        if (!runs) {
            if (!idle) return;
            const quiet = $.CreatePanel("Label", box, "");
            quiet.AddClass("GemCardRunsNote");
            quiet.AddClass("GemCardRunsIdle");
            quiet.text = BuildGemI18n.t("card.runs.idle", { hero: idle, days: DATA.poolDays });
            return;
        }
        const mine = build && runs.build.id === build.id;
        const usual = !runs.main && hero && hero.mains ? hero.mains[String(runs.account)] : null;
        const kind = usual || runs.main ? "usual" : "some";
        const count = usual ? usual[2] : runs.games;
        if (usual) usualName(box, usual);
        else if (mine) runsLine(box, BuildGemI18n.t("card.runs.thisBuild", { kind }));
        else runsNamed(box, kind, runs.build.n, runs.build.id);
        if (!(count > 0)) return;
        const note = $.CreatePanel("Label", box, "");
        note.AddClass("GemCardRunsNote");
        note.text = BuildGemI18n.t("card.runs.matches", { count, days: DATA.usageDays });
    }
    function runsLine(box, words) {
        const line = $.CreatePanel("Panel", box, "");
        line.AddClass("GemCardRunsLine");
        if (words) runsWords(line, words);
        return line;
    }
    function runsNamed(box, kind, name, id) {
        const parts = BuildGemI18n.parts("card.runs.build", { kind });
        let lead = "";
        let after = "";
        let seen = false;
        parts.forEach(p => {
            if (typeof p !== "string") seen = true;
            else if (seen) after += p;
            else lead += p;
        });
        const line = runsLine(box, lead.replace(/\s+$/, ""));
        runsName(line, name, id);
        if (after) runsWords(line, after);
        return line;
    }
    function runsWords(line, words) {
        const last = line.GetChildCount() ? line.GetChild(line.GetChildCount() - 1) : null;
        const pair = last ? last.gemPair || last.gemPairOf : null;
        if (pair) {
            pair.trail = (pair.trail || "") + words;
            setPair(pair, pair.main, pair.tailText, pair.split);
            return;
        }
        if (last && last.gemWords !== undefined) {
            last.gemWords += words;
            last.text = last.gemWords;
            return;
        }
        const label = $.CreatePanel("Label", line, "");
        label.AddClass("GemCardRunsWords");
        label.gemWords = words;
        label.text = words;
    }
    function runsName(line, name, id, first) {
        const last = line.GetChildCount() ? line.GetChild(line.GetChildCount() - 1) : null;
        let lead = "";
        if (last && last.gemWords !== undefined) {
            lead = htmlText(last.gemWords) + " ";
            last.visible = false;
            last.DeleteAsync(0);
        }
        const label = $.CreatePanel("Label", line, "", { html: "true" });
        label.AddClass("GemCardRunsName");
        label.AddClass("GemCardRunsJoined");
        label.gemPair = {
            label,
            tail: null,
            cls: "GemRunsId",
            lead,
            mainCls: "GemRunsBuild",
            meterCls: ["GemCardRunsName", "GemCardRunsJoined"]
        };
        if (!(id > 0)) {
            label.gemPair.tail = { text: "", SetHasClass: function () {} };
            setPair(label.gemPair, name, "");
            return;
        }
        const shownId = $.CreatePanel("Label", line, "");
        shownId.AddClass("GemBuildId");
        shownId.AddClass("GemCardRunsId");
        label.gemPair.tail = shownId;
        shownId.gemPairOf = label.gemPair;
        setPair(label.gemPair, name, String(id));
    }
    function usualName(box, usual) {
        const valve = hero && hero.valve ? hero.valve[String(usual[0])] : "";
        if (valve) return runsNamed(box, "usual", valve, 0);
        if (usual[1]) return runsNamed(box, "usual", censored(usual[1]), usual[0]);
        return runsLine(box, BuildGemI18n.t("card.runs.privateBuild"));
    }
    const PUBLISHED_FROM = 10000;
    const VALVE_TRIES = 30;
    function askValve(tries) {
        if (!hero || !hero.valve) return;
        const ask = [];
        Object.keys(hero.mains || {}).forEach(k => {
            const id = Number(hero.mains[k] && hero.mains[k][0]);
            if (id > 0 && id < PUBLISHED_FROM && !(id in hero.valve) && ask.indexOf(id) < 0) ask.push(id);
        });
        if (!ask.length) return;
        const got = workerCall("valve", { ids: ask }) || {};
        let answered = 0;
        ask.forEach(id => {
            if (typeof got[id] === "string") {
                hero.valve[id] = got[id];
                answered++;
            }
        });
        if (answered < ask.length && tries < VALVE_TRIES)
            life.schedule(0.1, () => {
                if (alive) askValve(tries + 1);
            });
    }
    function logoOk(url, pageHost) {
        if (typeof url !== "string" || url.length > 300 || url.indexOf("..") >= 0) return false;
        if (/^https:\/\/images\.steamusercontent\.com\/ugc\/[0-9]+\/[0-9A-Fa-f]+\/$/.test(url)) return true;
        const m =
            /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(:[0-9]{1,5})?\/(?:[A-Za-z0-9_-]+\/)*teams\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:webp|png)$/.exec(
                url
            );
        return !!m && (m[1] + (m[2] || "") === pageHost || /(^|\.)blackmore\.academy$/.test(m[1]));
    }
    function itemArtOk(path) {
        return typeof path === "string" && path.length <= 120 && /^items\/[a-z_]+\/[A-Za-z0-9_]+$/.test(path);
    }
    function cardLogo(t, url) {
        const slot = child(t, "GemCardTeamLogo");
        for (let i = 0; i < slot.GetChildCount(); i++)
            if (slot.GetChild(i).GetAttributeString("gem_src", "") === url) return slot.GetChild(i);
        const img = $.CreatePanel("Image", slot, "", { src: url, scaling: "stretch-to-fit-preserve-aspect" });
        img.AddClass("GemCardTeamLogoImage");
        img.SetAttributeString("gem_src", url);
        img.style.opacity = "0";
        return img;
    }
    function fitCardHead(t, scale, tries) {
        if (!tries) {
            life.schedule(0, () => {
                if (alive && valid(t)) fitCardHead(t, scale, 1);
            });
            return;
        }
        let done = true;
        const nameLine = child(t, "GemCardNameLine");
        const sub = child(t, "GemCardSub");
        if (t.gemPair && !t.gemPair.split) {
            if (!fitPair(nameLine, t.gemPair, scale)) done = false;
        } else if (sub && sub.BHasClass("GemShown") && !fitByline(nameLine, sub, scale)) done = false;
        const lines = child(t, "GemCardRuns");
        for (let i = 0, end = lines ? lines.GetChildCount() : 0; i < end; i++) {
            const l = lines.GetChild(i);
            const name = byClass(l, "GemCardRunsName");
            if (name && !(name.gemPair ? fitPair(l, name.gemPair, scale) : fitByline(l, name, scale))) done = false;
        }
        ["GemCardAccountRegion", "GemCardAccountWorld", "GemCardAccountMmr"].forEach(kind => {
            const parts = t.FindChildrenWithClassTraverse(kind);
            let widest = 0;
            parts.forEach(b => {
                const held = b.GetChildCount() ? b.GetChild(0) : null;
                widest = Math.max(widest, held ? held.actuallayoutwidth : 0);
            });
            if (parts.length && !(widest > 0)) done = false;
            else
                parts.forEach(b => {
                    if (screenWidth(b, Math.ceil(widest), scale)) done = false;
                });
        });
        if (!fitAccountColumns(t, scale)) done = false;
        if (!done && tries < 7)
            life.schedule(0, () => {
                if (alive && valid(t)) fitCardHead(t, scale, tries + 1);
            });
    }

    function fitAccountColumns(t, scale) {
        const box = byClass(t, "GemCardAccounts");
        if (!box) return true;
        const own = box.GetParent();
        const all = t.FindChildrenWithClassTraverse("GemCardStats");
        let cols = null;
        for (let i = 0; i < all.length && !cols; i++) {
            if (all[i] === own) continue;
            const cells = [];
            for (let c = 0; c < all[i].GetChildCount(); c++)
                if (all[i].GetChild(c).BHasClass("GemCardStat")) cells.push(all[i].GetChild(c));
            if (
                cells.length < 4 ||
                cells[0].BHasClass("GemCardWide") ||
                cells[1].BHasClass("GemCardWide") ||
                cells[2].BHasClass("GemCardWide")
            )
                continue;
            cols = [all[i].actualxoffset, all[i].actualxoffset + cells[3].actualxoffset];
        }
        if (!cols) return true;
        const at = own.actualxoffset + box.actualxoffset;
        if (!(at > 0 && cols[0] > at && cols[1] > cols[0])) return false;
        let still = true;
        box.FindChildrenWithClassTraverse("GemCardAccountSlot").forEach(p => {
            if (screenWidth(p, cols[0] - at, scale)) still = false;
        });
        box.FindChildrenWithClassTraverse("GemCardAccountHead").forEach(p => {
            if (screenWidth(p, cols[1] - cols[0], scale)) still = false;
        });
        return still;
    }
    function screenWidth(p, px, scale) {
        const w = ((Math.round(px) - 0.001) / scale).toFixed(4) + "px";
        if (p.gemWidth === w) return false;
        p.gemWidth = w;
        p.style.width = w;
        return true;
    }

    function heroSegment(box, id, games, heroId) {
        box.SetHasClass("GemHeroOn", games > 0);
        if (!(games > 0)) return;
        const hid = heroId || hero.id;
        child(box, id).text = "×" + games;
        const over = byClass(box, "GemHeadOver");
        let head = over ? byClass(over, "GemHeroHead") : null;
        if (head && head.GetAttributeInt("gemhero", 0) !== hid) {
            head.DeleteAsync(0);
            head = null;
        }
        if (over && !head) {
            try {
                head = $.CreatePanel("CitadelHeroImage", over, "", { heroimagestyle: "small", heroid: hid });
                head.AddClass("GemHeroHead");
                head.SetAttributeInt("gemhero", hid);
            } catch (e) {}
        }
    }

    const LINE_PARTS = {
        GemNameBadgeRoom: ["GemLineBadge", 0],
        GemBoard: ["GemLineBoard", 2],
        GemDlns: ["GemLineDlns", 3],
        GemStaffBox: ["GemLineStaff", 4],
        GemTagBox: ["GemLineTag", 5],
        GemAiBox: ["GemLineAi", 2.5]
    };
    function linePart(line, id, make) {
        const parts = line.gemParts || (line.gemParts = {});
        let p = parts[id];
        if (valid(p)) return p;
        if (!make) return null;
        const spec = LINE_PARTS[id];
        p = $.CreatePanel("Panel", line, id);
        p.BLoadLayoutSnippet(spec[0]);
        if (id === "GemDlns" || id === "GemAiBox") BuildGemI18n.fill(p);
        p.gemAt = spec[1];
        for (let i = 0, n = line.GetChildCount(); i < n; i++) {
            const c = line.GetChild(i);
            if (c !== p && c.gemAt > spec[1]) {
                line.MoveChildBefore(p, c);
                break;
            }
        }
        parts[id] = p;
        return p;
    }
    function fillByline(line, a, id, build, stock, play, stockRanksOn) {
        let authorLabel = line.gemAuthor;
        if (!valid(authorLabel)) {
            line.BLoadLayoutSnippet("GemLine");
            authorLabel = line.gemAuthor = child(line, "GemAuthor");
            authorLabel.gemAt = 1;
        }
        const known = stock ? "" : knownName(a, id);
        setAuthorName(
            authorLabel,
            stock ? stockName(a, id) : known || BuildGemI18n.t(play ? "card.head.unknownPlayer" : "list.author.unknown"),
            !stock && !known
        );
        setBadge(line, a, id, stock ? (stockRanksOn === undefined ? stockRanks() : !!stockRanksOn) : view.mmrRanks);

        const bot = !play && (!!(build && build.ai && String(build.a) === String(id)) || botAccount(id));
        const boardOn = (!stock || onTab(a)) && !bot;
        const board = linePart(line, "GemBoard", boardOn);
        const region = boardOf(a);
        const placed = !!boardText(a);
        if (board) show(board, boardOn);
        line.SetHasClass("GemNoBoard", !boardOn && !bot);
        if (boardOn) {
            REGION_ORDER.concat("None").forEach(r => {
                board.SetHasClass("GemRegion" + r, r === (region || "None"));
            });
            board.SetHasClass("GemBoardUnplaced", !placed);
            child(board, "GemBoardRegion").text = region ? regionShort(region) : BuildGemI18n.t("card.pill.noRegion");
            setPlace(child(board, "GemBoardSpot"), placed ? placeText(a[3]) : "");
        }

        const night = dlnsStrong(a) ? dlnsOf(a) : null;
        const dlns = linePart(line, "GemDlns", !!night);
        if (dlns) show(dlns, !!night);
        line.SetHasClass("GemNoDlns", !night);
        if (night) setWins(child(dlns, "GemDlnsWins"), BuildGemI18n.t("card.pill.wins", { titles: String(night.titles) }));
        const on = play || playOf(build, id);
        if (boardOn) heroSegment(board, "GemBoardGames", headGames(id, on ? on.g : 0));
        if (night) heroSegment(dlns, "GemDlnsGames", nightHeadGames(id, on ? on.night : 0));
        const staff = night ? staffWord(a, id) : "";
        const staffBox = linePart(line, "GemStaffBox", !!staff);
        if (staffBox) {
            child(staffBox, "GemStaffText").text = staff ? BuildGemI18n.t("list.author.staff", { role: staff.toLowerCase() }) : "";
            show(child(staffBox, "GemStaffPill"), !!staff);
        }
        const tagBox = linePart(line, "GemTagBox", !!a[4]);
        if (tagBox) {
            child(tagBox, "GemTagText").text = a[4] || "";
            show(child(tagBox, "GemTagPill"), !!a[4]);
        }
        const aiOn = bot;
        const aiBox = linePart(line, "GemAiBox", aiOn);
        if (aiBox) show(child(aiBox, "GemAiPill"), aiOn);
        line.SetHasClass("GemAiFirst", aiOn);
        if (!play && !stock && Number(id) > 0) {
            line.SetPanelEvent("onmouseover", () => {
                showCard(id, build, line);
            });
            line.SetPanelEvent("onmouseout", leaveCard);
        } else if (!stock) {
            line.ClearPanelEvent("onmouseover");
            line.ClearPanelEvent("onmouseout");
        }
        return authorLabel;
    }

    function renderRow(build, index) {
        let line;
        let authorLabel;
        let upper;
        let lower;
        const row = $.CreatePanel("Panel", listPanel, "");
        row.BLoadLayoutSnippet("GemRow");
        rowWords(row);
        row.SetHasClass("GemAlt", index % 2 === 1);
        const a = author(build.a);

        const share = Math.max(0.06, Math.min(1, (scores[build.id] || scoreOf(build)).total / SCORE_FULL));
        const fill = child(row, "GemMeterFill");
        fill.style.height = Math.round(share * 100) + "%";
        fill.style.backgroundColor = meterColour(share);
        infoTip(child(row, "GemScore"), body => {
            tipScore(body, build);
        });
        const title = { panel: child(row, "GemTitleLine"), author: child(row, "GemName"), done: false };
        title.pair = { label: title.author, tail: child(row, "GemBuildId"), cls: "GemNameId", meterCls: ["GemName"] };
        setPair(title.pair, build.n, String(build.id));
        titleFits[build.id] = title;
        bylines.push(title);
        try {
            showAvatar(child(row, "GemAvatar"), build.a);
        } catch (e) {}
        const authorCell = child(row, "GemAuthorCell");
        const cardHere = function () {
            showCard(build.a, build, authorCell);
        };
        ((line = child(row, "GemByline")), (authorLabel = fillByline(line, a, build.a, build)));
        line.ClearPanelEvent("onmouseover");
        line.ClearPanelEvent("onmouseout");
        const hitboxes = [0, 1].map(() => {
            const hb = $.CreatePanel("Panel", authorCell, "");
            hb.AddClass("GemCardHit");
            hoverTip(hb, cardHere, () => {
                leaveCard();
                if (infoSticky) leaveInfo();
            });
            return hb;
        });
        const sizeHit = function () {
            cardHit(authorCell, hitboxes, [child(row, "GemName"), child(row, "GemBuildId")], child(row, "GemByline"));
        };
        life.schedule(0.05, sizeHit);
        life.schedule(0.5, sizeHit);
        const byline = { panel: line, author: authorLabel, done: false };
        bylines.push(byline);
        authorLines.push({ label: authorLabel, a, id: build.a, build, byline });

        const maxed = maxedOf(build);
        const abilityCell = child(row, "GemAbility");
        if (maxed.length) {
            abilityStep(abilityCell, maxed[0], false).AddClass("GemAbCell");
            infoTip(abilityCell, body => {
                tipAbility(body, build);
            });
        } else {
            const none = $.CreatePanel("Panel", abilityCell, "");
            none.AddClass("GemAbNone");
            infoTip(abilityCell, body => {
                small(body);
                piece(body, "Label", "GemInfoLine GemInfoDate", BuildGemI18n.t(build.ap ? "list.row.noMaxed" : "list.row.noAbilityOrder"));
            });
        }

        const notesCell = child(row, "GemNotes");
        const noteShare = notesShareOf(build);
        notesCell.SetHasClass("GemNotesUnknown", noteShare < 0);
        notesCell.SetHasClass("GemNotesZero", noteShare === 0);
        child(row, "GemNotesShare").text =
            noteShare < 0 ? "" : BuildGemI18n.t("list.row.notesShare", { n: String(Math.round(noteShare * 100)) });
        infoTip(notesCell, body => {
            small(body);
            piece(
                body,
                "Label",
                "GemInfoLine GemInfoDate",
                noteShare < 0
                    ? BuildGemI18n.t("list.row.notesUnknown")
                    : BuildGemI18n.t("list.row.notes", { n: String(build.nt[0]), total: build.nt[1] })
            );
        });

        child(row, "GemUpdated").text = ago(build.u);
        const ch = changesOf(build);
        const stats = byClass(row, "GemStats");
        const state = child(row, "GemState");
        hoverTip(
            stats,
            () => {
                showInfo(
                    stats,
                    body => {
                        tipUpdated(body, build);
                    },
                    !!(ch.notes || ch.gone)
                );
            },
            () => {
                leaveInfo();
            }
        );
        child(row, "GemPatch").text = ch.notes ? String(ch.notes) : "";
        child(row, "GemGone").text = ch.gone ? String(ch.gone) : "";
        const clear = !ch.notes && !ch.gone && patchKnown(build);
        state.SetHasClass("GemHasPatch", ch.notes > 0);
        state.SetHasClass("GemHasGone", ch.gone > 0);
        state.SetHasClass("GemStateClear", clear);
        show(state, ch.notes > 0 || ch.gone > 0 || clear);

        const runBy = usersOf(build);
        const users = child(row, "GemUsers");
        if (runBy.length > 0) {
            [users, child(row, "GemUsersCover")].forEach(panel => {
                hoverTip(
                    panel,
                    () => {
                        showRunBy(build, users);
                    },
                    () => {
                        leaveRunBy();
                        if (infoSticky) leaveInfo();
                    },
                    RUNBY_OPEN_S
                );
            });
            const avatars = child(row, "GemUserAvatars");
            let circles = Math.min(runBy.length, 2 * USERS_LINE - 1);
            if (circles > USERS_LINE && circles % 2 === 0) circles--;
            const shown = runBy.length > circles ? circles - 1 : circles;
            ((upper = circles > USERS_LINE ? (circles + 1) / 2 : circles), (lower = circles - upper), (line = null));
            const cut = function (i) {
                if (i >= upper) return "GemCut_" + (i - upper < lower - 1 ? 1 : 0) + "00";
                return "GemCut_" + (i < upper - 1 ? 1 : 0) + (i >= 1 && i - 1 < lower ? 1 : 0) + (i < lower ? 1 : 0);
            };
            const place = function (panel, i) {
                if (panel.paneltype === "CitadelAvatarImage") panel.AddClass(cut(i));
                const at = i < upper ? i : i - upper;
                if (!at) {
                    line = $.CreatePanel("Panel", avatars, "");
                    line.AddClass("GemUserLine");
                    line.SetHasClass("GemUserLineLower", i > 0);
                    line.style.zIndex = String(i > 0 ? 2 : 1);
                }
                panel.SetParent(line);
                panel.style.zIndex = String(at + 1);
                panel.SetHasClass("GemUserLapped", at > 0);
            };
            runBy.slice(0, shown).forEach((u, i) => {
                try {
                    const avatar = $.CreatePanel("CitadelAvatarImage", avatars, "");
                    showAvatar(avatar, u[0]);
                    avatar.SetHasClass("GemUserTried", runsOtherMore(build, u));
                    place(avatar, i);
                } catch (e) {}
            });
            if (runBy.length > shown) {
                const more = $.CreatePanel("Panel", avatars, "");
                more.AddClass("GemUsersMore");
                const count = $.CreatePanel("Label", more, "");
                count.text = "+" + (runBy.length - shown);
                more.SetHasClass("GemUsersMoreLong", count.text.length > 2);
                place(more, shown);
            }
            runBy.slice(0, TIP_ROWS).forEach(u => {
                gameName(faceOf(u[0]));
            });
        }

        row.SetPanelEvent("onactivate", () => {
            select(build);
        });
        row.SetPanelEvent("ondblclick", () => {
            select(build, true);
        });
        child(row, "GemUse").SetPanelEvent("ondblclick", () => {});
        child(row, "GemStar").SetPanelEvent("ondblclick", () => {});
        row.SetPanelEvent("onmouseover", () => {
            hoverRow(build);
            sizeHit();
        });
        row.SetPanelEvent("onmouseout", () => {
            if (hovered === build.id) hovered = 0;
        });
        child(row, "GemUse").SetPanelEvent("onactivate", () => {
            select(build, true);
        });
        child(row, "GemStar").SetPanelEvent("onactivate", () => {
            toggleFavourite(build);
        });
        infoTip(child(row, "GemStar"), body => {
            small(body);
            piece(body, "Label", "GemInfoLine GemInfoDate", BuildGemI18n.t("list.row.starTip"));
        });
        hand(child(row, "GemUse"));
        hand(child(row, "GemStar"));
        rowPanels[build.id] = row;
        decorateRow(build);
    }

    function decorateRow(build) {
        const row = rowPanels[build.id];
        if (!valid(row)) return;
        row.SetHasClass("GemSelected", build.id === selectedId);
        row.SetHasClass("GemLoading", build.id === loadingId);
        row.SetHasClass("GemFavourite", isFavourite(build.id));
        row.SetHasClass("GemIsActive", build.id === activeId);
        const name = stock[build.id] && stock[build.id].name ? stock[build.id].name : build.n;
        const title = titleFits[build.id];
        if (title && title.pair && title.pair.main !== name) {
            setPair(title.pair, name, String(build.id));
            title.done = false;
            life.schedule(0.0, () => {
                if (alive) fitBylines();
            });
        }
    }
    function rowWords(row) {
        try {
            const use = row.FindChildTraverse("GemUse");
            for (let k = 0, end = use ? use.GetChildCount() : 0; k < end; k++)
                if (use.GetChild(k).paneltype === "Label") use.GetChild(k).text = BuildGemI18n.t("list.row.use");
            const words = row.FindChildrenWithClassTraverse("GemDlnsWord");
            for (let w = 0; w < words.length; w++) words[w].text = BuildGemI18n.t("format.dlns");
            const tick = row.FindChildrenWithClassTraverse("GemStateTick");
            for (let o = 0; o < tick.length; o++) if (tick[o].GetChildCount()) tick[o].GetChild(0).text = BuildGemI18n.t("list.updated.ok");
        } catch (e) {}
    }
    function decorateAll() {
        if (hero) hero.builds.forEach(decorateRow);
    }

    function htmlText(s) {
        return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    const BLANK_RE = (function () {
        try {
            return new RegExp(
                "^[\\s\\p{Cf}\\p{Cc}\\p{Mn}\\p{Me}\\p{Zs}\\u115F\\u1160\\u3164\\uFFA0\\u2800\\u034F\\u17B4\\u17B5\\u180E\\uFE00-\\uFE0F]+$",
                "u"
            );
        } catch (e) {
            return /^(?:[\s\u0000-\u001F\u007F-\u009F\u00ad\u0300-\u036f\u0483-\u0489\u0e31\u0e34-\u0e3a\u0e47-\u0e4e\u115f\u1160\u17b4-\u17bd\u17c6\u17c9-\u17d3\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0]|\uDB40[\uDC00-\uDC7F])+$/;
        }
    })();
    const RTL_RE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
    function blankName(s) {
        return BLANK_RE.test(String(s || ""));
    }
    function blankHtml() {
        return '<span class="GemBlankName">' + htmlText(BuildGemI18n.t("list.author.blankName")) + "</span>";
    }
    function unknownHtml(words) {
        return '<span class="GemUnknownName">' + htmlText(words) + "</span>";
    }
    function setPair(pair, main, tail, split) {
        pair.main = main;
        pair.tailText = tail;
        pair.split = !!split || !tail;
        const words = blankName(main) ? blankHtml() : pair.unknown ? unknownHtml(main) : htmlText(main);
        const name = pair.mainCls ? '<span class="' + pair.mainCls + '">' + words + "</span>" : words;
        pair.html =
            (pair.lead || "") +
            (!tail
                ? name + htmlText(pair.trail || "")
                : pair.split
                  ? name
                  : name + ' <span class="' + pair.cls + '">' + htmlText(tail) + "</span>" + htmlText(pair.trail || ""));
        pair.label.text = pair.html;
        pair.tail.text = (tail || "") + (pair.trail || "");
        pair.tail.SetHasClass("GemJoined", !pair.split);
        pair.label.style.maxWidth = "2000px";
    }
    function fitPair(line, pair, scale) {
        if (pair.split) {
            if (pair.tailText && !(pair.tail.actuallayoutwidth > 0)) return line.actuallayoutwidth > 0 ? null : false;
            return fitByline(line, pair.label, scale);
        }
        const room = line.actuallayoutwidth - (Number(pair.label.actualxoffset) || 0);
        const want = pair.label.desiredlayoutwidth;
        if (!(room > 0 && want > 0)) return false;
        if (want <= room) {
            if (!pair.tailText || !pair.meterCls || want < room - PAIR_NEAR * scale) return true;
            const whole = pairWidth(pair);
            if (whole === null) return null;
            if (whole <= room) return true;
        }
        if (pair.cut) {
            pair.label.style.maxWidth = Math.max(30, Math.floor(room / scale)) + "px";
            return true;
        }
        setPair(pair, pair.main, pair.tailText, true);
        return null;
    }
    const PAIR_NEAR = 12;
    function pairWidth(pair) {
        if (pair.meterFor === pair.html) return pair.meterW;
        if (!valid(pair.meter)) {
            const m = life.own($.CreatePanel("Label", popup, "", { html: "true" }));
            pair.meterCls.forEach(c => {
                m.AddClass(c);
            });
            m.hittest = false;
            m.style.opacity = "0";
            m.text = pair.html;
            pair.meter = m;
            pair.meterHtml = pair.html;
            return null;
        }
        if (pair.meterHtml !== pair.html) {
            pair.meter.text = pair.html;
            pair.meterHtml = pair.html;
            return null;
        }
        const w = pair.meter.desiredlayoutwidth;
        if (!(w > 0)) return null;
        pair.meterFor = pair.html;
        pair.meterW = w;
        pair.meter.DeleteAsync(0);
        pair.meter = null;
        return w;
    }
    const MARK_WAITS = 5;
    function fitBylines() {
        const scale = host.actualuiscale_x || 1;
        let again = false;
        for (let i = 0; i < bylines.length; i++) {
            const b = bylines[i];
            if (b.done || !valid(b.panel)) continue;
            if (!b.pair && tallName(b.author, b.panel)) {
                again = true;
                continue;
            }
            const fitted = b.pair ? fitPair(b.panel, b.pair, scale) : fitByline(b.panel, b.author, scale);
            if (fitted) {
                b.done = true;
                b.waits = 0;
            } else if (fitted === null && (b.waits = (b.waits || 0) + 1) <= MARK_WAITS) again = true;
        }
        if (again) soon("names fit", fitBylines);
    }
    function setAuthorName(label, name, unknown) {
        name = String(name || "");
        unknown = !!unknown;
        if (label.gemName === name && !!label.gemUnknown === unknown) return false;
        label.gemName = name;
        label.gemUnknown = unknown;
        label.gemCut = false;
        label.gemBlank = blankName(name);
        label.text = nameHtml(label);
        return true;
    }
    function nameHtml(label) {
        return (
            (label.gemBlank ? blankHtml() : label.gemUnknown ? unknownHtml(label.gemName) : htmlText(label.gemName)) +
            "&#8288;" +
            slotImg("end") +
            "&#8288;" +
            NAME_ANCHOR
        );
    }
    const NAME_ANCHOR = '<font color="#00000000">i</font>';
    const NAME_TALL = 1.4;
    function tallName(label, line) {
        if (!valid(label) || !valid(line) || label.gemName === undefined) return false;
        const n = label.GetChildCount();
        const mark = n ? label.GetChild(n - 1) : null;
        const h = line.actuallayoutheight;
        if (!mark || !(mark.actuallayoutwidth > 0) || !(h > 0) || !(label.actuallayoutheight > h * NAME_TALL)) return false;
        if ((label.gemRelaid = (label.gemRelaid || 0) + 1) > 3) return false;
        label.text = nameHtml(label);
        return true;
    }
    const NAME_MR = -1.3;
    const NAME_GAP = -0.7;
    function nameGap(author, scale) {
        if (author.gemName === undefined) return 0;
        let want = NAME_MR;
        const n = author.GetChildCount();
        const mark = n ? author.GetChild(n - 1) : null;
        if (!author.gemCut) {
            if (!mark || mark.paneltype !== "Image" || !(author.actuallayoutwidth > 0)) return 0;
            if (!(mark.actuallayoutwidth > 0)) return null;
            if (!author.gemBlank && author.gemName && mark.actualxoffset < 0.5 && !RTL_RE.test(author.gemName)) {
                author.gemBlank = true;
                author.text = nameHtml(author);
                return null;
            }
            const past = author.actuallayoutwidth - (mark.actualxoffset + mark.actuallayoutwidth);
            if (!(past >= 0 && past < 12 * scale)) return 0;
            want = Math.round(NAME_GAP * scale - past) / scale;
            if (author.gemStock) gapKept[scale + "|" + author.gemName] = want;
        }
        const was = author.gemMr === undefined ? NAME_MR : author.gemMr;
        if (was === want) return 0;
        author.gemMr = want;
        author.style.marginRight = want + "px";
        return (want - was) * scale;
    }
    const gapKept = {};
    function keptGap(label, scale) {
        let want = gapKept[scale + "|" + label.gemName];
        if (want === undefined) want = NAME_MR;
        if ((label.gemMr === undefined ? NAME_MR : label.gemMr) === want) return;
        label.gemMr = want;
        label.style.marginRight = want + "px";
    }
    function fitByline(line, author, scale) {
        const room = line.actuallayoutwidth;
        let end = 0;
        const n = line.GetChildCount();
        for (let c = 0; c < n; c++) {
            const part = line.GetChild(c);
            if (part.actuallayoutwidth > 0) end = Math.max(end, part.actualxoffset + part.actuallayoutwidth);
        }
        if (!(room > 0 && end > 0)) return false;
        const gap = nameGap(author, scale);
        if (gap === null) return null;
        end += gap;
        if (end > room) {
            author.gemCut = true;
            end += nameGap(author, scale);
            author.style.maxWidth = Math.max(30, Math.floor((author.actuallayoutwidth - (end - room)) / scale)) + "px";
        }
        return true;
    }

    function refreshAuthorNames() {
        authorLines.forEach(l => {
            if (!valid(l.label)) return;
            const known = knownName(author(l.id), l.id);
            if (setAuthorName(l.label, known || BuildGemI18n.t("list.author.unknown"), !known)) {
                l.label.style.maxWidth = "2000px";
                l.byline.done = false;
            }
        });
    }
    function refreshHeads() {
        let changed = false;
        authorLines.forEach(l => {
            if (!valid(l.byline.panel)) return;
            const board = child(l.byline.panel, "GemBoard");
            if (!board) return;
            const count = child(board, "GemBoardGames");
            const on = playOf(l.build, l.id);
            const was = board.BHasClass("GemHeroOn") ? count.text : "";
            const games = headGames(l.id, on ? on.g : 0);
            heroSegment(board, "GemBoardGames", games);
            if ((games > 0 ? count.text : "") !== was) {
                changed = true;
                l.byline.done = false;
            }
        });
        if (changed)
            life.schedule(0.0, () => {
                if (alive) fitBylines();
            });
    }

    const FIRST_ROWS = 14;
    const ROWS_PER_FRAME = 8;
    const ROWS_AHEAD = 10;
    const FIRST_DRAW = FIRST_ROWS + 2 * ROWS_PER_FRAME;
    let rowPitch = 63.6;
    let drawRest = null;
    let restRoom = null;
    let renderSeq = 0;
    let shownBuilds = [];
    function rowsWanted() {
        const v = rowsInView();
        return v ? v.from + v.count + ROWS_AHEAD : FIRST_DRAW;
    }
    function roomFor(left, measure) {
        if (left <= 0) {
            if (valid(restRoom)) restRoom.DeleteAsync(0);
            restRoom = null;
            return;
        }
        if (!valid(restRoom)) {
            restRoom = $.CreatePanel("Panel", listPanel, "");
            restRoom.AddClass("GemRestRoom");
        }
        if (measure) {
            const a = listPanel.GetChild(0);
            const b = listPanel.GetChild(1);
            let pitch = 0;
            try {
                if (valid(a) && valid(b) && a !== restRoom && b !== restRoom)
                    pitch = (b.actualyoffset - a.actualyoffset) / (listPanel.actualuiscale_y || 1);
            } catch (e) {}
            if (pitch > 0) rowPitch = pitch;
        }
        restRoom.style.height = (left * rowPitch).toFixed(1) + "px";
    }
    let listStale = true;
    const KEEP_PLACE = false;
    const FILL_ROWS = 3;
    function listShowsRows() {
        for (const id in rowPanels) return true;
        return false;
    }
    let listVeil = null;
    let listCover = null;
    function coverList() {
        listCover = $.CreatePanel("Panel", listPanel, "");
        listCover.AddClass("GemListCover");
        listCover.hittest = true;
    }
    function sweepBlock() {
        const block = $.CreatePanel("Panel", listPanel, "");
        block.AddClass("GemListLoading");
        const where = $.CreatePanel("Label", block, "");
        where.AddClass("GemLoadingHost");
        where.text = paneHost();
        const track = $.CreatePanel("Panel", block, "");
        track.AddClass("GemLoadingTrack");
        $.CreatePanel("Panel", track, "").AddClass("GemLoadingSweep");
        return block;
    }
    function loadingSweep() {
        if (listPanel.GetChildCount() !== 1) return null;
        const only = listPanel.GetChild(0);
        if (!valid(only) || !only.BHasClass("GemListLoading")) return null;
        for (let i = 0; i < only.GetChildCount(); i++) if (only.GetChild(i).BHasClass("GemLoadingTrack")) return only;
        return null;
    }
    function unveil() {
        listPanel.SetHasClass("GemListFilling", false);
        if (valid(listVeil)) {
            listVeil.visible = false;
            listVeil.DeleteAsync(0);
        }
        if (valid(listCover)) {
            listCover.visible = false;
            listCover.DeleteAsync(0);
        }
        listVeil = null;
        listCover = null;
    }
    const OPENING_MS = 150;
    function drawAgain() {
        listStale = true;
        if (!active) return;
        if (hero && hero.builds.length && Date.now() - STARTED < OPENING_MS)
            soon("opening", () => {
                if (alive && active && listStale && hero && hero.builds.length) render("opening");
            });
        else render(listShowsRows() ? "" : "fill");
    }
    const STEP_SHARE = 0.4;
    const SLOW_FRAME_MS = 25;
    function rowsAStep(sinceMs, rowMs) {
        if (!(rowMs > 0) || !(sinceMs >= SLOW_FRAME_MS)) return FILL_ROWS;
        return Math.max(FILL_ROWS, Math.min(ROWS_PER_FRAME, Math.floor((sinceMs * STEP_SHARE) / rowMs)));
    }
    function render(how) {
        const seq = ++renderSeq;
        let fill = !!how;
        const press = how === "press";
        const unseen = how === "opening";
        const filling = fill;
        listStale = false;
        hideTips();
        drawRest = null;
        restRoom = null;
        const keep = fill ? loadingSweep() : null;
        listPanel.SetHasClass("GemListFilling", false);
        listVeil = null;
        listCover = null;
        if (!keep) listPanel.RemoveAndDeleteChildren();
        rowPanels = {};
        bylines = [];
        titleFits = {};
        authorLines = [];
        avatarWaiting = [];
        avatarDue = [];
        rowsDropped = false;
        if (hero) learnMissing(hero.builds.filter(b => !cachedIds[b.id] && !missingIds[b.id]).map(b => b.id));
        paintToolbar();
        host.SetHasClass("GemNoAbility", !abilityOn());
        host.SetHasClass("GemNoNotes", !notesOn());

        const builds = visibleBuilds();
        const drawStart = Date.now();
        shownBuilds = builds;
        if (fill && builds.length) {
            listVeil = keep || sweepBlock();
            listVeil.AddClass("GemListVeil");
            coverList();
            listPanel.AddClass("GemListFilling");
        } else if (keep) keep.DeleteAsync(0);
        let shownAsked = false;
        const showWhenReady = function () {
            if (!listVeil || shownAsked || from < Math.min(builds.length, FIRST_ROWS)) return;
            shownAsked = true;
            life.schedule(0.0, () => {
                if (seq === renderSeq) unveil();
            });
        };
        let from = Math.min(builds.length, !fill ? FIRST_ROWS : press ? 0 : FILL_ROWS);
        builds.slice(0, from).forEach(renderRow);
        showWhenReady();
        if (fill) roomFor(builds.length - from, false);
        let stepAt = drawStart;
        let rowMs = from ? (Date.now() - drawStart) / from : 0;
        let first = true;
        let notBefore = 0;
        let firstTo = 0;
        let free = press;
        const some = function (n) {
            let skipped = false;
            const to = Math.min(builds.length, from + n);
            builds.slice(from, to).forEach((b, k) => {
                if (isGone(b.id)) {
                    skipped = true;
                    return;
                }
                renderRow(b, from + k);
                if (valid(restRoom) && valid(rowPanels[b.id])) listPanel.MoveChildBefore(rowPanels[b.id], restRoom);
            });
            from = to;
            if (valid(restRoom)) roomFor(builds.length - from, false);
            if (rowsDropped || skipped) renumberRows();
            fitBylines();
            showWhenReady();
        };
        const settle = function () {
            if (seq !== renderSeq || !alive || !valid(listPanel)) return;
            if (filling) prefetchVisible();
            askPlayersAhead(builds.slice(0, firstTo));
            if (drawRest) drawRest();
        };
        const more = function () {
            if (from >= builds.length) {
                drawRest = null;
                roomFor(0);
                if (builds.length) askPlayersAhead(builds);
                if (first && filling && builds.length) {
                    first = false;
                    life.schedule(0.3, () => {
                        if (seq === renderSeq && alive && valid(listPanel)) prefetchVisible();
                    });
                }
                return;
            }
            if (from >= (first ? FIRST_DRAW : rowsWanted())) {
                roomFor(builds.length - from, false);
                notBefore = first ? Date.now() + 250 : 0;
                drawRest = function () {
                    if (seq !== renderSeq || !alive || !valid(listPanel)) {
                        drawRest = null;
                        return;
                    }
                    if (Date.now() < notBefore) return;
                    if (from >= rowsWanted()) {
                        roomFor(builds.length - from, true);
                        return;
                    }
                    drawRest = null;
                    more();
                };
                if (first) {
                    first = false;
                    fill = false;
                    firstTo = from;
                    life.schedule(0.3, settle);
                } else askPlayersAhead(builds.slice(0, from));
                return;
            }
            const step = function () {
                if (seq !== renderSeq || !alive || !valid(listPanel)) return;
                if (fill) {
                    const at = Date.now();
                    const n = Math.max(1, Math.min(unseen ? rowsAStep(at - stepAt, rowMs) : FILL_ROWS, FIRST_DRAW - from));
                    stepAt = at;
                    some(n);
                    rowMs = (Date.now() - at) / n;
                } else some(ROWS_PER_FRAME);
                more();
            };
            if (free) {
                free = false;
                life.schedule(0.0, () => {
                    life.schedule(0.0, step);
                });
            } else life.schedule(0.0, step);
        };
        more();
        const message = emptyMessage(builds);
        failLine = null;
        if (message && message[2]) {
            const block = $.CreatePanel("Panel", listPanel, "");
            block.AddClass("GemListLoading");
            const where = $.CreatePanel("Label", block, "");
            where.AddClass("GemLoadingHost");
            where.text = message[0];
            if (message[2] === "failed") {
                failLine = $.CreatePanel("Label", block, "");
                failLine.AddClass("GemLoadingFailed");
                failWords = message[3];
                countFailLine();
            } else if (message[2] === "chips") {
                message[3].forEach((parts, k) => {
                    const line = sentence(block, parts, "GemListHint");
                    if (k) line.AddClass("GemListHintNext");
                    const last = line.GetChild(line.GetChildCount() - 1);
                    if (last) last.style.marginRight = "0px";
                });
            } else {
                const track = $.CreatePanel("Panel", block, "");
                track.AddClass("GemLoadingTrack");
                $.CreatePanel("Panel", track, "").AddClass("GemLoadingSweep");
            }
        } else if (message) {
            const empty = $.CreatePanel("Label", listPanel, "");
            empty.AddClass("GemEmpty");
            empty.text = message[0];
            if (message[1]) {
                const detail = $.CreatePanel("Label", listPanel, "");
                detail.AddClass("GemEmptyDetail");
                detail.text = message[1];
            }
        }
        life.schedule(0.0, () => {
            if (alive) fitBylines();
        });
        if (!filling) prefetchVisible();
    }

    let rowsDropped = false;
    function dropRows(ids) {
        ids.forEach(id => {
            const row = rowPanels[id];
            if (!valid(row)) return;
            delete rowPanels[id];
            row.AddClass("GemDropping");
            life.schedule(0.2, () => {
                if (!valid(row)) return;
                row.AddClass("GemDropped");
                row.DeleteAsync(0);
                rowsDropped = true;
                renumberRows();
            });
        });
    }
    function renumberRows() {
        let n = 0;
        for (let i = 0; i < listPanel.GetChildCount(); i++) {
            const row = listPanel.GetChild(i);
            if (!valid(row) || !row.BHasClass("GemRow") || row.BHasClass("GemDropped")) continue;
            row.SetHasClass("GemAlt", n % 2 === 1);
            n++;
        }
    }

    function LOADING() {
        return [paneHost(), "", "loading"];
    }
    function HEROES_FAILED() {
        return [paneHost(), "", "failed", "list.state.failedHeroes"];
    }
    function BUILDS_FAILED() {
        return [paneHost(), "", "failed", "list.state.failedBuilds"];
    }
    let failLine = null;
    let failWords = "";
    function countFailLine() {
        if (!valid(failLine)) return;
        failLine.text = BuildGemI18n.t(failWords, retryWait(retry.at));
    }
    function retryWait(at) {
        if (!at) return { wait: "none" };
        const s = Math.max(1, Math.ceil((at - Date.now()) / 1000));
        return s < 60 ? { wait: "s", n: s } : { wait: "min", n: Math.ceil(s / 60) };
    }
    function pillLine(key, values, pills, short) {
        const parts = BuildGemI18n.parts(key, values);
        let out = [];
        parts.forEach((p, i) => {
            if (typeof p !== "string") {
                let made = pills[p.token.slice(5)] || [];
                const next = parts[i + 1];
                if (typeof next === "string" && /^\s*,/.test(next) && made.length)
                    made = made.slice(0, -1).concat([
                        (function (last) {
                            return function (r) {
                                const pill = last(r);
                                if (pill) pill.AddClass("GemInfoBeforeComma");
                                return pill;
                            };
                        })(made[made.length - 1])
                    ]);
                out = out.concat(made);
                return;
            }
            const words = p.replace(/^\s+|\s+$/g, "");
            if (!words) return;
            const between = typeof parts[i - 1] === "object" && typeof parts[i + 1] === "object";
            if (short === "all" || (short === "between" && between))
                out.push(r => {
                    sentenceWord(r, "GemListHint GemListHintShort", words);
                });
            else out.push(words);
        });
        return out;
    }
    function pickRegions() {
        return pillLine("list.state.pickRegions", null, {
            regions: DATA.groups.map(
                g =>
                    function (r) {
                        return inline(r, p => regionPill(p, g.label, null));
                    }
            )
        });
    }
    function pickPlayers() {
        return pillLine(
            "list.state.pickPlayers",
            null,
            {
                dlns: [
                    function (r) {
                        return inline(r, p => dlnsPill(p, null));
                    }
                ],
                tops: TOPS.map(
                    n =>
                        function (r) {
                            return inline(r, p => topPill(p, n));
                        }
                )
            },
            "between"
        );
    }
    function emptyMessage(builds) {
        if (heroes.state !== "ready") {
            if (heroes.state === "failed") return HEROES_FAILED();
            return LOADING();
        }
        if (!hero) {
            if (heroTried >= HERO_ATTEMPTS) return [paneHost(), "", "failed", "list.state.failedHero"];
            return LOADING();
        }
        if (!hero.builds.length) {
            if (live.state === "failed") return BUILDS_FAILED();
            if (live.state !== "live") return LOADING();
        }
        const none = nothingChosen();
        if (none === "regions") return [BuildGemI18n.t("list.state.noRegion"), "", "chips", [pickRegions()]];
        if (none === "players") return [BuildGemI18n.t("list.state.noPool"), "", "chips", [pickPlayers()]];
        if (none) return [BuildGemI18n.t("list.state.noRegionOrPool"), "", "chips", [pickRegions(), pickPlayers()]];
        if (!builds.length) return [BuildGemI18n.t("list.state.noBuilds"), "", "chips", [tryInstead()]];
        return null;
    }
    function shows() {
        return hero.builds.some(b => !isGone(b.id) && passes(b));
    }
    function showsWith(change) {
        const was = { regions: {}, top, dlns: withDlns };
        DATA.groups.forEach(g => {
            was.regions[g.label] = regionOn[g.label];
        });
        change();
        try {
            return shows();
        } finally {
            DATA.groups.forEach(g => {
                regionOn[g.label] = was.regions[g.label];
            });
            top = was.top;
            withDlns = was.dlns;
        }
    }
    function tryInstead() {
        let i;
        const nobody = [BuildGemI18n.t("list.state.nobody")];
        if (!hero.builds.length) return nobody;
        const pills = [];
        DATA.groups.forEach(g => {
            if (
                !regionOn[g.label] &&
                showsWith(() => {
                    regionOn[g.label] = true;
                })
            )
                pills.push(r => inline(r, p => regionPill(p, g.label, null)));
        });
        if (
            !withDlns &&
            showsWith(() => {
                withDlns = true;
            })
        )
            pills.push(r => inline(r, p => dlnsPill(p, null)));
        const wider = TOPS.filter(n => n > top);
        for (i = 0; i < wider.length; i++) {
            if (
                showsWith(() => {
                    top = wider[i];
                })
            ) {
                pills.push(
                    (function (n) {
                        return function (r) {
                            return inline(r, p => topPill(p, n));
                        };
                    })(wider[i])
                );
                break;
            }
        }
        if (pills.length) {
            return pillLine("list.state.tryPills", { count: pills.length }, { rest: pills.slice(0, -1), last: pills.slice(-1) }, "all");
        }
        const all = function () {
            DATA.groups.forEach(g => {
                regionOn[g.label] = true;
            });
            top = TOPS[TOPS.length - 1];
            withDlns = true;
        };
        if (!showsWith(all)) return nobody;
        const more =
            (regionsOn().length < DATA.groups.length ? "r" : "") + (top < TOPS[TOPS.length - 1] ? "t" : "") + (!withDlns ? "d" : "");
        return [BuildGemI18n.t("list.state.tryTogether", { more })];
    }
    function changed() {
        remember();
        applyLater();
        render();
    }
    function chipPressed() {
        chipsTouched = true;
        saveChips();
        changed();
    }
    function toggleRegion(label) {
        regionOn[label] = !regionOn[label];
        chipPressed();
    }
    function setTop(n) {
        top = n === top ? 0 : n;
        chipPressed();
    }
    function toggleDlns() {
        withDlns = !withDlns;
        chipPressed();
    }
    function sortBy(key) {
        sortTurned = key === sort ? !sortTurned : false;
        sort = key;
        changed();
    }
    function applyLater() {
        if (!laterAnswer || !hero) return;
        const later = laterAnswer;
        laterAnswer = null;
        if (later.data.hero && later.data.hero.id === hero.id) applyLive(later.data, later.at, later.via);
    }

    function holdPublicMode() {
        if (!selector.BHasClass("ShowPublicBuilds")) selector.AddClass("ShowPublicBuilds");
        if (selector.BHasClass("ShowMyBuilds")) selector.RemoveClass("ShowMyBuilds");
    }
    const TAB_HOVER_COLOUR = "#A8FFC9";
    const stockTabHover = [false, false, false];
    function dimStockTab(tab, dim) {
        const tabPanel = nativeTabs[tab];
        const bg = byClass(tabPanel, "tab_bg");
        const label = byClass(tabPanel, "TabLabel");
        const icon = byClass(tabPanel, "tab_icon");
        const on = !dim && selector.BHasClass(tab === 1 ? "ShowMyBuilds" : "ShowPublicBuilds");
        try {
            if (bg) bg.style.visibility = dim ? "collapse" : null;
            if (label) label.style.color = stockTabHover[tab] && !on ? TAB_HOVER_COLOUR : dim ? "#FFEFD7" : null;
            if (icon) icon.style.washColor = dim ? "#69e799" : null;
        } catch (e) {}
    }
    const searchParts = [native.tags, native.box, native.refresh];
    for (const part of searchParts) preserve(part, ["visibility"]);
    function showStockSearch(on) {
        searchParts.forEach(p => {
            try {
                if (p) p.style.visibility = on ? "visible" : "collapse";
            } catch (e) {}
        });
        try {
            if (!on && searchEntry.BHasKeyFocus()) {
                $.DispatchEvent("DropInputFocus", searchEntry);
                popup.SetFocus();
            }
            searchEntry.enabled = on;
        } catch (e) {}
    }
    const SYNC_WORDS = {
        paragraphs: function () {
            return ["what", "shares", "notStats", "delete", "policy"].map(k => BuildGemI18n.t("syncpage.passage." + k));
        },
        off: BuildGemI18n.t("syncpage.choice.off"),
        on: BuildGemI18n.t("syncpage.choice.on"),
        get again() {
            return BuildGemI18n.t("syncpage.band.again");
        },
        get turningOn() {
            return BuildGemI18n.t("syncpage.band.turningOn");
        },
        get turningOff() {
            return BuildGemI18n.t("syncpage.band.turningOff");
        },
        get resyncing() {
            return BuildGemI18n.t("syncpage.band.resyncing");
        },
        get cleaning() {
            return BuildGemI18n.t("syncpage.band.cleaning");
        },
        get confirming() {
            return BuildGemI18n.t("syncpage.band.confirming");
        },
        get busy() {
            return BuildGemI18n.t("syncpage.band.busy");
        },
        get switchingFull() {
            return BuildGemI18n.t("syncpage.band.switchingFull");
        },
        get switchingNames() {
            return BuildGemI18n.t("syncpage.band.switchingNames");
        },
        get looking() {
            return BuildGemI18n.t("syncpage.band.looking");
        },
        get connecting() {
            return BuildGemI18n.t("syncpage.band.connecting");
        },
        get noServer() {
            return BuildGemI18n.t("syncpage.band.noServer", { host: relayHost, wait: "none" });
        },
        get inMatch() {
            return BuildGemI18n.t("syncpage.band.inMatch");
        },
        get hideoutOn() {
            return BuildGemI18n.t("syncpage.band.hideout");
        },
        get hideoutOff() {
            return BuildGemI18n.t("syncpage.band.hideout");
        },
        get queued() {
            return BuildGemI18n.t("syncpage.band.queued");
        },
        get party() {
            return BuildGemI18n.t("syncpage.band.party");
        },
        get leaveParty() {
            return BuildGemI18n.t("syncpage.leaveParty");
        },
        get noProof() {
            return BuildGemI18n.t("syncpage.band.noProof");
        },
        get scan() {
            return BuildGemI18n.t("syncpage.scan.button");
        },
        clip: {
            get lead() {
                return BuildGemI18n.t("settings.clip.lead");
            },
            get privIntro() {
                return BuildGemI18n.t("syncpage.clip.privIntro");
            },
            get priv() {
                return [
                    BuildGemI18n.t("syncpage.clip.privSwitchOn"),
                    BuildGemI18n.t("syncpage.clip.privSave"),
                    BuildGemI18n.t("syncpage.clip.privClose")
                ];
            },
            get annIntro() {
                return BuildGemI18n.t("settings.clip.annIntro");
            },
            get annotations() {
                return [BuildGemI18n.t("settings.clip.annFirstView")];
            }
        },
        get row() {
            return BuildGemI18n.t("syncpage.row.sync");
        },
        get choiceOff() {
            return BuildGemI18n.t("syncpage.choice.off");
        },
        get choiceOn() {
            return BuildGemI18n.t("syncpage.choice.on");
        },
        get choiceNames() {
            return BuildGemI18n.t("syncpage.choice.namesOnly");
        },
        get choiceFull() {
            return BuildGemI18n.t("syncpage.choice.fullContents");
        },
        get tips() {
            return {
                sync: BuildGemI18n.t("syncpage.tip.sync"),
                priv: BuildGemI18n.t("syncpage.tip.priv"),
                scan: BuildGemI18n.t("syncpage.tip.scan")
            };
        },
        priv: {
            get title() {
                return BuildGemI18n.t("syncpage.priv.name");
            },
            get unavailable() {
                return BuildGemI18n.t("syncpage.band.privUnavailable");
            },
            get needSync() {
                return BuildGemI18n.t("syncpage.band.privNeedSync");
            }
        }
    };
    const HEALTH_ASK_MS = 10000;
    const HEALTH_TRUST_MS = 30000;
    let syncHealthAt = 0;
    let syncReturnSeen = 0;
    function syncReturnDue(raw, now, seen) {
        let at = 0;
        try {
            at = Number(JSON.parse(raw || "null").at) || 0;
        } catch (e) {
            at = 0;
        }
        return at > 0 && at !== seen && now - at <= 15000;
    }
    function takeSyncReturn() {
        let raw = "";
        try {
            raw = memoryPanel.GetAttributeString("build_gem_sync_return", "");
        } catch (e) {
            raw = "";
        }
        if (!alive || !syncReturnDue(raw, Date.now(), syncReturnSeen) || !valid(settingsButton) || !SYNC_SET) return;
        try {
            syncReturnSeen = Number(JSON.parse(raw).at) || 0;
        } catch (e) {}
        setSec = "sync";
        if (!setOpen) openSettings(true);
        drawPane();
        drawSync();
    }
    const SYNC_SET = !!(DATA.config.syncUrl && hasPage);
    function syncOn() {
        return SYNC_SET && !(viaBuilds && pageState === "down");
    }
    function syncGateNow() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_gate", "") || "null");
        } catch (e) {
            return null;
        }
    }
    function syncView(status, gate, now) {
        const state = (status && status.state) || "off";
        const checked = state === "checking" || state === "on" || state === "signin";
        if (state === "checking" || (gate && gate.busy)) return { checked, disabled: true, busy: true, line: busyLine(gate) };
        const lookHealth = gate && gate.health;
        const cut = !!lookHealth && !lookHealth.ok && now - lookHealth.at <= HEALTH_TRUST_MS;
        if (state === "looking")
            return { checked: false, disabled: true, busy: false, line: cut ? SYNC_WORDS.noServer : SYNC_WORDS.looking };
        const grey = function (line) {
            return { checked, disabled: true, busy: false, line };
        };
        const h = gate && gate.health;
        if (!gate || !h || !(now - h.at <= HEALTH_TRUST_MS)) return grey(SYNC_WORDS.connecting);
        if (!h.ok) return grey(SYNC_WORDS.noServer);
        if (gate.inMatch) return grey(SYNC_WORDS.inMatch);
        if (!gate.hideout) return grey(checked ? SYNC_WORDS.hideoutOff : SYNC_WORDS.hideoutOn);
        if (gate.queued) return grey(SYNC_WORDS.queued);
        if (gate.party) return grey(SYNC_WORDS.party);
        if (!checked && !h.proof) return grey(SYNC_WORDS.noProof);
        const line =
            state === "on" || state === "signin"
                ? SYNC_WORDS.on
                : state === "again"
                  ? SYNC_WORDS.again
                  : (status && status.why) || SYNC_WORDS.off;
        return { checked, disabled: false, busy: false, line };
    }
    function busyLine(gate) {
        const w = SYNC_WORDS;
        const f = gate && gate.flow;
        if (gate && gate.confirm) return w.confirming;
        return f === "on"
            ? w.turningOn
            : f === "off"
              ? w.turningOff
              : f === "scan"
                ? w.resyncing
                : f === "clean"
                  ? w.cleaning
                  : f === "privOn"
                    ? w.switchingFull
                    : f === "privOff"
                      ? w.switchingNames
                      : w.busy;
    }
    function syncStatusLine(v, status) {
        const w = SYNC_WORDS;
        const why = status && status.why;
        if (v.line === w.noServer || (why && v.line === why)) return { tone: "bad", text: v.line };
        if (
            [
                w.turningOn,
                w.turningOff,
                w.resyncing,
                w.cleaning,
                w.switchingFull,
                w.switchingNames,
                w.confirming,
                w.busy,
                w.looking,
                w.connecting
            ].indexOf(v.line) >= 0
        )
            return { tone: "load", text: v.line };
        if (v.disabled || (v.line !== w.on && v.line !== w.off)) return { tone: "wait", text: v.line };
        return { tone: "idle", text: "" };
    }
    function privSaid(st, pv, now, at) {
        const w = SYNC_WORDS.priv;
        return st.tone === "idle" && at > 0 && now - at < 4000 && (pv.line === w.needSync || pv.line === w.unavailable)
            ? { tone: "wait", text: pv.line }
            : st;
    }
    function syncBoxLocked(v) {
        return !!v.disabled;
    }
    function syncPress(v) {
        return v.disabled ? "" : v.checked ? "ask-off" : "ask-on";
    }
    const PRESS_HOLD_MS = 3000;
    function syncShown(v, pressed, gate, now) {
        if (!pressed) return { checked: v.checked, pressed: null };
        const busy = !!(gate && gate.busy);
        const saw = pressed.sawBusy || busy;
        if (busy || (!saw && now - pressed.at <= PRESS_HOLD_MS))
            return { checked: pressed.want === true, pressed: { want: pressed.want, at: pressed.at, sawBusy: saw } };
        return { checked: v.checked, pressed: null };
    }
    const SITE_URL = "https://builds.blackmore.academy/";
    const MOD_URL = "https://gamebanana.com/mods/725437";
    const CONTACT = "betterbuildbrowser@gmail.com";
    const SLOT_TABS = { "My Builds": "my", "High MMR": "mmr", Public: "pub" };
    function tabName(key) {
        return BuildGemI18n.t(
            { mmr: "settings.tab.highMmr", my: "settings.tab.myBuilds", pub: "settings.tab.public" }[key] || "settings.tab.public"
        );
    }
    const SLOT_PATH = "s2r://panorama/images/qollock/better_builds/slot_";
    const PARTS_LAYOUT = "file://{resources}/layout/ql_better_builds/toast.xml";
    const SLOT_W = { my: 8.27, pub: 7.28, mmr: 7.87, mark: 14, mt: 11 };
    const SLOT_BOX = { my: 8.27, pub: 7.28, mmr: 7.87, mark: 13, mt: 10 };
    const SLOT_FOOT = { my: 1.7, pub: 0.8, mmr: 2.3, mark: 5, mt: 2.5, check: 1.5 };
    function slotImg(kind) {
        return '<img src="' + SLOT_PATH + kind + '.vsvg">';
    }
    function checkHtml() {
        const words = BuildGemI18n.t("shop.bar.check").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/ /g, TAB_SPACE);
        const h = BuildGemCheck.nearHeight((valid(popup) && Number(popup.actualuiscale_y)) || 1);
        return (
            slotImg("check_h" + h) +
            '&#8288;<font color="#00000000"><span class="GemSlotRoom_checkW">' +
            words +
            "</span></font>&#8288;" +
            slotImg("checkend_h" + h) +
            "&#8288;"
        );
    }
    function slotHtml(kind) {
        return (
            slotImg(kind) +
            '<font color="#00000000"><span class="GemSlotRoom GemSlotRoom_' +
            kind +
            '">nn</span></font>&#8288;' +
            slotImg("end") +
            "&#8288;"
        );
    }
    const TAB_SPACE = "&#8288;&nbsp;&#8288;";
    const TAB_PAD = '<font color="#00000000"><span class="GemTabPad">n</span></font>';
    function tabWords(key, name) {
        return (
            (TAB_BOXES ? TAB_PAD + "&#8288;" : "") +
            slotHtml(key) +
            '<font color="' +
            (TAB_BOXES ? "#10130D" : "#FFEFD7") +
            '"><span class="GemTabWord">' +
            name.toUpperCase().replace(/ /g, TAB_SPACE) +
            "</span></font>" +
            slotImg("hit") +
            (TAB_BOXES ? "&#8288;" + TAB_PAD : "")
        );
    }
    function giveSheet(panel, cls) {
        if (!valid(panel) || panel.gemSheet) return;
        const keep = [];
        const park = panel.GetParent();
        for (let b = 0; b < panel.GetChildCount(); b++) keep.push(panel.GetChild(b));
        keep.forEach(c => {
            c.SetParent(park);
        });
        try {
            panel.BLoadLayout(PARTS_LAYOUT, false, false);
        } catch (e) {}
        panel.AddClass(cls);
        keep.forEach(c => {
            c.SetParent(panel);
        });
        panel.gemSheet = true;
    }
    const NAME_SLOTS = { my: { w: 10.08, h: 10.08, foot: 0.7, fix: { GemRes1664: -0.65, GemRes900: 1.2, GemRes1600: 0.675 } } };
    function setName(label, words) {
        label.gemSlots = NAME_SLOTS;
        setHtml(label, brightened(words), true);
    }
    const TITLE_SLOTS = {
        mark: {
            w: 18,
            h: 17,
            foot: 4.5,
            fix: { GemRes1664: -0.65, GemRes2160: -1, GemRes1200: -0.9, GemRes1600: -0.675, GemRes720: -1.5, GemRes1050: -1.0286 }
        }
    };
    function slotFix(own) {
        for (const c in own.fix || {}) if (valid(popup) && popup.BHasClass(c)) return own.fix[c];
        return 0;
    }
    function setTitle(words) {
        const title = child(setPane, "GemSetTitle");
        if (title.gemTitle === words) return;
        title.gemTitle = words;
        title.RemoveAndDeleteChildren();
        title.gemSlots = TITLE_SLOTS;
        setHtml(
            title,
            siteLinked(words)
                .split("&#8288;builds.blackmore.academy")
                .join('&#8288;<span class="GemSetTitleSite">builds.blackmore.academy</span>'),
            true
        );
    }
    function setHtml(label, html, clickable) {
        label.html = true;
        if (label.gemHtml !== html) {
            label.text = html;
            label.gemHtml = html;
        }
        label.gemClick = !!clickable;
        drawSlots(label, 0);
    }
    const SLOT_SETTLE_FRAMES = 12;
    function slotMarkersKey(label) {
        const key = [Math.round(label.actuallayoutwidth)];
        for (let i = 0; i < label.GetChildCount(); i++) {
            const p = label.GetChild(i);
            if (p.paneltype === "Image") key.push(p.actualxoffset + ":" + p.actualyoffset);
            else if (p.gemOver) key.push("h" + Math.round(p.gemOver.actuallayoutheight));
        }
        return key.join(",");
    }
    function settleSlots(label, frame, last, done) {
        if (!valid(label) || !alive) {
            if (done) done();
            return;
        }
        drawSlots(label, 0);
        const key = slotMarkersKey(label);
        frame = frame || 0;
        if (frame < SLOT_SETTLE_FRAMES && (frame < 3 || key !== last))
            life.schedule(0, () => {
                settleSlots(label, frame + 1, key, done);
            });
        else if (done) done();
    }
    const PANE_HOLD_S = 0.15;
    const PANE_DRAW_FRAMES = 2;
    let paneHold = 0;
    let paneHoldWaits = 0;
    function afterFrames(n, fn) {
        if (n <= 0) fn();
        else
            life.schedule(0, () => {
                afterFrames(n - 1, fn);
            });
    }
    function holdPane() {
        if (!valid(setPane)) return;
        const n = ++paneHold;
        paneHoldWaits = 0;
        setPane.style.opacity = "0.01";
        life.schedule(PANE_HOLD_S, () => {
            releasePane(n);
        });
    }
    function releasePane(n) {
        if (n === paneHold && valid(setPane)) {
            paneHold++;
            setPane.style.opacity = "1";
        }
    }
    function paneSlotsWait() {
        const n = paneHold;
        paneHoldWaits++;
        return function () {
            if (n === paneHold && --paneHoldWaits <= 0)
                afterFrames(PANE_DRAW_FRAMES, () => {
                    releasePane(n);
                });
        };
    }
    function slotUrl(html, at) {
        const from = html.lastIndexOf("ExternalBrowserGoToURL('", at);
        return from < 0 || html.slice(from, at).indexOf("</a>") >= 0 ? "" : html.slice(from).split("'")[1];
    }
    function drawSlots(label, tries) {
        if (!valid(label)) return;
        const kinds = [];
        const urls = [];
        const html = String(label.gemHtml || "");
        html.replace(/slot_(my|mmr|pub|mark|mt|check|checkend|end|hit|lnk)(?:_h\d+)?\.vsvg/g, (m, k, at) => {
            kinds.push(k);
            urls.push(k === "mark" ? slotUrl(html, at) : "");
            return m;
        });
        if (!kinds.length) return;
        if (kinds.indexOf("check") >= 0 && checkLabels.indexOf(label) < 0) checkLabels.push(label);
        kinds.forEach((k, i) => {
            if (k === "check") checkHost(label, i);
        });
        const pics = [];
        for (let i = 0; i < label.GetChildCount(); i++) if (label.GetChild(i).paneltype === "Image") pics.push(label.GetChild(i));
        let waiting = pics.length !== kinds.length;
        if (!waiting) {
            for (let k = 0; k + 1 < kinds.length; k++) {
                if (kinds[k] === "end" || kinds[k] === "checkend" || kinds[k] === "hit" || kinds[k] === "lnk") continue;
                const hit = kinds[k + 2] === "hit" ? pics[k + 2] : null;
                const lead = kinds[k] === "mark" && k > 0 && kinds[k - 1] === "lnk" ? pics[k - 1] : null;
                const placed = slotWidget(label, pics[k], pics[k + 1], hit, kinds[k], k, lead, urls[k]);
                if (kinds[k] === "check") label.gemCheckOk = placed;
                if (!placed) waiting = true;
            }
        }
        if (waiting && (tries || 0) < 20)
            life.schedule(0.05, () => {
                drawSlots(label, (tries || 0) + 1);
            });
    }
    const TAB_BOXES = false;
    const TAB_BOX_PAD_X = 4;
    const TAB_BOX_PAD_Y = 4;
    const CHECK_FOOT = { 1200: -0.9, 1440: -0.75, 1600: -0.675, 2160: -0.5 };
    const MARK_FOOT = { words: { 720: -1.5, 1050: -1.0286, 1440: 0.75, 2160: 0.5 }, about: { 720: -1.5, 1050: -1.0286, 1440: 0.75 } };
    function slotFootFix(kind, label) {
        let fix = slotFootBase(kind, label);
        if (kind === "check" && valid(popup)) for (const h in CHECK_FOOT) if (popup.BHasClass("GemRes" + h)) fix += CHECK_FOOT[h];
        const marks =
            kind === "mark" &&
            valid(popup) &&
            valid(label) &&
            (label.BHasClass("GemRichText") ? MARK_FOOT.words : label.BHasClass("GemSetAboutLink") ? MARK_FOOT.about : null);
        if (marks) for (const m in marks) if (popup.BHasClass("GemRes" + m)) fix += marks[m];
        return fix;
    }
    function slotFootBase(kind, label) {
        if (valid(popup) && popup.BHasClass("GemRes1080")) return kind === "mark" ? -0.5 : 0;
        const about = valid(label) && label.BHasClass("GemSetAboutLink");
        const words = valid(label) && label.BHasClass("GemRichText");
        if (valid(popup) && popup.BHasClass("GemRes900"))
            return about ? -1.2 - aboutGrowth(label) : words && (kind === "mark" || kind === "my") ? -1.2 : 0;
        if (valid(popup) && popup.BHasClass("GemRes1200")) return about || words ? -0.9 : 0;
        if (valid(popup) && popup.BHasClass("GemRes1600")) return about || (words && (kind === "mark" || kind === "my")) ? -0.675 : 0;
        if (valid(popup) && popup.BHasClass("GemRes1440")) return about || (words && kind === "mark") ? -1.5 : words ? -0.75 : 0;
        if (valid(popup) && popup.BHasClass("GemRes2160"))
            return about ? -0.5 : !words ? 0 : kind === "mark" ? -1 : kind === "mmr" || kind === "my" ? -0.5 : 0;
        if (!(valid(popup) && popup.BHasClass("GemRes1664"))) return 0;
        if (kind === "mmr") return 1.3;
        if (kind === "mark") return -1;
        if (kind === "my" || kind === "pub") return -0.65;
        return 0;
    }
    function aboutGrowth(label) {
        const row = label.GetParent();
        let name = null;
        const sc = Number(label.actualuiscale_y) || 0;
        for (let i = 0; valid(row) && i < row.GetChildCount(); i++)
            if (row.GetChild(i).BHasClass("GemSetAboutRowName")) name = row.GetChild(i);
        if (!valid(name) || !(sc > 0) || !(name.actuallayoutheight > 0) || !(label.actuallayoutheight > 0)) return 0;
        return Math.max(0, (label.actuallayoutheight - name.actuallayoutheight) / sc);
    }
    const UNSEEN = "#00000000";
    const CHECK_ROW_H = 22;
    const checkSlack = {};
    function pinWidth(p, w) {
        if (p.gemW !== w) {
            p.gemW = w;
            p.style.width = w.toFixed(4) + "px";
        }
    }
    function checkHost(label, n) {
        const hosts = label.gemCheckHosts || (label.gemCheckHosts = {});
        let host = hosts[n];
        const holder = label.GetParent();
        if (!valid(holder)) return null;
        if (!valid(host)) {
            host = hosts[n] = $.CreatePanel("Panel", holder, "GemSlot" + n);
            host.AddClass("GemSlotHost");
            host.AddClass("GemCheckCopy");
            host.style.overflow = "noclip";
            host.hittest = false;
            const frame = $.CreatePanel("Panel", host, "");
            frame.AddClass("GemSettingsFrame");
            frame.hittest = false;
            const text = $.CreatePanel("Label", host, "");
            text.AddClass("GemSettingsText");
            text.hittest = false;
            text.text = BuildGemI18n.t("shop.bar.check");
            const icon = $.CreatePanel("Panel", host, "");
            icon.AddClass("GemSettingsIcon");
            icon.hittest = false;
            host.gemParts = [frame, text, icon];
        }
        return host;
    }
    function checkWidget(label, start, end, n) {
        const host = checkHost(label, n);
        if (!host) return false;
        const is1080 = valid(popup) && popup.BHasClass("GemRes1080");
        const parts = host.gemParts;
        const psc = (valid(popup) && Number(popup.actualuiscale_y)) || 0;
        if (!(psc > 0)) return false;
        const room = BuildGemCheck.room(psc, is1080);
        const key = psc.toFixed(4);
        pinWidth(start, room.start);
        if (end.gemW === undefined) pinWidth(end, room.end - (checkSlack[key] || 0) / psc);
        parts[2].style.backgroundImage = 'url("' + BuildGemCheck.iconUrl(psc) + '")';
        const sc = Number(end.actualuiscale_x) || 0;
        if (!(sc > 0) || !(end.actuallayoutheight > 0)) return false;
        const a = { x: start.actualxoffset, y: start.actualyoffset };
        const b = { x: end.actualxoffset, y: end.actualyoffset };
        const lineH = end.actuallayoutheight / sc;
        const dy = b.y / sc;
        const top = Math.floor((dy + lineH * 0.5) / lineH) * lineH;
        const oneLine = Math.abs(a.y - b.y) < end.actuallayoutheight * 0.5 && b.x > a.x;
        const from = oneLine ? Math.round(a.x + sc) : 0;
        const base = (b.y + end.actuallayoutheight) / sc - 4.5 - top;
        const foot = SLOT_FOOT.check + slotFootFix("check", label);
        const baseRow = Math.round((top + base + foot) * sc) - 1;
        const rowH = Math.round(CHECK_ROW_H * sc);
        host.style.position =
            (label.actualxoffset + from) / sc + "px " + (label.actualyoffset + baseRow - BuildGemCheck.baseRow(sc)) / sc + "px 0px";
        host.style.height = rowH / sc + "px";
        BuildGemCheck.place(parts[0], parts[1], parts[2], sc, rowH, is1080);
        const words = parts[1];
        if (!(words.actuallayoutwidth > 0)) return false;
        if (!host.gemMeasured) {
            host.gemMeasured = 1;
            words.AddClass("GemSettingsMeasure");
            return false;
        }
        if (host.gemMeasured === 1) {
            host.gemMeasured = 2;
            words.RemoveClass("GemSettingsMeasure");
        }
        const wide = words.actuallayoutwidth;
        const want = Math.max(0, from + wide + (oneLine ? from - a.x : sc) - b.x);
        if (Math.abs(want - end.gemW * sc) < 0.5) return true;
        checkSlack[key] = room.end * sc - want;
        pinWidth(end, want / sc);
        return false;
    }
    let checkLabels = [];
    const CHECK_HOLD_FRAMES = 8;
    function checkHeld(t) {
        checkLabels = checkLabels.filter(l => valid(l));
        let held = false;
        checkLabels.forEach(l => {
            if (!within(l, t)) return;
            l.gemCheckOk = false;
            drawSlots(l, 20);
            if (!l.gemCheckOk) held = true;
        });
        return held;
    }
    function slotWidget(label, start, end, hit, kind, n, lead, url) {
        let over;
        let iconEl;
        if (kind === "check") return checkWidget(label, start, end, n);
        [start, end, hit, lead].forEach(p => {
            if (p) p.style.width = "1px";
        });
        const id = "GemSlot" + n;
        let host = label.FindChild(id);
        let name = "";
        const plain = kind === "mark" || kind === "mt";
        if (!plain) name = tabName(kind);
        if (!valid(host)) {
            host = $.CreatePanel("Panel", label, id);
            host.AddClass("GemSlotHost");
            host.style.overflow = "noclip";
            if (TAB_BOXES && !plain) host.AddClass("GemSlotBoxed");
            const icon = $.CreatePanel("Panel", host, "");
            icon.AddClass("GemSlotIcon");
            icon.AddClass("GemSlotIcon_" + kind);
            host.gemIcon = icon;
            if (plain) {
                const meter = $.CreatePanel("Label", host, "");
                meter.style.color = UNSEEN;
                meter.text = "n";
                host.gemMeter = meter;
                host.hittest = kind === "mark";
                if (kind === "mark") {
                    hand(host);
                    host.SetPanelEvent("onactivate", () => {
                        if (host.gemUrl) $.DispatchEvent("ExternalBrowserGoToURL", host.gemUrl);
                        else copyContact(host);
                    });
                }
            } else {
                over = $.CreatePanel("Label", host, "", { html: "true" });
                over.AddClass("GemTabOver");
                over.style.color = UNSEEN;
                host.gemOver = over;
                over.text = slotImg("end") + '<span class="GemTabWord">' + name.toUpperCase().replace(/ /g, TAB_SPACE) + "</span>";
                host.hittest = !!label.gemClick;
                if (label.gemClick) {
                    hand(host);
                    host.SetPanelEvent("onactivate", () => {
                        pickTab(kind);
                    });
                }
            }
        }
        host.gemUrl = url || "";
        host.SetHasClass("GemSlotCopy", kind === "mark" && !url);
        const at = function (p) {
            return { x: p.actualxoffset, y: p.actualyoffset };
        };
        const a = at(start);
        const b = at(end);
        const c = hit ? at(hit) : b;
        const l = { x: 0, y: 0 };
        const sc = Number(end.actualuiscale_x) || 0;
        if (!(sc > 0) || !(end.actuallayoutheight > 0)) return false;
        ((iconEl = host.gemIcon || host.GetChild(0)), (over = host.gemOver || null));
        let lineH = over && over.actuallayoutheight > 0 ? over.actuallayoutheight / sc : end.actuallayoutheight / sc;
        const dy = (b.y - l.y) / sc;
        let top = Math.floor((dy + lineH * 0.5) / lineH) * lineH;
        if (label.gemSlots === TITLE_SLOTS) {
            lineH = label.actuallayoutheight / sc;
            top = 0;
        }
        const line =
            host.gemMeter && label.gemSlots !== TITLE_SLOTS && (label.BHasClass("GemRichText") || label.BHasClass("GemSetAboutLink"))
                ? slotLine((b.y + end.actuallayoutheight) / sc, host.gemMeter.actuallayoutheight / sc)
                : null;
        if (line) {
            top = line.top;
            lineH = line.h;
        }
        const from = Math.abs(a.y - b.y) < 2 && b.x > a.x ? Math.round(a.x + sc) : l.x;
        const iconW = Math.max(0, (b.x - from) / sc);
        const to = Math.abs(c.y - b.y) < 2 && c.x >= b.x ? c.x : b.x;
        const d = lead ? at(lead) : null;
        const hostFrom = d && Math.abs(d.y - b.y) < 2 && d.x < from ? d.x : from;
        host.style.position = (hostFrom - l.x) / sc + "px " + top + "px 0px";
        host.style.width = Math.max(iconW, (to - hostFrom) / sc) + "px";
        if (kind === "mark") iconEl.style.marginLeft = (from - hostFrom) / sc + "px";
        host.style.height = lineH + "px";
        const own = label.gemSlots && label.gemSlots[kind];
        const boxH = own ? own.h : SLOT_BOX[kind];
        const foot = own ? own.foot + slotFix(own) : SLOT_FOOT[kind] + slotFootFix(kind, label);
        iconEl.style.width = (own ? own.w : SLOT_W[kind]) + "px";
        const by = kind === "mark" ? markGridY(label, b.y, host.gemMeter) : b.y;
        const base = ((by === null ? b.y : by) + end.actuallayoutheight) / sc - 4.5 - (l.y / sc + top);
        iconEl.style.height = boxH + "px";
        iconEl.style.marginTop = base + foot - boxH + "px";
        if (over) over.style.marginLeft = iconW + "px";
        if (TAB_BOXES && !plain) {
            const holder = label.GetParent();
            const boxes = label.gemBoxes || (label.gemBoxes = {});
            let box = boxes[n];
            if (!valid(box) && valid(holder)) {
                box = boxes[n] = $.CreatePanel("Panel", holder, "");
                box.AddClass("GemSlotBox");
                holder.MoveChildBefore(box, label);
            }
            if (valid(box)) {
                const hp = { x: -label.actualxoffset, y: -label.actualyoffset };
                const capH = lineH * 0.49;
                const w = Math.max(iconW, (to - from) / sc);
                box.style.position =
                    (from - hp.x) / sc -
                    TAB_BOX_PAD_X +
                    "px " +
                    ((l.y - hp.y) / sc + top + base + 4.5 - lineH * 0.29 - capH - TAB_BOX_PAD_Y + 1) +
                    "px 0px";
                box.style.width = w + 2 * TAB_BOX_PAD_X - 1 + "px";
                box.style.height = capH + 2 * TAB_BOX_PAD_Y + "px";
            }
        }
        return by !== null;
    }
    function slotLine(bottom, lineH) {
        if (!(lineH > 0)) return null;
        const top = Math.max(0, bottom - lineH);
        return { top, h: bottom - top };
    }
    function markGridY(label, y, meter) {
        const p = valid(meter) ? Math.round(meter.actuallayoutheight) - 1 : 0;
        let first = y;
        if (!(p > 4)) return null;
        for (let i = 0; i < label.GetChildCount(); i++) {
            const c = label.GetChild(i);
            if (c.paneltype === "Image" && c.actualyoffset < first) first = c.actualyoffset;
        }
        const n = Math.round((y - first) / p);
        const at = first + n * p;
        return n > 0 && Math.abs(at - y) <= 1.5 ? at : y;
    }
    function tabHead(parent, key, id) {
        const head = $.CreatePanel("Panel", parent, id || "");
        head.AddClass("GemSetHead");
        head.AddClass("GemSetHead_" + key);
        const wrap = $.CreatePanel("Panel", head, "");
        wrap.AddClass("GemSetHeadWrap");
        $.CreatePanel("Panel", wrap, "").AddClass("GemSetHeadBox");
        const inner = $.CreatePanel("Panel", wrap, "");
        inner.AddClass("GemSetHeadIn");
        $.CreatePanel("Panel", inner, "").AddClass("GemSetHeadIcon");
        const text = $.CreatePanel("Label", inner, "");
        text.AddClass("GemSetHeadText");
        text.text = tabName(key);
        return head;
    }
    function brightened(words) {
        return String(words)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\[\[tab:([^\]]+)\]\]/g, (m, name) =>
                /^(my|pub|mmr)$/.test(name) ? tabWords(name, tabName(name)) : SLOT_TABS[name] ? tabWords(SLOT_TABS[name], name) : name
            )
            .replace(/\[\[button:check\]\]/g, () => checkHtml())
            .replace(/\[\[([^\]]+)\]\]/g, '<font color="#FFEFD7">$1</font>')
            .replace(/\n/g, "<br>");
    }
    const LIST_LINE = /^\s*(\d+\.|\u2022)\s+(.*)$/;
    function textParts(words) {
        const out = [];
        let plain = [];
        String(words)
            .split("\n")
            .forEach(line => {
                const m = LIST_LINE.exec(line);
                if (!m) {
                    plain.push(line);
                    return;
                }
                if (plain.length) {
                    out.push({ text: plain.join("\n") });
                    plain = [];
                }
                out.push({ mark: m[1], text: m[2] });
            });
        if (plain.length) out.push({ text: plain.join("\n") });
        return out;
    }
    function drawRich(box, words, fill) {
        if (box.gemWords === words) return false;
        box.gemWords = words;
        box.RemoveAndDeleteChildren();
        let listed = false;
        textParts(words).forEach(p => {
            let at = box;
            if (p.mark) {
                at = $.CreatePanel("Panel", box, "");
                at.AddClass("GemListRow");
                const mark = $.CreatePanel("Label", at, "");
                mark.AddClass("GemListMark");
                if (p.mark === "•") mark.AddClass("GemListDot");
                mark.text = p.mark;
                listed = true;
            }
            const l = $.CreatePanel("Label", at, "", { html: "true" });
            l.hittest = true;
            l.AddClass(p.mark ? "GemListText" : "GemRichText");
            if (!p.mark && listed) l.AddClass("GemRichAfter");
            fill(l, p.text);
        });
        return true;
    }
    function linked(url, words) {
        return (
            "<a href=\"event:ExternalBrowserGoToURL('" +
            url +
            '\')"><font color="#FFEFD7">' +
            slotImg("lnk") +
            "&#8288;" +
            escapeHtml(words) +
            slotHtml("mark") +
            "</font></a>"
        );
    }
    function copyable(words) {
        return '<font color="#FFEFD7">' + slotImg("lnk") + "&#8288;" + escapeHtml(words) + slotHtml("mark") + "</font>";
    }
    function siteLinked(words) {
        return brightened(words).replace(/builds\.blackmore\.academy(\/[a-z]+)?/g, (all, page) =>
            linked(SITE_URL.replace(/\/$/, "") + (page || "/"), all)
        );
    }
    function syncPrivView(priv, status, gate, now) {
        const state = priv ? priv.state : "looking";
        const checked = state === true;
        const grey = function (line) {
            return { checked, disabled: true, busy: false, line };
        };
        const syncState = (status && status.state) || "off";
        if (syncState !== "on" && syncState !== "signin") return grey(SYNC_WORDS.priv.needSync);
        if (gate && gate.busy) return { checked, disabled: true, busy: true, line: busyLine(gate) };
        if (state === "unavailable") return { checked: false, disabled: true, busy: false, line: SYNC_WORDS.priv.unavailable };
        if (state !== true && state !== false) return grey(SYNC_WORDS.looking);
        const h = gate && gate.health;
        if (!gate || !h || !(now - h.at <= HEALTH_TRUST_MS)) return grey(SYNC_WORDS.connecting);
        if (!h.ok) return grey(SYNC_WORDS.noServer);
        if (gate.inMatch) return grey(SYNC_WORDS.inMatch);
        if (!gate.hideout) return grey(SYNC_WORDS.hideoutOn);
        if (gate.queued) return grey(SYNC_WORDS.queued);
        if (gate.party) return grey(SYNC_WORDS.party);
        return { checked, disabled: false, busy: false, line: checked ? SYNC_WORDS.on : SYNC_WORDS.off };
    }
    let privPressed = null;
    let privNeedAt = 0;
    function syncPrivNow() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_priv", "") || "null");
        } catch (e) {
            return null;
        }
    }
    function healthDue(now) {
        if (syncHealthAt && now - syncHealthAt <= HEALTH_ASK_MS) return false;
        syncHealthAt = now;
        return true;
    }
    function askSync(op) {
        let last = 0;
        try {
            last = Number(JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_req", "") || "{}").at) || 0;
        } catch (e) {
            last = 0;
        }
        const at = Math.max(Date.now(), last + 1);
        memoryPanel.SetAttributeString("build_gem_sync_req", JSON.stringify({ op, heroId: hero ? hero.id : 0, at }));
        pokeSync(at);
    }
    function askSyncHealth() {
        const at = Date.now();
        memoryPanel.SetAttributeString("build_gem_sync_health_req", JSON.stringify({ at }));
        pokeSync(at);
    }
    function pokeSync(at) {
        try {
            const carrier = life.own($.CreatePanel("Panel", memoryPanel, ""));
            carrier.style.visibility = "collapse";
            carrier.SetAttributeString("bb_syncpop_cmd", JSON.stringify({ v: 1, cmd: "poke", at }));
            $.DispatchEvent("Activated", carrier, "mouse");
            carrier.DeleteAsync(1.0);
        } catch (e) {}
    }
    const ownedRows = [];
    function hideSyncRows(rows) {
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const ours = isSyncName(r.name);
            r.panel.gemBot = botAccount(r.author) || botBuild(listedBuildBy(r.author));
            if (r.panel.gemBot && !r.panel.gemSyncOwned) {
                r.panel.gemSyncOwned = true;
                ownedRows.push(r.panel);
            }
            if (!ours && !r.panel.gemSyncOwned) continue;
            if (!r.panel.gemSyncOwned) {
                r.panel.gemSyncOwned = true;
                ownedRows.push(r.panel);
            }
            r.panel.gemSyncHidden = ours && syncRowHidden(r.name);
        }
        followOwnedRows();
    }
    function stockRowShown(row) {
        if (
            selector.BHasClass("ShowMyBuilds") &&
            (row.BHasClass("ActiveBuild") || row.BHasClass("MyBuild") || row.BHasClass("DefaultBuild") || row.BHasClass("Favorite"))
        )
            return true;
        return selector.BHasClass("ShowPublicBuilds") && row.BHasClass("PublicBuild") && !row.BHasClass("HidePublic");
    }
    function followOwnedRows() {
        if (tabComing() || handPending()) return;
        const split = myShown();
        if (split) {
            for (let j = 0, n = nativeList.GetChildCount(); j < n; j++) {
                const r = nativeList.GetChild(j);
                if (valid(r) && r.BHasClass("HeroBuildListItem") && !r.gemSyncOwned) {
                    r.gemSyncOwned = true;
                    ownedRows.push(r);
                }
            }
        }
        for (let i = 0; i < ownedRows.length; i++) {
            const p = ownedRows[i];
            if (!valid(p)) continue;
            p.gemSyncHidden = (!split || p.BHasClass("MyBuild")) && syncRowHidden(rowName(p));
            const shown = split
                ? BuildGemMine.inView(
                      BuildGemMine.rowView({
                          my: p.BHasClass("MyBuild"),
                          fav: p.BHasClass("Favorite"),
                          valve: p.BHasClass("DefaultBuild"),
                          inUse: p.BHasClass("ActiveBuild"),
                          sync: p.gemSyncHidden
                      }),
                      myView
                  )
                : !p.gemSyncHidden && stockRowShown(p) && !(p.gemBot && !botsShown(selector.BHasClass("ShowMyBuilds") ? "my" : "pub"));
            const want = shown ? "visible" : "collapse";
            if (p.gemVis !== want) {
                p.gemVis = want;
                try {
                    p.style.visibility = want;
                } catch (e) {}
            }
        }
    }
    function syncStatusNow() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_status", "") || "null");
        } catch (e) {
            return null;
        }
    }
    let settingsButton = null;
    let syncPanel = null;
    let syncPressed = null;
    function clipBadge(container) {
        const badge = $.CreatePanel("Panel", container, "");
        badge.AddClass("GemClipBadge");
        badge.hittest = false;
        const mark = $.CreatePanel("Label", badge, "");
        mark.text = "!";
        mark.hittest = false;
        const icon = $.CreatePanel("Panel", badge, "");
        icon.AddClass("GemClipIcon");
        icon.hittest = false;
        return badge;
    }
    function addClipBadge(container) {
        if (valid(container)) clipBadge(container);
    }
    function clipWarning(body, intro, lines) {
        const box = piece(body, "Panel", "GemInfoWarn");
        const head = piece(box, "Panel", "GemInfoWarnHead");
        clipBadge(head);
        piece(head, "Label", "GemInfoLine GemInfoWrap GemInfoWarnLead", SYNC_WORDS.clip.lead);
        htmlPiece(box, "GemInfoLine GemInfoWrap GemInfoWarnIntro", intro);
        lines.forEach(l => {
            const row = piece(box, "Panel", "GemInfoDotRow");
            piece(row, "Label", "GemInfoLine GemInfoDot", "•");
            htmlPiece(row, "GemInfoLine GemInfoWrap GemInfoDotText", l);
        });
    }
    const DOT_LINE = /^\s*[-\u2022]\s+(.*)$/;
    function dotPoint(body, words) {
        const row = piece(body, "Panel", "GemInfoDotRow");
        piece(row, "Label", "GemInfoLine GemInfoDot", "\u2022");
        return htmlPiece(row, "GemInfoLine GemInfoWrap GemInfoDotText", words);
    }
    function htmlPiece(parent, cls, words) {
        const l = piece(parent, "Label", cls);
        setHtml(l, brightened(words), false);
        return l;
    }
    function syncTipFill(key) {
        return function (body) {
            SYNC_WORDS.tips[key].split("\n").forEach((p, i) => {
                htmlPiece(body, "GemInfoLine GemInfoWrap" + (i ? " GemInfoPara" : ""), p);
            });
            if (key === "priv") clipWarning(body, SYNC_WORDS.clip.privIntro, SYNC_WORDS.clip.priv);
        };
    }
    let setPane = null;
    let setOpen = false;
    let setSec = "appearance";
    let setShownId = 0;
    const SET_SECTIONS = [
        ["appearance", "settings.nav.appearance"],
        ["language", "settings.nav.language"],
        ["sync", "settings.nav.sync", "settings.title.sync"],
        ["about", "settings.nav.about"]
    ];
    const SET_TABS = [["my"], ["pub"], ["mmr"]];
    const SET_ROWS = [
        ["Names", "settings.grid.names", "settings.grid.namesTip"],
        ["Ranks", "settings.grid.ranks", "settings.grid.ranksTip"],
        ["Card", "settings.grid.card", "settings.grid.cardTip"],
        ["Bots", "settings.grid.bots", "settings.grid.botsTip"]
    ];
    function setLocked(tab, row) {
        return row === "Bots" ? tab === "my" : tab === "mmr" && row !== "Ranks";
    }
    function setOff(tab, row) {
        return row === "Ranks" && tab !== "mmr" && !view[tab + "Names"];
    }
    function shownTabKey() {
        return active ? "mmr" : stockTabKey();
    }
    const SPLIT_VIEWS = [
        ["split.bar.favorites", "settings.split.favorites"],
        ["split.bar.myBuilds", "settings.split.mine"]
    ];
    function splitTip() {
        return BuildGemI18n.t("settings.split.tip", {
            favorites: BuildGemI18n.t(SPLIT_VIEWS[0][0]),
            myBuilds: BuildGemI18n.t(SPLIT_VIEWS[1][0])
        });
    }
    function makeSettings() {
        if (valid(settingsButton)) return;
        settingsButton = child(footer, "GemSettings");
        if (!valid(settingsButton)) return;
        hand(settingsButton);
        settingsButton.SetPanelEvent("onactivate", () => {
            openSettings(!setOpen);
        });
        const newer = child(footer, "GemNewer");
        if (valid(newer)) {
            hand(newer);
            newer.SetPanelEvent("onactivate", () => {
                if (laterAnswer) changed();
            });
        }
    }
    function makeSetPane() {
        if (valid(setPane)) return;
        setPane = $.CreatePanel("Panel", host, "GemSetPane");
        setPane.BLoadLayoutSnippet("GemSetPane");
        BuildGemI18n.fill(setPane);
        giveSheet(child(setPane, "GemSetTitleBox"), "GemSetTitleBox");
        syncPanel = $.CreatePanel("Panel", host, "GemSyncPanel");
        syncPanel.BLoadLayoutSnippet("GemSyncPanel");
        giveSheet(child(syncPanel, "GemSyncBlock"), "GemSyncBlock");
        show(syncPanel, true);
        syncPanel.SetParent(child(setPane, "GemSetSec_sync"));
        const pre = child(syncPanel, "GemSyncPre");
        giveSheet(child(syncPanel, "GemSyncTipHit"), "GemSetTipHit");
        child(syncPanel, "GemSyncTipHit").hittestchildren = true;
        pre.hittest = true;
        setName(pre, SYNC_WORDS.row);
        child(syncPanel, "GemPrivName").text = SYNC_WORDS.priv.title;
        child(syncPanel, "GemSyncOptOffText").text = SYNC_WORDS.choiceOff;
        child(syncPanel, "GemSyncOptOnText").text = SYNC_WORDS.choiceOn;
        child(syncPanel, "GemPrivOptOffText").text = SYNC_WORDS.choiceNames;
        child(syncPanel, "GemPrivOptOnText").text = SYNC_WORDS.choiceFull;
        drawParagraphs();
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(syncPanel, "GemSyncOpt_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (!syncOn()) return;
                const now = Date.now();
                const v = syncView(syncStatusNow(), syncGateNow(), now);
                if (syncShown(v, syncPressed, syncGateNow(), now).checked === o[1]) return;
                const op = syncPress(v);
                if (!op || (op === "ask-on") !== o[1]) return;
                syncPressed = { want: o[1], at: now, sawBusy: false };
                askSync(op);
                drawSync();
            });
        });
        infoTip(child(syncPanel, "GemSyncPre"), syncTipFill("sync"));
        const leave = child(syncPanel, "GemSyncStatusLeave");
        hand(leave);
        child(syncPanel, "GemSyncStatusLeaveText").text = SYNC_WORDS.leaveParty;
        leave.SetPanelEvent("onactivate", () => {
            if (leave.BHasClass("GemShown")) $.DispatchEvent("CitadelPartyLeave");
        });
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(syncPanel, "GemPrivOpt_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (!syncOn() || syncBoxLocked(syncView(syncStatusNow(), syncGateNow(), Date.now()))) return;
                const now = Date.now();
                const v = syncPrivView(syncPrivNow(), syncStatusNow(), syncGateNow(), now);
                if (v.line === SYNC_WORDS.priv.needSync || v.line === SYNC_WORDS.priv.unavailable) {
                    privNeedAt = now;
                    drawSync();
                    return;
                }
                if (v.disabled || syncShown(v, privPressed, syncGateNow(), now).checked === o[1]) return;
                privPressed = { want: o[1], at: now, sawBusy: false };
                askSync(o[1] ? "ask-priv-on" : "ask-priv-off");
                drawSync();
            });
        });
        infoTip(child(syncPanel, "GemPrivTipHit"), syncTipFill("priv"));
        child(syncPanel, "GemSyncScanLabel").text = SYNC_WORDS.scan;
        const scanWords = ["", ""];
        let scanAt = 0;
        BuildGemI18n.parts("syncpage.scan.line").forEach(p => {
            if (p.token) scanAt = 1;
            else scanWords[scanAt] += p;
        });
        child(syncPanel, "GemSyncScanHint").text = scanWords[0];
        child(syncPanel, "GemSyncScanAfter").text = scanWords[1];
        child(syncPanel, "GemSyncScanAfter").visible = !!scanWords[1];
        addClipBadge(child(syncPanel, "GemPrivTipHit"));
        const scanButton = child(syncPanel, "GemSyncScanButton");
        hand(scanButton);
        scanButton.SetPanelEvent("onactivate", () => {
            if (!syncOn() || syncPanel.BHasClass("GemSyncScanOff")) return;
            askSync("ask-scan");
            drawSync();
        });
        infoTip(child(syncPanel, "GemScanTipHit"), syncTipFill("scan"));
        infoTip(scanButton, syncTipFill("scan"));
        if (LANGUAGE_SETTING) makeLangRows();
        SET_SECTIONS.forEach(s => {
            const item = child(setPane, "GemSetNav_" + s[0]);
            if ((s[0] === "sync" && !SYNC_SET) || (s[0] === "language" && !LANGUAGE_SETTING)) {
                item.style.visibility = "collapse";
                return;
            }
            hand(item);
            item.SetPanelEvent("onactivate", () => {
                setSec = s[0];
                if (s[0] === "sync") syncHealthAt = 0;
                drawPane();
                drawSync();
            });
        });
        [
            ["Count", "heroAll"],
            ["Night", "nightAll"]
        ].forEach(s => {
            [
                ["14d", false],
                ["all", true]
            ].forEach(o => {
                const opt = child(setPane, "GemSet" + s[0] + "_" + o[0]);
                hand(opt);
                opt.SetPanelEvent("onactivate", () => {
                    if (view[s[1]] !== o[1]) setView(s[1], o[1]);
                });
            });
        });
        infoTip(child(setPane, "GemSetCountTipHit"), countTipFill("settings.count.tip", "region"));
        infoTip(child(setPane, "GemSetNightTipHit"), countTipFill("settings.night.tip", "dlns"));
        infoTip(child(setPane, "GemSetAbilityTipHit"), setTipFill("settings.ability.tip"));
        infoTip(child(setPane, "GemSetNotesTipHit"), setTipFill("settings.notes.tip"));
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetAbility_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (view.mmrAbility !== o[1]) setView("mmrAbility", o[1]);
            });
        });
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetNotes_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (view.mmrNotes !== o[1]) setView("mmrNotes", o[1]);
            });
        });
        const wholeTipFill = paraTipFill("settings.whole.tip");
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetWhole_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (view.wholeCats !== o[1]) setView("wholeCats", o[1]);
            });
        });
        infoTip(child(setPane, "GemSetWholeTipHit"), wholeTipFill);
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetAuto_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (!!view.autoUpdate !== o[1]) setView("autoUpdate", o[1]);
            });
        });
        infoTip(child(setPane, "GemSetAutoTipHit"), paraTipFill("settings.auto.tip"));
        ["off", "on", "change"].forEach(mode => {
            const opt = child(setPane, "GemSetQueue_" + mode);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (requeueMode() !== mode) setView("autoRequeue", mode !== "off", { requeueChange: mode === "change" });
            });
        });
        infoTip(child(setPane, "GemSetQueueTipHit"), defTipFill("settings.queue.tip"));
        makeSetGrid();
        const annTipFill = function (body) {
            BuildGemI18n.t("settings.annotations.tip")
                .split("\n")
                .forEach((p, i) => {
                    htmlPiece(body, "GemInfoLine GemInfoWrap" + (i ? " GemInfoPara" : ""), p);
                });
            clipWarning(body, SYNC_WORDS.clip.annIntro, SYNC_WORDS.clip.annotations);
        };
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetPreview_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (view.previewNotes !== o[1]) setView("previewNotes", o[1]);
            });
        });
        infoTip(child(setPane, "GemSetAnnTipHit"), annTipFill);
        addClipBadge(child(setPane, "GemSetAnnTipHit"));
        const splitTipFill = function (body) {
            htmlPiece(body, "GemInfoLine GemInfoWrap", splitTip());
            SPLIT_VIEWS.forEach(d => {
                const row = piece(body, "Panel", "GemInfoDefRow");
                htmlPiece(row, "GemInfoLine GemInfoDefName", "[[" + BuildGemI18n.t(d[0]) + "]]");
                htmlPiece(row, "GemInfoLine GemInfoWrap GemInfoDefText", BuildGemI18n.t(d[1]));
            });
        };
        const splitName = child(setPane, "GemSetSplitName");
        giveSheet(child(setPane, "GemSetSplitTipHit"), "GemSetTipHit");
        child(setPane, "GemSetSplitTipHit").hittestchildren = true;
        splitName.hittest = true;
        setName(splitName, BuildGemI18n.t("settings.split.name"));
        [
            ["off", false],
            ["on", true]
        ].forEach(o => {
            const opt = child(setPane, "GemSetSplit_" + o[0]);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                if (view.mySplit !== o[1]) setView("mySplit", o[1]);
            });
        });
        infoTip(child(setPane, "GemSetSplitName"), splitTipFill);
        drawAbout();
        let holder = child(details, "BuildInfo");
        while (valid(holder) && holder.GetParent() !== details) holder = holder.GetParent();
        setPane.SetParent(valid(holder) ? holder : details);
        drawPane();
    }
    function setTipFill(key) {
        return function (body) {
            htmlPiece(body, "GemInfoLine GemInfoWrap", BuildGemI18n.t(key));
        };
    }
    const DEF_LINE = /^\s*[-\u2022]\s+(\[\[[^\]]+\]\])\s*(.*)$/;
    function defTipFill(key) {
        return function (body) {
            BuildGemI18n.t(key)
                .split("\n")
                .forEach((p, i) => {
                    const def = DEF_LINE.exec(p);
                    if (!def) {
                        htmlPiece(body, "GemInfoLine GemInfoWrap" + (i ? " GemInfoPara" : ""), p);
                        return;
                    }
                    const row = piece(body, "Panel", "GemInfoDefRow");
                    htmlPiece(row, "GemInfoLine GemInfoDefName", def[1]);
                    htmlPiece(row, "GemInfoLine GemInfoWrap GemInfoDefText", def[2]);
                });
        };
    }
    function paraTipFill(key) {
        return function (body) {
            BuildGemI18n.t(key)
                .split("\n")
                .forEach((p, i) => {
                    const dot = DOT_LINE.exec(p);
                    if (dot) dotPoint(body, dot[1]);
                    else htmlPiece(body, "GemInfoLine GemInfoWrap" + (i ? " GemInfoPara" : ""), p);
                });
        };
    }
    function countTipFill(key, kind) {
        return function (body) {
            const lines = [[]];
            BuildGemI18n.parts(key).forEach(p => {
                if (typeof p !== "string") {
                    lines[lines.length - 1].push(p);
                    return;
                }
                p.split("\n").forEach((seg, i) => {
                    if (i) lines.push([]);
                    if (seg) lines[lines.length - 1].push(seg);
                });
            });
            let after = false;
            lines.forEach(ln => {
                if (!ln.some(p => typeof p !== "string")) {
                    const text = ln.join("").trim();
                    if (text) htmlPiece(body, "GemInfoLine GemInfoWrap" + (after ? " GemInfoPara" : ""), text);
                    return;
                }
                sentenceParts(
                    body,
                    ln,
                    {
                        "slot:arrow": function (r) {
                            piece(r, "Panel", "GemInfoArrow").hittest = false;
                        },
                        "pill:example": function (r) {
                            examplePills(r, kind);
                        }
                    },
                    "GemInfoLine"
                ).row.AddClass("GemInfoExampleRow");
                after = true;
            });
        };
    }
    const EXAMPLE_HERO = 6;
    function examplePills(body, kind) {
        const line = piece(body, "Panel", "GemByline GemInfoExample");
        if (kind === "dlns") {
            const d = linePart(line, "GemDlns", true);
            show(d, true);
            setWins(child(d, "GemDlnsWins"), BuildGemI18n.t("card.pill.wins", { titles: "14" }));
            heroSegment(d, "GemDlnsGames", 2, EXAMPLE_HERO);
            return line;
        }
        const board = linePart(line, "GemBoard", true);
        show(board, true);
        REGION_ORDER.concat("None").forEach(r => {
            board.SetHasClass("GemRegion" + r, r === "EU");
        });
        child(board, "GemBoardRegion").text = regionShort("EU");
        setPlace(child(board, "GemBoardSpot"), placeText(132));
        heroSegment(board, "GemBoardGames", 23, EXAMPLE_HERO);
        return line;
    }
    function makeSetGrid() {
        const grid = child(setPane, "GemSetGrid");
        const names = child(setPane, "GemSetNames");
        SET_ROWS.forEach(r => {
            const cell = $.CreatePanel("Panel", names, "");
            cell.AddClass("GemSetRowName");
            const hit = $.CreatePanel("Panel", cell, "GemSet" + r[0] + "TipHit");
            hit.AddClass("GemSetTipHit");
            hit.hittestchildren = false;
            if (r[0] === "Bots") {
                hit.gemGap = BOT_GAP[resHeight()] || 4;
                sentenceOf(hit, r[1], null, { "pill:bot": botPill }, "GemSetRowWord").row.AddClass("GemSetRowSentence");
            } else {
                const label = $.CreatePanel("Label", hit, "");
                label.hittest = false;
                label.text = BuildGemI18n.t(r[1]);
            }
            infoTip(hit, setTipFill(r[2]));
        });
        SET_TABS.forEach((t, i) => {
            const col = $.CreatePanel("Panel", grid, "");
            col.AddClass("GemSetCol");
            col.SetHasClass("GemSetColGap", i < SET_TABS.length - 1);
            const head = tabHead(col, t[0], "GemSetHead_" + t[0]);
            hand(head);
            head.SetPanelEvent("onactivate", () => {
                pickTab(t[0]);
            });
            SET_ROWS.forEach(r => {
                const cell = $.CreatePanel("Panel", col, "GemSetCell_" + t[0] + r[0]);
                cell.AddClass("GemSetCell");
                const box = $.CreatePanel("Panel", cell, "");
                box.AddClass("GemSetCheck");
                $.CreatePanel("Panel", box, "").AddClass("GemSetCheckMark");
                if (setLocked(t[0], r[0])) return;
                hand(cell);
                cell.SetPanelEvent("onactivate", () => {
                    if (!setOff(t[0], r[0])) setView(t[0] + r[0], !view[t[0] + r[0]]);
                });
            });
        });
    }
    function pickTab(key) {
        if (key === shownTabKey()) return;
        try {
            $.DispatchEvent("Activated", key === "mmr" ? gemTab : nativeTabs[key === "my" ? 1 : 2], "mouse");
        } catch (e) {
            error("Couldn't open the tab", e);
        }
    }
    function openSettings(on) {
        if (on && valid(settingsButton)) makeSetPane();
        if (!valid(setPane)) return;
        setOpen = !!on;
        if (setOpen) {
            setShownId = detailsBuildId();
            syncHealthAt = 0;
        }
        if (setOpen) holdPane();
        show(setPane, setOpen);
        drawPane();
        drawSync();
        life.schedule(0.0, placeSettings);
    }
    function watchSettings() {
        if (!setOpen) return;
        const id = detailsBuildId();
        if (id && !setShownId) {
            setShownId = id;
            return;
        }
        if (id && id !== setShownId) openSettings(false);
    }
    function fitSetPane() {
        try {
            const holder = setPane.GetParent();
            const sc = holder.actualuiscale_x || 1;
            if (holder.actuallayoutwidth > 0) setPane.style.width = (holder.actuallayoutwidth / sc - 6).toFixed(3) + "px";
        } catch (e) {}
    }
    function drawPane() {
        if (!valid(setPane) || !setOpen) return;
        fitSetPane();
        settleSlots(child(setPane, "GemSetSplitName"), 0, undefined, paneSlotsWait());
        if (valid(syncPanel)) settleSlots(child(syncPanel, "GemSyncPre"), 0, undefined, paneSlotsWait());
        if ((setSec === "sync" && !SYNC_SET) || (setSec === "language" && !LANGUAGE_SETTING)) setSec = "appearance";
        SET_SECTIONS.forEach(s => {
            child(setPane, "GemSetNav_" + s[0]).SetHasClass("GemSetNavOn", s[0] === setSec);
            show(child(setPane, "GemSetSec_" + s[0]), s[0] === setSec);
            if (s[0] === setSec) setTitle(BuildGemI18n.t(s[2] || s[1]));
        });
        settleSlots(child(setPane, "GemSetTitle"), 0, undefined, paneSlotsWait());
        const tab = shownTabKey();
        SET_TABS.forEach(t => {
            child(setPane, "GemSetHead_" + t[0]).SetHasClass("GemSetHeadOn", t[0] === tab);
            SET_ROWS.forEach(r => {
                const cell = child(setPane, "GemSetCell_" + t[0] + r[0]);
                const locked = setLocked(t[0], r[0]);
                cell.SetHasClass("GemSetCheckOn", locked || !!view[t[0] + r[0]]);
                cell.SetHasClass("GemSetCheckLocked", locked);
                cell.SetHasClass("GemSetCheckOff", setOff(t[0], r[0]));
            });
        });
        child(setPane, "GemSetCount_14d").SetHasClass("GemSetOptOn", !view.heroAll);
        child(setPane, "GemSetCount_all").SetHasClass("GemSetOptOn", !!view.heroAll);
        child(setPane, "GemSetNight_14d").SetHasClass("GemSetOptOn", !view.nightAll);
        child(setPane, "GemSetNight_all").SetHasClass("GemSetOptOn", !!view.nightAll);
        child(setPane, "GemSetPreview_off").SetHasClass("GemSetOptOn", !view.previewNotes);
        child(setPane, "GemSetPreview_on").SetHasClass("GemSetOptOn", !!view.previewNotes);
        child(setPane, "GemSetSplit_off").SetHasClass("GemSetOptOn", !view.mySplit);
        child(setPane, "GemSetSplit_on").SetHasClass("GemSetOptOn", !!view.mySplit);
        child(setPane, "GemSetAbility_off").SetHasClass("GemSetOptOn", !view.mmrAbility);
        child(setPane, "GemSetAbility_on").SetHasClass("GemSetOptOn", !!view.mmrAbility);
        child(setPane, "GemSetNotes_off").SetHasClass("GemSetOptOn", !view.mmrNotes);
        child(setPane, "GemSetNotes_on").SetHasClass("GemSetOptOn", !!view.mmrNotes);
        child(setPane, "GemSetWhole_off").SetHasClass("GemSetOptOn", !view.wholeCats);
        child(setPane, "GemSetWhole_on").SetHasClass("GemSetOptOn", !!view.wholeCats);
        child(setPane, "GemSetAuto_off").SetHasClass("GemSetOptOn", !view.autoUpdate);
        child(setPane, "GemSetAuto_on").SetHasClass("GemSetOptOn", !!view.autoUpdate);
        langRows.forEach(r => {
            if (valid(r.row)) r.row.SetHasClass("GemSetOptOn", r.name === (view.lang || "english"));
        });
        if (setSec === "language")
            life.schedule(0.0, () => {
                fitLangChoice();
                settleLang();
            });
        ["off", "on", "change"].forEach(mode => {
            child(setPane, "GemSetQueue_" + mode).SetHasClass("GemSetOptOn", requeueMode() === mode);
        });
        life.schedule(0.0, fitSetChoice);
        child(setPane, "GemSetAboutName").text = BuildGemI18n.t("settings.about.nameVersion", { version: String(DATA.release || "") });
        const note = child(setPane, "GemSetAboutNote");
        note.text = versionSaid || "";
        show(note, !!versionSaid);
        note.SetHasClass("GemVersionRequired", versionRequired);
        if (setSec === "about") settleAbout();
    }
    const CREDITS = {
        "slot:blackmore": ["blackmore.academy", "https://blackmore.academy/"],
        "slot:deadlockApi": ["deadlock-api.com", "https://deadlock-api.com/"],
        "slot:edl": ["EDL.GG", "https://edl.gg/"],
        "slot:liquipedia": ["Liquipedia", "https://liquipedia.net/deadlock/"]
    };
    function aboutRows() {
        return [
            ["report", linked(MOD_URL, "GameBanana")],
            ["email", copyable(CONTACT)],
            ["site", siteLinks()]
        ];
    }
    function siteLinks() {
        const to = {
            "slot:builds": [SITE_URL, "builds.blackmore.academy"],
            "slot:home": ["https://blackmore.academy/", "blackmore.academy"]
        };
        return BuildGemI18n.parts("settings.about.sites")
            .map(p => {
                if (typeof p === "string") return escapeHtml(p);
                return to[p.token] ? linked(to[p.token][0], to[p.token][1]) : "";
            })
            .join("");
    }
    function creditHtml() {
        return BuildGemI18n.parts("settings.about.credit")
            .map(p => {
                const to = CREDITS[p.token];
                if (!to) return typeof p === "string" ? escapeHtml(p) : "";
                return "<a href=\"event:ExternalBrowserGoToURL('" + to[1] + '\')"><font color="#BDB4A6">' + to[0] + "</font></a>";
            })
            .join("");
    }
    function drawAbout() {
        child(setPane, "GemSetAboutBy").text = BuildGemI18n.t("settings.about.by");
        giveSheet(child(setPane, "GemSetAboutLines"), "GemSetAboutLines");
        aboutRows().forEach(r => {
            child(setPane, "GemSetAboutName_" + r[0]).text = BuildGemI18n.t("settings.about." + r[0]);
            setHtml(child(setPane, "GemSetAbout_" + r[0]), r[1], true);
        });
        setHtml(child(setPane, "GemSetAbout_credit"), creditHtml(), true);
    }
    const COPIED_S = 2;
    let copiedAt = 0;
    function copyContact(host) {
        $.DispatchEvent("CopyStringToClipboard", CONTACT, host);
        const word = child(setPane, "GemSetAboutCopied");
        const n = ++copiedAt;
        host.AddClass("GemCopied");
        show(word, true);
        life.schedule(COPIED_S, () => {
            if (n !== copiedAt) return;
            if (valid(host)) host.RemoveClass("GemCopied");
            if (valid(word)) show(word, false);
        });
    }
    function settleAbout() {
        aboutRows().forEach(r => {
            settleSlots(child(setPane, "GemSetAbout_" + r[0]), 0);
        });
    }
    const FIT_FRAMES = 60;
    function xIn(p, top) {
        let x = 0;
        while (valid(p) && p !== top) {
            x += p.actualxoffset;
            p = p.GetParent();
        }
        return x;
    }
    function laidOut(p) {
        return valid(p) && p.actuallayoutwidth > 0 && p.actuallayoutwidth < 100000;
    }
    function fitSetChoice() {
        if (!valid(setPane)) return;
        const sec = child(setPane, "GemSetSec_appearance");
        const choices = [
            child(setPane, "GemSetPreview"),
            child(setPane, "GemSetCount"),
            child(setPane, "GemSetNight"),
            child(setPane, "GemSetSplit"),
            child(setPane, "GemSetAbility"),
            child(setPane, "GemSetNotes"),
            child(setPane, "GemSetWhole"),
            child(setPane, "GemSetAuto"),
            child(setPane, "GemSetQueue"),
            child(syncPanel, "GemSyncChoice"),
            child(syncPanel, "GemPrivChoice")
        ].filter(valid);
        const first = choices[0];
        if (!first) return;
        const key = String(setPane.actualuiscale_x);
        let halves = [];
        let thirds = [];
        if (first.gemFitFor === key || !(setPane.actualuiscale_x > 0)) return;
        first.gemFitFor = key;
        choices.forEach(c => {
            for (let i = 0; i < c.GetChildCount(); i++) (c.GetChildCount() === 3 ? thirds : halves).push(c.GetChild(i));
        });
        halves.concat(thirds).forEach(o => {
            o.style.width = "fit-children";
        });
        if (setSec !== "appearance") sec.AddClass("GemSetFitting");
        const myBox = child(setPane, "GemSetHead_my").GetChild(0);
        const mmrBox = child(setPane, "GemSetHead_mmr").GetChild(0);
        const done = paneSlotsWait();
        (function measure(left) {
            life.schedule(0.0, () => {
                if (!valid(setPane)) return;
                const ready = laidOut(halves[0]) && laidOut(myBox) && laidOut(mmrBox);
                if (!ready && left > 0) {
                    measure(left - 1);
                    return;
                }
                sec.RemoveClass("GemSetFitting");
                done();
                if (!ready) {
                    first.gemFitFor = "";
                    return;
                }
                let most = 0;
                const sc = setPane.actualuiscale_x || 1;
                halves = halves.filter(valid);
                halves.filter(laidOut).forEach(o => {
                    most = Math.max(most, o.actuallayoutwidth);
                });
                const litLeft = xIn(halves[0], sec);
                const boxLeft = xIn(myBox, sec);
                const boxRight = xIn(mmrBox, sec) + mmrBox.actuallayoutwidth;
                const span = (boxRight + (boxLeft - litLeft) - litLeft) / 2;
                const whole = Math.floor(Math.max(most, span));
                const w = (whole - 0.01) / sc;
                halves.forEach(o => {
                    o.style.width = w.toFixed(4) + "px";
                });
                let most3 = 0;
                thirds = thirds.filter(valid);
                thirds.filter(laidOut).forEach(o => {
                    most3 = Math.max(most3, o.actuallayoutwidth);
                });
                let t = Math.floor((2 * whole) / 3);
                let last = 2 * whole - 2 * t;
                if (most3 > t) {
                    t = Math.ceil(most3);
                    last = t;
                }
                thirds.forEach((o, i) => {
                    o.style.width = (((i === thirds.length - 1 ? last : t) - 0.01) / sc).toFixed(4) + "px";
                });
            });
        })(FIT_FRAMES);
    }
    let langRows = [];
    function langOptHtml(l) {
        return escapeHtml(l.label || l.native || l.name) + (l.machine ? " " + slotHtml("mt") : "");
    }
    function makeLangRows() {
        langRows = [];
        const box = child(setPane, "GemSetLangList");
        giveSheet(box, "GemSetLangList");
        BuildGemI18n.languages().forEach(l => {
            const opt = $.CreatePanel("Panel", box, "");
            opt.AddClass("GemSetOpt");
            opt.AddClass("GemSetLangOpt");
            const label = $.CreatePanel("Label", opt, "", { html: "true" });
            label.hittest = false;
            setHtml(label, langOptHtml(l), false);
            hand(opt);
            opt.SetPanelEvent("onactivate", () => {
                pickLang(l.name);
            });
            langRows.push({ name: l.name, row: opt, label });
        });
        drawLangNote();
    }
    function drawLangNote() {
        const box = child(setPane, "GemSetLangNote");
        if (!valid(box)) return;
        giveSheet(box, "GemSetLangNote");
        let html = "";
        BuildGemI18n.parts("settings.language.note").forEach(p => {
            if (typeof p === "string") html += brightened(p);
            else if (p.token === "slot:machine") html += slotHtml("mt");
            else if (p.token === "slot:about")
                html +=
                    "<a href=\"event:Activated('GemSetNav_about','mouse')\"><font color=\"#FFEFD7\">" +
                    escapeHtml(BuildGemI18n.t("settings.nav.about")) +
                    "</font></a>";
        });
        let label = box.FindChild("GemSetLangNoteText");
        if (!valid(label)) {
            label = $.CreatePanel("Label", box, "GemSetLangNoteText", { html: "true" });
            label.hittest = true;
            label.AddClass("GemRichText");
        }
        setHtml(label, html, true);
    }
    function settleLang() {
        langRows.forEach(r => {
            if (valid(r.label)) settleSlots(r.label, 0);
        });
        if (valid(setPane)) {
            const n = child(setPane, "GemSetLangNoteText");
            if (valid(n)) settleSlots(n, 0);
        }
    }
    function fitLangChoice() {
        const opts = langRows.map(r => r.row).filter(valid);
        if (!opts.length) return;
        const first = opts[0];
        const key = String(first.actualuiscale_x);
        if (first.gemFitFor === key || !(first.actualuiscale_x > 0)) return;
        first.gemFitFor = key;
        opts.forEach(o => {
            o.style.width = "fit-children";
        });
        life.schedule(0.0, () => {
            let most = 0;
            const sc = first.actualuiscale_x || 1;
            opts.filter(valid).forEach(o => {
                most = Math.max(most, o.actuallayoutwidth / (o.actualuiscale_x || 1));
            });
            if (most > 0) {
                const w = (Math.ceil(most * sc) + 0.01) / sc;
                opts.filter(valid).forEach(o => {
                    o.style.width = w.toFixed(4) + "px";
                });
            }
        });
    }
    function pickLang(name) {
        if ((view.lang || "english") === name) return;
        setLang(name);
        try {
            memoryPanel.SetAttributeString("build_gem_open_settings", "language");
        } catch (e) {}
        const id = browserHeroId();
        if (id > 0) openForHero(id);
        else drawPane();
    }
    function openPendingSettings() {
        let sec = "";
        try {
            sec = memoryPanel.GetAttributeString("build_gem_open_settings", "");
            memoryPanel.SetAttributeString("build_gem_open_settings", "");
        } catch (e) {}
        if (sec !== "language") return;
        setSec = "language";
        openSettings(true);
    }
    function setLang(name) {
        const lang = cleanView({ lang: name }).lang;
        if (view.lang === lang) return;
        view.lang = lang;
        keepView();
        BuildGemI18n.store(popup, langInUse());
        chipsTouched = true;
        saveChips();
    }
    function setView(key, on, also) {
        view[key] = !!on;
        if (also)
            Object.keys(also).forEach(k => {
                view[k] = !!also[k];
            });
        keepView();
        if (key === "wholeCats") applyWhole(true);
        if (key === "autoUpdate") applyAutoUpdate();
        if (key === "autoRequeue") applyAutoRequeue();
        drawPane();
        chipsTouched = true;
        saveChips();
        linesStale();
        stockChanged();
        listChanged();
        drawAgain();
        if (key === "mySplit") mySplitSwitched(on);
    }
    function placeSettings() {
        let key;
        if (!valid(settingsButton)) return;
        try {
            const foot = settingsButton.GetParent();
            const sc = foot.actualuiscale_y || 1;
            const H = foot.actuallayoutheight;
            const frame = settingsButton.GetChild(0);
            if (!(H > 0) || !(settingsButton.actuallayoutwidth > 0)) return;
            key = H + ":" + sc + ":" + Math.round(settingsButton.actuallayoutwidth);
            if (settingsButton.gemPlaced === key) return;
            settingsButton.gemPlaced = key;
            const c = Math.round(2.6 * sc);
            const frameH = ((H - 2 * c - 0.3) / sc).toFixed(4) + "px";
            const frameTop = (c / sc).toFixed(4) + "px";
            frame.style.height = frameH;
            frame.style.marginTop = frameTop;
            const newer = child(footer, "GemNewer");
            const newerFrame = valid(newer) ? newer.GetChild(0) : null;
            if (valid(newerFrame)) {
                newerFrame.style.height = frameH;
                newerFrame.style.marginTop = frameTop;
            }
            const text = settingsButton.GetChild(1);
            const cog = settingsButton.GetChild(2);
            const inset = Math.round(6.4904 * sc);
            const box = 2 * Math.round((9.0865 * sc) / 2);
            const top = Math.round((H - box) / 2);
            const extra =
                sc <= 4 / 3
                    ? 1.5 - 0.75 * sc
                    : sc <= 1.5407
                      ? (0.5 * (1.5407 - sc)) / (1.5407 - 4 / 3)
                      : -Math.min(1, (sc - 1.5407) / (2 - 1.5407));
            const was = inset + extra;
            let pad = was;
            if (Math.abs(pad - Math.round(pad)) >= 0.05) pad = Math.round(pad);
            text.style.paddingLeft = (pad / sc).toFixed(4) + "px";
            const newerText = valid(newer) ? newer.GetChild(1) : null;
            if (valid(newerText)) {
                newerText.style.paddingLeft = (pad / sc).toFixed(4) + "px";
                newerText.style.paddingRight = (pad / sc).toFixed(4) + "px";
            }
            if (pad !== was || text.gemPadRight) {
                const right = valid(popup) && popup.BHasClass("GemRes1080") ? 17.82 : BuildGemRes.snapPad(18.82, sc);
                text.style.paddingRight = (right - (pad - was) / sc).toFixed(4) + "px";
                text.gemPadRight = true;
            }
            cog.style.width = ((box - 0.01) / sc).toFixed(4) + "px";
            cog.style.height = ((box - 0.01) / sc).toFixed(4) + "px";
            cog.style.marginTop = (top / sc).toFixed(4) + "px";
            cog.style.marginRight = (inset / sc).toFixed(4) + "px";
            key = sc.toFixed(5) + "/" + H;
            if (settingsButton.gemMeasuredFor !== key) {
                settingsButton.gemMeasuredFor = key;
                settingsButton.gemMeasures = 0;
            }
            if (settingsButton.gemMeasures < 5) {
                settingsButton.gemMeasures++;
                text.AddClass("GemSettingsMeasure");
                life.schedule(0.0, () => {
                    if (valid(text)) text.RemoveClass("GemSettingsMeasure");
                });
            }
        } catch (e) {}
    }
    function drawSync() {
        if (!valid(syncPanel) || !setOpen) return;
        drawPane();
        if (!SYNC_SET || setSec !== "sync") return;
        drawParagraphs();
        const now = Date.now();
        if (syncOn() && healthDue(now)) askSyncHealth();
        let v = syncView(syncStatusNow(), syncGateNow(), now);
        if (!syncOn()) v = { checked: v.checked, disabled: true, busy: false, line: SYNC_WORDS.noServer };
        const locked = syncBoxLocked(v);
        const group = child(syncPanel, "GemSyncGroup");
        group.SetHasClass("GemSyncLocked", locked);
        group.hittestchildren = !locked;
        const s = syncShown(v, syncPressed, syncGateNow(), now);
        syncPressed = s.pressed;
        drawChoice("GemSync", s.checked, false);
        const syncIsOn = v.checked && !s.pressed;
        const scanOff = !syncIsOn || v.busy || v.disabled;
        syncPanel.SetHasClass("GemSyncScanOff", scanOff);
        child(syncPanel, "GemSyncScanButton").hittest = !scanOff;
        child(syncPanel, "GemSyncScanLine").SetHasClass("GemSyncDepOff", !syncIsOn && !locked);
        let pv = syncPrivView(syncPrivNow(), syncStatusNow(), syncGateNow(), now);
        if (!syncOn()) pv = { checked: pv.checked, disabled: true, busy: false, line: SYNC_WORDS.noServer };
        const ps = syncShown(pv, privPressed, syncGateNow(), now);
        privPressed = ps.pressed;
        drawChoice("GemPriv", ps.checked, pv.disabled && syncIsOn && !locked);
        child(syncPanel, "GemPrivLine").SetHasClass("GemSyncDepOff", !syncIsOn && !locked);
        const st = privSaid(syncStatusLine(v, syncStatusNow()), pv, now, privNeedAt);
        drawStatus(st);
        const gate = syncGateNow();
        const h = gate && gate.health;
        const due = [];
        if (syncOn()) due.push(syncHealthAt + HEALTH_ASK_MS + 50);
        if (h && h.at) due.push(h.at + HEALTH_TRUST_MS + 50);
        if (syncPressed && syncPressed.at) due.push(syncPressed.at + PRESS_HOLD_MS + 50);
        if (privPressed && privPressed.at) due.push(privPressed.at + PRESS_HOLD_MS + 50);
        if (privNeedAt) due.push(privNeedAt + 4050);
        const againAt = st.text === SYNC_WORDS.noServer ? unreachedAgainAt(now) : 0;
        if (againAt > now) due.push(now + ((againAt - now) % 1000) + 20);
        const next = Math.min.apply(
            null,
            due.filter(t => t > now)
        );
        if (next < Infinity) after("sync draw", next - now, drawSync);
    }
    function drawParagraphs() {
        const box = child(syncPanel, "GemSyncBlock");
        const paras = SYNC_WORDS.paragraphs();
        if (!valid(box)) return;
        paras.forEach((words, i) => {
            let p = child(syncPanel, "GemSyncBlock" + i);
            if (!valid(p)) {
                p = $.CreatePanel("Panel", box, "GemSyncBlock" + i);
                p.AddClass("GemSyncBlockLine");
            }
            if (
                drawRich(p, words, (l, text) => {
                    setHtml(l, siteLinked(text), true);
                })
            )
                return;
            for (let k = 0; k < p.GetChildCount(); k++) {
                const c = p.GetChild(k);
                if (c.paneltype === "Label") drawSlots(c, 0);
                else for (let j = 0; j < c.GetChildCount(); j++) if (c.GetChild(j).paneltype === "Label") drawSlots(c.GetChild(j), 0);
            }
        });
    }
    function drawChoice(pre, on, off) {
        child(syncPanel, pre + "Opt_on").SetHasClass("GemSetOptOn", on);
        child(syncPanel, pre + "Opt_off").SetHasClass("GemSetOptOn", !on);
        child(syncPanel, pre === "GemSync" ? "GemSyncLine" : "GemPrivLine").SetHasClass("GemSetLineOff", off);
    }
    function unreachedAgainAt(now) {
        if (syncOn()) return syncHealthAt ? syncHealthAt + HEALTH_ASK_MS : 0;
        return pageAgain.at > now ? pageAgain.at : 0;
    }
    function drawStatus(s) {
        const strip = child(syncPanel, "GemSyncStatus");
        const label = child(syncPanel, "GemSyncStatusText");
        const w = SYNC_WORDS;
        const now = Date.now();
        const text = s.text;
        let shown = text;
        const leave = child(syncPanel, "GemSyncStatusLeave");
        if (text === w.noServer) {
            const wait = retryWait(unreachedAgainAt(now));
            shown = BuildGemI18n.t("syncpage.band.noServer", { host: relayHost, wait: wait.wait, n: wait.n });
        }
        const html = brightened(shown);
        if (label.gemHtml !== html) {
            label.html = true;
            label.text = html;
            label.gemHtml = html;
        }
        if (valid(leave)) leave.SetHasClass("GemShown", text === w.party);
        if (valid(child(syncPanel, "GemSyncStatusArrow"))) child(syncPanel, "GemSyncStatusArrow").SetHasClass("GemShown", text === w.party);
        syncPanel.SetHasClass("GemSyncSaying", s.tone !== "idle");
        strip.SetHasClass("GemSyncStatusLoad", s.tone === "load");
        strip.SetHasClass("GemSyncStatusWait", s.tone === "wait");
        strip.SetHasClass("GemSyncStatusBad", s.tone === "bad");
    }
    function applyActive() {
        gemTab.SetHasClass("GemTabOn", active);
        fitHost();
        if (active) life.schedule(0.0, fitToolbar);
        if (footer.GetParent() !== (active ? host : stockFoot)) footer.SetParent(active ? host : stockFoot);
        show(stockFoot, !active);
        if (valid(pageNote) && pageNote.GetParent() !== (active ? host : stockHead)) {
            pageNote.SetParent(active ? host : stockHead);
            if (active && valid(listPanel)) host.MoveChildBefore(pageNote, listPanel);
            if (!active && valid(myBar)) stockHead.MoveChildBefore(pageNote, myBar);
        }
        life.schedule(0.0, () => {
            placePageNote();
            placeStockHead();
        });
        show(host, active);
        dimStockTab(1, active);
        dimStockTab(2, active);
        showStockSearch(!active);
        makeSettings();
        openPendingSettings();
        drawPane();
        drawSync();
        life.schedule(0.0, placeSettings);
    }
    function clearStockSearch() {
        try {
            const removes = [];
            for (let i = 0; i < stockTags(); i++) {
                const b = child(searchTagList.GetChild(i), "RemoveTagButton");
                if (b) removes.push(b);
            }
            if (!searchEntry.text && !removes.length) return;
            if (removes.length) {
                searchEntry.text = "";
                removes.forEach(click);
            } else $.DispatchEvent("CitadelBuildBrowserClearSearch", selector);
            for (let n = 0; n < Math.max(1, removes.length); n++) workerCall("spent");
            wasLoading = true;
        } catch (e) {
            error("Couldn't clear the search", e);
        }
    }
    function activate() {
        if (active) return;
        active = true;
        listChanged();
        const shown = detailsBuildId();
        if (shown) selectedId = shown;
        holdPublicMode();
        applyActive();
        clearStockSearch();
        remember();
        if (listStale) render("press");
        else {
            if (!KEEP_PLACE) {
                try {
                    if (listPanel.scrolloffset_y < 0 && listPanel.GetChildCount())
                        listPanel.GetChild(0).ScrollParentToMakePanelFit(1, true);
                } catch (e) {}
            }
            learnFetched();
            decorateAll();
            refreshAuthorNames();
            refreshHeads();
            fitBylines();
            prefetchVisible();
        }
    }
    function deactivate(tab) {
        if (!active) return;
        active = false;
        listChanged();
        requestSeq++;
        setLoading(0);
        hideTips();
        applyActive();
        setStatus("");
        selector.SetHasClass("ShowMyBuilds", tab === 1);
        selector.SetHasClass("ShowPublicBuilds", tab === 2);
        remember();
    }
    [1, 2].forEach(tab => {
        nativeTabs[tab].SetPanelEvent("onactivate", () => {
            switchStockTab(tab);
        });
        nativeTabs[tab].SetPanelEvent("onmouseover", () => {
            stockTabHover[tab] = true;
            dimStockTab(tab, active);
            const key = tab === 1 ? "my" : "pub";
            if (active || stockTabKey() !== key) {
                stockIntent = key;
                soon("stock lines", stockLinesOn);
            }
        });
        nativeTabs[tab].SetPanelEvent("onmouseout", () => {
            stockTabHover[tab] = false;
            dimStockTab(tab, active);
            if (stockIntent === (tab === 1 ? "my" : "pub")) stockIntent = "";
        });
        hand(nativeTabs[tab]);
    });
    function switchStockTab(tab) {
        lastTab = tab;
        const toTab = tab === 1 ? "my" : "pub";
        tabNext = toTab;
        tabNextAt = Date.now();
        if (toTab === "pub" && hero && !coverOn && !pubLoaded(hero.id) && !selector.BHasClass("BuildsLoading")) {
            try {
                coverStock(true, true);
            } catch (e) {
                error("Couldn't cover the build list", e);
            }
        }
        let plan = null;
        try {
            plan = handOverPlan(toTab);
        } catch (e) {
            error("Couldn't switch tabs", e);
            plan = null;
        }
        deactivate(tab);
        stockChanged();
        stockIntent = "";
        if (!plan) {
            try {
                let missing = false;
                for (let r = 0, n = nativeList.GetChildCount(); r < n && !missing; r++) {
                    const row = nativeList.GetChild(r);
                    missing = !row.gemLine && row.BHasClass("HeroBuildListItem") && rowOnTab(row, toTab);
                }
                if (missing) {
                    tagNativeRows(nativeRows(), toTab);
                    styleStockRows(toTab);
                }
            } catch (e) {
                error("Couldn't update the build list", e);
            }
        }
        $.DispatchEvent("CitadelBuildBrowserSetTabFilter", selector, tab);
        let handed = false;
        try {
            handed = handOver(plan);
        } catch (e) {
            error("Couldn't switch tabs", e);
            handTo = "";
        }
        if (!handed) bareStockRows();
        if (handed && plan && view.mySplit && toTab === "my" && plan.coming > 0 && plan.shown === 0 && !coverOn) {
            try {
                coverStock(true, true, true);
            } catch (e) {
                error("Couldn't cover the build list", e);
            }
        }
        if (view.mySplit) {
            try {
                drawMyBar();
                pressStockHead();
            } catch (e) {
                error("Couldn't split My Builds", e);
            }
        }
        listChanged();
        dimStockTab(1, active);
        dimStockTab(2, active);
        [0, 0.05, 0.2].forEach(t => {
            life.schedule(t, () => {
                if (alive && !active) {
                    dimStockTab(1, false);
                    dimStockTab(2, false);
                }
            });
        });
        drawPane();
    }
    let handTo = "";
    let handAt = 0;
    let handCheck = null;
    let handWitness = null;
    let handOverOff = false;
    let tabNext = "";
    let tabNextAt = 0;
    function tabComing() {
        if (tabNext && (stockTabKey() === tabNext || Date.now() - tabNextAt > HAND_WAIT_MS)) tabNext = "";
        return tabNext;
    }
    function rowNext(row, toTab) {
        if (toTab === "my" && view.mySplit)
            return BuildGemMine.inView(
                BuildGemMine.rowView({
                    my: row.BHasClass("MyBuild"),
                    fav: row.BHasClass("Favorite"),
                    valve: row.BHasClass("DefaultBuild"),
                    inUse: row.BHasClass("ActiveBuild"),
                    sync: !!row.gemSyncHidden
                }),
                myView
            );
        return rowOnTab(row, toTab);
    }
    const HAND_WAIT_MS = 500;
    function handOverPlan(toTab) {
        if (handOverOff || (!active && stockTabKey() === toTab) || selector.BHasClass("BuildsLoading")) return null;
        const rows = nativeRows();
        if (!rows.length) return null;
        const ids = askRowIds(rows);
        if (ids.some(id => !id)) return null;
        const all = rows.map((r, j) => ({ author: r.author, from: r.panel, id: ids[j], first: r.panel.BHasClass("DefaultBuild") ? 0 : 1 }));
        if (hero) {
            learnFetched();
            const listed = {};
            ids.forEach(id => {
                listed[id] = true;
            });
            hero.builds.forEach(b => {
                if (cachedIds[b.id] && !listed[b.id]) {
                    listed[b.id] = true;
                    all.push({ author: String(b.a), from: null, id: b.id, first: 1, coming: true });
                }
            });
        }
        const order = all.map((x, k) => k).sort((x, y) => all[x].first - all[y].first || all[x].id - all[y].id);
        return { toTab, rows, all, give: order.slice(0, rows.length), count: rows.length, coming: all.length - rows.length };
    }
    function handOver(plan) {
        if (!plan) return false;
        const rows = plan.rows;
        const all = plan.all;
        let shown = 0;
        const ahead = [];
        all.forEach(x => {
            x.next = x.coming ? plan.toTab === "pub" : rowNext(x.from, plan.toTab);
            x.place = x.next && !x.coming ? shown++ : -1;
        });
        plan.shown = shown;
        for (let p = 0; p < rows.length; p++) {
            const x = all[plan.give[p]];
            ahead.push({ panel: rows[p].panel, author: x.author, next: x.next, from: x.from, place: x.place, coming: !!x.coming });
        }
        const toView = plan.toTab === "my" && !!view.mySplit;
        ahead.forEach(r => {
            if (!r.panel.gemSyncOwned) {
                if (!toView) return;
                r.panel.gemSyncOwned = true;
                ownedRows.push(r.panel);
            }
            const want = r.next ? "visible" : "collapse";
            if (r.panel.gemVis !== want) {
                r.panel.gemVis = want;
                try {
                    r.panel.style.visibility = want;
                } catch (e) {}
            }
        });
        const sight = handView(shown + plan.coming);
        const inView = ahead.filter(r => r.next && (r.coming || (r.place >= sight[0] && r.place <= sight[1])));
        handWitness = inView.filter(r => rowInfo(r.panel).author !== r.author).map(r => ({ panel: r.panel, was: rowInfo(r.panel).author }));
        handTo = handWitness.length ? plan.toTab : "";
        handAt = Date.now();
        tagNativeRows(inView, plan.toTab);
        inView.forEach(r => {
            if (r.coming) return;
            r.panel.gemZebra = r.place % 2;
            hookStockRow(r.panel);
            styleStockRow(r.panel, r.place % 2, true, r.from);
        });
        handCheck = {
            count: plan.count,
            rows: inView.map(r => ({ panel: r.panel, author: r.author }))
        };
        return true;
    }
    function handView(count) {
        let pitch = 0;
        const height = nativeList.actuallayoutheight;
        for (let i = 0, n = nativeList.GetChildCount(); i < n && !pitch; i++) {
            const row = nativeList.GetChild(i);
            if (!row.visible || !(row.actuallayoutheight > 0) || !row.BHasClass("HeroBuildListItem")) continue;
            pitch = row.actuallayoutheight;
        }
        if (!(pitch > 0 && height > 0)) return [0, count];
        const fits = Math.ceil(height / pitch) + 1;
        let first = Math.floor(Math.max(0, -nativeList.scrolloffset_y) / pitch);
        first = Math.max(0, Math.min(first, count - fits));
        return [first - 2, first + fits + 1];
    }
    function handPending() {
        if (!handTo) return false;
        const late = Date.now() - handAt > HAND_WAIT_MS;
        if (late || handWitness.some(w => !valid(w.panel) || rowInfo(w.panel).author !== w.was)) {
            handTo = "";
            handWitness = null;
            if (late) listChanged();
        }
        return !!handTo;
    }
    function checkHandOver() {
        if (!handCheck) return;
        const missed = handCheck.rows.filter(r => valid(r.panel) && r.panel.visible && rowInfo(r.panel).author !== r.author).length;
        const count = nativeRows().length;
        const grew = count !== handCheck.count;
        if (missed && !grew) handOverOff = true;
        handCheck = null;
    }

    const WORKER_LAYOUT = "s2r://panorama/layout/ql_better_builds/worker.vxml_c";
    function worker() {
        if (valid(workerPanel) && !workerPanel.GetAttributeInt("qol_builds_retire", 0)) return workerPanel;
        if (!life.live()) return null;
        const stamp = String(DATA.build || "");
        const p = findChild(root, "QolBetterBuildsWorker");
        if (p && !p.GetAttributeInt("qol_builds_retire", 0) && !p.BHasClass("GemRetired")) {
            if (p.GetAttributeString("gem_worker_build", "") === stamp) {
                workerPanel = p;
                return p;
            }
            p.AddClass("GemRetired");
            try {
                p.SetAttributeString("gem_call", JSON.stringify({ cmd: "retire", args: {} }));
                $.DispatchEvent("Activated", p, "mouse");
            } catch (e) {}
            p.DeleteAsync(0);
        }
        try {
            const w = $.CreatePanel("Panel", root, "QolBetterBuildsWorker");
            w.style.visibility = "collapse";
            if (!w.BLoadLayout(WORKER_LAYOUT, false, false) || w.GetAttributeString("gem_worker_build", "") !== stamp) {
                QOL.core.panel.delete(w);
                throw Error("Could not load the Better Builds worker");
            }
            workerPanel = w;
        } catch (e) {
            error("Couldn't start the worker", e);
        }
        return workerPanel;
    }
    function workerCall(cmd, args) {
        const w = worker();
        if (!valid(w)) return null;
        try {
            w.SetAttributeString("gem_call", JSON.stringify({ cmd, args: args || {} }));
            w.SetAttributeString("gem_reply", "");
            $.DispatchEvent("Activated", w, "mouse");
            return JSON.parse(w.GetAttributeString("gem_reply", "") || "null");
        } catch (e) {
            error("The worker couldn't answer", e);
            return null;
        }
    }

    function cardHit(holder, hits, parts, line) {
        if (!valid(holder) || !hits || !valid(hits[0]) || !valid(hits[1])) return;
        const sc = Number(holder.actualuiscale_x) || 1;
        const h = holder.GetPositionWithinWindow();
        let right = 0;
        const reach = function (p, cap) {
            if (!valid(p) || !(p.actuallayoutwidth > 0) || !p.visible) return;
            const x = p.GetPositionWithinWindow().x - h.x;
            let w = p.actuallayoutwidth;
            if (!(x < 100000)) return;
            if (p.paneltype === "Label" && p.contentwidth > 0) w = Math.min(w, p.contentwidth);
            let end = x + w;
            if (cap > 0) end = Math.min(end, cap);
            right = Math.max(right, end);
        };
        (parts || []).forEach(p => {
            reach(p, 0);
        });
        const top = right;
        right = 0;
        let split = 0;
        if (valid(line)) {
            const lp = line.GetPositionWithinWindow();
            const cap = lp.x - h.x + line.actuallayoutwidth;
            split = lp.y - h.y;
            for (let i = 0; i < line.GetChildCount(); i++) if (!line.GetChild(i).BHasClass("GemCardHit")) reach(line.GetChild(i), cap);
        }
        if (!(split > 0 && split < 100000)) return;
        const height = holder.actuallayoutheight;
        if (!(height > split)) return;
        const share = Math.round((split / height) * 1000) / 10;
        const put = function (hb, w, h, bottom) {
            const key = Math.round(w * 10) + "/" + h;
            if (hb.gemHitKey === key) return;
            hb.gemHitKey = key;
            hb.style.width = w + "px";
            hb.style.height = h + "%";
            if (bottom) hb.style.verticalAlign = "bottom";
        };
        if (top > 0) put(hits[0], top / sc + 2, share, false);
        if (right > 0) put(hits[1], right / sc + 2, Math.round((100 - share) * 10) / 10, true);
    }
    function hushCard() {
        cardWant++;
        if (cardOn) {
            cardHush = cardAt;
            hideCard();
        }
    }
    function select(build, confirm = false) {
        if (!life.live() || !active) return;
        hushCard();
        openSettings(false);
        const seq = ++requestSeq;
        const t0 = Date.now();
        const id = build.id;
        const before = selectedId;
        let checkedAt = 0;
        picked = true;
        let asked = !cachedIds[id] && !stock[id];
        selectedId = id;
        setStatus("");
        setLoading(0);
        const gone = function () {
            selectedId = before;
            decorateAll();
            pickFailed(BuildGemI18n.t("browser.veil.gone"), BuildGemI18n.t("browser.status.gone", { build: "{build}" }), build);
        };
        if (asked && (missingIds[id] || learnMissing([id])[id])) {
            gone();
            return;
        }
        decorateAll();
        holdPublicMode();

        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", selector, id, 0);
        } catch (e) {}
        const fetchFor = function () {
            if (workerCall("fetch", { ids: [id], pri: 0 })) return true;
            setLoading(0);
            setStatus(BuildGemI18n.t("browser.status.loadFailed", { build: "{build}" }), true, build);
            return false;
        };
        if (asked && !fetchFor()) return;
        function poll() {
            if (!active || seq !== requestSeq || selectedId !== id || !life.live()) return;
            if (detailsBuildId() === id) {
                noteCached(id);
                if (loadingId) setLoading(0);
                if (confirm) {
                    try {
                        $.DispatchEvent("CitadelBuildBrowserPopupConfirmBuild", selector);
                    } catch (e) {
                        error("Couldn't set as active build", e);
                        setStatus(BuildGemI18n.t("browser.status.useFailed", { build: "{build}" }), true, build);
                    }
                }
                return;
            }
            const elapsed = Date.now() - t0;
            if (!asked && elapsed > CACHED_WAIT_MS) {
                asked = true;
                if (!fetchFor()) return;
            }
            if (asked && elapsed - checkedAt > 100) {
                checkedAt = elapsed;
                if (learnMissing([id])[id]) {
                    gone();
                    return;
                }
            }
            if (elapsed > VEIL_AFTER_MS && loadingId !== id) setLoading(id);
            if (elapsed > SHOW_TIMEOUT_MS) {
                pickFailed(BuildGemI18n.t("browser.veil.failed"), BuildGemI18n.t("browser.status.loadFailed", { build: "{build}" }), build);
                return;
            }
            if (asked) $.DispatchEvent("CitadelBuildBrowserSelectBuild", selector, id, 0);
            life.schedule(0.05, poll);
        }
        poll();
    }

    let veil = null;
    let veilNoticeSeq = 0;
    const VEIL_NOTICE_SECONDS = 3.5;
    function emptyDetails(on) {
        const info = child(details, "BuildInfo");
        if (!valid(info)) return false;
        info.style.opacity = on ? "0" : null;
        return !!on;
    }
    function hideVeil() {
        emptyDetails(false);
        show(veil, false);
        veil.RemoveClass("GemVeilNotice");
    }
    function veilOver(text, build) {
        if (!valid(veil)) {
            veil = life.own($.CreatePanelWithCurrentContext(main));
            veil.BLoadLayoutSnippet("GemVeil");
        }
        const scale = veil.actualuiscale_x || main.actualuiscale_x || 1;
        veil.style.width = Math.round(details.actuallayoutwidth / scale) + "px";
        child(veil, "GemVeilText").text = text || "";
        const named = !!(text && build);
        child(veil, "GemVeilName").text = named ? build.n : "";
        child(veil, "GemVeilId").text = named ? String(build.id) : "";
        child(veil, "GemVeilName").style.maxWidth = VEIL_NAME_UNCUT;
        veil.SetHasClass("GemVeilNamed", named);
        veil.SetHasClass("GemVeilLoading", !text);
        veil.SetHasClass("GemVeilEmpty", emptyDetails(true));
        show(veil, true);
    }
    function setLoading(id) {
        const was = loadingId;
        loadingId = id;
        veilNoticeSeq++;
        if (was && rowPanels[was] && hero)
            hero.builds.forEach(b => {
                if (b.id === was) decorateRow(b);
            });
        if (id && hero)
            hero.builds.forEach(b => {
                if (b.id === id) decorateRow(b);
            });
        if (id) {
            veilOver("");
            veil.RemoveClass("GemVeilNotice");
        } else if (valid(veil)) hideVeil();
    }
    function pickFailed(text, barText, build) {
        setLoading(0);
        setStatus(barText, true, build);
        veilOver(text, build);
        veil.AddClass("GemVeilNotice");
        const seq = veilNoticeSeq;
        fitVeilName(seq, 0);
        life.schedule(VEIL_NOTICE_SECONDS, () => {
            if (alive && seq === veilNoticeSeq && valid(veil)) hideVeil();
        });
    }
    const VEIL_NAME_ROOM = 0.9;
    const VEIL_NAME_UNCUT = "4000px";
    function fitVeilName(seq, tries) {
        life.schedule(0.0, () => {
            if (!alive || seq !== veilNoticeSeq || !valid(veil)) return;
            const name = child(veil, "GemVeilName");
            const id = child(veil, "GemVeilId");
            if (!valid(name) || !valid(id)) return;
            if (!(name.actuallayoutwidth > 0 && id.actuallayoutwidth > 0 && veil.actuallayoutwidth > 0)) {
                if (tries < 10) fitVeilName(seq, tries + 1);
                return;
            }
            const scale = veil.actualuiscale_x || 1;
            const room = veil.actuallayoutwidth * VEIL_NAME_ROOM - id.actuallayoutwidth - VEIL_ID_GAP * scale;
            if (name.actuallayoutwidth > room) name.style.maxWidth = Math.max(40, Math.floor(room / scale)) + "px";
        });
    }
    const VEIL_ID_GAP = 4;

    let hovered = 0;
    function hoverRow(build) {
        hovered = build.id;
        if (cachedIds[build.id] || stock[build.id] || missingIds[build.id]) return;
        life.schedule(HOVER_SECONDS, () => {
            if (alive && hovered === build.id && !cachedIds[build.id]) workerCall("fetch", { ids: [build.id], pri: 2 });
        });
    }
    function rowsInView() {
        const a = listPanel.GetChild(0);
        const b = listPanel.GetChild(1);
        const pitch = valid(a) && valid(b) ? b.actualyoffset - a.actualyoffset : 0;
        if (!(pitch > 0) || !(listPanel.actuallayoutheight > 0)) return null;
        return { from: Math.max(0, Math.floor(-listPanel.scrolloffset_y / pitch)), count: Math.ceil(listPanel.actuallayoutheight / pitch) };
    }
    function scrolledDown() {
        try {
            return listPanel.scrolloffset_y < -1;
        } catch (e) {
            return false;
        }
    }
    let prefetchedFrom = -1;
    function prefetchVisible() {
        if (!active || !hero || !hero.builds.length) return;
        const view = rowsInView();
        let builds = shownBuilds.filter(b => !isGone(b.id));
        builds = view ? builds.slice(view.from, view.from + view.count + PREFETCH_BELOW) : builds.slice(0, PREFETCH_ROWS);
        prefetchedFrom = view ? view.from : 0;
        if (!view) prefetchedFrom = -1;
        workerCall("drop", { pri: 3 });
        const ids = builds.map(b => b.id).filter(id => !cachedIds[id] && !stock[id] && !missingIds[id]);
        if (ids.length) workerCall("fetch", { ids, pri: 3 });
    }
    function learnFetched() {
        if (!hero) return;
        const ask = hero.builds.map(b => b.id).filter(id => !cachedIds[id]);
        if (!ask.length) return;
        const got = workerCall("fetched", { ids: ask }) || {};
        Object.keys(got).forEach(id => {
            noteCached(Number(id));
        });
        learnMissing(ask.filter(id => !got[id] && !missingIds[id]));
    }

    function gameFavourite(id) {
        return !!(stock[id] && stock[id].fav);
    }
    function isFavourite(id) {
        const p = pendingFav[id];
        return p ? p.want : gameFavourite(id);
    }
    function toggleFavourite(build) {
        if (isGone(build.id)) {
            setStatus(BuildGemI18n.t("browser.status.gone", { build: "{build}" }), true, build);
            return;
        }
        const want = !isFavourite(build.id);
        pendingFav[build.id] = { want, at: Date.now(), build, row: !!stock[build.id], game: gameFavourite(build.id) };
        decorateRow(build);
        const job = workerCall("favourite", {
            id: build.id,
            want,
            game: stockKnown() ? gameFavourite(build.id) : null,
            cached: !!(cachedIds[build.id] || stock[build.id])
        });
        if (!job) {
            delete pendingFav[build.id];
            decorateRow(build);
            setStatus(BuildGemI18n.t(want ? "browser.status.addFailed" : "browser.status.removeFailed", { build: "{build}" }), true, build);
            return;
        }
    }
    function favouriteDone(p) {
        setStatus(BuildGemI18n.t(p.want ? "browser.status.added" : "browser.status.removed", { build: "{build}" }), false, p.build);
    }
    function settleFavourites() {
        const ids = Object.keys(pendingFav);
        if (!ids.length) return;
        const states = {};
        const t = Date.now();
        ids.forEach(key => {
            const id = Number(key);
            const p = pendingFav[key];
            if (stockMatchedAt > p.at && stockKnown() && p.game !== p.want && (stock[id] ? !!stock[id].fav === p.want : p.row && !p.want)) {
                delete pendingFav[key];
                favouriteDone(p);
                if (stock[id]) states[id] = p.want;
                return;
            }
            if (stock[id] && stockMatchedAt > p.at + 150) states[id] = !!stock[id].fav;
        });
        if (Object.keys(states).length) workerCall("game", { states, seenAt: stockMatchedAt });
        Object.keys(pendingFav).forEach(key => {
            const id = Number(key);
            const p = pendingFav[key];
            if (isGone(id)) {
                delete pendingFav[key];
                setStatus(BuildGemI18n.t("browser.status.gone", { build: "{build}" }), true, p.build);
                return;
            }
            if (t - p.at < FAVOURITE_CHECK_MS || (p.sent && !stock[id])) return;
            const job = (workerCall("favourites", { ids: [id] }) || {})[id];
            const failed = !job || job.state === "failed";
            if (!failed && (job.state === "queued" || job.state === "fetching")) return;
            if (!failed && !stock[id]) {
                if (!p.sent) favouriteDone(p);
                p.sent = true;
                return;
            }
            if (failed || (t - p.at > FAVOURITE_CONFIRM_MS && stockMatchedAt > (job.sentAt || p.at) + 150)) {
                delete pendingFav[key];
                setStatus(
                    BuildGemI18n.t(p.want ? "browser.status.addFailed" : "browser.status.removeFailed", { build: "{build}" }),
                    true,
                    p.build
                );
            }
        });
        decorateAll();
    }

    function stockKnown() {
        return !searchEntry.text && !stockTags() && !selector.BHasClass("BuildsLoading");
    }
    function matchStock(rows) {
        if (!hero || !stockKnown()) return false;
        const ids = askRowIds(rows);
        const found = {};
        rows.forEach((r, i) => {
            if (ids[i])
                found[ids[i]] = {
                    name: r.name,
                    fav: r.panel.BHasClass("Favorite"),
                    active: r.panel.BHasClass("ActiveBuild"),
                    panel: r.panel
                };
        });
        stock = found;
        stockMatchedAt = Date.now();
        Object.keys(stock).forEach(id => {
            noteCached(Number(id));
            if (stock[id].active && !activeId) activeId = Number(id);
        });
        noteSeenForSync(rows, ids);
        publishFromRows(rows, ids, localAccount());
        decorateAll();
        return true;
    }
    const MINE_KEY = "build_gem_mine";
    const MINE_FETCH_AGAIN_MS = 2000;
    const MINE_GONE_KEY = "build_gem_mine_gone";
    const mine = { state: "off", step: 0, retryAt: 0, hero: 0, ids: [], have: 0, drawnHave: 0, drawnAt: 0, askedAt: 0 };
    let myView = "favorites";
    function myShown() {
        return !!view.mySplit && !active && (tabComing() || stockTabKey()) === "my";
    }
    function keptMine() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString(MINE_KEY, "") || "null");
        } catch (e) {
            return null;
        }
    }
    function startMine(fresh) {
        if (!view.mySplit || mine.state === "asking" || mine.state === "failed") return;
        if (!fresh && keptMine()) {
            mine.state = "ready";
            fetchMine();
            return;
        }
        const account = Number(localAccount());
        if (!(account > 0)) return;
        mine.state = "asking";
        liveRequest("published", command("published", { account, fresh: !!fresh }), mineAnswered, { behind: true, quiet: true });
        updateFreshness();
    }
    function mineAnswered(data) {
        const builds = data && data.builds && data.builds.length ? data.builds : [];
        try {
            memoryPanel.SetAttributeString(MINE_KEY, JSON.stringify({ at: Date.now(), builds }));
        } catch (e) {}
        mine.state = "ready";
        mine.step = 0;
        mine.hero = 0;
        fetchMine();
        updateFreshness();
    }
    function mySplitSwitched(on) {
        if (mine.state === "failed") mine.state = "off";
        if (!on) {
            const n = liveQueue.length;
            liveQueue = liveQueue.filter(r => r.kind !== "published");
            if (liveQueue.length < n && mine.state === "asking") mine.state = "off";
        } else startMine(true);
        updateFreshness();
        soon("mine", watchMine);
    }
    function mineFailed() {
        mine.state = "failed";
        mine.retryAt =
            Date.now() + Math.round(RETRY_SECONDS[Math.min(mine.step, RETRY_SECONDS.length - 1)] * (0.85 + Math.random() * 0.3) * 1000);
        mine.step++;
        updateFreshness();
    }
    const MINE_NOTES_KEY = "build_gem_mine_notes";
    let mineHandAt = 0;
    const MINE_HAND_AGAIN_MS = 2000;
    function mineNotes() {
        try {
            const list = JSON.parse(memoryPanel.GetAttributeString(MINE_NOTES_KEY, "") || "[]");
            return Array.isArray(list) ? list : [];
        } catch (e) {
            return [];
        }
    }
    function noteMine(id, heroId) {
        const list = mineNotes().filter(n => n[0] !== id);
        list.push([id, heroId]);
        try {
            memoryPanel.SetAttributeString(MINE_NOTES_KEY, JSON.stringify(list));
        } catch (e) {}
        handMineNotes();
    }
    function handMineNotes() {
        const list = mineNotes();
        const account = String(localAccount() || "");
        if (!hasPage || !list.length || !(Number(account) > 0)) return;
        mineHandAt = Date.now();
        const r = workerCall("notes", { base: relayUrl, account, builds: list });
        if (r && !r.error) {
            try {
                memoryPanel.SetAttributeString(MINE_NOTES_KEY, "[]");
            } catch (e) {}
        }
    }
    function tickMineNotes() {
        if (Date.now() - mineHandAt >= MINE_HAND_AGAIN_MS && mineNotes().length) handMineNotes();
        if (mineNotes().length) after("mine notes", MINE_HAND_AGAIN_MS, tickMineNotes);
    }
    function goneMine(ids) {
        let kept = {};
        try {
            kept = JSON.parse(memoryPanel.GetAttributeString(MINE_GONE_KEY, "") || "{}") || {};
        } catch (e) {
            kept = {};
        }
        const said = workerCall("missing", { ids }) || {};
        let added = false;
        const out = {};
        ids.forEach(id => {
            if (said[id] && !kept[id]) {
                kept[id] = true;
                added = true;
            }
            if (kept[id]) out[id] = true;
        });
        if (added) {
            try {
                memoryPanel.SetAttributeString(MINE_GONE_KEY, JSON.stringify(kept));
            } catch (e) {}
        }
        return out;
    }
    function fetchMine() {
        if (!view.mySplit || mine.state !== "ready" || !hero) return;
        const now = Date.now();
        if (mine.hero !== hero.id) {
            const kept = keptMine();
            mine.hero = hero.id;
            mine.ids = BuildGemMine.heroIds(kept ? kept.builds : [], hero.id);
            const held0 = mine.ids.length ? workerCall("fetched", { ids: mine.ids }) || {} : {};
            mine.drawnHave = mine.ids.filter(id => held0[id]).length;
            mine.have = 0;
            mine.askedAt = 0;
        }
        if (!mine.ids.length || mine.have === mine.ids.length) return;
        if (now - mine.askedAt < MINE_FETCH_AGAIN_MS) {
            after("mine", MINE_FETCH_AGAIN_MS - (now - mine.askedAt), watchMine);
            return;
        }
        const held = workerCall("fetched", { ids: mine.ids }) || {};
        const gone = goneMine(mine.ids);
        const want = mine.ids.filter(id => !held[id] && !gone[id]);
        mine.askedAt = now;
        if (want.length) {
            workerCall("fetch", { ids: want, pri: 3 });
            after("mine", MINE_FETCH_AGAIN_MS, watchMine);
        }
    }
    function watchMine() {
        tickMineNotes();
        if (!view.mySplit) return;
        const now = Date.now();
        if (mine.state === "failed") {
            if (now >= mine.retryAt) {
                mine.state = "off";
                startMine();
            } else {
                updateFreshness();
                after("mine", Math.min(1000, mine.retryAt - now), watchMine);
            }
            return;
        }
        if (mine.state === "off") {
            startMine();
            return;
        }
        if (mine.state !== "ready" || !hero) return;
        fetchMine();
        if (!mine.ids.length) return;
        if (mine.have === mine.ids.length && (mine.fetched || 0) <= mine.drawnHave) return;
        const held = workerCall("fetched", { ids: mine.ids }) || {};
        const gone = goneMine(mine.ids);
        const fetched = mine.ids.filter(id => held[id]).length;
        mine.fetched = fetched;
        const have = mine.ids.filter(id => held[id] || gone[id]).length;
        if (have !== mine.have) {
            mine.have = have;
            updateFreshness();
        }
        if (
            BuildGemMine.redrawDue({
                have: fetched,
                drawnHave: mine.drawnHave,
                drawnAt: mine.drawnAt,
                now,
                shown: myShown() && myView === "mine"
            })
        ) {
            mine.drawnHave = fetched;
            mine.drawnAt = now;
            try {
                $.DispatchEvent("CitadelBuildBrowserSetTabFilter", selector, 1);
            } catch (e) {
                error("Couldn't split My Builds", e);
            }
        } else if (myShown() && myView === "mine" && fetched > mine.drawnHave)
            after("mine", BuildGemMine.REDRAW_GAP_MS - (now - mine.drawnAt), watchMine);
    }
    function makeMyBar() {
        if (valid(myBar)) return;
        myBar = $.CreatePanel("Panel", host, "GemMyBar");
        myBar.BLoadLayoutSnippet("GemMyBar");
        [
            ["favorites", "#Citadel_HeroBuilds_Tab_Favorites", "split.bar.favorites"],
            ["mine", "#Citadel_HeroBuilds_Tab_MyBuilds", "split.bar.myBuilds"]
        ].forEach(c => {
            const choice = child(myBar, "GemMyBar_" + c[0]);
            child(choice, "GemMyBarText_" + c[0]).text = BuildGemI18n.t(c[2]);
            hand(choice);
            choice.SetPanelEvent("onactivate", () => {
                pickMyView(c[0]);
            });
        });
        myBar.SetParent(stockHead);
        if (valid(pageNote) && pageNote.GetParent() === stockHead) stockHead.MoveChildBefore(pageNote, myBar);
    }
    function pickMyView(key) {
        if (myView === key) return;
        myView = key;
        listChanged();
        soon("mine", watchMine);
        drawMyBar();
        followOwnedRows();
        try {
            watchMine();
        } catch (e) {
            error("Couldn't split My Builds", e);
        }
        updateFreshness();
    }
    function myRowsNone() {
        if (
            mine.state !== "ready" ||
            mine.have < mine.ids.length ||
            (mine.fetched || 0) > mine.drawnHave ||
            selector.BHasClass("BuildsLoading")
        )
            return false;
        for (let i = 0, n = nativeList.GetChildCount(); i < n; i++) {
            const r = nativeList.GetChild(i);
            if (valid(r) && r.BHasClass("HeroBuildListItem") && r.BHasClass("MyBuild") && !syncRowHidden(rowInfo(r).name)) return false;
        }
        return true;
    }
    let myBarKey = "";
    function drawMyBar() {
        if (!valid(myBar)) return;
        const on = myShown();
        const none = on && myView === "mine" && !!hero && myRowsNone();
        const key = [on ? 1 : 0, myView, none ? 1 : 0, hero ? hero.id : 0].join("|");
        if (key === myBarKey) return;
        myBarKey = key;
        updateFreshness();
        show(myBar, on);
        ["favorites", "mine"].forEach(k => {
            child(myBar, "GemMyBar_" + k).SetHasClass("GemMyChoiceOn", k === myView);
        });
        const empty = child(myBar, "GemMyEmpty");
        if (none) empty.text = BuildGemMine.emptyLine(plainText(shownHeroName(hero.cls)) || hero.name || "");
        show(empty, none);
        pressStockHead();
        life.schedule(0.0, placeStockHead);
        life.schedule(0.1, placeStockHead);
    }
    function mineRetryIn() {
        return waitIn(mine.retryAt);
    }
    function waitIn(at) {
        const s = Math.max(1, Math.ceil((at - Date.now()) / 1000));
        return s < 60
            ? BuildGemI18n.t("browser.wait.in", { unit: "s", n: s })
            : BuildGemI18n.t("browser.wait.in", { unit: "min", n: Math.ceil(s / 60) });
    }
    function isPrivateRow(r, account) {
        return !!account && String(r.author) === String(account) && r.panel.BHasClass("MyBuild") && !r.panel.BHasClass("PublicBuild");
    }
    const repicking = false;
    let seenWritten = "";
    function writeSeenForSync(seen) {
        const text = JSON.stringify(seen);
        memoryPanel.SetAttributeString("build_gem_sync_seen", text);
        memoryPanel.SetAttributeString("build_gem_sync_seen_at", Date.now() + ":" + text.length);
        if (text !== seenWritten) {
            seenWritten = text;
            pokeSync(Date.now());
        }
    }
    function noteSeenForSync(rows, ids) {
        try {
            const seen = JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_seen", "") || "{}") || {};
            const favs = [];
            let unnamed = false;
            rows.forEach((r, i) => {
                if (!r.panel.BHasClass("Favorite")) return;
                if (ids[i]) favs.push(ids[i]);
                else unnamed = true;
            });
            const old = seen[hero.id] || {};
            seen[hero.id] = {
                favs,
                exact: !unnamed,
                complete: !unnamed,
                ours: hero.builds.map(b => b.id),
                active: activeId || 0,
                cls: hero.cls || "",
                at: Date.now()
            };
            if (old.published) seen[hero.id].published = old.published;
            try {
                notePrivate(seen[hero.id], rows, ids, old.priv);
            } catch (e) {
                if (old.priv) seen[hero.id].priv = old.priv;
            }
            writeSeenForSync(seen);
        } catch (e) {}
    }
    function notePrivate(entry, rows, ids, said) {
        const st = syncStatusNow();
        const account = st && (st.state === "on" || st.state === "signin") ? localAccount() : "";
        if (!account) return;
        const priv = [];
        let unnamed = false;
        rows.forEach((r, i) => {
            if (!isPrivateRow(r, account) || isSyncName(r.name)) return;
            if (ids[i]) priv.push({ id: ids[i] });
            else unnamed = true;
        });
        if (unnamed) {
            if (said) entry.priv = said;
            return;
        }
        entry.priv = priv;
    }
    function isSyncName(name) {
        return name === "Better Build Browser sync key" || name === "Better Build Browser verification";
    }
    function syncRowHidden(name) {
        if (name === "Better Build Browser sync key") return true;
        if (name !== "Better Build Browser verification") return false;
        const g = syncGateNow();
        return !!(g && g.busy);
    }

    const PUBLISH_NOTE_MS = 3600e3;
    const PUBLISH_REFUSED_MS = 15000;
    function pendingPublishes() {
        let list = [];
        try {
            list = JSON.parse(memoryPanel.GetAttributeString("build_gem_publish_pending", "") || "[]") || [];
        } catch (e) {
            list = [];
        }
        const now = Date.now();
        return list.filter(p => !(now - p.at > PUBLISH_NOTE_MS));
    }
    function dropPending(priv) {
        try {
            memoryPanel.SetAttributeString("build_gem_publish_pending", JSON.stringify(pendingPublishes().filter(p => p.priv !== priv)));
        } catch (e) {}
    }
    function notePublishPressed(d, account, above) {
        if (isSyncName(d.name)) return false;
        const st = syncStatusNow();
        const syncing = !!st && (st.state === "on" || st.state === "signin");
        if (!syncing && !view.mySplit) return false;
        if (!hero || !(d.id > 0 && d.id <= 1000) || d.version !== 0 || !account || String(d.author) !== String(account)) return false;
        const list = pendingPublishes().filter(p => p.priv !== d.id);
        const note = { priv: d.id, hero: hero.id, at: Date.now(), above: Number(above) || 0 };
        if (!syncing) note.local = true;
        list.push(note);
        try {
            memoryPanel.SetAttributeString("build_gem_publish_pending", JSON.stringify(list));
        } catch (e) {}
        return true;
    }
    function isOwnPublicRow(r, account) {
        return !!account && String(r.author) === String(account) && r.panel.BHasClass("MyBuild") && r.panel.BHasClass("PublicBuild");
    }
    function ownPublicTop(rows, ids, account) {
        let top = 0;
        rows.forEach((r, i) => {
            if (isOwnPublicRow(r, account) && ids[i] > top) top = ids[i];
        });
        return top;
    }
    function publishFromRows(rows, ids, account) {
        if (!hero || !account) return;
        const notes = pendingPublishes()
            .filter(p => p.hero === hero.id)
            .sort((a, b) => a.at - b.at);
        if (!notes.length) return;
        const pubs = [];
        const privs = {};
        rows.forEach((r, i) => {
            if (!ids[i]) return;
            if (isOwnPublicRow(r, account)) pubs.push(ids[i]);
            else if (isPrivateRow(r, account)) privs[ids[i]] = true;
        });
        pubs.sort((a, b) => a - b);
        const taken = {};
        const take = function (p) {
            for (let k = 0; k < pubs.length; k++) {
                if (pubs[k] > (Number(p.above) || 0) && !taken[pubs[k]]) {
                    taken[pubs[k]] = true;
                    settlePublish(p, pubs[k]);
                    return true;
                }
            }
            return false;
        };
        notes.filter(p => !privs[p.priv]).forEach(take);
        notes
            .filter(p => privs[p.priv])
            .forEach(p => {
                if (take(p)) return;
                if (Date.now() - p.at > PUBLISH_REFUSED_MS) {
                    dropPending(p.priv);
                    error("The game client couldn't publish the build");
                }
            });
    }
    function settlePublish(p, pub) {
        let list = pendingPublishes();
        try {
            if (!p.local) {
                const seen = JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_seen", "") || "{}") || {};
                const e = seen[p.hero] || (seen[p.hero] = {});
                e.published = (e.published || []).filter(x => x.priv !== p.priv).concat([{ priv: p.priv, pub }]);
                if (e.priv) e.priv = e.priv.filter(x => x.id !== p.priv).map(x => ({ id: x.id }));
                writeSeenForSync(seen);
            }
            list = list.filter(x => x.priv !== p.priv);
            list.forEach(x => {
                if (x.hero === p.hero && !(x.above >= pub)) x.above = pub;
            });
            memoryPanel.SetAttributeString("build_gem_publish_pending", JSON.stringify(list));
        } catch (e2) {
            return false;
        }
        if (view.mySplit) noteMine(pub, p.hero);
        return true;
    }
    function paneBuild() {
        const av = child(details, "AuthorAvatar");
        let name = "";
        let days = "";
        let clock = "";
        try {
            name = plainText($.Localize("{s:selected_hero_build_name}", details));
        } catch (e) {}
        try {
            days = String($.Localize("{t:d:t:last_updated_time}", details));
            clock = String($.Localize("{t:d:last_updated_time}", details));
        } catch (e) {}
        return {
            id: detailsBuildId(),
            version: detailsVersion(),
            name,
            author: String(valid(av) ? av.accountid : "").replace(/[^0-9]/g, ""),
            updated: updatedSeconds(days, clock)
        };
    }
    function updatedSeconds(days, clock) {
        const d = String(days || "").match(/\d+/g);
        const c = String(clock || "").match(/\d+/g);
        if (!d || !d.length) return 0;
        const s = Number(d[0]) * 86400;
        const n = c ? c.length : 0;
        if (n >= 3 || (n === 2 && !(d.length >= 3 && Number(d[d.length - 1]) !== Number(c[0])))) {
            return s + (n >= 3 ? Number(c[n - 3]) * 3600 : 0) + Number(c[n - 2]) * 60 + Number(c[n - 1]);
        }
        return d.length >= 3 ? s + Number(d[1]) * 3600 + Number(d[2]) * 60 : 0;
    }
    function hookBuildActions() {
        const publish = child(details, "PublishBuildButton");
        if (valid(publish))
            try {
                life.listen("Activated", publish, () => {
                    const me = localAccount();
                    const rows = nativeRows();
                    notePublishPressed(paneBuild(), me, ownPublicTop(rows, askRowIds(rows), me));
                });
            } catch (e) {}
        const copy = child(details, "CopyToClipboardBuildButton");
        if (valid(copy))
            try {
                life.listen("Activated", copy, () => {
                    try {
                        memoryPanel.SetAttributeString("build_gem_own_copy", String(Date.now()));
                    } catch (e) {}
                });
            } catch (e) {}
    }

    function syncKnown() {
        const rows = nativeRows();
        const parts = [];
        hideSyncRows(rows);
        for (let i = 0; i < rows.length; i++)
            parts.push(
                rows[i].author +
                    "|" +
                    rows[i].name +
                    (rows[i].panel.BHasClass("Favorite") ? "*" : "") +
                    (rows[i].panel.BHasClass("ActiveBuild") ? "!" : "")
            );
        if (!activeId && !selectedId && rows.length && Date.now() - STARTED < 1500) {
            activeId = detailsBuildId();
        }
        let privAt = "";
        try {
            privAt = (memoryPanel.GetAttributeString("build_gem_private", "").match(/"at":(\d+)/) || [])[1] || "";
        } catch (e) {}
        const signature = (hero ? hero.id + ":" + hero.builds.length : "-") + "#" + privAt + "#" + parts.join(";");
        const waiting = Object.keys(pendingFav).length && Date.now() - stockMatchedAt > 2000;
        if ((signature !== stockSignature || stockLoadedAt > stockMatchedAt || waiting) && stockKnown() && hero) {
            if (matchStock(rows)) stockSignature = signature;
        }
        return rows;
    }

    const STOCK_TITLE_PX = 19;
    const STOCK_GAME_TITLE_PX = 22;
    const STOCK_LINES_A_FRAME = 64;
    const STOCK_HIDDEN_LINES_A_FRAME = 2;
    let stockIntent = "";
    let lineVersion = 1;
    function linesStale() {
        lineVersion++;
    }
    const STOCK_NAME_LOOK_MS = 50;
    const STOCK_NAME_WAIT_MS = 6000;
    let stockNamesSince = Date.now();
    const soonDue = {};
    function soon(name, fn) {
        if (soonDue[name] || !alive) return;
        soonDue[name] = true;
        life.schedule(0, () => {
            soonDue[name] = false;
            if (!alive || !valid(popup)) return;
            try {
                fn();
            } catch (e) {
                error("Couldn't update the build browser", e);
            }
        });
    }
    function listChanged() {
        soon("stock rows", listPass);
    }
    let heroAuthors = null;
    function listedBuildBy(id) {
        if (!hero || !hero.builds.length) return null;
        if (!heroAuthors) {
            heroAuthors = {};
            hero.builds.forEach(b => {
                if (!heroAuthors[b.a]) heroAuthors[b.a] = b;
            });
        }
        return heroAuthors[id] || null;
    }
    function unwrapStock(wrap) {
        const nameRow = wrap.GetParent();
        const title = byClass(wrap, "BuildName");
        if (title && valid(nameRow)) {
            title.SetParent(nameRow);
            nameRow.MoveChildBefore(title, wrap);
        }
        wrap.RemoveClass("GemStock");
        wrap.DeleteAsync(0);
    }
    const STOCK_ROW_LEFT = { GemRes2160: 9 };
    function stockRowPadding() {
        const left = STOCK_ROW_LEFT[popup.gemRes || ""];
        return "8px 20px 8px " + (left !== undefined ? left : 10) + "px";
    }
    function rowOnTab(row, key) {
        if (row.gemSyncHidden) return false;
        if (row.gemBot && !botsShown(key)) return false;
        return key === "my"
            ? row.BHasClass("ActiveBuild") || row.BHasClass("MyBuild") || row.BHasClass("DefaultBuild") || row.BHasClass("Favorite")
            : row.BHasClass("PublicBuild") && !row.BHasClass("HidePublic");
    }
    function listenTitle(row, title) {
        life.listen("StyleFlagsChanged", title, () => {
            if (row.GetAttributeInt("gem_plain", 0) !== 1) return;
            if (!title.BHasHoverStyle()) {
                leaveCard();
                return;
            }
            const who = rowInfo(row).author;
            if ((Number(who) > 0 || who === VALVE_ID) && stockCard()) showCard(who, listedBuildBy(who), row, title);
        });
    }
    function stockLinesOn() {
        tagNativeRows(nativeRows());
        if (!active) styleStockRows();
    }
    function tagNativeRows(rows, toTab) {
        let nameCell;
        let titleLabel;
        if (!toTab && handPending()) return false;
        let made = 0;
        let madeHidden = 0;
        let more = false;
        let noName = false;
        const scale = host.actualuiscale_x || 1;
        const tabUp = toTab || stockTabKey();
        const tabOther = tabUp === "my" ? "pub" : "my";
        const tabFor = function (row) {
            return stockIntent && rowOnTab(row, stockIntent) ? stockIntent : !active ? tabOther : rowOnTab(row, "my") ? "my" : "pub";
        };
        const onShow = function (r) {
            return r.next !== undefined ? r.next : toTab ? rowOnTab(r.panel, toTab) : !active && r.panel.visible;
        };
        const order = [];
        let k;
        for (k = 0; k < rows.length; k++) if (onShow(rows[k])) order.push(k);
        const shownCount = order.length;
        for (k = 0; k < rows.length; k++) if (!onShow(rows[k])) order.push(k);
        for (let o = 0; o < order.length; o++) {
            const i = order[o];
            const row = rows[i].panel;
            const id = rows[i].author;
            let line = row.gemLine;
            if (line === undefined || (line && !valid(line))) line = row.gemLine = byClass(row, "GemStockLine");
            const shown = o < shownCount;
            const rowTab = shown ? tabUp : tabFor(row);
            const names = view[rowTab + "Names"];
            const ranks = names && view[rowTab + "Ranks"];
            if (!line && !shown && !(stockIntent && rowOnTab(row, stockIntent))) continue;
            const pad = stockRowPadding();
            if (row.gemPad !== pad) {
                row.gemPad = pad;
                row.style.margin = "0px";
                row.style.padding = pad;
            }
            if (line && !shown) {
                if (line.GetAttributeString("gem_author", "") !== id) {
                    line.SetAttributeString("gem_author", id);
                    line.SetAttributeString("gem_key", "");
                } else if (row.gemBare && line.GetAttributeString("gem_key", "") !== "") {
                    row.gemBare = false;
                    line.style.opacity = null;
                }
                continue;
            }
            if (!line) {
                if (made >= STOCK_LINES_A_FRAME || (!shown && madeHidden >= STOCK_HIDDEN_LINES_A_FRAME)) {
                    more = true;
                    continue;
                }
                if (!shown) madeHidden++;
                const nameRow = byClass(row, "nameRow");
                const title = byClass(row, "BuildName");
                if (!nameRow || !title) continue;
                preserve(title, ["fontSize", "whiteSpace", "textOverflow", "color"]);
                const wrap = life.own($.CreatePanelWithCurrentContext(nameRow));
                wrap.AddClass("GemStock");
                nameRow.MoveChildBefore(wrap, title);
                title.SetParent(wrap);
                title.style.fontSize = STOCK_TITLE_PX + "px";
                title.style.whiteSpace = "nowrap";
                title.style.textOverflow = "ellipsis";
                line = $.CreatePanel("Panel", wrap, "");
                line.AddClass("GemStockLine");
                row.gemLine = line;
                row.gemTitle = title;
                row.SetAttributeInt("gem_plain", -1);
                (function (row, wrap, line, title) {
                    let hitboxes = null;
                    wrap.SetPanelEvent("onmouseover", () => {
                        if (!hitboxes)
                            hitboxes = [0, 1].map(() => {
                                const hb = $.CreatePanel("Panel", wrap, "");
                                hb.AddClass("GemCardHit");
                                hb.SetPanelEvent("onmouseover", () => {
                                    const who = line.GetAttributeString("gem_author", "");
                                    if ((Number(who) > 0 || who === VALVE_ID) && stockCard()) showCard(who, listedBuildBy(who), row, wrap);
                                });
                                hb.SetPanelEvent("onmouseout", leaveCard);
                                hb.SetPanelEvent("onactivate", () => {
                                    hushCard();
                                    $.DispatchEvent("Activated", row, "mouse");
                                });
                                return hb;
                            });
                        cardHit(wrap, hitboxes, [title], line);
                    });
                })(row, wrap, line, title);
                made++;
            }
            if (row.gemBare) {
                row.gemBare = false;
                if (valid(line)) line.style.opacity = null;
            }
            const plain = !names;
            const wrapPanel = line.GetParent();
            if (row.GetAttributeInt("gem_plain", -1) !== (plain ? 1 : 0)) {
                ((nameCell = wrapPanel.GetParent()), (titleLabel = byClass(row, "BuildName")));
                if (!titleLabel || !valid(nameCell)) continue;
                row.SetAttributeInt("gem_plain", plain ? 1 : 0);
                if (plain) {
                    titleLabel.SetParent(nameCell);
                    nameCell.MoveChildBefore(titleLabel, wrapPanel);
                    titleLabel.style.fontSize = STOCK_GAME_TITLE_PX + "px";
                    titleLabel.style.whiteSpace = "normal";
                    titleLabel.style.textOverflow = "shrink";
                    if (!titleLabel.qolBuildsHover) {
                        titleLabel.qolBuildsHover = true;
                        life.onDispose(() => {
                            if (valid(titleLabel)) titleLabel.qolBuildsHover = false;
                        });
                        listenTitle(row, titleLabel);
                    }
                } else {
                    titleLabel.SetParent(wrapPanel);
                    wrapPanel.MoveChildBefore(titleLabel, line);
                    titleLabel.style.fontSize = STOCK_TITLE_PX + "px";
                    titleLabel.style.whiteSpace = "nowrap";
                    titleLabel.style.textOverflow = "ellipsis";
                    line.SetAttributeString("gem_key", "");
                }
                wrapPanel.SetHasClass("GemStockPlain", plain);
                row.SetAttributeInt("gem_look", 0);
            }
            if (plain) {
                line.SetAttributeString("gem_author", id);
                if (row.GetAttributeInt("gem_grey", 0) !== 0) {
                    row.SetAttributeInt("gem_grey", 0);
                    row.SetAttributeInt("gem_look", 0);
                }
                continue;
            }
            const a = author(id);
            let label = line.gemAuthor;
            let fresh = false;
            const stampNow = lineVersion + "|" + id + "|" + rowTab;
            if (line.gemStamp !== stampNow || !valid(label) || line.GetAttributeString("gem_key", "") === "") {
                const build = listedBuildBy(id);
                const grey = greyedAuthor(a, id);
                const on = playOf(build, id);
                const key = [
                    id,
                    rowBadge(a, id),
                    ranks ? 1 : 0,
                    a[2],
                    a[3],
                    a[4],
                    a[6],
                    dlnsStrong(a) ? a[9] : 0,
                    on ? on.m + "/" + on.g + "/" + on.night : "",
                    headGames(id, on ? on.g : 0),
                    nightHeadGames(id, on ? on.night : 0),
                    hero ? hero.id : 0,
                    grey ? 1 : 0,
                    botAccount(id) || !!(build && build.ai && String(build.a) === String(id)) ? 1 : 0
                ].join("|");
                label = child(line, "GemAuthor");
                fresh = line.GetAttributeString("gem_key", "") !== key;
                if (fresh) {
                    row.SetAttributeInt("gem_grey", grey ? 1 : 0);
                    row.SetAttributeInt("gem_look", 0);
                    label = fillByline(line, a, id, build, true, null, ranks);
                    line.SetAttributeString("gem_key", key);
                    line.SetAttributeString("gem_author", id);
                }
                line.gemStamp = stampNow;
            }
            const name = stockName(a, id);
            if (!name) {
                if (shown) noName = true;
            } else if (setAuthorName(label, name)) fresh = true;
            if (!shown) continue;
            label.gemStock = true;
            if (fresh) {
                label.gemCut = false;
                label.style.maxWidth = "2000px";
                keptGap(label, scale);
                line.gemFit = "";
                continue;
            }
            if (tallName(label, line)) {
                line.gemFit = "";
                more = true;
                continue;
            }
            const holder = line.GetParent();
            const room = valid(holder) ? holder.actuallayoutwidth - (Number(line.actualxoffset) || 0) : 0;
            if (!(room > 0) || !(line.actuallayoutwidth > 0)) continue;
            const fitKey = room + "|" + line.desiredlayoutwidth + "|" + line.actuallayoutwidth;
            if (line.gemFit === fitKey) continue;
            line.gemFit = "";
            if (label.gemCut && room > (label.gemCutRoom || 0) + 1) {
                label.gemCut = false;
                label.style.maxWidth = "2000px";
                continue;
            }
            const gapMoved = nameGap(label, scale);
            if (gapMoved === null) {
                if ((label.gemWaits = (label.gemWaits || 0) + 1) <= MARK_WAITS) more = true;
                continue;
            }
            let over = line.desiredlayoutwidth + gapMoved - room;
            if (over > 1) {
                label.gemCut = true;
                label.gemCutRoom = room;
                over += nameGap(label, scale);
                label.style.maxWidth = Math.max(30, Math.floor((label.actuallayoutwidth - over) / scale)) + "px";
            } else if (!gapMoved) line.gemFit = fitKey;
        }
        if (more) soon("stock lines", stockLinesOn);
        else if (noName && Date.now() - stockNamesSince < STOCK_NAME_WAIT_MS)
            after("stock names", STOCK_NAME_LOOK_MS, () => {
                if (!active) tagNativeRows(nativeRows());
            });
        return more;
    }
    let badges = {};
    try {
        badges = JSON.parse(memoryPanel.GetAttributeString("build_gem_badges", "") || "{}") || {};
    } catch (e) {
        badges = {};
    }
    let badgesWanted = [];
    let badgesAsking = false;
    const badgesAwaited = {};
    let badgesSaving = false;
    function badgeOf(a, id) {
        if (badges[id] !== undefined) return badges[id];
        if (a[1] >= 11) return a[1];
        return hero && hero.pb && hero.pb[id] >= 0 ? hero.pb[id] : -1;
    }
    function pinBadge(id, b) {
        id = String(id || "");
        if (!(b >= 0) || !id || id === VALVE_ID || badges[id] !== undefined) return;
        badges[id] = b;
        if (!badgesSaving) {
            badgesSaving = true;
            life.schedule(0.0, saveBadges);
        }
    }
    function saveBadges() {
        badgesSaving = false;
        try {
            memoryPanel.SetAttributeString("build_gem_badges", JSON.stringify(badges));
        } catch (e) {}
    }
    function rowBadge(a, id) {
        const b = badgeOf(a, id);
        return b >= 0 ? b : knownBadge(playerAnswers[playerKey(id)]);
    }
    function badgesCame() {
        stockChanged();
        listChanged();
        authorLines.forEach(l => {
            if (valid(l.byline.panel)) setBadge(l.byline.panel, l.a, l.id, view.mmrRanks);
        });
        if (view.mmrRanks) {
            bylines.forEach(b => {
                b.done = false;
            });
            life.schedule(0.0, () => {
                if (alive) fitBylines();
            });
        }
    }
    function awaitedCame() {
        let came = false;
        Object.keys(badgesAwaited).forEach(id => {
            if (rowBadge(author(id), id) >= 0) {
                delete badgesAwaited[id];
                came = true;
            }
        });
        return came;
    }
    function setBadge(line, a, id, on) {
        const player = !!on && !!id && id !== "0";
        const room = linePart(line, "GemNameBadgeRoom", player);
        const image = room ? child(room, "GemNameBadge") : null;
        const badge = rowBadge(a, id);
        if (!room || !image) return;
        if (player && badge < 0) {
            badgesAwaited[id] = true;
            wantBadge(id);
        }
        show(room, player);
        show(image, badge >= 0);
        if (player) pinBadge(id, badge);
        if (badge >= 0 && image.GetAttributeInt("gem_badge", -1) !== badge) {
            image.SetImage(badgeImage(badge));
            image.SetAttributeInt("gem_badge", badge);
        }
    }
    function wantBadge(id) {
        if (!id || id === "0" || rowBadge(author(id), id) >= 0 || badgesWanted.indexOf(id) >= 0) return;
        badgesWanted.push(id);
        life.schedule(0.3, askBadges);
    }
    function stillWanted() {
        badgesWanted = badgesWanted.filter(id => rowBadge(author(id), id) < 0);
        return badgesWanted.length > 0;
    }
    function askBadges() {
        if (badgesAsking || !stillWanted() || !relayUrl || !alive) return;
        const c = command("ranks", { ids: badgesWanted.slice(0, 500).map(Number) });
        badgesAsking = true;
        liveRequest(
            "ranks",
            c,
            data => {
                c.ids.forEach(id => {
                    if (badges[id] === undefined) badges[id] = (data.ranks && Number(data.ranks[id])) || 0;
                });
                linesStale();
                saveBadges();
                badgesWanted = badgesWanted.filter(id => badges[id] === undefined);
                badgesAsking = false;
                awaitedCame();
                badgesCame();
                if (badgesWanted.length) askBadges();
            },
            {
                behind: true,
                quiet: true,
                prepare: function () {
                    c.ids = c.ids.filter(id => rowBadge(author(String(id)), String(id)) < 0);
                    if (!c.ids.length) {
                        badgesAsking = false;
                        if (stillWanted()) life.schedule(0.0, askBadges);
                    }
                    return c.ids.length > 0;
                }
            }
        );
    }
    function stockName(a, id) {
        return id === "0" ? BuildGemI18n.t("browser.row.valve") : shownName(a, id, "");
    }

    const OBSOLETE_WASH = "#FF410D90";
    const NAME_COLOUR = "#FFEFD7";
    const ACTIVE_NAME_COLOUR = "#69e799";
    const DIM_NAME_COLOUR = "#A0978A";
    let localId = "";
    let localAvatar = null;
    function localAccount() {
        if (localId) return localId;
        try {
            if (!valid(localAvatar)) {
                localAvatar = life.own($.CreatePanel("CitadelAvatarImage", popup, "", { accountid: "local" }));
                localAvatar.style.visibility = "collapse";
            }
            const got = digits(localAvatar.accountid);
            if (got && got !== "0") {
                localId = got;
                localAvatar.DeleteAsync(0);
                localAvatar = null;
                linesStale();
                listChanged();
            }
        } catch (e) {}
        return localId;
    }
    function greyedAuthor(a, id) {
        return !!id && id !== "0" && !onTab(a) && id !== localAccount();
    }
    let hudBuilds = null;
    let openedOn = -1;
    let liveActive = null;
    let heardInUse = null;
    function hudInUse() {
        hudBuilds = sources.builds();
        if (!valid(hudBuilds)) return null;
        return {
            id: Number(digits($.Localize("{d:selected_hero_build_id}", hudBuilds))) || 0,
            name: plainText($.Localize("{s:selected_hero_build_name}", hudBuilds)),
            hero: plainText($.Localize("{s:hero_name}", hudBuilds))
        };
    }
    function followActive() {
        if (!hero) return;
        let now = hudInUse();
        const said = heardInUse;
        if (said && now && now.id === said.build) heardInUse = null;
        else if (said && said.hero === hero.id && said.build > 0) {
            if (openedOn < 0) openedOn = activeMark && activeMark.id > 0 ? activeMark.id : now && now.id > 0 ? now.id : 0;
            now = { id: said.build, name: "", hero: plainText(shownHeroName(hero.cls)) };
        }
        if (!now || !(now.id > 0) || now.hero !== plainText(shownHeroName(hero.cls))) return;
        if (openedOn < 0) {
            openedOn = activeMark && activeMark.id > 0 ? activeMark.id : now.id;
            if (openedOn === now.id) return;
        }
        if (!liveActive && now.id === openedOn) return;
        if (!liveActive || liveActive.id !== now.id) {
            liveActive = now;
            activeId = now.id;

            decorateAll();
            activeMark = { author: "", name: now.name, id: now.id };
            markDirty = true;
            listChanged();
        }
    }
    let activeMark = null;
    let markedPanel = null;
    let markDirty = true;
    let activeOpenPane = 0;
    function markOf(panel) {
        return !!activeMark && idOfRow(panel) === activeMark.id;
    }
    function keepActiveMark() {
        const n = nativeList.GetChildCount();
        let i;
        let row;
        if (!activeMark) {
            const pane = detailsBuildId();
            if (!activeOpenPane && pane > 0) activeOpenPane = pane;
            let marked = false;
            for (i = 0; i < n && !marked; i++) {
                row = nativeList.GetChild(i);
                marked = row.BHasClass("HeroBuildListItem") && row.BHasClass("ActiveBuild");
            }
            if (!marked) return;
            const now = hudInUse();
            const shown = hero ? plainText(shownHeroName(hero.cls)) : "";
            const id =
                now && now.id > 0 && (!shown || !now.hero || now.hero === shown) ? now.id : pane > 0 && pane === activeOpenPane ? pane : 0;
            if (!id) return;
            activeMark = { author: "", name: now && now.id === id ? now.name : "", id };
            markDirty = true;
        }
        if (!markDirty) {
            if (valid(markedPanel) && !(markedPanel.BHasClass("ActiveBuild") && markOf(markedPanel))) markDirty = true;
            for (i = 0; i < n && !markDirty; i++) {
                row = nativeList.GetChild(i);
                if (row !== markedPanel && row.BHasClass("ActiveBuild")) markDirty = true;
            }
            if (!markDirty) return;
        }
        markDirty = false;
        const rows = nativeRows();
        const ids = askRowIds(rows);
        if (ids.some(x => !x)) return;
        markedPanel = null;
        rows.forEach((r, k) => {
            const want = ids[k] === activeMark.id;
            if (want) markedPanel = r.panel;
            r.panel.gemActiveOverride = want;
            r.panel.SetHasClass("ActiveBuild", want);
        });
    }
    const STOCK_SHADES = [
        ["#00000000", "1"],
        ["#ffffff05", "0.7"],
        ["#ffffff10", "1"],
        ["#ffffff10", "0.7"],
        ["#4D7EC830", "0.5"],
        ["#4D7EC830", "0.5"],
        ["#4D7EC830", "0.5"],
        ["#4D7EC830", "0.5"]
    ];
    function stockUse(row, on) {
        if (row.gemUse === undefined) {
            row.gemUse = null;
            const area = child(row, "BuildNameArea");
            for (let i = 0, end = area ? area.GetChildCount() : 0; i < end; i++)
                if (area.GetChild(i).paneltype === "CitadelButton") row.gemUse = area.GetChild(i);
            preserve(row.gemUse, ["opacity", "transform"]);
        }
        if (!valid(row.gemUse) || row.gemUseOn === on) return;
        row.gemUseOn = on;
        row.gemUse.style.opacity = on ? "1" : "0";
        row.gemUse.style.transform = on ? "translateX(0px)" : "translateY(50px)";
    }
    let asking = false;
    let askedId = 0;
    let askMissLogged = false;
    let stockVersion = 1;
    let askPass = 0;
    let askPasses = 0;
    function onStockSelect(id) {
        if (!asking) {
            listChanged();
            paneChanged();
            hushCard();
            return undefined;
        }
        askedId = Number(id) || 0;
        return true;
    }
    try {
        life.listen("CitadelBuildBrowserSelectBuild", selector, onStockSelect);
    } catch (e) {
        error("Couldn't listen to the build list", e);
    }
    function hear(panel, name, fn) {
        try {
            life.listen(name, panel, fn);
        } catch (e) {
            error("Couldn't listen to " + name, e);
        }
    }
    if (valid(selectorEar))
        hear(selectorEar, "PanelStyleChanged", p => {
            if (p === selectorEar) selectorClasses();
        });
    else
        hear(selector, "StyleClassesChanged", p => {
            if (p === selector) selectorClasses();
        });
    hear(nativeList, "StyleClassesChanged", p => {
        if (p && p !== nativeList && p.GetParent() === nativeList) listChanged();
    });
    const LATE_EARS_S = 0.25;
    function hearLayouts() {
        if (!alive || !valid(popup)) return;
        hear(nativeList, "PanelStyleChanged", p => {
            if (p === nativeList) listChanged();
        });
        hear(nativeList, "PanelLayoutInvalidated", p => {
            if (p === nativeList) scrolled();
        });
        [native.title, native.header, host, stockFoot, stockHead].forEach(panel => {
            if (valid(panel))
                hear(panel, "PanelLayoutInvalidated", p => {
                    if (p === panel) soon("layout", layoutPass);
                });
        });
        if (valid(listPanel))
            hear(listPanel, "PanelLayoutInvalidated", p => {
                if (p === listPanel) ourListScrolled();
            });
        checkEars();
        listChanged();
        soon("layout", layoutPass);
    }
    let earTested = -1;
    function testEars() {
        if (valid(earBox)) {
            earTested = earHeard;
            earBox.AddClass("GemEarTest");
        }
    }
    function checkEars() {
        if (!valid(popupEar) || earTested < 0 || earHeard > earTested) return;
        hear(popup, "StyleClassesChanged", p => {
            if (p === popup) popupClasses();
        });
        hear(selector, "StyleClassesChanged", p => {
            if (p === selector) selectorClasses();
        });
        popupClasses();
    }
    let wasLoading = false;
    function selectorClasses() {
        const loading = selector.BHasClass("BuildsLoading");
        if (loading && !wasLoading) workerCall("spent");
        if (loading && !wasLoading && !active) {
            if (coverOn) coverSawLoad = true;
            else {
                try {
                    coverStock(true);
                } catch (e) {
                    error("Couldn't cover the build list", e);
                }
            }
        }
        if (!loading && wasLoading) {
            stockLoadedAt = Date.now();
            if (!active && hero && stockTabKey() === "pub" && !searchEntry.text && !stockTags()) notePubLoaded(hero.id);
        }
        wasLoading = loading;
        if (active) holdPublicMode();
        listChanged();
        soon("layout", layoutPass);
        if (view.mySplit) soon("mine", watchMine);
    }
    function noteStarPress(id) {
        listChanged();
        id = Number(id) || 0;
        if (!id || !hero || pendingFav[id] || !stock[id]) return;
        const fav = !stock[id].fav;
        stock[id].fav = fav;
        try {
            const seen = JSON.parse(memoryPanel.GetAttributeString("build_gem_sync_seen", "") || "{}") || {};
            const entry = seen[hero.id];
            if (!entry) return;
            entry.favs = (entry.favs || []).filter(b => b !== id);
            if (fav) entry.favs.push(id);
            entry.at = Date.now();
            writeSeenForSync(seen);
        } catch (e) {}
    }
    try {
        life.listen("CitadelHudHeroBuildsToggleFavoriteBuild", selector, id => {
            noteStarPress(id);
        });
    } catch (e) {
        error("Couldn't listen to Favorites", e);
    }
    function askRowIds(rows) {
        const ids = [];
        let stopped = false;
        for (let i = 0; i < rows.length; i++) {
            const panel = rows[i].panel;
            let id = 0;
            if (!stopped && valid(panel)) {
                if (askPass && panel.gemAskPass === askPass && panel.gemRowAt === stockVersion) id = panel.gemRowId || 0;
                else {
                    askedId = 0;
                    asking = true;
                    try {
                        $.DispatchEvent("Activated", panel, "mouse");
                    } catch (e) {
                    } finally {
                        asking = false;
                    }
                    id = askedId;
                }
                if (!id) {
                    stopped = true;
                    if (!askMissLogged) {
                        askMissLogged = true;
                        error("Couldn't identify a build in the list");
                    }
                }
            }
            if (valid(panel)) {
                panel.gemRowId = id;
                panel.gemRowAt = stockVersion;
                panel.gemAskPass = askPass;
            }
            ids.push(id);
        }
        return ids;
    }
    function idOfRow(panel) {
        return valid(panel) && panel.gemRowAt === stockVersion ? panel.gemRowId || 0 : 0;
    }
    function hookStockRow(row) {
        if (row.gemHooked) return;
        row.gemHooked = true;
        ownRow(row);
        life.listen("StyleFlagsChanged", row, () => {
            if (!active && row.gemZebra !== undefined && !handPending()) styleStockRow(row, row.gemZebra);
        });
        try {
            life.listen("Activated", row, () => {
                if (asking) return;
                if (alive && setOpen && !repicking) openSettings(false);
            });
        } catch (e) {
            error("Couldn't listen to the build list", e);
        }
    }
    function styleStockRows(toTab) {
        if (!toTab && handPending()) return;
        const n = nativeList.GetChildCount();
        let shown = 0;
        for (let i = 0; i < n; i++) {
            const row = nativeList.GetChild(i);
            if (!row.BHasClass("HeroBuildListItem")) continue;
            const on = toTab ? rowOnTab(row, toTab) : row.visible;
            if (!on && !row.gemLine) {
                row.gemZebra = -1;
                continue;
            }
            hookStockRow(row);
            row.gemZebra = on ? shown++ % 2 : -1;
            styleStockRow(row, row.gemZebra, !!toTab);
        }
    }
    function styleStockRow(row, zebra, ahead, from) {
        if (!valid(row)) return;
        const marks = from || row;
        const hovered = !ahead && row.visible && row.BHasHoverStyle();
        const picked = marks.BHasClass("Selected");
        if (zebra >= 0) {
            const shade = zebra + (hovered ? 2 : 0) + (picked ? 4 : 0);
            if (row.GetAttributeInt("gem_shade", -1) !== shade) {
                row.SetAttributeInt("gem_shade", shade);
                row.style.backgroundColor = STOCK_SHADES[shade][0];
                row.style.backgroundImgOpacity = STOCK_SHADES[shade][1];
            }
        }
        const obsolete = marks.BHasClass("ObsoleteBuild");
        const inUse = marks.BHasClass("ActiveBuild");
        stockUse(row, !inUse && (hovered || picked));
        const grey = row.GetAttributeInt("gem_grey", 0) === 1 && !picked && !inUse;
        const look = 1 + (obsolete ? 2 : 0) + (grey ? 4 : 0) + (inUse ? 8 : 0);
        if (row.GetAttributeInt("gem_look", 0) === look) return;
        row.SetAttributeInt("gem_look", look);
        row.style.washColor = obsolete ? OBSOLETE_WASH : "none";
        const title = byClass(row, "BuildName");
        if (title) title.style.color = inUse ? ACTIVE_NAME_COLOUR : grey ? DIM_NAME_COLOUR : NAME_COLOUR;
    }
    function bareStockRows() {
        for (let i = 0, n = nativeList.GetChildCount(); i < n; i++) {
            const row = nativeList.GetChild(i);
            if (!row.BHasClass("HeroBuildListItem")) continue;
            if (valid(row.gemLine)) {
                row.gemLine.style.opacity = "0";
                row.gemBare = true;
            }
            const shade = row.GetAttributeInt("gem_shade", -1);
            if (shade > 1) {
                row.SetAttributeInt("gem_shade", shade % 2);
                row.style.backgroundColor = STOCK_SHADES[shade % 2][0];
                row.style.backgroundImgOpacity = STOCK_SHADES[shade % 2][1];
            }
            if (row.gemUse !== undefined) stockUse(row, false);
            const look = row.GetAttributeInt("gem_look", 0);
            const marks = look > 0 ? look - 1 : 0;
            if (marks & 10) {
                row.SetAttributeInt("gem_look", 1 + (marks & 4));
                row.style.washColor = "none";
                if (marks & 8 && valid(row.gemTitle)) row.gemTitle.style.color = NAME_COLOUR;
            }
        }
    }
    let stockCount = -1;
    let stockWasLoading = false;
    function stockChanged() {
        stockVersion++;
        markDirty = true;
        stockNamesSince = Date.now();
    }
    function dataIn() {
        linesStale();
        listChanged();
        soon("names", () => {
            if (active) {
                refreshAuthorNames();
                fitBylines();
            }
        });
    }
    function listPass() {
        askPass = ++askPasses;
        try {
            listWork();
        } finally {
            askPass = 0;
        }
    }
    function aheadRows() {
        return nativeRows().filter(r => r.panel.visible && Number(r.author) > 0 && !r.panel.BHasClass("MyBuild"));
    }
    function listWork() {
        const loading = selector.BHasClass("BuildsLoading");
        const count = nativeList.GetChildCount();
        let rebound = false;
        for (let k = 0, end = !active ? count : 0; k < end && !rebound; k++) {
            const row = nativeList.GetChild(k);
            const line = byClass(row, "GemStockLine");
            if (line && line.GetAttributeString("gem_author", "") !== rowInfo(row).author) rebound = true;
        }
        if ((!loading && stockWasLoading) || count !== stockCount || rebound) stockChanged();
        stockWasLoading = loading;
        stockCount = count;
        const rows = syncKnown();
        tryHero(rows);
        const more = tagNativeRows(rows);
        if (!handPending()) checkHandOver();
        settleFavourites();
        if (active) learnFetched();
        if (!active && !more) {
            const shownRows = aheadRows();
            if (stockCard()) askPlayersAhead(shownRows.map(r => ({ a: r.author })));
            else if (view.heroAll)
                askPlayersAhead(shownRows.filter(r => onTab(author(r.author)) && allTimeOf(r.author) < 0).map(r => ({ a: r.author })));
        }
        keepActiveMark();
        followOwnedRows();
        drawMyBar();
        if (!active) styleStockRows();
        const coverDone = coverSawLoad && (!coverGrowFrom || nativeList.GetChildCount() !== coverGrowFrom);
        if (coverOn && (active || (!loading && !handPending() && !tabComing() && (coverDone || Date.now() - coverAt > COVER_WAIT_MS))))
            coverStock(false);
    }
    let stillTimer = null;
    let fetchTimer = null;
    function scrolled() {
        soon("scrolls", followScrolls);
        if (stillTimer) {
            try {
                life.cancel(stillTimer);
            } catch (e) {}
        }
        stillTimer = life.schedule(SCROLL_STILL_MS / 1000 + 0.02, () => {
            stillTimer = null;
            soon("scrolls", followScrolls);
        });
    }
    function ourListScrolled() {
        scrolled();
        if (drawRest) drawRest();
        if (fetchTimer) {
            try {
                life.cancel(fetchTimer);
            } catch (e) {}
        }
        fetchTimer = life.schedule(SCROLL_FETCH_MS / 1000, () => {
            fetchTimer = null;
            if (!alive || !active) return;
            if (drawRest) drawRest();
            const v = rowsInView();
            if (v && v.from !== prefetchedFrom) prefetchVisible();
        });
    }
    function paneChanged() {
        soon("settings", watchSettings);
        annotationsSoon();
    }
    let annFrames = 0;
    function annotationsSoon() {
        if (!view.previewNotes && !annTarget) return;
        annFrames = 8;
        soon("annotations", annotationsPass);
    }
    function annotationsPass() {
        try {
            paintAnnotations();
        } catch (e) {
            if (String(e) !== annLastError) {
                annLastError = String(e);
                error("Couldn't show the build's notes", e);
            }
        }
        if (--annFrames > 0 && view.previewNotes)
            life.schedule(0, () => {
                if (alive && valid(popup)) annotationsPass();
            });
    }
    function layoutPass() {
        BuildGemRes.tag(popup);
        fitHost();
        fitToolbar();
        fitBylines();
        placeSettings();
        if (active) placePageNote();
        else placeStockHead();
        if (swapHolder) show(swapHolder, canSwapHero() && placeSwap());
        if (titleHero) show(titleHero, placeTitleHero());
    }
    let ears = [];
    function hearUnhandled(name, fn) {
        try {
            ears.push([name, life.subscribe(name, fn)]);
        } catch (e) {
            error("Couldn't listen to " + name, e);
        }
    }
    function deafen() {
        ears.forEach(h => {
            try {
                life.unsubscribe(h[0], h[1]);
            } catch (e) {}
        });
        ears = [];
    }
    let newsWorker = 0;
    let newsSync = 0;
    function popupClasses() {
        const nw = popup.GetAttributeInt("gem_news_worker", 0);
        const ns = popup.GetAttributeInt("gem_news_sync", 0);
        if (nw !== newsWorker) {
            newsWorker = nw;
            soon("worker news", workerNews);
        }
        if (ns !== newsSync) {
            newsSync = ns;
            soon("sync news", syncNews);
        }
        const closing = browserShown && popup.BHasClass("Hidden");
        if (!popup.BHasClass("Hidden")) browserShown = true;
        if (!closing || closedOnce) return;
        closedOnce = true;
        try {
            syncPlayerCard(true);
        } catch (e) {
            error("Couldn't show the player card", e);
        }
        try {
            clearAnnotationTip();
        } catch (e) {}
        if (!reopening) {
            try {
                workerCall("leaving");
            } catch (e) {}
        }
        deafen();
    }
    function workerNews() {
        followChips();
        if (active) learnFetched();
        try {
            watchMine();
        } catch (e) {
            error("Couldn't split My Builds", e);
        }
    }
    function syncNews() {
        takeSyncReturn();
        popupListMouse();
        followOwnedRows();
        if (setOpen) drawSync();
    }
    let listMouseWas = null;
    function popupListMouse() {
        const g = syncGateNow();
        const up = !!(g && g.busy);
        if (up && !listMouseWas) {
            listMouseWas = [nativeList, listPanel].filter(valid).map(p => {
                const was = [p, p.hittest, p.hittestchildren];
                p.hittest = false;
                p.hittestchildren = false;
                return was;
            });
        } else if (!up && listMouseWas) {
            listMouseWas.forEach(w => {
                if (valid(w[0])) {
                    w[0].hittest = w[1];
                    w[0].hittestchildren = w[2];
                }
            });
            listMouseWas = null;
        }
    }
    const timers = {};
    function after(name, ms, fn) {
        if (timers[name]) {
            try {
                life.cancel(timers[name]);
            } catch (e) {}
        }
        timers[name] = life.schedule(Math.max(0, ms) / 1000, () => {
            timers[name] = null;
            if (alive && valid(popup)) soon(name, fn);
        });
    }
    function hearTheGame() {
        if (valid(popupEar)) {
            hear(popupEar, "PanelStyleChanged", p => {
                if (p === popupEar) {
                    earHeard++;
                    popupClasses();
                }
            });
            hear(popupEar, "StyleClassesChanged", p => {
                if (p === popupEar) popupClasses();
            });
        } else
            hear(popup, "StyleClassesChanged", p => {
                if (p === popup) popupClasses();
            });
        life.schedule(0, testEars);
        life.schedule(LATE_EARS_S, hearLayouts);
        (function fit(left) {
            life.schedule(0, () => {
                if (!alive || !valid(popup)) return;
                popupClasses();
                soon("layout", layoutPass);
                if (left > 1) fit(left - 1);
            });
        })(5);
        hearUnhandled("CitadelHudHeroBuildsSelectBuild", (heroId, buildId) => {
            if ((Number(heroId) || 0) > 0 && (Number(buildId) || 0) > 0) heardInUse = { hero: Number(heroId), build: Number(buildId) };
            soon("in use", followActive);
            swapSelect(heroId, buildId);
        });
        hearUnhandled("CitadelRosterSelectVisibilityChanged", () => {
            soon("swap", swapPicker);
        });
        hearUnhandled("CitadelShopPreviewItemChanged", () => {
            annotationsSoon();
        });
        ["TooltipVisible", "TooltipHidden", "CitadelProfileCardUpdated"].forEach(n => {
            hearUnhandled(n, () => {
                soon("player card", () => {
                    syncPlayerCard(false);
                });
            });
        });
        followActive();
        popupClasses();
        workerNews();
        takeSyncReturn();
        popupListMouse();
        listChanged();
        soon("layout", layoutPass);
        paneChanged();
    }

    let annTip = null;
    let annTipSearchAt = 0;
    let annRoot = null;
    let annLastError = "";
    const SELL_LINE = false;
    let annTarget = null;
    let annShownKey = "";
    let annPaneKey = "";
    let annSpot = null;
    let annBase = null;
    let annStable = 0;
    let annLift = 0;
    let annWait = 0;
    let annSellOn = false;
    let annImage = "";
    const annNoIcon = {};
    function itemTooltip() {
        if (valid(annTip)) return annTip;
        if (Date.now() - annTipSearchAt < 1000) return null;
        annTipSearchAt = Date.now();
        playerCard();
        if (!valid(cardManager)) return null;
        for (let i = 0, n = cardManager.GetChildCount(); i < n && !valid(annTip); i++) {
            const c = cardManager.GetChild(i);
            if (c.paneltype === "CitadelTooltipModDetails") annTip = c;
        }
        return valid(annTip) ? annTip : null;
    }
    function panelsOfType(p, type, out) {
        for (let i = 0, n = p.GetChildCount(); i < n; i++) {
            const c = p.GetChild(i);
            if (c.paneltype === type) out.push(c);
            else panelsOfType(c, type, out);
        }
        return out;
    }
    function previewSpot(target) {
        let item = target;
        while (valid(item) && item.paneltype !== "CitadelShopMod") {
            if (item === details) return null;
            item = item.GetParent();
        }
        let cat = valid(item) ? item.GetParent() : null;
        while (valid(cat) && cat.paneltype !== "CitadelShopModsBuildCategory") {
            if (cat === details) return null;
            cat = cat.GetParent();
        }
        let up = cat;
        while (valid(up) && up !== details) up = up.GetParent();
        if (!valid(cat) || up !== details) return null;
        const cats = panelsOfType(details, "CitadelShopModsBuildCategory", []);
        let names = null;
        return {
            cat: cats.indexOf(cat),
            mod: panelsOfType(cat, "CitadelShopMod", []).indexOf(item),
            abilityId: item.GetAttributeInt("ability_id", 0) >>> 0,
            nameOf: function (abilityId) {
                if (!names) {
                    names = {};
                    cats.forEach(c => {
                        panelsOfType(c, "CitadelShopMod", []).forEach(p => {
                            const a = p.GetAttributeInt("ability_id", 0) >>> 0;
                            let n = "";
                            try {
                                n = $.Localize("{s:mod_name}", p);
                            } catch (e) {}
                            if (!names[a] && n && n !== "{s:mod_name}") names[a] = n;
                        });
                    });
                }
                return names[abilityId] || "";
            }
        };
    }
    function matchEntry(build, cat, mod, abilityId) {
        const c = build && build.categories[cat];
        if (!c) return null;
        if (c.mods[mod] && c.mods[mod].abilityId === abilityId) return c.mods[mod];
        for (let i = 0; i < c.mods.length; i++) if (c.mods[i].abilityId === abilityId) return c.mods[i];
        return null;
    }
    function liftFor(tipTop, tipHeight, screenHeight, scale) {
        const over = tipTop + tipHeight - (screenHeight - 10);
        return over > 0 ? over / (scale || 1) : 0;
    }
    function ordinal(n) {
        const tens = n % 100;
        const ones = n % 10;
        return n + (tens >= 11 && tens <= 13 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th");
    }
    function sellLine(build, cat, mod, nameOf) {
        const entry = build && build.categories[cat] && build.categories[cat].mods[mod];
        if (!entry || !(entry.sell > 0)) return "";
        const best = {};
        const order = [];
        build.categories.forEach(c => {
            c.mods.forEach(m => {
                if (!(m.sell > 0) || m.abilityId === entry.abilityId) return;
                if (!(m.abilityId in best)) {
                    order.push(m.abilityId);
                    best[m.abilityId] = m.sell;
                } else if (m.sell > best[m.abilityId]) best[m.abilityId] = m.sell;
            });
        });
        const mine = entry.sell;
        const tied = order.filter(a => best[a] === mine);
        const ahead = order.filter(a => best[a] > mine).sort((x, y) => best[y] - best[x]);
        const named = function (ids) {
            return ids.every(a => !!nameOf(a));
        };
        let who = "";
        if (tied.length && (tied.length > 3 || !named(tied)))
            who = tied.length === 1 ? "this or one other" : "this or one of " + tied.length + " others";
        else if (tied.length === 1) who = "this or " + nameOf(tied[0]);
        else if (tied.length > 1) who = "this, " + tied.slice(0, -1).map(nameOf).join(", ") + " or " + nameOf(tied[tied.length - 1]);
        if (!ahead.length) return who ? "sell " + who + " first" : "sell first";
        const when = ahead.length <= 2 && named(ahead) ? "after " + ahead.map(nameOf).join(" and ") : ordinal(ahead.length + 1);
        return "sell " + (who ? who + " " : "") + when;
    }
    function setAnnotationLift(tip, px) {
        if (Math.abs(px - annLift) < 0.01) return;
        annLift = px;
        if (px > 0) tip.style.marginTop = "-" + px.toFixed(2) + "px";
        else tip.style.margin = null;
    }
    function clearAnnotationTip() {
        if (!valid(annTip)) return;
        if (annLift || annTip.actualyoffset < -0.5) {
            annLift = 0;
            annTip.style.margin = null;
        }
        if (annSellOn || annTip.BHasClass("HasSellPriority")) {
            annTip.SetHasClass("HasSellPriority", false);
            annSellOn = false;
        }
    }
    function paintAnnotations() {
        const shownKey = view.previewNotes ? detailsBuildId() + ":" + detailsVersion() : "";
        if (shownKey !== annShownKey) {
            annShownKey = shownKey;
            if (shownKey && !/^0:/.test(shownKey)) readAnnotations();
        }
        const tip = itemTooltip();
        if (!tip) return;
        annTip = tip;
        if (browserShown && valid(popup) && popup.BHasClass("Hidden")) {
            clearAnnotationTip();
            return;
        }
        let target = null;
        try {
            if (tip.BHasClass("TooltipVisible")) target = tip.GetTooltipTarget();
        } catch (e) {}
        const paneKey = valid(target) ? detailsBuildId() + ":" + detailsVersion() : "";
        const fresh = target !== annTarget || paneKey !== annPaneKey;
        if (fresh) {
            annTarget = target;
            annPaneKey = paneKey;
            annBase = null;
            annStable = 0;
            annImage = "";
            annWait = annLift ? 2 : 0;
            annSpot = valid(target) ? previewSpot(target) : null;
            clearAnnotationTip();
        }
        if (!annSpot) return;
        const id = detailsBuildId();
        const inUse = hudInUse();
        const own = !!(inUse && inUse.id === id);
        const version = detailsVersion();
        if (fresh && annotationsOf(id, version) === undefined) readAnnotations();
        const build = view.previewNotes ? annotationsOf(id, version) || null : null;
        const entry = build ? matchEntry(build, annSpot.cat, annSpot.mod, annSpot.abilityId) : null;
        const note = entry ? entry.note : "";
        const sell = SELL_LINE && entry ? sellLine(build, annSpot.cat, annSpot.mod, annSpot.nameOf) : "";
        let icon = "";
        if (entry && entry.imbue) {
            icon = (typeof BUILD_GEM_ICONS !== "undefined" && BUILD_GEM_ICONS[String(entry.imbue)]) || "";
            if (!icon && !annNoIcon[entry.imbue]) {
                annNoIcon[entry.imbue] = true;
                error("Couldn't find the icon for ability " + entry.imbue);
            }
        }
        const on = !!(note || icon || sell);
        if (own) {
            if (sell) tip.SetHasClass("HasNotes", true);
        } else {
            tip.SetHasClass("HasNotes", on);
            tip.SetHasClass("HasAnnotation", !!note);
            tip.SetHasClass("HasImbueTarget", !!icon);
            if (note) tip.SetDialogVariable("mod_annotation", note);
        }
        tip.SetHasClass("HasSellPriority", !!sell);
        annSellOn = !!sell;
        if (on && (!own || sell)) {
            const avatar = tip.FindChildTraverse("AuthorAvatar");
            if (avatar && String(avatar.accountid) !== String(build.author)) avatar.SetAccountID(build.author);
        }
        if (!own && icon && icon !== annImage) {
            const holder = tip.FindChildTraverse("ImbueTargetAbilityIcon");
            const image = holder ? holder.FindChildTraverse("ability_image") : null;
            if (image) {
                image.SetImage(icon);
                annImage = icon;
            }
        }
        if (sell) {
            const label = tip.FindChildrenWithClassTraverse("SellPriorityLabel")[0];
            if (label) {
                const text = "(" + sell + ")";
                const column = label.GetParent();
                const last = column ? column.GetChild(column.GetChildCount() - 1) : null;
                if (last && last !== label) column.MoveChildAfter(label, last);
                if (label.text !== text) label.text = text;
                if (!label.gemStyled) {
                    label.gemStyled = true;
                    label.style.fontStyle = "italic";
                    label.style.opacity = "0.7";
                    label.style.fontSize = "14px";
                }
            }
        }
        if (annWait > 0) {
            annWait--;
            return;
        }
        const sc = tip.actualuiscale_y || 1;
        const h = tip.actuallayoutheight;
        if (!valid(annRoot)) {
            annRoot = tip;
            while (valid(annRoot.GetParent())) annRoot = annRoot.GetParent();
        }
        const screenHeight = annRoot.actuallayoutheight;
        if (!(h > 0) || !(screenHeight > 0)) return;
        if (annLift === 0) {
            const y = tip.GetPositionWithinWindow().y;
            annStable = annBase !== null && Math.abs(y - annBase) < 0.5 ? annStable + 1 : 0;
            annBase = y;
            if (annStable < 1) return;
        }
        setAnnotationLift(tip, liftFor(annBase, h, screenHeight, sc));
    }

    let cardTip = null;
    let cardManager = null;
    let cardSearchAt = 0;
    let browserShown = false;
    function playerCard() {
        if (valid(cardTip) && cardTip.GetParent() !== cardManager) cardTip = null;
        if (Date.now() - cardSearchAt >= 1000) {
            cardSearchAt = Date.now();
            cardManager = findChild(hud, "TooltipManager");
            cardTip = findChild(cardManager, "CitadelProfileCardTooltip");
        }
        return valid(cardTip) ? child(cardTip, "ProfileCard") : null;
    }
    function cardName(card) {
        const userName = child(card, "UserName");
        const n = userName ? userName.GetChildCount() : 0;
        for (let i = 0; i < n; i++) {
            const p = userName.GetChild(i);
            if (p.paneltype === "Label") return p.text || "";
        }
        return "";
    }
    let cardBack = null;
    function backPlayerCard(card, on) {
        if (on && valid(cardBack)) return;
        cardBack = byClass(card, "GemCardBack");
        if (on === !!cardBack) return;
        if (cardBack) {
            cardBack.RemoveClass("GemCardBack");
            cardBack.DeleteAsync(0);
            cardBack = null;
            return;
        }
        const under = child(card, "ContentsMainBackground");
        if (!valid(under)) return;
        cardBack = life.own($.CreatePanelWithCurrentContext(under));
        cardBack.AddClass("GemCardBack");
    }
    function syncPlayerCard(closing) {
        const card = playerCard();
        if (!card) return;
        backPlayerCard(card, !closing);
        let holder = byClass(card, "GemCardAlias");
        const a = !closing && cardTip.BHasClass("TooltipVisible") ? DATA.authors[String(card.accountid)] : null;
        const own = a ? ownName(a) : "";
        const shown = own ? cardName(card) : "";
        const text = own && shown && shown.toLowerCase() !== own.toLowerCase() ? BuildGemI18n.t("card.head.aka", { steamName: own }) : "";
        if (!text) {
            if (holder) {
                holder.RemoveClass("GemCardAlias");
                holder.DeleteAsync(0);
            }
            return;
        }
        if (!holder) {
            const userName = child(card, "UserName");
            const nameRow = userName ? userName.GetParent() : null;
            if (!valid(nameRow)) return;
            holder = life.own($.CreatePanelWithCurrentContext(nameRow));
            holder.BLoadLayoutSnippet("GemCardAlias");
        }
        const label = child(holder, "GemCardAliasText");
        if (label && label.text !== text) label.text = text;
    }

    const OPEN_FOR_MS = 5000;
    const SWAP_GAP = 12;
    const hud = sources.hud();
    const escapeMenu = valid(hud) ? sources.escape() : null;
    let swapping = null;
    let openedForId = 0;
    let swapHolder = null;
    let swapMargin = -1;
    let swapHeadId = 0;
    if (escapeMenu && native.title) {
        swapHolder = $.CreatePanelWithCurrentContext(native.title);
        swapHolder.BLoadLayoutSnippet("GemSwapHero");
        const swapButton = child(swapHolder, "GemSwapHeroButton");
        if (swapButton) swapButton.SetPanelEvent("onactivate", swapHero);
        openedForId = openedById() || shopHeroId();
        placeSwapHead(openedForId);
    }
    function placeSwapHead(id) {
        id = Number(id) || 0;
        if (!(id > 0) || id === swapHeadId) return;
        const content = swapHolder ? byClass(swapHolder, "Content") : null;
        const label = content ? byClass(content, "ButtonLabel") : null;
        if (!label) return;
        try {
            const old = byClass(content, "GemSwapHead");
            if (old) old.DeleteAsync(0);
            const head = $.CreatePanel("CitadelHeroImage", content, "", { heroimagestyle: "small", heroid: id });
            head.AddClass("GemSwapHead");
            content.MoveChildBefore(head, label);
            swapHeadId = id;
        } catch (e) {}
    }
    function shopHeroId() {
        try {
            const shop = valid(hud) ? sources.shop() : null;
            const scene = valid(shop) ? sources.scene(shop) : null;
            return valid(scene) ? Number(scene.heroid) || 0 : 0;
        } catch (e) {
            return 0;
        }
    }
    function canSwapHero() {
        return valid(escapeMenu) && valid(hud) && (hud.BHasClass("InHideout") || hud.BHasClass("connectedToHeroTesting"));
    }
    function headerCorner(header) {
        const width = header.actuallayoutwidth;
        let corner = width;
        if (!(width > 0)) return 0;
        (function measure(panel, x0) {
            for (let i = 0, n = panel.GetChildCount(); i < n; i++) {
                const c = panel.GetChild(i);
                const w = c.actuallayoutwidth;
                const x = x0 + c.actualxoffset;
                if (c.BHasClass("GemSwapHero") || c.BHasClass("GemTitleHero") || !(w > 0)) continue;
                if (w > width / 2) {
                    if (c.GetChildCount() > 0) measure(c, x);
                } else if (x + w / 2 > width / 2) corner = Math.min(corner, x);
            }
        })(header, 0);
        return corner;
    }
    function placeSwap() {
        const header = swapHolder.GetParent();
        const width = header.actuallayoutwidth;
        const scale = header.actualuiscale_x || 1;
        const corner = headerCorner(header);
        if (!corner) return false;
        const margin = corner < width ? Math.round((width - corner) / scale) + SWAP_GAP : 0;
        if (margin !== swapMargin) {
            swapMargin = margin;
            swapHolder.style.marginRight = margin + "px";
        }
        return true;
    }

    const TITLE_GAP = 14;
    let titleHero = null;
    let titleLeft = -1;
    let titleRoom = -1;
    function headerTitle(header) {
        for (let i = 0, n = header.GetChildCount(); i < n; i++) if (header.GetChild(i).paneltype === "Label") return header.GetChild(i);
        return null;
    }
    function nameHero() {
        const header = native.title;
        const name = hero ? shownHeroName(hero.cls) : "";
        if (hero) placeSwapHead(hero.id);
        if (!header || titleHero || !name) return;
        if (headerTitle(header)) {
            titleHero = life.own($.CreatePanelWithCurrentContext(header));
            titleHero.BLoadLayoutSnippet("GemTitleHero");
            child(titleHero, "GemTitleHeroName").text = name;
            show(titleHero, placeTitleHero());
        }
    }
    function placeTitleHero() {
        const header = titleHero.GetParent();
        const title = headerTitle(header);
        const scale = header.actualuiscale_x || 1;
        let corner = headerCorner(header);
        if (!corner || !title || !(title.actuallayoutwidth > 0)) return false;
        if (swapHolder && swapHolder.BHasClass("GemShown") && swapHolder.actuallayoutwidth > 0)
            corner = Math.min(corner, swapHolder.actualxoffset);
        const left = Math.round((title.actualxoffset + title.actuallayoutwidth) / scale) + TITLE_GAP;
        const room = Math.max(0, Math.floor(corner / scale) - SWAP_GAP - left);
        if (left !== titleLeft) {
            titleLeft = left;
            titleHero.style.marginLeft = left + "px";
        }
        if (room !== titleRoom) {
            titleRoom = room;
            titleHero.style.maxWidth = room + "px";
        }
        return true;
    }
    function openedById() {
        let o = null;
        try {
            o = JSON.parse(memoryPanel.GetAttributeString("build_gem_open_for", "") || "null");
            memoryPanel.SetAttributeString("build_gem_open_for", "");
        } catch (e) {
            o = null;
        }
        return o && Number(o.id) > 0 && Date.now() - Number(o.at) < OPEN_FOR_MS ? Number(o.id) : 0;
    }
    function browserHeroId() {
        return hero && Number(hero.id) > 0 ? Number(hero.id) : openedForId;
    }
    function ownSelect(hero, build) {
        hudInUse();
        try {
            return valid(hudBuilds) && hudBuilds.GetAttributeString("bb_own_select", "") === hero + ":" + (Number(build) || 0);
        } catch (e) {
            return false;
        }
    }
    function swapHero() {
        if (!canSwapHero()) return;
        swapping = { fromId: browserHeroId(), at: Date.now(), picker: false, closed: false };
        $.DispatchEvent("CitadelEscapeMenuChangeHero", escapeMenu);
    }
    function swapPicker() {
        if (!swapping) return;
        if (!swapping.picker) swapping.picker = true;
        else swapping.closed = true;
    }
    function swapSelect(heroId, buildId) {
        const id = Number(heroId) || 0;
        if (!swapping || !swapping.closed || !(id > 0) || id === swapping.fromId || ownSelect(id, buildId)) return;
        swapping = null;
        openForHero(id);
    }
    function openForHero(id) {
        if (!alive || !valid(popup)) return;
        const shopPanel = valid(hud) ? sources.selected() : null;
        if (!shopPanel) {
            error("Couldn't open the new hero's builds");
            return;
        }
        reopening = true;
        try {
            memoryPanel.SetAttributeString("build_gem_open_for", JSON.stringify({ id, at: Date.now() }));
        } catch (e) {}
        try {
            $.DispatchEvent("CitadelOpenBuildBrowser", shopPanel, id);
        } catch (e) {
            reopening = false;
            error("Couldn't open the new hero's builds", e);
            return;
        }
        click(child(popup, "LeftCommandPanel"));
    }

    function tryHero(rows) {
        if (hero || heroes.state !== "ready" || heroTried >= HERO_ATTEMPTS) return;
        rows = rows || nativeRows();
        if (!rows.length) return;
        heroTried++;
        hero = detectHero(rows);
        if (hero) {
            followActive();
            retry.step = 0;
            linesStale();
            const drawn = renderSeq;
            startLive();
            if (renderSeq === drawn) drawAgain();
            syncKnown();
            nameHero();
        } else if (heroTried === HERO_ATTEMPTS) {
            error("Failed to identify selected hero");
            updateFreshness();
            drawAgain();
        }
    }

    const LIVE_PROTOCOL = "BG1|";
    const LIVE_CHUNK = 3800;
    const MAX_PARTS = 2000;
    const LIVE_DELAY_MS = 2;
    const LIVE_WAIT_SECONDS = 5;
    const LIVE_LOAD_SECONDS = 25;
    const LIVE_TOTAL_SECONDS = 150;
    const LIVE_FRESH_SECONDS = 300;
    const REGISTRY_FRESH_SECONDS = 1800;
    const LIVE_RESENDS = 3;
    const chan = {
        busy: false,
        kind: "",
        key: "",
        behind: false,
        quiet: false,
        note: "",
        view: null,
        req: 0,
        cmd: null,
        parts: null,
        have: 0,
        total: 0,
        startedAt: 0,
        lastAt: 0,
        resent: 0,
        onAnswer: null,
        waiting: false,
        started: false,
        hedged: false
    };
    const live = { state: "off", note: "", at: 0, generated: 0, via: "", pf: 0, computed: "", failedBehind: "", failedAt: 0 };
    const heroes = { state: "off" };
    const reg = { state: "off", at: 0 };
    let liveQueue = [];
    let nextRequest = 1;
    let heroAsked = false;
    let laterAnswer = null;
    const PRIORITY = { prefs: -1, heroes: 0, hero: 2, registryCache: 3, registry: 4, ranks: 5, gone: 6, published: 7 };

    function regionLabels() {
        return DATA.groups.map(g => g.label);
    }
    function command(cmd, extra) {
        const out = {
            v: 1,
            mod: String(DATA.release || ""),
            cmd,
            regions: regionLabels(),
            now: Math.floor(Date.now() / 1000),
            chunk: LIVE_CHUNK,
            delay: LIVE_DELAY_MS
        };
        Object.keys(extra || {}).forEach(k => {
            out[k] = extra[k];
        });
        return out;
    }
    function heroCommand(h, extra) {
        const c = command("hero", extra);
        c.hero = { id: h.id, name: h.name, cls: h.cls };
        return c;
    }
    function liveUrl(cmd) {
        return relayUrl + "#bg=" + encodeURIComponent(JSON.stringify(cmd));
    }
    function liveKey(heroId) {
        return "build_gem_live_" + heroId;
    }
    function recallKept(key) {
        try {
            return JSON.parse(memoryPanel.GetAttributeString(key, "") || "null");
        } catch (e) {
            return null;
        }
    }
    function keepAnswer(key, json, at, via) {
        try {
            const kept = { at, json };
            if (via) kept.via = via;
            memoryPanel.SetAttributeString(key, JSON.stringify(kept));
            memoryPanel.SetAttributeString(key + "_at", String(at) + ":" + String(json).length);
        } catch (e) {}
        workerCall("keep", { key });
    }
    function recallParsed(key) {
        const w = worker();
        let all = null;
        try {
            all = valid(w) ? w.gemKept : null;
        } catch (e) {
            all = null;
        }
        if (all && all[key]) return all[key];
        let stamp = "";
        try {
            stamp = memoryPanel.GetAttributeString(key + "_at", "");
        } catch (e) {}
        if (!stamp) return null;
        if (all) {
            workerCall("keep", { key });
            if (all[key]) return all[key];
        }
        const raw = recallKept(key);
        try {
            if (!raw) return null;
            const out = { data: JSON.parse(raw.json), at: raw.at };
            if (raw.via) out.via = String(raw.via);
            return out;
        } catch (e) {
            return null;
        }
    }
    function ageOf(at) {
        return Date.now() / 1000 - at;
    }
    function waitedOn() {
        return chan.busy && !chan.behind && !chan.quiet;
    }

    function liveRequest(kind, cmd, onAnswer, opts) {
        opts = opts || {};
        cmd.id = nextRequest++;
        liveQueue.push({
            kind,
            cmd,
            onAnswer,
            behind: !!opts.behind,
            quiet: !!opts.quiet,
            prio: PRIORITY[kind],
            key: opts.key || "",
            toPage: !!opts.toPage,
            prepare: opts.prepare || null
        });
        liveQueue.sort((a, b) => a.prio - b.prio || a.cmd.id - b.cmd.id);
        if (!chan.busy) liveNext();
    }
    function liveNext() {
        const next = liveQueue.shift();
        if (!next) {
            dropView();
            return;
        }
        if (next.prepare && !next.prepare()) {
            liveNext();
            return;
        }
        liveSend(next);
    }
    function viaPage(r) {
        if (!hasPage) return false;
        if (!viaBuilds || r.toPage) return true;
        return pageState === "up" && (r.kind === "prefs" || r.kind === "gone" || r.kind === "published");
    }
    function unreachableWords(reason) {
        return /could not be reached|not available|no answer from|took too long|did not arrive in full/.test(reason);
    }
    function hostDownWords(reason) {
        if (reason === "no list on the server for this hero yet") return true;
        const r = String(reason || "").replace(/^https?:\/\//, "");
        const host = r.slice(0, Math.max(0, r.indexOf("/")));
        return (
            !!host &&
            (host === pageHost || host === dataHost) &&
            /: (failed to fetch|timed out after|http 5\d\d|networkerror|load failed|request failed|network)/i.test(reason)
        );
    }
    const PAGE_AGAIN_SECONDS = [30, 60, 120, 300];
    const pageAgain = { step: 0, seq: 0, at: 0 };
    function pageAgainIn() {
        return waitIn(pageAgain.at);
    }
    function pageAgainDue() {
        return liveQueue.some(r => r.key === "page-again");
    }
    let noticeOurs = false;
    function rememberTransport(nextAt) {
        try {
            memoryPanel.SetAttributeString(
                "build_gem_transport",
                JSON.stringify({ viaBuilds, pageState, step: pageAgain.step, nextAt: nextAt || 0 })
            );
        } catch (e) {}
    }
    function recallTransport() {
        let t = null;
        try {
            t = JSON.parse(memoryPanel.GetAttributeString("build_gem_transport", "") || "null");
        } catch (e) {
            t = null;
        }
        if (!t || !t.viaBuilds || !hasPage || !(DATA_BUILD > 0)) return;
        viaBuilds = true;
        pageState = t.pageState === "up" ? "up" : "down";
        pageAgain.step = Number(t.step) || 0;
        transportNotice();
        planPageAgain(Math.max(0, (Number(t.nextAt) || 0) - Date.now()) / 1000);
    }
    function fallBack(down) {
        viaBuilds = true;
        pageState = down ? "down" : "up";
        retry.step = 0;
        pageAgain.step = 0;
        rememberTransport(0);
        error("Couldn't connect to " + (down ? relayHost : dataHost || pageHost));
        dropView();
        transportNotice();
        drawSync();
        planPageAgain();
    }
    function planPageAgain(inSeconds) {
        if (!viaBuilds || !hasPage) return;
        const wait =
            typeof inSeconds === "number"
                ? inSeconds
                : PAGE_AGAIN_SECONDS[Math.min(pageAgain.step, PAGE_AGAIN_SECONDS.length - 1)] * (0.85 + Math.random() * 0.3);
        if (typeof inSeconds !== "number") pageAgain.step++;
        const seq = ++pageAgain.seq;
        pageAgain.at = Date.now() + wait * 1000;
        rememberTransport(pageAgain.at);
        updateFreshness();
        life.schedule(wait, () => {
            if (!alive || seq !== pageAgain.seq || !viaBuilds) return;
            if (liveQueue.some(r => r.key === "page-again")) return;
            pageAgain.at = 0;
            const forHero = hero;
            liveRequest(
                forHero ? "hero" : "heroes",
                forHero ? heroCommand(forHero) : command("heroes"),
                (data, json) => {
                    if (forHero && (!data.hero || data.hero.id !== forHero.id)) throw new Error("it was for another hero");
                    if (!forHero && !(data.heroes && data.heroes.length)) throw new Error("it came back empty");
                    pageBack(forHero, data, json);
                },
                { behind: true, quiet: true, key: "page-again", toPage: true }
            );
            updateFreshness();
        });
    }
    function pageBack(forHero, data, json) {
        if (!viaBuilds || !hasPage) return;
        viaBuilds = false;
        pageState = "up";
        pageAgain.seq++;
        pageAgain.at = 0;
        rememberTransport(0);
        transportNotice();
        drawSync();
        updateFreshness();
        if (chipsUnsaved) saveChips();
        if (forHero && data) tookHero(forHero)(data, json);
        if (!forHero || hero !== forHero) startLive(true);
        startRegistry(reg.state === "ready", { at: 0 });
    }
    function transportNotice() {
        if (!viaBuilds || !hasPage) {
            if (noticeOurs) {
                noticeOurs = false;
                showNotice("");
            }
            return;
        }
        const text = BuildGemI18n.t("browser.notice.mirror", { host: relayHost });
        noticeOurs = true;
        showNotice(JSON.stringify({ text, tone: "warning" }));
    }

    function buildsSend(r) {
        chan.busy = true;
        chan.cmd = r.cmd;
        chan.hedged = false;
        chan.kind = r.kind;
        chan.key = r.key;
        chan.behind = r.behind;
        chan.quiet = r.quiet;
        chan.note = "";
        chan.waiting = false;
        chan.started = true;
        chan.startedAt = chan.lastAt = Date.now();
        chan.req = r.cmd.id;
        chan.parts = null;
        chan.have = chan.total = chan.resent = 0;
        chan.onAnswer = r.onAnswer;
        const req = chan.req;
        const kind = r.kind;
        const cmd = r.cmd;
        const deliver = function (json) {
            if (!chan.busy || chan.req !== req) return;
            chan.parts = [json];
            chan.have = chan.total = 1;
            finishLive();
        };
        const fail = function (reason) {
            if (!chan.busy || chan.req !== req) return;
            failLive(reason, true);
        };
        if (kind === "prefs") {
            life.schedule(0, () => {
                deliver(JSON.stringify({ v: 1, prefs: null }));
            });
            return;
        }
        if (kind === "gone") {
            life.schedule(0, () => {
                deliver(JSON.stringify({ v: 1, gone: 0 }));
            });
            return;
        }
        const ask = {
            kind: kind === "registryCache" ? "registry" : kind,
            hero: cmd.hero ? cmd.hero.id : 0,
            ids: cmd.ids || [],
            waited: !r.behind && !r.quiet,
            kept: kind === "registryCache"
        };
        updateFreshness();
        if (waitedOn() && !(hero && hero.builds.length)) drawAgain();
        (function poll() {
            if (!chan.busy || chan.req !== req || !alive) return;
            const res = workerCall("data", ask);
            if (!res) {
                fail("the worker is not answering");
                return;
            }
            if (res.state === "ready") {
                deliver(res.json);
                return;
            }
            if (res.state === "failed") {
                fail((res.error || "it could not be fetched") + (res.retryIn ? "" : ""));
                return;
            }
            chan.lastAt = Date.now();
            const note =
                res.total > 1
                    ? BuildGemI18n.t("list.footer.loadingPart", {
                          what: loadingKind(),
                          part: Math.min(res.total, res.have + 1),
                          parts: res.total
                      })
                    : BuildGemI18n.t("list.footer.loading", { what: loadingKind() });
            if (note !== chan.note) {
                chan.note = note;
                updateFreshness();
            }
            if (Date.now() - chan.startedAt > LIVE_TOTAL_SECONDS * 1000) {
                fail("it took too long");
                return;
            }
            life.schedule(0.1, poll);
        })();
    }
    function liveSend(r) {
        if (!viaPage(r)) {
            buildsSend(r);
            return;
        }
        chan.busy = true;
        chan.cmd = r.cmd;
        chan.hedged = false;
        chan.kind = r.kind;
        chan.key = r.key;
        chan.behind = r.behind;
        chan.quiet = r.quiet;
        chan.note = "";
        chan.waiting = chan.started = false;
        chan.startedAt = chan.lastAt = Date.now();
        chan.req = r.cmd.id;
        chan.parts = null;
        chan.have = chan.total = chan.resent = 0;
        chan.onAnswer = r.onAnswer;
        try {
            if (!valid(chan.view)) {
                const holder = life.own($.CreatePanel("Panel", popup, ""));
                holder.AddClass("GemRelay");
                holder.style.visibility = "collapse";
                chan.view = $.CreatePanel("CitadelHTMLPanel", holder, "");
                chan.view.style.width = "100%";
                chan.view.style.height = "100%";
                life.listen("HTMLTitle", chan.view, (panel, title) => {
                    try {
                        onLiveTitle(String(title));
                    } catch (e) {
                        failLive("it could not be read (" + e + ")");
                    }
                });
                life.listen("HTMLURLChanged", chan.view, (panel, url) => {
                    if (String(url).indexOf("http://error/") === 0) failLive(relayHost + " could not be reached");
                });
            }
            chan.view.SetURL(liveUrl(r.cmd));
        } catch (e) {
            failLive("the game's built-in browser is not available (" + e + ")");
            return;
        }
        updateFreshness();
        if (waitedOn() && !(hero && hero.builds.length)) drawAgain();
        const req = chan.req;
        life.schedule(1.0, () => {
            watchLive(req);
        });
    }

    let chipsTouched = false;
    let chipsReading = false;
    let chipsSaved = "";
    let chipsBusy = false;
    const CHIPS_WAIT_S = 0.8;
    function chipsNow() {
        return { regions: regionsOn(), top, dlns: withDlns, view: cleanView(view) };
    }
    function chipsKey(c) {
        return JSON.stringify([c.regions || [], c.top, c.dlns, c.view ? viewKey(cleanView(c.view)) : ""]);
    }
    function withView(kept, sent) {
        if (kept && typeof kept.view !== "object" && sent && sent.view) kept.view = sent.view;
        return kept;
    }
    function takeChips(kept) {
        if (Array.isArray(kept.regions)) {
            regionOn = {};
            kept.regions.forEach(label => {
                if (DATA.groups.some(g => g.label === label)) regionOn[label] = true;
            });
        }
        if (kept.top === 0 || TOPS.indexOf(kept.top) >= 0) top = kept.top;
        if (typeof kept.dlns === "boolean") withDlns = kept.dlns;
        if (kept.view && typeof kept.view === "object") {
            const lang = view.lang;
            view = cleanView(kept.view);
            if (!("lang" in kept.view)) view.lang = lang;
            keepView();
            BuildGemI18n.store(popup, langInUse());
            applyWhole();
            applyAutoUpdate();
            linesStale();
        }
    }
    function chipsFromWorker(w) {
        if (!w || w.error) return false;
        chipsBusy = !!w.busy;
        if (w.saved) {
            chipsSaved = w.saved;
            const unsaved = chipsKey(chipsNow()) !== chipsSaved;
            if (unsaved !== chipsUnsaved) {
                chipsUnsaved = unsaved;
                remember();
            }
        }
        return true;
    }
    function chipsWaiting(on) {
        toolbar.SetHasClass("GemChipsWaiting", !!on);
        [regionsRow, playersRow].forEach(row => {
            try {
                row.hittestchildren = !on;
            } catch (e) {}
        });
    }
    function startChips() {
        chipsFromWorker(workerCall("chips"));
        if (chipsUnsaved) {
            if (!chipsBusy) saveChips();
            return;
        }
        if (chipsKept) {
            if (!chipsSaved) chipsSaved = chipsKey(chipsNow());
            return;
        }
        if (chipsReading) return;
        chipsReading = true;
        chipsWaiting(true);
        life.schedule(CHIPS_WAIT_S, () => {
            if (alive && chipsReading) chipsWaiting(false);
        });
        liveRequest(
            "prefs",
            command("prefs"),
            data => {
                chipsReading = false;
                chipsWaiting(false);
                chipsKept = true;
                const kept = withView(data.prefs && typeof data.prefs === "object" ? data.prefs : null, chipsNow());
                if (kept && !chipsTouched && !chipsUnsaved) {
                    const was = chipsKey(chipsNow());
                    takeChips(kept);
                    chipsSaved = chipsKey(chipsNow());
                    if (chipsSaved !== was) {
                        listStale = true;
                        if (active) render(listShowsRows() ? "" : "fill");
                        else paintToolbar();
                        stockChanged();
                        listChanged();
                        drawPane();
                    }
                }
                remember();
            },
            { behind: true, quiet: true, key: "chips-read" }
        );
    }
    function saveChips() {
        if (!relayUrl) return;
        const now = chipsNow();
        if (!viaPage({ kind: "prefs" })) {
            chipsUnsaved = hasPage;
            remember();
            return;
        }
        chipsUnsaved = chipsKey(now) !== chipsSaved;
        remember();
        if (chipsFromWorker(workerCall("chips", { base: relayUrl, cmd: command("prefs", { set: now }) }))) return;
        for (let i = 0; i < liveQueue.length; i++)
            if (liveQueue[i].key === "chips-save") {
                liveQueue[i].cmd.set = now;
                return;
            }
        liveRequest(
            "prefs",
            command("prefs", { set: now }),
            data => {
                const kept = withView(data.prefs && typeof data.prefs === "object" ? data.prefs : null, now);
                chipsSaved = kept ? chipsKey(kept) : "";
                chipsKept = true;
                chipsUnsaved = chipsKey(chipsNow()) !== chipsSaved;
                if (!kept) error("Couldn't save the filters");
                remember();
            },
            { behind: true, quiet: true, key: "chips-save" }
        );
    }
    function followChips() {
        if (chipsBusy) chipsFromWorker(workerCall("chips"));
    }
    function chipsNotComing() {
        if (chipsReading && !(chan.busy && chan.key === "chips-read") && !liveQueue.some(r => r.key === "chips-read")) {
            chipsReading = false;
            chipsWaiting(false);
        }
    }

    function startData() {
        if (!relayUrl) {
            heroes.state = reg.state = "none";
            updateFreshness();
            drawAgain();
            return;
        }
        startChips();
        try {
            showNotice(memoryPanel.GetAttributeString("build_gem_notice", ""), true);
        } catch (e) {}
        const keptReg = recallParsed("build_gem_registry");
        let regShown = false;
        if (keptReg) {
            try {
                applyRegistry(keptReg.data, keptReg.at);
                regShown = true;
            } catch (e) {
                error("Failed to load saved players", e);
            }
        }
        if (heroes.state !== "ready") {
            const keptHeroes = recallParsed("build_gem_heroes");
            try {
                if (keptHeroes) applyHeroes(keptHeroes.data.heroes || []);
            } catch (e) {
                error("Failed to load saved heroes", e);
            }
        }
        if (heroes.state !== "ready") {
            heroes.state = "loading";
            liveRequest("heroes", command("heroes"), (data, json) => {
                if (!data.heroes || !data.heroes.length) throw new Error("it came back empty");
                keepAnswer("build_gem_heroes", json, Date.now() / 1000);
                applyHeroes(data.heroes);
                tryHero();
            });
        }
        startRegistry(regShown, keptReg);
    }
    function goneTold() {
        try {
            return JSON.parse(memoryPanel.GetAttributeString("build_gem_gone_told", "") || "{}") || {};
        } catch (e) {
            return {};
        }
    }
    function reportGone(ids) {
        if (!hero || !viaPage({ kind: "gone" })) return;
        const told = goneTold();
        const builds = [];
        hero.builds.forEach(b => {
            if (ids.indexOf(b.id) >= 0 && !told[b.id]) builds.push([b.id, b.u || 0]);
        });
        if (!builds.length) return;
        liveRequest(
            "gone",
            command("gone", { builds }),
            () => {
                const now = goneTold();
                builds.forEach(p => {
                    now[p[0]] = 1;
                });
                try {
                    memoryPanel.SetAttributeString("build_gem_gone_told", JSON.stringify(now));
                } catch (e) {}
            },
            { behind: true, quiet: true }
        );
    }
    function startRegistry(shown, kept) {
        if (shown && ageOf(kept.at) < REGISTRY_FRESH_SECONDS) return;
        if (!shown) {
            liveRequest(
                "registryCache",
                command("registry", { cache: true }),
                data => {
                    if (data.authors) applyRegistry(data, 0);
                },
                { behind: true, quiet: true }
            );
        }
        liveRequest(
            "registry",
            command("registry"),
            (data, json) => {
                if (!data.authors || !data.heroes) throw new Error("the registry answer was incomplete");
                const at = Date.now() / 1000;
                keepAnswer("build_gem_registry", json, at);
                applyRegistry(data, at);
            },
            { behind: true }
        );
    }
    function applyHeroes(list) {
        const known = {};
        DATA.heroes.forEach(h => {
            known[h.id] = true;
        });
        (list || []).forEach(h => {
            if (h.id > 0 && h.cls && !known[h.id]) {
                DATA.heroes.push({ id: h.id, name: h.name || h.cls, cls: h.cls, builds: [] });
                known[h.id] = true;
            }
        });
        if (!DATA.heroes.length) return;
        defaultNames = null;
        heroes.state = "ready";
    }
    function applyRegistry(data, at) {
        dataIn();
        listStale = true;
        if (data.windowDays !== undefined) DATA.windowDays = data.windowDays;
        if (data.usageDays) DATA.usageDays = data.usageDays;
        if (data.poolDays) DATA.poolDays = data.poolDays;
        if (data.circles && !(hero && hero.builds.length)) DATA.circles = data.circles;
        if (data.ranks) DATA.ranks = data.ranks;
        DATA.curated = data.curated || {};
        DATA.site = {};
        (Array.isArray(data.site) ? data.site : []).forEach(id => {
            DATA.site[String(id)] = 1;
        });
        DATA.frozen = typeof data.frozen === "string" ? data.frozen : "";
        DATA.frozenSeason = data.frozenSeason && typeof data.frozenSeason === "object" ? data.frozenSeason : null;
        if (data.faces) DATA.faces = data.faces;
        if (Array.isArray(data.badgeSub) && data.badgeSub.length === 6 && data.badgeSub.every(n => n > 0)) DATA.badgeSub = data.badgeSub;
        const layer = function (under, over) {
            const out = Object.create(under || {});
            Object.keys(over).forEach(id => {
                out[id] = over[id];
            });
            return out;
        };
        const listed = DATA.authors;
        DATA.authors = layer(data.authors, DATA.authors);
        DATA.home = layer(data.home, DATA.home);
        DATA.coached = layer(data.coached, DATA.coached);
        DATA.analysed = layer(data.analysed, DATA.analysed);
        if (!data.gemHomed) {
            Object.keys(data.home || {}).forEach(id => {
                const a = (data.authors || {})[id];
                if (a && !(a[3] > 0)) a[2] = data.home[id];
            });
            data.gemHomed = true;
        }
        Object.keys(listed).forEach(id => {
            const h = DATA.home[id];
            const a = listed[id];
            if (h !== undefined && a && !(a[3] > 0)) a[2] = h;
        });
        applyGroups(data.groups);
        applyHeroes(data.heroes);
        reg.state = "ready";
        reg.at = at;
        updateFreshness();
    }
    function applyGroups(groups) {
        (groups || []).forEach(g => {
            DATA.groups.forEach(mine => {
                if (mine.label === g.label) {
                    mine.sample = g.sample || mine.sample;
                    mine.size = g.size || mine.size;
                    mine.cuts = g.cuts || mine.cuts;
                    mine.bars = g.bars || mine.bars;
                    mine.pts = g.pts || mine.pts;
                }
            });
        });
        stockChanged();
    }

    function startLive(again) {
        if (!hero || (heroAsked && !again)) return;
        heroAsked = true;
        const kept = again ? null : recallParsed(liveKey(hero.id));
        let shown = !!again && hero.builds.length > 0;
        if (kept) {
            try {
                applyLive(kept.data, kept.at, kept.via);
                shown = true;
            } catch (e) {
                error("Failed to load saved builds", e);
            }
        }
        if (kept && shown && ageOf(kept.at) < LIVE_FRESH_SECONDS) return;
        const forHero = hero;
        liveRequest("hero", heroCommand(forHero), tookHero(forHero), { behind: shown });
    }
    function madeAt(data, at) {
        return (data && data.generated) || at || 0;
    }
    function tookHero(forHero) {
        return function (data, json) {
            if (!data.hero || data.hero.id !== forHero.id) throw new Error("it was for another hero");
            const at = Date.now() / 1000;
            const via = viaBuilds ? "mirror" : "";
            if (via) {
                const kept = recallParsed(liveKey(forHero.id));
                if (kept && kept.data && madeAt(kept.data, kept.at) >= madeAt(data, at)) {
                    if (hero === forHero && live.state !== "live") applyLive(kept.data, kept.at, kept.via);
                    else updateFreshness();
                    return;
                }
            }
            keepAnswer(liveKey(forHero.id), json, at, via);
            if (hero !== forHero) return;
            if (live.state === "live" && data.generated && data.generated === live.generated) {
                live.at = at;
                live.via = via;
                updateFreshness();
                return;
            }
            if (live.state === "live" && hero.builds.length && active && (picked || scrolledDown())) {
                laterAnswer = { data, at, via };
                updateFreshness();
                return;
            }
            applyLive(data, at, via);
        };
    }
    function onLiveTitle(title) {
        if (title.indexOf(LIVE_PROTOCOL) !== 0 || !chan.busy) return;
        const first = title.indexOf("|", LIVE_PROTOCOL.length);
        const second = first < 0 ? -1 : title.indexOf("|", first + 1);
        if (second < 0) return;
        const req = Number(title.slice(LIVE_PROTOCOL.length, first));
        const kind = title.slice(first + 1, second);
        const text = title.slice(second + 1);
        if (kind === "s") {
            if (req === 0 || req === chan.req) heardWord(req !== 0);
            if (req !== 0 && req === chan.req) {
                chan.note = stepWords(text);
                updateFreshness();
            }
            return;
        }
        if (kind === "n") {
            if (req === 0 || req === chan.req) {
                heardWord(false);
                noticeOurs = false;
                showNotice(text);
            }
            return;
        }
        if (req !== chan.req) return;
        heardWord(true);
        if (kind === "e") {
            failLive(text, true);
            return;
        }
        const slash = kind.indexOf("/");
        if (slash < 0) return;
        const i = Number(kind.slice(0, slash));
        const n = Number(kind.slice(slash + 1));
        if (!Number.isInteger(n) || !Number.isInteger(i) || i < 0 || i >= n || text.length > 4096) return;
        if (chan.parts && chan.total !== n) return;
        if (n > MAX_PARTS) {
            failLive("it was too big (" + n + " parts)");
            return;
        }
        if (!chan.parts) {
            chan.parts = new Array(n);
            chan.have = 0;
            chan.total = n;
        }
        if (chan.parts[i] === undefined) {
            chan.parts[i] = text;
            chan.have++;
            chan.note = BuildGemI18n.t("list.footer.loadingPart", { what: loadingKind(), part: chan.have, parts: n });
            if (chan.have < n) updateFreshness();
        }
        if (chan.have === n) finishLive();
    }
    function heardWord(working) {
        chan.lastAt = Date.now();
        pageState = "up";
        if (working) chan.started = true;
        if (chan.waiting) {
            chan.waiting = false;
            updateFreshness();
        }
    }
    function finishLive() {
        const json = chan.parts.join("");
        let data = null;
        try {
            data = JSON.parse(json);
        } catch (e) {
            failLive("it could not be read");
            return;
        }
        if (!data || typeof data !== "object") {
            failLive("it came back empty");
            return;
        }
        const onAnswer = chan.onAnswer;
        const kind = chan.kind;
        try {
            onAnswer(data, json);
        } catch (e) {
            failLive(e && e.message ? e.message : "it could not be shown (" + e + ")");
            return;
        }
        chan.busy = false;
        chan.onAnswer = null;
        chan.note = "";
        if (kind === "hero") live.failedBehind = "";
        if (kind === "hero" || kind === "heroes") retry.step = 0;
        updateFreshness();
        if (kind === "heroes") drawAgain();
        liveNext();
    }
    function watchLive(req) {
        if (!alive || !chan.busy || chan.req !== req) return;
        const t = Date.now();
        const waiting = !chan.started && t - chan.lastAt > LIVE_WAIT_SECONDS * 1000;
        if (waiting !== chan.waiting) {
            chan.waiting = waiting;
            updateFreshness();
        }
        if (waiting && !chan.hedged && DATA_BUILD > 0 && !viaBuilds && !chan.behind && (chan.kind === "heroes" || chan.kind === "hero")) {
            chan.hedged = true;
            workerCall("data", { kind: chan.kind, hero: chan.cmd && chan.cmd.hero ? chan.cmd.hero.id : 0, waited: false, listOnly: true });
        }
        if (chan.parts && chan.have < chan.total && t - chan.lastAt > 3000) {
            if (chan.resent >= LIVE_RESENDS) {
                failLive("it did not arrive in full");
                return;
            }
            const missing = [];
            for (let i = 0; i < chan.total && missing.length < 50; i++) if (chan.parts[i] === undefined) missing.push(i);
            chan.resent++;
            chan.lastAt = t;
            try {
                chan.view.SetURL(liveUrl({ v: 1, id: chan.req * 100 + chan.resent, cmd: "resend", of: chan.req, parts: missing }));
            } catch (e) {}
        } else if (!chan.parts && t - chan.lastAt > LIVE_LOAD_SECONDS * 1000) {
            failLive("no answer from " + relayHost);
            return;
        } else if (t - chan.startedAt > LIVE_TOTAL_SECONDS * 1000) {
            failLive("it took too long");
            return;
        }
        life.schedule(1.0, () => {
            watchLive(req);
        });
    }
    function failLive(reason, fromPage) {
        if (!chan.busy) return;
        const kind = chan.kind;
        const quiet = chan.quiet;
        const behind = chan.behind;
        const key = chan.key;
        const again = { kind, cmd: chan.cmd, onAnswer: chan.onAnswer, behind, quiet, prio: PRIORITY[kind], key };
        chan.busy = false;
        chan.onAnswer = null;
        chan.note = "";
        const unreachable = !fromPage && unreachableWords(reason);
        if (unreachable && pageState !== "down" && (pageState !== "up" || /could not be reached|not available/.test(reason))) {
            pageState = "down";
            if (viaBuilds && hasPage) transportNotice();
        }
        if (
            DATA_BUILD > 0 &&
            hasPage &&
            !viaBuilds &&
            (unreachable || (fromPage && kind !== "prefs" && kind !== "gone" && hostDownWords(reason)))
        ) {
            fallBack(pageState === "down");
            liveQueue.push(again);
            liveQueue.sort((a, b) => a.prio - b.prio || a.cmd.id - b.cmd.id);
            updateFreshness();
            liveNext();
            return;
        }
        if (key === "page-again") {
            if (unreachable) dropView();
            planPageAgain();
            liveNext();
            return;
        }
        const shown = !!(hero && hero.builds.length && live.state === "live");
        let redraw = false;
        const markFailed = function (k) {
            if (k === "heroes") {
                heroes.state = "failed";
                live.note = reason;
                redraw = true;
            } else if (k === "hero") {
                if (shown) {
                    live.failedBehind = reason;
                    live.failedAt = Date.now() / 1000;
                } else {
                    live.state = "failed";
                    live.note = reason;
                    redraw = true;
                }
            } else if (k === "published") mineFailed();
        };
        if (kind === "registry") reg.state = reg.state === "ready" ? "ready" : "failed";
        else if (kind === "heroes" || (kind === "hero" && !quiet) || kind === "published") markFailed(kind);
        if (unreachable && !viaBuilds) {
            liveQueue.forEach(r => {
                markFailed(r.kind);
            });
            liveQueue = [];
            dropView();
        } else if (unreachable) {
            dropView();
        } else if (kind === "heroes" || (kind === "hero" && !quiet && !shown)) {
            liveQueue = liveQueue.filter(
                r =>
                    r.kind === "registry" ||
                    r.kind === "registryCache" ||
                    r.kind === "ranks" ||
                    r.kind === "gone" ||
                    r.kind === "prefs" ||
                    r.kind === "published"
            );
        }
        badgesAsking = liveQueue.some(r => r.kind === "ranks");
        chipsNotComing();
        updateFreshness();
        if ((!behind && !quiet) || redraw) drawAgain();
        liveNext();
    }
    function dropView() {
        try {
            if (valid(chan.view)) chan.view.GetParent().DeleteAsync(0);
        } catch (e) {}
        chan.view = null;
    }
    function cleanLiveBuilds(list) {
        if (!Array.isArray(list)) return [];
        return list.filter(b => {
            if (!b || typeof b.n !== "string" || !Array.isArray(b.w) || !b.w.every(Array.isArray)) return false;
            const id = typeof b.id === "number" ? b.id : typeof b.id === "string" && /^[0-9]{1,10}$/.test(b.id) ? Number(b.id) : NaN;
            if (!(Math.floor(id) === id && id >= 1 && id <= 2147483647)) return false;
            b.id = id;
            return true;
        });
    }
    function applyLive(data, at, via) {
        dataIn();
        live.state = "live";
        live.note = "";
        live.at = at;
        live.generated = data.generated || 0;
        live.via = via === "mirror" ? "mirror" : "";
        live.pf = data.pf > 0 ? data.pf : 0;
        live.computed = data.computed || "";
        hero.builds = cleanLiveBuilds(data.hero.builds);
        hero.mains = data.mains || {};
        hero.valve = {};
        askValve(0);
        hero.cover = data.cover || null;
        if (!data.gemFiltered) {
            hero.builds.forEach(b => {
                b.n = censored(b.n);
            });
            data.gemFiltered = true;
        }
        heroAuthors = null;
        if (data.hero.p) hero.p = data.hero.p;
        hero.g = data.hero.g || null;
        hero.ga = data.hero.ga || null;
        hero.pa = data.hero.pa || null;
        hero.pv = data.hero.pv || null;
        hero.pb = data.hero.pb || null;
        hero.notes = data.hero.notes || null;
        hero.pr = data.hero.pr || null;
        hero.patched = hero.pr ? true : hero.builds.some(b => !!b.c);
        hero.ab = data.hero.ab && data.hero.ab.length === 4 ? data.hero.ab : null;
        DATA.items = data.items || [];
        DATA.itemArt = data.itemArt || [];
        DATA.itemActive = data.itemActive || [];
        Object.keys(data.authors || {}).forEach(id => {
            DATA.authors[id] = data.authors[id];
        });
        if (data.faces) DATA.faces = data.faces;
        placeHome(data.home, data.authors);
        placeCoached(data.coached, data.analysed);
        if (data.circles) DATA.circles = data.circles;
        if (data.ranks) DATA.ranks = data.ranks;
        if (data.windowDays !== undefined) DATA.windowDays = data.windowDays;
        if (data.usageDays) DATA.usageDays = data.usageDays;
        if (data.poolDays) DATA.poolDays = data.poolDays;
        applyGroups(data.groups);
        stockSignature = "";
        updateFreshness();
        drawAgain();
        syncKnown();
    }

    life.onDispose(() => {
        if (valid(setPane)) QOL.core.panel.delete(setPane);
        if (listMouseWas) {
            for (const [target, hit, children] of listMouseWas) {
                if (valid(target)) {
                    target.hittest = hit;
                    target.hittestchildren = children;
                }
            }
        }
        if (valid(annTip) && annTarget) clearAnnotationTip();
        if (valid(popup) && popup.BHasClass("Hidden")) syncPlayerCard(true);
    });
    hookBuildActions();
    try {
        makeMyBar();
    } catch (e) {
        error("Couldn't split My Builds", e);
    }
    const memory = recall();
    if (memory) {
        takeChips(memory);
        chipsKept = !!memory.kept;
        chipsUnsaved = !!memory.unsaved;
        if (COLUMNS.some(col => col.key === memory.sort)) {
            sort = memory.sort;
            sortTurned = !!memory.turned;
        }
    }
    updateFreshness();
    applyActive();
    hearTheGame();
    const openOnOurTab = !!(DATA.config && DATA.config.openOnHighMmr) || !!(memory && memory.tab);
    if (openOnOurTab) activate();
    const hello = workerCall("hello");
    if (!hello) error("Couldn't start the worker");
    else workerCall("drop", { pri: 2 });
    if (hello && hasPage && DATA_BUILD > 0) workerCall("data", { kind: "heroes", waited: false });
    recallTransport();
    if (viaBuilds) drawSync();
    startData();
    tryHero();
};
