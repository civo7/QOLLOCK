# HUD feature owners

Follow a manifest to its settings and callbacks. Confirm includes in [hud.xml](../../panorama/layout/hud.xml) and activation conditions in code. For shared behavior see [lifecycle](../../ARCHITECTURE.md), [healthbars](ql_healthbar.md), [shop](ql_heroshop.md), [item cooldowns](ql_item_mirror.md), [map and objectives](ql_minimap_runtime.md) and [profiles](ql_profile_rank.md).

| Manifest | Responsibility and limits |
| --- | --- |
| [ql_ability_icons](../../panorama/scripts/manifests/ql_ability_icons/manifest.js) | Ability simplification, cosmetic borders, suggestions and stack classes. |
| [ql_active_item_slots](../../panorama/scripts/manifests/ql_active_item_slots/manifest.js) | Moves owned active items to configured slots (`ACTIVE_ITEM_SLOTS`, `ACTIVE_ITEM_SLOTS_REPLACE`) via `swapactiveability`. Caches `abilitiesContainer` and slot panels until invalidation; skips attribute reads on empty slots and pauses swaps while dead/paused. |
| [ql_ammo](../../panorama/scripts/manifests/ql_ammo/manifest.js) | Separate digit and magazine geometry. Flat Bar follows digit labels. Preserve native ring transforms. Customized values can activate independently. |
| [ql_better_builds](../../panorama/scripts/manifests/ql_better_builds/manifest.js) | Add the High Elo tab, native author badges and curated builds to the build browser. |
| [ql_better_unsecured_hud](../../panorama/scripts/manifests/ql_better_unsecured_hud/manifest.js) | Mirror amount and caption from the same current hudGoldContainer > .hudDeathGoldContainer. Samples stay private. |
| [ql_bottom_bar](../../panorama/scripts/manifests/ql_bottom_bar/manifest.js) | Abilities bar layout/tint and independent active-item slot geometry. Ability Points retain native colors. |
| [ql_cast_failed_hint](../../panorama/scripts/manifests/ql_cast_failed_hint/manifest.js) | Hide the native cast-failed hint via `ENABLE_HIDE_FAILED_HINT`. |
| [ql_chat_geometry](../../panorama/scripts/manifests/ql_chat_geometry/manifest.js) | Native chat visibility/offset/scale with independent lifecycle. |
| [ql_chat_images](../../panorama/scripts/manifests/ql_chat_images/manifest.js) | Preview direct Postimages links in native chat bubbles. |
| [ql_color_warnings](../../panorama/scripts/manifests/ql_color_warnings/manifest.js) | Sole native self/ally/enemy health color owner. Instance-local pulse and threshold policy. Budhud observes the self color. |
| [ql_combat_indicator](../../panorama/scripts/manifests/ql_combat_indicator/manifest.js) | Native healthbar/root indicator classes with private recovery history and source retirement. |
| [ql_compass](../../panorama/scripts/manifests/ql_compass/manifest.js) | Compass tape, speed display, minimap rotation/flip and player-heading discovery. |
| [ql_crosshair_stats](../../panorama/scripts/manifests/ql_crosshair_stats/manifest.js) | Create on first visible modifier or sample. Preserve retired Damage Amp and Bullet Evasion code slots. |
| [ql_damage_impact](../../panorama/scripts/manifests/ql_damage_impact/manifest.js) | Native directional damage indicator styling. |
| [ql_damage_numbers](../../panorama/scripts/manifests/ql_damage_numbers/manifest.js) | Filter pooled HudEventIndicatorsPanel labels via root classes. Scope Fountain to the inner canvas in hud_event_indicator.xml. Preserve native cumulative/batched fonts and release neutral overrides. |
| [ql_damage_report](../../panorama/scripts/manifests/ql_damage_report/manifest.js) | Damage-report visibility/offsets. No DAMAGE_REPORT_SCALE schema field. |
| [ql_disabled_abilities](../../panorama/scripts/manifests/ql_disabled_abilities/manifest.js) | Native active_toggle classes drive crosses on signature abilities and active items. Preserve borders and masks. |
| [ql_healthbar](../../panorama/scripts/manifests/ql_healthbar/manifest.js) | Numeric healthbar-type dispatcher plus shared/variant modules. Check HEALTHBAR_TYPE and variant-specific fields. |
| [ql_heroshop](../../panorama/scripts/manifests/ql_heroshop/manifest.js) | Shop layout, simplification and quickbuy behavior. Quickbuy has a special-context companion. |
| [ql_hit_kill_sounds](../../panorama/scripts/manifests/ql_hit_kill_sounds/manifest.js) | Optional hitsound and killsound playback (`ENABLE_HITSOUND`, `ENABLE_KILLSOUND`) reading cached `QOL.core.hitState` chains and `damageImpactInfo` popups without steady `GetParent()` walks. |
| [ql_hit_marker](../../panorama/scripts/manifests/ql_hit_marker/manifest.js) | Separate critical and normal markers inside the gun host with optional sway (`ENABLE_CUSTOM_HITMARKER_SWAY`). Runs at 0 Hz with sway off; when sway is on, watches cached `QOL.core.hitState` at 20 Hz and ramps to 60 Hz only during active motion. |
| [ql_item_mirror](../../panorama/scripts/manifests/ql_item_mirror/manifest.js) | Advanced item cooldown matching/mirroring. Basic styling belongs to `ql_passive_cooldown`. |
| [ql_items](../../panorama/scripts/manifests/ql_items/manifest.js) | Native inventory layout, opacity and wash color. Late/replaced icons need reapplication. |
| [ql_keyboard](../../panorama/scripts/manifests/ql_keyboard/manifest.js) | Overlay on the gameplay HUD. Keep native CitadelBinding glyphs and press state, primary vs secondary bindings and scaled geometry. Retry missing bindings through Scheduler. Keep typography scoped in binding and glyph CSS. |
| [ql_lane_with_party](../../panorama/scripts/manifests/ql_lane_with_party/manifest.js) | Automatic party lane preference selection inside the native HUD PopupManager. Missing popups never trigger gameplay-tree discovery. Key is ENABLE_LANE_WITH_PARTY. |
| [ql_legacy_audio_passive](../../panorama/scripts/manifests/ql_legacy_audio_passive/manifest.js) | Use subscribeGameSecond. BRIDGE_BUFF_START shifts repeating bridge reminders only. Keep the 11 DL4D cues and minimap schedule independent. Check clock deduplication, hideout, Street Brawl, caption expiry and soundevents/world_ambient_emitters.vsndevts. |
| [ql_minimap_hero_health](../../panorama/scripts/manifests/ql_minimap_hero_health/manifest.js) | Per-hero minimap health bar, colored bar or ring (`ENABLE_MINIMAP_HERO_HEALTH`, `MINIMAP_HERO_HEALTH_STYLE`) paired by `PingableEntity` via shared `getTopBarRosters` and `getMinimapPanels` caches without steady `GetParent()` walks. |
| [ql_minimap_location](../../panorama/scripts/manifests/ql_minimap_location/manifest.js) | Independent offsets, scale and visibility for the native minimap district/building label. Native content and rotation remain unchanged. |
| [ql_minimap_loot](../../panorama/scripts/manifests/ql_minimap_loot/manifest.js) | Static Midtown loot and localized district labels from the supplied MapHunter table. No live loot tracking. |
| [ql_minimap_runtime](../../panorama/scripts/manifests/ql_minimap_runtime/manifest.js) | Base/Alt/Tab geometry, opacity, crates, tunnels and minimap presentation. |
| [ql_minimap_timers](../../panorama/scripts/manifests/ql_minimap_timers/manifest.js) | Minimap objective overlays. Consume `State.rejuvState` instead of running another phase engine. |
| [ql_nicknames](../../panorama/scripts/manifests/ql_nicknames/manifest.js) | Mount a bound nickname per current player and release it on disable. |
| [ql_on_death_arcade](../../panorama/scripts/manifests/ql_on_death_arcade/manifest.js) | Read the right-column respawn timer in HUD. Launch games in settings. |
| [ql_passive_cooldown](../../panorama/scripts/manifests/ql_passive_cooldown/manifest.js) | Passive cooldown mode classes and Basic native-panel layout. |
| [ql_perf](../../panorama/scripts/manifests/ql_perf/manifest.js) | Scheduler owns State.perfStats. `model.js` ranks rolling totals. Console ranks averages. `overlay.js` waits for a real HUD. Hiding it preserves console sampling. Counts cover synchronous callbacks only. |
| [ql_presentation_scale](../../panorama/scripts/manifests/ql_presentation_scale/manifest.js) | Additional scale, opacity and offsets. Keep stats visibility outside opacity, include both ammo siblings and isolate compact Quick Buy from the shop. |
| [ql_recent_purchases](../../panorama/scripts/manifests/ql_recent_purchases/manifest.js) | Shop filters, floating purchase feed and top-bar purchase popups. |
| [ql_rejuv_hud](../../panorama/scripts/manifests/ql_rejuv_hud/manifest.js) | Rejuvenator/bridge-buff state and HUD. Publishes `State.rejuvState` consumed by minimap timers. |
| [ql_reload_cooldown](../../panorama/scripts/manifests/ql_reload_cooldown/manifest.js) | Estimate either radial direction under crosshair > gun > gun_data. Reset history on replacement. Keep icon and circle hiding independent. |
| [ql_show_build_id](../../panorama/scripts/manifests/ql_show_build_id/manifest.js) | Read current native shop build metadata through a private created-tree owner. |
| [ql_showrank](../../panorama/scripts/manifests/ql_showrank/manifest.js) | Native match rank badges (`match_ranks.js`, dynamic `CitadelRankedBadgeMini` on TopBar, team averages, scoreboard and profile card) with fallback scoreboard probes and remote rank images. |
| [ql_sigflash](../../panorama/scripts/manifests/ql_sigflash/manifest.js) | Flash on pressing an unavailable signature ability. Shares `ENABLE_PASSIVE_COOLDOWN` and has no public Sigflash toggle. |
| [ql_souls](../../panorama/scripts/manifests/ql_souls/manifest.js) | Native gold/AP container geometry and visibility, not a second economy model. |
| [ql_stamina](../../panorama/scripts/manifests/ql_stamina/manifest.js) | Stamina charge rotation/wash. Distinguish stamina ring from colliding ability IDs. |
| [ql_statlocker](../../panorama/scripts/manifests/ql_statlocker/manifest.js) | Statlocker profile link buttons and account-ID resolution. |
| [ql_stats_position](../../panorama/scripts/manifests/ql_stats_position/manifest.js) | Native stats placement and separate normal/scoreboard visibility. |
| [ql_target_shapes](../../panorama/scripts/manifests/ql_target_shapes/manifest.js) | Separate overrides for shapes and both hints under gameplay_hud_alive > crosshair > unit_target_container. Release each at default. |
| [ql_topbar](../../panorama/scripts/manifests/ql_topbar/manifest.js) | Top-bar geometry/visibility and shared warning/objective settings. |
| [ql_ui_controls](../../panorama/scripts/manifests/ql_ui_controls/manifest.js) | Global layout/support classes and UI settings metadata. See [controls](../ui/controls.md) for row factories. |
| [ql_ult_cooldowns](../../panorama/scripts/manifests/ql_ult_cooldowns/manifest.js) | Mirror top-bar ultimate cooldown text. Keep source and visible labels distinct. |
| [ql_unsecured_souls_timer](../../panorama/scripts/manifests/ql_unsecured_souls_timer/manifest.js) | Estimate conversion from compact amounts, minute boundaries and current net worth. Missing opponent cards allow a zero bonus only if team totals exclude a deficit, otherwise use the full range. Hide at zero, show -- without data, collapse a one-second spread to its upper bound. Approximation marks narrowed bonus ranges. |
| [ql_urn_timer](../../panorama/scripts/manifests/ql_urn_timer/manifest.js) | Urn/rift state and spawn-window display derived from game clock/minimap signals. The overlay stays in the current HudCore/TopBar and its direct TeamNetworth child. Preserve state and source identity. |
| [ql_urn_tracker](../../panorama/scripts/manifests/ql_urn_tracker/manifest.js) | Urn/networth difference, native total selection and private readout lifetime. Separate from the rift timer and topbar geometry. |
| [ql_zipboost](../../panorama/scripts/manifests/ql_zipboost/manifest.js) | Reuse the hint and effect containers. Read directional hint buckets under crosshair/button_hints_container and the boost under StatusEffects/StatusEffectContainer each update. A stable outer count can hide a new buff. |

## Across contexts

**Arcade.** An unreadable or replaced timer is unknown. A hidden timer, readable
nonpositive value, hideout or empty pool ends the request. Publish game and
token via `ql_bridge.js` before active. Retry the same token on failure and
keep tokens unique across registry generations. Only release `ShowEscapeMenu`
on panels marked `onDeathArcadeEscapeOwned`. Respect manual opening and dismissal.

**[Update checker](../../panorama/scripts/ql_update_checker.js).** Settings owns
one automatic image probe per script context. `ql_ui_controls` supplies metadata.
Keep the probe visible enough to load and remove it after the attempt. Timeout,
load failure and invalid dimensions leave the version unknown. Check the
[release procedure](../RELEASING.md) before touching the marker.
