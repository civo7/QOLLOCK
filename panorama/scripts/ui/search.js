// Modeled after thirdeye/panorama/scripts/ui/search.js.
(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : null);

    if (!Q?.ui) {
        $.Msg("[QOLLock] ui/search: QOL.ui missing — aborting");
        return;
    }

    const isAlive = Q.core.panel.isAlive;

    let _searchSectionIndexCache = null;
    let _searchSectionIndexCacheKey = "";
    let _searchRenderDebounceToken = 0;
    const SEARCH_RENDER_DEBOUNCE_SEC = 0.12;

    const normalizeSearchText = (value) => {
        if (value === undefined || value === null) return "";
        return String(value).toLowerCase();
    };

    const getActiveSearchCollectSection = () => {
        const state = (typeof gSearchCollectState !== "undefined" && gSearchCollectState)
            ? gSearchCollectState
            : (globalThis.gSearchCollectState || null);
        if (!state) return null;
        if (!state.currentSection) {
            const fallbackSection = { title: "", rows: [] };
            state.sections.push(fallbackSection);
            state.currentSection = fallbackSection;
        }
        return state.currentSection;
    };

    const buildSearchAliasList = (label, configId, description, extraLabels) => {
        const aliases = [];
        const seen = Object.create(null);
        const pushAlias = (value) => {
            const normalized = normalizeSearchText(value).trim();
            if (!normalized || seen[normalized]) return;
            seen[normalized] = true;
            aliases.push(normalized);
        };

        pushAlias(label);
        pushAlias(configId);
        pushAlias(description);

        if (Array.isArray(extraLabels)) {
            for (let i = 0; i < extraLabels.length; i++) {
                pushAlias(extraLabels[i]);
            }
        }

        const configText = String(configId || "");
        if (configText) {
            const compactConfig = normalizeSearchText(configText).replace(/[^a-z0-9]+/g, "");
            pushAlias(compactConfig);
            const configTokens = configText.split(/[^A-Za-z0-9]+/);
            let acronym = "";
            for (let t = 0; t < configTokens.length; t++) {
                const token = String(configTokens[t] || "");
                if (!token || token === "ENABLE" || token === "DISABLE" || token === "SHOW" || token === "HIDE" || token === "USE" || token === "MODE") continue;
                pushAlias(token);
                acronym += token.charAt(0);
            }
            if (acronym.length >= 2) pushAlias(acronym);
        }

        return aliases;
    };

    const buildSearchCollectedRow = (label, configId, type, min, max, step, options, subInfo, extraLabels) => {
        const activeSection = getActiveSearchCollectSection();
        const state = (typeof gSearchCollectState !== "undefined" && gSearchCollectState)
            ? gSearchCollectState
            : (globalThis.gSearchCollectState || null);
        return {
            label: label || "",
            configId: configId || "",
            type: type || "",
            min,
            max,
            step,
            options,
            subInfo: subInfo || "",
            tabTitle: state ? String(state.tab || "") : "",
            sectionTitle: activeSection ? String(activeSection.title || "") : "",
            aliases: buildSearchAliasList(label, configId, subInfo, extraLabels)
        };
    };

    const buildSearchSectionIndexCacheKey = () => {
        const langKey = (typeof GetSettingsLanguageKey === "function")
            ? GetSettingsLanguageKey()
            : ((typeof globalThis.GetSettingsLanguageKey === "function")
                ? globalThis.GetSettingsLanguageKey()
                : (Q.ui?.theme?.getLanguageKey ? Q.ui.theme.getLanguageKey() : "en"));
        return "lang=" + langKey;
    };

    const invalidateSearchSectionIndexCache = () => {
        _searchSectionIndexCacheKey = "";
        _searchSectionIndexCache = null;
        if (typeof gSearchSectionIndexCacheKey !== "undefined") gSearchSectionIndexCacheKey = "";
        if (typeof gSearchSectionIndexCache !== "undefined") gSearchSectionIndexCache = null;
        if (typeof globalThis.gSearchSectionIndexCacheKey !== "undefined") globalThis.gSearchSectionIndexCacheKey = "";
        if (typeof globalThis.gSearchSectionIndexCache !== "undefined") globalThis.gSearchSectionIndexCache = null;
        if (typeof globalThis.gConfigDiffLabelCacheKey !== "undefined") globalThis.gConfigDiffLabelCacheKey = "";
        if (typeof globalThis.gConfigDiffLabelMap !== "undefined") globalThis.gConfigDiffLabelMap = null;
    };

    const getCachedSearchSectionIndex = () => {
        const cacheKey = buildSearchSectionIndexCacheKey();
        if (_searchSectionIndexCache && _searchSectionIndexCacheKey === cacheKey) {
            return _searchSectionIndexCache;
        }
        const freshIndex = buildSearchSectionIndex();
        _searchSectionIndexCache = freshIndex;
        _searchSectionIndexCacheKey = cacheKey;
        if (typeof globalThis.gSearchSectionIndexCache !== "undefined") globalThis.gSearchSectionIndexCache = freshIndex;
        if (typeof globalThis.gSearchSectionIndexCacheKey !== "undefined") globalThis.gSearchSectionIndexCacheKey = cacheKey;
        return freshIndex;
    };

    // Standalone callers can supply a row without an index or aliases.
    const isSearchRowMatch = (row, q) => {
        return normalizeSearchText(row.label).indexOf(q) !== -1 ||
            normalizeSearchText(row.subInfo).indexOf(q) !== -1 ||
            normalizeSearchText(row.configId).indexOf(q) !== -1 ||
            normalizeSearchText(row.sectionTitle).indexOf(q) !== -1 ||
            normalizeSearchText(row.tabTitle).indexOf(q) !== -1 ||
            (Array.isArray(row.aliases) && row.aliases.join(" ").indexOf(q) !== -1);
    };

    const buildSearchSectionIndex = () => {
        const originalTab = (typeof currentTab !== "undefined") ? currentTab : (globalThis.currentTab || "Support");
        const index = [];
        const getTabOrder = (typeof GetSettingsTabOrder === "function")
            ? GetSettingsTabOrder
            : (globalThis.GetSettingsTabOrder || Q.ui?.tabs?.getTabOrder || (() => []));
        const localizeText = (typeof LocalizeSettingsText === "function")
            ? LocalizeSettingsText
            : (globalThis.LocalizeSettingsText || ((s) => s));
        const renderTabContent = (typeof RenderCurrentTabContent === "function")
            ? RenderCurrentTabContent
            : (globalThis.RenderCurrentTabContent || ((c) => { if (Q.ui?.window?.renderTab) Q.ui.window.renderTab(globalThis.currentTab, c); }));

        try {
            const searchTabs = getTabOrder();
            for (let i = 0; i < searchTabs.length; i++) {
                const tab = searchTabs[i];
                const tabLabel = localizeText(tab, true);
                const state = {
                    tab: tabLabel,
                    sections: [],
                    currentSection: null
                };

                if (typeof gSearchCollectMode !== "undefined") gSearchCollectMode = true;
                globalThis.gSearchCollectMode = true;
                if (typeof gSearchCollectState !== "undefined") gSearchCollectState = state;
                globalThis.gSearchCollectState = state;
                if (typeof currentTab !== "undefined") currentTab = tab;
                globalThis.currentTab = tab;
                try {
                    renderTabContent(null);
                } catch (err) {
                    $.Msg(`[QOLLock][UI] Search index failed for tab '${tab}': ${err && err.message ? err.message : String(err || "")}`);
                } finally {
                    if (typeof gSearchCollectMode !== "undefined") gSearchCollectMode = false;
                    globalThis.gSearchCollectMode = false;
                    if (typeof gSearchCollectState !== "undefined") gSearchCollectState = null;
                    globalThis.gSearchCollectState = null;
                }

                const nonEmptySections = [];
                for (let s = 0; s < state.sections.length; s++) {
                    if (state.sections[s].rows && state.sections[s].rows.length > 0) {
                        nonEmptySections.push(state.sections[s]);
                    }
                }
                index.push({
                    tab: tabLabel,
                    sections: nonEmptySections
                });
            }
            return index;
        } finally {
            if (typeof currentTab !== "undefined") currentTab = originalTab;
            globalThis.currentTab = originalTab;
            if (typeof gSearchCollectMode !== "undefined") gSearchCollectMode = false;
            globalThis.gSearchCollectMode = false;
            if (typeof gSearchCollectState !== "undefined") gSearchCollectState = null;
            globalThis.gSearchCollectState = null;
        }
    };

    const animateSearchResultPanel = (panel, order) => {
        if (!panel || !panel.IsValid || !panel.IsValid()) return;
        panel.AddClass("SearchAnimatedItem");
        const query = (typeof currentSearchQuery !== "undefined") ? currentSearchQuery : (globalThis.currentSearchQuery || "");
        if (String(query || "").trim().length > 0) {
            panel.AddClass("SearchAnimatedItemVisible");
            return;
        }
        const delay = 0.005 + (Math.min(order, 24) * 0.012);
        $.Schedule(delay, () => {
            if (panel.IsValid && panel.IsValid()) {
                panel.AddClass("SearchAnimatedItemVisible");
            }
        });
    };

    const renderSearchResults = (list, query) => {
        const q = normalizeSearchText(query).trim();
        if (q.length === 0) return false;

        const tabIndex = getCachedSearchSectionIndex();
        const matchedTabs = [];
        const localizeText = (typeof LocalizeSettingsText === "function")
            ? LocalizeSettingsText
            : (globalThis.LocalizeSettingsText || ((s) => s));

        // The index includes each row's label, description and key in its normalized aliases.
        // Only a phrase can span the space between two adjacent aliases.
        const matchesAlias = alias => alias.includes(q);
        const matchesRow = q.includes(" ")
            ? row => row.aliases.join(" ").includes(q)
            : row => row.aliases.some(matchesAlias);
        for (const tabEntry of tabIndex) {
            if (!tabEntry.sections.length) continue;
            if (normalizeSearchText(tabEntry.tab).includes(q)) {
                matchedTabs.push(tabEntry);
                continue;
            }

            const matchedSections = [];
            for (const section of tabEntry.sections) {
                const sectionMatches = normalizeSearchText(section.title).includes(q) ||
                    (Array.isArray(section.aliases) && section.aliases.some(alias => alias.includes(q)));
                if (sectionMatches) {
                    matchedSections.push(section);
                    continue;
                }
                const rows = section.rows.filter(matchesRow);
                if (rows.length) matchedSections.push({ title: section.title, rows });
            }
            if (matchedSections.length > 0) {
                matchedTabs.push({
                    tab: tabEntry.tab,
                    sections: matchedSections
                });
            }
        }

        let animOrder = 0;

        const title = $.CreatePanel("Label", list, "");
        title.AddClass("GroupHeader");
        title.text = localizeText("Search Results", true);
        animateSearchResultPanel(title, animOrder++);

        if (matchedTabs.length === 0) {
            const noResults = $.CreatePanel("Label", list, "");
            noResults.AddClass("SearchEmptyLabel");
            noResults.text = localizeText("No results found", true);
            animateSearchResultPanel(noResults, animOrder++);
            return true;
        }

        const createTitle = (typeof CreateSectionTitle === "function") ? CreateSectionTitle : globalThis.CreateSectionTitle;
        const createRow = (typeof CreateRow === "function") ? CreateRow : globalThis.CreateRow;
        const createSecondaryToggle = (typeof CreateInlineSecondaryCheckboxToggleRow === "function")
            ? CreateInlineSecondaryCheckboxToggleRow
            : globalThis.CreateInlineSecondaryCheckboxToggleRow;
        const createSep = (typeof CreateSeparator === "function") ? CreateSeparator : globalThis.CreateSeparator;

        for (let mt = 0; mt < matchedTabs.length; mt++) {
            const tabLabel = $.CreatePanel("Label", list, "");
            tabLabel.AddClass("SearchSectionLabel");
            tabLabel.text = matchedTabs[mt].tab;
            animateSearchResultPanel(tabLabel, animOrder++);

            for (let ms = 0; ms < matchedTabs[mt].sections.length; ms++) {
                const sectionEntry = matchedTabs[mt].sections[ms];
                if (sectionEntry.title && sectionEntry.title.length > 0 && createTitle) {
                    const sectionTitlePanel = createTitle(list, sectionEntry.title);
                    animateSearchResultPanel(sectionTitlePanel, animOrder++);
                }
                for (let mr = 0; mr < sectionEntry.rows.length; mr++) {
                    const row = sectionEntry.rows[mr];
                    let rowPanel = null;
                    let inlineSecondaryOption = null;
                    if (Array.isArray(row.options)) {
                        for (let optionIndex = 0; optionIndex < row.options.length; optionIndex++) {
                            const searchOption = row.options[optionIndex];
                            if (searchOption && searchOption.inlineSecondaryCheckbox) {
                                inlineSecondaryOption = searchOption;
                                break;
                            }
                        }
                    }
                    if (typeof gSearchResultRenderMode !== "undefined") gSearchResultRenderMode = true;
                    globalThis.gSearchResultRenderMode = true;
                    try {
                        if (row.type === "customize") {
                            const opt = row.options?.[0];
                            if (opt?.rowLabel && Q.ui.controls?.createCustomizeRow) {
                                rowPanel = Q.ui.controls.createCustomizeRow(list, opt.rowLabel, opt.elementId, row.subInfo || "");
                            } else {
                                rowPanel = Q.ui.customize?.createEntryAction(list, opt?.elementId);
                            }
                        } else if (inlineSecondaryOption && createSecondaryToggle) {
                            rowPanel = createSecondaryToggle(
                                list,
                                row.label,
                                row.configId,
                                inlineSecondaryOption.secondaryLabel || "",
                                inlineSecondaryOption.inlineSecondaryCheckbox,
                                row.subInfo,
                                inlineSecondaryOption.secondaryDescription || "",
                                inlineSecondaryOption.rowOptions || {}
                            );
                        } else if (createRow) {
                            rowPanel = createRow(list, row.label, row.configId, row.type, row.min, row.max, row.step, row.options, row.subInfo);
                        }
                    } finally {
                        if (typeof gSearchResultRenderMode !== "undefined") gSearchResultRenderMode = false;
                        globalThis.gSearchResultRenderMode = false;
                    }
                    animateSearchResultPanel(rowPanel, animOrder++);
                }
                if (ms < matchedTabs[mt].sections.length - 1 && createSep) {
                    const sectionSep = createSep(list);
                    animateSearchResultPanel(sectionSep, animOrder++);
                }
            }
            if (mt < matchedTabs.length - 1 && createSep) {
                const tabSep = createSep(list);
                animateSearchResultPanel(tabSep, animOrder++);
            }
        }
        return true;
    };

    const isSettingsSearchActiveQuery = () => {
        const q = (typeof currentSearchQuery !== "undefined") ? currentSearchQuery : (globalThis.currentSearchQuery || "");
        return String(q || "").trim().length > 0;
    };

    const runSettingsSearchRenderNow = () => {
        const getList = (typeof GetSettingsListPanel === "function") ? GetSettingsListPanel : globalThis.GetSettingsListPanel;
        const updateContent = (typeof UpdateListContent === "function") ? UpdateListContent : globalThis.UpdateListContent;
        const liveList = getList ? getList() : null;
        if (liveList && updateContent) updateContent(liveList, true);
    };

    const scheduleSettingsSearchRender = (isCurrent) => {
        const token = ++_searchRenderDebounceToken;
        $.Schedule(SEARCH_RENDER_DEBOUNCE_SEC, () => {
            if (_searchRenderDebounceToken !== token) return;
            if (typeof isCurrent === "function" && !isCurrent()) return;
            runSettingsSearchRenderNow();
        });
    };

    const cancelSettingsSearchRender = () => {
        _searchRenderDebounceToken++;
    };

    const flushSettingsSearchRender = () => {
        _searchRenderDebounceToken++;
        runSettingsSearchRenderNow();
    };

    const renderSettingsSearchResultsOnly = (list) => {
        if (!list || !list.IsValid || !list.IsValid()) return false;
        const ensureHosts = (typeof EnsureSettingsListHosts === "function") ? EnsureSettingsListHosts : globalThis.EnsureSettingsListHosts;
        const hosts = ensureHosts ? ensureHosts(list) : null;
        if (!hosts || !hosts.searchHost || !hosts.searchHost.IsValid || !hosts.searchHost.IsValid()) return false;
        if (typeof SetActiveSettingsListRenderSignature === "function") SetActiveSettingsListRenderSignature("__search__");
        else if (typeof globalThis.SetActiveSettingsListRenderSignature === "function") globalThis.SetActiveSettingsListRenderSignature("__search__");
        if (typeof ResetSettingsListRowSyncRegistry === "function") ResetSettingsListRowSyncRegistry();
        else if (typeof globalThis.ResetSettingsListRowSyncRegistry === "function") globalThis.ResetSettingsListRowSyncRegistry();
        if (typeof ShowSettingsListTabPanel === "function") ShowSettingsListTabPanel(list, "");
        else if (typeof globalThis.ShowSettingsListTabPanel === "function") globalThis.ShowSettingsListTabPanel(list, "");
        hosts.searchHost.SetHasClass("Hidden", false);
        hosts.searchHost.RemoveAndDeleteChildren();
        const query = (typeof currentSearchQuery !== "undefined") ? currentSearchQuery : (globalThis.currentSearchQuery || "");
        const rendered = renderSearchResults(hosts.searchHost, query);
        if (typeof gSettingsListSearchModeActive !== "undefined") gSettingsListSearchModeActive = (rendered === true);
        globalThis.gSettingsListSearchModeActive = (rendered === true);
        if (typeof UpdatePresetHighlightPollingState === "function") UpdatePresetHighlightPollingState();
        else if (typeof globalThis.UpdatePresetHighlightPollingState === "function") globalThis.UpdatePresetHighlightPollingState();
        return rendered === true;
    };

    const resolveWindowOrRoot = (panel) => {
        if (panel && panel.id === "SettingsWindow") return panel;
        if (panel && panel.FindChildTraverse && panel.FindChildTraverse("SettingsSearchInput")) return panel;
        const shell = Q.ui?.window?.findShell?.();
        if (shell && isAlive(shell)) return shell;
        let root = panel || (typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null);
        while (root && root.GetParent && isAlive(root.GetParent())) {
            root = root.GetParent();
        }
        return (root?.FindChildTraverse ? root.FindChildTraverse("SettingsWindow") : null) || root;
    };

    const updateSettingsSearchUiState = (rootPanel) => {
        const root = resolveWindowOrRoot(rootPanel);
        if (!root || !root.FindChildTraverse) return;
        const searchWrap = root.FindChildTraverse("SettingsSearchWrap");
        const searchInput = root.FindChildTraverse("SettingsSearchInput");
        let hasText = false;
        if (searchInput && isAlive(searchInput)) {
            hasText = String(searchInput.text || "").length > 0;
        }
        if (searchWrap && isAlive(searchWrap)) {
            searchWrap.SetHasClass("HasSearchText", hasText);
        }
    };

    const clearSettingsSearchQuery = (rootPanel) => {
        if (typeof currentSearchQuery !== "undefined") currentSearchQuery = "";
        globalThis.currentSearchQuery = "";

        const root = resolveWindowOrRoot(rootPanel);
        const searchInput = root ? root.FindChildTraverse("SettingsSearchInput") : null;
        if (searchInput && isAlive(searchInput)) {
            try {
                if ((searchInput.text || "") !== "") {
                    searchInput.text = "";
                }
                if (searchInput.ClearSelection) {
                    searchInput.ClearSelection();
                }
            } catch (_) {}
        }
        updateSettingsSearchUiState(root);
        // A text reset can schedule a new ontextentrychange render.
        cancelSettingsSearchRender();
    };

    const searchApi = {
        normalizeSearchText,
        getActiveSearchCollectSection,
        buildSearchAliasList,
        buildSearchCollectedRow,
        buildSearchSectionIndexCacheKey,
        invalidateSearchSectionIndexCache,
        getCachedSearchSectionIndex,
        isSearchRowMatch,
        buildSearchSectionIndex,
        animateSearchResultPanel,
        renderSearchResults,
        isSettingsSearchActiveQuery,
        runSettingsSearchRenderNow,
        scheduleSettingsSearchRender,
        cancelSettingsSearchRender,
        flushSettingsSearchRender,
        renderSettingsSearchResultsOnly,
        updateSettingsSearchUiState,
        clearSettingsSearchQuery
    };

    Q.ui.search = searchApi;

    if (typeof globalThis !== "undefined") {
        globalThis.NormalizeSearchText = normalizeSearchText;
        globalThis.GetActiveSearchCollectSection = getActiveSearchCollectSection;
        globalThis.BuildSearchAliasList = buildSearchAliasList;
        globalThis.BuildSearchCollectedRow = buildSearchCollectedRow;
        globalThis.BuildSearchSectionIndexCacheKey = buildSearchSectionIndexCacheKey;
        globalThis.InvalidateSearchSectionIndexCache = invalidateSearchSectionIndexCache;
        globalThis.GetCachedSearchSectionIndex = getCachedSearchSectionIndex;
        globalThis.IsSearchRowMatch = isSearchRowMatch;
        globalThis.BuildSearchSectionIndex = buildSearchSectionIndex;
        globalThis.AnimateSearchResultPanel = animateSearchResultPanel;
        globalThis.RenderSearchResults = renderSearchResults;
        globalThis.IsSettingsSearchActiveQuery = isSettingsSearchActiveQuery;
        globalThis.RunSettingsSearchRenderNow = runSettingsSearchRenderNow;
        globalThis.ScheduleSettingsSearchRender = scheduleSettingsSearchRender;
        globalThis.CancelSettingsSearchRender = cancelSettingsSearchRender;
        globalThis.FlushSettingsSearchRender = flushSettingsSearchRender;
        globalThis.RenderSettingsSearchResultsOnly = renderSettingsSearchResultsOnly;
        globalThis.UpdateSettingsSearchUiState = updateSettingsSearchUiState;
        globalThis.ClearSettingsSearchQuery = clearSettingsSearchQuery;
    }
})();
