"use strict";

(() => {
    const { findChild: child, findChildByClass: byClass } = QOL.core.panel;

    // hud.xml and the October Debugger capture. These are separate native
    // owners, including when the dashboard has its own instance of the shop.
    function sources(root) {
        const hud = () => child(root, "Hud");
        const core = () => byClass(hud(), "HudCore");
        const shop = () => child(core(), "CitadelHudHeroShop");
        const builds = () => child(core(), "CitadelHudHeroBuilds");
        function selected(owner = shop()) {
            const main = child(child(owner, "Shop"), "MainPanel");
            const lists = child(child(main, "ShopModsContainer"), "ShopModListsContainer");
            return child(lists, "ShopModsSelectedBuild");
        }
        function button(id, view = selected()) {
            return child(child(byClass(view, "BuildHeader"), "ControlButtons"), id);
        }
        function scene(owner) {
            return child(child(child(owner, "Shop"), "NavPanel"), "HeroScenePanel");
        }
        function quickbuy(owner) {
            return child(child(child(owner, "StatsAndModsContainer"), "LowerLeft"), "CitadelHudQuickbuy");
        }
        return { hud, core, shop, selected, builds, button, scene, quickbuy,
            popups: () => child(hud(), "PopupManager"), escape: () => child(hud(), "EscapeMenu") };
    }

    function discover(popup) {
        const content = child(popup, "BuildsContent");
        const selector = child(content, "HeroBuildSelector");
        const header = byClass(selector, "HeroSelectorHeader");
        const tabBar = byClass(header, "HeroSelectorTabContainer");
        const search = byClass(header, "SearchContainer");
        const main = byClass(selector, "MainContainer");
        const list = child(main, "HeroBuildList");
        const details = child(main, "BuildDetails");
        const box = child(search, "SearchBox");
        const entry = child(box, "SearchTextEntry");
        if (!tabBar) return null;
        let myTab = null;
        let publicTab = null;
        for (let i = 0, n = tabBar.GetChildCount(); i < n; i++) {
            const tab = tabBar.GetChild(i);
            if (tab.BHasClass("QolBuildsTab")) continue;
            if (tab.BHasClass("MyBuilds")) myTab = tab;
            if (tab.BHasClass("PublicBuilds")) publicTab = tab;
        }
        if (!list || !details || !entry || !myTab || !publicTab) return null;
        return { content, selector, header, tabBar, search, box, entry, main, list, details, myTab, publicTab,
            loading: child(main, "HeroBuildListLoading"), tags: byClass(search, "SearchTagsContainer"),
            refresh: child(search, "RefreshButton"), title: child(content, "Header") };
    }
    Object.assign(QOL.features.betterBuilds, { sources, discover });
})();
