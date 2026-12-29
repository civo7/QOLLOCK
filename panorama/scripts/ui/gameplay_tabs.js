(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    // Options & Dropdown Definitions

    const dropdownOptions = key => Q.settings.get(key).options.map(([value, label]) => ({ value, label }));
    const HEALTHBAR_TYPE_DROPDOWN_OPTIONS = dropdownOptions("HEALTHBAR_TYPE");

    const COLOR_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_COLOR_WARNING_25" },
        { label: "65%", key: "ENABLE_COLOR_WARNING_65" },
        { label: "75%", key: "ENABLE_COLOR_WARNING_75" }
    ];

    const TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_25" },
        { label: "65%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_65" },
        { label: "75%", key: "ENABLE_TOPBAR_ENEMY_HP_WARNING_75" }
    ];

    const TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS = [
        { label: "25%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_25" },
        { label: "65%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_65" },
        { label: "75%", key: "ENABLE_TOPBAR_ALLY_HP_WARNING_75" }
    ];

    const RECENT_PURCHASE_REPOSITION_OPTIONS = [
        { label: "Rejuvenator", key: "RECENT_PURCHASES_QUICK_REJUV" },
        { label: "Scoreboard", key: "RECENT_PURCHASES_QUICK_SCOREBOARD" }
    ];

    const CUSTOMIZE_TOGGLE_ELEMENTS = {
        HUD_TOP_BAR_ENABLED: "topBar", HUD_BOTTOM_BAR_ENABLED: "bottomBar", HUD_ITEMS_ENABLED: "items", HUD_SOULS_ENABLED: "souls",
        ENABLE_CUSTOM_HITMARKER: "hitMarker", ENABLE_PASSIVE_COOLDOWN: "cooldowns", ENABLE_CROSSHAIR_STATS: "activeStats", ENABLE_DAMAGE_IMPACT: "damageImpact",
        ENABLE_RELOAD_COOLDOWN: "reload", ENABLE_UNSECURED_SOUL_TIMER: "unsecuredTimer", ENABLE_BETTER_UNSECURED: "unsecuredSouls",
        ENABLE_CHAT: "chat", DISABLE_DAMAGE_REPORT: "damageReport", ENABLE_SHOP_RECENT_PURCHASES: "recentPurchases",
        ENABLE_SHOP_ITEM_NOTIFICATIONS: "purchaseNotifications", ENABLE_KEYBOARD_OVERLAY: "keyboard", ENABLE_ZIP_BOOST: "zipBoost",
        ENABLE_COMPASS_SPEED: "speed", ENABLE_COMPASS: "compass", ENABLE_ALT_ZOOM: "minimapAlt", ENABLE_TAB_ZOOM: "minimapTab"
    };
    function createAnimatedToggle(parent, title, key, description, build, toggleOptions, sectionOptions) {
        const element = CUSTOMIZE_TOGGLE_ELEMENTS[key];
        const options = element ? Object.assign({}, sectionOptions, { customizeElement: element }) : sectionOptions;
        if (key === "HUD_BOTTOM_BAR_ENABLED") {
            // Preserve the section's existing reset scope without rendering
            // empty AP/Active Items subsections just to carry reset metadata.
            options.resetKeys = [...(sectionOptions?.resetKeys || []),
                ...["activeItems", "abilityPoints"].flatMap(id => Q.ui.customize?.entryKeys?.(id) || [])];
        }
        return Q.ui.controls.createAnimatedInlineToggleSection(parent, title, key, description, build, toggleOptions, options);
    }

    // Tab Renderers

    function renderCrosshairTab(list) {
        const { createRow, createSliderRow, createSectionTitle: createTitle, createSeparator: createSep,
            createCollapsibleSubSection } = Q.ui.controls;
        const palette = Q.ui.controls.QOL_COLOR_PALETTE_OPTIONS;
        const isSearchCollect = (typeof globalThis.gSearchCollectMode !== "undefined" && globalThis.gSearchCollectMode);

        createAnimatedToggle(list, "Item Cooldowns", "ENABLE_PASSIVE_COOLDOWN", "Tracked cooldowns near crosshair", (sectionParent) => {
            const advancedModeEnabled = Number(Q.getSettingsConfig().ENABLE_OLD_ITEM_COOLDOWNS) !== 1;
            if (isSearchCollect) {
                createRow(sectionParent, "Advanced", "ENABLE_OLD_ITEM_COOLDOWNS", "toggle", null, null, null, [{ invert: true }], "Switch to the advanced item cooldown mode with in-menu filters.");
            }
            if (advancedModeEnabled) {
                createRow(sectionParent, "Advanced Filter", null, "multitoggle", null, null, null, [
                    { key: "ITEM_FILTER_DEF_PASSIVE", label: "Defensive Passive" },
                    { key: "ITEM_FILTER_OFF_PASSIVE", label: "Offensive Passive" },
                    { key: "ITEM_FILTER_DEF_ACTIVE", label: "Defensive Active" },
                    { key: "ITEM_FILTER_OFF_ACTIVE", label: "Offensive Active" }
                ], null);
            } else {
                createRow(sectionParent, "Filters", "OPEN_OLD_ITEM_FILTERS_DOWNLOAD", "actionbutton", null, null, null, [
                    { label: "Get Filter" }
                ], "Get Filter File Only");
            }
        }, null, {
            titleCheckbox: {
                label: "Advanced",
                configId: "ENABLE_OLD_ITEM_COOLDOWNS",
                invert: true,
                refreshListOnChange: true,
                description: "Switch to the advanced item cooldown mode with in-menu filters."
            }
        });

        createSep(list);

        createAnimatedToggle(list, "Active Stats", "ENABLE_CROSSHAIR_STATS", "Show active buffs/debuffs (firerate, slow, antiheal...) vertically next to the crosshair", (sectionParent) => {
            createRow(sectionParent, "Show Debuffs", "CROSSHAIR_STATS_SHOW_DEBUFFS", "toggle", null, null, null, null);
            createRow(sectionParent, "Show Buffs", "CROSSHAIR_STATS_SHOW_BUFFS", "toggle", null, null, null, null);
            createCollapsibleSubSection(sectionParent, "Visible Stats", (statsParent) => {
                createRow(statsParent, "Fire Rate", "CROSSHAIR_STATS_SHOW_FIRERATE", "toggle", null, null, null, null);
                createRow(statsParent, "Move Speed", "CROSSHAIR_STATS_SHOW_MOVESPEED", "toggle", null, null, null, null);
                createRow(statsParent, "Healing Amp", "CROSSHAIR_STATS_SHOW_HEALAMP", "toggle", null, null, null, null);
                createRow(statsParent, "Bullet Resist", "CROSSHAIR_STATS_SHOW_BULLETRESIST", "toggle", null, null, null, null);
                createRow(statsParent, "Spirit Resist", "CROSSHAIR_STATS_SHOW_TECHRESIST", "toggle", null, null, null, null);
                createRow(statsParent, "Bullet Lifesteal", "CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL", "toggle", null, null, null, null);
                createRow(statsParent, "Spirit Lifesteal", "CROSSHAIR_STATS_SHOW_TECHLIFESTEAL", "toggle", null, null, null, null);
                createRow(statsParent, "Weapon Power", "CROSSHAIR_STATS_SHOW_WEAPONPOWER", "toggle", null, null, null, null);
                createRow(statsParent, "Spirit Power", "CROSSHAIR_STATS_SHOW_SPIRIT", "toggle", null, null, null, null);
                createRow(statsParent, "Ability Range", "CROSSHAIR_STATS_SHOW_RANGE", "toggle", null, null, null, null);
                createRow(statsParent, "Ability Duration", "CROSSHAIR_STATS_SHOW_DURATION", "toggle", null, null, null, null);
                createRow(statsParent, "Clip Size", "CROSSHAIR_STATS_SHOW_CLIPSIZE", "toggle", null, null, null, null);
                createRow(statsParent, "Health Regen", "CROSSHAIR_STATS_SHOW_REGEN", "toggle", null, null, null, null);
            });
        });

        createSep(list);

        createAnimatedToggle(list, "Damage Impact", "ENABLE_DAMAGE_IMPACT", "The popups that appear when getting a kill or CCing an enemy or healing an ally", null);

        createSep(list);
        createTitle(list, "Stamina", null, "stamina");
        createSliderRow(list, "Rotate", "STAMINA_CHARGE_ANGLE", "angle_0_360", "Rotate the stamina charge indicator.", true);
        createRow(list, "Color", "STAMINA_CHARGE_COLOR", "palette", null, null, null, palette, "Choose a preset border color for stamina charge indicators.");

        createSep(list);
        createTitle(list, "Damage Numbers");
        createSliderRow(list, "Font Size", "HUD_INDICATOR_SIZE", "size_10_60");
        createSliderRow(list, "Opacity", "DAMAGE_NUMBER_OPACITY", "opacity");
        createRow(list, "Big Numbers", "ENABLE_CUMULATIVE_DMG", "toggle", null, null, null, null);
        createRow(list, "Small Numbers", "ENABLE_HIDE_SMALL_NUMBERS", "toggle", null, null, null, [{ invert: true }]);
        createRow(list, "Trooper Damage", "ENABLE_HIDE_TROOPER_DAMAGE", "toggle", null, null, null, [{ invert: true }]);
        createRow(list, "Clean Indicators", "ENABLE_CLEAN_DAMAGE_INDICATORS", "toggle", null, null, null, null, "Modify damage numbers for a cleaner style and animation to be more out of the way");
        createRow(list, "Damage Fountain", "ENABLE_DAMAGE_FOUNTAIN", "toggle", null, null, null, null, "Fountain-style damage number animation.");
        createSliderRow(list, "Fountain Size", "DAMAGE_FOUNTAIN_SIZE", "scale_0_5_3_0",
            "Scale the Damage Fountain effect. 100% keeps its original size.");

        createSep(list);
        createAnimatedToggle(list, "Custom Hit Marker", "ENABLE_CUSTOM_HITMARKER", "Customize hit and critical markers while preserving native hit timing.", null);
        createSep(list);
        createTitle(list, "Ammo", null, "ammo");
        createRow(list, "Visual", "ENABLE_AMMO_STATUS", "toggle", null, null, null, null);
        createRow(list, "Current", "ENABLE_HIDE_AMMO_ALL", "toggle", null, null, null, [{ invert: true }]);
        createRow(list, "Max", "ENABLE_HIDE_MAGAZINE", "toggle", null, null, null, [{ invert: true }]);
        createSliderRow(list, "Rotate Magazine", "AMMO_CLIP_ANGLE", "angle_0_360", "Rotate the ammo magazine visualiser.", true);
        createRow(list, "Visual Style", "AMMO_VISUAL_STYLE", "dropdown", null, null, null, Q.settings.get("AMMO_VISUAL_STYLE").options.map(([value, label]) => ({ value, label })), "Choose the ammo visual's look: the default curved ring or a flat bar.");
        createRow(list, "Visual Color", "AMMO_VISUAL_COLOR", "palette", null, null, null, palette, "Choose a preset color for the ammo visual, independent from the ammo text color.");
        createRow(list, "Color", "AMMO_TEXT_COLOR", "palette", null, null, null, palette, "Choose a preset text color for the ammo display.");
        for (const [label, key, desc] of [
            ["Current Font", "AMMO_CURRENT_FONT_STYLE", "Use a different font for the current ammo number."],
            ["Max Font", "AMMO_TOTAL_FONT_STYLE", "Use a different font for the max ammo number."]
        ]) {
            createRow(list, label, key, "dropdown", null, null, null, Q.settings.get(key).options.map(([value, label]) => ({ value, label })), desc);
        }

        createSep(list);
        createAnimatedToggle(list, "Reload Cooldown", "ENABLE_RELOAD_COOLDOWN", "Estimated Active Reload Timer", null);

        createSep(list);
        createTitle(list, "Reloading");
        createRow(list, "Icon", "ENABLE_HIDE_RELOAD_ICON", "toggle", null, null, null, [{ invert: true }]);
        createRow(list, "Circle", "ENABLE_HIDE_RELOAD_CIRCLE", "toggle", null, null, null, [{ invert: true }]);

        createSep(list);
        createTitle(list, "Item Target Reticle", null, "targetShapes");
        createRow(list, "Highlight Mode", "ENABLE_RED_DIAMOND", "toggle", null, null, null, null);
        createRow(list, "Improved Hint", "ENABLE_IMPROVED_HINT", "toggle", null, null, null, null);
    }

    function renderHudTab(list) {
        const { createRow, createSectionTitle: createTitle, createSeparator: createSep,
            createInlineSecondaryCheckboxToggleRow: createSecondaryCheckboxRow } = Q.ui.controls;
        const palette = Q.ui.controls.QOL_COLOR_PALETTE_OPTIONS;

        createAnimatedToggle(list, "Top Bar", "HUD_TOP_BAR_ENABLED", "", (sectionParent) => {
            createRow(sectionParent, "Objective Map", "ENABLE_OBJ_MAP", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Mid Boss Timer", "ENABLE_REJUV_HUD", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Bridge Buff Timer", "ENABLE_BUFF_HUD", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Urn Difference", "ENABLE_URN_DIFF", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Rift Timer", "ENABLE_URN_TIMER", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Missing Hero Opaque", "ENABLE_MISSING_HERO", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Nicknames", "ENABLE_NICKNAMES", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Objective Damage", "ENABLE_OBJ_DMG", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Ult Cooldowns", "ENABLE_ULT_COOLDOWNS", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Top Bar Background", "DISABLE_PLAYER_NAME_BLUR", "toggle", null, null, null, [{ invert: true }], "");
            createSecondaryCheckboxRow(sectionParent, "Show Player Ranks", "SHOW_RANK", "Top Bar", "SHOW_RANK_TOPBAR", "Show rank badges on the top bar and escape menu player list.", "Show rank badges on top bar player panels (requires Show Player Ranks).");
            createRow(sectionParent, "Team Average Rank", "SHOW_RANK_TEAM_AVERAGE", "toggle", null, null, null, null,
                "Show each team's average rank on the scoreboard (requires Show Player Ranks).");
            createRow(sectionParent, "Enemy HP Warning", "ENABLE_TOPBAR_ENEMY_HP_WARNING", "multitoggle", null, null, null, TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS, "Enemy HP Warning");
            createRow(sectionParent, "Ally HP Warning", "ENABLE_TOPBAR_ALLY_HP_WARNING", "multitoggle", null, null, null, TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS, "Ally HP Warning");
        });

        createSep(list);

        createAnimatedToggle(list, "Abilities", "HUD_BOTTOM_BAR_ENABLED", "", (sectionParent) => {
            createRow(sectionParent, "Failed Hint", "ENABLE_HIDE_FAILED_HINT", "toggle", null, null, null, [{ invert: true }], "Low Stamina Popup");
            createRow(sectionParent, "Ability Suggestion", "ENABLE_HIDE_ABILITY_SUGGESTION", "toggle", null, null, null, [{ invert: true }], "On Ability Upgrade");
            createRow(sectionParent, "Cosmetic Ability", "ENABLE_HIDE_COSMETIC_ABILITY", "toggle", null, null, null, [{ invert: true }], "Snowball or Poster");
            createRow(sectionParent, "Minimalist Abilities", "ENABLE_SIMPLIFY_ABILITY_ICONS", "toggle", null, null, null, null);
            createRow(sectionParent, "Better Silenced/Cursed Abilities", "ENABLE_BETTER_DISABLED_ABILITIES", "toggle", null, null, null, null, "Mark disabled abilities and active items with a red cross.");
            createRow(sectionParent, "Clean Stacks", "ENABLE_CLEAN_STACKS", "toggle", null, null, null, null, "Move ability stacks to bottom-center of ability icon");
            createRow(sectionParent, "Legacy Durations", "ENABLE_LEGACY_COOLDOWNS", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Color", "BOTTOM_BAR_WASH_COLOR", "palette", null, null, null, palette, "Choose a preset color wash for the bottom ability bar.");
        });

        createSep(list);

        createAnimatedToggle(list, "Items", "HUD_ITEMS_ENABLED", "", (sectionParent) => {
            createRow(sectionParent, "Minimalist Item Bar", "ENABLE_SIMPLIFY_ITEMS", "toggle", null, null, null, null);
            createRow(sectionParent, "Color", "ITEMS_WASH_COLOR", "palette", null, null, null, palette, "Choose a preset color wash for the item bar.");
        });

        createSep(list);

        createAnimatedToggle(list, "Souls", "HUD_SOULS_ENABLED", "", (sectionParent) => {
            createSep(sectionParent);
            createAnimatedToggle(sectionParent, "Unsecured Timer", "ENABLE_UNSECURED_SOUL_TIMER", "Realtime Drain Countdown", (unsecuredParent) => {
            });
            createSep(sectionParent);
            createAnimatedToggle(sectionParent, "Unsecured Plus", "ENABLE_BETTER_UNSECURED", "Customizable Unsecured Souls", (unsecuredPlusParent) => {
                createRow(unsecuredPlusParent, "Icon", "ENABLE_BETTER_UNSECURED_SHOW_ICON", "toggle", null, null, null, null, "");
                createRow(unsecuredPlusParent, "Text", "ENABLE_BETTER_UNSECURED_SHOW_TEXT", "toggle", null, null, null, null, "");
            });
        });

        createSep(list);

        createAnimatedToggle(list, "Chat", "ENABLE_CHAT", "", (sectionParent) => {
            createRow(sectionParent, "Images in Chat", "ENABLE_IMAGES_IN_CHAT", "toggle", null, null, null, null, "");
        });
        createSep(list);
        createAnimatedToggle(list, "Damage Report", "DISABLE_DAMAGE_REPORT", "", null, { invert: true });
    }

    function renderShopTab(list) {
        const { createRow, createSliderRow, createSectionTitle: createTitle, createSeparator: createSep,
            createInlineSecondaryCheckboxToggleRow: createSecondaryCheckboxRow } = Q.ui.controls;

        createTitle(list, "Quick Buy", null, "quickbuy");
        createSecondaryCheckboxRow(
            list,
            "Quick Buy",
            "DISABLE_QUICK_BUY",
            "Enhanced",
            "ENABLE_ENHANCED_QUICKBUY",
            null,
            "Replaces quickbuy with the Enhanced Quickbuy standalone layout and queue summaries.",
            { invert: true, clearSecondaryWhenDisabled: true }
        );
        createSliderRow(list, "Enhanced Count", "ENHANCED_QUICKBUY_COUNT", "count_1_5", "Controls how many enhanced quickbuy preview items are shown.");
        createRow(list, "Click to Notify", "ENABLE_QUICKBUY_CLICK_TO_NOTIFY", "toggle", null, null, null, null);
        createTitle(list, "Quick Buy in Shop", null, "shopQuickbuy");

        createSep(list);

        createAnimatedToggle(list, "Recent Purchases", "ENABLE_SHOP_RECENT_PURCHASES", "See the recent purchases made in the game.", (recentPurchasesParent) => {
        });
        createSep(list);
        createAnimatedToggle(list, "Item Buy Notifications", "ENABLE_SHOP_ITEM_NOTIFICATIONS", "Shows item buy notifications from recent purchases.", (notificationsParent) => {
            createRow(notificationsParent, "Reposition", null, "multitoggle", null, null, null, RECENT_PURCHASE_REPOSITION_OPTIONS, "Move notifications around Rejuvenator and Scoreboard UI.");
            createRow(notificationsParent, "Per-Hero Popups", "ENABLE_HERO_PURCHASE_POPUPS", "toggle", null, null, null, null, "Show purchase notifications under each hero's portrait instead of in the center.");
            createSliderRow(notificationsParent, "Max Notifications", "RECENT_PURCHASES_QUICK_MAX", "count_1_5");
            createSliderRow(notificationsParent, "Duration", "RECENT_PURCHASES_QUICK_DISPLAY_SEC", "sec_3_15", "Seconds each notification stays visible.");
        });

        createSep(list);
        createTitle(list, "Shop Display", null, "shop");
        createRow(list, "Hero", "ENABLE_HERO_SCENE_PANEL", "toggle", null, null, null, null);
        createRow(list, "Minimalist", "ENABLE_SIMPLIFY_SHOP", "toggle", null, null, null, null);
        createRow(list, "Blur", "DISABLE_SHOP_BLUE", "toggle", null, null, null, [{ invert: true }]);
        createSep(list);
        createTitle(list, "Shop Stats", null, "shopStats");
        createSecondaryCheckboxRow(
            list,
            "Stats",
            "ENABLE_SHOP_STATS",
            "Minimalist",
            "ENABLE_SIMPLIFY_SHOP_STATS",
            "",
            "Only simplifies the shop stats display."
        );
        createSep(list);
        createAnimatedToggle(list, "Better Builds", "ENABLE_BETTER_BUILDS",
            "Adds a High Elo tab and author badges to the build browser using a third-party live feed.", null);
        createSep(list);
        createAnimatedToggle(list, "Remember Active Item Slots", "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS",
            "Moves each active item you buy to the slot you choose for it below, in every match.", (slotsParent) => {
                createRow(slotsParent, "Replace on Conflict", "ACTIVE_ITEM_SLOTS_REPLACE", "toggle", null, null, null, null,
                    "When two items are set to the same slot, the newest purchase takes it. Off: the item already there keeps it.");
                Q.ui.activeItemSlots?.renderList(slotsParent, createTitle);
            });
    }

    function renderHealthbarTab(list) {
        const { createRow, createSectionTitle: createTitle, createAnimatedInlineEnumSection: createAnimatedEnumSection } = Q.ui.controls;
        const palette = Q.ui.controls.QOL_COLOR_PALETTE_OPTIONS;

        if (typeof globalThis.gEnumSectionSyncCallbacks !== "undefined") {
            globalThis.gEnumSectionSyncCallbacks = [];
        }

        createTitle(list, "Player", null, "healthbar");
        createRow(list, "Combat Indicator", "ENABLE_COMBAT_INDICATOR", "toggle", null, null, null, null);
        createRow(list, "Color Warning", "ENABLE_COLORED_HEALTHBAR", "multitoggle", null, null, null, COLOR_WARNING_THRESHOLD_OPTIONS, "HP Warning");
        createRow(list, "Type", "HEALTHBAR_TYPE", "dropdown", null, null, null, HEALTHBAR_TYPE_DROPDOWN_OPTIONS);
        createAnimatedEnumSection(list, "Healthbar Options", "HEALTHBAR_TYPE", 5, (sectionParent) => {
            createRow(sectionParent, "Health Numbers", "ENABLE_MINECRAFT_HEALTH_NUMBERS", "toggle", null, null, null, null, "");
        });
        createRow(list, "Accent Color", "PLAYER_HEALTHBAR_ACCENT_COLOR", "palette", null, null, null, palette, "Choose a preset accent color for the player healthbar frame.");
    }

    function renderOverlayTab(list) {
        const { createRow, createSeparator: createSep } = Q.ui.controls;
        const palette = Q.ui.controls.QOL_COLOR_PALETTE_OPTIONS;

        createSep(list);
        createAnimatedToggle(list, "Show Build ID", "ENABLE_SHOW_BUILD_ID", "Shows your build information always for content creators", (sectionParent) => {
            createRow(sectionParent, "Show Title", "ENABLE_SHOW_BUILD_ID_TITLE", "toggle", null, null, null, null, "");
        });
        createSep(list);
        createAnimatedToggle(list, "Keyboard", "ENABLE_KEYBOARD_OVERLAY", "Realtime Key Inputs", (sectionParent) => {
            createRow(sectionParent, "Keyboard Theme", "KEYBOARD_OVERLAY_THEME", "dropdown", null, null, null,
                dropdownOptions("KEYBOARD_OVERLAY_THEME"), "Choose the keyboard overlay appearance.");
            createRow(sectionParent, "Keyboard Layout", "KEYBOARD_OVERLAY_LAYOUT", "dropdown", null, null, null,
                dropdownOptions("KEYBOARD_OVERLAY_LAYOUT"), "Choose the keyboard overlay layout.");
            createRow(sectionParent, "Full Keys", "ENABLE_FULL_KEYBOARD_LAYOUT", "toggle", null, null, null, null, "");
            createRow(sectionParent, "Color", "KEYBOARD_OVERLAY_WASH_COLOR", "palette", null, null, null, palette, "Choose a preset color wash for the keyboard overlay.");
        });
        createSep(list);
        createAnimatedToggle(list, "Zipline Boost", "ENABLE_ZIP_BOOST", "Always Visible Boost", null);
        createSep(list);
        createAnimatedToggle(list, "Speed", "ENABLE_COMPASS_SPEED", "Show standalone movement speed.", null);
        createSep(list);
        createAnimatedToggle(list, "Compass", "ENABLE_COMPASS", "See your view angle.", (sectionParent) => {
            createRow(sectionParent, "Minimalist", "ENABLE_SIMPLIFY_COMPASS", "toggle", null, null, null, null, "Simplifies the Compass overlay to its bare elements.");
        });
        createSep(list);
        if (Q.ui.arcadeTab?.renderArcadeSection) {
            Q.ui.arcadeTab.renderArcadeSection(list);
        }
    }

    function renderOptimizationTab(list) {
        const { createRow, createSeparator: createSep } = Q.ui.controls;

        createAnimatedToggle(
            list,
            "HUD Refresh Rate Cap",
            "ENABLE_HUD_RATE_LIMIT",
            "Repaints fixed HUD blocks at 15, 30 or 60 Hz instead of every frame to reduce Panorama CPU load.",
            (sectionParent) => {
                createRow(sectionParent, "Top Bar Rate", "HUD_RATE_TOP_BAR", "dropdown", null, null, null,
                    dropdownOptions("HUD_RATE_TOP_BAR"), "Refresh rate for the top bar in combat.");
                createRow(sectionParent, "Lower HUD Rate", "HUD_RATE_LOWER_HUD", "dropdown", null, null, null,
                    dropdownOptions("HUD_RATE_LOWER_HUD"), "Refresh rate for souls, items, abilities and feed.");
                createRow(sectionParent, "Minimap Rate", "HUD_RATE_MINIMAP", "dropdown", null, null, null,
                    dropdownOptions("HUD_RATE_MINIMAP"), "Refresh rate for the minimap block (60 Hz recommended).");
            }
        );

        createSep(list);

        createAnimatedToggle(
            list,
            "Lazy Stat Panel",
            "ENABLE_LAZY_STATS_PANEL",
            "Creates the active player stats panel only when Shop, Scoreboard or Detail View is open, and unloads it 20s after closing.",
            null
        );
    }

    function renderMinimapTab(list) {
        const { createRow, createSectionTitle: createTitle, createSeparator: createSep,
            createInlineSecondaryCheckboxToggleRow: createSecondaryCheckboxRow } = Q.ui.controls;
        const palette = Q.ui.controls.QOL_COLOR_PALETTE_OPTIONS;

        createTitle(list, "Base", null, "minimap");
        createRow(list, "Minimalist", "MINIMAL_MINIMAP", "toggle", null, null, null, null, "Cleans up visuals of the minimap significantly to reduce clutter.");
        createRow(list, "Flip", "MINIMAP_FLIP", "toggle", null, null, null, null, "Rotates the static minimap 180 degrees.");
        createRow(list, "Spinny Mode", "MINIMAP_ROTATE_WITH_PLAYER", "toggle", null, null, null, null, "");
        createRow(list, "Fixed Icon Size", "MINIMAP_FIXED_ICON_SIZE", "toggle", null, null, null, null,
            "Resizes the minimap using width and height instead of scaling the whole HUD. Applies to Base, Alt and Tab views.");
        createRow(list, "Icons", "MINIMAP_ICON_COLOR", "palette", null, null, null, palette, "Choose a preset color wash for minimap icons.");

        createSep(list);
        createTitle(list, "Minimap Location Text", null, "minimapLocation");
        createRow(list, "Minimap Location Text", "ENABLE_MINIMAP_LOCATION", "toggle", null, null, null, null, "");
        const angle = Q.settings.get("MINIMAP_LOCATION_ANGLE");
        createRow(list, "Rotation", angle.key, "angle_slider", angle.min, angle.max, angle.step, null, "");
        createSep(list);
        createTitle(list, "Addons");
        createRow(list, "Elevation Markers", "ENABLE_MINIMAP_ELEVATION_MARKERS", "toggle", null, null, null, null, "Shows relative elevation difference between you and players.");
        createAnimatedToggle(list, "Minimap Hero Health", "ENABLE_MINIMAP_HERO_HEALTH", "Shows each hero's health on their minimap icon.", (sectionParent) => {
            createRow(sectionParent, "Hero Health Style", "MINIMAP_HERO_HEALTH_STYLE", "dropdown", null, null, null, Q.settings.get("MINIMAP_HERO_HEALTH_STYLE").options.map(([value, label]) => ({ value, label })), "Choose a plain bar, or a ring or bar that turns from green to yellow to red as health drops.");
        });
        createTitle(list, "Bridge Buff Timer", null, "buffTimer");
        createSecondaryCheckboxRow(
            list,
            "Bridge Buff Timer",
            "ENABLE_MINIMAP_BUFF_TIMER",
            "On Bridge",
            "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE",
            "",
            ""
        );
        createTitle(list, "Mid Boss Timer", null, "midBossTimer");
        createSecondaryCheckboxRow(
            list,
            "Mid Boss Timer",
            "ENABLE_MINIMAP_REJUV_TIMER",
            "On Mid Boss",
            "ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS",
            "",
            "Moves the Mid Boss timer onto the bridge area of the minimap."
        );
        createTitle(list, "Map References", null, "mapLoot");
        createRow(list, "Show Crates", "ENABLE_MINIMAP_CRATE_OVERLAY", "toggle", null, null, null, null, "Static Midtown locations; markers do not track remaining loot.");
        createRow(list, "Tough Crates", "ENABLE_MINIMAP_TOUGH_CRATES", "toggle", null, null, null, null, "Static Midtown locations; markers do not track remaining loot.");
        createRow(list, "Healing Snacks", "ENABLE_MINIMAP_HEALING_SNACKS", "toggle", null, null, null, null, "Static Midtown locations; markers do not track remaining loot.");
        createRow(list, "Statues", "ENABLE_MINIMAP_STATUES", "toggle", null, null, null, null, "Static Midtown locations; markers do not track remaining loot.");
        createRow(list, "Rem Tunnels", "ENABLE_MINIMAP_REM_TUNNELS", "toggle", null, null, null, null, "Show an overlay of the underground tunnels.");

        createSep(list);
        createAnimatedToggle(list, "Alt Zoom", "ENABLE_ALT_ZOOM", "Ability Menu Open", (sectionParent) => {
            createRow(sectionParent, "Draw Over UI", "ALT_ZOOM_DRAW_OVER_UI", "toggle", null, null, null, null);
            createRow(sectionParent, "Rem Tunnels", "ENABLE_ALT_ZOOM_REM_TUNNELS", "toggle", null, null, null, null, "Show the underground tunnel overlay while Alt Zoom is active.");
        });
        createSep(list);
        createAnimatedToggle(list, "Tab Zoom", "ENABLE_TAB_ZOOM", "Scoreboard Open", (sectionParent) => {
            createRow(sectionParent, "Draw Over UI", "TAB_ZOOM_DRAW_OVER_UI", "toggle", null, null, null, null);
            createRow(sectionParent, "Rem Tunnels", "ENABLE_TAB_ZOOM_REM_TUNNELS", "toggle", null, null, null, null, "Show the underground tunnel overlay while Tab Zoom is active.");
        });
    }

    function renderTabByName(tabName, list) {
        switch (tabName) {
            case "Crosshair":
                renderCrosshairTab(list);
                return true;
            case "HUD":
                renderHudTab(list);
                return true;
            case "Healthbar":
                renderHealthbarTab(list);
                return true;
            case "Minimap":
                renderMinimapTab(list);
                return true;
            case "Shop":
                renderShopTab(list);
                return true;
            case "Overlay":
                renderOverlayTab(list);
                return true;
            case "Optimization":
                renderOptimizationTab(list);
                return true;
            default:
                return false;
        }
    }

    if (Q.ui?.window?.registerTabRenderer) {
        Q.ui.window.registerTabRenderer("Crosshair", renderCrosshairTab);
        Q.ui.window.registerTabRenderer("HUD", renderHudTab);
        Q.ui.window.registerTabRenderer("Healthbar", renderHealthbarTab);
        Q.ui.window.registerTabRenderer("Minimap", renderMinimapTab);
        Q.ui.window.registerTabRenderer("Shop", renderShopTab);
        Q.ui.window.registerTabRenderer("Overlay", renderOverlayTab);
        Q.ui.window.registerTabRenderer("Optimization", renderOptimizationTab);
    }

    const gameplayTabsApi = {
        HEALTHBAR_TYPE_DROPDOWN_OPTIONS,
        COLOR_WARNING_THRESHOLD_OPTIONS,
        TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS,
        TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS,
        RECENT_PURCHASE_REPOSITION_OPTIONS,
        renderCrosshairTab,
        renderHudTab,
        renderHealthbarTab,
        renderShopTab,
        renderOverlayTab,
        renderOptimizationTab,
        renderMinimapTab,
        render: renderTabByName,
    };

    Q.ui.gameplayTabs = gameplayTabsApi;

    if (typeof globalThis === "object" && globalThis) {
        globalThis.HEALTHBAR_TYPE_DROPDOWN_OPTIONS = HEALTHBAR_TYPE_DROPDOWN_OPTIONS;
        globalThis.COLOR_WARNING_THRESHOLD_OPTIONS = COLOR_WARNING_THRESHOLD_OPTIONS;
        globalThis.TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS = TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS;
        globalThis.TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS = TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS;
        globalThis.RECENT_PURCHASE_REPOSITION_OPTIONS = RECENT_PURCHASE_REPOSITION_OPTIONS;
    }
})();
