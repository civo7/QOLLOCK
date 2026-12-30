(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    // Options & Dropdown Definitions

    const dropdownOptions = key => Q.settings?.get?.(key)?.options?.map(([value, label]) => ({ value, label })) || [];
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

    const ITEM_COOLDOWN_FILTER_OPTIONS = [
        { key: "ITEM_FILTER_DEF_PASSIVE", label: "Defensive Passive" },
        { key: "ITEM_FILTER_OFF_PASSIVE", label: "Offensive Passive" },
        { key: "ITEM_FILTER_DEF_ACTIVE", label: "Defensive Active" },
        { key: "ITEM_FILTER_OFF_ACTIVE", label: "Offensive Active" }
    ];

    const ACTIVE_STAT_ITEMS = [
        ["Fire Rate", "CROSSHAIR_STATS_SHOW_FIRERATE"],
        ["Move Speed", "CROSSHAIR_STATS_SHOW_MOVESPEED"],
        ["Healing Amp", "CROSSHAIR_STATS_SHOW_HEALAMP"],
        ["Bullet Resist", "CROSSHAIR_STATS_SHOW_BULLETRESIST"],
        ["Spirit Resist", "CROSSHAIR_STATS_SHOW_TECHRESIST"],
        ["Bullet Lifesteal", "CROSSHAIR_STATS_SHOW_BULLETLIFESTEAL"],
        ["Spirit Lifesteal", "CROSSHAIR_STATS_SHOW_TECHLIFESTEAL"],
        ["Weapon Power", "CROSSHAIR_STATS_SHOW_WEAPONPOWER"],
        ["Spirit Power", "CROSSHAIR_STATS_SHOW_SPIRIT"],
        ["Ability Range", "CROSSHAIR_STATS_SHOW_RANGE"],
        ["Ability Duration", "CROSSHAIR_STATS_SHOW_DURATION"],
        ["Clip Size", "CROSSHAIR_STATS_SHOW_CLIPSIZE"],
        ["Health Regen", "CROSSHAIR_STATS_SHOW_REGEN"]
    ].map(([label, key]) => ({ type: "toggle", label, key }));

    // Tab Renderers (declarative Settings UI/UX Contract v1)

    function renderCrosshairTab(list) {
        const { renderSections } = Q.ui.controls;

        renderSections(list, [
            {
                title: "Item Cooldowns",
                enableKey: "ENABLE_PASSIVE_COOLDOWN",
                customize: "cooldowns",
                description: "Tracked cooldowns near crosshair",
                items: [
                    {
                        type: "toggle",
                        label: "Advanced Mode",
                        key: "ENABLE_OLD_ITEM_COOLDOWNS",
                        invert: true,
                        searchAliases: ["Advanced"],
                        description: "Switch to the advanced item cooldown mode with in-menu filters."
                    },
                    {
                        type: "multitoggle",
                        label: "Advanced Filter",
                        options: ITEM_COOLDOWN_FILTER_OPTIONS,
                        when: cfg => Number(cfg.ENABLE_OLD_ITEM_COOLDOWNS) !== 1
                    },
                    {
                        type: "actionbutton",
                        label: "Filters",
                        key: "OPEN_OLD_ITEM_FILTERS_DOWNLOAD",
                        options: [{ label: "Get Filter" }],
                        description: "Get Filter File Only",
                        when: cfg => Number(cfg.ENABLE_OLD_ITEM_COOLDOWNS) === 1
                    }
                ]
            },
            {
                title: "Active Stats",
                enableKey: "ENABLE_CROSSHAIR_STATS",
                customize: "activeStats",
                description: "Show active buffs/debuffs (firerate, slow, antiheal...) vertically next to the crosshair",
                items: [
                    { type: "toggle", label: "Show Debuffs", key: "CROSSHAIR_STATS_SHOW_DEBUFFS" },
                    { type: "toggle", label: "Show Buffs", key: "CROSSHAIR_STATS_SHOW_BUFFS" },
                    {
                        type: "subgroup",
                        title: "Visible Stats",
                        collapsible: true,
                        items: ACTIVE_STAT_ITEMS
                    }
                ]
            },
            {
                title: "Damage Impact",
                enableKey: "ENABLE_DAMAGE_IMPACT",
                customize: "damageImpact",
                description: "The popups that appear when getting a kill or CCing an enemy or healing an ally"
            },
            {
                title: "Stamina",
                customize: "stamina",
                items: [
                    {
                        type: "angle_slider",
                        label: "Rotate",
                        key: "STAMINA_CHARGE_ANGLE",
                        shape: "angle_0_360",
                        description: "Rotate the stamina charge indicator."
                    },
                    {
                        type: "palette",
                        label: "Color",
                        key: "STAMINA_CHARGE_COLOR",
                        description: "Choose a preset border color for stamina charge indicators."
                    }
                ]
            },
            {
                title: "Damage Numbers",
                items: [
                    { type: "slider", label: "Font Size", key: "HUD_INDICATOR_SIZE", shape: "size_10_60" },
                    { type: "slider", label: "Opacity", key: "DAMAGE_NUMBER_OPACITY", shape: "opacity" },
                    { type: "toggle", label: "Big Numbers", key: "ENABLE_CUMULATIVE_DMG" },
                    { type: "toggle", label: "Small Numbers", key: "ENABLE_HIDE_SMALL_NUMBERS", invert: true },
                    { type: "toggle", label: "Trooper Damage", key: "ENABLE_HIDE_TROOPER_DAMAGE", invert: true },
                    {
                        type: "toggle",
                        label: "Clean Indicators",
                        key: "ENABLE_CLEAN_DAMAGE_INDICATORS",
                        description: "Modify damage numbers for a cleaner style and animation to be more out of the way"
                    },
                    {
                        type: "toggle",
                        label: "Damage Fountain",
                        key: "ENABLE_DAMAGE_FOUNTAIN",
                        description: "Fountain-style damage number animation.",
                        children: [
                            {
                                type: "slider",
                                label: "Fountain Size",
                                key: "DAMAGE_FOUNTAIN_SIZE",
                                shape: "scale_0_5_3_0",
                                description: "Scale the Damage Fountain effect. 100% keeps its original size."
                            }
                        ]
                    }
                ]
            },
            {
                title: "Custom Hit Marker",
                enableKey: "ENABLE_CUSTOM_HITMARKER",
                customize: "hitMarker",
                description: "Customize hit and critical markers while preserving native hit timing."
            },
            {
                title: "Ammo",
                customize: "ammo",
                items: [
                    {
                        type: "toggle",
                        label: "Current",
                        key: "ENABLE_HIDE_AMMO_ALL",
                        invert: true,
                        children: [
                            {
                                type: "dropdown",
                                label: "Current Font",
                                key: "AMMO_CURRENT_FONT_STYLE",
                                description: "Use a different font for the current ammo number."
                            }
                        ]
                    },
                    {
                        type: "toggle",
                        label: "Max",
                        key: "ENABLE_HIDE_MAGAZINE",
                        invert: true,
                        children: [
                            {
                                type: "dropdown",
                                label: "Max Font",
                                key: "AMMO_TOTAL_FONT_STYLE",
                                description: "Use a different font for the max ammo number."
                            }
                        ]
                    },
                    {
                        type: "palette",
                        label: "Text Color",
                        key: "AMMO_TEXT_COLOR",
                        searchAliases: ["Color"],
                        description: "Choose a preset text color for the ammo display."
                    },
                    {
                        type: "toggle",
                        label: "Visual",
                        key: "ENABLE_AMMO_STATUS",
                        children: [
                            {
                                type: "dropdown",
                                label: "Visual Style",
                                key: "AMMO_VISUAL_STYLE",
                                description: "Choose the ammo visual's look: the default curved ring or a flat bar."
                            },
                            {
                                type: "palette",
                                label: "Visual Color",
                                key: "AMMO_VISUAL_COLOR",
                                description: "Choose a preset color for the ammo visual, independent from the ammo text color."
                            },
                            {
                                type: "angle_slider",
                                label: "Rotate Magazine",
                                key: "AMMO_CLIP_ANGLE",
                                shape: "angle_0_360",
                                description: "Rotate the ammo magazine visualiser."
                            }
                        ]
                    }
                ]
            },
            {
                title: "Reloading",
                customize: "reload",
                searchAliases: ["Reload Cooldown"],
                items: [
                    {
                        type: "toggle",
                        label: "Reload Cooldown",
                        key: "ENABLE_RELOAD_COOLDOWN",
                        description: "Estimated Active Reload Timer"
                    },
                    { type: "toggle", label: "Icon", key: "ENABLE_HIDE_RELOAD_ICON", invert: true },
                    { type: "toggle", label: "Circle", key: "ENABLE_HIDE_RELOAD_CIRCLE", invert: true }
                ]
            },
            {
                title: "Item Target Reticle",
                customize: "targetShapes",
                items: [
                    { type: "toggle", label: "Highlight Mode", key: "ENABLE_RED_DIAMOND" },
                    { type: "toggle", label: "Improved Hint", key: "ENABLE_IMPROVED_HINT" }
                ]
            }
        ]);
    }

    function renderHudTab(list) {
        const { renderSections } = Q.ui.controls;
        const bottomBarExtraResetKeys = ["activeItems", "abilityPoints"]
            .flatMap(id => Q.ui.customize?.entryKeys?.(id) || []);

        renderSections(list, [
            {
                title: "Top Bar",
                enableKey: "HUD_TOP_BAR_ENABLED",
                customize: "topBar",
                items: [
                    { type: "toggle", label: "Objective Map", key: "ENABLE_OBJ_MAP" },
                    { type: "toggle", label: "Mid Boss Timer", key: "ENABLE_REJUV_HUD" },
                    { type: "toggle", label: "Bridge Buff Timer", key: "ENABLE_BUFF_HUD" },
                    { type: "toggle", label: "Urn Difference", key: "ENABLE_URN_DIFF" },
                    { type: "toggle", label: "Rift Timer", key: "ENABLE_URN_TIMER" },
                    { type: "toggle", label: "Missing Hero Opaque", key: "ENABLE_MISSING_HERO" },
                    { type: "toggle", label: "Nicknames", key: "ENABLE_NICKNAMES" },
                    { type: "toggle", label: "Objective Damage", key: "ENABLE_OBJ_DMG" },
                    { type: "toggle", label: "Ult Cooldowns", key: "ENABLE_ULT_COOLDOWNS" },
                    { type: "toggle", label: "Top Bar Background", key: "DISABLE_PLAYER_NAME_BLUR", invert: true },
                    {
                        type: "toggle",
                        label: "Show Player Ranks",
                        key: "SHOW_RANK",
                        description: "Show rank badges on the top bar and escape menu player list.",
                        children: [
                            {
                                type: "toggle",
                                label: "Top Bar",
                                key: "SHOW_RANK_TOPBAR",
                                description: "Show rank badges on top bar player panels (requires Show Player Ranks)."
                            },
                            {
                                type: "toggle",
                                label: "Team Average Rank",
                                key: "SHOW_RANK_TEAM_AVERAGE",
                                customize: "teamAverageRank",
                                description: "Show each team's average rank on the scoreboard (requires Show Player Ranks)."
                            }
                        ]
                    },
                    {
                        type: "multitoggle",
                        label: "Enemy HP Warning",
                        key: "ENABLE_TOPBAR_ENEMY_HP_WARNING",
                        options: TOPBAR_ENEMY_HP_WARNING_THRESHOLD_OPTIONS,
                        description: "Enemy HP Warning"
                    },
                    {
                        type: "multitoggle",
                        label: "Ally HP Warning",
                        key: "ENABLE_TOPBAR_ALLY_HP_WARNING",
                        options: TOPBAR_ALLY_HP_WARNING_THRESHOLD_OPTIONS,
                        description: "Ally HP Warning"
                    }
                ]
            },
            {
                title: "Abilities",
                enableKey: "HUD_BOTTOM_BAR_ENABLED",
                customize: "bottomBar",
                resetKeys: bottomBarExtraResetKeys,
                items: [
                    { type: "toggle", label: "Failed Hint", key: "ENABLE_HIDE_FAILED_HINT", invert: true, description: "Low Stamina Popup" },
                    { type: "toggle", label: "Ability Suggestion", key: "ENABLE_HIDE_ABILITY_SUGGESTION", invert: true, description: "On Ability Upgrade" },
                    { type: "toggle", label: "Cosmetic Ability", key: "ENABLE_HIDE_COSMETIC_ABILITY", invert: true, description: "Snowball or Poster" },
                    { type: "toggle", label: "Minimalist Abilities", key: "ENABLE_SIMPLIFY_ABILITY_ICONS" },
                    {
                        type: "toggle",
                        label: "Better Silenced/Cursed Abilities",
                        key: "ENABLE_BETTER_DISABLED_ABILITIES",
                        description: "Mark disabled abilities and active items with a red cross."
                    },
                    {
                        type: "toggle",
                        label: "Clean Stacks",
                        key: "ENABLE_CLEAN_STACKS",
                        description: "Move ability stacks to bottom-center of ability icon"
                    },
                    { type: "toggle", label: "Legacy Durations", key: "ENABLE_LEGACY_COOLDOWNS" },
                    {
                        type: "palette",
                        label: "Color",
                        key: "BOTTOM_BAR_WASH_COLOR",
                        description: "Choose a preset color wash for the bottom ability bar."
                    }
                ]
            },
            {
                title: "Items",
                enableKey: "HUD_ITEMS_ENABLED",
                customize: "items",
                items: [
                    { type: "toggle", label: "Minimalist Item Bar", key: "ENABLE_SIMPLIFY_ITEMS" },
                    {
                        type: "palette",
                        label: "Color",
                        key: "ITEMS_WASH_COLOR",
                        description: "Choose a preset color wash for the item bar."
                    }
                ]
            },
            {
                title: "Souls",
                enableKey: "HUD_SOULS_ENABLED",
                customize: "souls",
                items: [
                    {
                        type: "toggle",
                        label: "Unsecured Timer",
                        key: "ENABLE_UNSECURED_SOUL_TIMER",
                        customize: "unsecuredTimer",
                        description: "Realtime Drain Countdown"
                    },
                    {
                        type: "toggle",
                        label: "Unsecured Plus",
                        key: "ENABLE_BETTER_UNSECURED",
                        customize: "unsecuredSouls",
                        description: "Customizable Unsecured Souls",
                        children: [
                            { type: "toggle", label: "Icon", key: "ENABLE_BETTER_UNSECURED_SHOW_ICON" },
                            { type: "toggle", label: "Text", key: "ENABLE_BETTER_UNSECURED_SHOW_TEXT" }
                        ]
                    }
                ]
            },
            {
                title: "Chat",
                enableKey: "ENABLE_CHAT",
                customize: "chat",
                items: [
                    { type: "toggle", label: "Images in Chat", key: "ENABLE_IMAGES_IN_CHAT" }
                ]
            },
            {
                title: "Damage Report",
                enableKey: "DISABLE_DAMAGE_REPORT",
                invert: true,
                customize: "damageReport"
            }
        ]);
    }

    function renderShopTab(list) {
        const { renderSections, createSubGroupHeader } = Q.ui.controls;

        renderSections(list, [
            {
                title: "Quick Buy",
                enableKey: "DISABLE_QUICK_BUY",
                invert: true,
                customize: "quickbuy",
                description: "The item buying auto queue system in the shop menu.",
                items: [
                    {
                        type: "toggle",
                        label: "Enhanced",
                        key: "ENABLE_ENHANCED_QUICKBUY",
                        description: "Replaces quickbuy with the Enhanced Quickbuy standalone layout and queue summaries.",
                        children: [
                            {
                                type: "slider",
                                label: "Enhanced Count",
                                key: "ENHANCED_QUICKBUY_COUNT",
                                shape: "count_1_5",
                                description: "Controls how many enhanced quickbuy preview items are shown."
                            }
                        ]
                    },
                    { type: "toggle", label: "Click to Notify", key: "ENABLE_QUICKBUY_CLICK_TO_NOTIFY" },
                    {
                        type: "customize",
                        label: "In-Shop Layout",
                        elementId: "shopQuickbuy",
                        searchAliases: ["Quick Buy in Shop"],
                        description: "Customize the position and scale of Quick Buy inside the shop."
                    }
                ]
            },
            {
                title: "Recent Purchases",
                enableKey: "ENABLE_SHOP_RECENT_PURCHASES",
                customize: "recentPurchases",
                description: "See the recent purchases made in the game."
            },
            {
                title: "Item Buy Notifications",
                enableKey: "ENABLE_SHOP_ITEM_NOTIFICATIONS",
                customize: "purchaseNotifications",
                description: "Shows item buy notifications from recent purchases.",
                items: [
                    {
                        type: "multitoggle",
                        label: "Reposition",
                        options: RECENT_PURCHASE_REPOSITION_OPTIONS,
                        description: "Move notifications around Rejuvenator and Scoreboard UI."
                    },
                    {
                        type: "toggle",
                        label: "Per-Hero Popups",
                        key: "ENABLE_HERO_PURCHASE_POPUPS",
                        description: "Show purchase notifications under each hero's portrait instead of in the center."
                    },
                    { type: "slider", label: "Max Notifications", key: "RECENT_PURCHASES_QUICK_MAX", shape: "count_1_5" },
                    {
                        type: "slider",
                        label: "Duration",
                        key: "RECENT_PURCHASES_QUICK_DISPLAY_SEC",
                        shape: "sec_3_15",
                        description: "Seconds each notification stays visible."
                    }
                ]
            },
            {
                title: "Shop Display",
                customize: "shop",
                items: [
                    { type: "toggle", label: "Hero", key: "ENABLE_HERO_SCENE_PANEL" },
                    { type: "toggle", label: "Minimalist", key: "ENABLE_SIMPLIFY_SHOP" },
                    { type: "toggle", label: "Blur", key: "DISABLE_SHOP_BLUE", invert: true }
                ]
            },
            {
                title: "Shop Stats",
                enableKey: "ENABLE_SHOP_STATS",
                customize: "shopStats",
                searchAliases: ["Stats"],
                description: "Shows all of your player stats within the shop menu.",
                items: [
                    {
                        type: "toggle",
                        label: "Minimalist",
                        key: "ENABLE_SIMPLIFY_SHOP_STATS",
                        description: "Only simplifies the shop stats display."
                    }
                ]
            },
            {
                title: "Better Builds",
                enableKey: "ENABLE_BETTER_BUILDS",
                description: "Adds a High Elo tab and author badges to the build browser using a third-party live feed."
            },
            {
                title: "Remember Active Item Slots",
                enableKey: "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS",
                description: "Moves each active item you buy to the slot you choose for it below, in every match.",
                resetKeys: ["ACTIVE_ITEM_SLOTS"],
                items: [
                    {
                        type: "toggle",
                        label: "Replace on Conflict",
                        key: "ACTIVE_ITEM_SLOTS_REPLACE",
                        description: "When two items are set to the same slot, the newest purchase takes it. Off: the item already there keeps it."
                    },
                    {
                        type: "custom",
                        render: (slotsParent) => {
                            Q.ui.activeItemSlots?.renderList(slotsParent, createSubGroupHeader);
                        }
                    }
                ]
            }
        ]);
    }

    function renderHealthbarTab(list) {
        const { renderSections } = Q.ui.controls;

        renderSections(list, [
            {
                title: "Player",
                customize: "healthbar",
                items: [
                    { type: "toggle", label: "Combat Indicator", key: "ENABLE_COMBAT_INDICATOR" },
                    {
                        type: "multitoggle",
                        label: "Color Warning",
                        key: "ENABLE_COLORED_HEALTHBAR",
                        options: COLOR_WARNING_THRESHOLD_OPTIONS,
                        description: "HP Warning"
                    },
                    {
                        type: "dropdown",
                        label: "Type",
                        key: "HEALTHBAR_TYPE",
                        options: HEALTHBAR_TYPE_DROPDOWN_OPTIONS,
                        childWhen: cfg => Number(cfg.HEALTHBAR_TYPE) === 5,
                        children: [
                            { type: "toggle", label: "Health Numbers", key: "ENABLE_MINECRAFT_HEALTH_NUMBERS" }
                        ]
                    },
                    {
                        type: "palette",
                        label: "Accent Color",
                        key: "PLAYER_HEALTHBAR_ACCENT_COLOR",
                        description: "Choose a preset accent color for the player healthbar frame."
                    }
                ]
            }
        ]);
    }

    function renderOverlayTab(list) {
        const { renderSections } = Q.ui.controls;
        const sections = [
            {
                title: "Show Build ID",
                enableKey: "ENABLE_SHOW_BUILD_ID",
                description: "Shows your build information always for content creators",
                items: [
                    { type: "toggle", label: "Show Title", key: "ENABLE_SHOW_BUILD_ID_TITLE" }
                ]
            },
            {
                title: "Keyboard",
                enableKey: "ENABLE_KEYBOARD_OVERLAY",
                customize: "keyboard",
                description: "Realtime Key Inputs",
                items: [
                    {
                        type: "dropdown",
                        label: "Theme",
                        key: "KEYBOARD_OVERLAY_THEME",
                        searchAliases: ["Keyboard Theme"],
                        description: "Choose the keyboard overlay appearance."
                    },
                    {
                        type: "dropdown",
                        label: "Layout",
                        key: "KEYBOARD_OVERLAY_LAYOUT",
                        searchAliases: ["Keyboard Layout"],
                        description: "Choose the keyboard overlay layout."
                    },
                    { type: "toggle", label: "Full Keys", key: "ENABLE_FULL_KEYBOARD_LAYOUT" },
                    {
                        type: "palette",
                        label: "Color",
                        key: "KEYBOARD_OVERLAY_WASH_COLOR",
                        description: "Choose a preset color wash for the keyboard overlay."
                    }
                ]
            },
            {
                title: "Zipline Boost",
                enableKey: "ENABLE_ZIP_BOOST",
                customize: "zipBoost",
                description: "Always Visible Boost"
            },
            {
                title: "Speed",
                enableKey: "ENABLE_COMPASS_SPEED",
                customize: "speed",
                description: "Show standalone movement speed."
            },
            {
                title: "Compass",
                enableKey: "ENABLE_COMPASS",
                customize: "compass",
                description: "See your view angle.",
                items: [
                    {
                        type: "toggle",
                        label: "Minimalist",
                        key: "ENABLE_SIMPLIFY_COMPASS",
                        description: "Simplifies the Compass overlay to its bare elements."
                    }
                ]
            }
        ];

        if (Q.ui.arcadeTab?.getArcadeSection) {
            sections.push(Q.ui.arcadeTab.getArcadeSection());
        }
        renderSections(list, sections);
    }

    function renderOptimizationTab(list) {
        const { renderSections } = Q.ui.controls;

        renderSections(list, [
            {
                title: "HUD Refresh Rate Cap",
                enableKey: "ENABLE_HUD_RATE_LIMIT",
                description: "Repaints fixed HUD blocks at 15, 30 or 60 Hz instead of every frame to reduce Panorama CPU load.",
                items: [
                    {
                        type: "dropdown",
                        label: "Top Bar Rate",
                        key: "HUD_RATE_TOP_BAR",
                        description: "Refresh rate for the top bar in combat."
                    },
                    {
                        type: "dropdown",
                        label: "Lower HUD Rate",
                        key: "HUD_RATE_LOWER_HUD",
                        description: "Refresh rate for souls, items, abilities and feed."
                    },
                    {
                        type: "dropdown",
                        label: "Minimap Rate",
                        key: "HUD_RATE_MINIMAP",
                        description: "Refresh rate for the minimap block (60 Hz recommended)."
                    }
                ]
            }
        ]);
    }

    function renderMinimapTab(list) {
        const { renderSections } = Q.ui.controls;

        renderSections(list, [
            {
                title: "Minimap",
                customize: "minimap",
                searchAliases: ["Base", "Base Minimap"],
                items: [
                    {
                        type: "toggle",
                        label: "Minimalist",
                        key: "MINIMAL_MINIMAP",
                        description: "Cleans up visuals of the minimap significantly to reduce clutter."
                    },
                    {
                        type: "toggle",
                        label: "Flip",
                        key: "MINIMAP_FLIP",
                        description: "Rotates the static minimap 180 degrees."
                    },
                    { type: "toggle", label: "Spinny Mode", key: "MINIMAP_ROTATE_WITH_PLAYER" },
                    {
                        type: "toggle",
                        label: "Fixed Icon Size",
                        key: "MINIMAP_FIXED_ICON_SIZE",
                        description: "Resizes the minimap using width and height instead of scaling the whole HUD. Applies to Base, Alt and Tab views."
                    },
                    {
                        type: "palette",
                        label: "Map Tint",
                        key: "MINIMAP_ICON_COLOR",
                        searchAliases: ["Icons"],
                        description: "Tints the native minimap canvas, including lane colors."
                    },
                    {
                        type: "toggle",
                        label: "Location Text",
                        key: "ENABLE_MINIMAP_LOCATION",
                        customize: "minimapLocation",
                        searchAliases: ["Minimap Location Text"],
                        description: "Show the map location label on the minimap.",
                        children: [
                            {
                                type: "angle_slider",
                                label: "Rotation",
                                key: "MINIMAP_LOCATION_ANGLE",
                                shape: "angle_n180_180"
                            }
                        ]
                    }
                ]
            },
            {
                title: "Overlays",
                searchAliases: ["Addons"],
                items: [
                    {
                        type: "toggle",
                        label: "Elevation Markers",
                        key: "ENABLE_MINIMAP_ELEVATION_MARKERS",
                        description: "Shows relative elevation difference between you and players."
                    },
                    {
                        type: "toggle",
                        label: "Hero Health",
                        key: "ENABLE_MINIMAP_HERO_HEALTH",
                        searchAliases: ["Minimap Hero Health"],
                        description: "Shows each hero's health on their minimap icon.",
                        children: [
                            {
                                type: "dropdown",
                                label: "Style",
                                key: "MINIMAP_HERO_HEALTH_STYLE",
                                searchAliases: ["Hero Health Style"],
                                description: "Choose a plain bar, or a ring or bar that turns from green to yellow to red as health drops."
                            }
                        ]
                    },
                    {
                        type: "toggle",
                        label: "Bridge Buff Timer",
                        key: "ENABLE_MINIMAP_BUFF_TIMER",
                        customize: "buffTimer",
                        children: [
                            {
                                type: "toggle",
                                label: "On Bridge",
                                key: "ENABLE_MINIMAP_BUFF_TIMER_ON_BRIDGE"
                            }
                        ]
                    },
                    {
                        type: "toggle",
                        label: "Mid Boss Timer",
                        key: "ENABLE_MINIMAP_REJUV_TIMER",
                        customize: "midBossTimer",
                        children: [
                            {
                                type: "toggle",
                                label: "On Mid Boss",
                                key: "ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS",
                                description: "Moves the Mid Boss timer onto the bridge area of the minimap."
                            }
                        ]
                    }
                ]
            },
            {
                title: "Map References",
                customize: "mapLoot",
                items: [
                    {
                        type: "toggle",
                        label: "Crates",
                        key: "ENABLE_MINIMAP_CRATE_OVERLAY",
                        searchAliases: ["Show Crates"],
                        description: "Static Midtown locations; markers do not track remaining loot."
                    },
                    {
                        type: "toggle",
                        label: "Tough Crates",
                        key: "ENABLE_MINIMAP_TOUGH_CRATES",
                        description: "Static Midtown locations; markers do not track remaining loot."
                    },
                    {
                        type: "toggle",
                        label: "Healing Snacks",
                        key: "ENABLE_MINIMAP_HEALING_SNACKS",
                        description: "Static Midtown locations; markers do not track remaining loot."
                    },
                    {
                        type: "toggle",
                        label: "Statues",
                        key: "ENABLE_MINIMAP_STATUES",
                        description: "Static Midtown locations; markers do not track remaining loot."
                    },
                    {
                        type: "toggle",
                        label: "Rem Tunnels",
                        key: "ENABLE_MINIMAP_REM_TUNNELS",
                        description: "Show an overlay of the underground tunnels."
                    }
                ]
            },
            {
                title: "Alt Zoom",
                enableKey: "ENABLE_ALT_ZOOM",
                customize: "minimapAlt",
                description: "Ability Menu Open",
                items: [
                    { type: "toggle", label: "Draw Over UI", key: "ALT_ZOOM_DRAW_OVER_UI" },
                    {
                        type: "toggle",
                        label: "Rem Tunnels",
                        key: "ENABLE_ALT_ZOOM_REM_TUNNELS",
                        description: "Show the underground tunnel overlay while Alt Zoom is active."
                    }
                ]
            },
            {
                title: "Tab Zoom",
                enableKey: "ENABLE_TAB_ZOOM",
                customize: "minimapTab",
                description: "Scoreboard Open",
                items: [
                    { type: "toggle", label: "Draw Over UI", key: "TAB_ZOOM_DRAW_OVER_UI" },
                    {
                        type: "toggle",
                        label: "Rem Tunnels",
                        key: "ENABLE_TAB_ZOOM_REM_TUNNELS",
                        description: "Show the underground tunnel overlay while Tab Zoom is active."
                    }
                ]
            }
        ]);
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
