# QOLLOCK architecture

Each layout loads its own globals, caches and subscriptions. Follow XML imports
in order. Resolve `.vjs_c` to `.js` under [scripts](panorama/scripts/).
A namespace alone provides no implementation. The menu has no HUD registry.

| Layout | Start here | Boundary |
| --- | --- | --- |
| [HUD](panorama/layout/hud.xml) | `core/ql_app.js` boots last, after [manifests](panorama/scripts/manifests/) register | Live gameplay, feature lifecycle, startup restore and HUD presentation |
| [Escape Menu](panorama/layout/hud_escape_menu.xml) | `ql_settings.js` after `ui/` and the locale catalogs | Edits, presets, clipboard, Customize, storage controls and arcade |
| [Quickbuy](panorama/layout/hud_quickbuy.xml) | `hud_quickbuy_total_summary.js` and `ql_recent_purchases_data.js` | Independent queue UI |
| [Profile page](panorama/layout/citadel_db_page_profile.xml) and [card](panorama/layout/profile_card.xml) | `ql_profile_statlocker.js` vs `ql_profile_card_statlocker.js` and `features/ql_feat_showrank_card.js` | Inspect the account and card instance in that context |
| [Build browser](panorama/layout/popups/citadel_popup_build_browser.xml) | `manifests/ql_better_builds/popup.js` and its preceding includes | [Better Builds](docs/features/ql_better_builds.md) owns popup rendering, native actions and the live relay; the HUD controls [shop and worker contexts](panorama/layout/ql_better_builds) and the [overlay](panorama/layout/citadel_hud_and_db_overlay.xml) receives notifications and sync prompts |

## Settings to HUD

1. [Menu controls](docs/ui/controls.md) edit `MOD_CONFIG`. `MarkConfigDirty`
   records intent. `SaveAndSync` normalizes and publishes the payload and
   revision to panel attributes. [Disk acknowledgment](docs/core/storage_bridge.md)
   is separate. [Customize](docs/ui/customize.md) and presets (`ui/presets.js`)
   can temporarily preview a draft.
2. [Bridge](panorama/scripts/ql_bridge.js) sends `ClientUI_FireOutput`.
   The [HUD app](panorama/scripts/core/ql_app.js) batches notifications,
   rechecks the owner and prioritizes config over preview. Game state and
   Escape transitions also resync. EventBus stays local to each context.
3. The highest-revision nonempty payload wins. A newer revision or changed
   bytes refresh the flat [ConfigStore](panorama/scripts/core/ql_config_store.js), enabled
   [features](docs/MANIFEST_STYLE.md) and global classes. Native panels
   can be replaced while still alive. Check [ownership](docs/HELPERS.md).

See the [task index](docs/README.md) for settings, diagnostics and verification.
