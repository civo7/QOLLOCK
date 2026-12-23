// =============================================================================
// QOLLOCK — ui/window.js
// =============================================================================
// OWNS:        Settings window lifecycle: opening/closing, focus management,
//              tab rail layout, active tab routing, footer buttons (Discord,
//              Cloud Save, Version), content container synchronization.
// DOES NOT OWN: Low-level control DOM rendering (ui/renderer.js),
//               Manifest execution (core/ql_feature_registry.js),
//               Config persistence (core/ql_persistence.js, core/ql_config_store.js).
// DEPENDS ON:  core/ql_namespace.js, ui/renderer.js, ui/ql_settings_tabs.js, core/ql_panel_helpers.js
// USED BY:     hud_escape_menu.xml, ql_settings.js
// =============================================================================

(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL) ||
        (typeof QOL !== "undefined" ? QOL : null);
    if (!Q) {
        $.Msg("[QOLLock] ui/window: QOL namespace missing — aborting.");
        return;
    }
    Q.ui = Q.ui || {};

    // =========================================================================
    // Helpers & Safety
    // =========================================================================

    const isAlive = Q.core.panel.isAlive;

    const createPanel = Q.core.panel.create;
    const findChild = Q.core.panel.findChild;

    const localize = Q.ui.renderer.localize;

    // =========================================================================
    // Window State
    // =========================================================================

    let _window = null;
    let _header = null;
    let _contentHost = null;
    let _contentList = null;
    let _activeTab = (typeof globalThis.currentTab !== "undefined") ? globalThis.currentTab : "Support";
    const _tabRenderers = new Map();
    let _bootAttempts = 0;
    const MAX_BOOT_ATTEMPTS = 30;
    let _settingsToggleDebounceUntilMs = 0;
    let _settingsOpenGuardUntilMs = 0;
    let _cancelConsumedUntilMs = 0;
    let _uiBuilt = false;
    let _tabTransitionTimer = null;
    let _tabTransitionGeneration = 0;

    const cancelTabTransition = () => {
        const generation = ++_tabTransitionGeneration;
        if (_tabTransitionTimer !== null) {
            try { $.CancelScheduled(_tabTransitionTimer); } catch (_) {}
            _tabTransitionTimer = null;
        }
        return generation;
    };

    // =========================================================================
    // Shell Resolution
    // =========================================================================

    const getSettingsListPanel = () => {
        let ctx = null;
        try { ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null; } catch (_) {}
        if (!ctx || !ctx.FindChildTraverse) return isAlive(_contentList) ? _contentList : null;
        let list = null;
        try { list = ctx.FindChildTraverse("SettingsList"); } catch (_) { list = null; }
        if (!isAlive(list)) return isAlive(_contentList) ? _contentList : null;
        return list;
    };

    const findShell = () => {
        let ctx = null;
        try {
            ctx = $.GetContextPanel ? $.GetContextPanel() : null;
        } catch (_) {}

        let root = ctx;
        while (root && root.GetParent && isAlive(root.GetParent())) {
            root = root.GetParent();
        }

        const candidate = (ctx?.FindChildTraverse ? ctx.FindChildTraverse("SettingsWindow") : null) ||
            (root?.FindChildTraverse ? root.FindChildTraverse("SettingsWindow") : null);

        if (!candidate || !isAlive(candidate)) return null;
        if (candidate === _window) return _window;
        if (isAlive(_window)) _window.RemoveClass("Visible");
        if (isAlive(_contentList)) _contentList.RemoveClass("TabFading");
        cancelTabTransition();
        if (_window) {
            _settingsListActiveRenderSig = "";
            _settingsListRowSyncFns = [];
            for (const key of Object.keys(_settingsListContentPanelBySig)) delete _settingsListContentPanelBySig[key];
            for (const key of Object.keys(_settingsListRowSyncFnsBySig)) delete _settingsListRowSyncFnsBySig[key];
            _settingsListRefreshToken++;
            _settingsListSoftRefreshToken++;
            _settingsListRefreshForcePending = false;
            _uiBuilt = false;
            globalThis.gSettingsUiBuilt = false;
            globalThis.gSettingsListLastRenderSig = "";
            globalThis.gSettingsListActiveRenderSig = "";
            globalThis.gSettingsListSearchModeActive = false;
        }

        _window = candidate;
        _window.hittest = true;

        // Prevent click fall-through to background
        _window.SetPanelEvent("onactivate", () => {});
        _window.SetPanelEvent("oncancel", handleSettingsWindowCancel);

        _header = _window.FindChildTraverse("SettingsHeader");
        const body = _window.FindChildTraverse("SettingsBody") || _window;

        _contentHost = body.FindChildTraverse("SettingsContentHost");
        if (!_contentHost) {
            _contentHost = createPanel("Panel", body, "SettingsContentHost");
        }

        _contentList = body.FindChildTraverse("SettingsList");
        if (!_contentList && _contentHost) {
            _contentList = createPanel("Panel", _contentHost, "SettingsList");
        } else if (_contentList && _contentHost && _contentList.GetParent && _contentList.GetParent() !== _contentHost) {
            try { _contentList.SetParent(_contentHost); } catch (_) {}
        }

        const closeBtn = _header ? _header.FindChildTraverse("CloseBtn") : null;
        if (closeBtn) {
            closeBtn.SetPanelEvent("onactivate", () => {
                forceCloseModSettings();
            });
        }

        return _window;
    };

    // =========================================================================
    // Tab Rail
    // =========================================================================

    const saveLabelByButton = new WeakMap();
    const getTabDisplayName = Q.ui.tabs.GetSettingsTabDisplayName;
    const currentTabName = () => typeof globalThis.currentTab !== "undefined" ? globalThis.currentTab : _activeTab;
    const tabSuffix = tabName => String(tabName).replace(/[^A-Za-z0-9]/g, "");

    const ensureRailChild = (type, parent, id, properties) =>
        findChild(parent, id) || createPanel(type, parent, id, properties);

    const moveRailChildBefore = (parent, child, next) => {
        if (!child || !next || !parent.MoveChildBefore) return;
        try { parent.MoveChildBefore(child, next); }
        catch (error) { $.Msg(`[QOLLock] Could not order settings rail: ${error}`); }
    };

    const tabHostFor = win => findChild(win, "SettingsBody") || win;
    const findTabBar = win => findChild(tabHostFor(win), "SettingsTabBar");
    const isCurrentTabBar = bar => findTabBar(findChild($.GetContextPanel(), "SettingsWindow")) === bar;

    const ensureTabBar = win => {
        if (!isAlive(win)) return null;
        const host = tabHostFor(win);
        let bar = findChild(host, "SettingsTabBar");
        if (!bar) {
            const staleBar = win.FindChildTraverse("SettingsTabBar");
            if (staleBar) staleBar.DeleteAsync(0);
            bar = createPanel("Panel", host, "SettingsTabBar");
        }
        moveRailChildBefore(host, bar, findChild(host, "SettingsContentHost"));
        return bar;
    };

    const buildTabRail = tabBar => {
        if (!tabBar) return;
        for (const id of ["SettingsSearchWrap", "SettingsTabRailActions", "SettingsTabRailSpacer",
            "TabButton_Layout", "TabButton_Main", "TabButton_UI"]) {
            const stale = tabBar.FindChildTraverse(id);
            if (stale) stale.DeleteAsync(0);
        }

        const tabListHost = ensureRailChild("Panel", tabBar, "SettingsTabRailTabs");
        if (tabListHost) tabListHost.RemoveAndDeleteChildren();
        for (const group of Q.ui.tabs.GetSettingsTabGroups()) {
            const groupKey = String(group.title || "").replace(/\s+/g, "");
            const groupId = `SettingsTabRailGroup_${groupKey}`;
            const groupPanel = createPanel("Panel", tabListHost, groupId);
            if (!groupPanel) continue;
            groupPanel.AddClass("SettingsTabRailGroup");

            const groupLabel = createPanel("Label", groupPanel, "");
            if (groupLabel) {
                groupLabel.AddClass("SettingsTabRailGroupLabel");
                groupLabel.text = localize(group.title, true);
            }

            const groupRule = createPanel("Panel", groupPanel, "");
            if (groupRule) groupRule.AddClass("SettingsTabRailGroupRule");

            const groupTabs = createPanel("Panel", groupPanel, "");
            if (!groupTabs) continue;
            groupTabs.AddClass("SettingsTabRailGroupTabs");

            for (const tabName of group.tabs) {
                const suffix = tabSuffix(tabName);
                const buttonId = `TabButton_${suffix}`;
                const tabBtn = createPanel("Button", groupTabs, buttonId);
                if (!tabBtn) continue;
                tabBtn.AddClass("TabItem");
                tabBtn.AddClass(`TabItem_${suffix}`);

                const iconSrc = Q.ui.tabs.GetSettingsTabIconSource(tabName);
                if (iconSrc) {
                    const icon = createPanel("Image", tabBtn, "TabIcon", {
                        src: iconSrc,
                        defaultsrc: "",
                        scaling: "contain",
                    });
                    if (icon) {
                        icon.AddClass("TabIcon");
                        icon.AddClass(`TabIcon_${suffix}`);
                    }
                }

                createPanel("Label", tabBtn, "TabLabel");
                tabBtn.SetPanelEvent("onactivate", () => {
                    if (isCurrentTabBar(tabBar) && findChild(tabBar, "SettingsTabRailTabs") === tabListHost &&
                        findChild(tabListHost, groupId) === groupPanel &&
                        findChild(groupTabs, buttonId) === tabBtn && groupTabs.GetParent() === groupPanel) {
                        setActiveTabAndRefresh(tabName);
                    }
                });
            }
        }

        const spacer = ensureRailChild("Panel", tabBar, "SettingsTabRailSpacerMain");
        if (spacer) spacer.AddClass("SettingsTabRailSpacerMain");
        const footer = buildTabFooter(tabBar);
        moveRailChildBefore(tabBar, spacer, footer);
        moveRailChildBefore(tabBar, tabListHost, spacer);
        syncTabActiveStates(tabBar);
    };

    const rebuildTabs = () => buildTabRail(ensureTabBar(findShell()));
    const rebuildFooter = () => {
        buildTabFooter(ensureTabBar(findShell()));
    };

    const ensureDiscordTextureLogo = (targetBtn, logoId, logoClass) => {
        if (!targetBtn) return;
        const resolvedLogoId = logoId || "FooterDiscordLogoTexture";
        const resolvedLogoClass = logoClass || "FooterDiscordLogoTexture";

        const legacyCssLogo = targetBtn.FindChildTraverse ? targetBtn.FindChildTraverse("FooterDiscordLogoCss") : null;
        if (legacyCssLogo && legacyCssLogo.DeleteAsync) legacyCssLogo.DeleteAsync(0);

        let logoImage = targetBtn.FindChildTraverse ? targetBtn.FindChildTraverse(resolvedLogoId) : null;
        if (!logoImage) {
            logoImage = $.CreatePanel ? $.CreatePanel("Image", targetBtn, resolvedLogoId) : createPanel("Image", targetBtn, resolvedLogoId);
        }
        if (!logoImage) return;

        logoImage.AddClass(resolvedLogoClass);
        if (logoImage.SetImage) {
            logoImage.SetImage("s2r://panorama/images/qollock/discord_logo_png.vtex");
        }
    };

    const ensureDiscordFooterTextureLogo = (discordFooterBtn) => {
        ensureDiscordTextureLogo(discordFooterBtn, "FooterDiscordLogoTexture", "FooterDiscordLogoTexture");
    };

    const buildTabFooter = tabBar => {
        if (!tabBar) return null;
        const footer = ensureRailChild("Panel", tabBar, "SettingsTabRailFooter");
        if (!footer) return null;
        footer.AddClass("SettingsTabRailFooter");
        const bindFooterAction = (button, activate) => {
            const id = button.id;
            button.SetPanelEvent("onactivate", () => {
                if (isCurrentTabBar(tabBar) && findChild(tabBar, "SettingsTabRailFooter") === footer &&
                    findChild(footer, id) === button) activate();
            });
        };
        const rule = ensureRailChild("Panel", footer, "SettingsTabRailFooterRule");
        if (rule) rule.AddClass("SettingsTabRailFooterRule");

        for (const id of ["FooterNewsLinkButton", "FooterDiscordLinkButton", "FooterSupportTabButton", "SideNavCreditRow"]) {
            const stale = tabBar.FindChildTraverse(id);
            if (stale) stale.DeleteAsync(0);
        }

        const discordBtn = ensureRailChild("Button", footer, "FooterDiscordRailButton");
        if (discordBtn) {
            discordBtn.AddClass("TabItem");
            discordBtn.AddClass("FooterDiscordRailBtn");
            ensureDiscordFooterTextureLogo(discordBtn);
            const icon = findChild(discordBtn, "FooterDiscordLogoTexture");
            const label = ensureRailChild("Label", discordBtn, "TabLabel");
            if (label) label.text = localize("DISCORD", true);
            moveRailChildBefore(discordBtn, icon, label);
            bindFooterAction(discordBtn, () => {
                try { $.DispatchEvent("ExternalBrowserGoToURL", "https://discord.gg/npCvuMcTY7"); } catch (_) {}
            });
        }

        const saveBtn = ensureRailChild("Button", footer, "FooterSaveBuildButton");
        if (saveBtn) {
            saveBtn.AddClass("TabItem");
            saveBtn.AddClass("FooterSaveBuildTab");
            const icon = ensureRailChild("Image", saveBtn, "TabIcon", {
                src: "s2r://panorama/images/icons/icon_download.vsvg",
                defaultsrc: "",
                scaling: "contain",
            });
            if (icon) {
                icon.AddClass("TabIcon");
                icon.AddClass("FooterSaveBuildIcon");
            }
            const label = ensureRailChild("Label", saveBtn, "TabLabel");
            // Preserve cloud sync feedback only for the same label, not a reused ID.
            if (label !== saveLabelByButton.get(saveBtn)) {
                saveLabelByButton.set(saveBtn, label);
                saveBtn.RemoveClass("SuccessState");
                saveBtn.RemoveClass("FailureState");
            }
            if (label && !saveBtn.BHasClass("SuccessState") && !saveBtn.BHasClass("FailureState")) {
                label.text = localize("SAVE", true);
            }
            moveRailChildBefore(saveBtn, icon, label);
            bindFooterAction(saveBtn, () => {
                if (!label || findChild(saveBtn, "TabLabel") !== label) return;
                try { Q.tooltip?.hideRowTooltip?.(); } catch (_) {}
                Q.ui.cloudSync?.activateSaveFromUi?.(saveBtn, label);
            });
        }

        let versionBtn = findChild(footer, "FooterVersionLabel");
        if (!versionBtn || versionBtn.paneltype !== "Button") {
            const legacyLabel = versionBtn;
            versionBtn = createPanel("Button", footer, "FooterVersionLabel");
            if (legacyLabel) {
                // A second rebuild can resolve the same ID before DeleteAsync runs.
                moveRailChildBefore(footer, versionBtn, legacyLabel);
                legacyLabel.DeleteAsync(0);
            }
        }
        if (versionBtn) {
            versionBtn.AddClass("TabItem");
            versionBtn.AddClass("FooterVersionLabel");
            versionBtn.SetHasClass("Active", currentTabName() === "Dev");
            const icon = ensureRailChild("Image", versionBtn, "FooterVersionIcon", {
                src: "s2r://panorama/images/icons/properties/charge.vsvg",
                defaultsrc: "",
                scaling: "contain",
            });
            if (icon) {
                icon.AddClass("TabIcon");
                icon.AddClass("FooterVersionIcon");
            }
            const label = ensureRailChild("Label", versionBtn, "FooterVersionLabelText");
            if (label) {
                label.AddClass("TabLabel");
                label.AddClass("FooterVersionLabelText");
                label.text = (typeof MOD_DISPLAY_VERSION !== "undefined")
                    ? MOD_DISPLAY_VERSION
                    : (Q.VERSION || "4.1.1");
            }
            bindFooterAction(versionBtn, () => setActiveTabAndRefresh("Dev"));
        }

        moveRailChildBefore(footer, saveBtn, versionBtn);
        moveRailChildBefore(footer, discordBtn, saveBtn);
        moveRailChildBefore(footer, rule, discordBtn);
        return footer;
    };

    // =========================================================================
    // Dropdown and Active Tab Synchronization
    // =========================================================================

    const closeOpenSettingsDropdowns = (rootPanel, options) => {
        let root = rootPanel;
        if (!isAlive(root)) {
            try {
                root = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
            } catch (_) {
                root = null;
            }
        }
        if (!isAlive(root)) return;
        const skipFocusTransfer = !!(options && options.skipFocusTransfer === true);

        const searchRoots = [];
        const seenRoots = new Set();
        let cursor = root;
        while (isAlive(cursor)) {
            if (!seenRoots.has(cursor)) {
                seenRoots.add(cursor);
                searchRoots.push(cursor);
            }
            if (!cursor.GetParent) break;
            cursor = cursor.GetParent();
        }

        const dropdownPanels = [];
        const seenDropdowns = new Set();
        for (let i = 0; i < searchRoots.length; i++) {
            const searchRoot = searchRoots[i];
            if (!isAlive(searchRoot)) continue;
            if (searchRoot.BHasClass && searchRoot.BHasClass("DropDownMenuVisible") && !seenDropdowns.has(searchRoot)) {
                seenDropdowns.add(searchRoot);
                dropdownPanels.push(searchRoot);
            }
            let found = [];
            try {
                found = searchRoot.FindChildrenWithClassTraverse ? (searchRoot.FindChildrenWithClassTraverse("QOLSettingsDropDown") || []) : [];
            } catch (_) {
                found = [];
            }
            for (let j = 0; j < found.length; j++) {
                const item = found[j];
                if (!isAlive(item) || seenDropdowns.has(item)) continue;
                seenDropdowns.add(item);
                dropdownPanels.push(item);
            }
            let visibleMenus = [];
            try {
                visibleMenus = searchRoot.FindChildrenWithClassTraverse ? (searchRoot.FindChildrenWithClassTraverse("DropDownMenuVisible") || []) : [];
            } catch (_) {
                visibleMenus = [];
            }
            for (let k = 0; k < visibleMenus.length; k++) {
                const item = visibleMenus[k];
                if (!isAlive(item) || seenDropdowns.has(item)) continue;
                seenDropdowns.add(item);
                dropdownPanels.push(item);
            }
        }

        for (let i = 0; i < dropdownPanels.length; i++) {
            const dropdownPanel = dropdownPanels[i];
            if (!isAlive(dropdownPanel)) continue;
            let menuPanel = null;
            let dropdownWasOpen = false;
            try {
                dropdownWasOpen = dropdownPanel.BHasClass && dropdownPanel.BHasClass("DropDownMenuVisible");
            } catch (_) {
                dropdownWasOpen = false;
            }
            const menuId = String(dropdownPanel.id || "") + "DropDownMenu";
            for (let s = 0; s < searchRoots.length && !menuPanel; s++) {
                const menuRoot = searchRoots[s];
                if (!isAlive(menuRoot)) continue;
                try {
                    menuPanel = menuRoot.FindChildTraverse(menuId);
                } catch (_) {
                    menuPanel = null;
                }
            }
            if (isAlive(menuPanel)) {
                try { dropdownWasOpen = dropdownWasOpen || !!menuPanel.visible; } catch (_) {}
                try { dropdownWasOpen = dropdownWasOpen || (menuPanel.BHasClass && menuPanel.BHasClass("DropDownMenuVisible")); } catch (_) {}
            }
            try { dropdownPanel.SetHasClass("DropDownMenuVisible", false); } catch (_) {}
            try { dropdownPanel.RemoveClass("DropDownMenuVisible"); } catch (_) {}
            try { dropdownPanel.visible = true; } catch (_) {}
            if (!skipFocusTransfer && dropdownWasOpen) {
                try { dropdownPanel.SetFocus(); } catch (_) {}
            }
            if (isAlive(menuPanel)) {
                try { menuPanel.SetHasClass("DropDownMenuVisible", false); } catch (_) {}
                try { menuPanel.RemoveClass("DropDownMenuVisible"); } catch (_) {}
                try { menuPanel.visible = false; } catch (_) {}
            }
        }

        const floatingMenus = [];
        const seenFloating = new Set();
        for (let i = 0; i < searchRoots.length; i++) {
            const searchRoot = searchRoots[i];
            if (!isAlive(searchRoot)) continue;
            let foundMenus = [];
            try {
                foundMenus = searchRoot.FindChildrenWithClassTraverse ? (searchRoot.FindChildrenWithClassTraverse("DropDownMenuVisible") || []) : [];
            } catch (_) {
                foundMenus = [];
            }
            for (let j = 0; j < foundMenus.length; j++) {
                const foundMenu = foundMenus[j];
                if (!isAlive(foundMenu) || seenFloating.has(foundMenu)) continue;
                seenFloating.add(foundMenu);
                floatingMenus.push(foundMenu);
            }
        }
        for (let i = 0; i < floatingMenus.length; i++) {
            const menu = floatingMenus[i];
            if (!isAlive(menu)) continue;
            try { menu.SetHasClass("DropDownMenuVisible", false); } catch (_) {}
            try { menu.RemoveClass("DropDownMenuVisible"); } catch (_) {}
            try { menu.visible = false; } catch (_) {}
        }
    };

    const syncTabActiveStates = (tabBar) => {
        let ctx = null;
        try { ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null; } catch (_) {}
        const win = (ctx && ctx.FindChildTraverse ? ctx.FindChildTraverse("SettingsWindow") : null) || findShell();
        const bar = findTabBar(win);
        if (!isAlive(bar) || (isAlive(tabBar) && tabBar !== bar)) return;

        if (isAlive(win) && win.SetHasClass) {
            const langKey = (typeof GetSettingsLanguageKey === "function") ? GetSettingsLanguageKey() :
                (Q.ui?.theme?.GetSettingsLanguageKey ? Q.ui.theme.GetSettingsLanguageKey() : "en");
            const langClasses = [
                ["ru", "SettingsLangRU"], ["uk", "SettingsLangUK"], ["pl", "SettingsLangPL"],
                ["bg", "SettingsLangBG"], ["by", "SettingsLangBY"], ["ja", "SettingsLangJA"],
                ["ko", "SettingsLangKO"], ["zh", "SettingsLangZH"], ["fr", "SettingsLangFR"],
                ["it", "SettingsLangIT"], ["tr", "SettingsLangTR"], ["pt", "SettingsLangPT"],
                ["pt_br", "SettingsLangPTBR"], ["es", "SettingsLangES"]
            ];
            for (let i = 0; i < langClasses.length; i++) {
                win.SetHasClass(langClasses[i][1], langKey === langClasses[i][0]);
            }

            if (typeof ApplySettingsThemeClasses === "function") {
                ApplySettingsThemeClasses(win);
            } else if (Q.ui?.theme?.applyThemeClasses) {
                Q.ui.theme.applyThemeClasses(win);
            }
        }

        const curTab = currentTabName();
        const tabListHost = findChild(bar, "SettingsTabRailTabs");
        for (const tabName of Q.ui.tabs.GetSettingsTabOrder()) {
            const active = curTab === tabName;
            if (isAlive(win)) win.SetHasClass("SettingsTabActive_" + tabName, active);
            const btn = tabListHost?.FindChildTraverse("TabButton_" + tabSuffix(tabName));
            if (!isAlive(btn)) continue;
            btn.SetHasClass("Active", active);
            const label = findChild(btn, "TabLabel");
            if (label) label.text = localize(getTabDisplayName(tabName), true);
        }

        if (isAlive(win)) win.SetHasClass("SettingsTabActive_Dev", curTab === "Dev");
        const versionBtn = findChild(findChild(bar, "SettingsTabRailFooter"), "FooterVersionLabel");
        if (isAlive(versionBtn)) versionBtn.SetHasClass("Active", curTab === "Dev");
    };

    const buildSettingsListRenderSignature = () => {
        const getLangKey = (typeof GetSettingsLanguageKey === "function")
            ? GetSettingsLanguageKey
            : (Q.ui?.theme?.getLanguageKey || (() => ""));
        const getThemeKey = (typeof GetSettingsThemeKey === "function")
            ? GetSettingsThemeKey
            : (Q.ui?.theme?.getThemeKey || (() => ""));
        const cur = currentTabName();
        return `${String(cur || "")}|${getLangKey()}|${getThemeKey()}`;
    };

    // =========================================================================
    // Active Tab & Content Rendering
    // =========================================================================

    const setActiveTab = (tabId) => {
        cancelTabTransition();
        if (Q.ui?.search?.isSearching?.()) {
            Q.ui.search.clear();
        }
        _activeTab = tabId;
        globalThis.currentTab = tabId;
        syncTabActiveStates();
        const list = getSettingsListPanel();
        if (isAlive(list)) {
            list.RemoveClass("TabFading");
            updateListContent(list, true);
        } else {
            renderTab(tabId);
        }
    };

    const getActiveTab = () => _activeTab;

    const registerTabRenderer = (tabId, renderFn) => {
        if (typeof renderFn === "function") {
            _tabRenderers.set(tabId, renderFn);
        }
    };

    // =========================================================================
    // Layout-driven Tab Rendering
    // =========================================================================

    const getConfigValue = (featureId, key, fallback) => {
        if (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG !== null && Object.prototype.hasOwnProperty.call(globalThis.MOD_CONFIG, key)) {
            return globalThis.MOD_CONFIG[key];
        }
        if (Q.core?.ConfigStore?.hasSchema?.(featureId)) {
            const val = Q.core.ConfigStore.get(featureId, key);
            if (val !== undefined) return val;
        }
        return fallback;
    };

    const setConfigValue = (featureId, key, value) => {
        if (Q.core?.ConfigStore?.hasSchema?.(featureId)) {
            Q.core.ConfigStore.set(featureId, key, value);
        }
        if (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG !== null) {
            globalThis.MOD_CONFIG[key] = value;
        }
        if (typeof globalThis.MarkConfigDirty === "function") {
            globalThis.MarkConfigDirty();
        } else if (typeof globalThis.SaveAndSync === "function") {
            globalThis.SaveAndSync();
        }
    };

    const renderSectionFeatures = (parent, features, sectionEnableKey) => {
        if (!Array.isArray(features) || !parent) return;
        const renderer = Q.ui?.renderer;
        if (!renderer) return;

        for (let i = 0; i < features.length; i++) {
            const item = features[i];
            const featureId = typeof item === "string" ? item : item?.id;
            const manifest = Q.core?.FeatureRegistry?.getManifest?.(featureId);
            if (!manifest || !Array.isArray(manifest.settings)) continue;

            const hideToggle = typeof item === "object" && item.hideToggle === true;

            for (let j = 0; j < manifest.settings.length; j++) {
                const setting = manifest.settings[j];
                if (sectionEnableKey && setting.key === sectionEnableKey) continue;
                if (hideToggle && setting.key === manifest.enableKey) continue;

                let curVal;
                if (setting.type === "multitoggle" && Array.isArray(setting.options)) {
                    curVal = {};
                    for (let k = 0; k < setting.options.length; k++) {
                        const opt = setting.options[k];
                        if (opt && opt.key) {
                            curVal[opt.key] = getConfigValue(featureId, opt.key, 0);
                        }
                    }
                } else {
                    curVal = getConfigValue(featureId, setting.key, setting.default);
                }
                const onChange = (k, v) => setConfigValue(featureId, k, v);

                renderer.createControl(parent, setting, curVal, onChange, {
                    getDependencyValue: (depKey) => getConfigValue(featureId, depKey)
                });
            }
        }
    };

    const renderLayoutTab = (tabId, container) => {
        const renderer = Q.ui?.renderer;
        if (!renderer || !container) return false;

        const tabDef = typeof Q.ui?.getTabLayout === "function"
            ? Q.ui.getTabLayout(tabId)
            : (Array.isArray(Q.ui?.layout) ? Q.ui.layout.find((t) => t.id === tabId) : null);

        if (!tabDef || tabDef.custom || !Array.isArray(tabDef.sections)) {
            return false;
        }

        for (let i = 0; i < tabDef.sections.length; i++) {
            const section = tabDef.sections[i];
            if (!section) continue;

            if (i > 0) {
                renderer.createSeparator(container);
            }

            if (section.animatedToggle && section.enableKey) {
                renderer.createAnimatedInlineToggleSection(
                    container,
                    section.title || "",
                    section.enableKey,
                    section.description || "",
                    (sectionBody) => {
                        renderSectionFeatures(sectionBody, section.features, section.enableKey);
                    },
                    {
                        invert: section.invertToggle === true,
                        onChange: (k, v) => setConfigValue("", k, section.invertToggle ? (v ? 0 : 1) : (v ? 1 : 0))
                    }
                );
            } else {
                if (section.title) {
                    renderer.createSectionHeader(container, section.title, section.description || "");
                }
                renderSectionFeatures(container, section.features, null);
            }
        }

        return true;
    };

    const clearTabContent = (container) => {
        Q.ui.renderer.clearDependentsForContainer(container);
        container.RemoveAndDeleteChildren();
    };

    const renderTab = (tabId, targetContainer) => {
        const isSearchCollect = (typeof globalThis.gSearchCollectMode !== "undefined" && globalThis.gSearchCollectMode);
        let container = null;
        if (!isSearchCollect) {
            container = (isAlive(targetContainer))
                ? targetContainer
                : (findShell() && isAlive(_contentList) ? _contentList : null);
            if (!container || !isAlive(container)) return;

            clearTabContent(container);
        }

        const customRenderer = _tabRenderers.get(tabId);
        if (typeof customRenderer === "function") {
            customRenderer(container, Q.ui.renderer);
            return;
        }

        // Layout-driven declarative rendering
        if (container && renderLayoutTab(tabId, container)) {
            return;
        }

        // Fallback: If legacy renderer exists (and is not our own renderCurrentTabContent), delegate
        if (container && typeof globalThis.RenderCurrentTabContent === "function" && globalThis.RenderCurrentTabContent !== renderCurrentTabContent) {
            try {
                globalThis.RenderCurrentTabContent(container);
                return;
            } catch (e) {
                $.Msg(`[QOLLock][WARN][Window] RenderCurrentTabContent failed: ${e?.message || e}`);
            }
        }

        // Default placeholder for unmapped tabs
        if (container) {
            const placeholder = createPanel("Label", container, "");
            if (placeholder) {
                placeholder.AddClass("SettingRow");
                placeholder.text = localize("{tab} — content ready.", true).replace("{tab}", localize(getTabDisplayName(tabId)));
            }
        }
    };

    // =========================================================================
    // Tab List Content Updating & Navigation
    // =========================================================================

    const renderCurrentTabContent = (list) => {
        if (typeof globalThis.gCurrentSettingsSectionTitle !== "undefined") {
            globalThis.gCurrentSettingsSectionTitle = "";
        }
        const curTab = currentTabName();
        const isSearchCollect = (typeof globalThis.gSearchCollectMode !== "undefined" && globalThis.gSearchCollectMode);
        if (!isSearchCollect && curTab !== "Presets") {
            if (typeof globalThis.ResetPresetButtonRegistry === "function") {
                globalThis.ResetPresetButtonRegistry();
            }
        }
        renderTab(curTab, list);
    };

    const updateListContent = (list, forceRebuild) => {
        if (!isAlive(list)) return;
        if (Q.tooltip?.hideRowTooltip) {
            Q.tooltip.hideRowTooltip();
        }
        let ctx = null;
        try { ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null; } catch (_) {}
        closeOpenSettingsDropdowns(ctx, { skipFocusTransfer: true });

        if (Q.ui.search.isSettingsSearchActiveQuery()) {
            Q.ui.search.renderSettingsSearchResultsOnly(list);
            return;
        }

        // Clearing search asks for a refresh, but can reuse rows bound to the current config.
        const force = forceRebuild === true && !globalThis.gSettingsListSearchModeActive;
        globalThis.gSettingsListSearchModeActive = false;
        const renderSig = buildSettingsListRenderSignature();
        setActiveSettingsListRenderSignature(renderSig);
        const { panel, created } = ensureSettingsListContentPanelForSignature(list, renderSig, force);
        if (!isAlive(panel)) return;
        showSettingsListTabPanel(list, renderSig);

        const entry = _settingsListContentPanelBySig[renderSig];
        const config = Q.getSettingsConfig();
        if (force || created || entry.config !== config) {
            resetSettingsListRowSyncRegistry();
            entry.config = null;
            renderCurrentTabContent(panel);
            entry.config = config;
            globalThis.QueueActivePresetHighlightRefresh?.(0.02);
        } else {
            softRefreshSettingsListContent(list);
        }
        globalThis.gSettingsListLastRenderSig = renderSig;
    };

    const setActiveTabAndRefresh = (tabName) => {
        const curTab = currentTabName();
        const activeQuery = (typeof currentSearchQuery !== "undefined")
            ? currentSearchQuery
            : (typeof globalThis.currentSearchQuery !== "undefined" ? globalThis.currentSearchQuery : "");
        const isSearchActive = (typeof IsSettingsSearchActiveQuery === "function")
            ? IsSettingsSearchActiveQuery()
            : (Q.ui?.search?.isSettingsSearchActiveQuery
                ? Q.ui.search.isSettingsSearchActiveQuery()
                : (String(activeQuery || "").trim().length > 0));

        if (!tabName) return;
        if (curTab === tabName && !isSearchActive && _tabTransitionTimer === null) return;

        let root = null;
        try { root = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null; } catch (_) {}
        const win = findShell() || root;
        const transition = cancelTabTransition();
        const tabBar = findTabBar(win);
        const list = (win && win.FindChildTraverse ? win.FindChildTraverse("SettingsList") : null) || _contentList;

        closeOpenSettingsDropdowns(win);

        Q.ui.search.clearSettingsSearchQuery(win);
        globalThis.gSettingsListSearchModeActive = false;

        if (
            isAlive(list) &&
            isAlive(tabBar) &&
            list.BHasClass &&
            !list.BHasClass("TabFading")
        ) {
            list.AddClass("TabFading");
            if (typeof $.Schedule === "function") {
                _tabTransitionTimer = $.Schedule(0.2, () => {
                    if (transition !== _tabTransitionGeneration) return;
                    _tabTransitionTimer = null;
                    if (findShell() !== win || !isAlive(list) || win.FindChildTraverse("SettingsList") !== list) return;
                    list.RemoveClass("TabFading");
                    if (findTabBar(win) !== tabBar) return;
                    _activeTab = tabName;
                    globalThis.currentTab = tabName;
                    syncTabActiveStates(tabBar);
                    updateListContent(list, true);
                    if (typeof UpdatePresetHighlightPollingState === "function") {
                        UpdatePresetHighlightPollingState();
                    } else if (typeof globalThis.UpdatePresetHighlightPollingState === "function") {
                        globalThis.UpdatePresetHighlightPollingState();
                    }
                });
                return;
            }
        }

        _activeTab = tabName;
        globalThis.currentTab = tabName;
        syncTabActiveStates(tabBar);
        if (isAlive(list)) {
            list.RemoveClass("TabFading");
            updateListContent(list, true);
        }
        if (typeof UpdatePresetHighlightPollingState === "function") {
            UpdatePresetHighlightPollingState();
        } else if (typeof globalThis.UpdatePresetHighlightPollingState === "function") {
            globalThis.UpdatePresetHighlightPollingState();
        }
    };

    // =========================================================================
    // Open / Close Lifecycle & UI Builder
    // =========================================================================

    const isOpen = () => {
        const win = findShell();
        return !!(isAlive(win) && win.BHasClass("Visible"));
    };

    const closeSettingsSideModalsIfOpen = () => {
        if (Q.ui?.modal?.closeSettingsSideModalsIfOpen) {
            Q.ui.modal.closeSettingsSideModalsIfOpen();
        } else if (typeof globalThis.CloseSettingsSideModalsIfOpen === "function" && globalThis.CloseSettingsSideModalsIfOpen !== closeSettingsSideModalsIfOpen) {
            globalThis.CloseSettingsSideModalsIfOpen();
        }
    };

    const toggleSettingsWindow = () => {
        const now = getNowMs();
        if (now < _settingsToggleDebounceUntilMs) return;
        _settingsToggleDebounceUntilMs = now + 220;
        if (typeof globalThis.gSettingsToggleDebounceUntilMs !== "undefined") {
            globalThis.gSettingsToggleDebounceUntilMs = _settingsToggleDebounceUntilMs;
        }

        const ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
        const win = (ctx && ctx.FindChildTraverse ? ctx.FindChildTraverse("SettingsWindow") : null) || findShell();
        if (!win) return;

        if (win.BHasClass("Visible")) {
            forceCloseModSettings(true, win);
            return;
        }

        win.AddClass("Visible");
        _settingsOpenGuardUntilMs = getNowMs() + 350;
        if (typeof globalThis.gSettingsOpenGuardUntilMs !== "undefined") {
            globalThis.gSettingsOpenGuardUntilMs = _settingsOpenGuardUntilMs;
        }
        _openedInHideout = isInHideout();
        if (typeof globalThis.gSettingsOpenedInHideout !== "undefined") {
            globalThis.gSettingsOpenedInHideout = _openedInHideout;
        }
        try { Q.tooltip?.setThemeActive?.(true); } catch (_) {}
        try {
            const isBuilt = _uiBuilt || (typeof globalThis.gSettingsUiBuilt !== "undefined" && globalThis.gSettingsUiBuilt);
            if (!isBuilt) {
                buildUI();
            } else {
                if (typeof SyncConfigFromStorage === "function") {
                    SyncConfigFromStorage();
                }
                const list = (ctx && ctx.FindChildTraverse ? ctx.FindChildTraverse("SettingsList") : null) || _contentList;
                if (list) {
                    updateListContent(list, true);
                }
                if (typeof UpdatePresetHighlightPollingState === "function") {
                    UpdatePresetHighlightPollingState();
                } else if (typeof globalThis.UpdatePresetHighlightPollingState === "function") {
                    globalThis.UpdatePresetHighlightPollingState();
                }
            }
        } catch (_) {}

        try {
            if (Q.updateChecker?.onSettingsOpened) {
                Q.updateChecker.onSettingsOpened();
            }
        } catch (_) {}

        try { win.SetFocus(); } catch (_) {}
        if (_openedInHideout) {
            startTransitionWatch();
        }
        Q.ui.visualCheck?.onMenuOpened();
        Q.events?.emit?.("ui:settings_opened");
    };

    const forceCloseModSettings = (ignoreGuard = false, win = null) => {
        const now = getNowMs();
        const guardUntil = (typeof globalThis.gSettingsOpenGuardUntilMs !== "undefined")
            ? globalThis.gSettingsOpenGuardUntilMs
            : _settingsOpenGuardUntilMs;
        if (!ignoreGuard && now < guardUntil) return;
        Q.ui.devTab?.onMenuClosed();
        Q.ui.visualCheck?.onMenuClosed();
        Q.ui.customize?.onMenuClosed();
        Q.ui.presetPreview?.stop(false);
        // Reopening reloads the published config, even before the edit debounce expires.
        globalThis.FlushPendingSave();

        if (!win) {
            const ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
            win = (ctx && ctx.FindChildTraverse ? ctx.FindChildTraverse("SettingsWindow") : null) || findShell();
        }
        if (win) {
            win.RemoveClass("Visible");
        }
        stopTransitionWatch();
        _openedInHideout = false;
        if (typeof globalThis.gSettingsOpenedInHideout !== "undefined") {
            globalThis.gSettingsOpenedInHideout = false;
        }
        try { Q.tooltip?.setThemeActive?.(false); } catch (_) {}
        try { Q.tooltip?.hideRowTooltip?.(); } catch (_) {}
        if (typeof StopPresetHighlightPolling === "function") {
            StopPresetHighlightPolling();
        } else if (typeof globalThis.StopPresetHighlightPolling === "function") {
            globalThis.StopPresetHighlightPolling();
        }
        closeSettingsSideModalsIfOpen();
        try { Q.arcade?.closeAllModals?.(); } catch (_) {}
        Q.events?.emit?.("ui:settings_closed");
    };

    const handleCustomizeCancel = () => {
        const now = getNowMs();
        if (now < _cancelConsumedUntilMs) return true;
        if (!Q.ui.customize?.isRunning() && !Q.ui.presetPreview?.isRunning()) return false;
        _cancelConsumedUntilMs = now + 100;
        if (Q.ui.presetPreview?.isRunning()) Q.ui.presetPreview.stop();
        else Q.ui.customize.stop();
        return true;
    };

    const handleModSettingsCancel = () => {
        if (handleCustomizeCancel()) return true;
        const now = getNowMs();
        if (now < _cancelConsumedUntilMs) return true;
        if (isOpen()) {
            // The same MenuBack action can reach both the focused window and
            // its escape-menu parent. Consume that one action in both places.
            _cancelConsumedUntilMs = now + 100;
            forceCloseModSettings(true);
            return true;
        }
        // The native root may receive the same MenuBack after the focused
        // settings panel. Let that root resume once, then consume the duplicate.
        _cancelConsumedUntilMs = now + 100;
        return false;
    };

    const handleSettingsWindowCancel = () => {
        if (handleModSettingsCancel()) return;
        // A hidden SettingsWindow can retain MenuBack focus. In that case the
        // root's XML oncancel never runs, so use the existing resume event.
        const ctx = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;
        if (ctx) $.DispatchEvent("CitadelResumePlaying", ctx);
    };

    const setOpen = (open) => {
        if (open) {
            if (!isOpen()) {
                const shell = findShell();
                if (shell) shell.SetHasClass("Visible", true);
                const list = getSettingsListPanel();
                if (list) updateListContent(list, true);
                try { shell?.SetFocus(); } catch (_) {}
                Q.ui.visualCheck?.onMenuOpened();
                Q.events?.emit?.("ui:settings_opened");
            }
        } else {
            forceCloseModSettings(true);
        }
    };

    const toggle = () => {
        if (isOpen()) {
            forceCloseModSettings(true);
        } else {
            setOpen(true);
        }
    };

    const buildUI = () => {
        const ctx = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
        if (!ctx) return;
        const win = ctx.FindChildTraverse("SettingsWindow");
        const list = ctx.FindChildTraverse("SettingsList");
        const body = ctx.FindChildTraverse("SettingsBody");
        if (!list || !win) return;

        if (typeof SyncConfigFromStorage === "function") {
            SyncConfigFromStorage();
        }

        const tabHost = body || win;
        win.SetPanelEvent("oncancel", handleSettingsWindowCancel);

        let curTab = currentTabName();
        if (curTab === "Layout") curTab = "HUD";
        if (curTab === "Main") curTab = "Presets";
        if (curTab === "HUDControls" || curTab === "UI") curTab = "Config";
        _activeTab = curTab;
        globalThis.currentTab = curTab;

        let contentHost = tabHost.FindChildTraverse("SettingsContentHost");
        if (!contentHost) {
            contentHost = createPanel("Panel", tabHost, "SettingsContentHost");
        }
        if (list.GetParent && list.GetParent() !== contentHost) {
            try { list.SetParent(contentHost); } catch (_) {}
        }

        buildTabRail(ensureTabBar(win));

        const staleSubHeader = contentHost ? contentHost.FindChildTraverse("SettingsSubHeaderBar") : null;
        if (staleSubHeader) staleSubHeader.DeleteAsync(0);
        const staleSubHeaderActions = tabHost.FindChildTraverse("SettingsSubHeaderActions");
        if (staleSubHeaderActions) staleSubHeaderActions.DeleteAsync(0);
        const dragBtnRailExisting = tabHost.FindChildTraverse("DragToggleBtnRail");
        if (dragBtnRailExisting) dragBtnRailExisting.DeleteAsync(0);
        const impBtnRailExisting = tabHost.FindChildTraverse("ImportSettingsBtnRail");
        if (impBtnRailExisting) impBtnRailExisting.DeleteAsync(0);
        const expBtnRailExisting = tabHost.FindChildTraverse("ExportSettingsBtnRail");
        if (expBtnRailExisting) expBtnRailExisting.DeleteAsync(0);

        const header = win.FindChildTraverse("SettingsHeader");
        if (header) {
            const getTheme = (typeof GetSettingsTheme === "function")
                ? GetSettingsTheme
                : (Q.ui?.theme?.getTheme ? Q.ui.theme.getTheme : (() => ""));
            const theme = getTheme();
            const isMunfins = (typeof SETTINGS_THEME_MUNFINS !== "undefined") ? (theme === SETTINGS_THEME_MUNFINS) : (theme === "munfins");
            const isDefaultTheme = (typeof SETTINGS_THEME_DEFAULT !== "undefined") ? (theme === SETTINGS_THEME_DEFAULT) : (theme === "default");

            const munfinsLogoSrc = (typeof SETTINGS_HEADER_MUNFINS_LOGO_SRC !== "undefined") ? SETTINGS_HEADER_MUNFINS_LOGO_SRC : "s2r://panorama/images/qollock/munfins_cat_face_png.vtex";
            const defaultLogoSrc = (typeof SETTINGS_HEADER_MOG_LOGO_DEFAULT_SRC !== "undefined") ? SETTINGS_HEADER_MOG_LOGO_DEFAULT_SRC : "s2r://panorama/images/qollock/qollock_logo_white_png.vtex";
            const themeLogoSrc = (typeof SETTINGS_HEADER_MOG_LOGO_THEME_SRC !== "undefined") ? SETTINGS_HEADER_MOG_LOGO_THEME_SRC : "s2r://panorama/images/qollock/qollock_logo_white_png.vtex";

            const logoSrc = isMunfins ? munfinsLogoSrc : (isDefaultTheme ? defaultLogoSrc : themeLogoSrc);

            let headerLogo = header.FindChildTraverse("SettingsHeaderMogLogo");
            if (!headerLogo) {
                headerLogo = createPanel("Image", header, "SettingsHeaderMogLogo", {
                    src: logoSrc,
                    defaultsrc: "",
                    scaling: "contain"
                });
            }
            if (headerLogo) {
                headerLogo.hittest = false;
                headerLogo.hittestchildren = false;
                try { if (headerLogo.SetImage) headerLogo.SetImage(logoSrc); } catch (_) {}
            }

            const headerTitle = header.FindChildTraverse("SettingsTitle");
            if (headerTitle) {
                headerTitle.text = localize("LOCK", true);
                headerTitle.AddClass("SettingsHeaderTitleWordmark");
                headerTitle.hittest = false;
                headerTitle.hittestchildren = false;

                let headerTitleAccent = header.FindChildTraverse("SettingsTitleAccent");
                if (!headerTitleAccent) {
                    headerTitleAccent = createPanel("Label", header, "SettingsTitleAccent");
                }
                if (headerTitleAccent) {
                    headerTitleAccent.AddClass("SettingsHeaderTitleWordmark");
                    headerTitleAccent.text = isMunfins ? "Munfins" : localize("QOL", true);
                    headerTitleAccent.hittest = false;
                    headerTitleAccent.hittestchildren = false;
                }

                if (header.MoveChildBefore && headerLogo) {
                    try { header.MoveChildBefore(headerLogo, headerTitle); } catch (_) {}
                }
                if (header.MoveChildBefore && headerTitleAccent) {
                    try { header.MoveChildBefore(headerTitleAccent, headerTitle); } catch (_) {}
                }
            }

            if (typeof ApplySettingsHeaderLogoTheme === "function") {
                ApplySettingsHeaderLogoTheme(theme);
            } else if (Q.ui?.theme?.applyHeaderLogoTheme) {
                Q.ui.theme.applyHeaderLogoTheme(theme);
            }

            let headerCenterHost = header.FindChildTraverse("SettingsHeaderCenterHost");
            if (!headerCenterHost) {
                headerCenterHost = createPanel("Panel", header, "SettingsHeaderCenterHost");
            }
            if (headerCenterHost) {
                headerCenterHost.style.zIndex = "4";
            }

            const closeBtnHeader = header.FindChildTraverse("CloseBtn");
            if (closeBtnHeader) {
                const headerDiscordBtn = header.FindChildTraverse("HeaderDiscordLinkButton");
                if (headerDiscordBtn) headerDiscordBtn.DeleteAsync(0);

                closeBtnHeader.style.horizontalAlign = "right";
                closeBtnHeader.style.verticalAlign = "center";
                closeBtnHeader.SetPanelEvent("onactivate", () => {
                    forceCloseModSettings();
                });
            }

            // Ensure header children ordering:
            // [Logo] [Accent: QOL] [Title: LOCK] [CenterHost: Search] [CloseBtn: X]
            if (header.MoveChildBefore) {
                if (headerCenterHost && closeBtnHeader) {
                    try { header.MoveChildBefore(headerCenterHost, closeBtnHeader); } catch (_) {}
                }
            }

            // Clean up any stale search wrap not parented to headerCenterHost
            const staleWraps = [
                header.FindChildTraverse("SettingsSearchWrap"),
                tabHost ? tabHost.FindChildTraverse("SettingsSearchWrap") : null,
                contentHost ? contentHost.FindChildTraverse("SettingsSearchWrap") : null
            ];
            for (const sw of staleWraps) {
                if (sw && sw.GetParent && sw.GetParent() !== headerCenterHost) {
                    try { sw.DeleteAsync(0); } catch (_) {}
                }
            }

            // Create / configure SettingsSearchWrap inside headerCenterHost
            let searchWrapExisting = headerCenterHost ? headerCenterHost.FindChildTraverse("SettingsSearchWrap") : null;
            if (!searchWrapExisting && headerCenterHost) {
                searchWrapExisting = createPanel("Panel", headerCenterHost, "SettingsSearchWrap");
            }
            if (searchWrapExisting) {
                searchWrapExisting.AddClass("SettingsHeaderSearchWrap");
                searchWrapExisting.hittest = true;
                searchWrapExisting.hittestchildren = true;
                searchWrapExisting.style.zIndex = "4";

                let searchIconExisting = searchWrapExisting.FindChildTraverse("SettingsNavigationSearchIcon");
                if (!searchIconExisting) {
                    searchIconExisting = createPanel("Image", searchWrapExisting, "SettingsNavigationSearchIcon", {
                        src: "s2r://panorama/images/control_icons/24px/search.vsvg",
                        defaultsrc: "",
                        scaling: "contain"
                    });
                }

                let searchInputExisting = searchWrapExisting.FindChildTraverse("SettingsSearchInput");
                if (!searchInputExisting) {
                    searchInputExisting = createPanel("TextEntry", searchWrapExisting, "SettingsSearchInput");
                }

                // SettingsWindow is a direct child of the escape-menu context in XML.
                const ownsSearchInput = () => (
                    ctx === $.GetContextPanel() && findChild(ctx, "SettingsWindow") === win &&
                    isAlive(header) && header.GetParent() === win &&
                    isAlive(headerCenterHost) && headerCenterHost.GetParent() === header &&
                    isAlive(searchWrapExisting) && searchWrapExisting.GetParent() === headerCenterHost &&
                    isAlive(searchInputExisting) && searchInputExisting.GetParent() === searchWrapExisting
                );
                const syncSearchQueryState = () => {
                    if (!ownsSearchInput()) return false;
                    const query = searchInputExisting.text || "";
                    if (typeof currentSearchQuery !== "undefined") {
                        currentSearchQuery = query;
                    }
                    globalThis.currentSearchQuery = query;
                    searchWrapExisting.SetHasClass("HasSearchText", String(query).length > 0);
                    return true;
                };

                if (searchInputExisting) {
                    searchInputExisting.SetPanelEvent("ontextentrychange", () => {
                        if (syncSearchQueryState()) Q.ui.search.scheduleSettingsSearchRender(ownsSearchInput);
                    });
                    searchInputExisting.SetPanelEvent("oninputsubmit", () => {
                        if (syncSearchQueryState()) Q.ui.search.flushSettingsSearchRender();
                    });
                }

                let searchClearExisting = searchWrapExisting.FindChildTraverse("SettingsSearchClear");
                if (!searchClearExisting) {
                    searchClearExisting = createPanel("Button", searchWrapExisting, "SettingsSearchClear");
                    if (searchClearExisting) {
                        const searchClearLabel = createPanel("Label", searchClearExisting, "");
                        if (searchClearLabel) searchClearLabel.text = "X";
                    }
                }
                if (searchClearExisting) {
                    searchClearExisting.hittest = true;
                    searchClearExisting.hittestchildren = true;
                    let searchClearLabelExisting = null;
                    try {
                        const clearChildren = searchClearExisting.Children ? searchClearExisting.Children() : [];
                        if (clearChildren && clearChildren.length > 0) searchClearLabelExisting = clearChildren[0];
                    } catch (_) {}
                    if (!searchClearLabelExisting) {
                        searchClearLabelExisting = createPanel("Label", searchClearExisting, "");
                        if (searchClearLabelExisting) searchClearLabelExisting.text = "X";
                    }
                    if (searchClearLabelExisting) {
                        searchClearLabelExisting.hittest = false;
                        searchClearLabelExisting.hittestchildren = false;
                    }
                    searchClearExisting.SetPanelEvent("onactivate", () => {
                        if (!ownsSearchInput() || !isAlive(searchClearExisting) || searchClearExisting.GetParent() !== searchWrapExisting) return;
                        Q.ui.search.clearSettingsSearchQuery(win);
                        const liveList = (typeof GetSettingsListPanel === "function") ? GetSettingsListPanel() : list;
                        if (liveList) updateListContent(liveList, true);
                    });
                    const curQuery = (typeof globalThis.currentSearchQuery !== "undefined") ? globalThis.currentSearchQuery : "";
                    if (searchInputExisting && (searchInputExisting.text || "") !== curQuery) {
                        searchInputExisting.text = curQuery;
                    }
                    searchWrapExisting.SetHasClass("HasSearchText", String(searchInputExisting?.text || "").length > 0);
                }
            }
        }

        updateListContent(list, true);
        if (typeof UpdatePresetHighlightPollingState === "function") {
            UpdatePresetHighlightPollingState();
        } else if (typeof globalThis.UpdatePresetHighlightPollingState === "function") {
            globalThis.UpdatePresetHighlightPollingState();
        }

        const footer = win.FindChildTraverse("SettingsFooter");
        if (footer) footer.DeleteAsync(0);

        if (typeof globalThis.SetupSettingsWindowDragging === "function") {
            globalThis.SetupSettingsWindowDragging(win.FindChildTraverse("SettingsHeader"), win);
        } else if (Q.ui?.drag?.setupSettingsWindowDragging) {
            Q.ui.drag.setupSettingsWindowDragging(win.FindChildTraverse("SettingsHeader"), win);
        }

        if (typeof QOLEnsureFriendsSearchHandlers === "function") {
            QOLEnsureFriendsSearchHandlers();
        } else if (Q.ui?.friends?.ensureFriendsSearchHandlers) {
            Q.ui.friends.ensureFriendsSearchHandlers();
        }

        _uiBuilt = true;
        if (typeof globalThis.gSettingsUiBuilt !== "undefined") {
            globalThis.gSettingsUiBuilt = true;
        }
    };

    // =========================================================================
    // Match Transition Watchdog
    // =========================================================================

    const SETTINGS_TRANSITION_WATCH_INTERVAL_SEC = 0.25;
    const SETTINGS_TRANSITION_CLOSE_COOLDOWN_MS = 1000;
    const SETTINGS_TRANSITION_SIGNAL_RECHECK_SEC = [0.0, 0.2, 0.6];

    let _transitionWatchToken = 0;
    let _transitionWatchRunning = false;
    let _transitionCloseCooldownUntilMs = 0;
    let _openedInHideout = false;

    const findRootPanel = () => {
        if (Q.core?.panel?.findRoot) return Q.core.panel.findRoot();
        let root = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
        while (root && root.GetParent && isAlive(root.GetParent())) {
            root = root.GetParent();
        }
        return root;
    };

    const getNowMs = () => {
        try {
            return Date.now ? Date.now() : (new Date()).getTime();
        } catch (_) {
            return (new Date()).getTime();
        }
    };

    const hasPanelClassToken = (panel, className) => {
        if (!panel || !panel.BHasClass || !className) return false;
        try {
            return panel.BHasClass(className);
        } catch (_) {
            return false;
        }
    };

    const isInHideout = () => {
        const root = findRootPanel();
        if (root && root.BHasClass) {
            try {
                if (root.BHasClass("connectedToHideout") || root.BHasClass("InHideout")) return true;
            } catch (_) {}
        }
        const hud = root && root.FindChildTraverse ? root.FindChildTraverse("Hud") : null;
        if (hud && hud.BHasClass) {
            try {
                if (hud.BHasClass("connectedToHideout") || hud.BHasClass("InHideout")) return true;
            } catch (_) {}
        }
        return false;
    };

    const isInActiveMatch = () => {
        const root = findRootPanel();
        if (!root) return false;

        const hud = root.FindChildTraverse ? root.FindChildTraverse("Hud") : null;
        const gameplayHud = root.FindChildTraverse ? root.FindChildTraverse("gameplay_hud") : null;
        const hideout = isInHideout();

        const hasAnyClass = (className) => {
            return hasPanelClassToken(root, className) ||
                hasPanelClassToken(hud, className) ||
                hasPanelClassToken(gameplayHud, className);
        };

        if (
            hasAnyClass("GameStateGameInProgress") ||
            hasAnyClass("GameStatePostGame") ||
            hasAnyClass("GameStatePostGamePlayOfTheGame") ||
            hasAnyClass("inPostGame")
        ) {
            return true;
        }

        if (
            !hideout &&
            (
                hasAnyClass("connectedToGame") ||
                hasAnyClass("joined_team") ||
                hasAnyClass("GameStatePreGame") ||
                hasAnyClass("GameStatePreGameWait") ||
                hasAnyClass("GameStateWaitForMapToLoad") ||
                hasAnyClass("GameStateHeroSelection") ||
                hasAnyClass("GameStateMatchIntro")
            )
        ) {
            return true;
        }

        return false;
    };

    const stopTransitionWatch = () => {
        _transitionWatchToken++;
        _transitionWatchRunning = false;
        if (typeof globalThis.gSettingsTransitionWatchToken !== "undefined") {
            globalThis.gSettingsTransitionWatchToken++;
        }
        if (typeof globalThis.gSettingsTransitionWatchRunning !== "undefined") {
            globalThis.gSettingsTransitionWatchRunning = false;
        }
    };

    const tryCloseForTransition = (reason) => {
        const isVisible = (typeof IsSettingsWindowVisible === "function") ? IsSettingsWindowVisible() : isOpen();
        if (!isVisible) return false;
        const openedInHideout = (typeof globalThis.gSettingsOpenedInHideout !== "undefined") ? globalThis.gSettingsOpenedInHideout : _openedInHideout;
        if (!openedInHideout) return false;
        if (!isInActiveMatch()) return false;

        const now = getNowMs();
        if (now < _transitionCloseCooldownUntilMs) return false;
        _transitionCloseCooldownUntilMs = now + SETTINGS_TRANSITION_CLOSE_COOLDOWN_MS;

        if (typeof $.ForceCloseModSettings === "function") {
            $.ForceCloseModSettings();
        } else {
            setOpen(false);
        }
        return true;
    };

    const handleTransitionSignal = (reason) => {
        const isVisible = (typeof IsSettingsWindowVisible === "function") ? IsSettingsWindowVisible() : isOpen();
        if (!isVisible) return;
        const openedInHideout = (typeof globalThis.gSettingsOpenedInHideout !== "undefined") ? globalThis.gSettingsOpenedInHideout : _openedInHideout;
        if (!openedInHideout) return;

        for (let i = 0; i < SETTINGS_TRANSITION_SIGNAL_RECHECK_SEC.length; i++) {
            const delaySec = SETTINGS_TRANSITION_SIGNAL_RECHECK_SEC[i];
            if (typeof $.Schedule === "function") {
                $.Schedule(delaySec, () => {
                    tryCloseForTransition(reason);
                });
            }
        }
    };

    const startTransitionWatch = () => {
        stopTransitionWatch();
        _transitionWatchRunning = true;
        if (typeof globalThis.gSettingsTransitionWatchRunning !== "undefined") {
            globalThis.gSettingsTransitionWatchRunning = true;
        }
        const token = _transitionWatchToken;

        const tick = () => {
            if (token !== _transitionWatchToken) return;
            const isVisible = (typeof IsSettingsWindowVisible === "function") ? IsSettingsWindowVisible() : isOpen();
            if (!isVisible) {
                _transitionWatchRunning = false;
                return;
            }

            if (tryCloseForTransition("watchdog")) {
                _transitionWatchRunning = false;
                return;
            }

            if (typeof $.Schedule === "function") {
                $.Schedule(SETTINGS_TRANSITION_WATCH_INTERVAL_SEC, tick);
            }
        };

        if (typeof $.Schedule === "function") {
            $.Schedule(SETTINGS_TRANSITION_WATCH_INTERVAL_SEC, tick);
        }
    };

    // =========================================================================
    // Tab List Signature Caching & Dynamic Row Sync
    // =========================================================================

    const _settingsListContentPanelBySig = {};
    let _settingsListActiveRenderSig = "";
    const _settingsListRowSyncFnsBySig = {};
    let _settingsListRowSyncFns = [];
    let _settingsListRefreshToken = 0;
    let _settingsListRefreshForcePending = false;
    let _settingsListSoftRefreshToken = 0;

    const makeSettingsListSignatureKey = (sig) => {
        return String(sig || "default").replace(/[^a-zA-Z0-9_]/g, "_");
    };

    const ensureSettingsListHosts = (list) => {
        if (!isAlive(list)) return null;

        let cacheHost = list.FindChildTraverse ? list.FindChildTraverse("SettingsListCacheHost") : null;
        if (!isAlive(cacheHost)) {
            cacheHost = $.CreatePanel("Panel", list, "SettingsListCacheHost");
        }
        if (cacheHost) {
            cacheHost.AddClass("SettingsListContentHost");
            cacheHost.AddClass("SettingsListCacheHost");
        }

        let searchHost = list.FindChildTraverse ? list.FindChildTraverse("SettingsListSearchHost") : null;
        if (!isAlive(searchHost)) {
            searchHost = $.CreatePanel("Panel", list, "SettingsListSearchHost");
        }
        if (searchHost) {
            searchHost.AddClass("SettingsListContentHost");
            searchHost.AddClass("SettingsListSearchHost");
        }

        return {
            cacheHost,
            searchHost
        };
    };

    const pruneInvalidSettingsListContentCaches = () => {
        for (const sig in _settingsListContentPanelBySig) {
            if (!Object.prototype.hasOwnProperty.call(_settingsListContentPanelBySig, sig)) continue;
            if (!isAlive(_settingsListContentPanelBySig[sig].panel)) {
                delete _settingsListContentPanelBySig[sig];
                delete _settingsListRowSyncFnsBySig[sig];
            }
        }
    };

    const ensureSettingsListContentPanelForSignature = (list, renderSig, forceRebuild) => {
        const hosts = ensureSettingsListHosts(list);
        if (!hosts || !isAlive(hosts.cacheHost)) {
            return { panel: null, created: false };
        }

        pruneInvalidSettingsListContentCaches();

        const sig = String(renderSig || "");
        let panel = _settingsListContentPanelBySig[sig]?.panel;
        let created = false;

        if (!isAlive(panel)) panel = null;

        if (forceRebuild === true && panel) {
            delete _settingsListRowSyncFnsBySig[sig];
        }

        if (!panel) {
            const panelId = "SettingsListSig_" + makeSettingsListSignatureKey(sig);
            panel = hosts.cacheHost.FindChildTraverse ? hosts.cacheHost.FindChildTraverse(panelId) : null;
            if (!isAlive(panel)) {
                panel = $.CreatePanel("Panel", hosts.cacheHost, panelId);
            }
            if (panel) {
                panel.AddClass("SettingsListCachedTabContent");
                _settingsListContentPanelBySig[sig] = { panel, config: null };
                created = true;
            }
        } else if (panel.GetParent && panel.GetParent() !== hosts.cacheHost) {
            panel.SetParent(hosts.cacheHost);
        }

        return {
            panel,
            created
        };
    };

    const setActiveSettingsListRenderSignature = (renderSig) => {
        _settingsListActiveRenderSig = String(renderSig || "");
        if (typeof globalThis.gSettingsListActiveRenderSig !== "undefined") {
            globalThis.gSettingsListActiveRenderSig = _settingsListActiveRenderSig;
        }
        if (!_settingsListRowSyncFnsBySig[_settingsListActiveRenderSig]) {
            _settingsListRowSyncFnsBySig[_settingsListActiveRenderSig] = [];
        }
    };

    const showSettingsListTabPanel = (list, renderSig) => {
        const hosts = ensureSettingsListHosts(list);
        if (!hosts || !isAlive(hosts.cacheHost) || !isAlive(hosts.searchHost)) return;
        const sig = String(renderSig || "");

        const config = Q.getSettingsConfig();
        hosts.searchHost.SetHasClass("Hidden", true);
        for (const key in _settingsListContentPanelBySig) {
            if (!Object.prototype.hasOwnProperty.call(_settingsListContentPanelBySig, key)) continue;
            const entry = _settingsListContentPanelBySig[key];
            if (!isAlive(entry.panel)) continue;
            entry.panel.SetHasClass("Hidden", key !== sig);
            if (key !== sig && entry.config && entry.config !== config) {
                clearTabContent(entry.panel);
                delete _settingsListRowSyncFnsBySig[key];
                entry.config = null;
            }
        }
    };

    const resetSettingsListRowSyncRegistry = () => {
        const sig = String(_settingsListActiveRenderSig || "");
        _settingsListRowSyncFns = [];
        _settingsListRowSyncFnsBySig[sig] = [];
        if (typeof globalThis.gSettingsListRowSyncFns !== "undefined") {
            globalThis.gSettingsListRowSyncFns = _settingsListRowSyncFns;
        }
    };

    const registerSettingsListRowSync = (fn) => {
        if (typeof fn !== "function") return;
        const sig = String(_settingsListActiveRenderSig || "");
        if (!_settingsListRowSyncFnsBySig[sig]) {
            _settingsListRowSyncFnsBySig[sig] = [];
        }
        _settingsListRowSyncFnsBySig[sig].push(fn);
        _settingsListRowSyncFns = _settingsListRowSyncFnsBySig[sig];
        if (typeof globalThis.gSettingsListRowSyncFns !== "undefined") {
            globalThis.gSettingsListRowSyncFns = _settingsListRowSyncFns;
        }
    };

    const runSettingsListRowSync = () => {
        const sig = String(_settingsListActiveRenderSig || "");
        const bucket = _settingsListRowSyncFnsBySig[sig];
        if (!Array.isArray(bucket) || bucket.length <= 0) return;
        for (let i = bucket.length - 1; i >= 0; i--) {
            const fn = bucket[i];
            if (typeof fn !== "function") {
                bucket.splice(i, 1);
                continue;
            }
            let keep = true;
            try {
                keep = (fn() !== false);
            } catch (_) {
                keep = false;
            }
            if (!keep) {
                bucket.splice(i, 1);
            }
        }
        _settingsListRowSyncFnsBySig[sig] = bucket;
        _settingsListRowSyncFns = bucket;
        if (typeof globalThis.gSettingsListRowSyncFns !== "undefined") {
            globalThis.gSettingsListRowSyncFns = bucket;
        }
    };

    const refreshRuntimeControlVisuals = () => {
        const btnGroupRefreshers = (typeof globalThis.gRuntimeButtonGroupRefreshers !== "undefined")
            ? globalThis.gRuntimeButtonGroupRefreshers
            : null;
        if (btnGroupRefreshers) {
            for (const key in btnGroupRefreshers) {
                if (!Object.prototype.hasOwnProperty.call(btnGroupRefreshers, key)) continue;
                const refreshFn = btnGroupRefreshers[key];
                if (typeof refreshFn !== "function") continue;
                try { refreshFn(); } catch (_) {}
            }
        }
        const arcadeSyncFns = (typeof globalThis.gArcadeOnDeathSyncFns !== "undefined")
            ? globalThis.gArcadeOnDeathSyncFns
            : null;
        if (Array.isArray(arcadeSyncFns)) {
            for (let i = arcadeSyncFns.length - 1; i >= 0; i--) {
                const syncFn = arcadeSyncFns[i];
                let keep = true;
                if (typeof syncFn !== "function") {
                    keep = false;
                } else {
                    try { keep = (syncFn() !== false); } catch (_) { keep = false; }
                }
                if (!keep) arcadeSyncFns.splice(i, 1);
            }
        }
    };

    const softRefreshSettingsListContent = (list) => {
        const getList = (typeof GetSettingsListPanel === "function") ? GetSettingsListPanel : globalThis.GetSettingsListPanel;
        const targetList = list || (getList ? getList() : null);
        if (!isAlive(targetList)) return false;
        refreshRuntimeControlVisuals();
        runSettingsListRowSync();
        if (typeof QueueActivePresetHighlightRefresh === "function") {
            QueueActivePresetHighlightRefresh(0.02);
        } else if (typeof globalThis.QueueActivePresetHighlightRefresh === "function") {
            globalThis.QueueActivePresetHighlightRefresh(0.02);
        }
        return true;
    };

    const requestSettingsListRefresh = (delaySec, forceRebuild) => {
        let delay = Number(delaySec);
        if (!isFinite(delay) || delay < 0) delay = 0;
        if (forceRebuild === true) _settingsListRefreshForcePending = true;
        _settingsListRefreshToken += 1;
        const refreshToken = _settingsListRefreshToken;

        if (typeof $.Schedule === "function") {
            $.Schedule(delay, () => {
                if (refreshToken !== _settingsListRefreshToken) return;
                const getList = (typeof GetSettingsListPanel === "function") ? GetSettingsListPanel : globalThis.GetSettingsListPanel;
                const list = getList ? getList() : null;
                const shouldForce = (_settingsListRefreshForcePending === true);
                _settingsListRefreshForcePending = false;
                if (!list) return;
                const updateFn = (typeof UpdateListContent === "function") ? UpdateListContent : globalThis.UpdateListContent;
                if (updateFn) updateFn(list, shouldForce);
            });
        }
    };

    const refreshSettingsLanguageUiAfterConfigChange = (previousLanguage) => {
        const getLang = (typeof GetSettingsLanguage === "function")
            ? GetSettingsLanguage
            : (Q.ui?.theme?.getLanguage ? Q.ui.theme.getLanguage : null);
        if (getLang && Math.round(Number(previousLanguage)) === getLang()) return false;
        if (typeof InvalidateSearchSectionIndexCache === "function") {
            InvalidateSearchSectionIndexCache();
        } else if (Q.ui?.search?.invalidateSearchSectionIndexCache) {
            Q.ui.search.invalidateSearchSectionIndexCache();
        }

        if (typeof $.Schedule === "function") {
            $.Schedule(0.02, () => {
                const isVis = (typeof IsSettingsWindowVisible === "function") ? IsSettingsWindowVisible() : isOpen();
                if (typeof $.BuildUI === "function" && isVis) {
                    $.BuildUI();
                    return;
                }

                const rootPanel = (typeof $.GetContextPanel === "function") ? $.GetContextPanel() : null;
                const tabBar = rootPanel ? rootPanel.FindChildTraverse("SettingsTabBar") : null;
                const settingsList = rootPanel ? rootPanel.FindChildTraverse("SettingsList") : null;
                if (typeof SyncTabActiveStates === "function") {
                    SyncTabActiveStates(tabBar);
                } else if (typeof globalThis.SyncTabActiveStates === "function") {
                    globalThis.SyncTabActiveStates(tabBar);
                }
                if (isAlive(settingsList)) {
                    requestSettingsListRefresh(0, true);
                }
            });
        }
        return true;
    };

    const requestSettingsListSoftRefresh = (delaySec) => {
        let delay = Number(delaySec);
        if (!isFinite(delay) || delay < 0) delay = 0;
        _settingsListSoftRefreshToken += 1;
        const refreshToken = _settingsListSoftRefreshToken;
        if (typeof $.Schedule === "function") {
            $.Schedule(delay, () => {
                if (refreshToken !== _settingsListSoftRefreshToken) return;
                const getList = (typeof GetSettingsListPanel === "function") ? GetSettingsListPanel : globalThis.GetSettingsListPanel;
                softRefreshSettingsListContent(getList ? getList() : null);
            });
        }
    };

    const refreshSettingsListContent = () => {
        requestSettingsListSoftRefresh(0);
    };

    // =========================================================================
    // Escape Menu Keyboard & Background Hook
    // =========================================================================

    const hookEscapeMenu = () => {
        let ctx = null;
        try {
            ctx = $.GetContextPanel ? $.GetContextPanel() : null;
        } catch (_) {}
        if (!ctx) return;

        let root = ctx;
        while (root && root.GetParent && isAlive(root.GetParent())) {
            root = root.GetParent();
        }

        const bg = root?.FindChildTraverse ? root.FindChildTraverse("EscapeBackground") : null;
        if (bg && isAlive(bg)) {
            bg.SetPanelEvent("onactivate", () => {
                if (Q.ui.customize?.isRunning() || Q.ui.presetPreview?.isRunning()) return;
                if (isOpen()) {
                    setOpen(false);
                } else {
                    try { $.DispatchEvent("CitadelResumePlaying", ctx); } catch (_) {}
                }
            });
        }

        // Keep the XML root's resume-event fallback. The root
        // is the context panel itself, so FindChildTraverse("EscapeMenu")
        // cannot locate it as a descendant.
    };

    // =========================================================================
    // Boot Sequence
    // =========================================================================

    const boot = () => {
        if (!findShell()) {
            _bootAttempts++;
            if (_bootAttempts < MAX_BOOT_ATTEMPTS) {
                if (typeof $.Schedule === "function") {
                    $.Schedule(0.4, boot);
                }
            }
            return;
        }
        hookEscapeMenu();
        $.Msg("[QOLLock] ui/window: shell found and initialized.");
    };

    if (typeof $.Schedule === "function") {
        $.Schedule(0.2, boot);
    } else {
        boot();
    }

    // Register unhandled engine events
    try {
        if (typeof $.RegisterForUnhandledEvent === "function") {
            $.RegisterForUnhandledEvent("CitadelResumePlaying", () => forceCloseModSettings());
        }
    } catch (e) {
        $.Msg(`[QOLLock][Settings] CitadelResumePlaying event not available: ${e?.message || e}`);
    }
    try {
        if (typeof $.RegisterForUnhandledEvent === "function") {
            $.RegisterForUnhandledEvent("CitadelGameStateChanged", () => {
                handleTransitionSignal("CitadelGameStateChanged");
            });
        }
    } catch (e) {
        $.Msg(`[QOLLock][Settings] CitadelGameStateChanged event not available: ${e?.message || e}`);
    }

    // Export onto namespace
    const windowApi = {
        findShell,
        rebuildTabs,
        rebuildFooter,
        setActiveTab,
        getActiveTab,
        renderTab,
        renderLayoutTab,
        registerTabRenderer,
        setOpen,
        toggle,
        isOpen,
        boot,
        ensureDiscordTextureLogo,
        ensureDiscordFooterTextureLogo,
        isInHideout,
        isInActiveMatch,
        startTransitionWatch,
        stopTransitionWatch,
        tryCloseForTransition,
        handleTransitionSignal,
        makeSettingsListSignatureKey,
        ensureSettingsListHosts,
        pruneInvalidSettingsListContentCaches,
        ensureSettingsListContentPanelForSignature,
        setActiveSettingsListRenderSignature,
        showSettingsListTabPanel,
        resetSettingsListRowSyncRegistry,
        registerSettingsListRowSync,
        runSettingsListRowSync,
        refreshRuntimeControlVisuals,
        softRefreshSettingsListContent,
        requestSettingsListRefresh,
        refreshSettingsLanguageUiAfterConfigChange,
        requestSettingsListSoftRefresh,
        refreshSettingsListContent,
        buildUI,
        toggleSettingsWindow,
        forceCloseModSettings,
        handleModSettingsCancel,
        handleCustomizeCancel,
        closeOpenSettingsDropdowns,
        syncTabActiveStates,
        setActiveTabAndRefresh,
        renderCurrentTabContent,
        updateListContent,
        buildSettingsListRenderSignature,
        getSettingsListPanel,
        closeSettingsSideModalsIfOpen,
    };

    Q.ui.window = windowApi;

    // Transitional global and $ bindings for XML buttons / events
    $.BuildUI = () => windowApi.buildUI();
    $.ToggleSettingsWindow = () => windowApi.toggleSettingsWindow();
    $.ForceCloseModSettings = (ignoreGuard) => windowApi.forceCloseModSettings(ignoreGuard);
    $.HandleModSettingsCancel = () => windowApi.handleModSettingsCancel();
    $.HandleCustomizeCancel = () => windowApi.handleCustomizeCancel();
    $.IsModSettingsOpen = () => windowApi.isOpen();

    globalThis.BuildUI = buildUI;
    globalThis.ToggleSettingsWindow = toggleSettingsWindow;
    globalThis.ForceCloseModSettings = forceCloseModSettings;
    globalThis.CloseOpenSettingsDropdowns = closeOpenSettingsDropdowns;
    globalThis.SyncTabActiveStates = syncTabActiveStates;
    globalThis.SetActiveTabAndRefresh = setActiveTabAndRefresh;
    globalThis.RenderCurrentTabContent = renderCurrentTabContent;
    globalThis.UpdateListContent = updateListContent;
    globalThis.BuildSettingsListRenderSignature = buildSettingsListRenderSignature;
    globalThis.GetSettingsListPanel = getSettingsListPanel;
    globalThis.CloseSettingsSideModalsIfOpen = closeSettingsSideModalsIfOpen;

    globalThis.IsSettingsWindowVisible = isOpen;
    globalThis.EnsureDiscordTextureLogo = ensureDiscordTextureLogo;
    globalThis.EnsureDiscordFooterTextureLogo = ensureDiscordFooterTextureLogo;
    globalThis.GetNowMs = getNowMs;
    globalThis.HasPanelClassToken = hasPanelClassToken;
    globalThis.IsSettingsInActiveMatchContext = isInActiveMatch;
    globalThis.StopSettingsGameTransitionWatch = stopTransitionWatch;
    globalThis.TryCloseSettingsForGameTransition = tryCloseForTransition;
    globalThis.HandleSettingsGameTransitionSignal = handleTransitionSignal;
    globalThis.StartSettingsGameTransitionWatch = startTransitionWatch;
    globalThis.MakeSettingsListSignatureKey = makeSettingsListSignatureKey;
    globalThis.EnsureSettingsListHosts = ensureSettingsListHosts;
    globalThis.PruneInvalidSettingsListContentCaches = pruneInvalidSettingsListContentCaches;
    globalThis.EnsureSettingsListContentPanelForSignature = ensureSettingsListContentPanelForSignature;
    globalThis.SetActiveSettingsListRenderSignature = setActiveSettingsListRenderSignature;
    globalThis.ShowSettingsListTabPanel = showSettingsListTabPanel;
    globalThis.ResetSettingsListRowSyncRegistry = resetSettingsListRowSyncRegistry;
    globalThis.RegisterSettingsListRowSync = registerSettingsListRowSync;
    globalThis.RunSettingsListRowSync = runSettingsListRowSync;
    globalThis.RefreshRuntimeControlVisuals = refreshRuntimeControlVisuals;
    globalThis.SoftRefreshSettingsListContent = softRefreshSettingsListContent;
    globalThis.RequestSettingsListRefresh = requestSettingsListRefresh;
    globalThis.RefreshSettingsLanguageUiAfterConfigChange = refreshSettingsLanguageUiAfterConfigChange;
    globalThis.RequestSettingsListSoftRefresh = requestSettingsListSoftRefresh;
    globalThis.RefreshSettingsListContent = refreshSettingsListContent;

    $.Msg("[QOLLock] ui/window: settings window manager ready.");
})();
