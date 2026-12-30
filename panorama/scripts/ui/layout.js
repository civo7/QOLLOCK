// Modeled after thirdeye/panorama/scripts/ui/layout.js.
(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : null);

    if (!Q?.ui) {
        $.Msg("[QOLLock] ui/layout: QOL.ui missing — aborting");
        return;
    }

    Q.ui.layout = [
        { heading: "General" },
        {
            id: "Support",
            name: "Support",
            icon: "s2r://panorama/images/icons/icon_thumbsup.vsvg",
            custom: true
        },
        {
            id: "Config",
            name: "Settings",
            icon: "s2r://panorama/images/icons/icon_gear.vsvg",
            sections: [
                {
                    title: "Display & Screen",
                    features: ["ql_ui_controls"]
                },
                {
                    title: "Matchmaking & Game",
                    features: ["ql_lane_with_party"]
                }
            ]
        },
        { id: "Customize", name: "Customize", icon: "s2r://panorama/images/qollock/customize_nav_icon.vsvg", custom: true },
        {
            id: "Presets",
            name: "Presets",
            icon: "s2r://panorama/images/icons/icon_player.vsvg",
            custom: true
        },
        {
            id: "Console",
            name: "Console",
            icon: "s2r://panorama/images/icons/icon_feedback.vsvg",
            custom: true
        },
        {
            id: "Optimization",
            name: "Optimize",
            icon: "s2r://panorama/images/icons/icon_speed_graph.vsvg",
            sections: [
                {
                    title: "HUD Optimization",
                    features: ["ql_optimization"]
                }
            ]
        },

        { heading: "Gameplay" },
        {
            id: "Crosshair",
            name: "Crosshair",
            icon: "s2r://panorama/images/icons/properties/range_aoe.vsvg",
            sections: [
                {
                    title: "Item Cooldowns",
                    animatedToggle: true,
                    enableKey: "ENABLE_PASSIVE_COOLDOWN",
                    description: "Tracked cooldowns near crosshair",
                    features: ["ql_passive_cooldown", { id: "ql_item_mirror", hideToggle: true }]
                },
                {
                    title: "Stamina",
                    features: ["ql_stamina"]
                },
                {
                    title: "Active Stats",
                    animatedToggle: true,
                    enableKey: "ENABLE_CROSSHAIR_STATS",
                    description: "Crosshair active stats overlay",
                    features: ["ql_crosshair_stats"]
                },
                {
                    title: "Target Shapes",
                    animatedToggle: true,
                    enableKey: "ENABLE_TARGET_SHAPES",
                    features: ["ql_target_shapes"]
                },
                {
                    title: "Ammo Status",
                    animatedToggle: true,
                    enableKey: "ENABLE_AMMO_STATUS",
                    description: "Visual indicator of your current ammo",
                    features: ["ql_ammo"]
                },
                {
                    title: "Reload Cooldown",
                    animatedToggle: true,
                    enableKey: "ENABLE_RELOAD_COOLDOWN",
                    features: ["ql_reload_cooldown"]
                },
                {
                    title: "Damage Visuals",
                    features: ["ql_damage_numbers", "ql_damage_impact"]
                }
            ]
        },
        {
            id: "Healthbar",
            name: "Healthbar",
            icon: "s2r://panorama/images/icons/properties/health.vsvg",
            sections: [
                {
                    title: "Player",
                    features: [
                        "ql_combat_indicator",
                        "ql_color_warnings",
                        "ql_healthbar"
                    ]
                }
            ]
        },
        {
            id: "HUD",
            name: "HUD",
            icon: "s2r://panorama/images/icons/properties/spirit.vsvg",
            sections: [
                {
                    title: "Top Bar",
                    animatedToggle: true,
                    enableKey: "HUD_TOP_BAR_ENABLED",
                    features: ["ql_topbar", "ql_urn_timer", "ql_rejuv_hud", "ql_nicknames", "ql_showrank", "ql_ult_cooldowns"]
                },
                {
                    title: "Abilities",
                    animatedToggle: true,
                    enableKey: "HUD_BOTTOM_BAR_ENABLED",
                    features: ["ql_bottom_bar", "ql_cast_failed_hint", "ql_ability_icons"]
                },
                {
                    title: "Items",
                    animatedToggle: true,
                    enableKey: "HUD_ITEMS_ENABLED",
                    features: ["ql_items"]
                },
                {
                    title: "Souls",
                    animatedToggle: true,
                    enableKey: "HUD_SOULS_ENABLED",
                    features: ["ql_souls", "ql_unsecured_souls_timer", "ql_better_unsecured_hud"]
                },
                {
                    title: "Chat & Panels",
                    features: ["ql_chat_geometry", "ql_chat_images", "ql_damage_report", "ql_stats_position"]
                }
            ]
        },
        {
            id: "Overlay",
            name: "Overlay",
            icon: "s2r://panorama/images/icons/icon_graph.vsvg",
            sections: [
                {
                    title: "Stream & Info",
                    features: ["ql_show_build_id", "ql_keyboard"]
                },
                {
                    title: "Navigation & Speed",
                    features: ["ql_zipboost", "ql_compass"]
                },
                {
                    title: "Games",
                    features: ["ql_on_death_arcade"]
                }
            ]
        },
        {
            id: "Minimap",
            name: "Minimap",
            icon: "s2r://panorama/images/icons/icon_report.vsvg",
            sections: [
                {
                    title: "Minimap",
                    features: ["ql_minimap_runtime", "ql_minimap_location"]
                },
                {
                    title: "Overlays",
                    features: ["ql_minimap_hero_health", "ql_minimap_timers"]
                },
                {
                    title: "Map References",
                    features: ["ql_minimap_loot"]
                }
            ]
        },
        {
            id: "Shop",
            name: "Shop",
            icon: "s2r://panorama/images/icons/icon_cart.vsvg",
            sections: [
                {
                    title: "Quick Buy",
                    features: ["ql_heroshop"]
                },
                {
                    title: "Recent Purchases",
                    features: ["ql_recent_purchases"]
                },
                {
                    title: "Better Builds",
                    features: ["ql_better_builds"]
                },
                {
                    title: "Remember Active Item Slots",
                    features: ["ql_active_item_slots"]
                }
            ]
        },
        {
            id: "Audio",
            name: "Audio",
            icon: "s2r://panorama/images/qollock/audio_nav_icon.vsvg",
            custom: true
        }
    ];

    /**
     * Finds the layout descriptor for a given tab identifier.
     * @param {string} tabId
     * @returns {object|null}
     */
    Q.ui.getTabLayout = (tabId) => {
        if (!Array.isArray(Q.ui.layout)) return null;
        for (let i = 0; i < Q.ui.layout.length; i++) {
            const entry = Q.ui.layout[i];
            if (entry && entry.id === tabId) return entry;
        }
        return null;
    };
})();
