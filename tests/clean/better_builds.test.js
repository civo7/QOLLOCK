"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHud, Sandbox, layout } = require("../../scripts/simulator");
const loadSettings = require("../load_settings_environment");

const popupLayout = path.resolve(__dirname, "../../panorama/layout/popups/citadel_popup_build_browser.xml");
const prefix = "Gem";
const build = { id: 28042, n: "Ascendant Ivy", a: 200, u: 100, s: 3, k: [2, 1], w: [[200, 100, 3, 20, 1, 75]] };
const hero = { id: 20, name: "Ivy", cls: "hero_ivy" };
const registry = { authors: { "200": ["Player", 103, 0, 9, "", 5, 1] }, heroes: [hero] };

function setup({ delayedPreview = false } = {}) {
    const hud = createHud();
    hud.assertLoaded();
    const { clock, doc } = hud;
    const context = new Sandbox({ clock, doc, name: "build browser popup" });
    const $ = context.global.$;
    const add = (parent, id, type = "Panel", classes = "") => {
        const p = $.CreatePanel(type, parent, id || "");
        for (const cls of classes.split(/\s+/).filter(Boolean)) p.AddClass(cls);
        return p;
    };
    doc.root.AddClass("connectedToGame");
    const manager = add(doc.root, "PopupManager");
    const core = add(doc.root, "", "Panel", "HudCore");
    const shop = add(core, "CitadelHudHeroShop");
    const heroBuilds = add(core, "CitadelHudHeroBuilds");
    const main = add(add(shop, "Shop"), "MainPanel");
    const selected = add(add(add(main, "ShopModsContainer"), "ShopModListsContainer"), "ShopModsSelectedBuild");
    const categories = add(selected, "CategoryContainer");
    const category = add(categories, "Category");
    category.style.height = "120px";
    heroBuilds.SetAttributeString("{d:selected_hero_build_id}", String(build.id));
    heroBuilds.SetAttributeString("{d:selected_hero_build_version}", "2");
    const popup = add(manager, "BuildPopup", "PopupBuildBrowser");
    const layouts = path.resolve(__dirname, "../../panorama/layout");
    const snippets = new Map([popupLayout, path.join(layouts, "ql_better_builds/syncpop.xml")]
        .flatMap(file => Array.from(fs.readFileSync(file, "utf8")
            .matchAll(/<snippet name="([^"]+)">([\s\S]+?)<\/snippet>/g), m => [m[1], m[2]])));
    const requests = [];
    const services = new Map();
    const favourites = [];
    let overlay = null;
    const confirmations = [];
    const load = (sandbox, file) => {
        // In Panorama a zero-delay callback runs on the next frame.
        sandbox.global.$.Schedule = (delay, fn) => clock.schedule(Math.max(1 / 60, delay), fn);
        const scripts = layout.parseLayoutScripts(file);
        assert.deepEqual(scripts.missing, []);
        for (const { absPath } of scripts.scripts) sandbox.load(absPath);
        assert.deepEqual(sandbox.loadErrors, []);
    };
    function service(panel, url) {
        const name = url.match(/\/(worker|shop)\.vxml_c$/)?.[1];
        if (!name) return true;
        const sb = new Sandbox({ clock, doc, name });
        services.set(panel, sb);
        Object.assign(sb.global.$, {
            CreatePanel(...args) {
                const created = $.CreatePanel(...args);
                if (args[0] === "CitadelHTMLPanel") created.receiver = sb;
                return created;
            },
            GetContextPanel: () => panel,
            Localize: $.Localize
        });
        sb.onEvent("CitadelHudHeroBuildsToggleFavoriteBuild", (target, id) => favourites.push({ target, id }));
        sb.onEvent("Activated", target => {
            if (overlay && target.id === "QolBuildsSync") overlay.dispatch("Activated", [target, "mouse"]);
        });
        load(sb, path.join(layouts, "ql_better_builds", name + ".xml"));
        return true;
    }
    function mountOverlay() {
        const panel = add(doc.absRoot, "Overlay", "CitadelOverlay");
        overlay = new Sandbox({ clock, doc, name: "overlay" });
        Object.assign(overlay.global.$, { CreatePanel: $.CreatePanel, GetContextPanel: () => panel });
        load(overlay, path.join(layouts, "citadel_hud_and_db_overlay.xml"));
        services.set(panel, overlay);
        return panel;
    }
    const create = $.CreatePanel;
    $.GetContextPanel = () => popup;
    $.CreatePanelWithCurrentContext = parent => $.CreatePanel("Panel", parent, "");
    $.CreatePanel = (type, parent, id, props) => {
        const p = create(type, parent, id, props);
        p.BLoadLayout = url => service(p, url);
        p.MoveChildAfter = (item, before) => {
            const next = p.Children().filter(c => c !== item);
            p.MoveChildBefore(item, next[next.indexOf(before) + 1]);
        };
        p.BHasHoverStyle = () => false;
        p.BHasKeyFocus = () => false;
        p.GetPositionWithinWindow = () => ({ x: 0, y: 0 });
        p.ClearPanelEvent = event => p.SetPanelEvent(event, null);
        if (type === "CitadelHeroBuildsSelector" && !id) {
            add(p, "SearchTextEntry", "TextEntry");
            add(p, "BuildDetails");
        }
        if (props?.class) for (const cls of props.class.split(" ")) p.AddClass(cls);
        if (type === "CitadelAvatarImage") p.SetAccountID = () => {};
        if (type === "CitadelHTMLPanel") p.SetURL = url => {
            const command = JSON.parse(decodeURIComponent(url.split("#bg=")[1]));
            assert.match(url, /^https:\/\/relay\.blackmore\.academy\/\#bg=/);
            requests.push({ p, command });
        };
        p.BLoadLayoutSnippet = name => {
            const stack = [];
            for (const [, close, tag, attrs, end] of snippets.get(name).matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
                if (close) { stack.pop(); continue; }
                const attr = Object.fromEntries(Array.from(attrs.matchAll(/([\w-]+)="([^"]*)"/g), m => [m[1], m[2]]));
                const item = stack.length ? add(stack.at(-1), attr.id, tag, attr.class) : p;
                if (item === p && attr.class) for (const cls of attr.class.split(" ")) p.AddClass(cls);
                if (attr.text) item.text = attr.text;
                if (!end) stack.push(item);
            }
            return true;
        };
        return p;
    };
    // Build events carry the ID to the selector's panel callback. The
    // simulator also supplies the target as a routing argument.
    const register = $.RegisterEventHandler;
    $.RegisterEventHandler = (name, target, fn) => register(name, target,
        name === "CitadelBuildBrowserSelectBuild" ? (_target, ...args) => fn(...args) : fn);
    const nativeLocalize = $.Localize;
    $.Localize = (key, source) => {
        if (key === "{g:citadel_filtered_string:gem_name}") return source.GetDialogVariable("gem_name");
        if (key === "#hero_ivy") return "Ivy";
        if (key === "#Citadel_HeroBuilds_DefaultHeroBuild") return "Default " + source.GetDialogVariable("hero_name") + " Build";
        if (key.startsWith("{")) return source.GetAttributeString(key, key);
        return nativeLocalize(key, source);
    };
    const activate = target => {
        const receiver = services.get(target);
        if (receiver) receiver.dispatch("Activated", [target, "mouse"]);
        else target.activate();
    };
    context.onEvent("Activated", activate);
    const hudApi = hud.sandbox.global.$;
    const hudCreate = hudApi.CreatePanel;
    doc.absRoot.BLoadLayout = () => true;
    hudApi.CreatePanel = (type, parent, id, props) => id === "QolBetterBuildsShop"
        ? $.CreatePanel(type, parent, id, props) : hudCreate(type, parent, id, props);
    hud.sandbox.onEvent("Activated", target => {
        if (services.has(target)) activate(target);
    });
    context.onEvent("CitadelBuildBrowserSelectBuild", (target, id) => {
        if (!delayedPreview) target.FindChildTraverse("BuildDetails").SetAttributeString("{d:selected_hero_build_id}", String(id));
    });
    context.onEvent("CitadelBuildBrowserPopupConfirmBuild", target => confirmations.push(target));

    const content = add(popup, "BuildsContent");
    add(content, "Header");
    const tabFilters = [];
    context.onEvent("CitadelBuildBrowserSetTabFilter", (selector, filter) => {
        assert.equal(selector.GetParent(), content);
        assert.ok(!byClass("Host")[0].BHasClass("GemShown"));
        assert.equal(selector.BHasClass("ShowMyBuilds"), filter === 1);
        assert.equal(selector.BHasClass("ShowPublicBuilds"), filter === 2);
        tabFilters.push(filter);
    });

    function mount() {
        const selector = add(content, "HeroBuildSelector", "CitadelHeroBuildsSelector", "ShowMyBuilds");
        const header = add(selector, "", "Panel", "HeroSelectorHeader");
        const tabs = add(header, "", "Panel", "HeroSelectorTabContainer");
        const my = add(tabs, "", "Panel", "HeroSelectorTab MyBuilds");
        const publicTab = add(tabs, "", "Panel", "HeroSelectorTab PublicBuilds");
        add(my, "", "Label", "TabLabel").text = "My Builds";
        add(publicTab, "", "Label", "TabLabel").text = "Public Builds";
        const search = add(header, "", "Panel", "SearchContainer");
        add(add(search, "", "Panel", "SearchTagsContainer"), "SearchTagList");
        add(search, "RefreshButton");
        const entry = add(add(search, "SearchBox"), "SearchTextEntry", "TextEntry");
        const main = add(selector, "", "Panel", "MainContainer");
        const list = add(main, "HeroBuildList");
        const loadingList = add(main, "HeroBuildListLoading");
        const details = add(main, "BuildDetails");
        const defaultRow = add(list, "", "Panel", "HeroBuildListItem DefaultBuild");
        defaultRow.SetAttributeString("{s:selected_hero_build_name}", "Default Ivy Build");
        defaultRow.SetAttributeString("{d:build_creator}", "0");
        defaultRow.SetPanelEvent("onactivate", () => context.dispatch("CitadelBuildBrowserSelectBuild", [selector, 10]));
        const row = add(list, "", "Panel", "HeroBuildListItem");
        row.SetAttributeString("{s:selected_hero_build_name}", build.n);
        row.SetAttributeString("{d:build_creator}", String(build.a));
        row.AddClass("Favorite");
        row.SetPanelEvent("onactivate", () => {
            context.dispatch("CitadelBuildBrowserSelectBuild", [selector, build.id]);
            row.AddClass("Selected");
        });
        const right = add(row, "RightPanel");
        const star = add(add(right, "", "Panel", "InfoContainer"), "FavoriteIcon");
        star.SetPanelEvent("onactivate", () => row.AddClass("Favorite"));
        const nameArea = add(row, "BuildNameArea");
        const use = add(nameArea, "", "CitadelButton");
        use.SetPanelEvent("onactivate", () => popup.AddClass("Hidden"));
        const name = add(add(nameArea, "", "Panel", "nameRow"), "", "Label", "BuildName");
        name.text = build.n;
        return { selector, entry, list, loadingList, details, my, publicTab, row, name, nameArea };
    }
    load(context, popupLayout);
    const { QOL: Q, WrapConfigForStorage } = hud.sandbox.global;
    const config = Q.buildDefaultConfig();
    function configure(value, language = 0) {
        const raw = WrapConfigForStorage({ ...config, ENABLE_BETTER_BUILDS: value, LANGUAGE: language });
        assert.ok(Q.core.persistence.writeStorageConfigRawToUi(doc.absRoot, raw).acceptedCount);
    }
    function reply(index, answer, part = null) {
        const { p, command } = requests[index];
        const receiver = p.receiver || context;
        const raw = JSON.stringify(answer);
        const middle = Math.floor(raw.length / 2);
        if (part === null) receiver.dispatch("HTMLTitle", [p, "BG1|" + command.id + "|0/1|" + raw]);
        else receiver.dispatch("HTMLTitle", [p, "BG1|" + command.id + "|" + part + "/2|" +
            (part === 0 ? raw.slice(0, middle) : raw.slice(middle))]);
    }
    function find(name) { return popup.FindChildTraverse(prefix + name); }
    function byClass(name) { return popup.FindChildrenWithClassTraverse(prefix + name); }
    function assertClean() {
        assert.deepEqual(clock.errors, []);
        assert.deepEqual(doc.eventErrors, []);
        for (const sandbox of [context, ...services.values()]) {
            assert.deepEqual(sandbox.loadErrors, []);
            assert.deepEqual(sandbox.messages.filter(message => /\[ERROR\]|\[BetterBuildBrowser\]/.test(message)), []);
        }
    }
    return { doc, clock, context, popup, mount, requests, tabFilters, configure, reply, find, byClass, assertClean,
        category, selected, services, favourites, confirmations, mountOverlay, add };
}

test("Shop setting round-trips through the current clipboard codec with a default of off", () => {
    const { global: g } = loadSettings();
    const config = g.QOL.buildDefaultConfig();
    assert.equal(config.ENABLE_BETTER_BUILDS, 0);
    const code = g.QOL.ui.configTab.getCurrentExportSettingsString({ ...config, ENABLE_BETTER_BUILDS: 1 });
    const raw = g.QOL.persistence.fromBase64Url(code.split(":")[1]);
    assert.equal(g.QOL.persistence.deserializeSettings(raw).ENABLE_BETTER_BUILDS, 1);
    assert.equal(g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(code).candidateConfig.ENABLE_BETTER_BUILDS, 1);
});

function answerFeed(e, builds = [build]) {
    let received = false;
    for (let i = 0; i < e.requests.length; i++) {
        assert.ok(i < 12, "unexpected relay loop");
        const { command } = e.requests[i];
        switch (command.cmd) {
            case "prefs":
                e.reply(i, { prefs: {} });
                break;
            case "heroes":
                e.reply(i, registry, 1);
                e.reply(i, registry, 1);
                assert.ok(!e.requests.some(r => r.command.cmd === "hero"));
                e.reply(i, registry, 0);
                break;
            case "hero":
                assert.equal(command.hero.id, hero.id);
                assert.deepEqual(command.regions, ["NA", "EU", "ASIA", "SA", "OCE"]);
                e.reply(i, { hero: { ...hero, builds }, authors: registry.authors });
                received = true;
                break;
            case "players":
                e.reply(i, { players: { "200": { total: 20, rc: 3, b: 103 } } });
                break;
            case "registry":
                e.reply(i, registry);
                break;
            default:
                assert.fail("Unexpected relay command " + command.cmd);
        }
        e.clock.advance(100);
    }
    assert.ok(received);
    e.clock.advance(500);
    e.assertClean();
}

function openBrowser(e) {
    const native = e.mount();
    e.configure(1);
    e.clock.advance(1800);
    e.byClass("Tab")[0].activate();
    answerFeed(e);
    return native;
}

test("High MMR waits for the selector, reassembles relay data and delegates native actions", () => {
    const e = setup();
    e.clock.advance(1500);
    assert.equal(e.requests.length, 0);
    e.configure(1);
    e.clock.advance(1800);
    assert.equal(e.byClass("Tab").length, 0);
    const native = e.mount();
    e.clock.advance(1200);
    assert.equal(e.byClass("TabLabel")[0].text, "High MMR");
    assert.ok(!e.byClass("Host")[0].BHasClass("GemShown"));
    e.byClass("Tab")[0].activate();
    answerFeed(e, [build, { ...build, id: -1 }, { ...build, id: "123oops" }, { ...build, id: 34, w: [null] }]);
    assert.equal(e.byClass("Row").length, 1);
    assert.match(e.find("Name").text, /Ascendant Ivy.*28042/);
    assert.equal(e.byClass("ChipTop500").length, 1);
    assert.equal(e.byClass("ChipDlns").length, 1);
    assert.ok(e.byClass("Host")[0].BHasClass("GemShown"));
    e.byClass("Row")[0].activate();
    assert.equal(native.details.GetAttributeString("{d:selected_hero_build_id}", ""), String(build.id));
    assert.equal(e.confirmations.length, 0);
    e.find("Star").activate();
    e.clock.advance(100);
    assert.deepEqual(e.favourites.map(item => item.id), [build.id]);
    e.find("Use").activate();
    assert.deepEqual(e.confirmations, [native.selector]);
    const tabs = e.popup.FindChildrenWithClassTraverse("QolBuildsTab");
    tabs[1].activate();
    e.clock.advance(200);
    e.byClass("Tab")[0].activate();
    tabs[0].activate();
    assert.deepEqual(e.tabFilters, [2, 1]);
    e.assertClean();
});

test("preferences keep clipboard notes and automatic actions opt-in and survive closing the browser", () => {
    const e = setup();
    const native = openBrowser(e);
    e.find("Settings").activate();
    e.clock.advance(100);
    for (const option of ["Preview", "Notes", "Auto", "Queue"]) {
        assert.ok(e.find("Set" + option + "_off").BHasClass("GemSetOptOn"), option);
    }
    e.find("SetNotes_on").activate();
    e.clock.advance(1200);
    const saved = e.requests.findIndex(r => r.command.set?.view);
    assert.ok(saved >= 0);
    const prefs = e.requests[saved].command.set;
    assert.equal(prefs.view.mmrNotes, true);
    assert.equal(prefs.view.previewNotes, false);
    assert.equal(prefs.view.autoRequeue, false);
    assert.equal(prefs.view.autoUpdate, false);
    e.reply(saved, { prefs });
    e.popup.AddClass("Hidden");
    e.clock.advance(700);
    assert.equal(e.byClass("Tab").length, 0);
    assert.ok(!native.selector.BHasClass("QolBuildsMounted"));
    assert.ok(native.name.IsValid());
    assert.equal(native.name.text, build.n);
    e.popup.RemoveClass("Hidden");
    e.clock.advance(1400);
    assert.equal(e.byClass("Tab").length, 1);
    e.find("Settings").activate();
    e.clock.advance(150);
    assert.ok(e.find("SetNotes_on").BHasClass("GemSetOptOn"));
    e.assertClean();
});

test("language, selector replacement and disable retire stale browser work and leave native controls intact", () => {
    const e = setup();
    const old = e.mount();
    e.configure(1, 1);
    e.clock.advance(1800);
    assert.equal(e.byClass("TabLabel")[0].text, "Высокий рейтинг");
    e.byClass("Tab")[0].activate();
    const pending = e.requests.findIndex(r => r.command.mod);
    assert.ok(pending >= 0);
    const count = e.requests.length;
    old.selector.SetParent(e.doc.create("Panel"));
    const next = e.mount();
    e.reply(pending, { prefs: {} });
    assert.equal(e.requests.length, count);
    e.clock.advance(1400);
    assert.ok(!old.selector.BHasClass("QolBuildsMounted"));
    assert.equal(old.selector.FindChildrenWithClassTraverse("GemTab").length, 0);
    assert.ok(next.selector.BHasClass("QolBuildsMounted"));
    assert.equal(e.byClass("Tab").length, 1);
    e.configure(1, 2);
    e.clock.advance(1400);
    assert.equal(e.byClass("TabLabel")[0].text, "High MMR");
    e.configure(0);
    e.clock.advance(1500);
    assert.ok(!next.selector.BHasClass("QolBuildsMounted"));
    assert.ok(next.my.IsValid() && next.publicTab.IsValid());
    assert.equal(e.byClass("Tab").length, 0);
    assert.equal(e.popup.FindChildrenWithClassTraverse("QolBuildsTab").length, 0);
    assert.ok(!e.doc.absRoot.FindChild("QolBetterBuildsWorker"));
    assert.ok(!e.doc.absRoot.FindChild("QolBetterBuildsShop"));
    e.assertClean();
});

test("the shop restores category sizes and applies saved preferences on re-enable", () => {
    const e = setup();
    e.configure(1);
    e.clock.advance(4000);
    assert.equal(e.category.style.height, "fit-children");
    assert.equal(e.category.style.minHeight, "120px");
    assert.ok(e.selected.FindChildTraverse("GemCheck"));
    assert.deepEqual(e.requests.map(r => r.command.cmd), ["prefs"]);
    e.reply(0, { prefs: { view: { wholeCats: false } } });
    e.clock.advance(200);
    assert.equal(e.category.style.height, "120px");
    assert.ok(e.doc.absRoot.BHasClass("GemWholeOff"));
    e.configure(0);
    e.clock.advance(1300);
    assert.ok(!e.selected.FindChildTraverse("GemCheck"));
    assert.ok(!e.doc.absRoot.BHasClass("GemWholeOff"));
    e.configure(1);
    e.clock.advance(2000);
    assert.ok(e.doc.absRoot.BHasClass("GemWholeOff"));
    assert.equal(e.category.style.height, "120px");
    assert.equal(e.requests.length, 1);
    e.assertClean();
});

test("retiring the shop closes its overlay confirmation without approving a sync", () => {
    const e = setup();
    const panel = e.mountOverlay();
    e.configure(1);
    e.clock.advance(1600);
    const carrier = e.add(e.doc.absRoot, "QolBuildsSync");
    carrier.SetAttributeString("bb_syncpop", JSON.stringify({
        v: 1, show: "confirm", flow: "on", nonce: 1, at: 1600, estimateMs: 20000
    }));
    e.services.get(panel).dispatch("Activated", [carrier, "mouse"]);
    e.clock.advance(200);
    e.assertClean();
    assert.ok(panel.FindChildTraverse("GemSyncPopGo"));
    assert.ok(panel.FindChildTraverse("GemSyncPopCancel"));
    e.configure(0);
    e.clock.advance(1500);
    assert.ok(!panel.FindChildTraverse("GemSyncPopHost"));
    assert.deepEqual(e.requests.map(r => r.command.cmd), ["prefs"]);
    e.assertClean();
});

test("a pending Use Build cannot confirm a result on a detached selector", () => {
    const e = setup({ delayedPreview: true });
    const native = openBrowser(e);
    e.find("Use").activate();
    e.clock.advance(100);
    assert.equal(e.confirmations.length, 0);
    native.selector.SetParent(e.doc.create("Panel"));
    native.details.SetAttributeString("{d:selected_hero_build_id}", String(build.id));
    e.mount();
    e.clock.advance(1500);
    assert.equal(e.confirmations.length, 0);
    e.assertClean();
});

test("replacing the selected build releases the old strip and category heights", () => {
    const e = setup();
    e.configure(1);
    e.clock.advance(4000);
    const lists = e.selected.GetParent();
    assert.ok(e.selected.FindChild("GemStrip"));
    e.selected.SetParent(e.doc.create("Panel"));
    const next = e.add(lists, "ShopModsSelectedBuild");
    const second = e.add(e.add(next, "CategoryContainer"), "Category");
    second.style.height = "135px";
    e.clock.advance(4000);
    assert.equal(e.category.style.height, "120px");
    assert.ok(!e.selected.FindChild("GemStrip"));
    assert.ok(next.FindChild("GemStrip"));
    assert.equal(second.style.height, "fit-children");
    e.configure(0);
    e.clock.advance(1500);
    assert.equal(second.style.height, "135px");
    assert.ok(!next.FindChild("GemStrip"));
    e.assertClean();
});

test("popup stylesheet styles replacement QolBuildsTab tabs inside PopupBuildBrowser scope", () => {
    const wrapperCss = fs.readFileSync(path.resolve(__dirname, "../../panorama/styles/popups/citadel_popup_build_browser.css"), "utf8");
    assert.match(wrapperCss, /@import\s+url\("s2r:\/\/panorama\/styles\/features\/ql_feat_better_builds\.vcss_c"\);/);

    const css = fs.readFileSync(path.resolve(__dirname, "../../panorama/styles/features/ql_feat_better_builds.css"), "utf8");
    assert.match(css, /\.QolBuildsTab\s*\{[^}]*min-width:\s*150px;[^}]*flow-children:\s*right;/s);
    assert.match(css, /\.QolBuildsTab\.MyBuilds\s+\.tab_icon\s*\{[^}]*icon_star\.vsvg/s);
    assert.match(css, /\.QolBuildsTab\.PublicBuilds\s+\.tab_icon\s*\{[^}]*icon_globe\.vsvg/s);
    assert.match(css, /\.QolBuildsTab\s+\.TabLabel\s*\{[^}]*font-size:\s*26px;[^}]*text-transform:\s*uppercase;/s);
    assert.match(css, /\.ShowMyBuilds\s+\.QolBuildsTab\.MyBuilds\s+\.tab_bg,\s*\.ShowPublicBuilds\s+\.QolBuildsTab\.PublicBuilds\s+\.tab_bg\s*\{[^}]*visibility:\s*visible;/s);
    assert.match(css, /\.ShowMyBuilds\s+\.QolBuildsTab\.MyBuilds\s+\.TabLabel,\s*\.ShowPublicBuilds\s+\.QolBuildsTab\.PublicBuilds\s+\.TabLabel\s*\{[^}]*color:\s*#10130D;/s);
    assert.match(css, /\.ShowMyBuilds\s+\.QolBuildsTab\.MyBuilds\s+\.tab_icon,\s*\.ShowPublicBuilds\s+\.QolBuildsTab\.PublicBuilds\s+\.tab_icon\s*\{[^}]*wash-color:\s*#10130D;/s);
});
